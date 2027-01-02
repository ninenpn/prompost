import { NextResponse } from "next/server";
import { cronAuthorized } from "@/lib/cronAuth";
import { flushLine, queueClientReminders } from "@/lib/lineNotifyServer";

export const dynamic = "force-dynamic";

// Called every 5 minutes by Supabase Cron (migrations 0077, 0080); see cronAuthorized for the keys.
async function run(request: Request) {
  if (!(await cronAuthorized(request))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  await queueClientReminders().catch((err) => console.error("client reminders", err));
  return NextResponse.json(await flushLine());
}

export const GET = run;
export const POST = run;
