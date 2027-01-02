import { NextResponse, type NextRequest } from "next/server";
import { isClientSlugPath } from "@/lib/slug";
import { ACCOUNT_COOKIE, SESSION_COOKIE, fetchLiveAccess, verifyAccount, verifySession } from "@/lib/auth/session";

const PUBLIC_PREFIXES = [
  "/login",
  "/signup",
  "/welcome", // logged in without a workspace yet: create or join one (checks the account cookie itself)
  "/api/onboarding", // same
  "/api/auth",
  "/api/portal",
  "/api/public",
  "/api/cron", // authenticates itself with CRON_SECRET
  "/api/ai", // authenticates itself with AI_API_TOKEN
  "/api/line/webhook", // authenticated by LINE's request signature
  "/portal",
  "/gift", // public gift shop order page
  "/waitlist", // public PromPost early-access sign-up page
  "/pricing", // public monthly package prices + "call me back" form
  "/jobs/", // public job application forms (/jobs/editor, /jobs/creator, /jobs/done)
  "/feedback/", // public event evaluation forms (QR code)
  "/quote",
  "/invoice",
  "/receipt",
  "/mc-pack/", // public MC proposal link for a client
  "/voucher/", // payee signs a payment voucher (token link)
  "/contract/", // public share + sign page (note the slash: /contracts/* is staff-only)
  "/manifest.json",
  "/sw.js",
  "/icon-",
  "/apple-touch-icon.png",
  "/favicon-32.png",
  "/logo-source.png",
];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isPublic(pathname) || isClientSlugPath(pathname) || pathname.startsWith("/_next")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;

  if (!claims) {
    // data calls get a clean 401 instead of an HTML redirect they can't parse
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ message: "not logged in" }, { status: 401 });
    }
    // logged in, but not into a workspace yet → create or join one
    const account = await verifyAccount(request.cookies.get(ACCOUNT_COOKIE)?.value);
    return NextResponse.redirect(new URL(account ? "/welcome" : "/login", request.url));
  }

  // a client's money page (new UI) needs the documents or accounting permission
  if (/^\/v2\/clients\/[^/]+\/money/.test(pathname)) {
    const live = await fetchLiveAccess(claims.staffId);
    const ok = live?.active && (live.role === "owner" || live.permissions.documents || live.permissions.accounting);
    if (!ok) return NextResponse.redirect(new URL("/v2/clients", request.url));
  }

  const gate = pathname.startsWith("/accounting")
    ? "accounting"
    : pathname.startsWith("/documents") || pathname.startsWith("/contracts")
      ? "documents"
      : pathname.startsWith("/reports")
        ? "financialTotals"
        : pathname === "/mc" || pathname.startsWith("/mc/")
          ? "mc"
          : pathname === "/studio" || pathname.startsWith("/studio/")
            ? "studio"
            : pathname === "/recruit" || pathname.startsWith("/recruit/")
              ? "recruit"
            : pathname.startsWith("/settings") || pathname.startsWith("/v2/progress")
          ? "owner"
          : null;
  if (gate) {
    const live = await fetchLiveAccess(claims.staffId);
    const role = live?.role ?? claims.role;
    const allowed =
      gate === "owner" ? role === "owner" : Boolean(live?.permissions[gate]) || role === "owner";
    if (!allowed || (live && !live.active)) {
      return NextResponse.redirect(new URL("/dashboard", request.url));
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image).*)"],
};
