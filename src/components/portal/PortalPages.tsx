import Link from "@/components/ui/Link";
import { ChevronRight, ClipboardCheck, Info } from "lucide-react";
import { portalGate, staffOfWorkspace } from "@/lib/portalPin";
import { StaffBackBar } from "@/components/portal/StaffBackBar";
import { PortalPinScreen } from "@/components/portal/PortalPinScreen";
import { notFound } from "next/navigation";
import { LinkRevoked } from "@/components/portal/LinkRevoked";
import { PortalHeader } from "@/components/portal/PortalHeader";
import { PortalTabs } from "@/components/portal/PortalTabs";
import { PortalReviewFeed } from "@/components/portal/PortalReviewFeed";
import { PortalPlanDeck } from "@/components/portal/PortalPlanDeck";
import { loadPortalClient } from "@/lib/portalData";
import { DriveGrid, type ClipBadge } from "@/components/portal/DriveGrid";
import { RefreshOnReturn } from "@/components/portal/RefreshOnReturn";
import { signedDraftUrls } from "@/lib/draftsServer";
import { createAdminClient } from "@/lib/supabase/admin";

// Client-link tabs other than home and info.

export async function PortalReviewPage({ clientKey, basePath }: { clientKey: string; basePath: string }) {
  const portal = await loadPortalClient(clientKey);
  if (!portal) notFound();
  if (!portal.client.portal_enabled) return <LinkRevoked />;
  // the client's PIN (staff of this workspace skip it)
  const gate = await portalGate(portal.client);
  if (gate !== "open") return <PortalPinScreen clientKey={clientKey} clientName={portal.client.name} mode={gate} />;
  const staffView = await staffOfWorkspace(portal.client.workspace_id);
  return (
    <div className="h-[100dvh] bg-gray-950 pb-16">
      {staffView && <StaffBackBar />}
      <PortalReviewFeed clientKey={clientKey} />
      <PortalTabs basePath={basePath} active="profile" badges={portal.badges} brands={portal.brands} />
    </div>
  );
}

export async function PortalPlanPage({ clientKey, basePath }: { clientKey: string; basePath: string }) {
  const portal = await loadPortalClient(clientKey);
  if (!portal) notFound();
  if (!portal.client.portal_enabled) return <LinkRevoked />;
  // the client's PIN (staff of this workspace skip it)
  const gate = await portalGate(portal.client);
  if (gate !== "open") return <PortalPinScreen clientKey={clientKey} clientName={portal.client.name} mode={gate} />;
  const staffView = await staffOfWorkspace(portal.client.workspace_id);
  const { data } = await createAdminClient()
    .from("tasks")
    .select("id, title, script_text, ref_link, content_category, revision_count")
    .eq("client_id", portal.client.id)
    .eq("type", "plan")
    .order("title");
  // plans the client already asked to change wait for the team; show the untouched ones first
  const cards = (data ?? [])
    .sort((a, b) => (a.revision_count ?? 0) - (b.revision_count ?? 0))
    .map((t) => ({ id: t.id, title: t.title, script: t.script_text, ref: t.ref_link, category: t.content_category }));
  return (
    <div className="min-h-screen bg-gray-50 px-4 pb-28 pt-8">
      {staffView && <StaffBackBar />}
      <div className="mx-auto max-w-2xl space-y-5">
        <PortalHeader title="แผนคอนเทนต์" logo={portal.logo} subtitle={portal.client.name} />
        <PortalPlanDeck clientKey={clientKey} cards={cards} />
      </div>
      <PortalTabs basePath={basePath} active="plan" badges={portal.badges} brands={portal.brands} />
    </div>
  );
}

// Where a clip is, in the client's words (shown on every tile of the home grid)
function clipBadge(t: { type: string; final_url: string | null; revision_count: number | null }): ClipBadge {
  if (t.type === "pending") return { label: "รอคุณตรวจ", tone: "amber" };
  if (t.type === "approved") return t.final_url?.trim() ? { label: "เสร็จแล้ว", tone: "emerald" } : { label: "รอ Editor อัป Drive", tone: "sky" };
  if (t.type === "posted") return { label: "โพสแล้ว", tone: "emerald" };
  if ((t.revision_count ?? 0) > 0) return { label: "กำลังแก้ตามที่สั่ง", tone: "rose" };
  return { label: "กำลังตัดต่อ", tone: "gray" };
}
const CLIP_ORDER: Record<string, number> = { pending: 0, approved: 1, edit: 2, qc: 2, posted: 3 };

// The client link's home: every clip from editing onwards with where it is now. Clips
// waiting for the client open the review screen; approved ones play the draft until the
// Drive file is there; finished ones play from Drive.
export async function PortalFilesPage({ clientKey, basePath }: { clientKey: string; basePath: string }) {
  const portal = await loadPortalClient(clientKey);
  if (!portal) notFound();
  if (!portal.client.portal_enabled) return <LinkRevoked />;
  // the client's PIN (staff of this workspace skip it)
  const gate = await portalGate(portal.client);
  if (gate !== "open") return <PortalPinScreen clientKey={clientKey} clientName={portal.client.name} mode={gate} />;
  const staffView = await staffOfWorkspace(portal.client.workspace_id);
  const db = createAdminClient();
  const { data } = await db
    .from("tasks")
    .select("id, title, type, final_url, cover_url, post_date, post_by, edit_date, revision_count")
    .eq("client_id", portal.client.id)
    .in("type", ["edit", "qc", "pending", "approved", "posted"])
    .order("edit_date", { ascending: false });
  const all = (data ?? []).sort((a, b) => (CLIP_ORDER[a.type] ?? 9) - (CLIP_ORDER[b.type] ?? 9));
  // the latest draft of clips the client can watch now (waiting for them, or approved without the Drive file)
  const watch = all.filter((t) => t.type === "pending" || (t.type === "approved" && !t.final_url?.trim())).map((t) => t.id);
  const { data: drafts } = watch.length
    ? await db.from("task_drafts").select("task_id, version, path").in("task_id", watch).is("removed_at", null).order("version", { ascending: false })
    : { data: [] as { task_id: string; version: number; path: string }[] };
  const latest = new Map<string, string>();
  for (const d of drafts ?? []) if (!latest.has(d.task_id)) latest.set(d.task_id, d.path);
  const signed = await signedDraftUrls([...latest.values()]);
  const draftOf = (id: string) => (latest.has(id) ? signed.get(latest.get(id)!) ?? null : null);
  // a clip waiting for the client but with no draft uploaded yet is not shown as "รอคุณตรวจ"
  const clips = all.filter((t) => t.type !== "pending" || latest.has(t.id));
  const done = clips.filter((t) => t.type === "approved" || t.type === "posted").length;
  const posted = clips.filter((t) => t.type === "posted").length;
  const toReview = clips.filter((t) => t.type === "pending").length;
  return (
    <div className="min-h-screen bg-gray-50 pb-28 pt-8">
      {staffView && <StaffBackBar />}
      <RefreshOnReturn />
      <div className="mx-auto max-w-2xl space-y-5">
        <div className="px-4">
          <PortalHeader title={portal.client.name} logo={portal.logo} subtitle="โปรไฟล์" />
        </div>
        <div className="grid grid-cols-3 gap-2 px-4 text-center">
          {[["คลิปที่อนุมัติแล้ว", done], ["โพสแล้ว", posted], ["รอคุณตรวจ", toReview]].map(([label, n]) => (
            <div key={label as string} className="rounded-2xl bg-white p-3 shadow-card">
              <p className="text-xl font-bold tabular-nums text-gray-900">{n}</p>
              <p className="text-[11px] text-gray-500">{label}</p>
            </div>
          ))}
        </div>
        {toReview > 0 && (
          <div className="px-4">
            <Link href={`${basePath}/review`} className="flex items-center justify-between rounded-2xl bg-amber-400 px-4 py-3.5 text-gray-900 shadow-card">
              <span className="flex items-center gap-2 text-sm font-semibold"><ClipboardCheck size={18} /> มี {toReview} คลิปรอคุณตรวจ — ตรวจเลย</span>
              <ChevronRight size={18} />
            </Link>
          </div>
        )}
        <div className="px-4">
          <Link href={`${basePath}/info`} className="flex items-center justify-between rounded-2xl bg-white px-4 py-3.5 shadow-card">
            <span className="flex items-center gap-2 text-sm font-semibold text-gray-800"><Info size={18} className="text-brand-500" /> ข้อมูลของฉัน · แพ็คเกจ · เอกสาร</span>
            <ChevronRight size={18} className="text-gray-300" />
          </Link>
        </div>
        <h2 className="px-4 text-sm font-semibold text-gray-700">คลิปทั้งหมด</h2>
        {clips.length === 0 ? (
          <p className="mx-4 rounded-2xl bg-white p-10 text-center text-sm text-gray-400 shadow-card">ยังไม่มีคลิป — เมื่อทีมงานเริ่มตัดต่อ คลิปจะขึ้นที่นี่พร้อมสถานะ</p>
        ) : (
          <DriveGrid
            clips={clips.map((t) => ({
              id: t.id,
              title: t.title,
              finalUrl: t.final_url?.trim() ? t.final_url : null,
              coverUrl: t.cover_url,
              posted: t.type === "posted",
              postDate: t.post_date,
              postBy: t.post_by,
              badge: clipBadge(t),
              draftUrl: draftOf(t.id),
              reviewHref: t.type === "pending" ? `${basePath}/review?clip=${t.id}` : undefined,
              note: t.type === "posted" ? "โพสแล้ว · แตะเพื่อเล่น" : t.type === "edit" || t.type === "qc" ? "ทีมงานกำลังทำ" : undefined,
            }))}
            postApi={staffView ? undefined : { clientKey }}
          />
        )}
      </div>
      <PortalTabs basePath={basePath} active="profile" badges={portal.badges} brands={portal.brands} />
    </div>
  );
}
