import { NextResponse, type NextRequest } from "next/server";
import { FLOW_COOKIE, authUrl, googleReady, newFlow } from "@/lib/auth/google";
import { currentAccountId } from "@/lib/auth/accountServer";

export const dynamic = "force-dynamic";

// Sends the browser to Google. ?mode=link adds Google to the account already logged in.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const mode = request.nextUrl.searchParams.get("mode") === "link" ? "link" : "login";
  if (!googleReady() || (mode === "link" && !(await currentAccountId(request)))) return NextResponse.redirect(new URL("/login", origin));
  const flow = newFlow(mode);
  const res = NextResponse.redirect(authUrl(flow, origin));
  res.cookies.set(FLOW_COOKIE, JSON.stringify(flow), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/api/auth/google", maxAge: 600 });
  return res;
}
