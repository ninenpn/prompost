"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, ExternalLink, MessageCircle, Pencil, Phone, Search, Star, Trash2, X } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { LoadingView } from "@/components/ui/LoadingView";
import { Toast } from "@/components/ui/Toast";
import {
  DEFAULT_INTRO,
  EDIT_DEVICES,
  IDEA_PARTS,
  JOB_STATUSES,
  QUESTIONS,
  ROLE_SHORT,
  ROLE_TITLE,
  START_WHEN,
  STATUS_TONE,
  VEHICLES,
  labelOf,
  type JobRole,
  type JobStatus,
} from "@/lib/jobs";
import { FeedbackPanel } from "@/components/feedback/FeedbackPanel";
import { EVENTS } from "@/lib/feedback";
import { cn } from "@/lib/utils";

type HistoryItem = { at: string; by: string; from: string; to: string };
type App = {
  id: string; refNo: number; role: JobRole; fullName: string; nickname: string; age: number | null; phone: string; lineId: string; province: string; vehicle: string;
  phoneModel: string; editDevice: string[]; startWhen: string; expectedSalary: string; answers: Record<string, unknown>; utm: string; status: JobStatus;
  interviewAt: string | null; score: number | null; interviewNote: string; testBriefUrl: string; testResultUrl: string; testResult: string; history: HistoryItem[]; createdAt: string; photoUrl: string;
};
type Opening = { role: JobRole; isOpen: boolean; intro: string; customIntro: boolean };

const dt = (iso: string) => new Date(iso).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" });
const statusLabel = (s: string) => labelOf(JOB_STATUSES, s);
const input = "w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm focus:border-brand-400 focus:outline-none focus:ring-2 focus:ring-brand-200";
// datetime-local wants local "YYYY-MM-DDTHH:mm"
const toLocalInput = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? `ผิดพลาด (${r.status})`);
  return d as T;
}

function Link2({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1.5 text-sm text-brand-600 underline decoration-brand-200 underline-offset-2">
      <ExternalLink size={13} className="shrink-0" /><span className="truncate">{href.replace(/^https?:\/\/(www\.)?/, "")}</span>
    </a>
  );
}

function AnswerView({ role, answers }: { role: JobRole; answers: Record<string, unknown> }) {
  return (
    <div className="space-y-4">
      {QUESTIONS[role].map((q) => {
        const v = answers[q.key];
        if (v === undefined || v === "") return null;
        let body: React.ReactNode;
        if (q.kind === "urls") body = <div className="space-y-1">{(v as string[]).map((u) => <Link2 key={u} href={u} />)}</div>;
        else if (q.kind === "url") body = <Link2 href={String(v)} />;
        else if (q.kind === "scale") body = <div className="flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={18} className={n <= Number(v) ? "fill-amber-400 text-amber-400" : "text-gray-200"} />)}<span className="ml-1 text-sm text-gray-600">{String(v)}/5</span></div>;
        else if (q.kind === "single") body = <p className="text-sm">{labelOf(q.options, String(v))}</p>;
        else if (q.kind === "multi") {
          const other = answers[`${q.key}Other`];
          body = <div className="flex flex-wrap gap-1.5">{(v as string[]).map((k) => <span key={k} className="rounded-full bg-gray-100 px-2.5 py-1 text-xs">{k === "other" && other ? `อื่นๆ: ${String(other)}` : labelOf(q.options, k)}</span>)}</div>;
        } else if (q.kind === "idea") {
          const idea = v as Record<string, string>;
          body = (
            <div className="grid gap-2">
              {IDEA_PARTS.map(([k, t]) => (
                <div key={k} className="rounded-xl bg-gray-50 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-600">{t}</p>
                  <p className="mt-0.5 whitespace-pre-wrap text-sm text-gray-800">{idea[k] || "-"}</p>
                </div>
              ))}
            </div>
          );
        } else body = <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800">{String(v)}</p>;
        return (
          <div key={q.key}>
            <p className="mb-1 text-xs font-semibold text-gray-500">{q.label}</p>
            {body}
          </div>
        );
      })}
    </div>
  );
}

function Detail({ app, onClose, onSaved, onDeleted }: { app: App; onClose: () => void; onSaved: (a: App, msg?: string) => void; onDeleted: (id: string) => void }) {
  const [f, setF] = useState({ interviewAt: toLocalInput(app.interviewAt), score: app.score ? String(app.score) : "", interviewNote: app.interviewNote, testBriefUrl: app.testBriefUrl, testResultUrl: app.testResultUrl, testResult: app.testResult });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [askDelete, setAskDelete] = useState(false);
  const dirty =
    f.interviewAt !== toLocalInput(app.interviewAt) || f.score !== (app.score ? String(app.score) : "") || f.interviewNote !== app.interviewNote ||
    f.testBriefUrl !== app.testBriefUrl || f.testResultUrl !== app.testResultUrl || f.testResult !== app.testResult;

  async function save(body: Record<string, unknown>, msg = "บันทึกแล้ว") {
    setBusy(true);
    setErr("");
    try {
      const d = await api<{ application: App }>("/api/jobs", { method: "PATCH", body: JSON.stringify({ id: app.id, ...body }) });
      onSaved(d.application, msg);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    try {
      await api(`/api/jobs?id=${app.id}`, { method: "DELETE" });
      onDeleted(app.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "ลบไม่สำเร็จ");
    }
  }
  const lineHref = `https://line.me/ti/p/~${encodeURIComponent(app.lineId.replace(/^@/, ""))}`;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={onClose}>
      <div className="flex h-full w-full max-w-2xl flex-col bg-gray-50 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b border-gray-100 bg-white px-5 py-4">
          {app.photoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <a href={app.photoUrl} target="_blank" rel="noreferrer" className="shrink-0"><img src={app.photoUrl} alt="" className="h-16 w-16 rounded-2xl object-cover" /></a>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-xs text-gray-400">#{app.refNo} · {ROLE_TITLE[app.role]} · สมัคร {dt(app.createdAt)}</p>
            <h2 className="mt-0.5 truncate text-lg font-bold">{app.fullName} <span className="font-normal text-gray-500">({app.nickname})</span></h2>
          </div>
          <button onClick={onClose} className="rounded-full p-2 text-gray-400 hover:bg-gray-100" aria-label="ปิด"><X size={20} /></button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <div className="flex gap-2">
            <a href={`tel:${app.phone}`} className="flex flex-1 items-center justify-center gap-1.5 rounded-full border border-gray-200 bg-white py-2.5 text-sm font-medium"><Phone size={15} /> {app.phone}</a>
            <a href={lineHref} target="_blank" rel="noreferrer" className="flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#06C755] py-2.5 text-sm font-medium text-white"><MessageCircle size={15} /> LINE {app.lineId}</a>
          </div>

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold">สถานะ</h3>
            <div className="flex flex-wrap gap-2">
              {JOB_STATUSES.map(([k, t]) => (
                <button key={k} disabled={busy} onClick={() => k !== app.status && save({ status: k }, `เปลี่ยนเป็น "${t}" แล้ว`)} className={cn("rounded-full px-3 py-1.5 text-sm", app.status === k ? cn(STATUS_TONE[k], "font-semibold ring-2 ring-current/30") : "border border-gray-200 bg-white text-gray-600")}>
                  {app.status === k && <Check size={13} className="mr-1 inline" />}{t}
                </button>
              ))}
            </div>
          </section>

          <section className="space-y-3 rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="text-sm font-bold">สัมภาษณ์และทดสอบ</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-medium text-gray-600">วันเวลานัดสัมภาษณ์<input type="datetime-local" className={cn(input, "mt-1")} value={f.interviewAt} onChange={(e) => setF({ ...f, interviewAt: e.target.value })} /></label>
              <div className="text-xs font-medium text-gray-600">คะแนนสัมภาษณ์
                <div className="mt-1 flex gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} type="button" onClick={() => setF({ ...f, score: f.score === String(n) ? "" : String(n) })} className="p-1" aria-label={`${n} คะแนน`}>
                      <Star size={24} className={Number(f.score) >= n ? "fill-amber-400 text-amber-400" : "text-gray-300"} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <label className="block text-xs font-medium text-gray-600">โน้ตหลังสัมภาษณ์<textarea rows={4} className={cn(input, "mt-1")} value={f.interviewNote} onChange={(e) => setF({ ...f, interviewNote: e.target.value })} placeholder="ทัศนคติ ความรู้ จุดเด่น จุดที่ต้องระวัง" /></label>
            <label className="block text-xs font-medium text-gray-600">ลิงก์ฟุตเทจโจทย์ทดสอบที่ส่งให้<input className={cn(input, "mt-1")} value={f.testBriefUrl} onChange={(e) => setF({ ...f, testBriefUrl: e.target.value })} placeholder="https://" /></label>
            <label className="block text-xs font-medium text-gray-600">ลิงก์งานทดสอบที่ผู้สมัครส่งกลับ<input className={cn(input, "mt-1")} value={f.testResultUrl} onChange={(e) => setF({ ...f, testResultUrl: e.target.value })} placeholder="https://" /></label>
            <label className="block text-xs font-medium text-gray-600">ผลงานทดสอบ / ความเห็น<textarea rows={3} className={cn(input, "mt-1")} value={f.testResult} onChange={(e) => setF({ ...f, testResult: e.target.value })} /></label>
            {err && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{err}</p>}
            <button disabled={!dirty || busy} onClick={() => save({ ...f, interviewAt: f.interviewAt ? new Date(f.interviewAt).toISOString() : null, score: f.score || null })} className="w-full rounded-full bg-brand-500 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
              {busy ? "กำลังบันทึก…" : dirty ? "บันทึก" : "บันทึกแล้ว"}
            </button>
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold">ข้อมูลส่วนตัวและอุปกรณ์</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {[
                ["อายุ", app.age ? `${app.age} ปี` : "-"],
                ["โซนที่พัก", app.province],
                ["พาหนะ", labelOf(VEHICLES, app.vehicle)],
                ["มือถือ", app.phoneModel],
                ["อุปกรณ์ตัดต่อ", app.editDevice.map((d) => labelOf(EDIT_DEVICES, d)).join(", ")],
                ["เริ่มงานได้", labelOf(START_WHEN, app.startWhen)],
                ["เงินเดือนที่คาดหวัง", app.expectedSalary],
                ...(app.utm ? [["มาจาก", app.utm]] : []),
              ].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-gray-500">{k}</dt><dd className="font-medium text-gray-900">{v || "-"}</dd></div>
              ))}
            </dl>
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="mb-3 text-sm font-bold">คำตอบ</h3>
            <AnswerView role={app.role} answers={app.answers} />
          </section>

          <section className="rounded-2xl bg-white p-4 shadow-sm">
            <h3 className="mb-2 text-sm font-bold">ประวัติการเปลี่ยนสถานะ</h3>
            <ul className="space-y-1.5 text-xs text-gray-600">
              {[...app.history].reverse().map((h, i) => (
                <li key={i} className="flex gap-2"><span className="shrink-0 text-gray-400">{dt(h.at)}</span><span>{h.by}: {h.from ? `${statusLabel(h.from)} → ` : ""}{statusLabel(h.to)}</span></li>
              ))}
            </ul>
          </section>

          {askDelete ? (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-3">
              <p className="text-sm text-rose-800">ลบใบสมัครของ {app.fullName} ถาวร? ข้อมูลจะกู้คืนไม่ได้</p>
              <div className="mt-2 flex gap-2">
                <button onClick={() => setAskDelete(false)} className="flex-1 rounded-full border border-gray-200 bg-white py-2.5 text-sm font-medium text-gray-700">ยกเลิก</button>
                <button onClick={remove} className="flex-1 rounded-full bg-rose-600 py-2.5 text-sm font-semibold text-white">ยืนยันลบ</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAskDelete(true)} className="flex w-full items-center justify-center gap-1.5 rounded-full border border-rose-200 bg-white py-2.5 text-sm font-medium text-rose-600"><Trash2 size={15} /> ลบใบสมัคร</button>
          )}
        </div>
      </div>
    </div>
  );
}

function IntroEditor({ opening, onClose, onSaved }: { opening: Opening; onClose: () => void; onSaved: (o: Record<JobRole, Opening>) => void }) {
  const [text, setText] = useState(opening.intro);
  const [busy, setBusy] = useState(false);
  async function save(intro: string) {
    setBusy(true);
    try {
      const d = await api<{ openings: Record<JobRole, Opening> }>("/api/jobs", { method: "PATCH", body: JSON.stringify({ opening: { role: opening.role, intro } }) });
      onSaved(d.openings);
    } catch (e) {
      alert(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4" onClick={onClose}>
      <div className="w-full max-w-xl rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <h3 className="font-bold">ข้อความหน้าแรก · {ROLE_SHORT[opening.role]}</h3>
        <p className="mt-1 text-xs text-gray-500">บรรทัดที่ขึ้นต้นด้วย &quot;# &quot; = หัวข้อ, &quot;- &quot; = ข้อย่อย, นอกนั้นเป็นย่อหน้า</p>
        <textarea rows={16} className={cn(input, "mt-3 font-mono text-[13px]")} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="mt-3 flex items-center gap-2">
          <button onClick={() => setText(DEFAULT_INTRO[opening.role])} className="text-xs text-gray-500 underline">ใช้ข้อความเริ่มต้น</button>
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-full px-4 py-2 text-sm text-gray-600">ยกเลิก</button>
          <button disabled={busy} onClick={() => save(text.trim() === DEFAULT_INTRO[opening.role].trim() ? "" : text)} className="rounded-full bg-brand-500 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">บันทึก</button>
        </div>
      </div>
    </div>
  );
}

// Job applications from /jobs/editor and /jobs/creator. Owner + staff with the รับสมัครงาน permission.
export default function RecruitPage() {
  const [apps, setApps] = useState<App[]>([]);
  const [openings, setOpenings] = useState<Record<JobRole, Opening> | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState("");
  const [role, setRole] = useState<JobRole>("creator");
  const [status, setStatus] = useState<string>("all");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [editIntro, setEditIntro] = useState<JobRole | null>(null);
  const [toast, setToast] = useState("");
  const [tab, setTab] = useState<"jobs" | "feedback">("jobs");

  const load = useCallback(async () => {
    try {
      const d = await api<{ applications: App[]; openings: Record<JobRole, Opening> }>("/api/jobs");
      setApps(d.applications);
      setOpenings(d.openings);
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => void load(), [load]);

  const byRole = useMemo(() => apps.filter((a) => a.role === role), [apps, role]);
  const counts = useMemo(() => {
    const m: Record<string, number> = { all: byRole.length };
    for (const a of byRole) m[a.status] = (m[a.status] ?? 0) + 1;
    return m;
  }, [byRole]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return byRole.filter((a) => (status === "all" || a.status === status) && (!t || [a.fullName, a.nickname, a.phone, a.lineId, a.province, String(a.refNo)].join(" ").toLowerCase().includes(t)));
  }, [byRole, q, status]);
  const current = apps.find((a) => a.id === openId) ?? null;

  async function toggleOpen(r: JobRole) {
    if (!openings) return;
    const next = !openings[r].isOpen;
    setOpenings({ ...openings, [r]: { ...openings[r], isOpen: next } });
    try {
      const d = await api<{ openings: Record<JobRole, Opening> }>("/api/jobs", { method: "PATCH", body: JSON.stringify({ opening: { role: r, isOpen: next } }) });
      setOpenings(d.openings);
      setToast(next ? `เปิดรับสมัคร ${ROLE_SHORT[r]} แล้ว` : `ปิดรับสมัคร ${ROLE_SHORT[r]} แล้ว`);
    } catch (e) {
      alert(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
      void load();
    }
  }
  function copyLink(r: JobRole) {
    const url = `${location.origin}/jobs/${r}`;
    void navigator.clipboard?.writeText(url).then(() => setToast(`คัดลอกลิงก์ ${ROLE_SHORT[r]} แล้ว`), () => prompt("คัดลอกลิงก์นี้", url));
  }

  if (loading) return <><Topbar title="รับสมัครงาน" /><LoadingView /></>;

  return (
    <>
      <Topbar title="รับสมัครงาน" subtitle="Editor · Content Creator" />
      <div className="mx-auto w-full max-w-5xl flex-1 space-y-4 p-4 pb-24 sm:p-6">
        <div className="flex gap-5 border-b border-gray-200">
          {([["jobs", "ใบสมัครงาน"], ["feedback", "แบบประเมินกิจกรรม"]] as const).map(([k, t]) => (
            <button key={k} onClick={() => setTab(k)} className={cn("-mb-px border-b-2 pb-2.5 text-sm font-semibold", tab === k ? "border-brand-500 text-gray-900" : "border-transparent text-gray-500")}>{t}</button>
          ))}
        </div>
        {tab === "feedback" ? Object.values(EVENTS).map((ev) => <FeedbackPanel key={ev.key} event={ev} onToast={setToast} />) : <>
        {err && <p className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{err}</p>}

        <div className="grid gap-3 sm:grid-cols-2">
          {(["creator", "editor"] as const).map((r) => {
            const o = openings?.[r];
            const fresh = apps.filter((a) => a.role === r && a.status === "new").length;
            return (
              <div key={r} className={cn("rounded-2xl border bg-white p-4 shadow-card", role === r ? "border-brand-300 ring-2 ring-brand-100" : "border-gray-100")}>
                <button onClick={() => setRole(r)} className="w-full text-left">
                  <p className="text-xs text-gray-500">ใบสมัคร {apps.filter((a) => a.role === r).length} ใบ{fresh ? <span className="ml-1.5 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">ใหม่ {fresh}</span> : null}</p>
                  <p className="mt-0.5 font-bold">{ROLE_TITLE[r]}</p>
                </button>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button onClick={() => toggleOpen(r)} className={cn("flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold", o?.isOpen ? "bg-emerald-50 text-emerald-700" : "bg-gray-100 text-gray-500")}>
                    <span className={cn("relative h-4 w-7 rounded-full transition", o?.isOpen ? "bg-emerald-500" : "bg-gray-300")}><span className={cn("absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all", o?.isOpen ? "left-3.5" : "left-0.5")} /></span>
                    {o?.isOpen ? "เปิดรับอยู่" : "ปิดรับแล้ว"}
                  </button>
                  <button onClick={() => copyLink(r)} className="flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700"><Copy size={13} /> คัดลอกลิงก์</button>
                  <a href={`/jobs/${r}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700"><ExternalLink size={13} /> เปิดดู</a>
                  <button onClick={() => setEditIntro(r)} className="flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700"><Pencil size={13} /> ข้อความหน้าแรก</button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex gap-1 rounded-full bg-gray-100 p-1">
          {(["creator", "editor"] as const).map((r) => (
            <button key={r} onClick={() => { setRole(r); setStatus("all"); }} className={cn("flex-1 rounded-full py-2 text-sm font-semibold", role === r ? "bg-white text-gray-900 shadow-sm" : "text-gray-500")}>
              {ROLE_SHORT[r]} ({apps.filter((a) => a.role === r).length})
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[["all", "ทั้งหมด"] as const, ...JOB_STATUSES].map(([k, t]) => (
            <button key={k} onClick={() => setStatus(k)} className={cn("rounded-full px-3 py-1.5 text-xs font-medium", status === k ? "bg-gray-900 text-white" : "border border-gray-200 bg-white text-gray-600")}>
              {t} {counts[k] ?? 0}
            </button>
          ))}
          <div className="relative ml-auto w-full sm:w-60">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input className={cn(input, "pl-8")} placeholder="ค้นหาชื่อ เบอร์ Line เลขที่" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>

        {shown.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-gray-200 bg-white py-12 text-center text-sm text-gray-400">ยังไม่มีใบสมัคร{status !== "all" ? "ในสถานะนี้" : ""}</p>
        ) : (
          <div className="grid gap-2">
            {shown.map((a) => (
              <button key={a.id} onClick={() => setOpenId(a.id)} className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-3.5 text-left shadow-card hover:border-brand-200">
                {a.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={a.photoUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
                ) : (
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-700">{a.nickname.slice(0, 2) || "?"}</span>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{a.nickname} <span className="font-normal text-gray-500">· {a.fullName}</span></p>
                  <p className="mt-0.5 truncate text-xs text-gray-500">{[a.age ? `${a.age} ปี` : "", a.province, labelOf(VEHICLES, a.vehicle), a.editDevice.map((d) => labelOf(EDIT_DEVICES, d)).join("/"), a.expectedSalary ? `฿${a.expectedSalary}` : ""].filter(Boolean).join(" · ")}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_TONE[a.status])}>{statusLabel(a.status)}</span>
                  <span className="text-[11px] text-gray-400">#{a.refNo} · {new Date(a.createdAt).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}</span>
                </div>
              </button>
            ))}
          </div>
        )}
        </>}
      </div>

      {current && (
        <Detail
          key={current.id}
          app={current}
          onClose={() => setOpenId(null)}
          onSaved={(a, msg) => { setApps((p) => p.map((x) => (x.id === a.id ? a : x))); if (msg) setToast(msg); window.dispatchEvent(new Event("pp:jobs")); }}
          onDeleted={(id) => { setApps((p) => p.filter((x) => x.id !== id)); setOpenId(null); setToast("ลบใบสมัครแล้ว"); window.dispatchEvent(new Event("pp:jobs")); }}
        />
      )}
      {editIntro && openings && <IntroEditor opening={openings[editIntro]} onClose={() => setEditIntro(null)} onSaved={(o) => { setOpenings(o); setEditIntro(null); setToast("บันทึกข้อความหน้าแรกแล้ว"); }} />}
      {toast && <Toast message={toast} onDone={() => setToast("")} />}
    </>
  );
}
