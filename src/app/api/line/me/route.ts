import { NextResponse, type NextRequest } from "next/server";
import { requireMe } from "@/lib/myWork";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { lineEnabledFor, lineTokenSet, pushLine } from "@/lib/lineDigest";
import { hashKey, record, tooMany } from "@/lib/rateLimit";
import { LIMITS } from "@/lib/rateLimitRules";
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
  // "send me a test": at once, whatever the hour, only to the caller's own chat
  if ((await request.json().catch(() => null))?.test === true) {
    const { data: link } = await workspaceDb(me.workspaceId).from("line_links").select("chat_id").eq("staff_id", me.staffId).eq("active", true).maybeSingle();
    if (!link) return NextResponse.json({ error: "ยังไม่ได้เชื่อม LINE" }, { status: 409 });
    const key = hashKey(me.staffId);
    if (await tooMany("line-test", key, LIMITS.lineTestPerStaffHour)) return NextResponse.json({ error: "ทดสอบบ่อยเกินไป รอสักครู่" }, { status: 429 });
    await record("line-test", key);
    try {
      await pushLine("✅ ทดสอบแจ้งเตือนจากพร้อมโพส — ถ้าเห็นข้อความนี้ แปลว่าเชื่อมต่อใช้งานได้", link.chat_id);
    } catch (err) {
      console.error("line test", err);
      return NextResponse.json({ error: `LINE ไม่รับข้อความ: ${err instanceof Error ? err.message : "ลองใหม่"}` }, { status: 502 });
    }
    return NextResponse.json({ ok: true });
  }
  const code = await createLinkCode(me.workspaceId, { staffId: me.staffId });
  return NextResponse.json({ code, url: await chatLink(code) });
}

export async function DELETE(request: NextRequest) {
  const me = await requireMe(request);
  if (me instanceof NextResponse) return me;
  await workspaceDb(me.workspaceId).from("line_links").update({ active: false }).eq("staff_id", me.staffId).eq("active", true);
  return NextResponse.json({ ok: true });
}
