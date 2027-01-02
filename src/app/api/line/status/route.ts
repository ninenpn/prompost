import { NextResponse, type NextRequest } from "next/server";
import { caller } from "@/lib/draftsServer";
import { workspaceDb } from "@/lib/supabase/workspaceDb";
import { createAdminClient } from "@/lib/supabase/admin";
import { lineEnabledFor, lineTokenSet } from "@/lib/lineDigest";

export const dynamic = "force-dynamic";

// Owner: who has not linked LINE yet, and messages that did not go out.
export async function GET(request: NextRequest) {
  const c = await caller(request);
  if (c instanceof NextResponse) return c;
  if (c.role !== "owner") return NextResponse.json({ error: "owner only" }, { status: 403 });
  const db = workspaceDb(c.workspaceId);
  const since = new Date(Date.now() - 7 * 86400_000).toISOString();
  const [staff, links, sent, failed] = await Promise.all([
    db.from("staff").select("id, name").eq("is_active", true).order("name"),
    db.from("line_links").select("staff_id").eq("active", true).not("staff_id", "is", null),
    db.from("line_outbox").select("id", { count: "exact", head: true }).eq("status", "sent").gte("created_at", since),
    db.from("line_outbox").select("kind, error, created_at").eq("status", "failed").gte("created_at", since).order("created_at", { ascending: false }).limit(10),
  ]);
  const { data: cron } = await createAdminClient().from("cron_key").select("last_used_at").maybeSingle();
  const { data: waiting, count: queued } = await db.from("line_outbox").select("send_after", { count: "exact" }).eq("status", "queued").order("send_after").limit(1);
  const linked = new Set((links.data ?? []).map((l) => l.staff_id));
  return NextResponse.json({
    linked: (staff.data ?? []).filter((s) => linked.has(s.id)).map((s) => s.name),
    missing: (staff.data ?? []).filter((s) => !linked.has(s.id)).map((s) => s.name),
    sent7d: sent.count ?? 0,
    queued: queued ?? 0,
    nextAt: waiting?.[0]?.send_after ?? null,
    enabled: await lineEnabledFor(c.workspaceId),
    token: lineTokenSet(),
    scheduleRanAt: cron?.last_used_at ?? null,
    failed: failed.data ?? [],
  });
}
