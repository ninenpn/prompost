import { NextResponse } from "next/server";
import { ROLE_SHORT, checkAnswers, checkStep1, isJobRole, lineKey, normalizePhone, photoBytes } from "@/lib/jobs";
import { createAdminClient } from "@/lib/supabase/admin";
import { LIMITS, clientIp } from "@/lib/rateLimitRules";
import { hashKey, record, tooMany } from "@/lib/rateLimit";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { JOBS_WORKSPACE_ID, findExisting, loadOpenings } from "@/lib/jobsServer";

export const dynamic = "force-dynamic";

const dupMessage = (role: "editor" | "creator") =>
  `เบอร์โทรหรือ Line ID นี้สมัครตำแหน่ง ${ROLE_SHORT[role]} ไว้แล้ว สมัครได้คนละ 1 ตำแหน่ง หากต้องการแก้ไขข้อมูลหรือเปลี่ยนตำแหน่ง ทักแชท LINE ที่คุณใช้ติดต่อเรา`;

// Public job applications.
//   { action: "check", phone, lineId }      → tells early (after step 1) if they applied already
//   { action: "submit", role, step1, answers, consent, linksPublic } → saves the application
export async function POST(request: Request) {
  const ip = hashKey(clientIp(request.headers));
  const b = await request.json().catch(() => ({}));

  if (b.action === "check") {
    if (await tooMany("job-check", ip, LIMITS.jobCheckPerIp)) return NextResponse.json({ error: "ลองหลายครั้งเกินไป รอสักครู่แล้วลองใหม่" }, { status: 429 });
    await record("job-check", ip);
    const role = await findExisting(normalizePhone(String(b.phone ?? "")), String(b.lineId ?? ""));
    return NextResponse.json(role ? { taken: role, error: dupMessage(role) } : { taken: null });
  }

  if (await tooMany("job-apply", ip, LIMITS.jobApplyPerIpHour)) return NextResponse.json({ error: "ส่งหลายครั้งเกินไป ลองใหม่ภายหลัง" }, { status: 429 });
  if (typeof b.website === "string" && b.website.trim()) return NextResponse.json({ ok: true, refNo: 0 }); // honeypot
  if (!isJobRole(b.role)) return NextResponse.json({ error: "ไม่พบตำแหน่งที่สมัคร" }, { status: 400 });
  const role: "editor" | "creator" = b.role;
  const openings = await loadOpenings();
  if (!openings[role].isOpen) return NextResponse.json({ error: "ตำแหน่งนี้ปิดรับสมัครแล้ว" }, { status: 400 });

  const s1 = checkStep1(b.step1 ?? {});
  if (!s1.ok) return NextResponse.json({ error: s1.error, step: 1 }, { status: 400 });
  const ans = checkAnswers(role, b.answers);
  if (!ans.ok) return NextResponse.json({ error: ans.error, step: 2 }, { status: 400 });
  if (b.linksPublic !== true) return NextResponse.json({ error: "ติ๊กยืนยันว่าลิงก์ผลงานเปิดให้ทุกคนดูได้แล้ว", step: 3 }, { status: 400 });
  if (b.consent !== true) return NextResponse.json({ error: "ติ๊กยินยอมให้เก็บข้อมูลเพื่อใช้คัดเลือกงาน", step: 3 }, { status: 400 });

  const photo = photoBytes(b.photo);
  if (!photo) return NextResponse.json({ error: b.photo ? "รูปโปรไฟล์ไม่ถูกต้อง ลองเลือกรูปใหม่" : "อัปโหลดรูปโปรไฟล์ก่อนส่งใบสมัคร", step: 1 }, { status: 400 });

  const v = s1.value;
  const taken = await findExisting(v.phone, v.lineId);
  if (taken) return NextResponse.json({ error: dupMessage(taken), taken }, { status: 409 });

  const { data, error } = await workspaceDb(JOBS_WORKSPACE_ID)
    .from("job_applications")
    .insert({
      workspace_id: JOBS_WORKSPACE_ID,
      role,
      full_name: v.fullName,
      nickname: v.nickname,
      age: Number(v.age),
      phone: v.phone,
      line_id: v.lineId,
      line_key: lineKey(v.lineId),
      province: v.province,
      vehicle: v.vehicle,
      phone_model: v.phoneModel,
      edit_device: v.editDevice.join(","),
      start_when: v.startWhen,
      expected_salary: v.expectedSalary,
      answers: ans.value,
      consent: true,
      utm: typeof b.utm === "string" ? b.utm.slice(0, 60) : "",
      history: [{ at: new Date().toISOString(), by: "ผู้สมัคร", from: "", to: "new" }],
    })
    .select("id, ref_no")
    .single();
  if (error) {
    // two tabs submitting at once: the unique index catches the second one
    if (/duplicate key/.test(error.message)) return NextResponse.json({ error: dupMessage((await findExisting(v.phone, v.lineId)) ?? role) }, { status: 409 });
    return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  if (data?.id) {
    // the application is already saved; a failed photo upload must not lose it
    const path = `${JOBS_WORKSPACE_ID}/${data.id}.jpg`;
    const up = await createAdminClient().storage.from("job-photos").upload(path, photo, { contentType: "image/jpeg", upsert: true });
    if (!up.error) await workspaceDb(JOBS_WORKSPACE_ID).from("job_applications").update({ photo_path: path }).eq("id", data.id);
  }
  await record("job-apply", ip);
  return NextResponse.json({ ok: true, refNo: data?.ref_no ?? 0 });
}
