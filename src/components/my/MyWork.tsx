"use client";

import { LineConnect } from "@/components/line/LineConnect";
import { MyInfoCard } from "@/components/staff/MyInfoCard";
import { GoogleLink } from "@/components/auth/GoogleLink";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, startOfMonth, startOfWeek } from "date-fns";
import { th } from "date-fns/locale";
import { CalendarDays, ChevronDown, Download, ChevronLeft, ChevronRight, ExternalLink, ListChecks, Loader2, LogOut, MessageSquareWarning, Palette, PlusCircle, Send, UserCircle2 } from "lucide-react";
import { CiSheet, FixFeed, MyProfile, UploadSheet } from "@/components/my/MyExtras";
import { NotificationBell } from "@/components/layout/NotificationBell";
import { ScriptText } from "@/components/ui/ScriptText";
import { APP_LOGO_SRC, APP_NAME } from "@/config/branding";
import { bucketOf, type MyBucket, type MyTask } from "@/lib/myWorkTypes";
import { cn } from "@/lib/utils";
import { DraftUploadButton } from "@/components/v2/DraftUploadButton";

const SECTIONS: { key: MyBucket; title: string; hint?: string; tone: string; open: boolean }[] = [
  { key: "todo", title: "ต้องทำ", hint: "เรียงตามวันตัดต่อ", tone: "text-gray-800", open: true },
  { key: "revise", title: "ต้องแก้", hint: "ถูกส่งกลับมาพร้อมบรีฟ", tone: "text-rose-600", open: true },
  { key: "deliver", title: "ส่ง Drive", hint: "ลูกค้าอนุมัติแล้ว โหลดไฟล์ → อัปขึ้น Drive → วางลิงก์", tone: "text-sky-600", open: true },
  { key: "review", title: "ส่งตรวจแล้ว", hint: "รอผู้รับผิดชอบ/ลูกค้าตรวจ", tone: "text-amber-600", open: true },
  { key: "done", title: "เสร็จแล้ว", tone: "text-emerald-600", open: false },
];

const fmt = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short" }) : "—");
// Bangkok calendar day (UTC would show yesterday until 07:00)
const todayIso = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok" }).format(new Date());
const withScheme = (u: string) => (/^https?:\/\//i.test(u) ? u : `https://${u}`);

function Deadline({ label, date }: { label: string; date?: string | null }) {
  const late = !!date && date < todayIso();
  const today = date === todayIso();
  return (
    <span className={cn("rounded-full bg-gray-100 px-2.5 py-1 text-[11px] font-medium text-gray-600", late && "bg-rose-100 text-rose-700", today && "bg-orange-100 text-orange-700")}>
      {label} {fmt(date)}
    </span>
  );
}

function LinkBtn({ label, url }: { label: string; url?: string | null }) {
  if (!url) return null;
  return (
    <a href={withScheme(url)} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-100">
      <ExternalLink size={12} /> {label}
    </a>
  );
}

// Approved by the client: download the draft, put the final file on Drive, paste the link.
function DeliverBox({ t, onChange }: { t: MyTask; onChange: () => void }) {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState<"" | "dl" | "send">("");
  async function download() {
    setBusy("dl");
    try {
      const res = await fetch(`/api/drafts/deliver?taskId=${t.id}`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.downloadUrl) return window.alert(data.error ?? "ไม่พบไฟล์ดราฟ");
      window.location.href = data.downloadUrl;
    } finally {
      setBusy("");
    }
  }
  async function send() {
    setBusy("send");
    try {
      const res = await fetch("/api/drafts/deliver", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId: t.id, finalUrl: link }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) return window.alert(data.error ?? "บันทึกไม่สำเร็จ");
      onChange();
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="mt-3 space-y-2 rounded-xl border border-sky-100 bg-sky-50 p-3">
      <p className="text-xs font-semibold text-sky-700">ลูกค้าอนุมัติแล้ว — ส่งไฟล์ Final ขึ้น Drive</p>
      <p className="text-[11px] text-gray-500">1) โหลดไฟล์ 2) อัปขึ้น Drive ตั้งแชร์ "ทุกคนที่มีลิงก์ดูได้" 3) วางลิงก์แล้วกดส่ง — ลูกค้าจะเห็นลิงก์ทันที และไฟล์ดราฟในระบบจะถูกลบ</p>
      <button onClick={download} disabled={busy !== ""} className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-700 disabled:opacity-50">
        <Download size={13} /> {busy === "dl" ? "กำลังเตรียม…" : "โหลดไฟล์"}
      </button>
      <div className="flex gap-2">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="วางลิงก์ Google Drive ของไฟล์ Final" className="min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm" />
        <button onClick={send} disabled={!link.trim() || busy !== ""} className="shrink-0 rounded-lg bg-brand-500 px-3 py-2 text-sm font-medium text-white disabled:opacity-40">
          {busy === "send" ? "…" : "ส่งลิงก์"}
        </button>
      </div>
    </div>
  );
}

function TaskCard({ t, onChange }: { t: MyTask; onChange: () => void }) {
  const [open, setOpen] = useState(false);
  const [ci, setCi] = useState(false);
  const editable = t.type === "edit" || t.type === "qc";

  return (
    <div className={cn("rounded-2xl border bg-white p-4 shadow-card", t.type === "edit" && t.revisionCount > 0 ? "border-rose-200" : "border-gray-100")}>
      <p className="text-xs font-medium text-gray-400">{t.clientName}</p>
      <p className="text-base font-semibold text-gray-900">{t.title}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Deadline label="ส่งงานภายใน" date={t.editDate} />
        {t.needs4k && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">ต้องการ 4K</span>}
        {t.revisionCount > 0 && <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11px] font-medium text-rose-700">แก้รอบที่ {t.revisionCount}</span>}
      </div>

      {t.type === "edit" && t.revisionCount > 0 && t.revisionBrief && (
        <div className="mt-3 rounded-xl border border-rose-100 bg-rose-50 px-3 py-2">
          <p className="text-xs font-semibold text-rose-700">บรีฟแก้</p>
          <p className="whitespace-pre-wrap text-sm text-gray-800">{t.revisionBrief}</p>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <LinkBtn label="ฟุตเทจ" url={t.footageUrl} />
        <button onClick={() => setCi(true)} className="flex items-center gap-1 rounded-lg border border-pink-200 bg-pink-50 px-3 py-1.5 text-xs font-medium text-pink-700 hover:bg-pink-100">
          <Palette size={12} /> CI Brand
        </button>
        {ci && <CiSheet clientId={t.clientId} onClose={() => setCi(false)} />}
        <LinkBtn label="Ref" url={t.refLink} />
        <LinkBtn label="งานที่ส่ง (Final)" url={t.finalUrl} />
        <button onClick={() => setOpen((v) => !v)} className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50">
          {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />} รายละเอียด / สคริปต์
        </button>
      </div>

      {open && (
        <div className="mt-3 space-y-3 border-t border-gray-100 pt-3">
          {t.scriptText ? <ScriptText text={t.scriptText} className="rounded-lg bg-gray-50 p-3 text-sm text-gray-700" /> : <p className="text-sm text-gray-400">ยังไม่มีสคริปต์</p>}
          {t.shots.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">Shot list</p>
              <ul className="list-inside list-decimal space-y-0.5 text-sm text-gray-700">{t.shots.map((s, i) => <li key={i}>{s}</li>)}</ul>
            </div>
          )}
          {t.notes && (
            <div>
              <p className="mb-1 text-xs font-medium text-gray-500">โน้ต</p>
              <p className="whitespace-pre-wrap text-sm text-gray-700">{t.notes}</p>
            </div>
          )}
        </div>
      )}

      {t.needsDrive && <DeliverBox t={t} onChange={onChange} />}

      {editable && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
          {/* main way: upload the draft video — the team reviews it in the system */}
          <DraftUploadButton taskId={t.id} title={`${t.clientName} · ${t.title}`} label={t.type === "edit" ? "อัปโหลดดราฟ + ส่งงาน" : "อัปโหลดดราฟใหม่"} onDone={onChange} className="w-full justify-center sm:w-auto" />
          <p className="w-full rounded-lg bg-brand-50 px-3 py-2 text-[12px] leading-relaxed text-brand-800">
            <b>อัปโหลดไฟล์ดราฟเข้าระบบตรงนี้เลย</b> — ไม่ต้องอัปขึ้น Google Drive แล้วเอาลิงก์มาวาง อัปเสร็จระบบส่งให้ทีมตรวจให้เองทันที
            (ไฟล์ Final ขึ้น Drive ทีหลัง เฉพาะตอนลูกค้าอนุมัติแล้ว ในกลุ่ม “ส่ง Drive”)
          </p>
        </div>
      )}
    </div>
  );
}

const WEEKDAYS = ["จ.", "อ.", "พ.", "พฤ.", "ศ.", "ส.", "อา."];

// The editor's own calendar: the days they work on a clip (วันตัดต่อ) and the
// delivery deadlines of clips that are still theirs to finish. Tap a day to see
// its clips below.
function MyCalendar({ tasks, onChange }: { tasks: MyTask[]; onChange: () => void }) {
  const [anchor, setAnchor] = useState(() => new Date());
  const [day, setDay] = useState<string | null>(todayIso());
  const days = eachDayOfInterval({ start: startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }), end: endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }) });
  const working = tasks.filter((t) => t.type === "edit" || t.type === "qc");
  const editOn = (iso: string) => working.filter((t) => t.editDate === iso);
  const dayTasks = day ? editOn(day) : [];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-gray-900">{format(anchor, "MMMM yyyy", { locale: th })}</h2>
        <div className="flex items-center gap-1">
          <button onClick={() => setAnchor((a) => addMonths(a, -1))} className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500" aria-label="เดือนก่อน"><ChevronLeft size={16} /></button>
          <button onClick={() => { setAnchor(new Date()); setDay(todayIso()); }} className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600">วันนี้</button>
          <button onClick={() => setAnchor((a) => addMonths(a, 1))} className="rounded-lg border border-gray-200 bg-white p-1.5 text-gray-500" aria-label="เดือนถัดไป"><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card">
        <div className="grid grid-cols-7 border-b border-gray-100 text-center text-[11px] font-medium text-gray-400">
          {WEEKDAYS.map((d) => <div key={d} className="py-1.5">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {days.map((d) => {
            const iso = format(d, "yyyy-MM-dd");
            const e = editOn(iso).length;
            const isToday = iso === todayIso();
            return (
              <button
                key={iso}
                onClick={() => setDay(iso)}
                className={cn("flex min-h-[64px] flex-col items-center gap-0.5 border-b border-r border-gray-50 p-1 text-xs", !isSameMonth(d, anchor) && "bg-gray-50/70 text-gray-300", day === iso && "bg-brand-50 ring-1 ring-inset ring-brand-300")}
              >
                <span className={cn("flex h-5 min-w-5 items-center justify-center rounded-full px-1 font-medium", isToday ? "bg-brand-500 text-white" : "text-gray-600")}>{d.getDate()}</span>
                {e > 0 && <span className="w-full truncate rounded bg-sky-100 px-1 text-[10px] font-medium text-sky-700">{e} งาน</span>}
              </button>
            );
          })}
        </div>
      </div>
      <p className="flex gap-3 text-[11px] text-gray-400">
        <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-400" />วันที่ต้องตัดและส่งงาน</span>
      </p>
      {day && (
        <section>
          <h3 className="mb-2 text-sm font-semibold text-gray-700">{format(new Date(day), "d MMMM", { locale: th })} · {dayTasks.length} งาน</h3>
          <div className="space-y-3">
            {dayTasks.map((t) => <TaskCard key={t.id} t={t} onChange={onChange} />)}
            {dayTasks.length === 0 && <p className="rounded-2xl border border-gray-100 bg-white p-6 text-center text-sm text-gray-400">ไม่มีงานในวันนี้</p>}
          </div>
        </section>
      )}
    </div>
  );
}

// The only screen for people locked to their own work (outsourced editors).
export function MyWork({ name }: { name: string }) {
  const router = useRouter();
  const [tasks, setTasks] = useState<MyTask[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"list" | "calendar" | "fix" | "me">("list");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [filter, setFilter] = useState<MyBucket | "all" | null>(null); // null = not chosen yet → best default
  const [contract, setContract] = useState<{ kind: string; contractNo: string; target: number; done: number; shootTarget?: number; shootDays?: number } | null>(null);

  async function load() {
    try {
      const res = await fetch("/api/my/tasks", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? String(res.status));
      setTasks(data.tasks);
      setContract(data.contract ?? null);
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  }

  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 60_000);
    return () => clearInterval(t);
  }, []);

  const grouped = useMemo(() => {
    const g: Record<MyBucket, MyTask[]> = { revise: [], deliver: [], todo: [], review: [], done: [] };
    for (const t of tasks ?? []) g[bucketOf(t)].push(t);
    g.todo.sort((a, b) => (a.editDate ?? "9999").localeCompare(b.editDate ?? "9999"));
    g.revise.sort((a, b) => (a.editDate ?? "9999").localeCompare(b.editDate ?? "9999"));
    g.done.reverse();
    return g;
  }, [tasks]);

  // first visit: jump to what needs attention (sent-back work first, then to-do)
  // chosen once and then kept: a clip moving to "ส่งตรวจ" must not throw the screen to another tab
  const firstPick = useRef<MyBucket | "all" | null>(null);
  if (tasks && firstPick.current === null) firstPick.current = grouped.revise.length > 0 ? "revise" : grouped.deliver.length > 0 ? "deliver" : grouped.todo.length > 0 ? "todo" : "all";
  const active: MyBucket | "all" = filter ?? firstPick.current ?? "all";

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="flex h-16 items-center justify-between border-b border-gray-100 bg-white px-4 sm:px-6">
        <div className="flex items-center gap-2">
          <Image src={APP_LOGO_SRC} alt="" width={28} height={28} className="h-7 w-7 rounded-lg" />
          <div>
            <p className="text-sm font-semibold leading-tight text-gray-900">งานของฉัน</p>
            <p className="text-xs leading-tight text-gray-500">{name} · {APP_NAME}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <NotificationBell />
          <button
            onClick={async () => {
              await fetch("/api/auth/logout", { method: "POST" });
              router.push("/login");
              router.refresh();
            }}
            className="rounded-full p-2 text-gray-400 hover:bg-gray-50 hover:text-gray-700"
            aria-label="ออกจากระบบ"
          >
            <LogOut size={18} />
          </button>
        </div>
      </header>

      {view === "list" && (
        <div className="mx-auto max-w-3xl space-y-3 px-4 pt-4 empty:hidden">
          <LineConnect />
          <MyInfoCard />
          <GoogleLink />
        </div>
      )}
      {view === "list" && contract && contract.target > 0 && (
        <div className="mx-auto max-w-3xl px-4 pt-4">
          <div className="rounded-2xl border border-gray-100 bg-white px-4 py-3 text-sm text-gray-700 shadow-card">
            <p className="text-xs text-gray-400">สัญญา {contract.contractNo}</p>
            <p className="font-medium">
              {contract.kind === "freelance" ? "สัญญารอบนี้" : "เดือนนี้"} ผ่านแล้ว {contract.done} / {contract.target} คลิป
              {contract.kind === "monthly" && contract.shootTarget ? ` · ลงถ่าย ${contract.shootDays ?? 0} / ${contract.shootTarget} วัน` : ""}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-gray-100">
              <div className="pp-bar h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, Math.round((contract.done / contract.target) * 100))}%` }} />
            </div>
          </div>
        </div>
      )}


      {view === "fix" && (
        <div className="h-[calc(100dvh-8rem)] bg-gray-950">
          <FixFeed onUploaded={load} />
        </div>
      )}
      {view === "me" && (
        <div className="mx-auto max-w-3xl px-4 py-4">
          <MyProfile contract={contract} inProgress={(tasks ?? []).filter((t) => t.type === "edit" || t.type === "qc").length} />
        </div>
      )}

      <main className={cn("mx-auto max-w-3xl space-y-6 px-4 pb-24 pt-4", (view === "fix" || view === "me") && "hidden")}>
        {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        {tasks === null && !error && <p className="py-10 text-center text-sm text-gray-400">กำลังโหลด…</p>}
        {tasks !== null && view === "list" && tasks.length === 0 && <p className="rounded-2xl border border-gray-100 bg-white p-10 text-center text-sm text-gray-400">ยังไม่มีงานที่มอบหมายให้คุณ</p>}
        {tasks !== null && view === "calendar" && <MyCalendar tasks={tasks} onChange={load} />}
        {tasks !== null && view === "list" && tasks.length > 0 && (
          <>
            {/* filter chips, like the dashboard's stage filter */}
            <div className="sticky top-0 z-10 -mx-4 flex gap-2 overflow-x-auto bg-gray-50/95 px-4 py-2 backdrop-blur">
              <button
                onClick={() => setFilter("all")}
                className={cn("shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium", active === "all" ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-600")}
              >
                ทั้งหมด {tasks.length}
              </button>
              {SECTIONS.map((s) => (
                <button
                  key={s.key}
                  onClick={() => setFilter(s.key)}
                  className={cn(
                    "shrink-0 rounded-full border px-3.5 py-1.5 text-sm font-medium",
                    active === s.key ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-600",
                    active !== s.key && s.key === "revise" && grouped.revise.length > 0 && "border-rose-200 bg-rose-50 text-rose-600",
                    active !== s.key && s.key === "deliver" && grouped.deliver.length > 0 && "border-sky-200 bg-sky-50 text-sky-700",
                    grouped[s.key].length === 0 && "opacity-40",
                  )}
                >
                  {s.title} {grouped[s.key].length}
                </button>
              ))}
            </div>
            {SECTIONS.filter((s) => active === "all" || active === s.key).map((s) => {
              const list = grouped[s.key];
              if (list.length === 0) return active === s.key ? <p key={s.key} className="rounded-2xl border border-gray-100 bg-white p-8 text-center text-sm text-gray-400">ไม่มีงานในกลุ่ม "{s.title}"</p> : null;
              return (
                <section key={s.key}>
                  {active === "all" && <h2 className={cn("mb-2 text-sm font-semibold", s.tone)}>{s.title} ({list.length}) {s.hint && <span className="text-xs font-normal text-gray-400">{s.hint}</span>}</h2>}
                  <div className="space-y-3">
                    {list.map((t) => (
                      <TaskCard key={t.id} t={t} onChange={load} />
                    ))}
                  </div>
                </section>
              );
            })}
          </>
        )}
      </main>

      {uploadOpen && <UploadSheet tasks={tasks ?? []} onClose={() => setUploadOpen(false)} onDone={load} />}

      {/* tab bar: งานของฉัน · ปฏิทิน · (+) อัปดราฟ · แก้งาน · โปรไฟล์ */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-gray-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-around">
          {(
            [
              ["list", "งานของฉัน", ListChecks],
              ["calendar", "ปฏิทิน", CalendarDays],
            ] as const
          ).map(([k, label, Icon]) => (
            <button key={k} onClick={() => setView(k)} className={cn("flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium", view === k ? "text-brand-600" : "text-gray-500")}>
              <Icon size={22} />
              {label}
            </button>
          ))}
          <button onClick={() => setUploadOpen(true)} className="flex flex-1 flex-col items-center gap-0.5 py-1 text-[11px] font-medium text-brand-500" aria-label="อัปดราฟ">
            <PlusCircle size={28} />
            อัปดราฟ
          </button>
          <button onClick={() => setView("fix")} className={cn("relative flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium", view === "fix" ? "text-brand-600" : "text-gray-500")}>
            <MessageSquareWarning size={22} />
            แก้งาน
            {grouped.revise.length > 0 && <span className="absolute right-[24%] top-0.5 min-w-4 rounded-full bg-rose-500 px-1 text-center text-[10px] font-bold leading-4 text-white">{grouped.revise.length}</span>}
          </button>
          <button onClick={() => setView("me")} className={cn("flex flex-1 flex-col items-center gap-0.5 py-1.5 text-[11px] font-medium", view === "me" ? "text-brand-600" : "text-gray-500")}>
            <UserCircle2 size={22} />
            โปรไฟล์
          </button>
        </div>
      </nav>
    </div>
  );
}
