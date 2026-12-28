"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Search, Star, Telescope } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Card } from "@/components/ui/Card";
import Link from "@/components/ui/Link";
import { LoadingView } from "@/components/ui/LoadingView";
import { Chips, FirstFrame, Pill, Segments, StatusPill, api, errorText, field, primaryBtn } from "@/components/research/parts";
import { BUSINESS, FEELS, GOALS, KIND_LABEL, MARKETS, PLATFORMS, STYLES, type JobRow, type Platform, type ResearchKind } from "@/lib/research";
import { listClients } from "@/lib/supabase/queries";
import type { Client } from "@/lib/types";
import { cn } from "@/lib/utils";

const EMPTY = { text: "", clientId: "", market: "both" as keyof typeof MARKETS, business: [] as string[], styles: [] as string[], feels: [] as string[], goal: [] as string[], platforms: Object.keys(PLATFORMS), platform: "tiktok" as Platform, days: "180", clips: "10", notes: "", urls: "" };
const PLATFORM_OPTIONS = Object.entries(PLATFORMS) as [Platform, string][];
const labelCls = "mb-1 block text-xs font-medium text-gray-500";

export default function ResearchPage() {
  const router = useRouter();
  const [jobs, setJobs] = useState<JobRow[] | null>(null);
  const [canStart, setCanStart] = useState(false);
  const [clients, setClients] = useState<Client[]>([]);
  const [mode, setMode] = useState<"search" | "channel">("search");
  const [f, setF] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [show, setShow] = useState({ kind: "all" as "all" | ResearchKind, clientId: "", q: "", starred: false });
  const set = (patch: Partial<typeof EMPTY>) => setF((p) => ({ ...p, ...patch }));

  const load = useCallback(async () => {
    try {
      const d = await api<{ jobs: JobRow[]; canStart: boolean }>("/api/research");
      setJobs(d.jobs);
      setCanStart(d.canStart);
      setLoadError("");
    } catch (e) {
      setLoadError(errorText(e));
      setJobs((p) => p ?? []);
    }
  }, []);
  useEffect(() => {
    void load();
    listClients().then(setClients).catch(console.error);
    // opened from a client's page: /research?client=<id>
    const pre = new URLSearchParams(window.location.search).get("client");
    if (pre) {
      set({ clientId: pre });
      setShow((p) => ({ ...p, clientId: pre }));
    }
  }, [load]);
  const active = jobs?.some((j) => j.status === "queued" || j.status === "running");
  useEffect(() => {
    if (!active) return;
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [active, load]);

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { text, ...rest } = f;
      const { id } = await api<{ id: string }>("/api/research", "POST", { kind: mode, ...rest, topic: text, account: text });
      router.push(`/research/${id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  async function star(j: JobRow) {
    const flip = (v: boolean) => setJobs((p) => p && p.map((x) => (x.id === j.id ? { ...x, starred: v } : x)));
    flip(!j.starred);
    await api(`/api/research/${j.id}`, "PATCH", { starred: !j.starred }).catch(() => flip(j.starred));
  }

  const clientName = (id: string | null) => clients.find((c) => c.id === id)?.name;
  const q = show.q.trim().toLowerCase();
  const shown = (jobs ?? []).filter(
    (j) =>
      (show.kind === "all" || j.kind === show.kind) &&
      (!show.clientId || j.clientId === show.clientId) &&
      (!show.starred || j.starred) &&
      (!q || `${j.title} ${j.summary.headline ?? ""} ${clientName(j.clientId) ?? ""}`.toLowerCase().includes(q)),
  );
  const clientOptions = clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>);

  return (
    <>
      <Topbar title="ค้นหาไอเดีย" subtitle="หาคลิปที่ดัง วิเคราะห์ว่าทำไมดัง แล้วสรุปเป็นไอเดียและสคริปต์" />
      {jobs === null ? (
        <LoadingView />
      ) : (
        <div className="flex-1 space-y-6 p-4 sm:p-6">
          {canStart && (
            <Card className="space-y-4">
              <Segments label="สิ่งที่อยากทำ" options={[["search", "ค้นหาไอเดีย"], ["channel", "วิเคราะห์ช่อง"]]} value={mode} onChange={(m) => { setMode(m); setError(""); }} />
              <form onSubmit={start} className="space-y-4">
                <div>
                  <label htmlFor="r-text" className={labelCls}>{mode === "search" ? "อยากได้ไอเดียเรื่องอะไร" : "ลิงก์ช่อง หรือ @ชื่อบัญชี"}</label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <div className="relative flex-1">
                      <Search size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input id="r-text" value={f.text} onChange={(e) => set({ text: e.target.value })} maxLength={mode === "search" ? 200 : 300}
                        placeholder={mode === "search" ? "เช่น คาเฟ่เปิดใหม่ในเมือง" : "เช่น tiktok.com/@ชื่อร้าน"}
                        className="w-full rounded-xl border border-gray-200 py-3 pl-10 pr-3 text-base focus:outline-none focus:ring-2 focus:ring-brand-300" />
                    </div>
                    <button disabled={busy || !f.text.trim()} className={primaryBtn}>
                      <Telescope size={16} /> {busy ? "กำลังส่ง..." : mode === "search" ? "ค้นหาไอเดีย" : "วิเคราะห์ช่อง"}
                    </button>
                  </div>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <label>
                    <span className={labelCls}>ลูกค้า (ไม่บังคับ)</span>
                    <select value={f.clientId} onChange={(e) => set({ clientId: e.target.value })} className={field}><option value="">ไม่ระบุ</option>{clientOptions}</select>
                  </label>
                  {mode === "search" ? (
                    <label>
                      <span className={labelCls}>ตลาด</span>
                      <select value={f.market} onChange={(e) => set({ market: e.target.value as keyof typeof MARKETS })} className={field}>
                        {Object.entries(MARKETS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </label>
                  ) : (
                    <label>
                      <span className={labelCls}>แพลตฟอร์ม (ใช้เมื่อพิมพ์แค่ @ชื่อ)</span>
                      <select value={f.platform} onChange={(e) => set({ platform: e.target.value as Platform })} className={field}>
                        {PLATFORM_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                      </select>
                    </label>
                  )}
                </div>
                <details className="group rounded-xl border border-gray-100 bg-gray-50">
                  <summary className="flex cursor-pointer list-none items-center gap-1.5 px-4 py-3 text-sm font-medium text-gray-700">
                    <ChevronDown size={15} className="text-gray-400 transition-transform group-open:rotate-180" /> ตัวเลือกเพิ่มเติม
                  </summary>
                  <div className="space-y-4 px-4 pb-4">
                    <Chips label="ประเภทธุรกิจ" options={BUSINESS} value={f.business} onChange={(business) => set({ business })} />
                    {mode === "search" ? (
                      <>
                        <Chips label="สไตล์" options={STYLES} value={f.styles} onChange={(styles) => set({ styles })} />
                        <Chips label="ฟีล" options={FEELS} value={f.feels} onChange={(feels) => set({ feels })} />
                        <Chips label="แพลตฟอร์ม" options={PLATFORM_OPTIONS.map(([, l]) => l)} value={PLATFORM_OPTIONS.filter(([k]) => f.platforms.includes(k)).map(([, l]) => l)}
                          onChange={(v) => set({ platforms: PLATFORM_OPTIONS.filter(([, l]) => v.includes(l)).map(([k]) => k) })} />
                        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                          <label>
                            <span className={labelCls}>ย้อนหลัง</span>
                            <select value={f.days} onChange={(e) => set({ days: e.target.value })} className={field}>
                              <option value="30">30 วัน</option><option value="90">3 เดือน</option><option value="180">6 เดือน</option><option value="365">1 ปี</option>
                            </select>
                          </label>
                          <label>
                            <span className={labelCls}>จำนวนคลิปที่วิเคราะห์ (3–15)</span>
                            <input type="number" min={3} max={15} value={f.clips} onChange={(e) => set({ clips: e.target.value })} className={field} />
                          </label>
                        </div>
                        <label className="block">
                          <span className={labelCls}>ลิงก์คลิปที่อยากให้ดูด้วย (บรรทัดละลิงก์ ไม่เกิน 10)</span>
                          <textarea rows={2} value={f.urls} onChange={(e) => set({ urls: e.target.value })} placeholder="https://www.tiktok.com/@.../video/..." className={field} />
                        </label>
                      </>
                    ) : (
                      <Chips label="เป้าหมาย" options={GOALS} value={f.goal} onChange={(goal) => set({ goal })} />
                    )}
                    <label className="block">
                      <span className={labelCls}>รายละเอียดเพิ่ม เช่น กลุ่มเป้าหมาย งบ ข้อจำกัด</span>
                      <textarea rows={2} maxLength={1000} value={f.notes} onChange={(e) => set({ notes: e.target.value })} className={field} />
                    </label>
                  </div>
                </details>
                {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p>}
              </form>
            </Card>
          )}

          <section className="space-y-3" aria-label="คลังผลค้นหา">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="mr-2 text-base font-semibold text-gray-900">คลังผลค้นหา</h2>
              <Segments label="ประเภท" options={[["all", "ทั้งหมด"], ...(Object.entries(KIND_LABEL) as [ResearchKind, string][])]} value={show.kind} onChange={(kind) => setShow({ ...show, kind })} />
              <button type="button" aria-pressed={show.starred} onClick={() => setShow({ ...show, starred: !show.starred })}
                className={cn("flex items-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-medium", show.starred ? "border-amber-300 bg-amber-50 text-amber-700" : "border-gray-200 bg-white text-gray-600")}>
                <Star size={14} className={show.starred ? "fill-amber-400 text-amber-400" : ""} /> ติดดาว
              </button>
              <div className="flex w-full gap-2 sm:ml-auto sm:w-auto">
                <select aria-label="ลูกค้า" value={show.clientId} onChange={(e) => setShow({ ...show, clientId: e.target.value })} className={cn(field, "min-w-0 sm:w-44")}><option value="">ลูกค้าทั้งหมด</option>{clientOptions}</select>
                <input type="search" aria-label="ค้นในคลัง" value={show.q} onChange={(e) => setShow({ ...show, q: e.target.value })} placeholder="ค้นในคลัง" className={cn(field, "min-w-0 sm:w-44")} />
              </div>
            </div>

            {loadError && (
              <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{loadError} <button onClick={load} className="font-semibold underline">ลองใหม่</button></p>
            )}
            {shown.length === 0 && !loadError && (
              <p className="rounded-2xl border border-gray-100 bg-white p-8 text-center text-sm text-gray-500">
                {jobs.length ? "ไม่มีผลที่ตรงกับตัวกรอง" : canStart ? "ยังไม่มีผลค้นหา พิมพ์หัวข้อด้านบนเพื่อเริ่มงานแรก" : "ยังไม่มีผลค้นหา เมื่อเจ้าของ workspace ค้นแล้วจะขึ้นที่นี่"}
              </p>
            )}
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {shown.map((j) => (
                <Card key={j.id} className="relative overflow-hidden p-0 transition-shadow hover:shadow-md">
                  <div className={cn("grid grid-cols-3 gap-0.5 overflow-hidden bg-brand-50 sm:h-40", j.covers.length ? "h-40" : "h-20")}>
                    {j.covers.length ? (
                      j.covers.map((c) => <div key={c} className="relative overflow-hidden"><FirstFrame src={c} /></div>)
                    ) : (
                      <div className="col-span-3 flex items-center justify-center"><Telescope size={34} className="text-brand-300" /></div>
                    )}
                  </div>
                  <div className="space-y-1.5 p-4">
                    <div className="flex items-center gap-1.5">
                      <Pill className="bg-brand-50 font-medium text-brand-700">{KIND_LABEL[j.kind]}</Pill>
                      {j.status !== "done" && <StatusPill status={j.status} />}
                      {j.summary.clips ? <span className="text-xs text-gray-500">{j.summary.clips} คลิป</span> : null}
                    </div>
                    {/* the link covers the card; the star sits above it */}
                    <Link href={`/research/${j.id}`} className="line-clamp-2 text-sm font-semibold text-gray-900 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-2xl focus-visible:after:ring-2 focus-visible:after:ring-brand-300">{j.title}</Link>
                    {j.summary.headline && <p className="line-clamp-2 text-xs leading-relaxed text-gray-600">{j.summary.headline}</p>}
                    <p className="truncate text-xs text-gray-500">{[clientName(j.clientId), new Date(j.createdAt).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" })].filter(Boolean).join(" · ")}</p>
                  </div>
                  <button onClick={() => star(j)} aria-pressed={j.starred} aria-label={`ติดดาว ${j.title}`} className="absolute right-2 top-2 z-10 rounded-full bg-white/95 p-2 shadow-card">
                    <Star size={16} className={j.starred ? "fill-amber-400 text-amber-400" : "text-gray-400"} />
                  </button>
                </Card>
              ))}
            </div>
          </section>
        </div>
      )}
    </>
  );
}
