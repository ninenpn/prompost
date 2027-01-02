import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, fetchLiveAccess, verifySession } from "@/lib/auth/session";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { AREA_COLUMNS, LEAD_STATUS, parsePrice, rowToArea } from "@/lib/salePage";

export const dynamic = "force-dynamic";

// Back office of the public price page: owner only.
async function owner(request: NextRequest) {
  const token = request.cookies.get(SESSION_COOKIE)?.value;
  const claims = token ? await verifySession(token) : null;
  if (!claims) return NextResponse.json({ error: "not logged in" }, { status: 401 });
  const live = await fetchLiveAccess(claims.staffId);
  if (!live || !live.active) return NextResponse.json({ error: "account disabled" }, { status: 401 });
  if (live.role !== "owner") return NextResponse.json({ error: "no access" }, { status: 403 });
  return live;
}

const LEAD_COLUMNS = "id, area_name, name, business_name, phone, line_id, package, business_type, call_time, status, admin_note, created_at";
const fail = (error: string, status = 500) => NextResponse.json({ error }, { status });

export async function GET(request: NextRequest) {
  const me = await owner(request);
  if (me instanceof NextResponse) return me;
  const db = workspaceDb(me.workspaceId);
  const [areas, leads] = await Promise.all([
    db.from("branches").select(AREA_COLUMNS).order("sort_order").order("name"),
    db.from("sale_leads").select(LEAD_COLUMNS).order("created_at", { ascending: false }).limit(2000),
  ]);
  if (areas.error || leads.error) return fail("โหลดไม่สำเร็จ");
  return NextResponse.json({
    areas: (areas.data ?? []).map(rowToArea),
    leads: (leads.data ?? []).map((r) => ({ id: r.id, areaName: r.area_name, name: r.name, businessName: r.business_name, phone: r.phone, lineId: r.line_id, package: r.package, businessType: r.business_type, callTime: r.call_time, status: r.status, adminNote: r.admin_note, createdAt: r.created_at })),
  });
}

// one area's prices and details
export async function PUT(request: NextRequest) {
  const me = await owner(request);
  if (me instanceof NextResponse) return me;
  const b = await request.json().catch(() => ({}));
  const price20 = parsePrice(b.price20);
  const price30 = parsePrice(b.price30);
  if (typeof b.id !== "string" || price20 === undefined || price30 === undefined) return fail("ราคาต้องเป็นตัวเลขจำนวนเต็ม หรือเว้นว่าง", 400);
  const { error } = await workspaceDb(me.workspaceId)
    .from("branches")
    .update({ sale_visible: b.visible === true, sale_price_20: price20, sale_price_30: price30, sale_info: String(b.info ?? "").slice(0, 2000) })
    .eq("id", b.id);
  return error ? fail("บันทึกไม่สำเร็จ") : NextResponse.json({ ok: true });
}

// a new area (it is also a new branch)
export async function POST(request: NextRequest) {
  const me = await owner(request);
  if (me instanceof NextResponse) return me;
  const b = await request.json().catch(() => ({}));
  const name = String(b.name ?? "").trim().slice(0, 60);
  if (!name) return fail("ใส่ชื่อพื้นที่", 400);
  const { error } = await workspaceDb(me.workspaceId).from("branches").insert({ workspace_id: me.workspaceId, name, sort_order: 100, sale_visible: true });
  return error ? fail(/duplicate/.test(error.message) ? "มีชื่อนี้อยู่แล้ว" : "บันทึกไม่สำเร็จ", 400) : NextResponse.json({ ok: true });
}

export async function PATCH(request: NextRequest) {
  const me = await owner(request);
  if (me instanceof NextResponse) return me;
  const b = await request.json().catch(() => ({}));
  if (typeof b.id !== "string") return fail("invalid", 400);
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (b.status !== undefined) {
    if (!Object.hasOwn(LEAD_STATUS, b.status)) return fail("invalid status", 400);
    patch.status = b.status;
  }
  if (b.adminNote !== undefined) patch.admin_note = String(b.adminNote).slice(0, 1000);
  const { error } = await workspaceDb(me.workspaceId).from("sale_leads").update(patch).eq("id", b.id);
  return error ? fail("บันทึกไม่สำเร็จ") : NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const me = await owner(request);
  if (me instanceof NextResponse) return me;
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const { error } = await workspaceDb(me.workspaceId).from("sale_leads").delete().eq("id", id);
  return error ? fail("ลบไม่สำเร็จ") : NextResponse.json({ ok: true });
}
