import { NextResponse, type NextRequest } from "next/server";
import { requireMe } from "@/lib/myWork";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { cleanInfo, missingForSubmit } from "@/lib/staffInfo";
import { backToDraft, readStaffRecord } from "@/lib/staffInfoServer";

export const dynamic = "force-dynamic";

// My own personal details. PUT saves; with submit:true it also sends them to the owner.
export async function GET(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  const rec = await readStaffRecord(workspaceDb(me.workspaceId), me.staffId);
  return rec ? NextResponse.json(rec) : NextResponse.json({ error: "not found" }, { status: 404 });
}

export async function PUT(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ error: "invalid request" }, { status: 400 });
  const info = cleanInfo(body.info);
  const db = workspaceDb(me.workspaceId);
  const before = await readStaffRecord(db, me.staffId);
  if (!before) return NextResponse.json({ error: "not found" }, { status: 404 });
  const changed = (Object.keys(info) as (keyof typeof info)[]).some((k) => info[k] !== before.info[k]);

  const { error } = await db.from("staff_private").upsert(
    {
      staff_id: me.staffId, legal_name: info.legalName, id_number: info.idNumber, birth_date: info.birthDate || null,
      id_address: info.idAddress, current_address: info.currentAddress,
      emergency_name: info.emergencyName, emergency_relation: info.emergencyRelation, emergency_phone: info.emergencyPhone,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "staff_id" },
  );
  if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ" }, { status: 500 });
  const bank = await db.from("staff").update({ bank_name: info.bankName || null, bank_account_no: info.bankAccountNo || null, bank_account_name: info.bankAccountName || null }).eq("id", me.staffId);
  if (bank.error) return NextResponse.json({ error: "บันทึกบัญชีธนาคารไม่สำเร็จ" }, { status: 500 });
  if (changed) await backToDraft(db, me.staffId);

  if (body.submit === true) {
    const missing = missingForSubmit(info, before.docs.map((d) => d.kind));
    if (missing.length) return NextResponse.json({ error: `บันทึกแล้ว แต่ยังส่งตรวจไม่ได้ — ขาด: ${missing.join(", ")}` }, { status: 400 });
    if (body.consent !== true) return NextResponse.json({ error: "บันทึกแล้ว — กรุณาติ๊กยินยอมก่อนส่งตรวจ" }, { status: 400 });
    const now = new Date().toISOString();
    const sent = await db.from("staff_private").update({ status: "submitted", return_reason: "", consent_at: now, submitted_at: now }).eq("staff_id", me.staffId).neq("status", "verified");
    if (sent.error) return NextResponse.json({ error: "ส่งตรวจไม่สำเร็จ" }, { status: 500 });
  }
  return NextResponse.json(await readStaffRecord(db, me.staffId));
}
