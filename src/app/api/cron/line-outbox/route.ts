import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { flushLine, queueClientReminders } from "@/lib/lineNotifyServer";

export const dynamic = "force-dynamic";

// Called every 5 minutes by Supabase Cron (migration 0077), with "Authorization: Bearer $CRON_SECRET".
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await queueClientReminders().catch((err) => console.error("client reminders", err));
  return NextResponse.json(await flushLine());
}

export const GET = run;
export const POST = run;
