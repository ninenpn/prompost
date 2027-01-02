"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "@/components/ui/Link";
import { ArrowLeft, ImagePlus, Pencil, Printer, Save, Trash2, X } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Card } from "@/components/ui/Card";
import { LoadingView } from "@/components/ui/LoadingView";
import { TagInput } from "@/components/ui/TagInput";
import { ScriptEditor } from "@/components/ui/ScriptEditor";
import { PostDateField } from "@/components/tasks/PostDateField";
import { useAuth } from "@/lib/auth/AuthContext";
import { WorkflowPanel } from "@/components/tasks/WorkflowPanel";
import { DraftUploadButton } from "@/components/v2/DraftUploadButton";
import { saveTaskWithFlow } from "@/lib/taskFlow";
import { enterStage, statusLabel, statusesFor } from "@/lib/workflow";
import {
  deleteTaskRow,
  getTask,
  listClients,
  listDistinctShotsAndEquipment,
  listStaff,
  listQueues,
  listTeams,
  uploadTaskCover,
} from "@/lib/supabase/queries";
import { useTaskSettings } from "@/lib/useTaskSettings";
import type { Client, ContentCategory, Staff, Task, TaskStatus, TaskType, Team, Queue } from "@/lib/types";

const CATEGORY_OPTIONS: { value: ContentCategory; label: string }[] = [
  { value: "mass", label: "Mass" },
  { value: "royalty", label: "Royalty" },
  { value: "sell", label: "Sell" },
];

const inputClass =
  "w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300";
const labelClass = "mb-1 block text-xs font-medium text-gray-500";

export function TaskDetail({ mode }: { mode: "content" | "edit" }) {
  const auth = useAuth();
  const { types } = useTaskSettings();
  const params = useParams<{ id: string }>();
  const router = useRouter();

  const [task, setTask] = useState<Task | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const savedRef = useRef<Task | null>(null);
  const [shotSuggestions, setShotSuggestions] = useState<string[]>([]);
  const [equipmentSuggestions, setEquipmentSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const coverRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    Promise.all([
      getTask(params.id),
      listClients(),
      listStaff(),
      listDistinctShotsAndEquipment(),
      listTeams().catch(() => [] as Team[]),
    ])
      .then(([t, c, s, suggestions, tm]) => {
        setTeams(tm);
        if (!t) {
          setNotFound(true);
          return;
        }
        setTask(t);
        listQueues(t.clientId).then(setQueues).catch(() => {});
        savedRef.current = t;
        setClients(c);
        setStaff(s);
        setShotSuggestions(suggestions.shots);
        setEquipmentSuggestions(suggestions.equipment);
      })
      .finally(() => setLoading(false));
  }, [params.id]);

  function patch(fields: Partial<Task>) {
    setTask((prev) => (prev ? { ...prev, ...fields } : prev));
  }

  async function handleCoverPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      patch({ coverUrl: await uploadTaskCover(file) });
    } catch (err) {
      console.error(err);
      window.alert("อัปโหลดปกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setUploadingCover(false);
      if (coverRef.current) coverRef.current.value = "";
    }
  }

  async function handleSave() {
    if (!task) return;
    setSaving(true);
    try {
      const saved = await saveTaskWithFlow(savedRef.current ?? task, task);
      savedRef.current = saved;
      setTask(saved);
    } catch (err) {
      console.error(err);
      window.alert("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง");
    } finally {
      setSaving(false);
    }
  }

  async function reloadTask() {
    const fresh = await getTask(params.id);
    if (fresh) {
      savedRef.current = fresh;
      setTask(fresh);
    }
  }

  async function handleDelete() {
    if (!task) return;
    if (!window.confirm(`ลบงาน "${task.title}" ใช่ไหม?`)) return;
    try {
      await deleteTaskRow(task.id);
      router.push("/dashboard");
    } catch (err) {
      console.error(err);
      window.alert("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  if (loading) {
    return (
      <>
        <Topbar title="งาน" subtitle="" />
        <LoadingView />
      </>
    );
  }

  if (notFound || !task) {
    return (
      <>
        <Topbar title="ไม่พบงานนี้" subtitle="" />
        <div className="p-6">
          <button onClick={() => router.push("/dashboard")} className="text-sm text-brand-600 hover:underline">
            &larr; กลับไปแดชบอร์ด
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <Topbar title={mode === "edit" ? "แก้ไขรายละเอียดงาน" : "งาน"} subtitle={task.title} />
      <div className="flex-1 space-y-4 p-6">
        <div className="flex items-center justify-between">
          <button
            onClick={() => router.back()}
            className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-700"
          >
            <ArrowLeft size={16} />
            กลับ
          </button>
          <div className="flex gap-2">
            <a
              href={`/print/scripts?ids=${task.id}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <Printer size={15} />
              พิมพ์สคริปต์
            </a>
            {mode === "content" && (
              <Link
                href={`/tasks/${task.id}/edit`}
                className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                <Pencil size={15} />
                แก้ไขรายละเอียด
              </Link>
            )}
            <button
              onClick={handleDelete}
              className="flex items-center gap-1.5 rounded-lg border border-rose-200 px-3.5 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
            >
              <Trash2 size={15} />
              ลบงาน
            </button>
            <button
              onClick={handleSave}
              disabled={saving}
              className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:opacity-50"
            >
              <Save size={15} />
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </button>
          </div>
        </div>

        <WorkflowPanel task={task} staff={staff} teams={teams} queues={queues} onPatch={patch} onReload={reloadTask} clientName={clients.find((c) => c.id === task.clientId)?.name} />

        {(task.type === "edit" || task.type === "qc") && (
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-card">
            <span className="text-sm text-gray-600">ดราฟวิดีโอ:</span>
            {clients.find((c) => c.id === task.clientId)?.needs4k && <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-800">ต้องการ 4K</span>}
            <DraftUploadButton taskId={task.id} label={task.type === "edit" ? "อัปโหลดดราฟ + ส่ง QC" : "อัปโหลดดราฟใหม่"} onDone={reloadTask} />
            <a href="/v2/review" className="text-sm font-medium text-brand-600 hover:underline">ไปหน้าตรวจงาน →</a>
          </div>
        )}

        {mode === "edit" ? (
        <Card className="space-y-4">
          <div>
            <label className={labelClass}>ชื่อ</label>
            <input
              value={task.title}
              onChange={(e) => patch({ title: e.target.value })}
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>ลูกค้า</label>
              <select
                value={task.clientId}
                onChange={(e) => patch({ clientId: e.target.value })}
                className={inputClass}
              >
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Ref Link Video</label>
              <input
                value={task.refLink ?? ""}
                onChange={(e) => patch({ refLink: e.target.value })}
                placeholder="https://..."
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>ประเภทเนื้อหา</label>
              <select
                value={task.contentCategory ?? ""}
                onChange={(e) => patch({ contentCategory: (e.target.value || undefined) as ContentCategory })}
                className={inputClass}
              >
                <option value="">ยังไม่ระบุ</option>
                {CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>ประเภทงาน</label>
              <select
                value={task.type}
                onChange={(e) => {
                  const next = enterStage(e.target.value, task);
                  patch({ type: next.type as TaskType, status: next.status });
                }}
                className={inputClass}
              >
                {types.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>สถานะ</label>
              <select
                value={task.status}
                onChange={(e) => patch({ status: e.target.value as TaskStatus })}
                className={inputClass}
              >
                {statusesFor(task.type).map((s) => (
                  <option key={s} value={s}>
                    {statusLabel(task.type, s)}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className={labelClass}>ผู้รับผิดชอบ (ถ่าย / ตรวจ QC / อนุมัติ / ส่งงาน)</label>
              <select
                value={task.assigneeId ?? ""}
                onChange={(e) => patch({ assigneeId: e.target.value || null })}
                className={inputClass}
              >
                <option value="">ยังไม่มอบหมาย</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Editor (คนตัดต่อ — ส่งงานแล้วไปให้ผู้รับผิดชอบตรวจ)</label>
              <select
                value={task.editorId ?? ""}
                onChange={(e) => patch({ editorId: e.target.value || null })}
                className={inputClass}
              >
                <option value="">ยังไม่มี Editor</option>
                {staff.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            {task.type !== "plan" && (
            <div>
              <label className={labelClass}>Deadline (วันตัดต่อ = ส่งลูกค้า)</label>
              <input
                type="date"
                value={task.editDate ?? ""}
                onChange={(e) => patch({ editDate: e.target.value || null })}
                className={inputClass}
              />
            </div>
            )}
            {task.type !== "plan" && (
            <div>
              <label className={labelClass}>วันที่ถ่าย</label>
              <input
                type="date"
                value={task.scheduledDate}
                onChange={(e) => patch({ scheduledDate: e.target.value })}
                className={inputClass}
              />
            </div>
            )}
            <div>
              <label className={labelClass}>วันที่โพส (ตั้งล่วงหน้าได้) / คนโพส</label>
              <PostDateField postDate={task.postDate} postBy={task.postBy} onChange={(p) => patch(p)} />
            </div>
          </div>

          <div>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={Boolean(task.startTime)}
                onChange={(e) =>
                  patch(
                    e.target.checked
                      ? { startTime: "09:00", endTime: "10:00" }
                      : { startTime: undefined, endTime: undefined },
                  )
                }
                className="h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-300"
              />
              ระบุเวลา (ไม่บังคับ — ถ้าไม่ติ๊ก จะถือเป็นงานทั้งวัน เหมือน Google Calendar)
            </label>
            {task.startTime && (
              <div className="mt-2 grid grid-cols-2 gap-4 sm:w-1/2">
                <div>
                  <label className={labelClass}>เวลาเริ่ม</label>
                  <input
                    type="time"
                    value={task.startTime ?? ""}
                    onChange={(e) => patch({ startTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>เวลาสิ้นสุด</label>
                  <input
                    type="time"
                    value={task.endTime ?? ""}
                    onChange={(e) => patch({ endTime: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
            )}
          </div>
        </Card>
        ) : (
        <Card>
          <label className={labelClass}>ชื่อ</label>
          <input
            value={task.title}
            onChange={(e) => patch({ title: e.target.value })}
            className={inputClass}
          />
        </Card>
        )}

        <Card>
          <label className={labelClass}>สคริปต์</label>
          <ScriptEditor value={task.scriptText ?? ""} onChange={(v) => patch({ scriptText: v })} />
        </Card>

        <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Shot</label>
            <TagInput
              values={task.shots ?? []}
              onChange={(v) => patch({ shots: v })}
              suggestions={shotSuggestions}
              placeholder="พิมพ์ชื่อชอตแล้ว Enter"
            />
          </div>
          <div>
            <label className={labelClass}>เตรียม</label>
            <TagInput
              values={task.equipment ?? []}
              onChange={(v) => patch({ equipment: v })}
              suggestions={equipmentSuggestions}
              placeholder="พิมพ์สิ่งที่ต้องเตรียมแล้ว Enter"
            />
          </div>
        </Card>

        {mode === "edit" && (
        <Card className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass}>Footage link (Drive)</label>
            <input
              value={task.footageUrl ?? ""}
              onChange={(e) => patch({ footageUrl: e.target.value })}
              placeholder="https://drive.google.com/..."
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Final link (Drive)</label>
            <input
              value={task.finalUrl ?? ""}
              onChange={(e) => patch({ finalUrl: e.target.value })}
              placeholder="https://drive.google.com/..."
              className={inputClass}
            />
          </div>
          <div className="sm:col-span-2">
            <label className={labelClass}>ปกคลิป (ลูกค้าโหลดได้คู่กับ Final)</label>
            {task.coverUrl ? (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={task.coverUrl} alt="" className="h-24 w-24 rounded-lg border border-gray-200 object-cover" />
                <div className="flex flex-col items-start gap-1.5">
                  <button
                    type="button"
                    onClick={() => coverRef.current?.click()}
                    disabled={uploadingCover}
                    className="text-xs font-medium text-brand-600 hover:underline"
                  >
                    {uploadingCover ? "กำลังอัปโหลด..." : "เปลี่ยนปก"}
                  </button>
                  <button
                    type="button"
                    onClick={() => patch({ coverUrl: "" })}
                    className="flex items-center gap-1 text-xs font-medium text-rose-500 hover:underline"
                  >
                    <X size={12} />
                    เอาปกออก
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => coverRef.current?.click()}
                disabled={uploadingCover}
                className="flex items-center gap-2 rounded-lg border border-dashed border-gray-300 px-4 py-3 text-sm text-gray-500 hover:bg-gray-50"
              >
                <ImagePlus size={16} />
                {uploadingCover ? "กำลังอัปโหลด..." : "อัปโหลดปกคลิป"}
              </button>
            )}
            <input ref={coverRef} type="file" accept="image/*" className="hidden" onChange={handleCoverPick} />
          </div>
        </Card>
        )}

        <Card>
          <label className={labelClass}>โน้ตเพิ่มเติม</label>
          <textarea
            value={task.notes ?? ""}
            onChange={(e) => patch({ notes: e.target.value })}
            rows={3}
            className={inputClass}
          />
        </Card>
      </div>
    </>
  );
}
