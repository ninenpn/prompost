"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { PER_WEEK, PLAN_DAYS, type JobRow } from "@/lib/research";
import { api, errorText, field, primaryBtn } from "./parts";

const labelCls = "mb-1 block text-xs font-medium text-gray-500";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });

// Turns a finished channel report into a dated content plan.
export function PlanForm({ sourceId }: { sourceId: string }) {
  const router = useRouter();
  const [searches, setSearches] = useState<JobRow[]>([]);
  const [f, setF] = useState({ days: 14, per_week: 3, start: today(), notes: "", viralIds: [] as string[], events: [{ date: "", name: "" }, { date: "", name: "" }, { date: "", name: "" }] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    api<{ jobs: JobRow[] }>("/api/research").then((d) => setSearches(d.jobs.filter((j) => j.kind === "search" && j.status === "done").slice(0, 10))).catch((e) => setError(errorText(e)));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { id } = await api<{ id: string }>("/api/research", "POST", { kind: "plan", sourceId, ...f });
      router.push(`/research/${id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }
  const setEvent = (i: number, patch: object) => setF({ ...f, events: f.events.map((e, k) => (k === i ? { ...e, ...patch } : e)) });

  return (
    <Card>
      <form onSubmit={submit} className="space-y-5">
        <div>
          <h2 className="text-base font-semibold text-gray-900">สร้างแผนคอนเทนต์จากรายงานนี้</h2>
          <p className="mt-0.5 text-sm text-gray-500">ได้ตารางคลิปตามวัน ที่ผสมจุดเด่นของช่องกับไอเดียจากคลิปดัง</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <label><span className={labelCls}>จำนวนวัน</span><select value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} className={field}>{PLAN_DAYS.map((n) => <option key={n} value={n}>{n} วัน</option>)}</select></label>
          <label><span className={labelCls}>โพสต์สัปดาห์ละ</span><select value={f.per_week} onChange={(e) => setF({ ...f, per_week: Number(e.target.value) })} className={field}>{PER_WEEK.map((n) => <option key={n} value={n}>{n} คลิป</option>)}</select></label>
          <label><span className={labelCls}>เริ่มวันที่</span><input type="date" required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} className={field} /></label>
        </div>
        <fieldset>
          <legend className={labelCls}>ยืมไอเดียจากผลค้นหา (เลือกได้ 3 งาน)</legend>
          {searches.length === 0 && <p className="text-sm text-gray-500">ยังไม่มีผลค้นหาที่เสร็จ แผนจะใช้ข้อมูลช่องอย่างเดียว</p>}
          <div className="grid gap-1.5 sm:grid-cols-2">
            {searches.map((s) => {
              const on = f.viralIds.includes(s.id);
              return (
                <label key={s.id} className="flex items-center gap-2.5 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-700">
                  <input type="checkbox" checked={on} disabled={!on && f.viralIds.length >= 3} onChange={() => setF({ ...f, viralIds: on ? f.viralIds.filter((x) => x !== s.id) : [...f.viralIds, s.id] })} className="h-4 w-4 accent-brand-500" />
                  <span className="truncate">{s.title}</span>
                </label>
              );
            })}
          </div>
        </fieldset>
        <fieldset className="space-y-2">
          <legend className={labelCls}>วันสำคัญในช่วงนี้ (ไม่บังคับ)</legend>
          {f.events.map((e, i) => (
            <div key={i} className="grid grid-cols-[9.5rem_minmax(0,1fr)] gap-2">
              <input type="date" aria-label={`วันที่ของวันสำคัญ ${i + 1}`} value={e.date} onChange={(ev) => setEvent(i, { date: ev.target.value })} className={field} />
              <input aria-label={`ชื่อวันสำคัญ ${i + 1}`} maxLength={80} value={e.name} onChange={(ev) => setEvent(i, { name: ev.target.value })} placeholder={i === 0 ? "เช่น โปรเปิดสาขา" : ""} className={field} />
            </div>
          ))}
        </fieldset>
        <label className="block"><span className={labelCls}>โน้ตเพิ่มเติม เช่น งบ สถานที่ถ่าย สิ่งที่อยากโปรโมต</span><textarea rows={2} maxLength={1000} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className={field} /></label>
        {error && <p role="alert" className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700">{error}</p>}
        <button disabled={busy} className={primaryBtn}><CalendarPlus size={16} /> {busy ? "กำลังส่ง..." : "สร้างแผน"}</button>
      </form>
    </Card>
  );
}
