"use client";

import { useRef } from "react";
import { format } from "date-fns";
import { th } from "date-fns/locale";
import Link from "@/components/ui/Link";
import { Pencil, Trash2, ChevronUp, ChevronDown, ChevronsUpDown, ScrollText } from "lucide-react";
import { TaskLinkButton } from "@/components/dashboard/TaskLinkButton";
import { statusLabel, statusesFor } from "@/lib/workflow";

// the status pill says what the editors see on their screen too (แก้รอบ N / รอส่ง Drive)
function taskStatusText(t: Task) {
  if (t.type === "edit" && (t.revisionCount ?? 0) > 0 && t.status !== "done") return `ต้องแก้ (รอบ ${t.revisionCount})`;
  if (t.type === "approved" && !t.finalUrl?.trim()) return "รอส่ง Drive";
  return statusLabel(t.type, t.status);
}
import { isStem, pillClass, stemFromBg } from "@/lib/colors";
import { useTaskSettings } from "@/lib/useTaskSettings";
import type { Client, Staff, Task, TaskStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

export type TaskSortKey =
  | "title"
  | "client"
  | "type"
  | "scheduledDate"
  | "editDate"
  | "dueDate"
  | "status"
  | "assignee"
  | "editor";

const SORT_COLUMNS: { key: TaskSortKey; label: string }[] = [
  { key: "title", label: "งาน" },
  { key: "client", label: "ลูกค้า" },
  { key: "scheduledDate", label: "วันถ่าย" },
  { key: "editDate", label: "Deadline (ตัดต่อ)" },
  { key: "type", label: "ประเภท" },
  { key: "status", label: "สถานะ" },
  { key: "assignee", label: "ผู้รับผิดชอบ" },
  { key: "editor", label: "Editor" },
];

// Tiny "has a script" marker: an icon after the title, zero extra width when absent.
function ScriptMark({ task }: { task: Task }) {
  if (!(task.hasScript ?? Boolean(task.scriptText?.trim()))) return null;
  return (
    <span title="มีสคริปต์แล้ว" className="ml-1.5 inline-flex shrink-0 align-middle text-brand-500">
      <ScrollText size={14} aria-label="มีสคริปต์แล้ว" />
    </span>
  );
}

export const DIFFICULTY: { value: number; label: string; color: string }[] = [
  { value: 1, label: "ง่ายมาก", color: "emerald" },
  { value: 2, label: "ง่าย", color: "teal" },
  { value: 3, label: "กลาง", color: "amber" },
  { value: 4, label: "ยาก", color: "orange" },
  { value: 5, label: "ยากมาก", color: "rose" },
];

const dayMonth = (iso: string) => format(new Date(iso), "d MMM", { locale: th });

// A colored pill that is really a transparent <select> on top — tap to change.
function PillSelect({
  label,
  color,
  value,
  options,
  onChange,
  prefix,
}: {
  label: string;
  color: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
  prefix?: string;
}) {
  return (
    <span
      className={cn(
        "relative inline-flex max-w-full items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium",
        pillClass(color),
      )}
    >
      {prefix && <span className="mr-1 opacity-60">{prefix}</span>}
      <span className="truncate">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={prefix ?? label}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </span>
  );
}

// Day/month pill (no year, no icon) that opens the native date picker on tap.
function PillDate({
  prefix,
  value,
  onChange,
}: {
  prefix: string;
  value: string | null | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <span className={cn("relative inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] font-medium", value ? "bg-gray-100 text-gray-700" : "bg-amber-50 text-amber-600")}>
      <span className="mr-1 opacity-60">{prefix}</span>
      {value ? dayMonth(value) : "ใส่วัน"}
      <input
        type="date"
        value={value ?? ""}
        onChange={(e) => e.target.value && onChange(e.target.value)}
        onClick={(e) => (e.currentTarget as HTMLInputElement).showPicker?.()}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        aria-label={prefix}
      />
    </span>
  );
}

export function TaskTable({
  tasks,
  clients,
  staff,
  sortBy,
  sortDir,
  onSort,
  onUpdateStatus,
  onUpdateAssignee,
  onUpdateTask,
  onDelete,
  selected,
  onToggleSelect,
  onToggleAll,
}: {
  tasks: Task[];
  clients: Client[];
  staff: Staff[];
  sortBy: TaskSortKey;
  sortDir: "asc" | "desc";
  onSort: (key: TaskSortKey) => void;
  onUpdateStatus: (taskId: string, status: TaskStatus) => void;
  onUpdateAssignee: (taskId: string, assigneeId: string) => void;
  onUpdateTask: (taskId: string, patch: Partial<Omit<Task, "id">>) => void;
  onDelete: (task: Task) => void;
  selected: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleAll: () => void;
}) {
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const selecting = selected.size > 0;
  const startPress = (id: string) => {
    longPressed.current = false;
    pressTimer.current = setTimeout(() => {
      longPressed.current = true;
      onToggleSelect(id);
      navigator.vibrate?.(15);
    }, 500);
  };
  const endPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  };
  const { types, typeLabel, typeColor, statusColor } = useTaskSettings();
  const clientOf = (id: string) => clients.find((c) => c.id === id);
  const clientName = (id: string) => clientOf(id)?.name ?? "—";
  // changing a task's client also drops its queue (queues belong to one client)
  const clientOptions = clients.map((c) => ({ value: c.id, label: c.name }));
  const typeOptions = types.map((t) => ({ value: t.key, label: t.label }));
  const statusOptionsFor = (stage: string) => statusesFor(stage).map((k) => ({ value: k, label: statusLabel(stage, k) }));
  const assigneeOptions = [
    { value: "", label: "ยังไม่มอบหมาย" },
    ...staff.map((s) => ({ value: s.id, label: s.name })),
  ];
  const editorOptions = [{ value: "", label: "ยังไม่มี Editor" }, ...staff.map((s) => ({ value: s.id, label: s.name }))];
  const cols = SORT_COLUMNS;
  const sortLabel = SORT_COLUMNS.find((c) => c.key === sortBy)?.label;

  return (
    <>
      {/* ── Phone: compact cards, fields in the order title → client → dates → type → status → assignee → links */}
      <div className="space-y-2.5 md:hidden">
        {tasks.length > 0 && (
          <label className="flex items-center gap-2 text-xs font-medium text-gray-600">
            <input type="checkbox" checked={tasks.every((t) => selected.has(t.id))} onChange={onToggleAll} />
            เลือกทั้งหมด ({tasks.length})
          </label>
        )}
        <div className="flex items-center gap-2 text-xs text-gray-500">
          <span>เรียงตาม</span>
          <select
            value={sortBy}
            onChange={(e) => onSort(e.target.value as TaskSortKey)}
            className="rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-xs font-medium text-gray-700"
          >
            {SORT_COLUMNS.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <button
            onClick={() => onSort(sortBy)}
            className="flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2 py-1.5 font-medium text-gray-700"
            aria-label={`สลับทิศทางการเรียง ${sortLabel}`}
          >
            {sortDir === "asc" ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            {sortDir === "asc" ? "น้อย→มาก" : "มาก→น้อย"}
          </button>
        </div>

        {tasks.map((task) => {
          const assignee = staff.find((s) => s.id === task.assigneeId);
          return (
            <div
              key={task.id}
              onPointerDown={() => startPress(task.id)}
              onPointerUp={endPress}
              onPointerLeave={endPress}
              onPointerCancel={endPress}
              onContextMenu={(e) => e.preventDefault()}
              onClickCapture={(e) => {
                if (longPressed.current) {
                  e.preventDefault();
                  e.stopPropagation();
                  longPressed.current = false;
                } else if (selecting) {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleSelect(task.id);
                }
              }}
              className={cn(
                "select-none space-y-1.5 rounded-2xl border bg-white p-3 shadow-card",
                selected.has(task.id) ? "border-brand-400 ring-2 ring-brand-200" : "border-gray-100",
              )}
            >
              <div className="flex items-start justify-between gap-2">
                <Link
                  href={`/tasks/${task.id}`}
                  className="min-w-0 text-[13px] font-semibold leading-snug text-gray-900"
                >
                  {task.title}
                  <ScriptMark task={task} />
                </Link>
                <div className="-mr-1 -mt-1 flex shrink-0 items-center">
                  <Link
                    href={`/tasks/${task.id}/edit`}
                    className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                    aria-label="แก้ไขรายละเอียดงาน"
                  >
                    <Pencil size={14} />
                  </Link>
                  <button
                    onClick={() => onDelete(task)}
                    className="rounded-full p-1.5 text-gray-300 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="ลบงาน"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                    <PillSelect
                      label={clientName(task.clientId)}
                      color={isStem(clientOf(task.clientId)?.colorTag) ? clientOf(task.clientId)!.colorTag : "orange"}
                      value={task.clientId}
                      options={clientOptions}
                      onChange={(v) => onUpdateTask(task.id, { clientId: v, queueId: null })}
                    />
                <PillDate
                  prefix="ถ่าย"
                  value={task.scheduledDate}
                  onChange={(v) => onUpdateTask(task.id, { scheduledDate: v })}
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <PillSelect
                  label={typeLabel(task.type)}
                  color={typeColor(task.type)}
                  value={task.type}
                  options={typeOptions}
                  onChange={(v) => onUpdateTask(task.id, { type: v })}
                />
                <PillSelect
                  label={taskStatusText(task)}
                  color={statusColor(task.status)}
                  value={task.status}
                  options={statusOptionsFor(task.type)}
                  onChange={(v) => onUpdateStatus(task.id, v as TaskStatus)}
                />
                <PillSelect
                  label={assignee?.name ?? "ไม่มอบหมาย"}
                  color={assignee ? stemFromBg(assignee.avatarColor) : "gray"}
                  value={task.assigneeId ?? ""}
                  options={assigneeOptions}
                  onChange={(v) => onUpdateAssignee(task.id, v)}
                />
                <PillDate prefix="Deadline" value={task.editDate} onChange={(v) => onUpdateTask(task.id, { editDate: v })} />
                <PillSelect
                  label={staff.find((x) => x.id === task.editorId)?.name ?? "ไม่มี Editor"}
                  color={task.editorId ? stemFromBg(staff.find((x) => x.id === task.editorId)?.avatarColor) : "gray"}
                  value={task.editorId ?? ""}
                  options={editorOptions}
                  prefix="Editor"
                  onChange={(v) => onUpdateTask(task.id, { editorId: v || null })}
                />
                <TaskLinkButton label="Ref" url={task.refLink} onSave={(url) => onUpdateTask(task.id, { refLink: url ?? "" })} />
                <TaskLinkButton label="File" url={task.footageUrl} onSave={(url) => onUpdateTask(task.id, { footageUrl: url ?? "" })} />
                <TaskLinkButton tone="blue" label="Final" url={task.finalUrl} onSave={(url) => onUpdateTask(task.id, { finalUrl: url ?? "" })} />
              </div>
            </div>
          );
        })}
        {tasks.length === 0 && (
          <p className="rounded-2xl bg-white py-10 text-center text-sm text-gray-400">ไม่มีงาน</p>
        )}
      </div>

      {/* ── Desktop table */}
      <div className="hidden overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-card md:block">
        <table className="w-full min-w-[1400px] text-left text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
              <th className="w-10 pl-5 py-3">
                <input
                  type="checkbox"
                  checked={tasks.length > 0 && tasks.every((t) => selected.has(t.id))}
                  onChange={onToggleAll}
                  aria-label="เลือกทั้งหมด"
                />
              </th>
              {cols.map((col) => (
                <th key={col.key} className="px-5 py-3 font-medium">
                  <button onClick={() => onSort(col.key)} className="flex items-center gap-1 hover:text-gray-600">
                    {col.label}
                    {sortBy === col.key ? (
                      sortDir === "asc" ? <ChevronUp size={12} /> : <ChevronDown size={12} />
                    ) : (
                      <ChevronsUpDown size={12} className="opacity-40" />
                    )}
                  </button>
                </th>
              ))}
              <th className="px-5 py-3 font-medium">ลิงก์</th>
              <th className="px-5 py-3 font-medium" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {tasks.map((task) => {
              const assignee = staff.find((s) => s.id === task.assigneeId);
              return (
                <tr key={task.id} className={cn("hover:bg-gray-50/60", selected.has(task.id) && "bg-brand-50/60")}>
                  <td className="w-10 pl-5 py-3">
                    <input
                      type="checkbox"
                      checked={selected.has(task.id)}
                      onChange={() => onToggleSelect(task.id)}
                      aria-label="เลือกงาน"
                    />
                  </td>
                  <td className="px-5 py-3 font-medium text-gray-900">
                    <Link href={`/tasks/${task.id}`} className="hover:text-brand-600 hover:underline">
                      {task.title}
                    </Link>
                    <ScriptMark task={task} />
                  </td>
                  <td className="px-5 py-3">
                    <PillSelect
                      label={clientName(task.clientId)}
                      color={isStem(clientOf(task.clientId)?.colorTag) ? clientOf(task.clientId)!.colorTag : "orange"}
                      value={task.clientId}
                      options={clientOptions}
                      onChange={(v) => onUpdateTask(task.id, { clientId: v, queueId: null })}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <PillDate prefix="" value={task.scheduledDate} onChange={(v) => onUpdateTask(task.id, { scheduledDate: v })} />
                  </td>
                  <td className="px-5 py-3">
                    <PillDate prefix="" value={task.editDate} onChange={(v) => onUpdateTask(task.id, { editDate: v })} />
                  </td>
                  <td className="px-5 py-3">
                    <PillSelect
                      label={typeLabel(task.type)}
                      color={typeColor(task.type)}
                      value={task.type}
                      options={typeOptions}
                      onChange={(v) => onUpdateTask(task.id, { type: v })}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <PillSelect
                      label={taskStatusText(task)}
                      color={statusColor(task.status)}
                      value={task.status}
                      options={statusOptionsFor(task.type)}
                      onChange={(v) => onUpdateStatus(task.id, v as TaskStatus)}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <PillSelect
                      label={assignee?.name ?? "ยังไม่มอบหมาย"}
                      color={assignee ? stemFromBg(assignee.avatarColor) : "gray"}
                      value={task.assigneeId ?? ""}
                      options={assigneeOptions}
                      onChange={(v) => onUpdateAssignee(task.id, v)}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <PillSelect
                      label={staff.find((x) => x.id === task.editorId)?.name ?? "ยังไม่มี"}
                      color={task.editorId ? stemFromBg(staff.find((x) => x.id === task.editorId)?.avatarColor) : "gray"}
                      value={task.editorId ?? ""}
                      options={editorOptions}
                      onChange={(v) => onUpdateTask(task.id, { editorId: v || null })}
                    />
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex gap-1.5">
                      <TaskLinkButton label="Ref" url={task.refLink} onSave={(url) => onUpdateTask(task.id, { refLink: url ?? "" })} />
                      <TaskLinkButton label="File" url={task.footageUrl} onSave={(url) => onUpdateTask(task.id, { footageUrl: url ?? "" })} />
                      <TaskLinkButton tone="blue" label="Final" url={task.finalUrl} onSave={(url) => onUpdateTask(task.id, { finalUrl: url ?? "" })} />
                    </div>
                  </td>
                  <td className="px-5 py-3 text-right">
                    <div className="flex justify-end gap-1">
                      <Link
                        href={`/tasks/${task.id}/edit`}
                        className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                        aria-label="แก้ไขรายละเอียดงาน"
                      >
                        <Pencil size={14} />
                      </Link>
                      <button
                        onClick={() => onDelete(task)}
                        className="rounded-full p-1.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label="ลบงาน"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
