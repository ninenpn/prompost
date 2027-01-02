"use client";

import { CLIENT_STATUSES, type ClientStatus } from "@/lib/clientStatus";
import type { Branch } from "@/lib/types";

export type StatusChoice = ClientStatus | "all";

// กำลังทำงาน / งานครบแล้ว / จบแพ็กเกจเดียว / ไม่ต่อสัญญา / ทั้งหมด — each with how many clients it holds
export function ClientStatusFilter({ value, counts, total, onChange }: { value: StatusChoice; counts: Record<ClientStatus, number>; total: number; onChange: (v: StatusChoice) => void }) {
  const items: [StatusChoice, string, number][] = [...CLIENT_STATUSES.map((s) => [s.key, s.label, counts[s.key]] as [StatusChoice, string, number]), ["all", "ทั้งหมด", total]];
  return (
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="สถานะลูกค้า">
      {items.map(([k, label, n]) => (
        <button
          key={k}
          onClick={() => onChange(k)}
          aria-pressed={value === k}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium ${value === k ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-600"}`}
        >
          {label} <span className={value === k ? "text-white/70" : "text-gray-400"}>{n}</span>
        </button>
      ))}
    </div>
  );
}

// "" = every branch, "none" = clients not put in a branch yet
export function BranchSelect({ value, branches, onChange }: { value: string; branches: Branch[]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="สาขา" className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700">
      <option value="">ทุกสาขา</option>
      {branches.map((b) => (
        <option key={b.id} value={b.id}>
          {b.name}
        </option>
      ))}
      <option value="none">ยังไม่ระบุสาขา</option>
    </select>
  );
}

export const inBranch = (c: { branchId?: string }, choice: string) => !choice || (choice === "none" ? !c.branchId : c.branchId === choice);
