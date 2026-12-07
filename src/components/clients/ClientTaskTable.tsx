"use client";

import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { TaskTable, type TaskSortKey } from "@/components/dashboard/TaskTable";
import { BulkActionBar } from "@/components/dashboard/BulkActionBar";
import { QueueModal, type QueueDraft } from "@/components/clients/QueueModal";
import { deleteTaskRow, saveQueue } from "@/lib/supabase/queries";
import { patchTaskWithFlow } from "@/lib/taskFlow";
import type { Client, Queue, Staff, Task, TaskStatus } from "@/lib/types";

const STATUS_ORDER: Record<TaskStatus, number> = { waiting: 0, todo: 1, in_progress: 2, review: 3, done: 4 };

// One client's clips in the same table as the dashboard (same columns, pills, select +
// bulk bar), plus the client-only actions: put clips in a shoot queue, print scripts.
export function ClientTaskTable({
  client,
  tasks,
  queues,
  staff,
  onTasksChange,
  onQueuesChange,
  onToast,
}: {
  client: Client;
  tasks: Task[];
  queues: Queue[];
  staff: Staff[];
  onTasksChange: (updater: (prev: Task[]) => Task[]) => void;
  onQueuesChange: (updater: (prev: Queue[]) => Queue[]) => void;
  onToast: (msg: string) => void;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sortBy, setSortBy] = useState<TaskSortKey>("editDate");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [assignFor, setAssignFor] = useState<string[] | null>(null);

  const staffName = (id?: string | null) => staff.find((s) => s.id === id)?.name ?? "";
  const rows = useMemo(() => {
    const byName = (a: string, b: string) => {
      if (!a && b) return 1;
      if (a && !b) return -1;
      return a.localeCompare(b, "th");
    };
    const sorted = [...tasks].sort((a, b) => {
      switch (sortBy) {
        case "title":
          return a.title.localeCompare(b.title, "th", { numeric: true });
        case "type":
          return a.type.localeCompare(b.type);
        case "scheduledDate":
          return a.scheduledDate.localeCompare(b.scheduledDate);
        case "status":
          return STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
        case "assignee":
          return byName(staffName(a.assigneeId), staffName(b.assigneeId));
        case "editor":
          return byName(staffName(a.editorId), staffName(b.editorId));
        case "editDate":
          return (a.editDate ?? "9999").localeCompare(b.editDate ?? "9999") || a.title.localeCompare(b.title, "th", { numeric: true });
        default:
          return a.dueDate.localeCompare(b.dueDate);
      }
    });
    return sortDir === "desc" ? sorted.reverse() : sorted;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, sortBy, sortDir, staff]);

  async function change(taskId: string, fields: Partial<Omit<Task, "id">>) {
    const prev = tasks.find((t) => t.id === taskId);
    if (!prev) return;
    onTasksChange((p) => p.map((t) => (t.id === taskId ? { ...t, ...fields } : t)));
    try {
      const saved = await patchTaskWithFlow(prev, fields);
      onTasksChange((p) => p.map((t) => (t.id === taskId ? saved : t)));
    } catch {
      onTasksChange((p) => p.map((t) => (t.id === taskId ? prev : t)));
      window.alert("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  function changeStage(taskId: string, stage: string) {
    const t = tasks.find((x) => x.id === taskId);
    void change(taskId, { type: stage });
    // moving into ถ่ายทำ without a queue: ask which shoot day
    if (t && stage === "shoot" && !t.queueId) setAssignFor([taskId]);
  }

  async function assign(ids: string[], queueId: string | null, draft: QueueDraft | null) {
    let qid = queueId;
    if (!qid && draft) {
      const created = await saveQueue(draft);
      onQueuesChange((p) => [...p, created]);
      qid = created.id;
    }
    const queueEditDate = (queueId ? queues.find((q) => q.id === queueId)?.editDate : undefined) ?? draft?.editDate;
    for (const t of tasks.filter((x) => ids.includes(x.id))) {
      const fields: Partial<Task> = { queueId: qid };
      if (queueEditDate && !t.editDate) fields.editDate = queueEditDate;
      if (t.type === "plan") fields.type = "shoot";
      await change(t.id, fields);
    }
    setAssignFor(null);
    setSelected(new Set());
    onToast(`จัด ${ids.length} คลิปเข้าคิวแล้ว`);
  }

  async function remove(ids: string[]) {
    const removed = tasks.filter((t) => ids.includes(t.id));
    onTasksChange((p) => p.filter((t) => !ids.includes(t.id)));
    setSelected(new Set());
    try {
      await Promise.all(ids.map((id) => deleteTaskRow(id)));
    } catch {
      onTasksChange((p) => [...removed, ...p]);
      window.alert("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  return (
    <>
      <TaskTable
        tasks={rows}
        clients={[client]}
        staff={staff}
        sortBy={sortBy}
        sortDir={sortDir}
        onSort={(key) => {
          if (key === sortBy) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
          else {
            setSortBy(key);
            setSortDir("asc");
          }
        }}
        onUpdateStatus={(id, status) => change(id, { status })}
        onUpdateAssignee={(id, assigneeId) => change(id, { assigneeId: assigneeId || null })}
        onUpdateTask={(id, patch) => (patch.type && Object.keys(patch).length === 1 ? changeStage(id, patch.type) : change(id, patch))}
        onDelete={(t) => window.confirm(`ลบงาน "${t.title}" ใช่ไหม?`) && void remove([t.id])}
        selected={selected}
        onToggleSelect={(id) =>
          setSelected((p) => {
            const n = new Set(p);
            if (!n.delete(id)) n.add(id);
            return n;
          })
        }
        onToggleAll={() => setSelected((p) => (rows.length > 0 && rows.every((t) => p.has(t.id)) ? new Set() : new Set(rows.map((t) => t.id))))}
      />

      {selected.size > 0 && (
        <BulkActionBar
          count={selected.size}
          total={rows.length}
          onSelectAll={() => setSelected(new Set(rows.map((t) => t.id)))}
          clients={[client]}
          staff={staff}
          onPatch={(patch) => {
            selected.forEach((id) => void change(id, patch));
            onToast("บันทึกแล้ว");
          }}
          onStage={(stage) => {
            selected.forEach((id) => void change(id, { type: stage }));
            onToast("บันทึกแล้ว");
          }}
          onDelete={() => window.confirm(`ลบ ${selected.size} งานที่เลือกใช่ไหม?`) && void remove([...selected])}
          onClear={() => setSelected(new Set())}
          extraLabel="คิว / พิมพ์"
          extra={
            <>
              <button onClick={() => setAssignFor([...selected])} className="rounded-xl bg-brand-500 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-600">
                จัดเข้าคิว…
              </button>
              <a href={`/print/scripts?ids=${[...selected].join(",")}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 rounded-xl border border-brand-300 bg-white px-4 py-2.5 text-sm font-medium text-brand-700 hover:bg-brand-50">
                <Printer size={14} /> พิมพ์สคริปต์ (A4 + QR)
              </a>
            </>
          }
        />
      )}

      {assignFor && (
        <QueueModal
          client={client}
          staff={staff}
          queues={queues}
          clipCount={assignFor.length}
          onClose={() => setAssignFor(null)}
          onAssign={(qid, draft) => assign(assignFor, qid, draft)}
        />
      )}
    </>
  );
}
