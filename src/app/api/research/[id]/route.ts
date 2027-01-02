import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/aiApi";
import { imagePath, type ResearchResult } from "@/lib/research";
import { RESEARCH_BUCKET, ownerOnly, researchCaller, signImages } from "@/lib/researchServer";
import { workspaceDb } from "@/lib/supabase/workspaceDb";

export const dynamic = "force-dynamic";

type Ctx = { params: { id: string } };
const notFound = () => NextResponse.json({ error: "ไม่พบงานนี้" }, { status: 404 });

export async function GET(request: NextRequest, { params }: Ctx) {
  const me = await researchCaller(request);
  if (me instanceof NextResponse) return me;
  if (!isUuid(params.id)) return notFound();
  const db = workspaceDb(me.workspaceId);
  const { data: r, error } = await db.from("research_jobs").select("*").eq("id", params.id).maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!r) return notFound();

  const clips = (r.result as ResearchResult | null)?.clips ?? [];
  const wanted = clips.flatMap((c) => (["hook", "story"] as const).filter((k) => c[`${k}_img`]).map((k) => ({ key: `${c.n}-${k}`, path: imagePath(me.workspaceId, r.id, c.n, k) })));
  const urls = await signImages(wanted.map((w) => w.path));
  const images = Object.fromEntries(wanted.filter((w) => urls[w.path]).map((w) => [w.key, urls[w.path]]));
  return NextResponse.json({
    job: {
      id: r.id, kind: r.kind, title: r.title, brief: r.brief, status: r.status, progress: r.progress, result: r.result, error: r.error,
      starred: r.starred, clientId: r.client_id, startedAt: r.started_at, createdAt: r.created_at, updatedAt: r.updated_at,
    },
    images,
    canStart: me.isOwner,
  });
}

// { starred } by anyone who can see the page; { cancel: true } by the owner
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const me = await researchCaller(request);
  if (me instanceof NextResponse) return me;
  if (!isUuid(params.id)) return notFound();
  const b = await request.json().catch(() => ({}));
  const db = workspaceDb(me.workspaceId);
  if (b.cancel === true) {
    if (!me.isOwner) return ownerOnly();
    const { data, error } = await db.from("research_jobs").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", params.id).in("status", ["queued", "running"]).select("id");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!data?.length) return NextResponse.json({ error: "งานนี้จบไปแล้ว" }, { status: 409 });
    return NextResponse.json({ ok: true });
  }
  if (typeof b.starred !== "boolean") return NextResponse.json({ error: "ข้อมูลไม่ถูกต้อง" }, { status: 400 });
  const { data, error } = await db.from("research_jobs").update({ starred: b.starred }).eq("id", params.id).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return data?.length ? NextResponse.json({ ok: true }) : notFound();
}

export async function DELETE(request: NextRequest, { params }: Ctx) {
  const me = await researchCaller(request);
  if (me instanceof NextResponse) return me;
  if (!me.isOwner) return ownerOnly();
  if (!isUuid(params.id)) return notFound();
  const db = workspaceDb(me.workspaceId);
  const { data, error } = await db.from("research_jobs").delete().eq("id", params.id).neq("status", "running").select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "ไม่พบงานนี้ หรือยังทำอยู่ (ยกเลิกก่อนแล้วค่อยลบ)" }, { status: 409 });
  const dir = `${me.workspaceId}/${params.id}`;
  const { data: files } = await db.storage.from(RESEARCH_BUCKET).list(dir);
  if (files?.length) await db.storage.from(RESEARCH_BUCKET).remove(files.map((f) => `${dir}/${f.name}`));
  return NextResponse.json({ ok: true });
}
