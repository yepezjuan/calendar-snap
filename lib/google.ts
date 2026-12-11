import { KIND_GOOGLE_COLOR, type Block } from "./schedule";

/**
 * Google sign-in + Calendar writes, entirely in the browser.
 * The access token lives only in memory (about 1 hour) and is never sent to our server,
 * so the app needs no database or session store.
 */

const SCOPE = "https://www.googleapis.com/auth/calendar.events";
const GIS_SRC = "https://accounts.google.com/gsi/client";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary/events";

/* Minimal types for Google Identity Services' token client. */
interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}
interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void;
}
declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (r: TokenResponse) => void;
            error_callback?: (e: { type: string; message?: string }) => void;
          }): TokenClient;
        };
      };
    };
  }
}

let scriptPromise: Promise<void> | null = null;
let token: { value: string; expiresAt: number } | null = null;

export function googleClientId(): string | undefined {
  return process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || undefined;
}

/** Load the Google sign-in script early so the popup opens instantly on tap. */
export function loadGoogleScript(): Promise<void> {
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const s = document.createElement("script");
    s.src = GIS_SRC;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      scriptPromise = null;
      reject(new Error("Couldn't load Google sign-in. Check your connection."));
    };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export function hasValidToken(): boolean {
  return !!token && token.expiresAt > Date.now() + 60_000;
}

/** Must be called from a tap/click so the popup isn't blocked. */
export async function getAccessToken(): Promise<string> {
  if (token && hasValidToken()) return token.value;
  const clientId = googleClientId();
  if (!clientId) throw new Error("Google sign-in isn't set up yet (missing NEXT_PUBLIC_GOOGLE_CLIENT_ID).");
  await loadGoogleScript();
  const oauth2 = window.google?.accounts.oauth2;
  if (!oauth2) throw new Error("Google sign-in didn't load.");

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: clientId,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) {
          reject(new Error(r.error === "access_denied" ? "Google access was not granted." : "Google sign-in failed."));
          return;
        }
        token = { value: r.access_token, expiresAt: Date.now() + (r.expires_in ?? 3600) * 1000 };
        resolve(r.access_token);
      },
      error_callback: (e) => {
        reject(
          new Error(e.type === "popup_closed" ? "Google sign-in was closed before finishing." : "Google sign-in failed."),
        );
      },
    });
    client.requestAccessToken();
  });
}

export interface CreatedEvent {
  id: string;
}

/** Run tasks with limited concurrency to stay friendly with Calendar API rate limits. */
async function pool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i]);
    }
  });
  await Promise.all(workers);
  return results;
}

/** Google rejected the access token (expired or revoked). Signing in again needs a tap. */
class GoogleAuthExpiredError extends Error {
  constructor() {
    super("Your Google sign-in expired.");
  }
}

async function calendarFetch(path: string, init: RequestInit, accessToken: string): Promise<Response> {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", ...init.headers },
  });
  if (res.status === 401) {
    token = null;
    throw new GoogleAuthExpiredError();
  }
  return res;
}

/**
 * Thrown when not every event was added. `created` lists the events that did get
 * added, so the caller can remove them again.
 */
export class AddEventsError extends Error {
  constructor(
    readonly created: CreatedEvent[],
    readonly total: number,
    readonly authExpired: boolean,
  ) {
    super(
      authExpired
        ? "Your Google sign-in expired. Tap the button again to reconnect."
        : "Google Calendar didn't accept the events. Try again.",
    );
  }
}

/**
 * Create one Google Calendar event per block on `date` (YYYY-MM-DD) in the device's time zone.
 * Every event is tagged with batchId so it can be found again later without a database.
 * Never leaves requests running after it returns or throws.
 */
export async function createEvents(
  blocks: Block[],
  date: string,
  batchId: string,
  onProgress?: (done: number, total: number) => void,
): Promise<CreatedEvent[]> {
  const accessToken = await getAccessToken();
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let done = 0;
  let authExpired = false;

  const created = await pool(blocks, 4, async (b): Promise<CreatedEvent | null> => {
    if (authExpired) return null; // don't start new requests once Google has rejected the token
    try {
      const res = await calendarFetch(
        "",
        {
          method: "POST",
          body: JSON.stringify({
            summary: b.title,
            start: { dateTime: `${date}T${b.start}:00`, timeZone },
            end: { dateTime: `${date}T${b.end}:00`, timeZone },
            colorId: KIND_GOOGLE_COLOR[b.kind],
            reminders: { useDefault: false, overrides: [] },
            extendedProperties: { private: { snapToCalendarBatch: batchId, kind: b.kind } },
          }),
        },
        accessToken,
      );
      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        console.error("Calendar insert failed", res.status, detail);
        return null;
      }
      const json = (await res.json()) as { id: string };
      onProgress?.(++done, blocks.length);
      return { id: json.id };
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) authExpired = true;
      else console.error("Calendar insert failed", err);
      return null;
    }
  });

  const ok = created.filter((c): c is CreatedEvent => c !== null);
  if (ok.length < blocks.length) throw new AddEventsError(ok, blocks.length, authExpired);
  return ok;
}

/** Thrown when some events could not be removed. `remaining` lists them. */
export class DeleteEventsError extends Error {
  constructor(
    readonly remaining: CreatedEvent[],
    readonly authExpired: boolean,
  ) {
    super(
      authExpired
        ? "Your Google sign-in expired before every event was removed."
        : "Some events couldn't be removed. Check Google Calendar.",
    );
  }
}

/**
 * Delete events (undo / rollback). Only signs in again if needed, which needs a tap.
 * Throws DeleteEventsError listing whatever is still in the calendar.
 */
export async function deleteEvents(events: CreatedEvent[]): Promise<void> {
  if (events.length === 0) return;
  const accessToken = await getAccessToken();
  let authExpired = false;

  const results = await pool(events, 4, async (e): Promise<boolean> => {
    if (authExpired) return false;
    try {
      const res = await calendarFetch(`/${encodeURIComponent(e.id)}`, { method: "DELETE" }, accessToken);
      // 404/410: already gone, which is what we want.
      return res.ok || res.status === 404 || res.status === 410;
    } catch (err) {
      if (err instanceof GoogleAuthExpiredError) authExpired = true;
      else console.error("Calendar delete failed", err);
      return false;
    }
  });

  const remaining = events.filter((_, i) => !results[i]);
  if (remaining.length > 0) throw new DeleteEventsError(remaining, authExpired);
}

export function calendarDayUrl(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return `https://calendar.google.com/calendar/r/day/${y}/${m}/${d}`;
}
