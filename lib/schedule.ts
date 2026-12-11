import * as z from "zod/v4";

// Zod probes for eval support on load; our Content-Security-Policy blocks eval, so skip the probe
// (otherwise every page load logs a CSP violation). Schemas here are tiny, so speed is unaffected.
z.config({ jitless: true });

/** Kinds of time blocks the app understands. Extend this list for conventions/festivals later. */
export const BLOCK_KINDS = [
  "class",
  "passing",
  "lunch",
  "break",
  "homeroom",
  "assembly",
  "other",
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

/** Shape Claude must return (enforced with structured outputs). */
export const ParsedBlockSchema = z.object({
  title: z
    .string()
    .describe('Label as printed, e.g. "Period 1", "Lunch A", "Advisory". For passing periods use "Passing".'),
  start: z.string().describe("Start time, 24-hour HH:MM, e.g. 08:05 or 13:15"),
  end: z.string().describe("End time, 24-hour HH:MM"),
  kind: z.enum(BLOCK_KINDS),
  inferred: z
    .boolean()
    .describe("true if this block is not printed on the sheet but was inferred (e.g. a gap between periods)"),
  confident: z
    .boolean()
    .describe("false if any part of this block was hard to read or ambiguous"),
});

export const ParseResultSchema = z.object({
  schedules: z
    .array(
      z.object({
        name: z
          .string()
          .describe('Name of this schedule variant, e.g. "Regular Day", "Early Release". Use "Schedule" if unnamed.'),
        blocks: z.array(ParsedBlockSchema),
      }),
    )
    .describe("One entry per schedule variant shown in the photo. Empty if the photo is not a schedule."),
  notes: z
    .string()
    .describe("Short note for the user about anything ambiguous, or why no schedule was found. Empty string if none."),
});

export type ParsedBlock = z.infer<typeof ParsedBlockSchema>;
export type ParseResult = z.infer<typeof ParseResultSchema>;

/** A block as edited in the review screen. */
export interface Block extends ParsedBlock {
  id: string;
}

const HHMM = /^([01]?\d|2[0-3]):([0-5]\d)$/;

export function toMinutes(t: string): number | null {
  const m = HHMM.exec(t.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function fromMinutes(n: number): string {
  const h = Math.floor(n / 60);
  const m = n % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "13:05" -> "1:05 PM" */
export function formatTime(t: string): string {
  const n = toMinutes(t);
  if (n === null) return t;
  const h = Math.floor(n / 60);
  const m = n % 60;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** Longest gap between two blocks that we treat as a passing period. */
export const MAX_PASSING_GAP_MIN = 10;

/**
 * Clean up model output: drop blocks with unreadable times, normalize to HH:MM,
 * sort by start, and fill short unlabeled gaps with inferred passing periods.
 */
export function normalizeBlocks(blocks: ParsedBlock[]): ParsedBlock[] {
  const valid = blocks
    .map((b) => {
      const s = toMinutes(b.start);
      const e = toMinutes(b.end);
      if (s === null || e === null || e <= s) return null;
      return { ...b, start: fromMinutes(s), end: fromMinutes(e), title: b.title.trim() || "Untitled" };
    })
    .filter((b): b is ParsedBlock => b !== null)
    .sort((a, b) => toMinutes(a.start)! - toMinutes(b.start)!);

  const out: ParsedBlock[] = [];
  for (const b of valid) {
    const prev = out[out.length - 1];
    if (prev) {
      const gap = toMinutes(b.start)! - toMinutes(prev.end)!;
      if (gap > 0 && gap <= MAX_PASSING_GAP_MIN && prev.kind !== "passing" && b.kind !== "passing") {
        out.push({
          title: "Passing",
          start: prev.end,
          end: b.start,
          kind: "passing",
          inferred: true,
          confident: true,
        });
      }
    }
    out.push(b);
  }
  return out;
}

export const KIND_LABEL: Record<BlockKind, string> = {
  class: "Class",
  passing: "Passing",
  lunch: "Lunch",
  break: "Break",
  homeroom: "Homeroom",
  assembly: "Assembly",
  other: "Other",
};

/** Google Calendar event colorId per kind (see Calendar API colors). */
export const KIND_GOOGLE_COLOR: Record<BlockKind, string> = {
  class: "9", // Blueberry
  passing: "8", // Graphite
  lunch: "5", // Banana
  break: "2", // Sage
  homeroom: "7", // Peacock
  assembly: "3", // Grape
  other: "1", // Lavender
};

/** Matching swatch for the review screen. */
export const KIND_SWATCH: Record<BlockKind, string> = {
  class: "#3f51b5",
  passing: "#616161",
  lunch: "#f6bf26",
  break: "#33b679",
  homeroom: "#039be5",
  assembly: "#8e24aa",
  other: "#7986cb",
};
