"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { useTaskSettings } from "@/lib/useTaskSettings";
import type { Client, Task } from "@/lib/types";
import type { ContentSet } from "@/lib/supabase/queries";

const todayIso = () => new Date().toISOString().slice(0, 10);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export type BulkTaskValues = {
  clientId: string;
  clientName: string;
  count: number;
  startAt: number;
  type: string;
  scheduledDate: string;
  dueDate: string;
  set?: ContentSet;
};

// Create many clips at once for one client: "<client>-1" … "<client>-N".
export function BulkTaskModal({
  clients,
  tasks,
  sets = [],
  defaultClientId,
  onClose,
  onSave,
}: {
  clients: Client[];
  tasks: Task[];
  sets?: ContentSet[];
  defaultClientId?: string;
  onClose: () => void;
  onSave: (values: BulkTaskValues) => Promise<void>;
}) {
  const { types } = useTaskSettings();
  const [clientId, setClientId] = useState(defaultClientId ?? clients[0]?.id ?? "");
  const [count, setCount] = useState(10);
  const [startTouched, setStartTouched] = useState(false);
  const [startAtManual, setStartAtManual] = useState(1);
  const [type, setType] = useState("plan");
  const [scheduledDate, setScheduledDate] = useState(todayIso());
  const [dueDate, setDueDate] = useState(todayIso());
  const [saving, setSaving] = useState(false);
  const [setId, setSetId] = useState("");
  const set = sets.find((s) => s.id === setId);

  const client = clients.find((c) => c.id === clientId);

  // continue numbering after the client's existing "<name>-<n>" tasks
  const nextNumber = useMemo(() => {
    if (!client) return 1;
    const re = new RegExp(`^${escapeRe(client.name)}-(\\d+)$`);
    let max = 0;
    for (const t of tasks) {
      const m = t.clientId === clientId ? re.exec(t.title) : null;
      if (m) max = Math.max(max, Number(m[1]));
    }
    return max + 1;
  }, [client, clientId, tasks]);

  const startAt = startTouched ? startAtManual : nextNumber;
  const safeCount = Math.min(Math.max(count || 0, 0), 100);
  const total = set ? set.items.length : safeCount;
  const canSave = !!client && total > 0 && !saving;

  async function handleSave() {
    if (!client || !canSave) return;
    setSaving(true);
    try {
      await onSave({
        clientId,
        clientName: client.name,
        count: safeCount,
        startAt,
        type,
        scheduledDate,
        dueDate,
        set,
      });
    } catch (e) {
      window.alert(`เพิ่มงานไม่สำเร็จ: ${e instanceof Error ? e.message : "ลองใหม่อีกครั้ง"}`);
    } finally {
      setSaving(false);
    }
  }

  const field =
    "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">เพิ่มหลายงาน</h3>
          <button onClick={onClose} className="rounded-full p-1 text-gray-400 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-500">ลูกค้า</span>
            <select
              value={clientId}
              onChange={(e) => {
                setClientId(e.target.value);
                setStartTouched(false);
              }}
              className={field}
            >
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>

          {(
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">เลือก Set คอนเทนต์ (จาก Menu)</span>
              <select value={setId} onChange={(e) => setSetId(e.target.value)} className={field}>
                <option value="">{sets.length ? "ไม่ใช้ Set (ตั้งจำนวนเอง)" : "ยังไม่มี Set — สร้างได้ที่เมนู Menu"}</option>
                {sets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.items.length} งาน)
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className={set ? "hidden" : "grid grid-cols-2 gap-3"}>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">จำนวนงาน</span>
              <input
                type="number"
                min={1}
                max={100}
                value={count || ""}
                onChange={(e) => setCount(Number(e.target.value))}
                className={field}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">เริ่มที่เลข</span>
              <input
                type="number"
                min={1}
                value={startAt}
                onChange={(e) => {
                  setStartTouched(true);
                  setStartAtManual(Math.max(1, Number(e.target.value) || 1));
                }}
                className={field}
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-gray-500">ประเภทงาน</span>
            <select value={type} onChange={(e) => setType(e.target.value)} className={field}>
              {types.map((t) => (
                <option key={t.key} value={t.key}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>

          {type !== "plan" && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">วันถ่าย</span>
              <input type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className={field} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-gray-500">Deadline (วันตัดต่อ)</span>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={field} />
            </label>
          </div>
          )}

          {client && set && (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">
              จะสร้าง {set.items.length} งานจาก Set &quot;{set.name}&quot; พร้อมสคริปต์/Ref (แก้รายละเอียดทีหลังได้)
            </p>
          )}
          {client && !set && safeCount > 0 && (
            <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-500">
              จะสร้าง {safeCount} งาน: {client.name}-{startAt}
              {safeCount > 1 && <> ถึง {client.name}-{startAt + safeCount - 1}</>} (แก้รายละเอียดทีหลังได้)
            </p>
          )}
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
          >
            ยกเลิก
          </button>
          <button
            onClick={handleSave}
            disabled={!canSave}
            className="rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? "กำลังสร้าง..." : `สร้าง ${total} งาน`}
          </button>
        </div>
      </div>
    </div>
  );
}
