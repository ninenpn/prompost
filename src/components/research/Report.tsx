"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, Copy, Play, Save } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { PLATFORMS, clipUrl, dayToClip, duration, ideaToClip, num, pct, scriptText, scriptToClip, type Clip, type Idea, type NewClip, type PlanDay, type Platform, type ResearchResult, type Script } from "@/lib/research";
import { listClients } from "@/lib/supabase/queries";
import type { Client } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ClipModal } from "./ClipModal";
import { FirstFrame, Pill, Segments, api, errorText, field, primaryBtn, quietBtn } from "./parts";

const H = ({ children }: { children: React.ReactNode }) => <h2 className="text-base font-semibold text-gray-900">{children}</h2>;
const List = ({ items }: { items: string[] }) => <ul className="list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-gray-700">{items.map((x) => <li key={x}>{x}</li>)}</ul>;
const Stat = ({ label, value }: { label: string; value: string }) => (
  <div className="flex flex-col-reverse justify-end rounded-xl bg-gray-50 px-3 py-2.5"><dt className="text-xs text-gray-500">{label}</dt><dd className="text-lg font-semibold tabular-nums text-gray-900">{value}</dd></div>
);

type Tab = "overview" | "clips" | "ideas" | "scripts" | "days" | "plan";

// Report of a finished job. `planner` = the "make a plan" tab of a channel report.
export function Report({ result: r, images, clientId, planner, onToast }: { result: ResearchResult; images: Record<string, string>; clientId: string | null; planner?: React.ReactNode; onToast: (m: string) => void }) {
  const clips = useMemo(() => r.clips ?? [], [r]);
  const body = r.synthesis ?? r.report;
  const ideas = body?.ideas ?? [];
  const scripts = body?.scripts ?? [];
  const days = r.plan?.days ?? [];
  const tabs: [Tab, string][] = r.plan
    ? [["days", `ตาราง ${days.length} คลิป`], ["overview", "ภาพรวม"]]
    : [["overview", "ภาพรวม"], ["clips", `คลิป ${clips.length}`], ["ideas", `ไอเดีย ${ideas.length}`], ["scripts", `สคริปต์ ${scripts.length}`], ...(planner ? [["plan", "วางแผน"] as [Tab, string]] : [])];
  const [tab, setTab] = useState<Tab>(tabs[0][0]);
  const [open, setOpen] = useState<Clip | null>(null);
  const close = useCallback(() => setOpen(null), []);
  const [filter, setFilter] = useState("all");
  const [picked, setPicked] = useState<Record<string, NewClip>>({});

  const toggle = (key: string, clip: NewClip) =>
    setPicked((p) => {
      const next = { ...p };
      if (key in next) delete next[key];
      else next[key] = clip;
      return next;
    });
  const refs = (ns: number[]) =>
    ns.flatMap((n) => clips.find((c) => c.n === n) ?? []).map((c) => (
      <button key={c.n} onClick={() => setOpen(c)} aria-label={`เปิดคลิป ${c.n}`} className="rounded-md bg-gray-100 px-1.5 py-1 text-xs font-medium text-gray-700 hover:bg-brand-50 hover:text-brand-700">#{c.n}</button>
    ));

  const patterns = r.synthesis?.patterns ?? [];
  const groups: [string, string][] = r.report ? [["top", "ดังกว่าค่ากลาง"], ["low", "ต่ำกว่าค่ากลาง"]] : patterns.map((p) => [p.id, p.name]);
  const inGroup = (c: Clip) => filter === "all" || c.group === filter || patterns.some((p) => p.id === filter && p.clips.includes(c.n));

  return (
    <div className="space-y-4">
      <Segments label="ส่วนของรายงาน" options={tabs} value={tab} onChange={setTab} />

      {tab === "overview" && r.synthesis && (
        <>
          <Card className="space-y-3"><H>สรุป</H><List items={r.synthesis.summary} /></Card>
          <section className="space-y-3">
            <H>แนวทางที่เจอ</H>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {patterns.map((p) => (
                <Card key={p.id} className="flex flex-col gap-2 p-4">
                  <h3 className="text-sm font-semibold text-gray-900">{p.name}</h3>
                  <p className="flex-1 text-sm leading-relaxed text-gray-600">{p.why}</p>
                  <div className="flex flex-wrap items-center gap-1.5"><span className="text-xs text-gray-500">ตัวอย่าง</span>{refs(p.clips)}</div>
                </Card>
              ))}
            </div>
          </section>
          {r.synthesis.compare && (
            <section className="space-y-3">
              <H>ไทยกับต่างประเทศ</H>
              <div className="grid gap-3 lg:grid-cols-3">
                <Card className="space-y-2 p-4"><h3 className="text-sm font-semibold">ฝั่งไทย</h3><List items={r.synthesis.compare.th} /></Card>
                <Card className="space-y-2 p-4"><h3 className="text-sm font-semibold">ฝั่งต่างประเทศ</h3><List items={r.synthesis.compare.intl} /></Card>
                <Card className="space-y-2 border-brand-200 bg-brand-50 p-4"><h3 className="text-sm font-semibold text-brand-800">โอกาสที่ไทยยังไม่ค่อยมี</h3><List items={r.synthesis.compare.gap} /></Card>
              </div>
            </section>
          )}
        </>
      )}

      {tab === "overview" && r.report && (
        <>
          <Card className="space-y-4">
            <p className="text-sm leading-relaxed text-gray-700">{r.report.identity}</p>
            {r.stats && (
              <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <Stat label="ผู้ติดตาม" value={num(r.stats.followers)} />
                <Stat label="วิวค่ากลางต่อคลิป" value={num(r.stats.median_views)} />
                <Stat label="มีส่วนร่วมเฉลี่ย" value={pct(r.stats.avg_er)} />
                <Stat label="คลิปต่อสัปดาห์" value={String(r.stats.per_week ?? "-")} />
                <Stat label="ความยาวเฉลี่ย" value={r.stats.avg_duration ? duration(r.stats.avg_duration) : "-"} />
              </dl>
            )}
            {r.chart && r.chart.length > 0 && <ViewsChart chart={r.chart} median={r.stats?.median_views ?? 0} />}
          </Card>
          <div className="grid gap-3 lg:grid-cols-2">
            {([["อะไรได้ผล", r.report.works, "text-emerald-700"], ["อะไรไม่ได้ผล", r.report.not_working, "text-rose-700"]] as const).map(([title, points, color]) => (
              <Card key={title} className="space-y-3 p-4">
                <h2 className={cn("text-sm font-semibold", color)}>{title}</h2>
                <ul className="space-y-2.5">{points.map((p) => <li key={p.point} className="text-sm leading-relaxed text-gray-700">{p.point} <span className="inline-flex gap-1">{refs(p.clips)}</span></li>)}</ul>
              </Card>
            ))}
            <Card className="space-y-3 p-4"><h2 className="text-sm font-semibold text-gray-900">สิ่งที่ช่องยังขาด</h2><List items={r.report.gaps} /></Card>
            <Card className="space-y-3 border-brand-200 bg-brand-50 p-4"><h2 className="text-sm font-semibold text-brand-800">แก้ได้ทันทีในคลิปถัดไป</h2><List items={r.report.quick_wins} /></Card>
          </div>
          <section className="space-y-3">
            <H>แนวทางที่ควรทำต่อ</H>
            <div className="grid gap-3 md:grid-cols-2">
              {r.report.directions.map((d) => (
                <Card key={d.name} className="space-y-2 p-4"><h3 className="text-sm font-semibold text-gray-900">{d.name}</h3><p className="text-sm leading-relaxed text-gray-600">{d.why}</p><p className="text-sm leading-relaxed text-gray-800"><b className="font-semibold">ทำยังไง:</b> {d.how}</p></Card>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === "overview" && r.plan && (
        <>
          <Card className="space-y-3"><H>แนวคิดของแผน</H><p className="text-sm leading-relaxed text-gray-700">{r.plan.strategy}</p></Card>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {r.plan.pillars.map((p) => (
              <Card key={p.name} className="space-y-1.5 p-4"><h3 className="text-sm font-semibold text-gray-900">{p.name}</h3><p className="text-sm text-gray-600">{p.note}</p><p className="text-xs text-gray-500">{days.filter((d) => d.pillar === p.name).length} คลิป</p></Card>
            ))}
          </div>
          {!!r.plan.strengths?.length && <Card className="space-y-3"><H>จุดเด่นของช่องที่แผนนี้ชู</H><List items={r.plan.strengths.map((s) => `${s.point}: ${s.evidence}`)} /></Card>}
          {!!r.plan.tips.length && <Card className="space-y-3"><H>ข้อควรระวังและวิธีวัดผล</H><List items={r.plan.tips} /></Card>}
        </>
      )}

      {tab === "clips" && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {[["all", "ทั้งหมด"], ...groups].map(([k, l]) => (
              <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)} className={cn("rounded-full border px-3 py-1.5 text-xs font-medium", filter === k ? "border-brand-500 bg-brand-50 text-brand-700" : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50")}>{l}</button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
            {clips.filter(inGroup).map((c) => (
              <button key={c.n} onClick={() => setOpen(c)} className="flex flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white text-left shadow-card hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400">
                <span className="relative block aspect-[3/4] w-full overflow-hidden bg-gray-100">
                  {images[`${c.n}-hook`] && <FirstFrame src={images[`${c.n}-hook`]} />}
                  <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-8 text-xs font-semibold text-white"><Play size={12} className="fill-white" /> {num(c.views)}</span>
                  <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">#{c.n}</span>
                  {c.vs_median != null ? (
                    <span className={cn("absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white", c.group === "low" ? "bg-rose-600" : "bg-emerald-700")}>{c.vs_median}x</span>
                  ) : c.reach_multiple != null && c.reach_multiple >= 2 ? (
                    <span className="absolute right-2 top-2 rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold text-white">{num(c.reach_multiple)}x</span>
                  ) : null}
                </span>
                <span className="block w-full space-y-0.5 p-3">
                  <span className="line-clamp-2 text-sm font-medium leading-snug text-gray-900">{c.title || "(ไม่มีชื่อ)"}</span>
                  <span className="block truncate text-xs text-gray-500">{PLATFORMS[c.platform as Platform] ?? c.platform}{c.creator && ` · ${c.creator}`}</span>
                </span>
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500">{r.report ? "ตัวเลข x = ยอดวิวเทียบค่ากลางของช่อง" : "ตัวเลข x = ยอดวิวต่อผู้ติดตาม ยิ่งสูงยิ่งแปลว่าดังเพราะตัวคลิป"} · ใช้เป็น reference เท่านั้น ห้ามนำคลิปหรือเพลงไปใช้ซ้ำ</p>
        </>
      )}

      {tab === "ideas" && (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {ideas.map((i, k) => <IdeaCard key={k} idea={i} pattern={patterns.find((p) => p.id === i.pattern)?.name ?? i.pattern} on={`i${k}` in picked} onToggle={() => toggle(`i${k}`, ideaToClip(i, clips))} refs={refs(i.from_clips)} />)}
        </div>
      )}
      {tab === "scripts" && <div className="space-y-3">{scripts.map((s, k) => <ScriptCard key={k} script={s} on={`s${k}` in picked} onToggle={() => toggle(`s${k}`, scriptToClip(s, clips))} refs={refs(s.from_clips)} onToast={onToast} />)}</div>}
      {tab === "days" && (
        <>
          <button onClick={() => setPicked(Object.keys(picked).length === days.length ? {} : Object.fromEntries(days.map((d) => [`d${d.day}`, dayToClip(d)])))} className={quietBtn}><Check size={14} /> {Object.keys(picked).length === days.length ? "ไม่เลือกเลย" : "เลือกทุกคลิป"}</button>
          <div className="space-y-3">{days.map((d) => <DayCard key={d.day} day={d} on={`d${d.day}` in picked} onToggle={() => toggle(`d${d.day}`, dayToClip(d))} />)}</div>
        </>
      )}
      {tab === "plan" && planner}

      {(!!r.limits?.length || !!r.queries?.length) && tab === "overview" && (
        <details className="rounded-2xl border border-gray-100 bg-white px-4 py-3 text-sm text-gray-600">
          <summary className="cursor-pointer font-medium text-gray-700">ข้อจำกัดของรอบนี้</summary>
          <div className="space-y-2 pt-3"><List items={r.limits ?? []} />{!!r.queries?.length && <p className="text-xs text-gray-500">คำค้นที่ใช้: {r.queries.join(", ")}</p>}</div>
        </details>
      )}

      {Object.keys(picked).length > 0 && <SaveBar picked={picked} initialClient={clientId} onDone={(m) => { setPicked({}); onToast(m); }} onClear={() => setPicked({})} />}
      {open && <ClipModal clip={open} images={images} onClose={close} />}
    </div>
  );
}

const PickButton = ({ on, onToggle, title }: { on: boolean; onToggle: () => void; title: string }) => (
  <button onClick={onToggle} aria-pressed={on} aria-label={`เลือก ${title}`} className={cn("flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold", on ? "border-brand-500 bg-brand-500 text-white" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50")}>
    {on && <Check size={14} />} {on ? "เลือกแล้ว" : "เลือก"}
  </button>
);

function IdeaCard({ idea: i, pattern, on, onToggle, refs }: { idea: Idea; pattern: string; on: boolean; onToggle: () => void; refs: React.ReactNode }) {
  return (
    <Card className={cn("flex flex-col gap-2.5 p-4", on && "border-brand-400 ring-1 ring-brand-400")}>
      <h3 className="text-sm font-semibold leading-snug text-gray-900">{i.title}</h3>
      <p className="flex-1 text-sm leading-relaxed text-gray-700">{i.hook}</p>
      <div className="flex flex-wrap gap-1.5"><Pill>{i.format}</Pill><Pill>ทำ{i.effort}</Pill></div>
      <p className="text-xs text-gray-500">แนวทาง: {pattern}</p>
      <div className="flex items-center justify-between gap-2"><div className="flex flex-wrap gap-1">{refs}</div><PickButton on={on} onToggle={onToggle} title={i.title} /></div>
    </Card>
  );
}

function ScriptCard({ script: s, on, onToggle, refs, onToast }: { script: Script; on: boolean; onToggle: () => void; refs: React.ReactNode; onToast: (m: string) => void }) {
  return (
    <Card className={cn("space-y-3", on && "border-brand-400 ring-1 ring-brand-400")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 basis-56"><h3 className="font-semibold text-gray-900">{s.title}</h3><p className="mt-0.5 text-sm text-gray-500">{s.note}</p></div>
        <div className="flex gap-2">
          <button className={quietBtn} onClick={() => navigator.clipboard.writeText(`${s.title}\n\n${scriptText(s)}`).then(() => onToast("คัดลอกสคริปต์แล้ว"), () => onToast("คัดลอกไม่ได้ ลองเลือกข้อความเอง"))}><Copy size={14} /> คัดลอก</button>
          <PickButton on={on} onToggle={onToggle} title={s.title} />
        </div>
      </div>
      <ol className="divide-y divide-gray-100 border-t border-gray-100">
        {s.rows.map((row, k) => (
          <li key={k} className="grid gap-1 py-2.5 text-sm sm:grid-cols-[90px_1fr_1fr_1fr] sm:gap-4">
            <span className="font-semibold tabular-nums text-brand-700">{row.time}</span>
            <span className="text-gray-900">{row.visual}</span>
            <span className="text-gray-700"><span className="text-xs text-gray-500">พูด/เสียง </span>{row.audio || "-"}</span>
            <span className="text-gray-700"><span className="text-xs text-gray-500">บนจอ </span>{row.onscreen || "-"}</span>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-1">{refs}</div>
    </Card>
  );
}

function DayCard({ day: d, on, onToggle }: { day: PlanDay; on: boolean; onToggle: () => void }) {
  return (
    <Card className={cn("flex flex-col gap-3 p-4 sm:flex-row sm:gap-5", on && "border-brand-400 ring-1 ring-brand-400")}>
      <div className="shrink-0 sm:w-24"><p className="text-sm font-semibold text-gray-900">{d.weekday}</p><p className="text-sm text-gray-500">{new Date(d.date).toLocaleDateString("th-TH", { day: "numeric", month: "short" })}</p></div>
      <div className="min-w-0 flex-1 space-y-2">
        <h3 className="font-semibold leading-snug text-gray-900">{d.title}</h3>
        <div className="flex flex-wrap gap-1.5"><Pill>{d.format}</Pill><Pill>{d.pillar}</Pill>{d.event && <Pill className="bg-amber-100 text-amber-800">{d.event}</Pill>}</div>
        <p className="text-sm leading-relaxed text-gray-800"><b className="font-semibold">Hook:</b> {d.hook}</p>
        <p className="text-sm leading-relaxed text-gray-600">{d.outline}</p>
        {d.cta && <p className="text-sm text-gray-600"><b className="font-semibold">CTA:</b> {d.cta}</p>}
        {d.viral_idea && (
          <p className="text-sm text-gray-600"><b className="font-semibold">ไอเดียที่ยืมมา:</b> {d.viral_idea}{" "}
            {(d.viral_refs ?? []).map((v) => clipUrl(v.url) && <a key={v.code} href={clipUrl(v.url)!} target="_blank" rel="noopener noreferrer" className="mr-1.5 font-medium text-brand-700 underline">{v.code}</a>)}
          </p>
        )}
      </div>
      <div className="self-end sm:self-start"><PickButton on={on} onToggle={onToggle} title={d.title} /></div>
    </Card>
  );
}

function ViewsChart({ chart, median }: { chart: NonNullable<ResearchResult["chart"]>; median: number }) {
  const max = Math.max(1, ...chart.map((c) => c.views ?? 0));
  return (
    <figure>
      <figcaption className="mb-2 text-xs text-gray-500">ยอดวิว {chart.length} คลิปล่าสุด เรียงตามวันที่โพสต์ · เส้นประ = ค่ากลางของช่อง · กดแท่งเพื่อเปิดคลิป</figcaption>
      <div className="relative flex h-36 items-end gap-1">
        {median > 0 && <span className="pointer-events-none absolute inset-x-0 border-t border-dashed border-gray-400" style={{ bottom: `${(median / max) * 100}%` }} />}
        {chart.map((c, i) => {
          const label = `${c.date ?? ""} · ${num(c.views)} วิว · ${c.title ?? ""}`;
          return <a key={i} href={clipUrl(c.url ?? "") ?? undefined} target="_blank" rel="noopener noreferrer" title={label} aria-label={label} className="flex h-full min-w-0 flex-1 items-end focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-400"><span className={cn("w-full rounded-t", (c.views ?? 0) >= median ? "bg-brand-500" : "bg-brand-200")} style={{ height: `${Math.max(2, ((c.views ?? 0) / max) * 100)}%` }} /></a>;
        })}
      </div>
    </figure>
  );
}

// The picked ideas / scripts / plan days become clips of a client, in the Plan stage.
function SaveBar({ picked, initialClient, onDone, onClear }: { picked: Record<string, NewClip>; initialClient: string | null; onDone: (m: string) => void; onClear: () => void }) {
  const [clients, setClients] = useState<Client[]>([]);
  const [clientId, setClientId] = useState(initialClient ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { listClients().then(setClients).catch(() => setError("โหลดรายชื่อลูกค้าไม่สำเร็จ")); }, []);
  const n = Object.keys(picked).length;

  async function save() {
    if (!clientId) return setError("เลือกลูกค้าก่อน");
    setBusy(true);
    setError("");
    try {
      await api("/api/studio/save", "POST", { clientId, create: Object.values(picked) });
      onDone(`ลงระบบแล้ว ${n} คลิป ที่ ${clients.find((c) => c.id === clientId)?.name ?? "ลูกค้า"}`);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <div className="sticky bottom-20 z-20 mx-auto max-w-2xl space-y-2 rounded-2xl border border-gray-200 bg-white p-3 shadow-xl md:bottom-4">
      {error && <p role="alert" className="whitespace-pre-line rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
      <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
        <span className="flex-1 whitespace-nowrap text-sm font-medium text-gray-800">เลือก {n} คลิป</span>
        <button onClick={onClear} className="px-2 py-2 text-xs font-medium text-gray-500 hover:text-gray-800">ล้าง</button>
        <select aria-label="ลงให้ลูกค้า" value={clientId} onChange={(e) => setClientId(e.target.value)} className={cn(field, "order-last w-full min-w-0 flex-1 basis-24 sm:order-none")}><option value="">เลือกลูกค้า</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <button onClick={save} disabled={busy} className={cn(primaryBtn, "order-last w-full whitespace-nowrap px-4 sm:order-none sm:w-auto")}><Save size={15} /> {busy ? "กำลังลง..." : "ลงระบบเป็น Plan"}</button>
      </div>
    </div>
  );
}
