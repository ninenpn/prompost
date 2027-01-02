"use client";

import { useCallback, useEffect, useState } from "react";
import { ChevronDown, ChevronRight, FileText } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { LoadingView } from "@/components/ui/LoadingView";
import { statusTone } from "@/components/staff/MyInfoCard";
import { DOC_LABEL, STATUS_LABEL, type InfoStatus, type StaffDoc, type StaffInfo } from "@/lib/staffInfo";
import { cn } from "@/lib/utils";

type Person = { id: string; name: string; active: boolean; status: InfoStatus };
type Rec = { info: StaffInfo; status: InfoStatus; returnReason: string; docs: StaffDoc[] };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json" } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "ทำรายการไม่สำเร็จ");
  return d as T;
}

const ROWS: [keyof StaffInfo, string][] = [
  ["legalName", "ชื่อตามบัตร"], ["idNumber", "เลขบัตร"], ["birthDate", "วันเกิด"], ["idAddress", "ที่อยู่ตามบัตร"], ["currentAddress", "ที่อยู่ปัจจุบัน"],
  ["emergencyName", "ฉุกเฉิน: ชื่อ"], ["emergencyRelation", "ความสัมพันธ์"], ["emergencyPhone", "เบอร์โทร"],
  ["bankName", "ธนาคาร"], ["bankAccountNo", "เลขบัญชี"], ["bankAccountName", "ชื่อบัญชี"],
];

// Owner: check each person's details against their documents.
export default function StaffDocsPage() {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [rec, setRec] = useState<Rec | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api<{ people: Person[] }>("/api/staff-info").then((d) => setPeople(d.people)).catch(() => setPeople([])), []);
  useEffect(() => void load(), [load]);

  async function open(id: string) {
    setRec(null);
    if (openId === id) return setOpenId(null);
    setOpenId(id);
    await api<Rec>(`/api/staff-info?staffId=${id}`).then(setRec).catch((e) => window.alert(e.message));
  }
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    }
    setOpenId(null);
    setRec(null);
    await load();
    setBusy(false);
  }
  const decide = (staffId: string, action: "verify" | "return") => {
    const reason = action === "return" ? window.prompt("ส่งกลับเพราะอะไร (พนักงานจะเห็นข้อความนี้)") : "";
    if (reason === null) return;
    if (action === "verify" && !window.confirm("ตรวจแล้วว่าข้อมูลตรงกับเอกสาร?")) return;
    act(() => api("/api/staff-info", { method: "POST", body: JSON.stringify({ staffId, action, reason }) }));
  };

  if (!people) return (<><Topbar title="ตั้งค่า" subtitle="ข้อมูลและเอกสารพนักงาน" /><SettingsTabs /><LoadingView /></>);

  return (
    <>
      <Topbar title="ตั้งค่า" subtitle="ข้อมูลและเอกสารพนักงาน" />
      <SettingsTabs />
      <div className="mx-auto w-full max-w-3xl flex-1 space-y-2 p-4 sm:p-6">
        <p className="text-xs text-gray-500">พนักงานกรอกเองที่หน้าโปรไฟล์ของตัวเอง เมื่อส่งมาแล้วให้เทียบกับเอกสารแล้วกดยืนยัน ข้อมูลที่ยืนยันแล้วจะเติมลงสัญญาจ้างให้</p>
        {[...people].sort((a, b) => Number(b.status === "submitted") - Number(a.status === "submitted")).map((p) => (
          <div key={p.id} className="rounded-2xl border border-gray-100 bg-white shadow-card">
            <button onClick={() => open(p.id)} className="flex w-full items-center gap-2 p-3 text-left">
              {openId === p.id ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
              <span className="min-w-0 flex-1 truncate text-sm font-medium text-gray-900">{p.name}{!p.active && <span className="text-gray-400"> (ปิดบัญชีแล้ว)</span>}</span>
              <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-semibold", statusTone[p.status])}>{STATUS_LABEL[p.status]}</span>
            </button>
            {openId === p.id && (
              <div className="space-y-3 border-t border-gray-100 p-3">
                {!rec ? <LoadingView /> : (
                  <>
                    <dl className="grid grid-cols-[auto,1fr] gap-x-4 gap-y-1 text-sm">
                      {ROWS.map(([k, label]) => (
                        <div key={k} className="contents">
                          <dt className="text-gray-400">{label}</dt>
                          <dd className="whitespace-pre-wrap break-words text-gray-900">{rec.info[k] || "—"}</dd>
                        </div>
                      ))}
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      {rec.docs.map((d) => (
                        <a key={d.id} href={`/api/staff-docs/${d.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-brand-600">
                          <FileText size={13} /> {DOC_LABEL[d.kind].replace(" (ไม่บังคับ)", "")}
                        </a>
                      ))}
                      {!rec.docs.length && <span className="text-xs text-gray-400">ยังไม่มีเอกสาร</span>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {rec.status === "submitted" && (
                        <>
                          <button disabled={busy} onClick={() => decide(p.id, "verify")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">ยืนยันว่าถูกต้อง</button>
                          <button disabled={busy} onClick={() => decide(p.id, "return")} className="rounded-lg border border-rose-200 px-4 py-2 text-sm font-medium text-rose-600 disabled:opacity-50">ส่งกลับให้แก้</button>
                        </>
                      )}
                      <button
                        disabled={busy}
                        onClick={() => window.confirm(`ลบข้อมูลส่วนตัวและเอกสารของ ${p.name} ทั้งหมด? กู้คืนไม่ได้`) && act(() => api(`/api/staff-info?staffId=${p.id}`, { method: "DELETE" }))}
                        className="ml-auto text-xs text-gray-400 hover:text-red-600"
                      >
                        ลบข้อมูลและเอกสารของคนนี้
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </>
  );
}
