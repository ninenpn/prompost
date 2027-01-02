"use client";

import { useCallback, useEffect, useState } from "react";
import { FileText, IdCard, Trash2, Upload, X } from "lucide-react";
import { DOC_LABEL, EMPTY_INFO, MAX_DOC_BYTES, STATUS_LABEL, type DocKind, type InfoStatus, type StaffDoc, type StaffInfo } from "@/lib/staffInfo";
import { cn } from "@/lib/utils";

type Rec = { info: StaffInfo; status: InfoStatus; returnReason: string; consentAt: string | null; docs: StaffDoc[] };

export const statusTone: Record<InfoStatus, string> = {
  draft: "bg-gray-100 text-gray-600",
  submitted: "bg-amber-100 text-amber-800",
  verified: "bg-emerald-100 text-emerald-700",
  returned: "bg-rose-100 text-rose-700",
};

async function api(url: string, init?: RequestInit): Promise<Rec> {
  const r = await fetch(url, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? "ทำรายการไม่สำเร็จ");
  return d as Rec;
}

// Phone photos are large; keep them readable but under the upload limit.
async function shrink(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  const bmp = await createImageBitmap(file);
  const s = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, "image/jpeg", 0.85));
  return blob ? new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : file;
}

// Entry on a person's own page: their status, opening the form over the page (own-only editors have one page).
export function MyInfoCard() {
  const [rec, setRec] = useState<Rec | null>(null);
  const [open, setOpen] = useState(false);
  const load = useCallback(() => api("/api/my/info").then(setRec).catch(() => {}), []);
  useEffect(() => void load(), [load]);
  if (!rec) return null;
  return (
    <>
      <button onClick={() => setOpen(true)} className="flex w-full items-center gap-2.5 rounded-2xl border border-gray-100 bg-white p-3 text-left shadow-card">
        <IdCard size={20} className="shrink-0 text-brand-500" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold text-gray-900">ข้อมูลส่วนตัวและเอกสาร</span>
          <span className="block text-xs text-gray-500">ใช้ทำสัญญาจ้างและจ่ายเงิน</span>
        </span>
        <span className={cn("shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold", statusTone[rec.status])}>{STATUS_LABEL[rec.status]}</span>
      </button>
      {open && <Form rec={rec} onChange={setRec} onClose={() => { setOpen(false); load(); }} />}
    </>
  );
}

const inputCls = "w-full rounded-lg border border-gray-200 px-3 py-2 text-base focus:border-brand-400 focus:outline-none sm:text-sm";

function Form({ rec, onChange, onClose }: { rec: Rec; onChange: (r: Rec) => void; onClose: () => void }) {
  const [info, setInfo] = useState<StaffInfo>({ ...EMPTY_INFO, ...rec.info });
  const [consent, setConsent] = useState(Boolean(rec.consentAt));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = JSON.stringify(info) !== JSON.stringify(rec.info);

  async function run(fn: () => Promise<Rec>, done?: string) {
    setBusy(true);
    setMsg(null);
    try {
      onChange(await fn());
      if (done) setMsg({ ok: true, text: done });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ" });
      await api("/api/my/info").then(onChange).catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  const save = (submit: boolean) =>
    run(() => api("/api/my/info", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ info, submit, consent }) }), submit ? "ส่งให้เจ้าของตรวจแล้ว" : "บันทึกแล้ว");
  const upload = (kind: DocKind, file?: File) =>
    file &&
    run(async () => {
      const f = await shrink(file);
      if (f.size > MAX_DOC_BYTES) throw new Error("ไฟล์ใหญ่เกิน 4 MB");
      const body = new FormData();
      body.set("kind", kind);
      body.set("file", f);
      return api("/api/my/info/docs", { method: "POST", body });
    });

  const field = (key: keyof StaffInfo, label: string, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-gray-500">{label}</span>
      {key === "idAddress" || key === "currentAddress" ? (
        <textarea rows={2} className={inputCls} value={info[key]} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} />
      ) : (
        <input className={inputCls} value={info[key]} onChange={(e) => setInfo({ ...info, [key]: e.target.value })} {...extra} />
      )}
    </label>
  );
  const head = "pt-2 text-sm font-semibold text-gray-900";

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-white sm:bg-black/40 sm:p-6">
      <div className="mx-auto flex h-full w-full flex-col bg-white sm:max-w-lg sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
          <p className="text-sm font-semibold text-gray-900">ข้อมูลส่วนตัวและเอกสาร</p>
          <button onClick={() => (!dirty || window.confirm("ยังไม่ได้บันทึก ปิดเลยไหม?")) && onClose()} className="rounded-full p-1 text-gray-400" aria-label="ปิด"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          <p className={cn("rounded-lg px-3 py-2 text-xs font-medium", statusTone[rec.status])}>
            {STATUS_LABEL[rec.status]}
            {rec.status === "returned" && rec.returnReason ? `: ${rec.returnReason}` : ""}
            {rec.status === "verified" ? " — ถ้าแก้ข้อมูลจะต้องตรวจใหม่" : ""}
          </p>
          <p className={head}>ข้อมูลตามบัตร</p>
          {field("legalName", "ชื่อ-นามสกุล (ตามบัตร)")}
          {field("idNumber", "เลขบัตรประชาชน / พาสปอร์ต", { inputMode: "numeric" })}
          {field("birthDate", "วันเกิด", { type: "date" })}
          {field("idAddress", "ที่อยู่ตามบัตร")}
          {field("currentAddress", "ที่อยู่ปัจจุบัน")}
          <p className={head}>ผู้ติดต่อฉุกเฉิน</p>
          {field("emergencyName", "ชื่อ")}
          <div className="grid grid-cols-2 gap-3">
            {field("emergencyRelation", "ความสัมพันธ์")}
            {field("emergencyPhone", "เบอร์โทร", { type: "tel" })}
          </div>
          <p className={head}>บัญชีรับเงิน</p>
          {field("bankName", "ธนาคาร")}
          {field("bankAccountNo", "เลขบัญชี", { inputMode: "numeric" })}
          {field("bankAccountName", "ชื่อบัญชี")}

          <p className={head}>เอกสาร (รูปถ่ายหรือ PDF)</p>
          <p className="text-xs text-gray-400">ก่อนถ่ายบัตรประชาชน ให้ขีดทับช่อง “ศาสนา” และ “หมู่โลหิต” (ถ้ามี) และเขียนกำกับว่า “ใช้สำหรับทำสัญญาจ้างเท่านั้น”</p>
          {(Object.keys(DOC_LABEL) as DocKind[]).map((k) => (
            <div key={k} className="rounded-xl border border-gray-100 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-gray-800">{DOC_LABEL[k]}</span>
                <label className={cn("flex cursor-pointer items-center gap-1 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium", busy && "opacity-50")}>
                  <Upload size={13} /> แนบไฟล์
                  <input type="file" accept="image/jpeg,image/png,application/pdf" className="hidden" disabled={busy} onChange={(e) => { upload(k, e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              </div>
              {rec.docs.filter((d) => d.kind === k).map((d) => (
                <div key={d.id} className="mt-2 flex items-center justify-between gap-2 text-xs">
                  <a href={`/api/staff-docs/${d.id}`} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-brand-600 hover:underline"><FileText size={13} className="shrink-0" /> <span className="truncate">{d.name}</span></a>
                  <button disabled={busy} onClick={() => window.confirm("ลบไฟล์นี้?") && run(() => api(`/api/my/info/docs?id=${d.id}`, { method: "DELETE" }))} className="text-gray-400 hover:text-red-600" aria-label="ลบไฟล์"><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          ))}
          <label className="flex items-start gap-2 pt-2 text-xs leading-relaxed text-gray-600">
            <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand-500" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
            <span>ฉันยินยอมให้บริษัทเก็บและใช้ข้อมูลและเอกสารนี้ เพื่อทำสัญญาจ้าง จ่ายค่าตอบแทน และติดต่อกรณีฉุกเฉิน ผู้ที่เห็นได้คือฉันและเจ้าของกิจการ ฉันขอดู แก้ไข หรือขอลบได้โดยแจ้งเจ้าของกิจการ</span>
          </label>
        </div>
        <div className="space-y-2 border-t border-gray-100 p-3">
          {msg && <p className={cn("text-xs", msg.ok ? "text-emerald-700" : "text-rose-600")}>{msg.text}</p>}
          <div className="flex gap-2">
            <button disabled={busy} onClick={() => save(false)} className="flex-1 rounded-lg border border-gray-200 py-2.5 text-sm font-medium disabled:opacity-50">บันทึกไว้ก่อน</button>
            <button disabled={busy || rec.status === "submitted" && !dirty || rec.status === "verified" && !dirty} onClick={() => save(true)} className="flex-1 rounded-lg bg-brand-500 py-2.5 text-sm font-semibold text-white disabled:opacity-40">ส่งให้ตรวจ</button>
          </div>
        </div>
      </div>
    </div>
  );
}
