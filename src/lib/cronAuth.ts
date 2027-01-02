// SERVER-ONLY. Who may call the scheduled endpoints: "Authorization: Bearer <key>", where the key
// is CRON_SECRET (Vercel Cron, GitHub) or the database's own key (Supabase Cron, migration 0080).
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const same = (given: string, key: string) => {
  const a = Buffer.from(given);
  const b = Buffer.from(`Bearer ${key}`);
  return a.length === b.length && timingSafeEqual(a, b);
};

export async function cronAuthorized(request: Request): Promise<boolean> {
  const given = request.headers.get("authorization") ?? "";
  if (!given.startsWith("Bearer ")) return false;
  if (process.env.CRON_SECRET && same(given, process.env.CRON_SECRET)) return true;
  const db = createAdminClient();
  const { data } = await db.from("cron_key").select("key").maybeSingle();
  if (!data?.key || !same(given, data.key as string)) return false;
  await db.from("cron_key").update({ last_used_at: new Date().toISOString() }).eq("one", true); // shows on Settings that the schedule runs
  return true;
}
