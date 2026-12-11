import { NextResponse, type NextRequest } from "next/server";

/**
 * Access gate for `npm run dev:share` (dev server open to the LAN or a tunnel).
 *
 * Off unless DEV_SHARE=1 and NODE_ENV=development, so plain `npm run dev` (localhost only)
 * and production builds are untouched.
 *
 * When on, every request needs the DEV_ACCESS_TOKEN from .env.local. Open
 * http://<host>:3000/?devkey=<token> once on a device; that sets a cookie and
 * the device works normally after that. Everyone else gets 403.
 *
 * Host headers are not trusted (anyone can send "Host: localhost"), so the Mac
 * itself also needs the key link in this mode.
 */

const COOKIE = "dev_access";
const PARAM = "devkey";
const MIN_TOKEN_LENGTH = 24;

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function deny(message: string) {
  return new NextResponse(message, { status: 403, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

export function middleware(req: NextRequest) {
  if (process.env.NODE_ENV !== "development" || process.env.DEV_SHARE !== "1") {
    return NextResponse.next();
  }

  const token = process.env.DEV_ACCESS_TOKEN ?? "";
  if (token.length < MIN_TOKEN_LENGTH) {
    return deny(
      `dev:share is locked: set DEV_ACCESS_TOKEN in .env.local (at least ${MIN_TOKEN_LENGTH} characters, ` +
        "e.g. from `openssl rand -hex 16`) and restart.",
    );
  }

  const fromUrl = req.nextUrl.searchParams.get(PARAM);
  if (fromUrl !== null) {
    if (!safeEqual(fromUrl, token)) return deny("Forbidden.");
    // Valid key: remember this device and drop the key from the address bar and history.
    const clean = req.nextUrl.clone();
    clean.searchParams.delete(PARAM);
    const res = NextResponse.redirect(clean);
    res.cookies.set(COOKIE, token, {
      httpOnly: true,
      sameSite: "strict",
      path: "/",
      maxAge: 60 * 60 * 24 * 7,
      secure: req.nextUrl.protocol === "https:",
    });
    return res;
  }

  const fromCookie = req.cookies.get(COOKIE)?.value ?? "";
  if (!safeEqual(fromCookie, token)) return deny("Forbidden.");
  return NextResponse.next();
}

export const config = {
  // Every route, including /api/parse and dev assets.
  matcher: "/:path*",
};
