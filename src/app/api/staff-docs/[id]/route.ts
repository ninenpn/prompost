import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { caller } from "@/lib/draftsServer";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { logDocView } from "@/lib/staffInfoServer";

export const dynamic = "force-dynamic";

// Open one document: its owner or the business owner, through a link that lasts 5 minutes.
export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const c = await caller(request);
  if (c instanceof NextResponse) return c;
  if (!isUuid(params.id)) return NextResponse.json({ error: "not found" }, { status: 404 });
  const db = workspaceDb(c.workspaceId);
  const { data: doc } = await db.from("staff_documents").select("id, staff_id, path").eq("id", params.id).maybeSingle();
  if (!doc || (doc.staff_id !== c.staffId && c.role !== "owner")) return NextResponse.json({ error: "not found" }, { status: 404 });
  const { data } = await createAdminClient().storage.from("staff-docs").createSignedUrl(doc.path, 300);
  if (!data?.signedUrl) return NextResponse.json({ error: "เปิดไฟล์ไม่ได้" }, { status: 500 });
  await logDocView(db, doc.staff_id, c.staffId, "open", doc.id);
  return NextResponse.redirect(data.signedUrl);
}
