"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { th } from "date-fns/locale";
import {
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  XCircle,
} from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Card } from "@/components/ui/Card";
import { StaffAvatar } from "@/components/ui/StaffAvatar";
import { SettingsTabs } from "@/components/settings/SettingsTabs";
import { LoadingView } from "@/components/ui/LoadingView";
import { StaffModal, type StaffFormValues, type StaffLogin } from "@/components/hr/StaffModal";
import { WorkspaceCard } from "@/components/workspace/WorkspaceCard";
import { isLegacyUsername } from "@/lib/accountRules";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  createStaffRow,
  createPosition,
  createTeam,
  createBranch,
  deleteBranch,
  listBranches,
  renameBranch,
  listClients,
  deletePosition,
  deleteTeam,
  listPositions,
  deleteStaffRow,
  ensurePayrollEntriesForMonth,
  listInactiveStaff,
  listLeaveRequests,
  listPayrollEntries,
  listStaffWithPay,
  listTeams,
  permanentlyDeleteStaffRow,
  reactivateStaffRow,
  renameTeam,
  updatePosition,
  togglePayrollPaid,
  updateLeaveStatus,
  updatePayrollEntry,
  updateStaffRow,
} from "@/lib/supabase/queries";
import type { Branch, LeaveRequest, LeaveStatus, PayrollEntry, Position, Staff, Team } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEAVE_TYPE_LABEL: Record<LeaveRequest["leaveType"], string> = {
  personal: "ลากิจ",
  sick: "ลาป่วย",
  vacation: "ลาพักร้อน",
};

const LEAVE_STATUS_LABEL: Record<LeaveStatus, string> = {
  pending: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ไม่อนุมัติ",
};

const LEAVE_STATUS_STYLE: Record<LeaveStatus, string> = {
  pending: "bg-amber-100 text-amber-700",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
};

const currency = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 0 });
const currentPeriodMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1)
  .toISOString()
  .slice(0, 10);

export default function StaffSettingsPage() {
  const router = useRouter();
  const auth = useAuth();
  const [staff, setStaff] = useState<Staff[]>([]);
  const [inactiveStaff, setInactiveStaff] = useState<Staff[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequest[]>([]);
  const [payroll, setPayroll] = useState<PayrollEntry[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [clientBranches, setClientBranches] = useState<(string | undefined)[]>([]); // branch of every client, to count them
  const [branchFilter, setBranchFilter] = useState(""); // "" = everyone, "none" = head office
  const [part, setPart] = useState<"people" | "structure">("people");
  const [loading, setLoading] = useState(true);

  const [staffModalMode, setStaffModalMode] = useState<"closed" | "create" | { edit: Staff }>(
    "closed",
  );
  const [usernames, setUsernames] = useState<Record<string, string | null>>({});

  async function loadUsernames() {
    const res = await fetch("/api/staff/accounts", { cache: "no-store" }).catch(() => null);
    if (!res?.ok) return;
    const rows: { staffId: string; username: string | null }[] = await res.json();
    setUsernames(Object.fromEntries(rows.map((r) => [r.staffId, r.username])));
  }

  // username / password live in the accounts table (server only), saved through /api/staff/accounts
  async function saveLogin(staffId: string, login: StaffLogin) {
    if (!login.username && !login.password) return;
    const res = await fetch("/api/staff/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ staffId, ...login }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error ?? "บันทึกชื่อผู้ใช้/รหัสผ่านไม่สำเร็จ");
    await loadUsernames();
  }

  useEffect(() => {
    if (auth.role !== "owner") {
      router.replace("/dashboard");
      return;
    }
    loadUsernames();
    listBranches().then(setBranches).catch(console.error);
    listClients().then((c) => setClientBranches(c.map((x) => x.branchId))).catch(console.error);
    async function load() {
      const [staffRows, inactiveRows, leaveRows, teamRows, positionRows] = await Promise.all([
        listStaffWithPay(),
        listInactiveStaff(),
        listLeaveRequests(),
        listTeams().catch(() => [] as Team[]), // table missing until migration 0031 runs
        listPositions().catch(() => [] as Position[]),
      ]);
      setTeams(teamRows);
      setPositions(positionRows);
      await ensurePayrollEntriesForMonth(currentPeriodMonth, staffRows);
      const payrollRows = await listPayrollEntries(currentPeriodMonth);
      const activeIds = new Set(staffRows.map((s) => s.id));
      setStaff(staffRows);
      setInactiveStaff(inactiveRows);
      setLeaveRequests(leaveRows.filter((l) => activeIds.has(l.staffId)));
      setPayroll(payrollRows.filter((p) => activeIds.has(p.staffId)));
      setLoading(false);
    }
    load();
  }, [auth.role, router]);

  const staffName = (id: string) => staff.find((s) => s.id === id)?.name ?? "—";

  async function handleCreatePosition() {
    const name = window.prompt("ชื่อตำแหน่งใหม่ เช่น Editor, Editor (Outsource), Videographer")?.trim();
    if (!name) return;
    const created = await createPosition(name, positions.reduce((m, p) => Math.max(m, p.sortOrder), 0) + 1);
    setPositions((prev) => [...prev, created]);
  }

  async function handleRenamePosition(p: Position) {
    const name = window.prompt("เปลี่ยนชื่อตำแหน่ง", p.name)?.trim();
    if (!name || name === p.name) return;
    await updatePosition(p.id, { name });
    setPositions((prev) => prev.map((x) => (x.id === p.id ? { ...x, name } : x)));
    setStaff((prev) => prev.map((s) => (s.positionId === p.id ? { ...s, position: name } : s)));
  }

  async function handleToggleHidden(p: Position) {
    await updatePosition(p.id, { hideInternal: !p.hideInternal });
    setPositions((prev) => prev.map((x) => (x.id === p.id ? { ...x, hideInternal: !p.hideInternal } : x)));
  }

  async function handleToggleOwnOnly(p: Position) {
    if (!p.ownOnly && !window.confirm(`คนในตำแหน่ง "${p.name}" จะเห็นแค่หน้า "งานของฉัน" หน้าเดียว (เฉพาะงานที่เป็น Editor ของตัวเอง) — ยืนยัน?`)) return;
    await updatePosition(p.id, { ownOnly: !p.ownOnly });
    setPositions((prev) => prev.map((x) => (x.id === p.id ? { ...x, ownOnly: !p.ownOnly } : x)));
  }

  async function handleDeletePosition(p: Position) {
    const n = staff.filter((s) => s.positionId === p.id).length;
    if (!window.confirm(`ลบตำแหน่ง "${p.name}"?${n ? ` (พนักงาน ${n} คนจะไม่มีตำแหน่งในรายการ แต่ชื่อตำแหน่งเดิมยังแสดงอยู่)` : ""}`)) return;
    await deletePosition(p.id);
    setPositions((prev) => prev.filter((x) => x.id !== p.id));
    setStaff((prev) => prev.map((s) => (s.positionId === p.id ? { ...s, positionId: undefined } : s)));
  }

  async function handleCreateTeam(name: string) {
    const created = await createTeam(name, teams.reduce((m, t) => Math.max(m, t.sortOrder), 0) + 1);
    setTeams((prev) => [...prev, created]);
    return created;
  }

  async function handleCreateBranch() {
    const name = window.prompt("ชื่อสาขาใหม่ เช่น กรุงเทพ, ขอนแก่น")?.trim();
    if (!name) return;
    try {
      const created = await createBranch(name, branches.reduce((m, b) => Math.max(m, b.sortOrder), 0) + 1);
      setBranches((prev) => [...prev, created]);
    } catch (err) {
      console.error(err);
      window.alert("เพิ่มสาขาไม่สำเร็จ อาจมีชื่อนี้อยู่แล้ว");
    }
  }

  async function handleRenameBranch(b: Branch) {
    const name = window.prompt("เปลี่ยนชื่อสาขา", b.name)?.trim();
    if (!name || name === b.name) return;
    try {
      await renameBranch(b.id, name);
      setBranches((prev) => prev.map((x) => (x.id === b.id ? { ...x, name } : x)));
    } catch (err) {
      console.error(err);
      window.alert("เปลี่ยนชื่อไม่สำเร็จ อาจมีชื่อนี้อยู่แล้ว");
    }
  }

  async function handleDeleteBranch(b: Branch) {
    const people = [...staff, ...inactiveStaff].filter((s) => s.branchId === b.id).length;
    const clientCount = clientBranches.filter((x) => x === b.id).length;
    if (people || clientCount) {
      window.alert(`ยังลบ "${b.name}" ไม่ได้ เพราะมีพนักงาน ${people} คน (รวมที่ปิดใช้งาน) และลูกค้า ${clientCount} รายอยู่ในสาขานี้ ย้ายออกก่อน`);
      return;
    }
    if (!window.confirm(`ลบสาขา "${b.name}"?`)) return;
    try {
      await deleteBranch(b.id);
      setBranches((prev) => prev.filter((x) => x.id !== b.id));
      if (branchFilter === b.id) setBranchFilter("");
    } catch (err) {
      console.error(err);
      window.alert("ลบไม่สำเร็จ อาจยังมีพนักงานหรือลูกค้าอยู่ในสาขานี้");
    }
  }

  async function handleRenameTeam(t: Team) {
    const name = window.prompt("เปลี่ยนชื่อทีม", t.name)?.trim();
    if (!name || name === t.name) return;
    await renameTeam(t.id, name);
    setTeams((prev) => prev.map((x) => (x.id === t.id ? { ...x, name } : x)));
  }

  async function handleDeleteTeam(t: Team) {
    const members = staff.filter((s) => s.teamId === t.id).length;
    const note = members > 0 ? ` (สมาชิก ${members} คนจะกลายเป็น "ไม่ระบุทีม")` : "";
    if (!window.confirm(`ลบ "${t.name}"${note}?`)) return;
    await deleteTeam(t.id);
    setTeams((prev) => prev.filter((x) => x.id !== t.id));
    setStaff((prev) => prev.map((s) => (s.teamId === t.id ? { ...s, teamId: undefined } : s)));
  }

  async function handleSaveStaff(values: StaffFormValues, avatarColor: string, login: StaffLogin) {
    if (staffModalMode === "create") {
      const created = await createStaffRow({ ...values, avatarColor });
      setStaff((prev) => [...prev, created]);
      try {
        await saveLogin(created.id, login);
      } catch (e) {
        window.alert(`เพิ่มพนักงานแล้ว แต่${e instanceof Error ? e.message : "ตั้งชื่อผู้ใช้ไม่สำเร็จ"} — กดแก้ไขแล้วตั้งใหม่`);
      }
      await ensurePayrollEntriesForMonth(currentPeriodMonth, [created]);
      const payrollRows = await listPayrollEntries(currentPeriodMonth);
      setPayroll(payrollRows);
    } else if (staffModalMode !== "closed") {
      const { edit } = staffModalMode;
      try {
        await saveLogin(edit.id, login);
      } catch (e) {
        window.alert(e instanceof Error ? e.message : "บันทึกไม่สำเร็จ");
        return;
      }
      await updateStaffRow(edit.id, { ...values, avatarColor });
      setStaff((prev) => prev.map((s) => (s.id === edit.id ? { ...s, ...values, avatarColor } : s)));
    }
    setStaffModalMode("closed");
  }

  async function handleDeleteStaff(s: Staff) {
    if (!window.confirm(`ลบพนักงาน "${s.name}" ใช่ไหม?`)) return;
    setStaff((prev) => prev.filter((x) => x.id !== s.id));
    setInactiveStaff((prev) => [...prev, s]);
    try {
      await deleteStaffRow(s.id);
    } catch (err) {
      console.error(err);
      setStaff((prev) => [...prev, s]);
      setInactiveStaff((prev) => prev.filter((x) => x.id !== s.id));
      window.alert("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  async function handleReactivate(s: Staff) {
    setInactiveStaff((prev) => prev.filter((x) => x.id !== s.id));
    try {
      await reactivateStaffRow(s.id);
      setStaff((prev) => [...prev, s]);
    } catch (err) {
      console.error(err);
      setInactiveStaff((prev) => [...prev, s]);
      window.alert("กู้คืนไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  async function handlePermanentDelete(s: Staff) {
    if (
      !window.confirm(
        `ลบ "${s.name}" ถาวร? ประวัติวันลาและเงินเดือนของคนนี้จะถูกลบไปด้วย และงานที่เคยมอบหมายให้จะกลายเป็น "ยังไม่มอบหมาย" — กู้คืนไม่ได้`,
      )
    )
      return;
    setInactiveStaff((prev) => prev.filter((x) => x.id !== s.id));
    try {
      await permanentlyDeleteStaffRow(s.id);
    } catch (err) {
      console.error(err);
      setInactiveStaff((prev) => [...prev, s]);
      window.alert("ลบไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  function setLeaveStatus(id: string, status: LeaveStatus) {
    setLeaveRequests((prev) => prev.map((l) => (l.id === id ? { ...l, status } : l)));
    updateLeaveStatus(id, status).catch(console.error);
  }

  function updatePayroll(id: string, patch: Partial<Pick<PayrollEntry, "bonus" | "deductions">>) {
    setPayroll((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
    updatePayrollEntry(id, patch).catch(console.error);
  }

  function togglePaid(id: string) {
    const entry = payroll.find((p) => p.id === id);
    const nowPaid = !entry?.paidAt;
    setPayroll((prev) =>
      prev.map((p) =>
        p.id === id ? { ...p, paidAt: nowPaid ? new Date().toISOString().slice(0, 10) : null } : p,
      ),
    );
    togglePayrollPaid(id, nowPaid).catch(console.error);
  }

  // the branch filter applies to the staff list, leave and payroll together
  const inFilter = (s?: Staff) => !branchFilter || (!!s && (branchFilter === "none" ? !s.branchId : s.branchId === branchFilter));
  const staffIn = (id: string) => inFilter(staff.find((s) => s.id === id));
  const shownStaff = staff.filter(inFilter);
  const shownLeave = leaveRequests.filter((l) => staffIn(l.staffId));
  const shownPayroll = payroll.filter((p) => staffIn(p.staffId));

  if (auth.role !== "owner") return null;

  if (loading) {
    return (
      <>
        <Topbar title="ตั้งค่า" subtitle="รายชื่อ เงินเดือน สิทธิ์การเข้าถึง และวันลา" />
      <SettingsTabs />
        <LoadingView />
      </>
    );
  }

  return (
    <>
      <Topbar title="ตั้งค่า" subtitle="รายชื่อ เงินเดือน สิทธิ์การเข้าถึง และวันลา" />
      <SettingsTabs />
      <div className="mx-auto w-full max-w-4xl flex-1 space-y-6 p-4 sm:p-6">
        <div className="flex gap-1 rounded-xl bg-gray-100 p-1">
          {([["people", "พนักงาน"], ["structure", "สาขา · ทีม · ตำแหน่ง"]] as const).map(([k, label]) => (
            <button key={k} onClick={() => setPart(k)} aria-pressed={part === k} className={cn("flex-1 rounded-lg py-2 text-sm font-medium", part === k ? "bg-white text-gray-900 shadow-sm" : "text-gray-500")}>
              {label}
            </button>
          ))}
        </div>
        {part === "structure" ? (
          <>
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Workspace</h2>
          {/* approving someone adds a staff row — reload so they show up below */}
          <WorkspaceCard onApproved={() => window.location.reload()} />
        </section>
        <section>
          <h2 className="mb-1 text-sm font-semibold text-gray-700">สาขา</h2>
          <p className="mb-3 text-xs text-gray-400">
            พนักงานที่อยู่ในสาขาจะเห็นเฉพาะลูกค้าและงานของสาขานั้น ส่วนพนักงานที่ไม่ได้ระบุสาขาเป็นส่วนกลาง เห็นทุกสาขา
          </p>
          <Card className="flex flex-wrap items-center gap-2">
            {branches.map((b) => (
              <span key={b.id} className="flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-3 pr-1.5 text-sm text-gray-700">
                {b.name}
                <span className="text-xs text-gray-400">
                  (พนักงาน {staff.filter((s) => s.branchId === b.id).length} · ลูกค้า {clientBranches.filter((x) => x === b.id).length})
                </span>
                <button onClick={() => handleRenameBranch(b)} className="rounded-full p-1 text-gray-400 hover:bg-white hover:text-gray-600" aria-label={`เปลี่ยนชื่อสาขา ${b.name}`}>
                  <Pencil size={12} />
                </button>
                <button onClick={() => handleDeleteBranch(b)} className="rounded-full p-1 text-gray-400 hover:bg-white hover:text-rose-500" aria-label={`ลบสาขา ${b.name}`}>
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
            <button onClick={handleCreateBranch} className="flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1 text-sm text-gray-500 hover:bg-gray-50">
              <Plus size={14} />
              เพิ่มสาขา
            </button>
          </Card>
          {branches.length > 0 && clientBranches.some((x) => !x) && (
            <p className="mt-2 text-xs text-amber-700">
              มีลูกค้า {clientBranches.filter((x) => !x).length} รายที่ยังไม่ระบุสาขา พนักงานสาขาจะไม่เห็น — ตั้งได้ที่หน้าลูกค้า ปุ่ม “จัดกลุ่มลูกค้า”
            </p>
          )}
        </section>
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">ทีม</h2>
          <Card className="flex flex-wrap items-center gap-2">
            {teams.map((t) => (
              <span key={t.id} className="flex items-center gap-1 rounded-full bg-gray-100 py-1 pl-3 pr-1.5 text-sm text-gray-700">
                {t.name}
                <span className="text-xs text-gray-400">({staff.filter((s) => s.teamId === t.id).length})</span>
                <button onClick={() => handleRenameTeam(t)} className="rounded-full p-1 text-gray-400 hover:bg-white hover:text-gray-600" aria-label="เปลี่ยนชื่อทีม">
                  <Pencil size={12} />
                </button>
                <button onClick={() => handleDeleteTeam(t)} className="rounded-full p-1 text-gray-400 hover:bg-white hover:text-rose-500" aria-label="ลบทีม">
                  <Trash2 size={12} />
                </button>
              </span>
            ))}
            <button
              onClick={() => {
                const name = window.prompt("ชื่อทีมใหม่", `ทีม ${teams.length + 1}`)?.trim();
                if (name) handleCreateTeam(name);
              }}
              className="flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1 text-sm text-gray-500 hover:bg-gray-50"
            >
              <Plus size={14} />
              เพิ่มทีม
            </button>
          </Card>
        </section>

        <section>
          <h2 className="mb-1 text-sm font-semibold text-gray-700">ตำแหน่ง</h2>
          <p className="mb-3 text-xs text-gray-400">
            ตำแหน่งที่ติ๊ก "ซ่อนข้อมูลภายใน" (เช่น Editor Outsource) จะไม่เห็นความยากในการตัดของคลิป — ซ่อนจริงที่ระบบ ไม่ใช่แค่หน้าจอ
          </p>
          <Card className="space-y-2">
            {positions.map((p) => (
              <div key={p.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-gray-50 px-3 py-2 text-sm">
                <span className="font-medium text-gray-800">{p.name}</span>
                <span className="text-xs text-gray-400">({staff.filter((s) => s.positionId === p.id).length} คน)</span>
                <label className="ml-2 flex items-center gap-1.5 text-xs text-gray-600">
                  <input type="checkbox" checked={p.hideInternal} onChange={() => handleToggleHidden(p)} />
                  ซ่อนข้อมูลภายใน
                </label>
                <label className="flex items-center gap-1.5 text-xs text-gray-600" title="เห็นหน้า 'งานของฉัน' หน้าเดียว เฉพาะงานที่เป็น Editor ของตัวเอง (ล็อกที่ระบบ)">
                  <input type="checkbox" checked={p.ownOnly} onChange={() => handleToggleOwnOnly(p)} />
                  เห็นเฉพาะงานของตัวเอง
                </label>
                <span className="ml-auto flex gap-1">
                  <button onClick={() => handleRenamePosition(p)} className="rounded-full p-1.5 text-gray-400 hover:bg-white hover:text-gray-600" aria-label="เปลี่ยนชื่อตำแหน่ง">
                    <Pencil size={13} />
                  </button>
                  <button onClick={() => handleDeletePosition(p)} className="rounded-full p-1.5 text-gray-400 hover:bg-white hover:text-rose-500" aria-label="ลบตำแหน่ง">
                    <Trash2 size={13} />
                  </button>
                </span>
              </div>
            ))}
            {positions.length === 0 && <p className="text-xs text-gray-400">ยังไม่มีตำแหน่งในรายการ — กดเพิ่มด้านล่าง</p>}
            <button onClick={handleCreatePosition} className="flex items-center gap-1 rounded-full border border-dashed border-gray-300 px-3 py-1 text-sm text-gray-500 hover:bg-gray-50">
              <Plus size={14} /> เพิ่มตำแหน่ง
            </button>
          </Card>
        </section>

          </>
        ) : (
          <>
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">รายชื่อพนักงาน</h2>
            <button
              onClick={() => setStaffModalMode("create")}
              className="flex items-center gap-1.5 rounded-lg bg-brand-500 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-600"
            >
              <Plus size={16} />
              เพิ่มพนักงาน
            </button>
          </div>
          {branches.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              {[["", "ทุกคน", staff.length] as const, ...branches.map((b) => [b.id, b.name, staff.filter((s) => s.branchId === b.id).length] as const), ["none", "ส่วนกลาง", staff.filter((s) => !s.branchId).length] as const].map(([k, label, n]) => (
                <button
                  key={k}
                  onClick={() => setBranchFilter(k)}
                  aria-pressed={branchFilter === k}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium", branchFilter === k ? "border-gray-900 bg-gray-900 text-white" : "border-gray-200 bg-white text-gray-600")}
                >
                  {label} {n}
                </button>
              ))}
              <span className="text-xs text-gray-400">ใช้กับรายชื่อ วันลา และเงินเดือนด้านล่าง</span>
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {shownStaff.map((s) => (
              <Card key={s.id} className="flex items-center gap-3">
                <StaffAvatar staff={s} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-gray-900">{s.name}</p>
                  <p className="truncate text-xs text-gray-500">
                    {s.position}
                    {s.role === "owner" && !s.position.includes("เจ้าของ") && " · เจ้าของ"}
                    {branches.length > 0 && s.role !== "owner" && ` · ${branches.find((b) => b.id === s.branchId)?.name ?? "ส่วนกลาง"}`}
                    {s.teamId && ` · ${teams.find((t) => t.id === s.teamId)?.name ?? ""}`}
                  </p>
                  <p className="truncate text-[11px] text-gray-400">
                    {usernames[s.id] ? `ชื่อผู้ใช้: ${usernames[s.id]}` : usernames[s.id] === null ? "ยังไม่มีชื่อผู้ใช้" : ""}
                    {isLegacyUsername(usernames[s.id]) && <span className="ml-1 font-medium text-amber-600">· เปลี่ยนเป็นภาษาอังกฤษ</span>}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    onClick={() => setStaffModalMode({ edit: s })}
                    className="rounded-full p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
                    aria-label="แก้ไขพนักงาน"
                  >
                    <Pencil size={14} />
                  </button>
                  <button
                    onClick={() => handleDeleteStaff(s)}
                    className="rounded-full p-1.5 text-gray-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="ลบพนักงาน"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">วันหยุด / การลา</h2>
          <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-card">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
                  <th className="px-5 py-3 font-medium">พนักงาน</th>
                  <th className="px-5 py-3 font-medium">ช่วงวันที่</th>
                  <th className="px-5 py-3 font-medium">ประเภท</th>
                  <th className="px-5 py-3 font-medium">สถานะ</th>
                  <th className="px-5 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {shownLeave.map((leave) => (
                  <tr key={leave.id} className="hover:bg-gray-50/60">
                    <td className="px-5 py-3 font-medium text-gray-900">{staffName(leave.staffId)}</td>
                    <td className="px-5 py-3 text-gray-600">
                      {format(new Date(leave.dateFrom), "d MMM", { locale: th })}
                      {leave.dateFrom !== leave.dateTo &&
                        ` – ${format(new Date(leave.dateTo), "d MMM", { locale: th })}`}
                    </td>
                    <td className="px-5 py-3 text-gray-600">{LEAVE_TYPE_LABEL[leave.leaveType]}</td>
                    <td className="px-5 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-1 text-xs font-medium",
                          LEAVE_STATUS_STYLE[leave.status],
                        )}
                      >
                        {LEAVE_STATUS_LABEL[leave.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-right">
                      {leave.status === "pending" && (
                        <div className="flex justify-end gap-1">
                          <button
                            onClick={() => setLeaveStatus(leave.id, "approved")}
                            className="rounded-full p-1.5 text-emerald-500 hover:bg-emerald-50"
                            aria-label="อนุมัติ"
                          >
                            <CheckCircle2 size={16} />
                          </button>
                          <button
                            onClick={() => setLeaveStatus(leave.id, "rejected")}
                            className="rounded-full p-1.5 text-rose-500 hover:bg-rose-50"
                            aria-label="ไม่อนุมัติ"
                          >
                            <XCircle size={16} />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
                {shownLeave.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-6 text-center text-sm text-gray-400">
                      ยังไม่มีรายการลา
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">
            เงินเดือนประจำเดือน {format(new Date(), "MMMM yyyy", { locale: th })}
          </h2>
          <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-card">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
                  <th className="px-5 py-3 font-medium">พนักงาน</th>
                  <th className="px-5 py-3 font-medium">เงินเดือนพื้นฐาน</th>
                  <th className="px-5 py-3 font-medium">โบนัส</th>
                  <th className="px-5 py-3 font-medium">หัก</th>
                  <th className="px-5 py-3 font-medium">ยอดสุทธิ</th>
                  <th className="px-5 py-3 font-medium" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {shownPayroll.map((p) => {
                  const net = p.baseSalary + p.bonus - p.deductions;
                  return (
                    <tr key={p.id} className="hover:bg-gray-50/60">
                      <td className="px-5 py-3 font-medium text-gray-900">{staffName(p.staffId)}</td>
                      <td className="px-5 py-3 text-gray-600">{currency(p.baseSalary)}</td>
                      <td className="px-5 py-3">
                        <input
                          type="number"
                          min={0}
                          value={p.bonus}
                          onChange={(e) => updatePayroll(p.id, { bonus: Number(e.target.value) })}
                          className="w-24 rounded-lg border border-gray-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                        />
                      </td>
                      <td className="px-5 py-3">
                        <input
                          type="number"
                          min={0}
                          value={p.deductions}
                          onChange={(e) => updatePayroll(p.id, { deductions: Number(e.target.value) })}
                          className="w-24 rounded-lg border border-gray-200 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
                        />
                      </td>
                      <td className="px-5 py-3 font-semibold text-gray-900">{currency(net)}</td>
                      <td className="px-5 py-3 text-right">
                        <button
                          onClick={() => togglePaid(p.id)}
                          className={cn(
                            "rounded-full px-3 py-1.5 text-xs font-medium",
                            p.paidAt
                              ? "bg-emerald-100 text-emerald-700"
                              : "bg-gray-100 text-gray-600 hover:bg-gray-200",
                          )}
                        >
                          {p.paidAt ? "จ่ายแล้ว" : "ยังไม่จ่าย"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">พนักงานที่ปิดใช้งาน</h2>
          <Card className="space-y-2">
            {inactiveStaff.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-xl bg-gray-50 px-4 py-3">
                <StaffAvatar staff={s} className="h-9 w-9" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-gray-800">{s.name}</p>
                  <p className="truncate text-xs text-gray-400">{s.position}</p>
                </div>
                <button
                  onClick={() => handleReactivate(s)}
                  className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-white"
                >
                  <RotateCcw size={13} />
                  กู้คืน
                </button>
                <button
                  onClick={() => handlePermanentDelete(s)}
                  className="flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 size={13} />
                  ลบถาวร
                </button>
              </div>
            ))}
            {inactiveStaff.length === 0 && (
              <p className="py-6 text-center text-sm text-gray-400">ไม่มีพนักงานที่ปิดใช้งาน</p>
            )}
          </Card>
        </section>
          </>
        )}
      </div>

      {staffModalMode !== "closed" && (
        <StaffModal
          initial={staffModalMode === "create" ? undefined : staffModalMode.edit}
          initialUsername={staffModalMode === "create" ? undefined : usernames[staffModalMode.edit.id]}
          teams={teams}
          branches={branches}
          positions={positions}
          onCreateTeam={handleCreateTeam}
          onClose={() => setStaffModalMode("closed")}
          onSave={handleSaveStaff}
        />
      )}
    </>
  );
}
