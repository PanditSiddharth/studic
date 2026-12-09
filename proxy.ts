import NextAuth from "next-auth";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import auth_config from "./auth_config";
import { rateLimit } from "./lib/rate-limit";

const { auth } = NextAuth(auth_config);

export const config = {
  matcher: ["/admin/:path*", "/product", "/course", "/blog", "/auth", "/api/:path*"],
};

// Read-only Auth.js endpoints that useSession() calls on every focus/navigation.
// Rate limiting them makes the session look "logged out" for real users.
const AUTH_READ_ONLY = new Set(["/api/auth/session", "/api/auth/csrf", "/api/auth/providers"]);

// Behind Cloudflare + nginx the real visitor IP is in CF-Connecting-IP.
// Falling back to the proxy IP / "unknown" would put every user in one shared bucket.
function getClientKey(req: Request) {
  return (
    req.headers.get("cf-connecting-ip") ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown"
  );
}

export const proxy = auth(async (req) => {
  const { pathname } = req.nextUrl;
  const needsLimit =
    (pathname.startsWith("/api/") || pathname.startsWith("/admin") || pathname === "/auth") &&
    !AUTH_READ_ONLY.has(pathname);
  if (needsLimit) {
    const clientKey = getClientKey(req);
    const limiter = rateLimit(`sensitive:${clientKey}`, 120, 60 * 1000);
    if (!limiter.allowed) {
      console.warn(`[rate-limit] 429 ${pathname} key=${clientKey}`);
      return new NextResponse("Too many requests", {
        status: 429,
        headers: { "Retry-After": String(limiter.retryAfter) },
      });
    }
  }
  const user = await getToken({
    req,
    secret: process.env.NEXTAUTH_SECRET,
    raw: false,
    cookieName: "user",
  });
  // A token without the Studic user id is a "hollow" session (user lookup failed
  // at sign-in); treat it as logged out so /auth stays reachable.
  const isLogged = Boolean(user && (user as { _id?: unknown })._id);
  const authRoute = "/auth";

  if (pathname === "/product") {
    return NextResponse.redirect(new URL("/products", req.url), 301);
  }
  if (pathname === "/course") {
    return NextResponse.redirect(new URL("/courses", req.url), 301);
  }
  if (pathname === "/blog") {
    return NextResponse.redirect(new URL("/blogs", req.url), 301);
  }

  if (isLogged && pathname === authRoute) {
    return NextResponse.redirect(new URL("/courses", req.url));
  }

  const isAdminRoute = pathname === "/admin" || pathname.startsWith("/admin/");
  if (isAdminRoute && (!isLogged || user?.role !== "admin")) {
    return NextResponse.redirect(new URL("/courses", req.url));
  }

  return NextResponse.next();
});
