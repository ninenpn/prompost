"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Lock, Star } from "lucide-react";
import { SKIP, TEXT_MAX, checkFeedback, type Answers, type FeedbackEvent, type FeedbackQuestion } from "@/lib/feedback";
import { cn } from "@/lib/utils";

const input = "w-full rounded-xl border border-gray-200 bg-white px-3.5 py-3 text-base focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200";
const SCORE_WORDS = ["", "ควรปรับปรุง", "พอใช้", "ปานกลาง", "ดี", "ดีมาก"];

type Saved = { key: string; name: string; team: string; answers: Answers; sent: boolean };
// crypto.randomUUID is missing in older in-app browsers (LINE)
function newKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join("-");
}
const blank = (): Saved => ({ key: newKey(), name: "", team: "", answers: {}, sent: false });

function Ratings({ q, value, onChange }: { q: Extract<FeedbackQuestion, { kind: "ratings" }>; value: Record<string, unknown>; onChange: (v: Record<string, unknown>) => void }) {
  return (
    <div className="divide-y divide-gray-100">
      {q.items.map(([k, t]) => (
        <div key={k} role="group" aria-label={t} className="py-3.5 first:pt-0 last:pb-0">
          <div className="mb-2 flex items-center justify-between gap-3">
            <span className="text-[15px] font-medium text-gray-800">{t}</span>
            <button type="button" aria-pressed={value[k] === SKIP} onClick={() => onChange({ ...value, [k]: SKIP })} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs", value[k] === SKIP ? "border-gray-700 bg-gray-700 text-white" : "border-gray-200 text-gray-500")}>ไม่ได้ร่วม</button>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <button type="button" key={n} aria-pressed={value[k] === n} aria-label={`${t} ${n} คะแนน`} onClick={() => onChange({ ...value, [k]: n })} className={cn("rounded-xl border py-2.5 text-base font-semibold", value[k] === n ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-700")}>{n}</button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function FeedbackForm({ event, open }: { event: FeedbackEvent; open: boolean }) {
  const [s, setS] = useState<Saved | null>(null); // null until this phone's saved copy is read
  const [err, setErr] = useState("");
  const [bad, setBad] = useState("");
  const [busy, setBusy] = useState(false);
  const [website, setWebsite] = useState("");
  const top = useRef<HTMLDivElement>(null);
  const store = `pp-feedback-${event.key}`;

  useEffect(() => {
    let d: Saved | null = null;
    try {
      d = JSON.parse(localStorage.getItem(store) ?? "null");
    } catch {}
    setS(d?.key ? { ...blank(), ...d } : blank());
  }, [store]);
  useEffect(() => {
    if (!s) return;
    try {
      localStorage.setItem(store, JSON.stringify(s));
    } catch {}
  }, [s, store]);

  const toTop = () => requestAnimationFrame(() => top.current?.scrollIntoView({ block: "start" }));
  const setAnswer = (k: string, v: unknown) => {
    setS((p) => p && { ...p, answers: { ...p.answers, [k]: v } });
    if (bad === k) { setBad(""); setErr(""); }
  };
  const fail = (key: string, msg: string) => {
    setErr(msg);
    setBad(key);
    requestAnimationFrame(() => document.getElementById(`f-${key}`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  async function submit() {
    if (!s) return;
    setErr("");
    setBad("");
    const c = checkFeedback(event, s.answers);
    if (!c.ok) return fail(c.key, c.error);
    setBusy(true);
    try {
      const r = await fetch("/api/public/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: event.key, clientKey: s.key, name: s.name, team: s.team, answers: s.answers, website }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return d.key ? fail(d.key, d.error) : setErr(d.error ?? "ส่งไม่สำเร็จ ลองใหม่อีกครั้ง");
      setS({ ...s, name: "", team: "", answers: {}, sent: true });
      toTop();
    } catch {
      setErr("เชื่อมต่อไม่ได้ คำตอบยังอยู่ในเครื่องนี้ ตรวจอินเทอร์เน็ตแล้วกดส่งอีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  const header = (
    <header className="bg-gradient-to-br from-brand-500 to-brand-600 px-5 pb-6 pt-8 text-white">
      <h1 className="text-2xl font-bold leading-tight">{event.title}</h1>
      <p className="mt-1.5 text-sm text-white/90">{event.subtitle}</p>
    </header>
  );

  if (s?.sent) {
    return (
      <div className="mx-auto max-w-xl">
        <div ref={top} />
        {header}
        <div className="m-5 rounded-2xl bg-white p-6 text-center shadow-sm">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-500 text-white"><Check size={30} /></span>
          <p className="mt-4 text-xl font-bold">ส่งแบบประเมินแล้ว ขอบคุณมาก</p>
          <p className="mt-1.5 text-sm leading-relaxed text-gray-600">เราจะนำทุกความเห็นไปปรับปรุงงานครั้งต่อไป ปิดหน้านี้ได้เลย</p>
          {open && <button type="button" onClick={() => { setS(blank()); toTop(); }} className="mt-6 text-sm font-medium text-brand-600 underline">ให้อีกคนประเมินด้วยเครื่องนี้</button>}
        </div>
      </div>
    );
  }
  if (!open) {
    return (
      <div className="mx-auto max-w-xl">
        {header}
        <div className="m-5 rounded-2xl bg-white p-6 text-center shadow-sm">
          <Lock className="mx-auto text-gray-400" size={28} />
          <p className="mt-3 text-lg font-semibold">ปิดรับแบบประเมินแล้ว</p>
          <p className="mt-1 text-sm text-gray-500">ขอบคุณที่มาร่วมกิจกรรมกับเรา</p>
        </div>
      </div>
    );
  }

  const a = s?.answers ?? {};
  return (
    <div className="mx-auto max-w-xl pb-16">
      <div ref={top} />
      {header}
      <div className="space-y-4 p-4 sm:p-5">
        <p className="px-1 text-[15px] leading-relaxed text-gray-700">{event.intro}</p>

        {event.video && (
          <section className="overflow-hidden rounded-2xl bg-white shadow-sm">
            {/* view only: no popups from the player, and the Drive pop-out button is covered */}
            <div className="relative">
              <iframe src={`https://drive.google.com/file/d/${event.video.driveId}/preview`} title={event.video.title} className="aspect-video w-full bg-black" sandbox="allow-scripts allow-same-origin" allow="autoplay; fullscreen" allowFullScreen />
              <div aria-hidden className="absolute right-0 top-0 h-16 w-16" />
            </div>
            <h2 className="px-4 py-3 text-sm font-bold">{event.video.title}</h2>
          </section>
        )}

        {event.questions.map((q) => {
          const v = a[q.key];
          return (
            <section key={q.key} id={`f-${q.key}`} className={cn("scroll-mt-4 rounded-2xl bg-white p-5 shadow-sm", bad === q.key && "ring-2 ring-rose-300")}>
              <h2 className="text-base font-bold">{q.label}{q.required ? <span className="text-rose-500"> *</span> : <span className="ml-1.5 text-xs font-normal text-gray-500">ไม่บังคับ</span>}</h2>
              {q.hint && <p className="mt-0.5 text-xs text-gray-500">{q.hint}</p>}
              {bad === q.key && <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
              <div className="mt-4">
                {q.kind === "score" && (
                  <div className="text-center">
                    <div className="flex justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button type="button" key={n} aria-label={`${n} ดาว`} aria-pressed={v === n} onClick={() => setAnswer(q.key, n)} className="p-1.5">
                          <Star size={40} className={Number(v) >= n ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                        </button>
                      ))}
                    </div>
                    <p className="mt-1 h-5 text-sm font-medium text-gray-600">{SCORE_WORDS[Number(v) || 0]}</p>
                  </div>
                )}
                {q.kind === "ratings" && <Ratings q={q} value={(v ?? {}) as Record<string, unknown>} onChange={(x) => setAnswer(q.key, x)} />}
                {q.kind === "single" && (
                  <div className="flex flex-wrap gap-2">
                    {q.options.map(([k, t]) => (
                      <button type="button" key={k} aria-pressed={v === k} onClick={() => setAnswer(q.key, k)} className={cn("rounded-full border px-4 py-2.5 text-sm", v === k ? "border-brand-500 bg-brand-500 font-medium text-white" : "border-gray-200 bg-white text-gray-700")}>{t}</button>
                    ))}
                  </div>
                )}
                {q.kind === "text" && <textarea aria-label={q.label} className={input} rows={3} maxLength={TEXT_MAX} placeholder={q.placeholder} value={(v as string) ?? ""} onChange={(e) => setAnswer(q.key, e.target.value)} />}
              </div>
            </section>
          );
        })}

        <section className="rounded-2xl bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold">เกี่ยวกับคุณ <span className="ml-0.5 text-xs font-normal text-gray-500">ไม่บังคับ</span></h2>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <label className="text-sm text-gray-700">ชื่อเล่น<input className={cn(input, "mt-1")} maxLength={80} value={s?.name ?? ""} onChange={(e) => setS((p) => p && { ...p, name: e.target.value })} /></label>
            <label className="text-sm text-gray-700">ทีม / แผนก<input className={cn(input, "mt-1")} maxLength={80} value={s?.team ?? ""} onChange={(e) => setS((p) => p && { ...p, team: e.target.value })} /></label>
          </div>
          <input tabIndex={-1} autoComplete="off" aria-hidden className="absolute -left-[9999px] h-0 w-0 opacity-0" value={website} onChange={(e) => setWebsite(e.target.value)} />
        </section>

        {err && !bad && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</p>}
        <button type="button" disabled={busy || !s} onClick={submit} className="flex w-full items-center justify-center gap-2 rounded-full bg-brand-500 py-4 text-base font-semibold text-white shadow-md disabled:opacity-50">
          {busy ? <><Loader2 size={18} className="animate-spin" /> กำลังส่ง…</> : "ส่งแบบประเมิน"}
        </button>
      </div>
    </div>
  );
}
