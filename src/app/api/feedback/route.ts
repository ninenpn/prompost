import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { getEvent, isUuidV } from "@/lib/feedback";
import { FEEDBACK_WORKSPACE_ID, isEventOpen } from "@/lib/feedbackServer";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

// Same access as the recruiting page it sits in: the owner, or staff with the "รับสมัครงาน" permission.
async function reader(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const live = await fetchLiveAccess(claims.staffId);
  if (!live || !live.active) return NextResponse.json({ error: "account disabled" }, { status: 401 });
  if (live.workspaceId !== FEEDBACK_WORKSPACE_ID || !(live.role === "owner" || live.permissions.recruit)) return NextResponse.json({ error: "no access" }, { status: 403 });
  return live;
}

export async function GET(request: NextRequest) {
  const me = await reader(request);
  if (me instanceof NextResponse) return me;
  const ev = getEvent(request.nextUrl.searchParams.get("event"));
  if (!ev) return NextResponse.json({ error: "ไม่พบแบบประเมินนี้" }, { status: 404 });
  const [{ data, error }, isOpen] = await Promise.all([
    workspaceDb(me.workspaceId).from("event_feedback").select("id, name, team, answers, created_at").eq("event", ev.key).order("created_at", { ascending: false }).limit(1000),
    isEventOpen(ev.key),
  ]);
  if (error) return NextResponse.json({ error: "โหลดไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ isOpen, responses: (data ?? []).map((r) => ({ id: r.id, name: r.name, team: r.team, answers: r.answers ?? {}, createdAt: r.created_at })) });
}

// { event, isOpen } → open / close the form
export async function PATCH(request: NextRequest) {
  const me = await reader(request);
  if (me instanceof NextResponse) return me;
  const b = (await request.json().catch(() => null)) ?? {};
  const ev = getEvent(b.event);
  if (!ev || typeof b.isOpen !== "boolean") return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { error } = await workspaceDb(me.workspaceId).from("event_forms").upsert({ event: ev.key, is_open: b.isOpen, updated_at: new Date().toISOString() }, { onConflict: "workspace_id,event" });
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const me = await reader(request);
  if (me instanceof NextResponse) return me;
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuidV(id)) return NextResponse.json({ error: "invalid" }, { status: 400 });
  const { error } = await workspaceDb(me.workspaceId).from("event_feedback").delete().eq("id", id);
  if (error) return NextResponse.json({ error: "ลบไม่สำเร็จ" }, { status: 500 });
  return NextResponse.json({ ok: true });
}
