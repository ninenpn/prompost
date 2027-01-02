"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { COLOR_STEMS, PALETTE } from "@/lib/colors";
import { ALL_PERMISSIONS, PERMISSION_KEYS, PERMISSION_LABELS, type Permissions } from "@/lib/permissions";
import type { Branch, Position, Staff, Team } from "@/lib/types";
import { normalizeUsername, passwordError, usernameError, USERNAME_HINT } from "@/lib/accountRules";

const AVATAR_COLORS = [
  "bg-orange-500",
  "bg-sky-500",
  "bg-emerald-500",
  "bg-violet-500",
  "bg-rose-500",
  "bg-amber-500",
];

export type StaffFormValues = Omit<Staff, "id" | "avatarColor">;
export type StaffLogin = { username?: string; password?: string };

export function StaffModal({
  initial,
  initialUsername,
  teams,
  branches,
  positions,
  onCreateTeam,
  onClose,
  onSave,
}: {
  initial?: Staff;
  initialUsername?: string | null;
  teams: Team[];
  branches: Branch[];
  positions: Position[];
  onCreateTeam: (name: string) => Promise<Team>;
  onClose: () => void;
  onSave: (values: StaffFormValues, avatarColor: string, login: StaffLogin) => void;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [position, setPosition] = useState(initial?.position ?? "");
  const [positionId, setPositionId] = useState(initial?.positionId ?? "");
  const [teamId, setTeamId] = useState(initial?.teamId ?? "");
  const [branchId, setBranchId] = useState(initial?.branchId ?? "");
  const [teamOptions, setTeamOptions] = useState(teams);
  const [newTeam, setNewTeam] = useState("");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [hireDate, setHireDate] = useState(initial?.hireDate ?? "");
  const [baseSalary, setBaseSalary] = useState(initial?.baseSalary ?? 0);
  const [permissions, setPermissions] = useState<Permissions>(
    initial?.permissions ?? { ...ALL_PERMISSIONS, accounting: false, documents: false, financialTotals: false, staffList: false, othersPayroll: false, mc: false, studio: false, recruit: false },
  );
  const [username, setUsername] = useState(initialUsername ?? "");
  const [password, setPassword] = useState("");
  const [color, setColor] = useState(
    initial?.avatarColor ?? AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)],
  );

  const isNew = !initial;
  const uname = normalizeUsername(username);
  const unameErr = uname ? usernameError(uname) : isNew ? "ต้องตั้งชื่อผู้ใช้" : null;
  const pwErr = password ? passwordError(password) : isNew ? "ต้องตั้งรหัสผ่าน" : null;
  const loginValid = !unameErr && !pwErr;
  const canSave =
    name.trim().length > 0 &&
    (positions.length > 0 ? positionId.length > 0 || position.trim().length > 0 : position.trim().length > 0) &&
    loginValid;

  async function addTeam() {
    const name = newTeam.trim();
    if (!name) return;
    try {
      const team = await onCreateTeam(name);
      setTeamOptions((prev) => [...prev, team]);
      setTeamId(team.id);
      setNewTeam("");
    } catch {
      window.alert("เพิ่มทีมไม่สำเร็จ ลองใหม่อีกครั้ง");
    }
  }

  function handleSave() {
    if (!canSave) return;
    const avatarColor = color;
    onSave(
      {
        name: name.trim(),
        position: positions.find((p) => p.id === positionId)?.name ?? position.trim(),
        positionId: positionId || undefined,
        teamId: teamId || undefined,
        branchId: initial?.role === "owner" ? undefined : branchId || undefined,
        phone,
        email,
        hireDate,
        baseSalary,
        role: initial?.role ?? "staff",
        permissions: initial?.role === "owner" ? ALL_PERMISSIONS : permissions,
      },
      avatarColor,
      {
        username: uname && uname !== (initialUsername ?? "") ? uname : undefined,
        password: password || undefined,
      },
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4"
    >
      <div
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">
            {initial ? "แก้ไขพนักงาน" : "เพิ่มพนักงาน"}
          </h3>
          <button onClick={onClose} className="rounded-full p-1 text-gray-400 hover:bg-gray-100">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[70vh] space-y-3 overflow-y-auto pr-1">
          <Field label="ชื่อพนักงาน">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
            />
          </Field>
          <Field label="ตำแหน่ง">
            {positions.length > 0 ? (
              <select
                value={positionId}
                onChange={(e) => {
                  setPositionId(e.target.value);
                  setPosition(positions.find((p) => p.id === e.target.value)?.name ?? "");
                }}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="">{position ? `${position} (ยังไม่อยู่ในรายการตำแหน่ง)` : "เลือกตำแหน่ง…"}</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                    {p.hideInternal ? " (ซ่อนข้อมูลภายใน)" : ""}
                  </option>
                ))}
              </select>
            ) : (
              <input
                value={position}
                onChange={(e) => setPosition(e.target.value)}
                placeholder="เช่น Video Editor (เพิ่มรายการตำแหน่งได้ที่ตั้งค่า → พนักงาน)"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            )}
          </Field>
          {branches.length > 0 && initial?.role !== "owner" && (
            <Field label="สาขา">
              <select
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              >
                <option value="">ส่วนกลาง — เห็นลูกค้าทุกสาขา</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} — เห็นเฉพาะลูกค้าสาขานี้
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field label="ทีม">
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
            >
              <option value="">ไม่ระบุทีม</option>
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <div className="mt-2 flex gap-2">
              <input
                value={newTeam}
                onChange={(e) => setNewTeam(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addTeam();
                  }
                }}
                placeholder="เพิ่มทีมใหม่ เช่น ทีม 4"
                className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
              <button
                type="button"
                onClick={addTeam}
                disabled={!newTeam.trim()}
                className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40"
              >
                เพิ่ม
              </button>
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="เบอร์โทร">
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
            <Field label="อีเมล">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="วันที่เริ่มงาน">
              <input
                type="date"
                value={hireDate}
                onChange={(e) => setHireDate(e.target.value)}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
            <Field label="เงินเดือนพื้นฐาน (บาท)">
              <input
                type="number"
                min={0}
                value={baseSalary}
                onChange={(e) => setBaseSalary(Number(e.target.value))}
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
          </div>

          <Field label="สีประจำตัว (ใช้แสดงในตารางงาน)">
            <div className="flex flex-wrap gap-2">
              {COLOR_STEMS.map((stem) => {
                const cls = `bg-${stem}-500`;
                return (
                  <button
                    key={stem}
                    type="button"
                    onClick={() => setColor(cls)}
                    aria-label={PALETTE[stem].label}
                    className={`h-7 w-7 rounded-full ${PALETTE[stem].solid} ${
                      color === cls ? "ring-2 ring-gray-900 ring-offset-2" : ""
                    }`}
                  />
                );
              })}
            </div>
          </Field>

          <div className="rounded-xl border border-gray-100 bg-gray-50 p-3 space-y-3">
            <Field label="ชื่อผู้ใช้ (ใช้เข้าระบบ)">
              <input
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="เช่น mew"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
            <p className={`text-xs ${username && unameErr ? "text-rose-600" : "text-gray-400"}`}>{username && unameErr ? unameErr : USERNAME_HINT}</p>
            <Field label={isNew ? "ตั้งรหัสผ่าน (อย่างน้อย 6 ตัว)" : "รีเซ็ตรหัสผ่าน (เว้นว่างถ้าไม่เปลี่ยน)"}>
              <input
                type="text"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                autoCapitalize="none"
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-300"
              />
            </Field>
            {password && pwErr && <p className="text-xs text-rose-600">{pwErr}</p>}

            <p className="text-xs font-medium text-gray-500">สิทธิ์การเข้าถึง</p>
            {initial?.role === "owner" ? (
              <p className="text-xs text-gray-400">เจ้าของมีสิทธิ์เข้าถึงทุกอย่างเสมอ</p>
            ) : (
              PERMISSION_KEYS.map((k) => (
                <label key={k} className="flex items-start gap-2 text-sm text-gray-700">
                  <input
                    type="checkbox"
                    checked={permissions[k]}
                    onChange={(e) => setPermissions((p) => ({ ...p, [k]: e.target.checked }))}
                    className="mt-0.5 h-4 w-4 rounded border-gray-300 text-brand-500 focus:ring-brand-300"
                  />
                  <span>
                    {PERMISSION_LABELS[k].label}
                    <span className="block text-xs text-gray-400">{PERMISSION_LABELS[k].hint}</span>
                  </span>
                </label>
              ))
            )}
            <p className="text-xs text-gray-400">
              การตั้งค่าพนักงาน (เพิ่ม/แก้ไข/ลบ) และตั้งค่าระบบ เป็นของเจ้าของเท่านั้น
            </p>
          </div>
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
            บันทึก
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-gray-500">{label}</span>
      {children}
    </label>
  );
}
