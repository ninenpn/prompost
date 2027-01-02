"use client";

import { useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { setClientBranch, setClientLifecycle } from "@/lib/supabase/queries";
import { statusInfo, type Lifecycle, type StatusEntry } from "@/lib/clientStatus";
import type { Branch, Client } from "@/lib/types";
import { cn } from "@/lib/utils";

// Sort many clients in one go: status (and branch) of each, saved as soon as it is picked.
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
  // the order is fixed while the sheet is open, so a row doesn't jump away after it is changed
  const [order] = useState(() => {
    const rank = { done: 0, active: 1, finished: 2, ended: 3 };
    return [...clients].sort((a, b) => rank[statuses[a.id]?.status ?? "active"] - rank[statuses[b.id]?.status ?? "active"] || a.name.localeCompare(b.name, "th")).map((c) => c.id);
  });
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const byId = new Map(clients.map((c) => [c.id, c]));
    return order.map((id) => byId.get(id)).filter((c): c is Client => !!c && (!q || c.name.toLowerCase().includes(q)));
  }, [order, clients, query]);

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
          <p className="text-xs text-gray-500">เลือกแล้วบันทึกทันที · ถ้าลูกค้าซื้อแพ็กเกจใหม่ สถานะจะกลับเป็นอัตโนมัติเอง</p>
          <label className="relative block">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ค้นหาลูกค้า" className="w-full rounded-lg border border-gray-200 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300" />
          </label>
        </div>
        <ul className="divide-y divide-gray-50 overflow-y-auto px-4 pb-6">
          {rows.map((c) => {
            const s = statuses[c.id];
            return (
              <li key={c.id} className="grid grid-cols-1 gap-2 py-3 sm:grid-cols-[1fr_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-gray-900">{c.name}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-gray-400">
                    {s && <span className={cn("rounded-full px-2 py-0.5 font-medium", statusInfo(s.status).style)}>{statusInfo(s.status).label}</span>}
                    {s && s.rounds > 0 && <span>ซื้อ {s.rounds} รอบ</span>}
                  </p>
                </div>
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
      </div>
    </div>
  );
}
