"use client";

import { rememberUndo } from "@/lib/undo";
import { announceChanges } from "@/lib/taskFlow";
import { useEffect, useMemo, useState } from "react";
import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from "date-fns";
import { th } from "date-fns/locale";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { CalendarGrid } from "@/components/calendar/CalendarGrid";
import { DayView } from "@/components/calendar/DayView";
import { YearView } from "@/components/calendar/YearView";
import { TaskModal, type TaskFormValues } from "@/components/tasks/TaskModal";
import { TaskManageSheet } from "@/components/calendar/TaskManageSheet";
import { LoadingView } from "@/components/ui/LoadingView";
import { buildCalendarChips } from "@/lib/calendarChips";
import { createTaskRow, listClients, listQueues, listRevisionDays, listStaff, listTasksLite, saveQueue, updateTaskRow } from "@/lib/supabase/queries";
import type { CalendarChip } from "@/lib/calendarChips";
import type { Client, Queue, Staff, Task } from "@/lib/types";
import { cn } from "@/lib/utils";

type ModalState = "closed" | { create: { clientId?: string; date?: string } };
type ViewKind = "day" | "week" | "month" | "year";

const VIEW_OPTIONS: { value: ViewKind; label: string }[] = [
  { value: "day", label: "วัน" },
  { value: "week", label: "สัปดาห์" },
  { value: "month", label: "เดือน" },
  { value: "year", label: "ปี" },
];

// Calendar of shoots / edits per client. Used by the old /calendar page and the new /v2/calendar.
export function CalendarView() {
  const [tasks, setTasks] = useState<Task[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [revisedOn, setRevisedOn] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(true);
  const [modalState, setModalState] = useState<ModalState>("closed");
  const [view, setView] = useState<ViewKind>("month");
  const [anchor, setAnchor] = useState(() => new Date());
  // phones: the month grid is too narrow to read — start on the week
  useEffect(() => {
    if (window.innerWidth < 768) setView("week");
  }, []);

  useEffect(() => {
    Promise.all([listTasksLite(), listClients(), listStaff(), listQueues().catch(() => [] as Queue[]), listRevisionDays().catch(() => new Map<string, string>())])
      .then(([t, c, s, q, rv]) => {
        setRevisedOn(rv);
        setQueues(q);
        setTasks(t);
        setClients(c);
        setStaff(s);
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(values: TaskFormValues) {
    const created = await createTaskRow(values);
    announceChanges(null, created);
    setTasks((prev) => [created, ...prev]);
    setModalState("closed");
  }

  const chips = useMemo(() => buildCalendarChips({ tasks, queues, clients, staff, revisedOn }), [tasks, queues, clients, staff, revisedOn]);

  // the month view shows the chosen month only; use the arrows to go to the next one
  // (it used to scroll on and on and jumped down by itself when the page opened)
  const monthDays = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(startOfMonth(anchor), { weekStartsOn: 1 }),
        end: endOfWeek(endOfMonth(anchor), { weekStartsOn: 1 }),
      }),
    [anchor],
  );

  const [manage, setManage] = useState<CalendarChip | null>(null);
  const patchLocal = (t: Task) => setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, ...t } : x)));

  // dragging a chip to another day moves what it stands for
  async function moveChip(chip: CalendarChip, date: string) {
    const ids = new Set(chip.taskIds);
    const snapshot = tasks;
    const queue = chip.queueId ? queues.find((q) => q.id === chip.queueId) : undefined;
    try {
      if (chip.group === "shoot" && queue) {
        setQueues((prev) => prev.map((q) => (q.id === queue.id ? { ...q, shootDate: date } : q)));
        await saveQueue({ ...queue, shootDate: date });
        return;
      }
      const patch = chip.group === "edit" || chip.group === "revise" ? { editDate: date } : chip.group === "post" ? { postDate: date } : chip.group === "delivered" ? {} : { scheduledDate: date };
      if (Object.keys(patch).length === 0) return; // delivery day is history: nothing to move
      setTasks((prev) => prev.map((t) => (ids.has(t.id) ? { ...t, ...patch } : t)));
      await Promise.all([...ids].map((id) => updateTaskRow(id, patch)));
      for (const t of snapshot.filter((x) => ids.has(x.id))) rememberUndo(t, patch, `ย้ายวัน: ${t.title}`);
    } catch (err) {
      console.error(err);
      setTasks(snapshot);
      if (queue) setQueues((prev) => prev.map((q) => (q.id === queue.id ? queue : q)));
      window.alert("ย้ายวันไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }
  const weekDays = useMemo(
    () =>
      eachDayOfInterval({
        start: startOfWeek(anchor, { weekStartsOn: 1 }),
        end: endOfWeek(anchor, { weekStartsOn: 1 }),
      }),
    [anchor],
  );

  function goPrev() {
    setAnchor((d) =>
      view === "day" ? addDays(d, -1) : view === "week" ? addWeeks(d, -1) : view === "month" ? addMonths(d, -1) : addYears(d, -1),
    );
  }
  function goNext() {
    setAnchor((d) =>
      view === "day" ? addDays(d, 1) : view === "week" ? addWeeks(d, 1) : view === "month" ? addMonths(d, 1) : addYears(d, 1),
    );
  }

  const periodLabel =
    view === "day"
      ? format(anchor, "d MMMM yyyy", { locale: th })
      : view === "week"
        ? `${format(weekDays[0], "d MMM", { locale: th })} – ${format(weekDays[6], "d MMM yyyy", { locale: th })}`
        : view === "month"
          ? format(anchor, "MMMM yyyy", { locale: th })
          : format(anchor, "yyyy", { locale: th });

  if (loading) {
    return (
      <>
        <LoadingView />
      </>
    );
  }

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1">
            <div className="flex overflow-hidden rounded-lg border border-gray-200">
              {VIEW_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => setView(opt.value)}
                  className={cn(
                    "px-3 py-1.5 text-sm font-medium transition",
                    view === opt.value ? "bg-brand-500 text-white" : "bg-white text-gray-600 hover:bg-gray-50",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1">
            <h2 className="mr-2 text-base font-semibold text-gray-900">{periodLabel}</h2>
            <button
              onClick={goPrev}
              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
            >
              <ChevronLeft size={16} />
            </button>
            <button
              onClick={() => setAnchor(new Date())}
              className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 hover:bg-gray-50"
            >
              วันนี้
            </button>
            <button
              onClick={goNext}
              className="rounded-lg border border-gray-200 p-1.5 text-gray-500 hover:bg-gray-50"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <button
            onClick={() => setModalState({ create: {} })}
            className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-600"
          >
            <Plus size={16} />
            เพิ่มงานใหม่
          </button>
        </div>

        {view === "month" && (
          <>
            <CalendarGrid days={monthDays} chips={chips} month={anchor} onAddTask={(date) => setModalState({ create: { date } })} onMoveChip={moveChip} onOpenChip={setManage} />
          </>
        )}
        {view === "week" && (
          <CalendarGrid days={weekDays} chips={chips} detailed onAddTask={(date) => setModalState({ create: { date } })} onMoveChip={moveChip} onOpenChip={setManage} />
        )}
        {view === "day" && (
          <DayView
            date={anchor}
            chips={chips.filter((c) => c.date === format(anchor, "yyyy-MM-dd"))}
            clients={clients}
            onAddTask={(date) => setModalState({ create: { date } })}
            onOpenChip={setManage}
          />
        )}
        {view === "year" && (
          <YearView
            year={startOfYear(anchor)}
            chips={chips}
            onSelectDay={(day) => {
              setAnchor(day);
              setView("day");
            }}
          />
        )}
      </div>

      {manage && (
        <TaskManageSheet
          title={manage.label}
          subtitle={clients.find((c) => c.id === manage.clientId)?.name}
          tasks={tasks.filter((t) => manage.taskIds.includes(t.id))}
          staff={staff}
          clients={clients}
          queue={manage.queueId ? queues.find((q) => q.id === manage.queueId) : undefined}
          onChanged={patchLocal}
          onQueueChanged={(q) => setQueues((prev) => prev.map((x) => (x.id === q.id ? q : x)))}
          onClose={() => setManage(null)}
        />
      )}

      {modalState !== "closed" && (
        <TaskModal
          clients={clients}
          staff={staff}
          defaultClientId={modalState.create.clientId}
          defaultDate={modalState.create.date}
          onClose={() => setModalState("closed")}
          onSave={handleSave}
        />
      )}
    </>
  );
}
