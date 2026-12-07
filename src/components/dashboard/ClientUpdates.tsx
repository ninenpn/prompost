"use client";

import Link from "@/components/ui/Link";
import { useState } from "react";
import { CheckCircle2, ClipboardList, FolderUp, MessageSquareWarning, UserCheck, X } from "lucide-react";
import type { Client, Staff, Task } from "@/lib/types";
import { useAuth } from "@/lib/auth/AuthContext";
import { cn } from "@/lib/utils";

// What needs following up, as one slim row of numbers (it used to be a big open
// list on top of the dashboard that pushed the work table off the screen).
// Tapping a number filters the table below; "ดูบรีฟ" opens the client's revision
// briefs in a side sheet instead of inline.
export function ClientUpdates({
  tasks,
  clients,
  staff = [],
  active,
  onPick,
}: {
  tasks: Task[];
  clients: Client[];
  staff?: Staff[];
  active?: string;
  onPick?: (chip: string) => void;
}) {
  const [sheet, setSheet] = useState(false);
  const auth = useAuth();
  const [mineOnly, setMineOnly] = useState(false);
  const who = (id?: string | null) => staff.find((s) => s.id === id)?.name ?? "";
  const name = (id: string) => clients.find((c) => c.id === id)?.name ?? "—";
  const allRevisions = tasks.filter((t) => (t.type === "edit" || t.type === "qc") && (t.revisionCount ?? 0) > 0);
  const revisions = allRevisions
    .filter((t) => !mineOnly || t.assigneeId === auth.staffId || t.editorId === auth.staffId)
    .sort((a, b) => (a.editDate ?? a.dueDate).localeCompare(b.editDate ?? b.dueDate));
  const reviseEdit = tasks.filter((t) => t.type === "edit" && (t.revisionCount ?? 0) > 0).length;
  const waitingCheck = tasks.filter((t) => t.type === "pending").length;
  const waitingPlan = tasks.filter((t) => t.type === "plan").length;
  const waitingDrive = tasks.filter((t) => t.type === "approved" && !t.finalUrl?.trim()).length;

  const cards = [
    { chip: "_revise", n: reviseEdit, label: "ลูกค้าสั่งแก้", icon: MessageSquareWarning, tone: "text-rose-600 bg-rose-50", ring: "ring-rose-300" },
    { chip: "pending", n: waitingCheck, label: "รอลูกค้าตรวจ", icon: CheckCircle2, tone: "text-amber-600 bg-amber-50", ring: "ring-amber-300" },
    { chip: "_drive", n: waitingDrive, label: "รอส่ง Drive", icon: FolderUp, tone: "text-sky-600 bg-sky-50", ring: "ring-sky-300" },
    { chip: "plan", n: waitingPlan, label: "รอลูกค้าเลือก Plan", icon: ClipboardList, tone: "text-violet-600 bg-violet-50", ring: "ring-violet-300" },
  ];
  if (cards.every((c) => c.n === 0)) return null;

  return (
    <>
      <div className="flex items-stretch gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
        {cards.map((c) => {
          const Icon = c.icon;
          const on = active === c.chip;
          return (
            <button
              key={c.chip}
              onClick={() => onPick?.(on ? "" : c.chip)}
              disabled={c.n === 0}
              className={cn(
                "flex min-w-[132px] flex-1 items-center gap-2.5 rounded-xl border border-gray-100 bg-white px-3 py-2 text-left shadow-card transition disabled:opacity-40",
                on && `ring-2 ${c.ring}`,
              )}
            >
              <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", c.tone)}>
                <Icon size={16} />
              </span>
              <span className="min-w-0">
                <span className="block text-lg font-semibold leading-tight tabular-nums text-gray-900">{c.n}</span>
                <span className="block truncate text-[11px] text-gray-500">{c.label}</span>
              </span>
            </button>
          );
        })}
        {allRevisions.length > 0 && (
          <button onClick={() => setSheet(true)} className="flex shrink-0 items-center gap-1.5 rounded-xl border border-rose-200 bg-white px-3 text-xs font-medium text-rose-600 shadow-card hover:bg-rose-50">
            <MessageSquareWarning size={14} /> ดูบรีฟแก้
          </button>
        )}
      </div>

      {sheet && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setSheet(false)}>
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
              <p className="text-sm font-semibold text-gray-800">บรีฟที่ลูกค้าสั่งแก้ ({revisions.length})</p>
              <button onClick={() => setSheet(false)} className="rounded-full p-1 text-gray-400 hover:bg-gray-100" aria-label="ปิด">
                <X size={18} />
              </button>
            </div>
            <div className="flex gap-1.5 border-b border-gray-100 px-4 py-2 text-xs">
              {([[false, "ทั้งหมด"], [true, "ของฉัน"]] as const).map(([v, label]) => (
                <button key={label} onClick={() => setMineOnly(v)} className={cn("rounded-full border px-3 py-1 font-medium", mineOnly === v ? "border-rose-500 bg-rose-500 text-white" : "border-gray-200 text-gray-600")}>
                  {label}
                </button>
              ))}
            </div>
            <div className="min-h-0 flex-1 divide-y divide-gray-100 overflow-y-auto">
              {revisions.length === 0 && <p className="px-4 py-10 text-center text-sm text-gray-400">ไม่มีคลิปที่สั่งแก้</p>}
              {revisions.map((t) => (
                <Link key={t.id} href={`/tasks/${t.id}`} className="block px-4 py-3 hover:bg-gray-50">
                  <p className="flex items-center gap-2 text-sm text-gray-800">
                    <UserCheck size={14} className="shrink-0 text-rose-400" />
                    <span className="font-medium">{name(t.clientId)}</span>
                    <span className="truncate text-gray-600">· {t.title}</span>
                    <span className="ml-auto shrink-0 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">รอบ {t.revisionCount}</span>
                  </p>
                  {t.revisionBrief && <p className="mt-1 line-clamp-3 whitespace-pre-line pl-6 text-xs text-gray-500">{t.revisionBrief}</p>}
                  {(who(t.assigneeId) || who(t.editorId)) && (
                    <p className="mt-0.5 pl-6 text-[11px] text-gray-400">
                      {who(t.assigneeId) && `ผู้รับผิดชอบ: ${who(t.assigneeId)}`}
                      {who(t.assigneeId) && who(t.editorId) && " · "}
                      {who(t.editorId) && `Editor: ${who(t.editorId)}`}
                    </p>
                  )}
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
