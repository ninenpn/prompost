"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Phone, Trash2 } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { LoadingView } from "@/components/ui/LoadingView";
import { CopyLinkButton } from "@/components/ui/CopyLinkButton";
import { LEAD_STATUS, type SaleArea } from "@/lib/salePage";
import { cn } from "@/lib/utils";

type Lead = { id: string; areaName: string; name: string; businessName: string; phone: string; lineId: string; package: number; businessType: string; callTime: string; status: string; adminNote: string; createdAt: string };

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ?? `ผิดพลาด (${r.status})`);
  return d as T;
}
const say = (e: unknown) => window.alert(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
const field = "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm";

// Owner only: who asked to be called from /pricing, and the price of each area.
export default function SalePageAdmin() {
  const [data, setData] = useState<{ areas: SaleArea[]; leads: Lead[] } | null>(null);
  const [tab, setTab] = useState<"leads" | "prices">("leads");
  const [err, setErr] = useState("");
  const [newArea, setNewArea] = useState("");

  const load = useCallback(async () => {
    try {
      setData(await api("/api/sale-page"));
      setErr("");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "โหลดไม่สำเร็จ");
    }
  }, []);
  useEffect(() => void load(), [load]);

  async function patch(id: string, body: Partial<Lead>) {
    try {
      await api("/api/sale-page", { method: "PATCH", body: JSON.stringify({ id, ...body }) });
      setData((d) => d && { ...d, leads: d.leads.map((l) => (l.id === id ? { ...l, ...body } : l)) });
    } catch (e) {
      say(e);
    }
  }
  async function remove(l: Lead) {
    if (!window.confirm(`ลบ "${l.businessName}" ออกจากรายชื่อ? ลบแล้วกู้คืนไม่ได้`)) return;
    try {
      await api(`/api/sale-page?id=${l.id}`, { method: "DELETE" });
      load();
    } catch (e) {
      say(e);
    }
  }
  async function addArea(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/sale-page", { method: "POST", body: JSON.stringify({ name: newArea }) });
      setNewArea("");
      load();
    } catch (err) {
      say(err);
    }
  }

  const fresh = data?.leads.filter((l) => l.status === "new").length ?? 0;

  return (
    <div className="flex h-full flex-col">
      <Topbar title="หน้าขาย" />
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <div className="mx-auto max-w-2xl space-y-3">
          <div className="flex flex-wrap gap-2">
            <a href="/pricing" target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm font-medium">
              <ExternalLink size={14} /> เปิดดูหน้าขาย
            </a>
            <CopyLinkButton path="/pricing" label="คัดลอกลิงก์หน้าขาย" />
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-gray-100 p-0.5 text-sm font-medium">
            <button onClick={() => setTab("leads")} className={cn("rounded-md py-2", tab === "leads" ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}>คนที่สนใจ{fresh > 0 && ` (ใหม่ ${fresh})`}</button>
            <button onClick={() => setTab("prices")} className={cn("rounded-md py-2", tab === "prices" ? "bg-white text-brand-700 shadow-sm" : "text-gray-500")}>ราคา & พื้นที่</button>
          </div>
          {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          {!data && !err && <LoadingView />}

          {data && tab === "leads" && (
            <>
              {data.leads.length === 0 && <p className="py-8 text-center text-sm text-gray-400">ยังไม่มีคนกรอกฟอร์ม</p>}
              {data.leads.map((l) => (
                <div key={l.id} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-semibold text-gray-900">{l.businessName}</p>
                      <p className="text-sm text-gray-600">{l.name} · {l.areaName} · {l.package ? `${l.package} คลิป` : "ขอคำแนะนำ"}</p>
                      <p className="text-xs text-gray-400">
                        {new Date(l.createdAt).toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short" })} · โทรได้ {l.callTime || "ช่วงไหนก็ได้"}
                        {l.businessType && ` · ${l.businessType}`}
                      </p>
                    </div>
                    <select value={l.status} onChange={(e) => patch(l.id, { status: e.target.value })} className="shrink-0 rounded-lg border border-gray-200 px-2 py-1.5 text-xs">
                      {Object.entries(LEAD_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <a href={`tel:${l.phone}`} className="flex items-center gap-1.5 rounded-lg bg-gray-900 px-3 py-1.5 text-white"><Phone size={13} /> {l.phone}</a>
                    {l.lineId && <span className="text-gray-500">LINE: {l.lineId}</span>}
                    <button onClick={() => remove(l)} aria-label="ลบ" className="ml-auto rounded-lg p-2 text-gray-400 hover:text-red-600"><Trash2 size={15} /></button>
                  </div>
                  <input defaultValue={l.adminNote} placeholder="จดโน้ต (คุยอะไรไปแล้ว)" maxLength={1000} className={field} onBlur={(e) => e.target.value !== l.adminNote && patch(l.id, { adminNote: e.target.value })} />
                </div>
              ))}
            </>
          )}

          {data && tab === "prices" && (
            <>
              <p className="text-xs text-gray-500">พื้นที่ใช้ชุดเดียวกับ &quot;สาขา&quot; ของพนักงานและลูกค้า · เว้นราคาว่างไว้ หน้าขายจะขึ้นว่า &quot;สอบถามราคา&quot;</p>
              {data.areas.map((a) => <AreaForm key={a.id} area={a} onSaved={load} />)}
              <form onSubmit={addArea} className="flex gap-2">
                <input value={newArea} onChange={(e) => setNewArea(e.target.value)} placeholder="เพิ่มพื้นที่ใหม่ เช่น เชียงใหม่" maxLength={60} className={field} />
                <button disabled={!newArea.trim()} className="shrink-0 rounded-lg bg-gray-900 px-4 text-sm font-medium text-white disabled:opacity-40">เพิ่ม</button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function AreaForm({ area, onSaved }: { area: SaleArea; onSaved: () => void }) {
  const [v, setV] = useState({ visible: area.visible, price20: area.price20?.toString() ?? "", price30: area.price30?.toString() ?? "", info: area.info });
  const [state, setState] = useState<"idle" | "busy" | "saved">("idle");
  const set = (patch: Partial<typeof v>) => {
    setV((p) => ({ ...p, ...patch }));
    setState("idle");
  };
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setState("busy");
    try {
      await api("/api/sale-page", { method: "PUT", body: JSON.stringify({ id: area.id, ...v }) });
      setState("saved");
      onSaved();
    } catch (err) {
      setState("idle");
      say(err);
    }
  }
  return (
    <form onSubmit={save} className="space-y-2 rounded-2xl border border-gray-100 bg-white p-3 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-gray-900">{area.name}</p>
        <label className="flex items-center gap-1.5 text-xs text-gray-600"><input type="checkbox" checked={v.visible} onChange={(e) => set({ visible: e.target.checked })} /> แสดงในหน้าขาย</label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {([["price20", "20 คลิป (บาท/เดือน)"], ["price30", "30 คลิป (บาท/เดือน)"]] as const).map(([k, text]) => (
          <label key={k} className="text-xs text-gray-500">
            {text}
            <input inputMode="numeric" value={v[k]} onChange={(e) => set({ [k]: e.target.value })} placeholder="เว้นว่าง = สอบถาม" className={cn(field, "mt-1 text-gray-900")} />
          </label>
        ))}
      </div>
      <label className="block text-xs text-gray-500">
        ข้อมูลเพิ่มเติมของพื้นที่นี้ (บรรทัดละ 1 ข้อ)
        <textarea rows={3} value={v.info} onChange={(e) => set({ info: e.target.value })} maxLength={2000} placeholder={"เช่น ถ่าย 2 คิวต่อเดือน\nฟรีค่าเดินทางในตัวเมือง"} className={cn(field, "mt-1 text-gray-900")} />
      </label>
      <button disabled={state === "busy"} className="w-full rounded-lg bg-brand-500 py-2 text-sm font-semibold text-white disabled:opacity-50">{state === "busy" ? "กำลังบันทึก…" : state === "saved" ? "บันทึกแล้ว ✓" : "บันทึก"}</button>
    </form>
  );
}
