"use client";

import { useCallback, useEffect, useState } from "react";
import { History, Inbox, X } from "lucide-react";
import { ReviewFeed, clock, type FeedComment, type FeedItem } from "@/components/v2/ReviewFeed";

// The client's "ตรวจงาน": clips waiting for them as a TikTok-style feed. ✓ = approve,
// 💬 = note what to change at the second it plays (several notes, then send once).
export function PortalReviewFeed({ clientKey }: { clientKey: string }) {
  const [items, setItems] = useState<FeedItem[] | null>(null);
  const [error, setError] = useState("");
  const [noFile, setNoFile] = useState<{ id: string; title: string }[]>([]);
  const [toast, setToast] = useState("");
  const [sent, setSent] = useState<{ taskId: string; title: string; stage: string; rounds: { round: number; brief: string; at: string }[] }[]>([]);
  const [showSent, setShowSent] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/portal/drafts?clientKey=${encodeURIComponent(clientKey)}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? String(res.status));
      // opened from a clip on the home grid (?clip=…): start the feed at that clip
      const first = new URLSearchParams(window.location.search).get("clip");
      const list: FeedItem[] = data.items;
      setItems(first ? [...list.filter((i) => i.taskId === first), ...list.filter((i) => i.taskId !== first)] : list);
      setSent(data.sent ?? []);
      setNoFile(data.withoutDraft ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  }, [clientKey]);
  useEffect(() => {
    load();
  }, [load]);

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 3500);
  };

  async function act(item: FeedItem, action: "pass" | "revise", extra: Record<string, unknown> = {}) {
    const res = await fetch("/api/portal/task-action", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientKey, taskId: item.taskId, action, ...extra }) });
    if (!res.ok) {
      window.alert(res.status === 409 ? "สถานะงานเปลี่ยนไปแล้ว กรุณารีเฟรชหน้านี้" : "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
      return false;
    }
    setItems((prev) => (prev ?? []).filter((i) => i.taskId !== item.taskId));
    return true;
  }

  async function pass(item: FeedItem) {
    if (await act(item, "pass")) flash("อนุมัติเรียบร้อย ขอบคุณค่ะ");
  }

  // notes stay on this device until "ส่งให้แก้"
  async function comment(item: FeedItem, at: number | null, body: string) {
    const note: FeedComment = { id: `local-${Date.now()}`, atSeconds: at, body, author: "คุณ", fromClient: true, createdAt: new Date().toISOString(), resolved: false, pending: true };
    setItems((prev) => (prev ?? []).map((i) => (i.taskId === item.taskId ? { ...i, comments: [...i.comments, note] } : i)));
  }

  // only notes still on this device (not yet sent) can be removed
  async function removeNote(item: FeedItem, c: FeedComment) {
    setItems((prev) => (prev ?? []).map((i) => (i.taskId === item.taskId ? { ...i, comments: i.comments.filter((m) => m.id !== c.id) } : i)));
  }

  async function revise(item: FeedItem) {
    const notes = item.comments.filter((c) => c.pending);
    if (!notes.length) return;
    const comments = notes.map((n) => ({ atSeconds: n.atSeconds, body: n.atSeconds != null && !/^\d\d:\d\d/.test(n.body) ? `${clock(n.atSeconds)} ${n.body}` : n.body }));
    const brief = comments.map((c) => c.body).join("\n");
    if (await act(item, "revise", { brief, comments, draftId: item.draft.id })) flash("ส่งให้ทีมแก้แล้ว ทีมงานจะส่งฉบับใหม่ให้ตรวจอีกครั้ง");
  }

  if (error) return <p className="p-6 text-center text-sm text-rose-300">{error}</p>;
  if (!items) return <p className="p-6 text-center text-sm text-white/60">กำลังโหลด…</p>;

  return (
    <div className="relative h-full">
      {items.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center text-white/70">
          <Inbox size={36} />
          {noFile.length === 0 ? (
            <>
              <p className="text-sm">ไม่มีคลิปรอคุณตรวจตอนนี้</p>
              <p className="text-xs text-white/40">ดูสถานะคลิปทั้งหมดได้ที่หน้าโปรไฟล์ (แถบด้านล่าง)</p>
            </>
          ) : (
            <>
              <p className="text-sm">มี {noFile.length} คลิปรออนุมัติ แต่ทีมงานยังไม่ได้แนบวิดีโอให้ดูในหน้านี้</p>
              <p className="max-h-40 overflow-y-auto text-xs text-white/50">{noFile.map((t) => t.title).join(" · ")}</p>
              <a href={window.location.pathname.replace(/\/review$/, "/all")} className="rounded-full bg-white px-4 py-2 text-sm font-medium text-gray-900">ดูรายการและอนุมัติ</a>
            </>
          )}
        </div>
      ) : (
        <ReviewFeed items={items} variant="client" onPass={pass} onComment={comment} onRevise={revise} onDeleteComment={removeNote} />
      )}
      {sent.length > 0 && !showSent && (
        <button onClick={() => setShowSent(true)} className="absolute right-3 top-3 z-30 flex items-center gap-1 rounded-full bg-black/55 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur" aria-label="ดูบรีฟที่ส่งแก้ไปแล้ว">
          <History size={13} /> ที่ส่งแก้ไปแล้ว ({sent.length})
        </button>
      )}
      {showSent && (
        <div className="absolute inset-0 z-40 flex items-end bg-black/50" onClick={() => setShowSent(false)}>
          <div className="flex max-h-[80%] w-full flex-col rounded-t-2xl bg-white text-gray-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <p className="text-sm font-semibold">คลิปที่คุณส่งให้แก้ไปแล้ว</p>
              <button onClick={() => setShowSent(false)} className="rounded-full p-1 text-gray-400" aria-label="ปิด"><X size={18} /></button>
            </div>
            <div className="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto px-4">
              {sent.map((t) => (
                <div key={t.taskId} className="py-3">
                  <p className="text-sm font-semibold">{t.title}</p>
                  <p className="text-[11px] text-gray-400">{t.stage === "pending" ? "ทีมส่งฉบับใหม่ให้ตรวจแล้ว" : t.stage === "approved" || t.stage === "posted" ? "อนุมัติแล้ว" : "ทีมกำลังแก้ไข"}</p>
                  {t.rounds.map((r) => (
                    <div key={r.round} className="mt-2 rounded-xl bg-rose-50 px-3 py-2">
                      <p className="text-[11px] font-semibold text-rose-700">รอบที่ {r.round} · {new Date(r.at).toLocaleDateString("th-TH", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-800">{r.brief}</p>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {toast && <span className="absolute left-1/2 top-4 z-20 w-max max-w-[90%] -translate-x-1/2 rounded-full bg-white px-4 py-2 text-center text-sm font-medium text-gray-900 shadow-lg">{toast}</span>}
    </div>
  );
}
