"use client";

import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, ExternalLink, QrCode, RefreshCw, Star, Trash2 } from "lucide-react";
import { LoadingView } from "@/components/ui/LoadingView";
import { SKIP, average, ratingOf, toCsv, type Average, type FeedbackEvent, type Response } from "@/lib/feedback";
import { cn } from "@/lib/utils";

const pill = "flex items-center gap-1.5 rounded-full border border-gray-200 bg-white px-3.5 py-2 text-xs font-medium text-gray-700";
const dt = (iso: string) => new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { cache: "no-store", ...init, headers: { "Content-Type": "application/json" } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? `ผิดพลาด (${r.status})`);
  return d as T;
}
function download(href: string, name: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  a.click();
}

function Bar({ label, value, max, right }: { label: string; value: number; max: number; right: string }) {
  return (
    <div>
      <div className="flex justify-between gap-3 text-sm"><span className="text-gray-700">{label}</span><span className="shrink-0 font-semibold tabular-nums">{right}</span></div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-gray-100"><div className="h-full rounded-full bg-brand-500" style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></div>
    </div>
  );
}
const show = (x: Average) => (x.avg === null ? "-" : `${x.avg.toFixed(1)} (${x.n} คน)`);

// Results + QR code of one event form. Self-contained, so it can move to its own page later.
export function FeedbackPanel({ event, onToast }: { event: FeedbackEvent; onToast: (m: string) => void }) {
  const [rows, setRows] = useState<Response[]>([]);
  const [isOpen, setIsOpen] = useState(true);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [qr, setQr] = useState("");
  const [url, setUrl] = useState("");
  const [askDelete, setAskDelete] = useState("");

  const load = useCallback(async () => {
    try {
      const d = await api<{ isOpen: boolean; responses: Response[] }>(`/api/feedback?event=${event.key}`);
      setRows(d.responses);
      setIsOpen(d.isOpen);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, [event.key]);
  useEffect(() => void load(), [load]);
  useEffect(() => {
    const u = `${location.origin}/feedback/${event.key}`;
    setUrl(u);
    QRCode.toDataURL(u, { margin: 4, width: 1200, errorCorrectionLevel: "M" }).then(setQr, () => setErr("สร้าง QR code ไม่สำเร็จ"));
  }, [event.key]);

  async function toggle() {
    try {
      await api("/api/feedback", { method: "PATCH", body: JSON.stringify({ event: event.key, isOpen: !isOpen }) });
      setIsOpen(!isOpen);
      onToast(isOpen ? "ปิดรับแบบประเมินแล้ว" : "เปิดรับแบบประเมินแล้ว");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    }
  }
  async function remove(id: string) {
    try {
      await api(`/api/feedback?id=${id}`, { method: "DELETE" });
      setRows((p) => p.filter((r) => r.id !== id));
      setAskDelete("");
      onToast("ลบคำตอบแล้ว");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }
  function exportCsv() {
    const u = URL.createObjectURL(new Blob([toCsv(event, rows)], { type: "text/csv;charset=utf-8" }));
    download(u, `${event.key}-feedback.csv`);
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  }

  if (loading) return <LoadingView />;
  const texts = event.questions.filter((q) => q.kind === "text");
  return (
    <div className="space-y-4">
      {err && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</p>}

      <section className="flex flex-col items-center gap-5 rounded-2xl border border-gray-100 bg-white p-5 shadow-card sm:flex-row sm:items-start">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr ? <img src={qr} alt={`QR code ไปที่ ${url}`} className="h-44 w-44 shrink-0" /> : <span className="flex h-44 w-44 items-center justify-center text-gray-300"><QrCode size={48} /></span>}
        <div className="w-full min-w-0 flex-1">
          <h2 className="font-bold">{event.title}</h2>
          <p className="mt-0.5 text-sm text-gray-500">{event.subtitle}</p>
          <p className="mt-2 break-all text-sm text-brand-600">{url}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button onClick={toggle} className={cn("flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-semibold", isOpen ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500")}>
              <span className={cn("relative h-4 w-7 rounded-full", isOpen ? "bg-emerald-500" : "bg-gray-300")}><span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white", isOpen ? "left-3.5" : "left-0.5")} /></span>
              {isOpen ? "เปิดรับอยู่" : "ปิดรับแล้ว"}
            </button>
            <button disabled={!qr} onClick={() => download(qr, `qr-${event.key}.png`)} className={pill}><Download size={13} /> โหลด QR</button>
            <button onClick={() => void navigator.clipboard?.writeText(url).then(() => onToast("คัดลอกลิงก์แล้ว"), () => prompt("คัดลอกลิงก์นี้", url))} className={pill}><Copy size={13} /> คัดลอกลิงก์</button>
            <a href={`/feedback/${event.key}`} target="_blank" rel="noreferrer" className={pill}><ExternalLink size={13} /> เปิดฟอร์ม</a>
          </div>
        </div>
      </section>

      <div className="flex items-center gap-2">
        <h2 className="flex-1 font-bold">ผลประเมิน {rows.length} คน</h2>
        <button onClick={() => void load()} className={pill}><RefreshCw size={13} /> โหลดใหม่</button>
        <button disabled={!rows.length} onClick={exportCsv} className={cn(pill, "disabled:opacity-40")}><Download size={13} /> CSV</button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gray-200 bg-white py-12 text-center text-sm text-gray-500">ยังไม่มีคนประเมิน ให้ผู้ร่วมงานสแกน QR ด้านบน</p>
      ) : (
        <>
          <div className="grid items-start gap-4 sm:grid-cols-2">
            {event.questions.map((q) => {
              if (q.kind === "text") return null;
              let body: React.ReactNode;
              if (q.kind === "score") {
                const x = average(rows.map((r) => r.answers[q.key]));
                body = (
                  <>
                    <p className="mb-3 text-3xl font-bold tabular-nums">{x.avg?.toFixed(1) ?? "-"}<span className="text-base font-normal text-gray-500"> / 5</span></p>
                    {[5, 4, 3, 2, 1].map((n) => { const c = rows.filter((r) => r.answers[q.key] === n).length; return <Bar key={n} label={`${n} ดาว`} value={c} max={rows.length} right={`${c} คน`} />; })}
                  </>
                );
              } else if (q.kind === "ratings") {
                body = q.items.map(([k, t]) => { const x = average(rows.map((r) => ratingOf(r.answers, q.key, k))); return <Bar key={k} label={t} value={x.avg ?? 0} max={5} right={show(x)} />; });
              } else {
                body = q.options.map(([k, t]) => { const c = rows.filter((r) => r.answers[q.key] === k).length; return <Bar key={k} label={t} value={c} max={rows.length} right={`${c} คน`} />; });
              }
              return <section key={q.key} className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card"><h3 className="mb-3 text-sm font-bold">{q.label}</h3><div className="space-y-2.5">{body}</div></section>;
            })}
          </div>

          <section className="rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
            <h3 className="text-sm font-bold">คำตอบรายคน</h3>
            <ul className="mt-2 divide-y divide-gray-100">
              {rows.map((r) => {
                const low = event.questions.flatMap((q) => (q.kind === "ratings" ? q.items.filter(([k]) => { const x = ratingOf(r.answers, q.key, k); return x !== SKIP && Number(x) <= 2; }).map(([, t]) => t) : []));
                return (
                  <li key={r.id} className="py-3.5">
                    <div className="flex items-center gap-2 text-sm">
                      <span className="min-w-0 flex-1 truncate font-semibold">{r.name || "ไม่ระบุชื่อ"}{r.team && <span className="font-normal text-gray-500"> · {r.team}</span>}</span>
                      <span className="flex items-center gap-1 font-semibold tabular-nums"><Star size={14} className="fill-amber-400 text-amber-400" />{String(r.answers.overall ?? "-")}</span>
                      <span className="hidden text-xs text-gray-500 sm:inline">{dt(r.createdAt)}</span>
                      <button onClick={() => setAskDelete(r.id)} className="rounded-full p-2 text-gray-400 hover:bg-gray-100" aria-label="ลบคำตอบ"><Trash2 size={15} /></button>
                    </div>
                    {low.length > 0 && <p className="mt-1 text-xs text-rose-700">ให้ 1–2 คะแนน: {low.join(", ")}</p>}
                    {texts.map((q) => (r.answers[q.key] ? <p key={q.key} className="mt-1.5 whitespace-pre-wrap break-words text-sm text-gray-800"><span className="text-gray-500">{q.label}: </span>{String(r.answers[q.key])}</p> : null))}
                    {askDelete === r.id && (
                      <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
                        <span className="flex-1">ลบคำตอบนี้ถาวร?</span>
                        <button onClick={() => setAskDelete("")} className={pill}>ยกเลิก</button>
                        <button onClick={() => void remove(r.id)} className="rounded-full bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white">ยืนยันลบ</button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
