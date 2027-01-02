import { NextResponse, type NextRequest } from "next/server";
import { FLOW_COOKIE, googleIdentity, googleReady, type Flow } from "@/lib/auth/google";
import { currentAccountId, memberships, setSessions } from "@/lib/auth/accountServer";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// Back from Google: link it to the logged-in account, or log in the account it is linked to.
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const q = request.nextUrl.searchParams;
  let flow: Flow | null = null;
  try {
    flow = JSON.parse(request.cookies.get(FLOW_COOKIE)?.value ?? "null") as Flow | null;
  } catch {}
  const back = (path: string) => {
    const res = NextResponse.redirect(new URL(path, origin));
    res.cookies.set(FLOW_COOKIE, "", { path: "/api/auth/google", maxAge: 0 });
    return res;
  };
  const fail = (why: string) => back(flow?.mode === "link" ? `/v2/menu?google=${why}` : `/login?google=${why}`);
  const code = q.get("code");
  if (!googleReady() || !flow || !code || q.get("state") !== flow.state) return fail("failed");

  try {
    const who = await googleIdentity(code, flow, origin);
    const db = createAdminClient();
    if (flow.mode === "link") {
      const accountId = await currentAccountId(request);
      if (!accountId) return back("/login");
      const { data: other } = await db.from("account_google").select("account_id").eq("google_sub", who.sub).maybeSingle();
      if (other && other.account_id !== accountId) return fail("taken");
      const { error } = await db.from("account_google").upsert({ account_id: accountId, google_sub: who.sub, email: who.email, linked_at: new Date().toISOString() }, { onConflict: "account_id" });
      return error ? fail("failed") : back("/v2/menu?google=linked");
    }
    const { data: row } = await db.from("account_google").select("account_id").eq("google_sub", who.sub).maybeSingle();
    if (!row) return fail("unlinked");
    const pick = (await memberships(row.account_id))[0];
    const res = back(pick ? "/v2/clients" : "/welcome");
    await setSessions(res, row.account_id, pick ? { id: pick.staffId, name: pick.name, role: pick.role } : undefined);
    return res;
  } catch (err) {
    console.error("google login", err instanceof Error ? err.message : err);
    return fail("failed");
  }
}
