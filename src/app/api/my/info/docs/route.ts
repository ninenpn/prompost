import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { requireMe } from "@/lib/myWork";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { DOC_LABEL, MAX_DOC_BYTES, sniffDoc, type DocKind } from "@/lib/staffInfo";
import { backToDraft, readStaffRecord, removeDocs } from "@/lib/staffInfoServer";

export const dynamic = "force-dynamic";

// Upload / remove my own identity documents (private bucket).
export async function POST(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const kind = String(form?.get("kind") ?? "");
  if (!(file instanceof File) || !Object.hasOwn(DOC_LABEL, kind)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  if (file.size > MAX_DOC_BYTES) return NextResponse.json({ error: "ไฟล์ใหญ่เกิน 4 MB" }, { status: 400 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffDoc(bytes);
  if (!type) return NextResponse.json({ error: "รับเฉพาะรูป JPG / PNG หรือ PDF" }, { status: 400 });

  const db = workspaceDb(me.workspaceId);
  const rec = await readStaffRecord(db, me.staffId);
  if (!rec) return NextResponse.json({ error: "not found" }, { status: 404 });
  if (rec.docs.length >= 10) return NextResponse.json({ error: "แนบได้ไม่เกิน 10 ไฟล์ ลบไฟล์เก่าก่อน" }, { status: 400 });
  const path = `${me.workspaceId}/${me.staffId}/${randomUUID()}.${type.ext}`;
  const store = createAdminClient().storage.from("staff-docs");
  const up = await store.upload(path, bytes, { contentType: type.mime });
  if (up.error) return NextResponse.json({ error: "อัปโหลดไม่สำเร็จ" }, { status: 500 });
  const { error } = await db.from("staff_documents").insert({ staff_id: me.staffId, kind: kind as DocKind, path, name: file.name.slice(0, 120), mime: type.mime, size: file.size });
  if (error) {
    await store.remove([path]);
    return NextResponse.json({ error: "อัปโหลดไม่สำเร็จ" }, { status: 500 });
  }
  await backToDraft(db, me.staffId);
  return NextResponse.json(await readStaffRecord(db, me.staffId));
}

export async function DELETE(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  const id = request.nextUrl.searchParams.get("id");
  if (!isUuid(id)) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const db = workspaceDb(me.workspaceId);
  const { data: doc } = await db.from("staff_documents").select("id, path").eq("id", id as string).eq("staff_id", me.staffId).maybeSingle();
  if (!doc) return NextResponse.json({ error: "not found" }, { status: 404 });
  await removeDocs(db, [doc]);
  await backToDraft(db, me.staffId);
  return NextResponse.json(await readStaffRecord(db, me.staffId));
}
