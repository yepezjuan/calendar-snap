/**
 * Spend guards for /api/parse, kept in server memory (no database needed).
 *
 * - Per-IP limit: stops one visitor or script from hammering the endpoint.
 * - Daily cap: a ceiling on Claude calls per server instance per UTC day.
 *
 * Counts are per server instance and reset on restart / cold start, so on serverless
 * hosts (Vercel) they are a strong brake, not an exact quota. The hard ceiling is the
 * spend limit you set on the key in the Claude Console.
 */

function envInt(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

const IP_LIMIT = envInt("PARSE_LIMIT_PER_IP", 10);
const IP_WINDOW_MS = envInt("PARSE_LIMIT_WINDOW_MIN", 10) * 60_000;
const DAILY_LIMIT = envInt("PARSE_DAILY_LIMIT", 200);
const MAX_TRACKED_IPS = 10_000;

const hits = new Map<string, number[]>();
let day = "";
let dailyCount = 0;

export function clientIp(req: Request): string {
  // Vercel and most proxies put the real client first in x-forwarded-for.
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number; reason: "ip" | "daily" };

/** Record one request from `ip`; refuse it if the IP is over its limit. */
export function checkIpLimit(ip: string): LimitResult {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < IP_WINDOW_MS);

  if (recent.length >= IP_LIMIT) {
    hits.set(ip, recent);
    const retryAfterSec = Math.max(1, Math.ceil((recent[0] + IP_WINDOW_MS - now) / 1000));
    return { ok: false, retryAfterSec, reason: "ip" };
  }

  recent.push(now);
  hits.delete(ip); // re-insert so Map order tracks recency
  hits.set(ip, recent);

  // Keep memory bounded: drop the least recently seen IPs.
  while (hits.size > MAX_TRACKED_IPS) {
    const oldest = hits.keys().next().value;
    if (oldest === undefined) break;
    hits.delete(oldest);
  }
  return { ok: true };
}

/** Use one unit of today's Claude budget; refuse if it is spent. Call right before calling Claude. */
export function takeDailyBudget(): LimitResult {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    dailyCount = 0;
  }
  if (dailyCount >= DAILY_LIMIT) {
    const midnight = Date.parse(`${today}T00:00:00Z`) + 86_400_000;
    return { ok: false, retryAfterSec: Math.ceil((midnight - Date.now()) / 1000), reason: "daily" };
  }
  dailyCount++;
  return { ok: true };
}
