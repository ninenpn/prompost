"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/ui/Link";
import { Check, CheckCircle2, Gauge, Heart, ListChecks, Loader2, MessageCircle, Palette, Send, Trash2, X } from "lucide-react";
import { PALETTE, type ColorStem } from "@/lib/colors";
import { cn } from "@/lib/utils";
import { initials } from "@/components/v2/AppGrid";
import { DraftUploadButton } from "@/components/v2/DraftUploadButton";

export type FeedComment = {
  id: string;
  atSeconds: number | null;
  body: string;
  author: string;
  fromClient: boolean;
  createdAt: string;
  resolved: boolean;
  pending?: boolean; // client side: written but not sent yet
};
export type FeedItem = {
  taskId: string;
  title: string;
  clientId: string;
  clientName: string;
  clientColor: string;
  logo: string;
  editorId?: string | null;
  editorName: string;
  revisionCount: number;
  draft: { id: string; version: number; url?: string; downloadUrl?: string };
  comments: FeedComment[];
};

// who is watching: our team (QC), the client (approve / ask for changes) or the editor (fix comments)
export type FeedVariant = "team" | "client" | "editor";

export const clock = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const stripClock = (s: string) => s.replace(/^\d\d:\d\d\s*/, "");

function Avatar({ item, size }: { item: Pick<FeedItem, "logo" | "clientName" | "clientColor">; size: string }) {
  const stem = (item.clientColor in PALETTE ? item.clientColor : "orange") as ColorStem;
  return item.logo ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={item.logo} alt="" className={cn("rounded-full bg-white object-cover", size)} />
  ) : (
    <span className={cn("flex items-center justify-center rounded-full text-xs font-bold text-white", PALETTE[stem].solid, size)}>{initials(item.clientName)}</span>
  );
}

// comments still to act on, by viewer
export function openComments(c: FeedComment[], variant: FeedVariant) {
  if (variant === "client") return c.filter((m) => m.pending);
  if (variant === "editor") return c.filter((m) => !m.resolved);
  return c.filter((m) => !m.resolved && !m.fromClient);
}
export const unresolved = (c: FeedComment[]) => openComments(c, "team");

type Handlers = {
  onPass?: (item: FeedItem) => Promise<void>;
  onComment?: (item: FeedItem, atSeconds: number | null, body: string) => Promise<void>;
  onRevise?: (item: FeedItem) => Promise<void>;
  onResolve?: (item: FeedItem, comment: FeedComment) => Promise<void>;
  onDeleteComment?: (item: FeedItem, comment: FeedComment) => Promise<void>;
  onOpenCi?: (item: FeedItem) => void;
  onUploaded?: () => void;
};

// Phones (iOS especially) draw the keyboard over the page without shrinking it. While it is up,
// returns the part of the screen still visible so the comment sheet can sit inside it.
function useKeyboardArea(on: boolean) {
  const [area, setArea] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!on || !vv) return setArea(null);
    const update = () => setArea(window.innerHeight - vv.height > 120 ? { top: vv.offsetTop, height: vv.height } : null);
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [on]);
  return area;
}

// Downloads a whole clip with progress and hands back a local copy to play. Falls back to
// streaming the link when the download can't be read (or the viewer taps "เล่นเลย").
function useWholeVideo(url: string | undefined, onDone: () => void) {
  const [src, setSrc] = useState<string | null>(null);
  const [pct, setPct] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    setSrc(null);
    setPct(null);
    if (!url) return;
    const ctrl = new AbortController();
    abort.current = ctrl;
    let objectUrl = "";
    (async () => {
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        const total = Number(res.headers.get("content-length")) || 0;
        if (!res.ok || !res.body || !total) throw new Error("no progress");
        const reader = res.body.getReader();
        const parts: Uint8Array[] = [];
        let got = 0;
        setPct(0);
        for (;;) {
          const { done: end, value } = await reader.read();
          if (end) break;
          parts.push(value);
          got += value.length;
          setPct(Math.min(99, Math.floor((got / total) * 100)));
        }
        objectUrl = URL.createObjectURL(new Blob(parts as BlobPart[], { type: res.headers.get("content-type") ?? "video/mp4" }));
        setPct(100);
        setSrc(objectUrl);
      } catch {
        if (ctrl.signal.aborted) return;
        setSrc(url);
      }
      done.current();
    })();
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  const playNow = () => {
    abort.current?.abort();
    if (url) setSrc(url);
    done.current();
  };
  return { src, pct, playNow };
}

// One full-screen clip, TikTok style. Speed button 1×–2×. The scrub bar is
// always there; comments show as dots on it. The right rail depends on who watches.
function Slide({ item, active, load, variant, index, total, h, onOverlay, onLoaded }: { item: FeedItem; active: boolean; load: boolean; variant: FeedVariant; index: number; total: number; h: Handlers; onOverlay: (open: boolean) => void; onLoaded: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [panel, setPanel] = useState<"none" | "comments" | "confirm">("none");
  const [draft, setDraft] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  // not enough of the clip yet to play: show the spinning logo
  const [ready, setReady] = useState(false);
  // The whole clip is downloaded first (with a %), then played from memory, so it never
  // stutters halfway. "เล่นเลย" skips the wait and streams instead.
  const { src, pct, playNow } = useWholeVideo(load ? item.draft.url : undefined, onLoaded);

  const keyboard = useKeyboardArea(panel === "comments");

  useEffect(() => {
    if (active) onOverlay(panel !== "none");
  }, [active, panel, onOverlay]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    // iPhones don't start loading a video until play() is called, and may refuse to start
    // with sound on their own: then show ▶ so one tap plays it (instead of an endless spinner)
    if (active && panel === "none")
      v.play().catch(() => {
        setReady(true);
        setPaused(true);
      });
    else v.pause();
  }, [active, panel, src]);

  const open = openComments(item.comments, variant);
  const shownComments = variant === "client" ? item.comments.filter((m) => m.fromClient) : item.comments;
  const markers = shownComments.filter((m) => m.atSeconds != null && !m.resolved);

  function showComments() {
    const v = video.current;
    const t = v && v.currentTime > 0 ? v.currentTime : null;
    v?.pause();
    setAt(t);
    setDraft(t != null ? `${clock(t)} ` : "");
    setPanel("comments");
  }

  function seek(s: number) {
    const v = video.current;
    if (!v) return;
    v.currentTime = s;
    setTime(s);
  }

  // playback speed button (holding to speed up fought the browser's zoom / text selection)
  const SPEEDS = [1, 1.25, 1.5, 2];
  function nextSpeed() {
    const n = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    setSpeed(n);
    if (video.current) video.current.playbackRate = n;
  }

  const canWrite = variant !== "editor" && Boolean(h.onComment);
  const reviseLabel = variant === "client" ? `ส่งให้แก้ (${open.length} ข้อ)` : `ส่งกลับให้แก้ (${open.length} ข้อ)`;

  return (
    <section className="relative h-full w-full touch-manipulation select-none snap-start snap-always overflow-hidden bg-black [-webkit-touch-callout:none]">
      {item.draft.url && load && src ? (
        <video
          ref={video}
          src={src}
          className="absolute inset-0 h-full w-full object-contain"
          playsInline
          loop
          preload="auto"
          onWaiting={() => setReady(false)}
          onPlaying={() => setReady(true)}
          onCanPlay={() => setReady(true)}
          onLoadedData={(e) => {
            setReady(true);
            e.currentTarget.playbackRate = speed;
          }}
          controlsList="nodownload noplaybackrate"
          disablePictureInPicture
          onContextMenu={(e) => variant === "client" && e.preventDefault()}
          onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onPause={() => setPaused(true)}
          onPlay={() => setPaused(false)}
          onClick={() => {
            const v = video.current;
            if (!v) return;
            if (v.paused) v.play().catch(() => {});
            else v.pause();
          }}
        />
      ) : item.draft.url ? null : (
        <p className="absolute inset-0 flex items-center justify-center text-sm text-white/70">โหลดวิดีโอไม่ได้</p>
      )}
      {item.draft.url && (!src || !ready) && (
        <div className={cn("absolute inset-0 z-[5] flex flex-col items-center justify-center gap-2 bg-black/60", src && "pointer-events-none")}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="h-14 w-14 animate-spin rounded-2xl bg-white p-1.5 [animation-duration:1.4s]" />
          {!load ? (
            <span className="text-[11px] text-white/70">รอคิวโหลด…</span>
          ) : pct != null && !src ? (
            <>
              <span className="text-lg font-bold tabular-nums text-white">{pct}%</span>
              <span className="h-1 w-40 overflow-hidden rounded-full bg-white/20">
                <span className="block h-full rounded-full bg-brand-500 transition-[width]" style={{ width: `${pct}%` }} />
              </span>
              <button onClick={playNow} className="mt-2 rounded-full border border-white/40 px-3 py-1 text-[11px] text-white/80">เล่นเลย ไม่รอโหลดครบ</button>
            </>
          ) : (
            <span className="text-[11px] text-white/70">กำลังโหลดคลิป…</span>
          )}
        </div>
      )}

      {total > 1 && <span className="absolute left-3 top-3 rounded-full bg-black/50 px-2.5 py-1 text-[11px] font-medium text-white">คลิปที่ {index + 1} / {total}</span>}
      {paused && panel === "none" && <span className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-5xl text-white/80">▶</span>}

      {/* right rail: smaller and lower — ผ่าน sits at the middle of the screen (easiest for a thumb), the rest below it */}
      <div className="absolute right-2 top-1/2 z-20 flex flex-col items-center gap-3.5 text-white">
        {h.onPass && (
          <button onClick={() => setPanel("confirm")} className="flex flex-col items-center gap-0.5" aria-label="ผ่าน">
            {variant === "client" ? <CheckCircle2 size={26} className="drop-shadow" /> : <Heart size={26} className="drop-shadow" />}
            <span className="text-[10px] font-semibold">ผ่าน</span>
          </button>
        )}
        <button onClick={showComments} className="relative flex flex-col items-center gap-0.5" aria-label="คอมเมนต์">
          <MessageCircle size={24} className="drop-shadow" />
          <span className="text-[10px] font-semibold">{variant === "editor" ? `${open.length} ข้อ` : open.length || "คอมเมนต์"}</span>
        </button>
        <button onClick={nextSpeed} className="flex flex-col items-center gap-0.5" aria-label="ความเร็ว">
          <Gauge size={22} className="drop-shadow" />
          <span className="text-[10px] font-semibold">{speed}×</span>
        </button>
        {variant === "team" ? (
          <Link href={`/v2/clients/${item.clientId}/ci`} aria-label="CI Brand ของลูกค้า">
            <Avatar item={item} size="h-8 w-8 border-2 border-white" />
          </Link>
        ) : variant === "editor" ? (
          <button onClick={() => h.onOpenCi?.(item)} className="flex flex-col items-center gap-0.5" aria-label="CI Brand ของลูกค้า">
            <Avatar item={item} size="h-8 w-8 border-2 border-white" />
            <span className="flex items-center gap-0.5 text-[9px] font-semibold"><Palette size={10} /> CI</span>
          </button>
        ) : (
          <Avatar item={item} size="h-8 w-8 border-2 border-white" />
        )}
      </div>

      {/* bottom: client (bold) + clip title; scrub bar */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent px-4 pb-5 pt-16 text-white">
        <p className="text-sm font-bold">{item.clientName}</p>
        <p className="pr-16 text-sm leading-snug text-white/90">{item.title}</p>
        <p className="mt-0.5 text-[11px] text-white/60">
          {variant === "client" ? `ฉบับที่ ${item.draft.version}` : `ดราฟ v${item.draft.version}`}
          {variant !== "client" && item.editorName && ` · ตัดโดย ${item.editorName}`}
          {item.revisionCount > 0 && ` · แก้รอบที่ ${item.revisionCount}`}
        </p>
        <div className="relative z-20 mt-3 flex items-center gap-2 px-1 text-[11px] tabular-nums">
          <span>{clock(time)}</span>
          <span className="relative flex-1">
            <input type="range" min={0} max={duration || 0} step={0.05} value={time} onChange={(e) => seek(Number(e.target.value))} className="relative z-10 h-5 w-full accent-white" aria-label="กรอคลิป" />
            {duration > 0 &&
              markers.map((m) => (
                <button key={m.id} onClick={() => seek(m.atSeconds!)} className="absolute -top-1.5 z-20 h-2.5 w-2.5 -translate-x-1/2 rounded-full border border-white bg-amber-400" style={{ left: `${(m.atSeconds! / duration) * 100}%` }} aria-label={`คอมเมนต์ที่ ${clock(m.atSeconds!)}`} />
              ))}
          </span>
          <span>{clock(duration)}</span>
        </div>
      </div>

      {/* confirm pass */}
      {panel === "confirm" && h.onPass && (
        <div className="absolute inset-0 z-40 flex items-end bg-black/50" onClick={() => setPanel("none")}>
          <div className="w-full rounded-t-2xl bg-white p-5 pb-8 text-gray-900" onClick={(e) => e.stopPropagation()}>
            <p className="text-base font-semibold">{variant === "client" ? "อนุมัติคลิปนี้?" : "ยืนยันว่างานนี้ผ่าน QC?"}</p>
            <p className="mt-1 text-sm text-gray-500">{item.title}</p>
            <p className="mt-2 text-xs text-gray-500">{variant === "client" ? "อนุมัติแล้วย้อนกลับไม่ได้ ทีมงานจะส่งไฟล์งานจริงให้ทางลิงก์ Drive" : "คลิปจะถูกส่งไปให้ลูกค้าตรวจในลิงก์ลูกค้า"}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button onClick={() => setPanel("none")} className="rounded-xl border border-gray-200 py-3 text-sm font-medium">ยกเลิก</button>
              <button
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await h.onPass!(item);
                  } finally {
                    setBusy(false);
                    setPanel("none");
                  }
                }}
                className={cn("rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-50", variant === "client" ? "bg-emerald-500" : "bg-rose-500")}
              >
                {busy ? "กำลังส่ง…" : variant === "client" ? "อนุมัติ" : "ผ่าน ส่งให้ลูกค้า"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* comments sheet */}
      {panel === "comments" && (
        <div
          className={cn("inset-x-0 flex items-end bg-black/40", keyboard ? "fixed z-[70]" : "absolute inset-y-0 z-40")}
          style={keyboard ?? undefined}
          onClick={() => setPanel("none")}
        >
          <div className={cn("flex w-full flex-col rounded-t-2xl bg-white text-gray-900", keyboard ? "max-h-full" : "max-h-[75%]")} onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <p className="text-sm font-semibold">{variant === "editor" ? "สิ่งที่ต้องแก้" : "คอมเมนต์"} ({shownComments.length})</p>
              <button onClick={() => setPanel("none")} className="rounded-full p-1 text-gray-400" aria-label="ปิด">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
              {shownComments.length === 0 && (
                <p className="py-4 text-center text-sm text-gray-400">{variant === "client" ? "เล่นคลิปแล้วกดคอมเมนต์ตรงจุดที่อยากให้แก้ ระบบใส่วินาทีให้เอง" : "ยังไม่มีคอมเมนต์"}</p>
              )}
              {shownComments.map((m) => (
                <div key={m.id} className={cn("flex items-start gap-2 text-sm", m.resolved && "opacity-50")}>
                  {variant === "editor" && (
                    <button
                      onClick={() => !m.resolved && h.onResolve?.(item, m)}
                      className={cn("mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border", m.resolved ? "border-emerald-500 bg-emerald-500 text-white" : "border-gray-300")}
                      aria-label={m.resolved ? "แก้แล้ว" : "ติ๊กว่าแก้แล้ว"}
                    >
                      {m.resolved && <Check size={12} />}
                    </button>
                  )}
                  {variant !== "editor" && h.onDeleteComment && (variant !== "client" || m.pending) && (
                    <button
                      onClick={() => window.confirm("ลบคอมเมนต์นี้?") && void h.onDeleteComment!(item, m)}
                      className="order-last mt-0.5 shrink-0 rounded-full p-1 text-gray-300 hover:bg-rose-50 hover:text-rose-500"
                      aria-label="ลบคอมเมนต์"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-gray-400">
                      {variant !== "client" && <b className="text-gray-700">{m.author}</b>}
                      {variant !== "client" && m.fromClient && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] text-amber-700">ลูกค้า</span>}
                      {m.pending && <span className="text-amber-600">ยังไม่ได้ส่ง</span>}
                      {m.resolved && " · แก้แล้ว"}
                    </p>
                    <p>
                      {m.atSeconds != null && (
                        <button
                          onClick={() => {
                            seek(m.atSeconds!);
                            setPanel("none");
                          }}
                          className="mr-1 font-semibold text-brand-600"
                        >
                          {clock(m.atSeconds)}
                        </button>
                      )}
                      {stripClock(m.body)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            {variant === "editor" ? (
              <div className="border-t border-gray-100 px-4 py-3">
                <DraftUploadButton taskId={item.taskId} label="อัปเวอร์ชันใหม่ที่แก้แล้ว" onDone={h.onUploaded} className="w-full justify-center" />
              </div>
            ) : (
              <>
                {open.length > 0 && h.onRevise && (
                  <button
                    disabled={busy}
                    onClick={async () => {
                      if (!window.confirm(variant === "client" ? `ส่งให้ทีมแก้ ${open.length} ข้อ ใช่ไหม?` : `ส่งกลับให้ Editor แก้ ${open.length} ข้อ ใช่ไหม?`)) return;
                      setBusy(true);
                      try {
                        await h.onRevise!(item);
                        setPanel("none");
                      } finally {
                        setBusy(false);
                      }
                    }}
                    className="mx-4 mb-2 rounded-xl bg-amber-500 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    {reviseLabel}
                  </button>
                )}
                {canWrite && (
                  <form
                    className="flex items-center gap-2 border-t border-gray-100 px-3 py-3"
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!draft.trim()) return;
                      setBusy(true);
                      try {
                        await h.onComment!(item, at, draft.trim());
                        setDraft("");
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={variant === "client" ? "อยากให้แก้ตรงไหน…" : "คอมเมนต์ถึง Editor…"} className="min-w-0 flex-1 rounded-full border border-gray-200 px-4 py-2 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
                    <button disabled={busy || !draft.trim()} className="rounded-full bg-brand-500 p-2.5 text-white disabled:opacity-40" aria-label="เพิ่มคอมเมนต์">
                      <Send size={16} />
                    </button>
                  </form>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

// Vertical snap-scrolling feed; the slide in view plays, the others pause.
export function ReviewFeed({ items, variant = "team", onFeedScroll, ...h }: { items: FeedItem[]; variant?: FeedVariant; onFeedScroll?: () => void } & Handlers) {
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [overlay, setOverlay] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState<{ done: number; total: number } | null>(null);
  // clips load one after another: the one in view first, then the next ones only once the
  // earlier ones can play through (many drafts at once made everything stutter)
  const [loaded, setLoaded] = useState<Set<string>>(new Set());
  const key = (i: number) => items[i].draft.id;
  const mayLoad = (i: number) => {
    // only clips around the one in view are kept downloaded (a whole clip can be 200 MB)
    if (i < active - 1 || i > active + 2) return false;
    if (loaded.has(key(i))) return true;
    for (let k = active; k < i; k++) if (!loaded.has(key(k))) return false;
    return true;
  };

  // clips with notes still to send, for "สั่งแก้หลายคลิป"
  const withNotes = variant === "editor" || !h.onRevise ? [] : items.filter((i) => openComments(i.comments, variant).length > 0);
  function openBulk() {
    setPicked(new Set(withNotes.map((i) => i.taskId)));
    setBulk(true);
  }
  async function sendBulk() {
    const list = withNotes.filter((i) => picked.has(i.taskId));
    setSending({ done: 0, total: list.length });
    try {
      for (let n = 0; n < list.length; n++) {
        await h.onRevise!(list[n]);
        setSending({ done: n + 1, total: list.length });
      }
    } finally {
      setSending(null);
      setBulk(false);
    }
  }

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) setActive(Number((e.target as HTMLElement).dataset.i));
      },
      { root: el, threshold: [0.6] },
    );
    el.querySelectorAll<HTMLElement>("[data-i]").forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [items]);

  const isClient = variant === "client";
  return (
    <div className="relative h-full">
      <div ref={box} onScroll={onFeedScroll} onTouchMove={(e) => items.length === 1 && !(e.target instanceof HTMLInputElement) && onFeedScroll?.()} onWheel={() => items.length === 1 && onFeedScroll?.()} className="h-full snap-y snap-mandatory overflow-y-auto">
        {items.map((it, i) => (
          <div key={`${it.taskId}-${it.draft.id}`} data-i={i} className="h-full">
            <Slide item={it} active={i === active} load={mayLoad(i)} onLoaded={() => setLoaded((p) => (p.has(it.draft.id) ? p : new Set(p).add(it.draft.id)))} variant={variant} index={i} total={items.length} h={h} onOverlay={setOverlay} />
          </div>
        ))}
      </div>

      {/* bottom-right, like a share button: send several clips back in one go */}
      {withNotes.length > 0 && !overlay && !bulk && (
        <button onClick={openBulk} className="absolute right-2 top-14 z-30 flex w-14 flex-col items-center gap-0.5 text-white" aria-label={isClient ? "ส่งให้แก้หลายคลิป" : "สั่งแก้หลายคลิป"}>
          <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-amber-500 shadow-lg">
            <ListChecks size={22} />
            <span className="absolute -right-1 -top-1 min-w-5 rounded-full border-2 border-black bg-rose-500 px-1 text-center text-[10px] font-bold leading-4">{withNotes.length}</span>
          </span>
          <span className="text-center text-[10px] font-semibold leading-tight drop-shadow">{isClient ? "ส่งแก้รวม" : "สั่งแก้รวม"}</span>
        </button>
      )}

      {bulk && (
        <div className="absolute inset-0 z-40 flex items-end bg-black/50" onClick={() => !sending && setBulk(false)}>
          <div className="flex max-h-[80%] w-full flex-col rounded-t-2xl bg-white text-gray-900" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <div>
                <p className="text-sm font-semibold">{isClient ? "ส่งให้แก้หลายคลิปพร้อมกัน" : "สั่งแก้หลายคลิปพร้อมกัน"}</p>
                <p className="text-[11px] text-gray-400">ติ๊กเลือกคลิปที่คอมเมนต์ไว้แล้ว แล้วกดยืนยัน</p>
              </div>
              <button onClick={() => !sending && setBulk(false)} className="rounded-full p-1 text-gray-400" aria-label="ปิด">
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto px-4">
              {withNotes.map((it) => {
                const on = picked.has(it.taskId);
                const notes = openComments(it.comments, variant);
                return (
                  <label key={it.taskId} className="flex cursor-pointer items-start gap-3 py-3">
                    <input
                      type="checkbox"
                      checked={on}
                      onChange={() => {
                        const n = new Set(picked);
                        if (on) n.delete(it.taskId);
                        else n.add(it.taskId);
                        setPicked(n);
                      }}
                      className="mt-1 h-5 w-5 shrink-0 accent-amber-500"
                    />
                    <Avatar item={it} size="h-9 w-9 shrink-0" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold">{it.clientName} <span className="font-normal text-gray-600">· {it.title}</span></span>
                      <span className="block text-[11px] text-amber-600">{notes.length} ข้อที่จะส่งให้แก้</span>
                      <span className="mt-0.5 line-clamp-2 block text-xs text-gray-500">{notes.map((m) => stripClock(m.body)).join(" · ")}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            <div className="border-t border-gray-100 px-4 pb-6 pt-3">
              <button
                disabled={picked.size === 0 || Boolean(sending)}
                onClick={sendBulk}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-500 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {sending ? (
                  <>
                    <Loader2 size={15} className="animate-spin" /> กำลังส่ง {sending.done}/{sending.total}
                  </>
                ) : (
                  `ยืนยัน${isClient ? "ส่งให้แก้" : "สั่งแก้"} ${picked.size} คลิป`
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export { Avatar as ClientAvatar };
