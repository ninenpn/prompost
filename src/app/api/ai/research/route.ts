import { NextResponse } from "next/server";
import { requireAiToken } from "@/lib/aiAuth";
import { isUuid } from "@/lib/aiApi";
import { imagePath, summarize, type Brief, type ResearchResult } from "@/lib/research";
import { RESEARCH_BUCKET } from "@/lib/researchServer";
import { PROMPOST_WORKSPACE_ID, workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

const STALE_MS = 15 * 60_000; // the worker reports every few seconds; silent this long = it died

// The ค้นหาไอเดีย worker (runs on another machine) talks to this one endpoint. Bearer AI_API_TOKEN.
//   { action: "claim" }                          → { job: null } | { job: { id, kind, title, brief }, sources: [...] }
//   { action: "progress", id, progress }         → { active }   false = cancelled, stop working
//   { action: "uploads", id, files: [{n,name}] } → { urls: [{ n, name, url }] }   PUT each JPEG there
//   { action: "finish", id, result } | { action: "fail", id, error } → { active }
export async function POST(request: Request) {
  const denied = requireAiToken(request);
  if (denied) return denied;
  const b = await request.json().catch(() => ({}));
  const db = workspaceDb(PROMPOST_WORKSPACE_ID);
  const now = new Date().toISOString();
  const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status });

  if (b.action === "claim") {
    await db.from("research_jobs").update({ status: "failed", error: "เครื่องประมวลผลหยุดกลางทาง กดทำใหม่ได้", updated_at: now })
      .eq("status", "running").lt("updated_at", new Date(Date.now() - STALE_MS).toISOString());
    const { data: next, error } = await db.from("research_jobs").select("id").eq("status", "queued").order("created_at").limit(1).maybeSingle();
    if (error) return fail(error.message, 500);
    if (!next) return NextResponse.json({ job: null });
    // only one worker wins the row
    const { data: won } = await db.from("research_jobs").update({ status: "running", started_at: now, updated_at: now }).eq("id", next.id).eq("status", "queued").select("id, kind, title, brief");
    const job = won?.[0];
    if (!job) return NextResponse.json({ job: null });
    const brief = job.brief as Brief;
    const ids = job.kind === "plan" ? [brief.source_id, ...(brief.viral_ids ?? [])].filter(isUuid) : [];
    const { data: sources } = ids.length ? await db.from("research_jobs").select("id, kind, title, brief, result").in("id", ids) : { data: [] };
    return NextResponse.json({ job, sources: sources ?? [] });
  }

  if (!isUuid(b.id)) return fail("id ไม่ถูกต้อง");
  // every report applies only while the job is still running, so a cancelled job stays cancelled
  const report = async (values: Record<string, unknown>) => {
    const { data, error } = await db.from("research_jobs").update({ ...values, updated_at: now }).eq("id", b.id).eq("status", "running").select("id");
    return error ? fail(error.message, 500) : NextResponse.json({ active: (data ?? []).length === 1 });
  };

  switch (b.action) {
    case "progress":
      return Array.isArray(b.progress) && b.progress.length <= 20 ? report({ progress: b.progress }) : fail("progress ไม่ถูกต้อง");
    case "fail":
      return report({ status: "failed", error: String(b.error || "ไม่สำเร็จ").slice(0, 500) });
    case "finish": {
      const r = b.result as ResearchResult | undefined;
      if (!r || typeof r !== "object" || !(r.synthesis || r.report || r.plan)) return fail("result ไม่ถูกต้อง");
      return report({ status: "done", result: r, summary: summarize(r), error: "" });
    }
    case "uploads": {
      const files = b.files as { n: number; name: "hook" | "story" }[];
      if (!Array.isArray(files) || files.length > 60 || !files.every((f) => Number.isInteger(f?.n) && f.n > 0 && f.n < 100 && (f.name === "hook" || f.name === "story"))) return fail("files ไม่ถูกต้อง");
      const { data: job } = await db.from("research_jobs").select("id").eq("id", b.id).eq("status", "running").maybeSingle();
      if (!job) return fail("งานนี้ไม่ได้กำลังทำอยู่", 409);
      const bucket = db.storage.from(RESEARCH_BUCKET);
      const urls = await Promise.all(files.map(async (f) => ({ ...f, url: (await bucket.createSignedUploadUrl(imagePath(PROMPOST_WORKSPACE_ID, b.id, f.n, f.name), { upsert: true })).data?.signedUrl })));
      return NextResponse.json({ urls });
    }
    default:
      return fail("action ไม่ถูกต้อง");
  }
}
