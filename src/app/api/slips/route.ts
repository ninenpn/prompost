import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { seesLedger } from "@/lib/permissions";
import { slipPath } from "@/lib/slip";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

// GET ?id=<transaction id> → a short-lived link to its slip, for people who may read the ledger
// (and, for branch staff, only their branch's rows).
export async function GET(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const live = await fetchLiveAccess(claims.staffId);
  if (!live || !live.active) return NextResponse.json({ error: "account disabled" }, { status: 401 });
  if (live.ownOnly || !seesLedger(live)) return NextResponse.json({ error: "no access" }, { status: 403 });

  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const { data: row } = await workspaceDb(live.workspaceId, live.branchId).from("transactions").select("slip_url").eq("id", id).maybeSingle();
  const path = slipPath(row?.slip_url as string | null | undefined);
  if (!path) return NextResponse.json({ error: "ไม่พบสลิป" }, { status: 404 });
  const { data } = await createAdminClient().storage.from("slips").createSignedUrl(path, 600);
  if (!data?.signedUrl) return NextResponse.json({ error: "ไม่พบสลิป" }, { status: 404 });
  return NextResponse.redirect(data.signedUrl, { headers: { "Cache-Control": "no-store" } });
}
