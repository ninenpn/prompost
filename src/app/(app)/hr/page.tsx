"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { th } from "date-fns/locale";
import { CalendarPlus } from "lucide-react";
import { Topbar } from "@/components/layout/Topbar";
import { Card } from "@/components/ui/Card";
import { LoadingView } from "@/components/ui/LoadingView";
import { StaffAvatar } from "@/components/ui/StaffAvatar";
import { LeaveModal, type LeaveFormValues } from "@/components/hr/LeaveModal";
import { PayoutButton } from "@/components/hr/PayoutButton";
import { useAuth } from "@/lib/auth/AuthContext";
import {
  createLeaveRequestRow,
  ensurePayrollEntriesForMonth,
  listLeaveRequests,
  listPayrollEntries,
  getOwnStaff,
  listStaff,
  listStaffWithPay,
  listTaskAssignments,
} from "@/lib/supabase/queries";
import type { LeaveRequest, LeaveStatus, PayrollEntry, Staff, Task } from "@/lib/types";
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

export default function MyStaffPage() {
  const auth = useAuth();
  const [me, setMe] = useState<Staff | null>(null);
  const [myLeave, setMyLeave] = useState<LeaveRequest[]>([]);
  const [myPayroll, setMyPayroll] = useState<PayrollEntry | null>(null);
  const [loading, setLoading] = useState(true);
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [team, setTeam] = useState<Staff[]>([]);
  const [allPayroll, setAllPayroll] = useState<PayrollEntry[]>([]);
  const [tasks, setTasks] = useState<Pick<Task, "id" | "assigneeId" | "status">[]>([]);

  useEffect(() => {
    async function load() {
      try {
        const [staffRows, self] = await Promise.all([auth.permissions.othersPayroll ? listStaffWithPay() : listStaff(), getOwnStaff(auth.staffId)]);
        setMe(self);
        if (auth.permissions.staffList || auth.permissions.othersPayroll) {
          setTeam(staffRows);
          setTasks(await listTaskAssignments());
        }

        if (self) {
          const [leaveRows] = await Promise.all([
            listLeaveRequests(),
            ensurePayrollEntriesForMonth(currentPeriodMonth, [self]),
          ]);
          setMyLeave(leaveRows.filter((l) => l.staffId === self.id));
          const payrollRows = await listPayrollEntries(currentPeriodMonth);
          setMyPayroll(payrollRows.find((p) => p.staffId === self.id) ?? null);
          if (auth.permissions.othersPayroll) {
            await ensurePayrollEntriesForMonth(currentPeriodMonth, staffRows);
            const everyone = await listPayrollEntries(currentPeriodMonth);
            setAllPayroll(everyone.filter((p) => staffRows.some((s) => s.id === p.staffId)));
          }
        }
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [auth.staffId, auth.permissions.staffList, auth.permissions.othersPayroll]);

  async function handleSaveLeave(values: LeaveFormValues) {
    const created = await createLeaveRequestRow(values);
    setMyLeave((prev) => [created, ...prev]);
    setLeaveModalOpen(false);
  }

  if (loading) {
    return (
      <>
        <Topbar title="ข้อมูลของฉัน / วันลา" subtitle="ข้อมูลส่วนตัวและวันลา · จัดการพนักงานที่ ตั้งค่า → พนักงาน" />
        <LoadingView />
      </>
    );
  }

  if (!me) {
    return (
      <>
        <Topbar title="ข้อมูลของฉัน / วันลา" subtitle="ข้อมูลส่วนตัวและวันลา · จัดการพนักงานที่ ตั้งค่า → พนักงาน" />
        <div className="flex-1 p-6">
          <p className="text-sm text-gray-400">ไม่พบข้อมูลพนักงานของบัญชีนี้</p>
        </div>
      </>
    );
  }

  return (
    <>
      <Topbar title="ข้อมูลของฉัน / วันลา" subtitle="ข้อมูลส่วนตัวและวันลา · จัดการพนักงานที่ ตั้งค่า → พนักงาน" />
      <div className="flex-1 space-y-6 p-6">
        <section>
          <h2 className="mb-3 text-sm font-semibold text-gray-700">ข้อมูลของฉัน</h2>
          <Card className="flex flex-col gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3">
              <StaffAvatar staff={me} className="h-14 w-14 text-lg" />
              <div>
                <p className="text-base font-semibold text-gray-900">{me.name}</p>
                <p className="text-sm text-gray-500">{me.position}</p>
              </div>
            </div>
            <div className="grid flex-1 grid-cols-2 gap-3 text-sm sm:pl-4">
              <div>
                <p className="text-xs text-gray-400">เบอร์โทร</p>
                <p className="text-gray-700">{me.phone || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">อีเมล</p>
                <p className="text-gray-700">{me.email || "—"}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">วันที่เริ่มงาน</p>
                <p className="text-gray-700">
                  {me.hireDate ? format(new Date(me.hireDate), "d MMM yyyy", { locale: th }) : "—"}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-400">เงินเดือนพื้นฐาน</p>
                <p className="text-gray-700">฿{currency(me.baseSalary ?? 0)}</p>
              </div>
            </div>
          </Card>
        </section>

        {myPayroll && (
          <section>
            <h2 className="mb-3 text-sm font-semibold text-gray-700">
              เงินเดือนประจำเดือน {format(new Date(), "MMMM yyyy", { locale: th })}
            </h2>
            <Card className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
              <div>
                <p className="text-xs text-gray-400">เงินเดือนพื้นฐาน</p>
                <p className="font-medium text-gray-800">฿{currency(myPayroll.baseSalary)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">โบนัส</p>
                <p className="font-medium text-gray-800">฿{currency(myPayroll.bonus)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">หัก</p>
                <p className="font-medium text-gray-800">฿{currency(myPayroll.deductions)}</p>
              </div>
              <div>
                <p className="text-xs text-gray-400">สถานะ</p>
                <span
                  className={cn(
                    "inline-block rounded-full px-2.5 py-1 text-xs font-medium",
                    myPayroll.paidAt
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-gray-100 text-gray-600",
                  )}
                >
                  {myPayroll.paidAt ? "จ่ายแล้ว" : "ยังไม่จ่าย"}
                </span>
              </div>
            </Card>
          </section>
        )}

        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700">วันหยุด / การลาของฉัน</h2>
            <button
              onClick={() => setLeaveModalOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 px-3.5 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              <CalendarPlus size={16} />
              แจ้งวันหยุด
            </button>
          </div>
          <div className="overflow-x-auto rounded-2xl border border-gray-100 bg-white shadow-card">
            <table className="w-full min-w-[520px] text-left text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-xs uppercase tracking-wide text-gray-400">
                  <th className="px-5 py-3 font-medium">ช่วงวันที่</th>
                  <th className="px-5 py-3 font-medium">ประเภท</th>
                  <th className="px-5 py-3 font-medium">หมายเหตุ</th>
                  <th className="px-5 py-3 font-medium">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50">
                {myLeave.map((leave) => (
                  <tr key={leave.id} className="hover:bg-gray-50/60">
                    <td className="px-5 py-3 font-medium text-gray-900">
                      {format(new Date(leave.dateFrom), "d MMM", { locale: th })}
                      {leave.dateFrom !== leave.dateTo &&
                        ` – ${format(new Date(leave.dateTo), "d MMM", { locale: th })}`}
                    </td>
                    <td className="px-5 py-3 text-gray-600">{LEAVE_TYPE_LABEL[leave.leaveType]}</td>
                    <td className="px-5 py-3 text-gray-500">{leave.note || "—"}</td>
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
                  </tr>
                ))}
                {myLeave.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-5 py-6 text-center text-sm text-gray-400">
                      ยังไม่มีรายการลา
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {auth.permissions.staffList && (
          <section>
            <h2 className="mb-3 text-sm font-semibold text-gray-700">ทีมงาน</h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {team.map((s) => {
                const assigned = tasks.filter((t) => t.assigneeId === s.id);
                const open = assigned.filter((t) => t.status !== "done" && t.status !== "waiting");
                return (
                  <Card key={s.id} className="flex items-center gap-3 !p-3">
                    <StaffAvatar staff={s} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{s.name}</p>
                      <p className="truncate text-xs text-gray-500">{s.position}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-sm font-semibold text-gray-900">{assigned.length} งาน</p>
                      <p className="text-xs text-gray-400">{open.length} ค้าง</p>
                    </div>
                  </Card>
                );
              })}
            </div>
          </section>
        )}

        {auth.permissions.othersPayroll && (
          <section>
            <h2 className="mb-3 text-sm font-semibold text-gray-700">เงินเดือนของทุกคน (เดือนนี้)</h2>
            <div className="divide-y divide-gray-50 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-card">
              {allPayroll.map((p) => {
                const s = team.find((x) => x.id === p.staffId);
                const net = p.baseSalary + p.bonus - p.deductions;
                return (
                  <div key={p.id} className="flex items-center gap-3 px-4 py-3">
                    {s && <StaffAvatar staff={s} className="h-9 w-9" />}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-gray-900">{s?.name ?? "—"}</p>
                      <p className="text-xs text-gray-400">
                        ฐาน ฿{currency(p.baseSalary)} · โบนัส ฿{currency(p.bonus)} · หัก ฿{currency(p.deductions)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-gray-900">฿{currency(net)}</p>
                      <p className={cn("text-xs", p.paidAt ? "text-emerald-600" : "text-gray-400")}>
                        {p.paidAt ? "จ่ายแล้ว" : "ยังไม่จ่าย"}
                      </p>
                    </div>
                    {s && <PayoutButton staff={s} />}
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>

      {leaveModalOpen && (
        <LeaveModal staff={[me]} onClose={() => setLeaveModalOpen(false)} onSave={handleSaveLeave} />
      )}
    </>
  );
}
