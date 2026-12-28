import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { imagePath, parseChannel, parsePlan, parseSearch, type Brief, type JobRow, type Summary } from "@/lib/research";
import { ownerOnly, researchCaller, signImages } from "@/lib/researchServer";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

const MAX_ACTIVE = 5;

export async function GET(request: NextRequest) {
  const me = await researchCaller(request);
  if (me instanceof NextResponse) return me;
  // shortcut: newest 200 jobs, filtered in the page; add paging when the library outgrows that
  const { data, error } = await workspaceDb(me.workspaceId)
    .from("research_jobs")
    .select("id, kind, title, status, summary, starred, client_id, created_at")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const rows = data ?? [];
  const pathsOf = (r: (typeof rows)[number]) => ((r.summary as Summary).covers ?? []).map((n) => imagePath(me.workspaceId, r.id, n, "hook"));
  const urls = await signImages(rows.flatMap(pathsOf));
  const jobs: JobRow[] = rows.map((r) => ({
    id: r.id, kind: r.kind, title: r.title, status: r.status, summary: r.summary, starred: r.starred, clientId: r.client_id, createdAt: r.created_at,
    covers: pathsOf(r).map((p) => urls[p]).filter(Boolean),
  }));
  return NextResponse.json({ jobs, canStart: me.isOwner });
}

// Queue a job: { kind: "search" | "channel" | "plan", clientId?, ...form fields } or { rerunOf: id }
export async function POST(request: NextRequest) {
  const me = await researchCaller(request);
  if (me instanceof NextResponse) return me;
  if (!me.isOwner) return ownerOnly();
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const db = workspaceDb(me.workspaceId);

  const { count } = await db.from("research_jobs").select("id", { count: "exact", head: true }).in("status", ["queued", "running"]);
  if ((count ?? 0) >= MAX_ACTIVE) return NextResponse.json({ error: `มีงานรออยู่ ${count} งานแล้ว รอให้เสร็จก่อนค่อยเพิ่ม` }, { status: 429 });

  let row: { kind: string; title: string; brief: Brief; client_id: string | null };
  if (b.rerunOf !== undefined) {
    if (!isUuid(b.rerunOf)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
    const { data: old } = await db.from("research_jobs").select("kind, title, brief, client_id").eq("id", b.rerunOf).maybeSingle();
    if (!old) return NextResponse.json({ error: "ไม่พบงานนี้" }, { status: 404 });
    row = { kind: old.kind, title: old.title, brief: old.brief, client_id: old.client_id };
  } else {
    let clientId: string | null = null;
    let parsed;
    if (b.kind === "plan") {
      const ids = [b.sourceId, ...(Array.isArray(b.viralIds) ? b.viralIds.slice(0, 3) : [])];
      if (!ids.every(isUuid)) return NextResponse.json({ error: "id ไม่ถูกต้อง" }, { status: 400 });
      const { data: used } = await db.from("research_jobs").select("id, kind, title, brief, client_id").in("id", ids).eq("status", "done");
      const source = used?.find((r) => r.id === b.sourceId && r.kind === "channel");
      if (!source) return NextResponse.json({ error: "วางแผนได้จากรายงานช่องที่เสร็จแล้วเท่านั้น" }, { status: 400 });
      clientId = source.client_id;
      parsed = parsePlan(b, source as { id: string; title: string; brief: Brief }, (used ?? []).filter((r) => r.kind === "search").map((r) => r.id));
    } else if (b.kind === "search" || b.kind === "channel") {
      parsed = b.kind === "search" ? parseSearch(b) : parseChannel(b);
      if (b.clientId) {
        const { data: client } = isUuid(b.clientId) ? await db.from("clients").select("id, name").eq("id", b.clientId).maybeSingle() : { data: null };
        if (!client) return NextResponse.json({ error: "ไม่พบลูกค้า" }, { status: 404 });
        clientId = client.id;
        if (parsed.ok) parsed.brief.client = client.name;
      }
    } else return NextResponse.json({ error: "kind ไม่ถูกต้อง" }, { status: 400 });
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    row = { kind: b.kind, title: parsed.title, brief: parsed.brief, client_id: clientId };
  }
  const { data, error } = await db.from("research_jobs").insert({ ...row, created_by: me.staffId }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id });
}
