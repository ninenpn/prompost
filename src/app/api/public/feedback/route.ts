import { NextResponse } from "next/server";
import { checkFeedback, getEvent, isUuidV } from "@/lib/feedback";
import { FEEDBACK_WORKSPACE_ID, isEventOpen } from "@/lib/feedbackServer";
import { LIMITS, clientIp } from "@/lib/rateLimitRules";
import { hashKey, record, tooMany } from "@/lib/rateLimit";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

// Public event evaluation: { event, clientKey, name?, team?, answers }
export async function POST(request: Request) {
  const ip = hashKey(clientIp(request.headers));
  if (await tooMany("event-feedback", ip, LIMITS.feedbackPerIpHour)) return NextResponse.json({ error: "มีคนส่งพร้อมกันเยอะ รอสักครู่แล้วลองใหม่" }, { status: 429 });
  const b = (await request.json().catch(() => null)) ?? {};
  if (typeof b.website === "string" && b.website.trim()) return NextResponse.json({ ok: true }); // honeypot
  const ev = getEvent(b.event);
  if (!ev || !isUuidV(b.clientKey)) return NextResponse.json({ error: "ไม่พบแบบประเมินนี้" }, { status: 400 });
  if (!(await isEventOpen(ev.key))) return NextResponse.json({ error: "ปิดรับแบบประเมินแล้ว" }, { status: 400 });
  const c = checkFeedback(ev, b.answers);
  if (!c.ok) return NextResponse.json({ error: c.error, key: c.key }, { status: 400 });

  const { error } = await workspaceDb(FEEDBACK_WORKSPACE_ID)
    .from("event_feedback")
    .insert({ event: ev.key, client_key: b.clientKey, name: text(b.name, 80), team: text(b.team, 80), answers: c.value });
  // the same phone retrying after a lost reply: it is already saved
  if (error && error.code !== "23505") return NextResponse.json({ error: "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง" }, { status: 500 });
  await record("event-feedback", ip);
  return NextResponse.json({ ok: true });
}
