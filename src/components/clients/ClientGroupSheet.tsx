"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { setClientBranch, setClientLifecycle, setClientsGroup } from "@/lib/supabase/queries";
import { CLIENT_STATUSES, statusInfo, type ClientStatus, type Lifecycle, type StatusEntry } from "@/lib/clientStatus";
import type { Branch, Client } from "@/lib/types";
import { cn } from "@/lib/utils";

const KEEP = "keep"; // "leave as it is" in the many-at-once bar
const BATCH = 100;

// Sort many clients: one by one (saved as soon as it is picked), or tick several and set them together.
export function ClientGroupSheet({
  clients,
  statuses,
  branches,
  canMoveBranch,
  onChanged,
  onClose,
}: {
  clients: Client[];
  statuses: Record<string, StatusEntry>;
  branches: Branch[];
  canMoveBranch: boolean;
  onChanged: (id: string, patch: Partial<Client>) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState<ClientStatus | "all">("all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<string>(KEEP);
  const [bulkBranch, setBulkBranch] = useState<string>(KEEP);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState("");
  // the order is fixed while the sheet is open, so a row doesn't jump away after it is changed
  const [order] = useState(() => {
    const rank = { done: 0, active: 1, finished: 2, ended: 3 };
    return [...clients].sort((a, b) => rank[statuses[a.id]?.status ?? "active"] - rank[statuses[b.id]?.status ?? "active"] || a.name.localeCompare(b.name, "th")).map((c) => c.id);
  });
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byId = new Map(clients.map((c) => [c.id, c]));
    return order.map((id) => byId.get(id)).filter((c): c is Client => !!c && (!q || c.name.toLowerCase().includes(q)));
  }, [order, clients, query]);
  const rows = only === "all" ? found : found.filter((c) => statuses[c.id]?.status === only);
  // only what is on screen gets changed: a tick hidden by the search or the filter doesn't count
  const chosen = rows.filter((c) => picked.has(c.id));
  const allPicked = rows.length > 0 && chosen.length === rows.length;
  const canApply = chosen.length > 0 && !busy && (bulkStatus !== KEEP || bulkBranch !== KEEP);

  function pick(ids: string[], on: boolean) {
    setDone("");
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function applyToChosen() {
    if (!canApply) return;
    const ids = chosen.map((c) => c.id);
    const lifecycle = bulkStatus === KEEP ? undefined : (bulkStatus as Lifecycle);
    const branchId = bulkBranch === KEEP ? undefined : bulkBranch || null;
    setBusy(true);
    setDone("");
    let saved = 0;
    try {
      for (let i = 0; i < ids.length; i += BATCH) {
        const part = ids.slice(i, i + BATCH);
        await setClientsGroup(part, { lifecycle, branchId });
        for (const id of part) onChanged(id, { ...(lifecycle !== undefined ? { lifecycle } : {}), ...(branchId !== undefined ? { branchId: branchId ?? undefined } : {}) });
        saved += part.length;
      }
      setDone(`บันทึกแล้ว ${saved} ราย`);
      setPicked(new Set());
      setBulkStatus(KEEP);
      setBulkBranch(KEEP);
    } catch (err) {
      console.error(err);
      window.alert(saved ? `บันทึกได้ ${saved} จาก ${ids.length} ราย ลองกดอีกครั้ง` : "บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setBusy(false);
    }
  }

  async function save(client: Client, patch: Partial<Client>, run: () => Promise<void>) {
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, client[k as keyof Client]])) as Partial<Client>;
    onChanged(client.id, patch);
    try {
      await run();
    } catch (err) {
      console.error(err);
      onChanged(client.id, before);
      window.alert("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  const selectClass = "w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-700 focus:outline-none focus:ring-2 focus:ring-brand-300";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 sm:items-center sm:p-4" onClick={onClose}>
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="จัดกลุ่มลูกค้า">
        <div className="space-y-3 border-b border-gray-100 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-gray-900">จัดกลุ่มลูกค้า</h3>
            <button onClick={onClose} className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100" aria-label="ปิด">
              <X size={18} />
            </button>
          </div>
          <p className="text-xs text-gray-500">เปลี่ยนทีละรายบันทึกทันที หรือติ๊กหลายรายแล้วตั้งทีเดียวด้านล่าง · ถ้าลูกค้าซื้อแพ็กเกจใหม่ สถานะจะกลับเป็นอัตโนมัติเอง</p>
          <label className="relative block">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาลูกค้า" className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
          </label>
          <div className="flex gap-1.5 overflow-x-auto text-xs font-medium">
            {[{ key: "all" as const, label: "ทั้งหมด" }, ...CLIENT_STATUSES].map((o) => (
              <button key={o.key} onClick={() => { setOnly(o.key); setDone(""); }} aria-pressed={only === o.key} className={cn("shrink-0 rounded-full border px-3 py-1", only === o.key ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 text-gray-600")}>
                {o.label} {o.key === "all" ? found.length : found.filter((c) => statuses[c.id]?.status === o.key).length}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-3 text-sm font-medium text-gray-700">
            <input type="checkbox" disabled={rows.length === 0 || busy} checked={allPicked} onChange={(e) => pick(rows.map((c) => c.id), e.target.checked)} className="h-5 w-5 accent-brand-500" />
            เลือกทั้งหมดที่แสดง ({rows.length})
            {done && <span role="status" className="ml-auto text-xs text-emerald-600">{done}</span>}
          </label>
        </div>
        <ul className="min-h-0 flex-1 divide-y divide-gray-50 overflow-y-auto px-4 pb-6">
          {rows.map((c) => {
            const s = statuses[c.id];
            return (
              <li key={c.id} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <label className="flex min-w-0 items-center gap-3">
                  <input type="checkbox" disabled={busy} checked={picked.has(c.id)} onChange={(e) => pick([c.id], e.target.checked)} className="h-5 w-5 shrink-0 accent-brand-500" aria-label={`เลือก ${c.name}`} />
                  <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-gray-900">{c.name}</span>
                  <span className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-400">
                    {s && <span className={cn("rounded-full px-2 py-0.5 font-medium", statusInfo(s.status).style)}>{statusInfo(s.status).label}</span>}
                    {s && s.rounds > 0 && <span>ซื้อ {s.rounds} รอบ</span>}
                  </span>
                  </span>
                </label>
                <div className="flex gap-2 sm:w-[340px]">
                  <select value={c.lifecycle ?? ""} onChange={(e) => save(c, { lifecycle: e.target.value as Lifecycle }, () => setClientLifecycle(c.id, e.target.value as Lifecycle))} className={selectClass} aria-label={`สถานะของ ${c.name}`}>
                    <option value="">อัตโนมัติ{s ? ` (${statusInfo(s.auto).label})` : ""}</option>
                    <option value="active">กำลังทำงาน</option>
                    <option value="finished">จบแพ็กเกจเดียว</option>
                    <option value="ended">ไม่ต่อสัญญา</option>
                  </select>
                  {canMoveBranch && branches.length > 0 && (
                    <select value={c.branchId ?? ""} onChange={(e) => save(c, { branchId: e.target.value || undefined }, () => setClientBranch(c.id, e.target.value || null))} className={selectClass} aria-label={`สาขาของ ${c.name}`}>
                      <option value="">ยังไม่ระบุสาขา</option>
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </li>
            );
          })}
          {rows.length === 0 && <li className="py-8 text-center text-sm text-gray-400">ไม่พบลูกค้า</li>}
        </ul>
        {chosen.length > 0 && (
          <div className="space-y-2 border-t border-gray-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex gap-2">
              <select value={bulkStatus} disabled={busy} onChange={(e) => setBulkStatus(e.target.value)} className={selectClass} aria-label="สถานะของรายที่เลือก">
                <option value={KEEP}>สถานะ: คงเดิม</option>
                <option value="">อัตโนมัติ</option>
                <option value="active">กำลังทำงาน</option>
                <option value="finished">จบแพ็กเกจเดียว</option>
                <option value="ended">ไม่ต่อสัญญา</option>
              </select>
              {canMoveBranch && branches.length > 0 && (
                <select value={bulkBranch} disabled={busy} onChange={(e) => setBulkBranch(e.target.value)} className={selectClass} aria-label="สาขาของรายที่เลือก">
                  <option value={KEEP}>สาขา: คงเดิม</option>
                  <option value="">ยังไม่ระบุสาขา</option>
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              )}
            </div>
            <button onClick={applyToChosen} disabled={!canApply} className="w-full rounded-lg bg-brand-500 py-2.5 text-sm font-semibold text-white disabled:opacity-40">
              {busy ? "กำลังบันทึก…" : `บันทึกกับ ${chosen.length} รายที่เลือก`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
