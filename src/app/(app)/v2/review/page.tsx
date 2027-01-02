"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "@/components/ui/Link";
import { ArrowLeft, CheckCircle2, Download, Inbox, Play, Upload, X } from "lucide-react";
import { DraftUploadButton } from "@/components/v2/DraftUploadButton";
import { useAuth } from "@/lib/auth/AuthContext";
import { listClientLogos, listClients, listTasksLite } from "@/lib/supabase/queries";
import { AppGrid, ClientTile } from "@/components/v2/AppGrid";
import type { Client, Task } from "@/lib/types";
import { LoadingView } from "@/components/ui/LoadingView";
import { ReviewFeed, ClientAvatar, clock, unresolved, type FeedComment, type FeedItem } from "@/components/v2/ReviewFeed";
import { getTask } from "@/lib/supabase/queries";
import { isInternalClient } from "@/lib/workflow";
import { notifyTaskEvent, patchTaskWithFlow } from "@/lib/taskFlow";
import { rememberUndo } from "@/lib/undo";
import { cn } from "@/lib/utils";
import { daysSince, waitLevel } from "@/lib/waiting";

type TrackItem = FeedItem & { brief?: string; editDate?: string | null; since?: string | null; sinceApprox?: boolean; askedBy?: string; managed?: boolean };
type DeliverItem = TrackItem;
type Scope = "all" | "managed" | "mine";
type Tab = "review" | "client" | "revise" | "deliver";

// New UI "ตรวจงาน": a story row of clients with drafts waiting (ALL first), then
// a TikTok-style feed of the drafts. The other tabs follow the rest of the
// clips: waiting for the client, waiting for changes, waiting to go to Drive.
export default function V2ReviewPage() {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [deliver, setDeliver] = useState<DeliverItem[]>([]);
  const [waiting, setWaiting] = useState<TrackItem[]>([]);
  const [revising, setRevising] = useState<TrackItem[]>([]);
  const [filter, setFilter] = useState<string>("all");
  const [tab, setTab] = useState<Tab>("review");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  // the client "stories" fold away once you start swiping the clips, so the clip gets the whole screen
  const [stories, setStories] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/drafts/feed", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? String(res.status));
      setItems(data.review);
      setDeliver(data.deliver);
      setWaiting(data.client);
      setRevising(data.revise);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const clients = useMemo(() => byClient(items), [items]);
  // the picked client may have no clip left here
  const picked = clients.some((c) => c.item.clientId === filter) ? filter : "all";
  const shown = picked === "all" ? items : items.filter((i) => i.clientId === picked);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(""), 2500);
  }

  async function pass(item: FeedItem) {
    const t = await getTask(item.taskId);
    if (!t || t.type !== "qc") {
      flash("คลิปนี้เปลี่ยนสถานะไปแล้ว");
      await load();
      return;
    }
    await patchTaskWithFlow(t, { status: "done" });
    setItems((prev) => prev.filter((i) => i.taskId !== item.taskId));
    flash(isInternalClient(item.clientId) ? "ผ่านแล้ว (งานของเราเอง ข้ามลูกค้า)" : "ผ่านแล้ว ส่งให้ลูกค้าตรวจ");
  }

  async function comment(item: FeedItem, at: number | null, body: string) {
    const res = await fetch("/api/drafts/comment", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: item.taskId, draftId: item.draft.id, atSeconds: at, body }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return window.alert(data.error ?? "ส่งคอมเมนต์ไม่สำเร็จ");
    const text = at != null && !/^\d\d:\d\d/.test(body) ? body : body;
    setItems((prev) =>
      prev.map((i) => (i.taskId === item.taskId ? { ...i, comments: [...i.comments, { id: data.id, atSeconds: at, body: text, author: "ฉัน", fromClient: false, createdAt: data.createdAt, resolved: false }] } : i)),
    );
  }

  async function removeComment(item: FeedItem, c: FeedComment) {
    const res = await fetch(`/api/drafts/comment?id=${c.id}`, { method: "DELETE" });
    if (!res.ok) return window.alert("ลบคอมเมนต์ไม่สำเร็จ");
    setItems((prev) => prev.map((i) => (i.taskId === item.taskId ? { ...i, comments: i.comments.filter((m) => m.id !== c.id) } : i)));
  }

  async function revise(item: FeedItem) {
    const open = unresolved(item.comments);
    const brief = open.map((m) => (m.atSeconds != null && !/^\d\d:\d\d/.test(m.body) ? `${clock(m.atSeconds)} ${m.body}` : m.body)).join("\n");
    const r = await notifyTaskEvent(item.taskId, "qc_revise", brief);
    if (!r.ok) return window.alert(`ส่งกลับไม่สำเร็จ: ${r.error}`);
    await fetch("/api/drafts/comment", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: item.taskId }) });
    setItems((prev) => prev.filter((i) => i.taskId !== item.taskId));
    rememberUndo({ id: item.taskId, title: item.title, type: "edit", status: "todo", revisionCount: item.revisionCount } as Task, { type: "qc", status: "review", revisionCount: item.revisionCount }, `ส่งกลับให้แก้: ${item.title}`);
    flash("ส่งกลับให้ Editor แก้แล้ว");
  }

  return (
    <div className="flex h-[calc(100dvh-4rem)] flex-col bg-gray-950 md:h-[100dvh]">
      {/* header: tabs + story row */}
      <div className="shrink-0 space-y-2 bg-white px-3 pb-2 pt-3">
        <div className="flex items-center gap-2">
          <h1 className="text-base font-semibold text-gray-900">ตรวจงาน</h1>
          <button onClick={() => setUploadOpen(true)} className="flex items-center gap-1 rounded-lg bg-brand-500 px-2.5 py-1.5 text-xs font-semibold text-white">
            <Upload size={13} /> อัปดราฟ
          </button>
          {tab === "review" && clients.length > 0 && !stories && (
            <button onClick={() => setStories(true)} className="rounded-lg border border-gray-200 px-2 py-1.5 text-xs font-medium text-gray-600">ลูกค้า ▾</button>
          )}
        </div>
        <div className="grid grid-cols-4 gap-1 rounded-lg bg-gray-100 p-0.5 text-[11px] font-medium sm:text-xs">
          {([["review", "รอ QC", items.length], ["client", "รอลูกค้าตรวจ", waiting.length], ["revise", "รอแก้", revising.length], ["deliver", "รอส่ง Drive", deliver.length]] as const).map(([k, label, n]) => (
            <button
              key={k}
              onClick={() => {
                setTab(k);
                if (k !== tab) load(); // clips move between the tabs while the page is open
              }}
              className={cn("rounded-md px-1 py-1", tab === k ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}
            >
              <span className="block text-sm font-semibold tabular-nums">{loading ? "…" : n}</span>
              <span className="block truncate">{label}</span>
            </button>
          ))}
        </div>
        {tab === "review" && clients.length > 0 && stories && <ClientStories clients={clients} value={picked} onPick={setFilter} />}
      </div>

      <div className="relative min-h-0 flex-1">
        {loading ? (
          <div className="bg-white">
            <LoadingView />
          </div>
        ) : error ? (
          <p className="p-6 text-center text-sm text-rose-300">{error}</p>
        ) : tab === "review" ? (
          shown.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 text-white/70">
              <Inbox size={36} />
              <p className="text-sm">ไม่มีดราฟรอตรวจ</p>
              <p className="max-w-xs text-center text-xs text-white/40">Editor อัปโหลดดราฟได้จากหน้างานของคลิป แล้วคลิปจะมาขึ้นที่นี่</p>
            </div>
          ) : (
            <ReviewFeed items={shown} variant="team" onFeedScroll={() => setStories(false)} onPass={pass} onComment={comment} onRevise={revise} onDeleteComment={removeComment} />
          )
        ) : tab === "client" ? (
          <TrackList key="client" items={waiting} label="ส่งให้ลูกค้า" empty="ไม่มีคลิปรอลูกค้าตรวจ" note="ส่งให้ลูกค้าแล้ว ยังไม่อนุมัติ — กดชื่อลูกค้าเพื่อเข้าหน้าลูกค้า (มีลิงก์ไว้ส่งตาม)" />
        ) : tab === "revise" ? (
          <TrackList key="revise" items={revising} label="สั่งแก้" empty="ไม่มีคลิปรอแก้" note="ถูกส่งกลับให้แก้ (จาก QC หรือลูกค้า) — Editor อัปเวอร์ชันใหม่แล้วจะกลับไปที่ รอ QC" />
        ) : (
          <DeliverList items={deliver} onDone={(id) => setDeliver((p) => p.filter((x) => x.taskId !== id))} />
        )}
        {uploadOpen && <UploadSheet onClose={() => setUploadOpen(false)} onUploaded={load} />}
        {toast && <span className="absolute left-1/2 top-4 z-20 -translate-x-1/2 rounded-full bg-white px-4 py-2 text-sm font-medium text-gray-900 shadow-lg">{toast}</span>}
      </div>
    </div>
  );
}

function byClient(items: FeedItem[]) {
  const m = new Map<string, { item: FeedItem; count: number }>();
  for (const it of items) {
    const e = m.get(it.clientId);
    if (e) e.count += 1;
    else m.set(it.clientId, { item: it, count: 1 });
  }
  return [...m.values()];
}

// The row of client circles: tap one to see only its clips.
function ClientStories({ clients, value, onPick }: { clients: { item: FeedItem; count: number }[]; value: string; onPick: (id: string) => void }) {
  return (
    <div className="-mx-1 flex shrink-0 gap-3 overflow-x-auto px-1 pb-1">
      <button onClick={() => onPick("all")} className="flex w-16 shrink-0 flex-col items-center gap-1">
        <span className={cn("rounded-full p-[3px]", value === "all" ? "bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600" : "bg-gray-200")}>
          <span className="flex h-14 w-14 items-center justify-center rounded-full border-2 border-white bg-gray-900 text-sm font-bold text-white">ALL</span>
        </span>
        <span className="text-[11px] text-gray-700">ทั้งหมด</span>
      </button>
      {clients.map(({ item, count }) => (
        <button key={item.clientId} onClick={() => onPick(item.clientId)} className="relative flex w-16 shrink-0 flex-col items-center gap-1">
          <span className={cn("rounded-full p-[3px]", value === item.clientId ? "bg-gradient-to-tr from-amber-400 via-rose-500 to-fuchsia-600" : "bg-gray-200")}>
            <span className="block overflow-hidden rounded-full border-2 border-white">
              <ClientAvatar item={item} size="h-14 w-14" />
            </span>
          </span>
          <span className="absolute right-0 top-0 min-w-5 rounded-full border-2 border-white bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{count}</span>
          <span className="w-full truncate text-[11px] text-gray-700">{item.clientName}</span>
        </button>
      ))}
    </div>
  );
}

// The filters of the follow-up lists: whose clips (everyone's, the clients I look after, the
// clips I edit), then which client. Longest waiting first.
function useFollowUp(all: TrackItem[], initial: Scope) {
  const auth = useAuth();
  const [scope, setScope] = useState<Scope>(initial);
  const [client, setClient] = useState("all");
  const of = (k: Scope) => (k === "all" ? all : all.filter((i) => (k === "managed" ? i.managed : i.editorId === auth.staffId)));
  const scoped = of(scope);
  const clients = byClient(scoped).sort((a, b) => b.count - a.count);
  const picked = clients.some((c) => c.item.clientId === client) ? client : "all";
  const items = scoped.filter((i) => picked === "all" || i.clientId === picked).sort((a, b) => (a.since ?? "").localeCompare(b.since ?? ""));
  const filters = (
    <>
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-gray-100 p-0.5 text-xs font-medium">
        {([["all", "ทั้งหมด"], ["managed", "ลูกค้าที่ฉันดูแล"], ["mine", "ที่ฉันตัด"]] as const).map(([k, label]) => (
          <button key={k} onClick={() => setScope(k)} className={cn("rounded-md px-1 py-1.5", scope === k ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}>
            {label} ({of(k).length})
          </button>
        ))}
      </div>
      {clients.length > 0 && <ClientStories clients={clients} value={picked} onPick={setClient} />}
      {items.length === 0 && <p className="py-6 text-center text-sm text-gray-400">{scope === "managed" ? "ไม่มีคลิปของลูกค้าที่คุณดูแล" : "ไม่มีคลิปที่คุณตัดในรายการนี้"}</p>}
    </>
  );
  return { items, filters };
}

// "sent on 2 Jan · waiting 3 days", coloured when it drags on
function Since({ item, label }: { item: TrackItem; label: string }) {
  if (!item.since) return null;
  const days = daysSince(item.since);
  const level = waitLevel(days);
  return (
    <p className={cn("text-xs font-medium", level === "late" ? "text-rose-600" : level === "slow" ? "text-amber-600" : "text-gray-500")}>
      {label}
      {item.askedBy === "client" ? " (ลูกค้า)" : item.askedBy === "qc" ? " (QC)" : ""} {item.sinceApprox ? "ประมาณ " : ""}
      {new Date(item.since).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" })} · {days === 0 ? "วันนี้" : `ค้าง ${days} วัน`}
    </p>
  );
}

// Client-approved clips: the clip's editor downloads the draft, puts the final on
// Drive and pastes the link → the draft file is deleted. "ของฉัน" = clips I edited.
function DeliverList({ items: all, onDone }: { items: DeliverItem[]; onDone: (taskId: string) => void }) {
  const auth = useAuth();
  const [links, setLinks] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState("");
  const [preview, setPreview] = useState<DeliverItem | null>(null);
  const { items, filters } = useFollowUp(all, all.some((i) => i.editorId === auth.staffId) ? "mine" : "all");
  if (all.length === 0)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-white/70">
        <CheckCircle2 size={36} />
        <p className="text-sm">ไม่มีคลิปรอส่ง Drive</p>
      </div>
    );
  return (
    <div className="h-full space-y-3 overflow-y-auto bg-gray-50 p-4">
      <p className="text-xs text-gray-500">ลูกค้าอนุมัติแล้ว — <b>Editor ของคลิป</b>เป็นคนส่ง: โหลดไฟล์ → อัปเข้า Drive ของเรา → วางลิงก์ แล้วลูกค้าจะเห็นลิงก์ Final ทันที (ไฟล์ดราฟในระบบจะถูกลบ) · Outsource ส่งเองจากหน้างานของเขา</p>
      {filters}
      {items.map((it) => (
        <div key={it.taskId} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
          <div className="flex items-center gap-2">
            <ClientAvatar item={it} size="h-9 w-9" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-gray-900">{it.clientName}</p>
              <p className="truncate text-xs text-gray-500">{it.title}</p>
              <p className="truncate text-[11px] text-gray-400">Editor: {it.editorName || "ยังไม่ได้ตั้ง"}</p>
              <Since item={it} label="อนุมัติ" />
            </div>
            {it.draft.url && (
              <button onClick={() => setPreview(it)} className="flex items-center gap-1 rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white">
                <Play size={13} /> ดูคลิป
              </button>
            )}
            {it.draft.downloadUrl && (
              <a href={it.draft.downloadUrl} className="flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-medium text-gray-700">
                <Download size={13} /> โหลด
              </a>
            )}
          </div>
          <div className="flex gap-2">
            <input value={links[it.taskId] ?? ""} onChange={(e) => setLinks({ ...links, [it.taskId]: e.target.value })} placeholder="วางลิงก์ Google Drive ของไฟล์ Final" className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm" />
            <button
              disabled={!links[it.taskId]?.trim() || busy === it.taskId}
              onClick={async () => {
                setBusy(it.taskId);
                const res = await fetch("/api/drafts/deliver", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: it.taskId, finalUrl: links[it.taskId] }) });
                const data = await res.json().catch(() => ({}));
                setBusy("");
                if (!res.ok) return window.alert(data.error ?? "บันทึกไม่สำเร็จ");
                onDone(it.taskId);
              }}
              className="shrink-0 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white disabled:opacity-40"
            >
              {busy === it.taskId ? "…" : "ส่งลิงก์"}
            </button>
          </div>
        </div>
      ))}
      {preview && <ClipPreview item={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

function ClipPreview({ item, onClose }: { item: FeedItem; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-4" onClick={onClose}>
      <div className="w-full max-w-md text-center text-white">
        <p className="truncate text-sm font-semibold">{item.clientName}</p>
        <p className="truncate text-xs text-white/70">{item.title} · v{item.draft.version}</p>
      </div>
      {/* eslint-disable-next-line jsx-a11y/media-has-caption */}
      <video src={item.draft.url} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} className="max-h-[75dvh] max-w-full rounded-xl bg-black" />
      <button onClick={onClose} className="rounded-full bg-white px-5 py-2 text-sm font-medium text-gray-900">ปิด</button>
    </div>
  );
}

// Follow-up lists (waiting for the client / for changes): everyone's clips, grouped by client.
function TrackList({ items: all, label, empty, note }: { items: TrackItem[]; label: string; empty: string; note: string }) {
  const [preview, setPreview] = useState<TrackItem | null>(null);
  const { items, filters } = useFollowUp(all, "all");
  if (all.length === 0)
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 text-white/70">
        <CheckCircle2 size={36} />
        <p className="text-sm">{empty}</p>
      </div>
    );
  return (
    <div className="h-full space-y-3 overflow-y-auto bg-gray-50 p-4">
      <p className="text-xs text-gray-500">{note}</p>
      {filters}
      {items.map((it) => (
        <div key={it.taskId} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
          <div className="flex items-center gap-2">
            <ClientAvatar item={it} size="h-9 w-9" />
            <div className="min-w-0 flex-1">
              <Link href={`/v2/clients/${it.clientId}`} className="block truncate text-sm font-semibold text-gray-900">{it.clientName}</Link>
              <p className="truncate text-xs text-gray-500">{it.title}</p>
              <p className="truncate text-[11px] text-gray-400">
                Editor: {it.editorName || "ยังไม่ได้ตั้ง"}
                {it.revisionCount > 0 && ` · แก้รอบที่ ${it.revisionCount}`}
                {it.editDate && ` · Deadline ${it.editDate}`}
              </p>
              <Since item={it} label={label} />
            </div>
            {it.draft.url && (
              <button onClick={() => setPreview(it)} className="flex shrink-0 items-center gap-1 rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs font-medium text-white">
                <Play size={13} /> ดูคลิป
              </button>
            )}
          </div>
          {it.brief && <p className="whitespace-pre-line rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">{it.brief}</p>}
        </div>
      ))}
      {preview && <ClipPreview item={preview} onClose={() => setPreview(null)} />}
    </div>
  );
}

// "อัปดราฟ" for the in-house team: pick a CLIENT first (icons, like the clients page), then the
// clip of that client in editing / QC, and upload. Mine first, with a switch for everyone's clips.
function UploadSheet({ onClose, onUploaded }: { onClose: () => void; onUploaded: () => void }) {
  const auth = useAuth();
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [logos, setLogos] = useState<Record<string, string>>({});
  const [all, setAll] = useState(false);
  const [clientId, setClientId] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([listTasksLite(), listClients(), listClientLogos().catch(() => ({}) as Record<string, string>)]).then(([t, c, l]) => {
      setTasks(t.filter((x) => x.type === "edit" || x.type === "qc"));
      setClients(c);
      setLogos(l);
    });
  }, []);
  const mine = (t: Task) => t.editorId === auth.staffId || (!t.editorId && t.assigneeId === auth.staffId);
  const scoped = (tasks ?? []).filter((t) => all || mine(t));
  const counts = new Map<string, number>();
  for (const t of scoped) counts.set(t.clientId, (counts.get(t.clientId) ?? 0) + 1);
  const withClips = clients.filter((c) => counts.has(c.id));
  const client = clients.find((c) => c.id === clientId);
  const list = scoped.filter((t) => t.clientId === clientId).sort((a, b) => (a.editDate ?? "").localeCompare(b.editDate ?? ""));
  return (
    <div className="absolute inset-0 z-30 flex items-end bg-black/50" onClick={onClose}>
      <div className="flex max-h-[85%] w-full flex-col rounded-t-2xl bg-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            {client && <button onClick={() => setClientId(null)} className="rounded-full p-1 text-gray-500" aria-label="กลับ"><ArrowLeft size={18} /></button>}
            <p className="truncate text-sm font-semibold text-gray-900">{client ? `อัปดราฟ — ${client.name}` : "อัปดราฟ — เลือกลูกค้า"}</p>
          </div>
          <button onClick={onClose} className="rounded-full p-1 text-gray-400" aria-label="ปิด"><X size={18} /></button>
        </div>
        {!client && (
          <div className="px-4 py-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-0.5 text-xs font-medium">
              <button onClick={() => setAll(false)} className={cn("rounded-md py-1.5", !all ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}>คลิปที่ฉันตัด</button>
              <button onClick={() => setAll(true)} className={cn("rounded-md py-1.5", all ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}>ทุกคลิปที่กำลังตัด</button>
            </div>
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
          {tasks === null && <p className="py-6 text-center text-sm text-gray-400">กำลังโหลด…</p>}
          {tasks !== null && !client && withClips.length === 0 && (
            <p className="py-6 text-center text-sm text-gray-400">{all ? "ไม่มีคลิปที่อยู่ขั้นตัดต่อ" : "ยังไม่มีคลิปที่ตั้งคุณเป็นคนตัด — ลองดู “ทุกคลิปที่กำลังตัด”"}</p>
          )}
          {!client && withClips.length > 0 && (
            <AppGrid dense>
              {withClips.map((c) => (
                <button key={c.id} onClick={() => setClientId(c.id)} className="relative text-left">
                  <span className="pointer-events-none block"><ClientTile href="#" name={c.name} logo={logos[c.id] || c.brandImages?.[0]} color={c.colorTag} /></span>
                  <span className="absolute right-1 top-1 min-w-5 rounded-full border-2 border-white bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{counts.get(c.id)}</span>
                </button>
              ))}
            </AppGrid>
          )}
          {client && (
            <div className="divide-y divide-gray-100">
              {list.map((t) => (
                <div key={t.id} className="space-y-1.5 py-3">
                  <p className="text-sm font-semibold text-gray-900">{t.title}</p>
                  <p className="text-[11px] text-gray-400">{t.type === "qc" ? "อยู่ที่ QC แล้ว (อัปเวอร์ชันใหม่ได้)" : "กำลังตัดต่อ"}{t.editDate ? ` · Deadline ${t.editDate}` : ""}{(t.revisionCount ?? 0) > 0 ? ` · แก้รอบที่ ${t.revisionCount}` : ""}</p>
                  <DraftUploadButton taskId={t.id} label={t.type === "edit" ? "อัปดราฟ + ส่ง QC" : "อัปเวอร์ชันใหม่"} onDone={() => { onUploaded(); onClose(); }} />
                </div>
              ))}
              {list.length === 0 && <p className="py-6 text-center text-sm text-gray-400">ไม่มีคลิปของลูกค้านี้</p>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
