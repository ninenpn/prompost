import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { caller } from "@/lib/draftsServer";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { logDocView, readStaffRecord, removeDocs } from "@/lib/staffInfoServer";

export const dynamic = "force-dynamic";

// Owner only: who has sent their details, check them, return them, or erase them.
async function owner(request: NextRequest) {
  const c = await caller(request);
  if (c instanceof NextResponse) return c;
  return c.role === "owner" ? c : NextResponse.json({ error: "owner only" }, { status: 403 });
}

export async function GET(request: NextRequest) {
  const c = await owner(request);
  if (c instanceof NextResponse) return c;
  const db = workspaceDb(c.workspaceId);
  const staffId = request.nextUrl.searchParams.get("staffId");
  if (staffId) {
    if (!isUuid(staffId)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
    const rec = await readStaffRecord(db, staffId);
    if (!rec) return NextResponse.json({ error: "not found" }, { status: 404 });
    await logDocView(db, staffId, c.staffId, "details");
    return NextResponse.json(rec);
  }
  const [{ data: staff }, { data: rows }] = await Promise.all([
    db.from("staff").select("id, name, is_active").order("name"),
    db.from("staff_private").select("staff_id, status"),
  ]);
  const status = new Map((rows ?? []).map((r) => [r.staff_id, r.status]));
  return NextResponse.json({ people: (staff ?? []).map((s) => ({ id: s.id, name: s.name, active: s.is_active, status: status.get(s.id) ?? "draft" })) });
}

export async function POST(request: NextRequest) {
  const c = await owner(request);
  if (c instanceof NextResponse) return c;
  const { staffId, action, reason } = await request.json().catch(() => ({}));
  if (!isUuid(staffId) || (action !== "verify" && action !== "return")) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const text = typeof reason === "string" ? reason.trim().slice(0, 300) : "";
  if (action === "return" && !text) return NextResponse.json({ error: "บอกเหตุผลที่ส่งกลับด้วย" }, { status: 400 });
  const db = workspaceDb(c.workspaceId);
  const patch = action === "verify" ? { status: "verified", return_reason: "", verified_at: new Date().toISOString(), verified_by: c.staffId } : { status: "returned", return_reason: text };
  const { data, error } = await db.from("staff_private").update(patch).eq("staff_id", staffId).eq("status", "submitted").select("staff_id");
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "ข้อมูลเปลี่ยนไปแล้ว เปิดใหม่อีกครั้ง" }, { status: 409 });
  return NextResponse.json({ ok: true });
}

// Erase a person's papers and private details (e.g. after they leave). Bank fields stay for past payments.
export async function DELETE(request: NextRequest) {
  const c = await owner(request);
  if (c instanceof NextResponse) return c;
  const staffId = request.nextUrl.searchParams.get("staffId");
  if (!isUuid(staffId)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const db = workspaceDb(c.workspaceId);
  const { data: docs } = await db.from("staff_documents").select("id, path").eq("staff_id", staffId as string);
  await removeDocs(db, docs ?? []);
  await db.from("staff_private").delete().eq("staff_id", staffId as string);
  await logDocView(db, staffId as string, c.staffId, "erase");
  return NextResponse.json({ ok: true });
}
