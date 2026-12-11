# Snap to Calendar

Take a photo of a schedule (e.g. a school bell schedule) on your phone, pick the day, review the time blocks, and add them to Google Calendar.

- **No database.** Photos are processed in memory and discarded. The Google access token stays in the browser tab (about 1 hour). Events go straight into the user's Google Calendar.
- **Stack:** Next.js (React + TypeScript), Tailwind CSS, Claude (`claude-haiku-5-5` by default, set with `CLAUDE_MODEL`) vision with structured outputs, Google Identity Services + Calendar API from the browser.

## How it works

1. **Photo**: `<input type="file" accept="image/*" capture="environment">` opens the phone camera. The photo is shrunk to 1600px JPEG on the device (`lib/image.ts`).
2. **Date**: Today / Select other date. Parsing starts in the background as soon as the photo is accepted.
3. **Parse**: `POST /api/parse` (`app/api/parse/route.ts`) sends the image to Claude with a Zod schema (`lib/schedule.ts`). It returns blocks typed `class | passing | lunch | break | homeroom | assembly | other`, plus separate schedule variants when the sheet has several (Regular / Minimum Day…). `normalizeBlocks()` sorts, cleans, and fills ≤10-minute gaps as inferred passing periods.
4. **Review**: edit titles, times, and types; switch passing periods on or off (off by default); remove or add blocks. Hard-to-read blocks are highlighted.
5. **Add**: Google sign-in popup (scope `calendar.events` only), then one event per block on the primary calendar in the device's time zone, color-coded by type, with no reminders. Each event is tagged `extendedProperties.private.snapToCalendarBatch`. **Undo** deletes the events just created.

## Setup

### 1. Install

```bash
npm install
cp .env.example .env.local
```

### 2. Anthropic (schedule reading)

For local development you can sign in with `ant auth login` and leave `ANTHROPIC_API_KEY` unset. Otherwise, create an API key at https://console.anthropic.com and set `ANTHROPIC_API_KEY` in `.env.local`.

To try the UI without an Anthropic account, set `MOCK_PARSE=1`. The app then returns sample schedule data.

### 3. Google Calendar (about 10 minutes)

Do this signed in to the Google account whose calendar you want to fill. Google moves its menus around now and then, so if a name doesn't match exactly, look for the closest one.

**A. Create a project**
1. Open https://console.cloud.google.com.
2. Click the project picker at the top left (next to the Google Cloud logo), then **New project**.
3. Name it something like `snap-to-calendar` and click **Create**. When it's ready, make sure it's the selected project in the picker.

**B. Turn on the Google Calendar API**
1. In the search bar at the top, type **Google Calendar API** and open it.
2. Click **Enable**.

**C. Set up the sign-in screen (Google Auth Platform)**
1. In the search bar, type **Google Auth Platform** (older consoles call it **OAuth consent screen**) and open it. Click **Get started**.
2. **App information:** App name `Snap to Calendar`, and pick your email as the support email. Click **Next**.
3. **Audience:** choose **External**. Click **Next**.
4. **Contact information:** your email. Click **Next**, agree to the policy, and click **Create**.

**D. Add yourself as a test user**
1. In the left menu, open **Audience**.
2. Under **Test users**, click **Add users**, enter your Google email, and click **Save**.
   Only accounts on this list can sign in while the app is in Testing (up to 100).

**E. Allow the calendar events permission**
1. In the left menu, open **Data Access**, then click **Add or remove scopes**.
2. In the filter box, type `calendar.events` and tick the row ending in `/auth/calendar.events` ("View and edit events on all your calendars"). Don't tick the broader `/auth/calendar` row.
3. Click **Update**, then **Save** at the bottom of the page.

**F. Create the client ID**
1. In the left menu, open **Clients**, then **Create client**.
2. Application type: **Web application**. Name: `Snap to Calendar web`.
3. Under **Authorized JavaScript origins**, click **Add URI** and enter `http://localhost:3000`. (Later, add your Vercel address here too, like `https://your-app.vercel.app`.)
4. Leave **Authorized redirect URIs** empty. The app uses a popup and doesn't need one.
5. Click **Create**. Copy the **Client ID**. It ends in `.apps.googleusercontent.com`. You don't need the client secret.

**G. Give the client ID to the app**
1. Open `.env.local` in this folder and add a line:
   ```
   NEXT_PUBLIC_GOOGLE_CLIENT_ID=paste-your-client-id-here
   ```
2. Restart the dev server (stop it, then `npm run dev` again). This setting is only read at startup.

**H. Try it**
1. On your Mac, open http://localhost:3000, scan a schedule, and tap **Add N events to Google Calendar**.
2. A Google popup opens. Because the app isn't verified yet, Google shows **"Google hasn't verified this app"**. That's expected for your own test app: click **Continue**.
3. Allow access to your calendar events. The events appear, and **Undo** removes them.

New origins and test users can take a few minutes to start working. If sign-in fails with `origin_mismatch` or `access_denied`, wait five minutes and check steps D and F.

> `calendar.events` is a sensitive permission. Test users work right away. Opening the app to anyone else requires Google's OAuth verification, which takes days to weeks.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000. `npm run dev` only accepts connections from this computer, so nobody else on your Wi-Fi can use the app or your Claude credits.

To use your real phone camera you need HTTPS (Google sign-in won't run on a LAN IP like `http://192.168.x.x`), so deploy to Vercel or use an HTTPS tunnel.

**Testing from a phone or through a tunnel:** run `npm run dev:share` instead. It opens the dev server to your network, but locks every page and the API behind a secret key:

1. Put a key in `.env.local`: `DEV_ACCESS_TOKEN=` followed by the output of `openssl rand -hex 16`.
2. Start `npm run dev:share`.
3. On each device (the Mac included), open the app once with the key added: `http://<address>:3000/?devkey=<your key>`. The key is removed from the address bar and the device stays unlocked for 7 days.

Anyone without the key gets "Forbidden." Stop `dev:share` when you're done, and use plain `npm run dev` the rest of the time.

### 5. Deploy (Vercel)

Push to GitHub, import the repo in Vercel, and set `ANTHROPIC_API_KEY` and `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in the project's environment variables. Add the Vercel URL to the OAuth client's JavaScript origins. On the phone, open the site and choose **Add to Home Screen** for an app icon.

## Project layout

```
app/api/parse/route.ts   Claude call (server only; keeps the API key off the phone)
app/manifest.ts, icon    Installable web app (PWA) metadata
components/App.tsx       Step state machine
components/*Step.tsx     Photo, Date, Review, Done screens
lib/schedule.ts          Schema, block kinds, colors, normalization
lib/google.ts            Google sign-in, create/delete events
lib/image.ts             On-device resize/compress
lib/mock.ts              Sample data for MOCK_PARSE=1
```

## Extending to conventions and festivals

- Add kinds to `BLOCK_KINDS` (e.g. `session`, `set`, `keynote`) and a `location` field to `ParsedBlockSchema`.
- Add an optional per-block `date` for multi-day lineups, and use it in `createEvents` instead of the single chosen date.
- Use a separate system prompt per schedule type in the parse route.
