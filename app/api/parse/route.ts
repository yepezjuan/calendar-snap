import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { NextResponse } from "next/server";
import { normalizeBlocks, ParseResultSchema, type ParseResult } from "@/lib/schedule";
import { MOCK_RESULT } from "@/lib/mock";
import { checkIpLimit, clientIp, takeDailyBudget, type LimitResult } from "@/lib/rateLimit";

export const runtime = "nodejs";
export const maxDuration = 60;

// Haiku 5.5 is fast and inexpensive (well under a cent per scan). Set CLAUDE_MODEL=claude-opus-5-5 for tougher photos.
const MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";
const MEDIA_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type MediaType = (typeof MEDIA_TYPES)[number];
// Under Vercel's 4.5 MB request cap, so our own friendly error is what users see.
// About a 2.9 MB photo; the client shrinks photos to 1600px JPEG, typically well under 1 MB.
const MAX_BODY_BYTES = 4_000_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

class BodyTooLargeError extends Error {}

/** Read the JSON body, refusing it once it passes maxBytes instead of buffering all of it. */
async function readJsonCapped(req: Request, maxBytes: number): Promise<unknown> {
  const declared = Number(req.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new BodyTooLargeError();
  if (!req.body) throw new SyntaxError("empty body");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError(); // also catches a missing or false Content-Length
    }
    chunks.push(value);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

const SYSTEM = `You read photos of printed or handwritten time schedules (school bell schedules for now) and turn them into time blocks.

Rules:
- Return every block on the schedule in time order: classes/periods, passing periods, lunch, breaks, homeroom/advisory/SSR, assemblies, and anything else with a time range.
- Times are 24-hour HH:MM. Schedules rarely print AM/PM: the day runs forward, so a time that would go backwards (e.g. "1:15" after "12:40") is in the afternoon. School days run roughly 07:00-16:00.
- kind: "class" for numbered periods or subject classes; "passing" for passing/transition time between classes; "lunch" for lunch (one block per lunch wave if waves are listed); "break" for brunch/nutrition/recess; "homeroom" for homeroom, advisory, SSR, flex/intervention; "assembly" for assemblies or rallies; "other" otherwise.
- Passing periods: include them when printed. If not printed but there is a short gap (10 minutes or less) between consecutive blocks, add a "Passing" block for that gap with inferred=true.
- If the sheet shows several schedule variants (e.g. Regular, Minimum Day, Late Start, Assembly), return each one as a separate schedule with its own name. Do not merge them.
- If a cell is hard to read, give your best reading and set confident=false. Never invent blocks that are not on the sheet, except inferred passing periods.
- If the photo is not a schedule, return no schedules and explain briefly in notes.`;

/**
 * The account hit a spend limit:
 * - one you set in the Claude Console: 400, "You have reached your specified (workspace) API usage limits..."
 * - Anthropic's tier cap: 429 with error.details.error_code "enforced_spend_limit_reached"
 */
function isSpendLimitError(err: unknown): boolean {
  if (err instanceof Anthropic.BadRequestError) {
    return /reached your specified (workspace )?API usage limits/i.test(err.message);
  }
  if (err instanceof Anthropic.RateLimitError) {
    const body = err.error as { error?: { details?: { error_code?: string } } } | undefined;
    return (
      body?.error?.details?.error_code === "enforced_spend_limit_reached" ||
      /enforced_spend_limit_reached/.test(err.message)
    );
  }
  return false;
}

function limited(r: Extract<LimitResult, { ok: false }>) {
  const error =
    r.reason === "ip"
      ? "You've scanned a lot of photos in a short time. Wait a few minutes and try again."
      : "The app has reached today's scan limit. Try again tomorrow.";
  return NextResponse.json({ error }, { status: 429, headers: { "Retry-After": String(r.retryAfterSec) } });
}

export async function POST(req: Request) {
  // Checked before reading the body so floods are turned away cheaply.
  const ipCheck = checkIpLimit(clientIp(req));
  if (!ipCheck.ok) return limited(ipCheck);

  let body: { image?: unknown; mediaType?: unknown } | null;
  try {
    body = (await readJsonCapped(req, MAX_BODY_BYTES)) as typeof body;
  } catch (err) {
    if (err instanceof BodyTooLargeError) {
      return NextResponse.json({ error: "That photo is too large. Try again." }, { status: 413 });
    }
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { image, mediaType } = body;
  if (typeof image !== "string" || image.length === 0) {
    return NextResponse.json({ error: "No photo was sent." }, { status: 400 });
  }
  if (!MEDIA_TYPES.includes(mediaType as MediaType)) {
    return NextResponse.json({ error: "Unsupported image type." }, { status: 415 });
  }
  // Reject junk before it reaches (and is counted against) the Claude budget.
  if (!BASE64.test(image)) {
    return NextResponse.json({ error: "That photo couldn't be read. Try again." }, { status: 400 });
  }

  // Local UI testing without an Anthropic account.
  if (process.env.MOCK_PARSE === "1") {
    await new Promise((r) => setTimeout(r, 1200));
    return NextResponse.json(MOCK_RESULT);
  }

  // Only requests that will actually call Claude use the daily budget.
  const budget = takeDailyBudget();
  if (!budget.ok) return limited(budget);

  const client = new Anthropic();

  try {
    const response = await client.messages.parse({
      model: MODEL,
      // Caps the cost of a single scan. A full sheet with several variants uses well under this.
      max_tokens: 8000,
      system: SYSTEM,
      output_config: {
        effort: "low",
        format: zodOutputFormat(ParseResultSchema),
      },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType as MediaType, data: image } },
            { type: "text", text: "Extract the schedule from this photo." },
          ],
        },
      ],
    });

    if (response.stop_reason === "refusal") {
      return NextResponse.json(
        { error: "This photo couldn't be processed. Try a different photo." },
        { status: 422 },
      );
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return NextResponse.json(
        { error: "Couldn't read a schedule from this photo. Try a clearer, closer shot." },
        { status: 422 },
      );
    }

    const parsed = response.parsed_output;
    const result: ParseResult = {
      notes: parsed.notes,
      schedules: parsed.schedules
        .map((s) => ({ name: s.name, blocks: normalizeBlocks(s.blocks) }))
        .filter((s) => s.blocks.length > 0),
    };
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof Anthropic.CredentialsError) {
      console.error("No Anthropic credentials: run `ant auth login` or set ANTHROPIC_API_KEY.");
      return NextResponse.json(
        { error: "The server isn't connected to Claude yet (no Anthropic sign-in or API key)." },
        { status: 500 },
      );
    }
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      console.error("Anthropic auth error:", err.message);
      return NextResponse.json({ error: "Server is missing a valid Anthropic API key." }, { status: 500 });
    }
    if (isSpendLimitError(err)) {
      console.error("Anthropic spend limit reached:", err instanceof Error ? err.message : err);
      return NextResponse.json(
        { error: "This app has used up its scanning budget for now. Try again later." },
        { status: 503 },
      );
    }
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Too many requests right now. Try again in a minute." }, { status: 429 });
    }
    if (err instanceof Anthropic.BadRequestError) {
      console.error("Anthropic bad request:", err.message);
      if (/credit balance/i.test(err.message)) {
        return NextResponse.json(
          { error: "The Claude account behind this app has no API credits. Add credits in the Claude Console." },
          { status: 402 },
        );
      }
      return NextResponse.json({ error: "That image couldn't be read. Try another photo." }, { status: 400 });
    }
    // APIConnectionError extends APIError, so check it first.
    if (err instanceof Anthropic.APIConnectionError) {
      return NextResponse.json({ error: "Couldn't reach the schedule reader. Try again." }, { status: 502 });
    }
    if (err instanceof Anthropic.APIError) {
      console.error("Anthropic API error:", err.status, err.message);
      return NextResponse.json({ error: "The schedule reader is having trouble. Try again." }, { status: 502 });
    }
    console.error(err);
    return NextResponse.json({ error: "Something went wrong reading the photo." }, { status: 500 });
  }
}
