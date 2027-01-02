import { NextResponse, type NextRequest } from "next/server";
import { requireMe } from "@/lib/myWork";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { lineEnabledFor, lineTokenSet } from "@/lib/lineDigest";
import { chatLink, createLinkCode } from "@/lib/lineNotifyServer";

export const dynamic = "force-dynamic";

// My own LINE link: status, a new one-time code, unlink.
export async function GET(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  const { data } = await workspaceDb(me.workspaceId).from("line_links").select("linked_at").eq("staff_id", me.staffId).eq("active", true).maybeSingle();
  const enabled = await lineEnabledFor(me.workspaceId);
  return NextResponse.json({ available: lineTokenSet() && enabled, enabled, token: lineTokenSet(), linkedAt: data?.linked_at ?? null });
}

export async function POST(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  if (!lineTokenSet() || !(await lineEnabledFor(me.workspaceId))) return NextResponse.json({ error: "ยังไม่ได้เปิดใช้ LINE" }, { status: 409 });
  const code = await createLinkCode(me.workspaceId, { staffId: me.staffId });
  return NextResponse.json({ code, url: await chatLink(code) });
}

export async function DELETE(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  await workspaceDb(me.workspaceId).from("line_links").update({ active: false }).eq("staff_id", me.staffId).eq("active", true);
  return NextResponse.json({ ok: true });
}
