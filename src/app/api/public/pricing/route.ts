import { NextResponse } from "next/server";
import { BUSINESS_TYPES, CALL_TIMES } from "@/lib/salePage";
import { normalizePhone, validPhone } from "@/lib/waitlist";
import { LIMITS, clientIp } from "@/lib/rateLimitRules";
import { hashKey, record, tooMany } from "@/lib/rateLimit";
import { workspaceDb, PROMPOST_WORKSPACE_ID } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// "Call me back" on the public price page.
export async function POST(request: Request) {
  const ip = hashKey(clientIp(request.headers));
  if (await tooMany("sale-lead", ip, LIMITS.saleLeadPerIpHour)) return NextResponse.json({ error: "ส่งหลายครั้งเกินไป ลองใหม่ภายหลัง" }, { status: 429 });
  const b = await request.json().catch(() => ({}));
  if (text(b.website, 50)) return NextResponse.json({ ok: true }); // honeypot: bots fill the hidden field
  const name = text(b.name, 120);
  const business = text(b.businessName, 120);
  const phone = normalizePhone(text(b.phone, 30));
  if (!name) return NextResponse.json({ error: "กรอกชื่อผู้ติดต่อ" }, { status: 400 });
  if (!business) return NextResponse.json({ error: "กรอกชื่อร้าน" }, { status: 400 });
  if (!validPhone(phone)) return NextResponse.json({ error: "กรอกเบอร์โทร 9–10 หลัก ขึ้นต้นด้วย 0" }, { status: 400 });
  if (b.consent !== true) return NextResponse.json({ error: "ติ๊กยินยอมเพื่อให้เราติดต่อกลับได้" }, { status: 400 });

  const db = workspaceDb(PROMPOST_WORKSPACE_ID);
  const { data: area } = await db.from("branches").select("id, name").eq("id", text(b.areaId, 40)).eq("sale_visible", true).maybeSingle();
  if (!area) return NextResponse.json({ error: "เลือกจังหวัดของร้าน" }, { status: 400 });

  // pressing send twice (or sending again the same day) keeps one entry
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { data: same } = await db.from("sale_leads").select("id").eq("phone", phone).gte("created_at", since).limit(1);
  if (!same?.length) {
    const { error } = await db.from("sale_leads").insert({
      workspace_id: PROMPOST_WORKSPACE_ID, area_id: area.id, area_name: area.name, name, business_name: business, phone,
      line_id: text(b.lineId, 80), package: b.package === 20 || b.package === 30 ? b.package : 0,
      business_type: BUSINESS_TYPES.includes(b.businessType) ? b.businessType : "", call_time: CALL_TIMES.includes(b.callTime) ? b.callTime : "", consent: true,
    });
    if (error) return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  }
  await record("sale-lead", ip);
  return NextResponse.json({ ok: true });
}
