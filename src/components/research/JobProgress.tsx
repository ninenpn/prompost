import { Check, Loader2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { duration, type Progress, type ResearchKind } from "@/lib/research";
import { cn } from "@/lib/utils";

const TAKES: Record<ResearchKind, string> = { search: "3–10 นาที", channel: "5–10 นาที", plan: "1–3 นาที" };
const QUIET_MS = 3 * 60_000;

export function JobProgress({ job, now }: { job: { kind: ResearchKind; status: string; progress: Progress[]; createdAt: string; startedAt: string | null; updatedAt: string }; now: number }) {
  const queued = job.status === "queued";
  const quiet = now - Date.parse(queued ? job.createdAt : job.updatedAt) > QUIET_MS;
  return (
    <Card className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center gap-3">
        <Loader2 size={22} className="shrink-0 animate-spin text-brand-500" />
        <div role="status">
          <p className="font-semibold text-gray-900">{queued ? "รอเครื่องประมวลผลรับงาน" : "กำลังทำงาน"}</p>
          <p className="text-sm text-gray-500">ปกติใช้เวลา {TAKES[job.kind]} ปิดหน้านี้ได้ งานยังทำต่อ</p>
        </div>
        {job.startedAt && <span className="ml-auto text-sm tabular-nums text-gray-500">{duration(Math.max(0, (now - Date.parse(job.startedAt)) / 1000))}</span>}
      </div>
      {quiet && (
        <p className="rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
          {queued ? "งานรอเกิน 3 นาทีแล้ว" : "เครื่องประมวลผลเงียบไปเกิน 3 นาที"} อาจปิดอยู่หรือหลุดจากเน็ต เปิดเครื่องแล้วงานจะไปต่อเอง หรือยกเลิกแล้วเริ่มใหม่
        </p>
      )}
      {job.progress.length > 0 && (
        <ol className="space-y-2.5">
          {job.progress.map((p, i) => (
            <li key={p.step} className={cn("flex items-center gap-3 text-sm", p.state === "todo" ? "text-gray-500" : "text-gray-900")}>
              <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold", p.state === "done" ? "bg-emerald-100 text-emerald-700" : p.state === "active" ? "bg-brand-500 text-white" : "bg-gray-100")}>
                {p.state === "done" ? <Check size={13} /> : i + 1}
              </span>
              <span className={cn("flex-1", p.state === "active" && "font-semibold")}>{p.label}</span>
              <span className="text-xs tabular-nums text-gray-500">{p.note || (p.secs ? duration(p.secs) : "")}</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
