"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, RefreshCw, Star, Trash2, X } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { JobProgress } from "@/components/research/JobProgress";
import { PlanForm } from "@/components/research/PlanForm";
import { Report } from "@/components/research/Report";
import { Pill, StatusPill, api, errorText, quietBtn } from "@/components/research/parts";
import { Card } from "@/components/ui/Card";
import { LoadingView } from "@/components/ui/LoadingView";
import { Toast } from "@/components/ui/Toast";
import { KIND_LABEL, MARKETS, clipUrl, headlineOf, type Brief, type Progress, type ResearchKind, type ResearchResult, type ResearchStatus } from "@/lib/research";
import { buildXlsx } from "@/lib/xlsx";
import { cn } from "@/lib/utils";

type Job = { id: string; kind: ResearchKind; title: string; brief: Brief; status: ResearchStatus; progress: Progress[]; result: ResearchResult | null; error: string; starred: boolean; clientId: string | null; startedAt: string | null; createdAt: string; updatedAt: string };

function downloadPlan(title: string, plan: NonNullable<ResearchResult["plan"]>) {
  const head = ["วันที่", "วัน", "คลิป", "เสาหลัก", "รูปแบบ", "Hook", "โครงเรื่อง", "CTA", "วันสำคัญ", "ไอเดียที่ยืมมา"];
  const rows = plan.days.map((d) => [d.date, d.weekday, d.title, d.pillar, d.format, d.hook, d.outline, d.cta, d.event, d.viral_idea]);
  const url = URL.createObjectURL(new Blob([buildXlsx([{ name: "แผนคอนเทนต์", rows: [head, ...rows] }]) as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.replace(/[\\/:*?"<>|]/g, " ")}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function ResearchJobPage({ params }: { params: { id: string } }) {
  const router = useRouter();
  const [data, setData] = useState<{ job: Job; images: Record<string, string>; canStart: boolean } | null>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [askDelete, setAskDelete] = useState(false);
  const url = `/api/research/${params.id}`;
  const load = useCallback(() => api<NonNullable<typeof data>>(url).then((d) => { setData(d); setError(""); }, (e) => setError(errorText(e))), [url]);
  useEffect(() => void load(), [load]);

  const active = data?.job.status === "queued" || data?.job.status === "running";
  useEffect(() => {
    if (!active) return;
    const poll = setInterval(load, 5000);
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [active, load]);
  const clearToast = useCallback(() => setToast(""), []);
  const act = (p: Promise<unknown>) => p.catch((e) => setError(errorText(e)));

  if (!data) return (<><Topbar title="ค้นหาไอเดีย" back="/research" />{error ? <p role="alert" className="m-6 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</p> : <LoadingView />}</>);
  const { job, images, canStart } = data;
  const { brief, result } = job;
  const profile = result?.profile;
  const tags = [...(brief.business ?? []), ...(brief.styles ?? []), ...(brief.feels ?? []), ...(brief.goal ?? [])];
  const rerun = () => act(api<{ id: string }>("/api/research", "POST", { rerunOf: job.id }).then((d) => router.push(`/research/${d.id}`)));

  return (
    <>
      <Topbar title={job.title} subtitle={`${KIND_LABEL[job.kind]} · ${new Date(job.createdAt).toLocaleDateString("th-TH", { dateStyle: "medium" })}`} back="/research" />
      <div className="flex-1 space-y-4 p-4 sm:p-6">
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p>}
        {active && (
          <>
            <JobProgress job={job} now={now} />
            {canStart && <div className="flex justify-center"><button onClick={() => act(api(url, "PATCH", { cancel: true }).then(load))} className={quietBtn}><X size={14} /> ยกเลิกงานนี้</button></div>}
          </>
        )}
        {!active && (
          <Card className="space-y-3">
            {job.status === "done" && result ? (
              <h2 className="text-xl font-semibold leading-snug text-gray-900 [text-wrap:balance]">{headlineOf(result)}</h2>
            ) : (
              <div className="space-y-2"><StatusPill status={job.status} /><p className="text-sm text-gray-700">{job.error || "งานนี้ถูกยกเลิกก่อนเสร็จ"}</p></div>
            )}
            {result?.angle && <p className="max-w-3xl text-sm leading-relaxed text-gray-600">{result.angle}</p>}
            <div className="flex flex-wrap items-center gap-1.5">
              {profile?.handle && (clipUrl(profile.url ?? "") ? <a href={clipUrl(profile.url!)!} target="_blank" rel="noopener noreferrer" className="text-sm font-medium text-brand-700 underline">@{profile.handle}</a> : <span className="text-sm">@{profile.handle}</span>)}
              {brief.client && <Pill className="bg-brand-50 text-brand-700">{brief.client}</Pill>}
              {brief.market && <Pill>{MARKETS[brief.market]}</Pill>}
              {tags.map((t) => <Pill key={t}>{t}</Pill>)}
              {result?.searched ? <span className="text-xs text-gray-500">คัดจาก {result.searched} คลิปที่ค้นเจอ</span> : null}
            </div>
            <div className="flex flex-wrap gap-2">
              {job.status === "done" && (
                <button aria-pressed={job.starred} className={quietBtn} onClick={() => act(api(url, "PATCH", { starred: !job.starred }).then(load))}><Star size={14} className={cn(job.starred && "fill-amber-400 text-amber-400")} /> {job.starred ? "ติดดาวแล้ว" : "ติดดาว"}</button>
              )}
              {result?.plan && <button className={quietBtn} onClick={() => downloadPlan(job.title, result.plan!)}><Download size={14} /> ดาวน์โหลด Excel</button>}
              {canStart && <button className={quietBtn} onClick={rerun}><RefreshCw size={14} /> ทำใหม่ด้วยข้อมูลล่าสุด</button>}
              {canStart && !askDelete && <button className={cn(quietBtn, "text-rose-600")} onClick={() => setAskDelete(true)}><Trash2 size={14} /> ลบ</button>}
              {askDelete && (
                <span className="flex flex-wrap items-center gap-2 text-xs text-gray-700">ลบผลนี้และภาพทั้งหมดถาวร?
                  <button className={cn(quietBtn, "border-rose-600 bg-rose-600 text-white hover:bg-rose-700")} onClick={() => act(api(url, "DELETE").then(() => router.push("/research")))}>ลบถาวร</button>
                  <button className={quietBtn} onClick={() => setAskDelete(false)}>เก็บไว้</button>
                </span>
              )}
            </div>
          </Card>
        )}
        {job.status === "done" && result && <Report key={job.id} result={result} images={images} clientId={job.clientId} planner={canStart && job.kind === "channel" ? <PlanForm sourceId={job.id} /> : undefined} onToast={setToast} />}
      </div>
      {toast && <Toast message={toast} onDone={clearToast} />}
    </>
  );
}
