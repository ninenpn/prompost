import { createClient } from "./client";
import { cachedFetch, dedupe, memo } from "@/lib/offline/cache";
import { defaultStatusFor, setInternalClients } from "@/lib/workflow";
import { normalizePermissions } from "@/lib/permissions";
import { slugify } from "@/lib/slug";
import { calcQuotationTotals } from "@/lib/accounting";
import { DEFAULT_CONTRACT_TEMPLATE, DEFAULT_TEMPLATES, fillVariables, ourPartyName } from "@/lib/contractTemplate";
import type {
  Branch,
  McPack,
  McProfile,
  Position,
  Queue,
  Client,
  ClientNote,
  ClientPackage,
  Contract,
  ContractInstallment,
  ContractKind,
  ContractTerms,
  PaymentMode,
  ContractParty,
  ContractTemplate,
  Invoice,
  LeaveRequest,
  LeaveStatus,
  Package,
  PayrollEntry,
  Quotation,
  QuotationItem,
  Receipt,
  Staff,
  Team,
  Task,
  TaskSettings,
  TaskStatus,
  Transaction,
  RoundFile,
} from "../types";

// Thin data-access layer over the schema in supabase/migrations/0001_init.sql.
// Every function maps the DB's snake_case rows to this app's camelCase types,
// so nothing outside this file needs to know the column names changed.
// Wired into every page as of the 0002 migration (RLS policies for the
// no-auth-yet case). src/lib/mock-data.ts is kept only as sample data for
// scripts/seed.mjs and offline reference — no page imports it anymore.

const supabase = () => createClient();

// ── Clients ────────────────────────────────────────────────────────────
type ClientRow = {
  needs_4k?: boolean | null;
  id: string;
  name: string;
  contact_name: string | null;
  phone: string | null;
  color_tag: string;
  payment_status: Client["paymentStatus"];
  portal_token: string;
  name_en: string | null;
  billing_name: string | null;
  slug: string | null;
  portal_enabled: boolean;
  address: string | null;
  tax_id: string | null;
  entity_type: Client["entityType"];
  priority: number;
  brand_brief: string | null;
  brand_images: string[] | null;
  manager_id: string | null;
  category: string | null;
  parent_id: string | null;
  branch_id: string | null;
  lifecycle: NonNullable<Client["lifecycle"]> | null;
};

const CLIENT_COLUMNS =
  "id, name, contact_name, phone, color_tag, payment_status, portal_token, name_en, billing_name, slug, portal_enabled, address, tax_id, entity_type, priority, brand_brief, brand_images, manager_id, category, parent_id, branch_id, lifecycle, needs_4k";

const fromClientRow = (r: ClientRow): Client => ({
  id: r.id,
  name: r.name,
  contactName: r.contact_name ?? undefined,
  phone: r.phone ?? undefined,
  colorTag: r.color_tag,
  paymentStatus: r.payment_status,
  portalToken: r.portal_token,
  nameEn: r.name_en ?? undefined,
  billingName: r.billing_name ?? undefined,
  slug: r.slug ?? undefined,
  portalEnabled: r.portal_enabled ?? true,
  address: r.address ?? undefined,
  taxId: r.tax_id ?? undefined,
  entityType: r.entity_type ?? "company",
  priority: r.priority ?? 0,
  brandBrief: r.brand_brief ?? undefined,
  brandImages: r.brand_images ?? [],
  managerId: r.manager_id ?? undefined,
  category: r.category ?? "",
  parentId: r.parent_id ?? undefined,
  branchId: r.branch_id ?? undefined,
  lifecycle: r.lifecycle ?? "",
  needs4k: Boolean(r.needs_4k),
});

export async function listClients(): Promise<Client[]> {
  return cachedFetch("clients", async () => {
    const { data, error } = await supabase()
      .from("clients")
      .select(CLIENT_COLUMNS)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const list = (data as ClientRow[]).map(fromClientRow);
    setInternalClients(list.filter((c) => c.category).map((c) => c.id));
    return list;
  });
}

export async function getClient(id: string): Promise<Client | null> {
  const { data, error } = await supabase().from("clients").select(CLIENT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromClientRow(data as ClientRow) : null;
}

type ClientInput = Omit<Client, "id" | "portalToken" | "portalEnabled" | "slug">;

const clientPayload = (values: ClientInput) => ({
  name: values.name,
  name_en: values.nameEn || null,
  billing_name: values.billingName || null,
  contact_name: values.contactName,
  phone: values.phone,
  color_tag: values.colorTag,
  payment_status: values.paymentStatus,
  address: values.address,
  tax_id: values.taxId,
  entity_type: values.entityType,
  priority: values.priority,
  // only when the form sent them (the quick edit modal doesn't) — never reset by accident
  ...(values.category !== undefined ? { category: values.category } : {}),
  ...("parentId" in values ? { parent_id: values.parentId ?? null } : {}),
  ...("branchId" in values ? { branch_id: values.branchId ?? null } : {}),
  ...(values.lifecycle !== undefined ? { lifecycle: values.lifecycle } : {}),
  brand_brief: values.brandBrief || null,
  brand_images: values.brandImages,
  manager_id: values.managerId || null,
});

// slug comes from the English name; on a collision, add a numeric suffix.
async function pickSlug(nameEn: string | undefined, ownId?: string, startAt = 1): Promise<string | null> {
  const base = slugify(nameEn ?? "");
  if (!base) return null;
  for (let n = startAt; n < 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`;
    const { data } = await supabase().from("clients").select("id").eq("slug", candidate).maybeSingle();
    if (!data || data.id === ownId) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

// the link name may belong to a client this person can't see (another branch): try the next number
const slugTaken = (e: { code?: string; message?: string }) => e.code === "23505" && /slug/i.test(e.message ?? "");

export async function createClientRow(values: ClientInput): Promise<Client> {
  for (let tries = 1; ; tries++) {
    const slug = await pickSlug(values.nameEn, undefined, tries);
    const { data, error } = await supabase()
      .from("clients")
      .insert({ ...clientPayload(values), slug })
      .select(CLIENT_COLUMNS)
      .single();
    if (error && slugTaken(error) && tries < 20) continue;
    if (error) throw error;
    return fromClientRow(data as ClientRow);
  }
}

export async function updateClientRow(id: string, values: ClientInput): Promise<void> {
  for (let tries = 1; ; tries++) {
    const slug = await pickSlug(values.nameEn, id, tries);
    const { error } = await supabase()
      .from("clients")
      .update({ ...clientPayload(values), slug })
      .eq("id", id);
    if (error && slugTaken(error) && tries < 20) continue;
    if (error) throw error;
    return;
  }
}

// The clients list shows one status per client: it mirrors the client's NEWEST package round
// (the real status lives on each round). Editing it there edits that round.
export async function setClientPaymentStatus(id: string, status: Client["paymentStatus"]): Promise<void> {
  const { error } = await supabase().from("clients").update({ payment_status: status }).eq("id", id);
  if (error) throw error;
  const { data: round } = await supabase().from("client_packages").select("id").eq("client_id", id).order("assigned_at", { ascending: false }).limit(1).maybeSingle();
  if (round) {
    const { error: e2 } = await supabase().from("client_packages").update({ payment_status: status }).eq("id", round.id);
    if (e2) throw e2;
  }
}

async function syncClientPaymentStatus(clientId: string): Promise<void> {
  const { data: round } = await supabase().from("client_packages").select("payment_status").eq("client_id", clientId).order("assigned_at", { ascending: false }).limit(1).maybeSingle();
  if (!round) return;
  const { error } = await supabase().from("clients").update({ payment_status: round.payment_status }).eq("id", clientId);
  if (error) throw error;
}

export async function setRoundPaymentStatus(roundId: string, clientId: string, status: Client["paymentStatus"]): Promise<void> {
  const { error } = await supabase().from("client_packages").update({ payment_status: status }).eq("id", roundId);
  if (error) throw error;
  await syncClientPaymentStatus(clientId);
}

export async function setClientManager(id: string, managerId: string | null): Promise<void> {
  const { error } = await supabase().from("clients").update({ manager_id: managerId }).eq("id", id);
  if (error) throw error;
}

export async function setClientBranch(id: string, branchId: string | null): Promise<void> {
  const { error } = await supabase().from("clients").update({ branch_id: branchId }).eq("id", id);
  if (error) throw error;
}

export async function setClientLifecycle(id: string, lifecycle: NonNullable<Client["lifecycle"]>): Promise<void> {
  const { error } = await supabase().from("clients").update({ lifecycle }).eq("id", id);
  if (error) throw error;
}

// many clients at once, one request (the caller keeps the list short enough for a URL)
export async function setClientsGroup(ids: string[], patch: { lifecycle?: NonNullable<Client["lifecycle"]>; branchId?: string | null }): Promise<void> {
  if (!ids.length) return;
  const { error } = await supabase()
    .from("clients")
    .update({ ...(patch.lifecycle !== undefined ? { lifecycle: patch.lifecycle } : {}), ...(patch.branchId !== undefined ? { branch_id: patch.branchId } : {}) })
    .in("id", ids);
  if (error) throw error;
}

export async function setClientPhone(id: string, phone: string): Promise<void> {
  const { error } = await supabase().from("clients").update({ phone: phone || null }).eq("id", id);
  if (error) throw error;
}

export async function setClientPriority(id: string, priority: number): Promise<void> {
  const { error } = await supabase().from("clients").update({ priority }).eq("id", id);
  if (error) throw error;
}

export async function setClientPortalEnabled(id: string, enabled: boolean): Promise<void> {
  const { error } = await supabase().from("clients").update({ portal_enabled: enabled }).eq("id", id);
  if (error) throw error;
}

export async function deleteClientRow(id: string): Promise<void> {
  const { error } = await supabase().from("clients").delete().eq("id", id);
  if (error) throw error;
}

// ── Staff ──────────────────────────────────────────────────────────────
type StaffRow = {
  id: string;
  name: string;
  position: string | null;
  phone: string | null;
  email: string | null;
  hire_date: string | null;
  base_salary?: number;
  avatar_color: string;
  role: Staff["role"];
  can_view_accounting: boolean;
  permissions: Record<string, boolean> | null;
  photo_url: string | null;
  bank_name?: string | null;
  bank_account_no?: string | null;
  bank_account_name?: string | null;
  team_id: string | null;
  position_id: string | null;
  branch_id: string | null;
};

const STAFF_COLUMNS =
  "id, name, position, phone, email, hire_date, avatar_color, role, can_view_accounting, permissions, photo_url, team_id, position_id, branch_id";
// refused by the server unless you are the owner, have the payroll permission, or ask for yourself
const STAFF_PAY_COLUMNS: string = `${STAFF_COLUMNS}, base_salary, bank_name, bank_account_no, bank_account_name`;

const fromStaffRow = (r: StaffRow): Staff => ({
  id: r.id,
  name: r.name,
  position: r.position ?? "",
  phone: r.phone ?? undefined,
  email: r.email ?? undefined,
  hireDate: r.hire_date ?? undefined,
  baseSalary: r.base_salary,
  avatarColor: r.avatar_color,
  role: r.role,
  photoUrl: r.photo_url ?? undefined,
  permissions: normalizePermissions(r.permissions, r.can_view_accounting),
  bankName: r.bank_name ?? undefined,
  bankAccountNo: r.bank_account_no ?? undefined,
  bankAccountName: r.bank_account_name ?? undefined,
  teamId: r.team_id ?? undefined,
  positionId: r.position_id ?? undefined,
  branchId: r.branch_id ?? undefined,
});

// Everyone's name, position, photo … without salary or bank details.
export async function listStaff(): Promise<Staff[]> {
  // the offline copy used to hold everyone's salary and bank account: remove it from this device
  try {
    localStorage.removeItem("prompost:cache:staff");
  } catch {}
  return cachedFetch("staff-list", async () => {
    const { data, error } = await supabase()
      .from("staff")
      .select(STAFF_COLUMNS)
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data as StaffRow[]).map(fromStaffRow);
  });
}

// With salary and bank details, for the payroll screens. Never kept on the device.
export async function listStaffWithPay(): Promise<Staff[]> {
  const { data, error } = await supabase().from("staff").select(STAFF_PAY_COLUMNS).eq("is_active", true).order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as StaffRow[]).map(fromStaffRow);
}

// Your own record, salary and bank details included.
export async function getOwnStaff(id: string): Promise<Staff | null> {
  const { data, error } = await supabase().from("staff").select(STAFF_PAY_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromStaffRow(data as unknown as StaffRow) : null;
}

// Login (username / password) is set separately through /api/staff/accounts.
export async function createStaffRow(values: Omit<Staff, "id">): Promise<Staff> {
  const { data, error } = await supabase()
    .from("staff")
    .insert({
      name: values.name,
      position: values.position,
      phone: values.phone,
      email: values.email,
      hire_date: values.hireDate || null,
      base_salary: values.baseSalary ?? 0,
      avatar_color: values.avatarColor,
      role: values.role,
      can_view_accounting: values.permissions.accounting,
      permissions: values.permissions,
      team_id: values.teamId ?? null,
      position_id: values.positionId ?? null,
      branch_id: values.branchId ?? null,
    })
    .select(STAFF_PAY_COLUMNS)
    .single();
  if (error) throw error;
  return fromStaffRow(data as unknown as StaffRow);
}

export async function updateStaffRow(id: string, values: Omit<Staff, "id">): Promise<void> {
  const patch: Record<string, unknown> = {
    name: values.name,
    position: values.position,
    phone: values.phone,
    email: values.email,
    hire_date: values.hireDate || null,
    ...(values.baseSalary !== undefined ? { base_salary: values.baseSalary } : {}),
    avatar_color: values.avatarColor,
    role: values.role,
    can_view_accounting: values.permissions.accounting,
    permissions: values.permissions,
    team_id: values.teamId ?? null,
    position_id: values.positionId ?? null,
    branch_id: values.branchId ?? null,
  };
  const { error } = await supabase().from("staff").update(patch).eq("id", id);
  if (error) throw error;
}

// ── Branches ─────────────────────────────────────────────────────────────
export async function listBranches(): Promise<Branch[]> {
  return memo("branches", async () => {
    const { data, error } = await supabase().from("branches").select("id, name, sort_order").order("sort_order").order("created_at");
    if (error) throw error;
    return (data ?? []).map((r) => ({ id: r.id, name: r.name, sortOrder: r.sort_order }));
  });
}

export async function createBranch(name: string, sortOrder: number): Promise<Branch> {
  const { data, error } = await supabase().from("branches").insert({ name: name.trim(), sort_order: sortOrder }).select("id, name, sort_order").single();
  if (error) throw error;
  return { id: data.id, name: data.name, sortOrder: data.sort_order };
}

export async function renameBranch(id: string, name: string): Promise<void> {
  const { error } = await supabase().from("branches").update({ name: name.trim() }).eq("id", id);
  if (error) throw error;
}

export async function deleteBranch(id: string): Promise<void> {
  const { error } = await supabase().from("branches").delete().eq("id", id);
  if (error) throw error;
}

// ── Teams ────────────────────────────────────────────────────────────────
type TeamRow = { id: string; name: string; sort_order: number };
const fromTeamRow = (r: TeamRow): Team => ({ id: r.id, name: r.name, sortOrder: r.sort_order });

export async function listTeams(): Promise<Team[]> {
  return cachedFetch("teams", async () => {
    const { data, error } = await supabase().from("teams").select("id, name, sort_order").order("sort_order").order("created_at");
    if (error) throw error;
    return (data as TeamRow[]).map(fromTeamRow);
  });
}

export async function createTeam(name: string, sortOrder: number): Promise<Team> {
  const { data, error } = await supabase()
    .from("teams")
    .insert({ name: name.trim(), sort_order: sortOrder })
    .select("id, name, sort_order")
    .single();
  if (error) throw error;
  return fromTeamRow(data as TeamRow);
}

export async function renameTeam(id: string, name: string): Promise<void> {
  const { error } = await supabase().from("teams").update({ name: name.trim() }).eq("id", id);
  if (error) throw error;
}

// Members keep working — staff.team_id is set null by the FK.
export async function deleteTeam(id: string): Promise<void> {
  const { error } = await supabase().from("teams").delete().eq("id", id);
  if (error) throw error;
}

// Self-service — used by /profile, where a staff member edits only their
// own display name and photo, not the full admin staff record.
export async function updateOwnProfile(
  id: string,
  values: {
    name: string;
    photoUrl: string | null;
    bankName?: string | null;
    bankAccountNo?: string | null;
    bankAccountName?: string | null;
  },
): Promise<void> {
  const { error } = await supabase()
    .from("staff")
    .update({
      name: values.name,
      photo_url: values.photoUrl,
      // left out (changing only the photo) = keep the bank details as they are
      ...(values.bankName !== undefined ? { bank_name: values.bankName } : {}),
      ...(values.bankAccountNo !== undefined ? { bank_account_no: values.bankAccountNo } : {}),
      ...(values.bankAccountName !== undefined ? { bank_account_name: values.bankAccountName } : {}),
    })
    .eq("id", id);
  if (error) throw error;
}

// Soft delete — tasks/payroll/leave rows reference staff.id with no cascade,
// so a hard delete would fail once a staff member has any history. Matches
// listStaff()'s own `eq("is_active", true)` filter.
export async function deleteStaffRow(id: string): Promise<void> {
  const { error } = await supabase().from("staff").update({ is_active: false }).eq("id", id);
  if (error) throw error;
}

// ── Deactivated staff management (Settings page, owner only) ────────────
export async function listInactiveStaff(): Promise<Staff[]> {
  const { data, error } = await supabase()
    .from("staff")
    .select(STAFF_PAY_COLUMNS)
    .eq("is_active", false)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as unknown as StaffRow[]).map(fromStaffRow);
}

export async function reactivateStaffRow(id: string): Promise<void> {
  const { error } = await supabase().from("staff").update({ is_active: true }).eq("id", id);
  if (error) throw error;
}

// Purges the staff member's leave/payroll history and unassigns their
// tasks first, since those rows reference staff.id with no cascade —
// an explicit, owner-only action for cleaning up test/duplicate rows.
export async function permanentlyDeleteStaffRow(id: string): Promise<void> {
  const db = supabase();
  const [leaveRes, payrollRes, tasksRes] = await Promise.all([
    db.from("leave_requests").delete().eq("staff_id", id),
    db.from("payroll_entries").delete().eq("staff_id", id),
    db.from("tasks").update({ assignee_id: null }).eq("assignee_id", id),
  ]);
  if (leaveRes.error) throw leaveRes.error;
  if (payrollRes.error) throw payrollRes.error;
  if (tasksRes.error) throw tasksRes.error;

  const { error } = await db.from("staff").delete().eq("id", id);
  if (error) throw error;
}

// ── Tasks ──────────────────────────────────────────────────────────────
type TaskRow = {
  id: string;
  client_id: string;
  title: string;
  type: Task["type"];
  status: TaskStatus;
  assignee_id: string | null;
  scheduled_date: string;
  due_date: string;
  notes: string | null;
  footage_url: string | null;
  ref_link: string | null;
  content_category: Task["contentCategory"] | null;
  script_text: string | null;
  shots: string[] | null;
  equipment: string[] | null;
  post_date: string | null;
  post_by: "us" | "client" | null;
  final_url: string | null;
  cover_url: string | null;
  start_time: string | null;
  end_time: string | null;
  shot_by: string | null;
  shot_team_id: string | null;
  revision_count: number | null;
  revision_brief: string | null;
  queue_id: string | null;
  shoot_order: number | null;
  edit_date: string | null;
  editor_id: string | null;
  edit_difficulty?: number | null;
};

const TASK_COLUMNS =
  "id, client_id, title, type, status, assignee_id, scheduled_date, due_date, notes, footage_url, ref_link, content_category, script_text, shots, equipment, post_date, final_url, cover_url, start_time, end_time, shot_by, shot_team_id, revision_count, revision_brief, queue_id, shoot_order, edit_date, editor_id, edit_difficulty, post_by";

const fromTaskRow = (r: TaskRow): Task => ({
  id: r.id,
  clientId: r.client_id,
  title: r.title,
  type: r.type,
  status: r.status,
  assigneeId: r.assignee_id,
  scheduledDate: r.scheduled_date,
  dueDate: r.due_date,
  notes: r.notes ?? undefined,
  footageUrl: r.footage_url ?? undefined,
  refLink: r.ref_link ?? undefined,
  contentCategory: r.content_category ?? undefined,
  scriptText: r.script_text ?? undefined,
  shots: r.shots ?? [],
  equipment: r.equipment ?? [],
  postDate: r.post_date ?? undefined,
  postBy: r.post_by ?? "us",
  finalUrl: r.final_url ?? undefined,
  coverUrl: r.cover_url ?? undefined,
  startTime: r.start_time?.slice(0, 5) ?? undefined,
  endTime: r.end_time?.slice(0, 5) ?? undefined,
  shotById: r.shot_by,
  shotTeamId: r.shot_team_id,
  revisionCount: r.revision_count ?? 0,
  revisionBrief: r.revision_brief ?? undefined,
  queueId: r.queue_id,
  shootOrder: r.shoot_order,
  editDate: r.edit_date,
  editorId: r.editor_id,
  editDifficulty: r.edit_difficulty, // not returned at all for positions that must not see it
});

export async function listTasks(): Promise<Task[]> {
  return cachedFetch("tasks", async () => {
    const { data, error } = await supabase()
      .from("tasks")
      .select(TASK_COLUMNS)
      .order("scheduled_date", { ascending: true });
    if (error) throw error;
    return (data as TaskRow[]).map(fromTaskRow);
  });
}

// Every clip WITHOUT the heavy text fields (script, notes, shot list, equipment):
// about a quarter of the size of listTasks. For screens that only place clips
// on a calendar / board / count them — script fields come back empty.
const TASK_LITE_COLUMNS = TASK_COLUMNS.split(",")
  .map((c) => c.trim())
  .filter((c) => !["script_text", "notes", "shots", "equipment"].includes(c))
  .join(", ");
export async function listTasksLite(): Promise<Task[]> {
  return memo("listTasksLite", async () => {
    const withMark: string = `${TASK_LITE_COLUMNS}, has_script`;
    // the database hands back at most 1000 rows per request: read page by page, or the
    // newest clips (latest dates sort last) silently go missing once there are > 1000
    const PAGE = 1000;
    const readAll = async (cols: string) => {
      const rows: unknown[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase().from("tasks").select(cols).order("scheduled_date", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1);
        if (error) return { data: null, error };
        rows.push(...((data as unknown[]) ?? []));
        if (!data || data.length < PAGE) return { data: rows, error: null };
      }
    };
    let res: { data: unknown; error: unknown } = await readAll(withMark);
    if (res.error) res = await readAll(TASK_LITE_COLUMNS); // before migration 0051
    if (res.error) throw res.error;
    return (res.data as (TaskRow & { has_script?: boolean })[]).map((r) => ({
      ...fromTaskRow({ ...r, script_text: null, notes: null, shots: [], equipment: [] }),
      hasScript: r.has_script ?? undefined,
    }));
  });
}

// One client's clips only (the client page used to download every client's tasks).
export async function listTasksForClient(clientId: string): Promise<Task[]> {
  const { data, error } = await supabase().from("tasks").select(TASK_COLUMNS).eq("client_id", clientId).order("scheduled_date", { ascending: true });
  if (error) throw error;
  return (data as TaskRow[]).map(fromTaskRow);
}

export async function getTask(id: string): Promise<Task | null> {
  const { data, error } = await supabase().from("tasks").select(TASK_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromTaskRow(data as TaskRow) : null;
}

// Distinct shots/equipment values used across every task, for the tag
// inputs' "remember what was typed before" suggestions.
export async function listDistinctShotsAndEquipment(): Promise<{
  shots: string[];
  equipment: string[];
}> {
  const { data, error } = await supabase().from("tasks").select("shots, equipment");
  if (error) throw error;
  const shots = new Set<string>();
  const equipment = new Set<string>();
  for (const row of data as { shots: string[] | null; equipment: string[] | null }[]) {
    (row.shots ?? []).forEach((s) => shots.add(s));
    (row.equipment ?? []).forEach((e) => equipment.add(e));
  }
  return { shots: [...shots].sort(), equipment: [...equipment].sort() };
}

// Just the clips that are due soon and still the team's job (the bell's alerts) —
// the full task list carries every script and is close to 1 MB.
export async function listDueTasks(untilIso: string): Promise<Pick<Task, "id" | "title" | "clientId" | "assigneeId" | "editorId" | "type" | "status" | "dueDate">[]> {
  const { data, error } = await supabase()
    .from("tasks")
    .select("id, title, client_id, assignee_id, editor_id, type, status, due_date")
    .not("status", "in", "(done,waiting)")
    .not("type", "in", "(pending,approved,posted,rejected)")
    .lte("due_date", untilIso);
  if (error) throw error;
  return (data as { id: string; title: string; client_id: string; assignee_id: string | null; editor_id: string | null; type: Task["type"]; status: Task["status"]; due_date: string }[]).map((r) => ({
    id: r.id,
    title: r.title,
    clientId: r.client_id,
    assigneeId: r.assignee_id,
    editorId: r.editor_id,
    type: r.type,
    status: r.status,
    dueDate: r.due_date,
  }));
}

// Slim read for screens that only count tasks per person — the full list
// carries scripts and links and is close to 1 MB.
export async function listTaskAssignments(): Promise<Pick<Task, "id" | "assigneeId" | "status">[]> {
  const { data, error } = await supabase().from("tasks").select("id, assignee_id, status");
  if (error) throw error;
  return (data as { id: string; assignee_id: string | null; status: Task["status"] }[]).map((r) => ({
    id: r.id,
    assigneeId: r.assignee_id,
    status: r.status,
  }));
}

// Slim read for the clients list: which stage every clip is in, per client.
export async function listTaskStageRows(): Promise<{ clientId: string; type: string }[]> {
  // at most 1000 rows come back per request: read page by page
  const PAGE = 1000;
  const rows: { client_id: string; type: string }[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase().from("tasks").select("client_id, type").order("id").range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...((data ?? []) as typeof rows));
    if ((data ?? []).length < PAGE) break;
  }
  return rows.map((r) => ({ clientId: r.client_id, type: r.type }));
}

export async function createTaskRow(values: Omit<Task, "id">): Promise<Task> {
  const { data, error } = await supabase()
    .from("tasks")
    .insert({
      client_id: values.clientId,
      title: values.title,
      type: values.type,
      status: values.status,
      assignee_id: values.assigneeId,
      scheduled_date: values.scheduledDate,
      due_date: values.dueDate,
      notes: values.notes,
      footage_url: values.footageUrl,
      ref_link: values.refLink,
      content_category: values.contentCategory,
      script_text: values.scriptText,
      shots: values.shots ?? [],
      equipment: values.equipment ?? [],
      post_date: values.postDate || null,
      final_url: values.finalUrl,
      cover_url: values.coverUrl || null,
      start_time: values.startTime || null,
      end_time: values.endTime || null,
      shot_by: values.shotById ?? null,
      shot_team_id: values.shotTeamId ?? null,
    })
    .select(TASK_COLUMNS)
    .single();
  if (error) throw error;
  return fromTaskRow(data as TaskRow);
}

export async function updateTaskRow(id: string, values: Partial<Omit<Task, "id">>): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (values.clientId !== undefined) patch.client_id = values.clientId;
  if (values.title !== undefined) patch.title = values.title;
  if (values.type !== undefined) patch.type = values.type;
  if (values.status !== undefined) patch.status = values.status;
  if (values.assigneeId !== undefined) patch.assignee_id = values.assigneeId;
  if (values.scheduledDate !== undefined) patch.scheduled_date = values.scheduledDate;
  if (values.dueDate !== undefined) patch.due_date = values.dueDate;
  if (values.notes !== undefined) patch.notes = values.notes;
  if (values.footageUrl !== undefined) patch.footage_url = values.footageUrl;
  if (values.refLink !== undefined) patch.ref_link = values.refLink;
  if (values.contentCategory !== undefined) patch.content_category = values.contentCategory;
  if (values.scriptText !== undefined) patch.script_text = values.scriptText;
  if (values.shots !== undefined) patch.shots = values.shots;
  if (values.equipment !== undefined) patch.equipment = values.equipment;
  if (values.postDate !== undefined) patch.post_date = values.postDate || null;
  if (values.postBy !== undefined) patch.post_by = values.postBy;
  if (values.finalUrl !== undefined) patch.final_url = values.finalUrl;
  if (values.coverUrl !== undefined) patch.cover_url = values.coverUrl || null;
  if (values.startTime !== undefined) patch.start_time = values.startTime || null;
  if (values.endTime !== undefined) patch.end_time = values.endTime || null;
  if (values.editDate !== undefined) patch.edit_date = values.editDate || null;
  if (values.editorId !== undefined) patch.editor_id = values.editorId;
  if (values.editDifficulty !== undefined) patch.edit_difficulty = values.editDifficulty;
  if (values.revisionCount !== undefined) patch.revision_count = values.revisionCount;
  if (values.queueId !== undefined) patch.queue_id = values.queueId;
  if (values.shootOrder !== undefined) patch.shoot_order = values.shootOrder;
  if (values.shotById !== undefined) patch.shot_by = values.shotById;
  if (values.shotTeamId !== undefined) patch.shot_team_id = values.shotTeamId;
  patch.updated_at = new Date().toISOString();

  const { error } = await supabase().from("tasks").update(patch).eq("id", id);
  if (error) throw error;
}

export async function deleteTaskRow(id: string): Promise<void> {
  const { error } = await supabase().from("tasks").delete().eq("id", id);
  if (error) throw error;
}

// ── Leave requests ─────────────────────────────────────────────────────
type LeaveRow = {
  id: string;
  staff_id: string;
  date_from: string;
  date_to: string;
  leave_type: LeaveRequest["leaveType"];
  status: LeaveStatus;
  note: string | null;
};

const fromLeaveRow = (r: LeaveRow): LeaveRequest => ({
  id: r.id,
  staffId: r.staff_id,
  dateFrom: r.date_from,
  dateTo: r.date_to,
  leaveType: r.leave_type,
  status: r.status,
  note: r.note ?? undefined,
});

export async function listLeaveRequests(): Promise<LeaveRequest[]> {
  const { data, error } = await supabase()
    .from("leave_requests")
    .select("id, staff_id, date_from, date_to, leave_type, status, note")
    .order("date_from", { ascending: false });
  if (error) throw error;
  return (data as LeaveRow[]).map(fromLeaveRow);
}

export async function createLeaveRequestRow(
  values: Omit<LeaveRequest, "id" | "status">,
): Promise<LeaveRequest> {
  const { data, error } = await supabase()
    .from("leave_requests")
    .insert({
      staff_id: values.staffId,
      date_from: values.dateFrom,
      date_to: values.dateTo,
      leave_type: values.leaveType,
      note: values.note,
    })
    .select("id, staff_id, date_from, date_to, leave_type, status, note")
    .single();
  if (error) throw error;
  return fromLeaveRow(data as LeaveRow);
}

export async function updateLeaveStatus(id: string, status: LeaveStatus): Promise<void> {
  const { error } = await supabase().from("leave_requests").update({ status }).eq("id", id);
  if (error) throw error;
}

// ── Payroll ────────────────────────────────────────────────────────────
type PayrollRow = {
  id: string;
  staff_id: string;
  period_month: string;
  base_salary: number;
  bonus: number;
  deductions: number;
  paid_at: string | null;
};

const fromPayrollRow = (r: PayrollRow): PayrollEntry => ({
  id: r.id,
  staffId: r.staff_id,
  periodMonth: r.period_month,
  baseSalary: r.base_salary,
  bonus: r.bonus,
  deductions: r.deductions,
  paidAt: r.paid_at,
});

export async function listPayrollEntries(periodMonth: string): Promise<PayrollEntry[]> {
  const { data, error } = await supabase()
    .from("payroll_entries")
    .select("id, staff_id, period_month, base_salary, bonus, deductions, paid_at")
    .eq("period_month", periodMonth);
  if (error) throw error;
  return (data as PayrollRow[]).map(fromPayrollRow);
}

// Ensures every active staff member has a payroll row for the given month —
// call once per HR page load before listPayrollEntries().
export async function ensurePayrollEntriesForMonth(
  periodMonth: string,
  everyone: Staff[],
): Promise<void> {
  // someone loaded without their salary must never get a payroll row (or an update) of 0
  const staff = everyone.filter((s) => s.baseSalary !== undefined);
  if (!staff.length) return;
  const rows = staff.map((s) => ({
    staff_id: s.id,
    period_month: periodMonth,
    base_salary: s.baseSalary,
  }));
  const { error } = await supabase()
    .from("payroll_entries")
    .upsert(rows, { onConflict: "staff_id,period_month", ignoreDuplicates: true });
  if (error) throw error;

  // Entries are created once per month with the salary at that moment, so a
  // salary set or changed afterwards was never reflected. Unpaid rows follow
  // the staff member's current base salary; paid rows stay as they were paid.
  await Promise.all(
    staff.map((s) =>
      supabase()
        .from("payroll_entries")
        .update({ base_salary: s.baseSalary })
        .eq("staff_id", s.id)
        .eq("period_month", periodMonth)
        .is("paid_at", null),
    ),
  );
}

export async function updatePayrollEntry(
  id: string,
  patch: Partial<Pick<PayrollEntry, "bonus" | "deductions">>,
): Promise<void> {
  const { error } = await supabase().from("payroll_entries").update(patch).eq("id", id);
  if (error) throw error;
}

export async function togglePayrollPaid(id: string, paid: boolean): Promise<void> {
  const { error } = await supabase()
    .from("payroll_entries")
    .update({ paid_at: paid ? new Date().toISOString().slice(0, 10) : null })
    .eq("id", id);
  if (error) throw error;
}

// ── Quotations ─────────────────────────────────────────────────────────
type QuotationRow = {
  id: string;
  client_id: string;
  quote_no: string;
  items: QuotationItem[];
  vat_percent: number;
  wht_percent: number;
  status: Quotation["status"];
  created_at: string;
  valid_until: string | null;
  payment_note: string | null;
  notes: string | null;
  client_feedback: string | null;
  file_url: string | null;
  share_token: string;
  client_package_id: string | null;
};

const QUOTATION_COLUMNS =
  "id, client_id, quote_no, items, vat_percent, wht_percent, status, created_at, valid_until, payment_note, notes, client_feedback, file_url, share_token, client_package_id";

const fromQuotationRow = (r: QuotationRow): Quotation => ({
  id: r.id,
  clientId: r.client_id,
  quoteNo: r.quote_no,
  items: r.items,
  vatPercent: r.vat_percent,
  whtPercent: r.wht_percent,
  status: r.status,
  createdAt: r.created_at,
  validUntil: r.valid_until ?? undefined,
  paymentNote: r.payment_note ?? undefined,
  notes: r.notes ?? undefined,
  clientFeedback: r.client_feedback ?? undefined,
  fileUrl: r.file_url ?? undefined,
  shareToken: r.share_token,
  clientPackageId: r.client_package_id ?? undefined,
});

export function listQuotations(): Promise<Quotation[]> {
  return dedupe("listQuotations", listQuotationsRaw);
}

async function listQuotationsRaw(): Promise<Quotation[]> {
  const { data, error } = await supabase()
    .from("quotations")
    .select(QUOTATION_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as QuotationRow[]).map(fromQuotationRow);
}

export async function getQuotationByShareToken(token: string): Promise<Quotation | null> {
  const { data, error } = await supabase()
    .from("quotations")
    .select(QUOTATION_COLUMNS)
    .eq("share_token", token)
    .maybeSingle();
  if (error) throw error;
  return data ? fromQuotationRow(data as QuotationRow) : null;
}

// Doc numbers come from the next_doc_no() database function (an atomic
// per-year counter, never reused after a delete). If that migration hasn't
// been applied yet, fall back to the old count-based number so issuing a
// document never breaks.
async function nextDocNo(table: "quotations" | "receipts" | "invoices" | "contracts", prefix: string) {
  const { data, error: rpcError } = await supabase().rpc("next_doc_no", { p_kind: table, p_prefix: prefix });
  if (!rpcError && typeof data === "string") return data;

  const year = new Date().getFullYear() + 543;
  const { count, error } = await supabase()
    .from(table)
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return `${prefix}${year}-${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export async function createQuotationRow(values: {
  clientId: string;
  items: QuotationItem[];
  vatPercent: number;
  whtPercent: number;
  issuedAt?: string; // ISO timestamp for the header date — defaults to now
  validUntil?: string;
  paymentNote?: string;
  notes?: string;
  clientPackageId?: string | null; // undefined = the client's current round
}): Promise<Quotation> {
  const quoteNo = await nextDocNo("quotations", "QT");
  let roundId = values.clientPackageId;
  if (roundId === undefined) {
    const { data: round } = await supabase().from("client_packages").select("id").eq("client_id", values.clientId).order("assigned_at", { ascending: false }).limit(1).maybeSingle();
    roundId = round?.id ?? null;
  }
  const { data, error } = await supabase()
    .from("quotations")
    .insert({
      client_id: values.clientId,
      quote_no: quoteNo,
      items: values.items,
      vat_percent: values.vatPercent,
      wht_percent: values.whtPercent,
      valid_until: values.validUntil || null,
      payment_note: values.paymentNote,
      notes: values.notes,
      client_package_id: roundId,
      ...(values.issuedAt ? { created_at: values.issuedAt } : {}),
    })
    .select(QUOTATION_COLUMNS)
    .single();
  if (error) throw error;
  return fromQuotationRow(data as QuotationRow);
}

// An old quotation made elsewhere: the file is the document; one summary
// item carries the amount so list totals still work.
export async function createUploadedQuotationRow(values: {
  clientId: string;
  quoteNo: string;
  issuedAt: string;
  amount: number;
  fileUrl: string;
}): Promise<Quotation> {
  const { data, error } = await supabase()
    .from("quotations")
    .insert({
      client_id: values.clientId,
      quote_no: values.quoteNo,
      items: [{ description: "ใบเสนอราคา (ไฟล์เดิม)", qty: 1, unitPrice: values.amount }],
      vat_percent: 0,
      wht_percent: 0,
      status: "sent",
      file_url: values.fileUrl,
      created_at: values.issuedAt,
    })
    .select(QUOTATION_COLUMNS)
    .single();
  if (error) throw error;
  return fromQuotationRow(data as QuotationRow);
}

export async function updateQuotationRow(
  id: string,
  values: {
    quoteNo: string;
    clientId: string;
    items: QuotationItem[];
    vatPercent: number;
    whtPercent: number;
    issuedAt?: string;
    validUntil?: string;
    paymentNote?: string;
    notes?: string;
  },
): Promise<void> {
  const { error } = await supabase()
    .from("quotations")
    .update({
      quote_no: values.quoteNo,
      ...(values.issuedAt ? { created_at: values.issuedAt } : {}),
      client_id: values.clientId,
      items: values.items,
      vat_percent: values.vatPercent,
      wht_percent: values.whtPercent,
      valid_until: values.validUntil || null,
      payment_note: values.paymentNote ?? null,
      notes: values.notes ?? null,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function updateQuotationStatus(id: string, status: Quotation["status"]): Promise<void> {
  const { error } = await supabase().from("quotations").update({ status }).eq("id", id);
  if (error) throw error;
}

export async function deleteQuotationRow(id: string): Promise<void> {
  const { error } = await supabase().from("quotations").delete().eq("id", id);
  if (error) throw error;
}

// ── Receipts ───────────────────────────────────────────────────────────
type ReceiptRow = {
  id: string;
  client_id: string;
  receipt_no: string;
  amount: number;
  created_at: string;
  notes: string | null;
  invoice_id: string | null;
  client_package_id: string | null;
  description: string | null;
  share_token: string;
};

const RECEIPT_COLUMNS = "id, client_id, receipt_no, amount, created_at, notes, invoice_id, client_package_id, description, share_token";

const fromReceiptRow = (r: ReceiptRow): Receipt => ({
  id: r.id,
  clientId: r.client_id,
  receiptNo: r.receipt_no,
  amount: r.amount,
  createdAt: r.created_at,
  notes: r.notes ?? undefined,
  invoiceId: r.invoice_id ?? undefined,
  clientPackageId: r.client_package_id ?? undefined,
  description: r.description ?? undefined,
  shareToken: r.share_token,
});

export function listReceipts(): Promise<Receipt[]> {
  return dedupe("listReceipts", listReceiptsRaw);
}

async function listReceiptsRaw(): Promise<Receipt[]> {
  const { data, error } = await supabase()
    .from("receipts")
    .select(RECEIPT_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ReceiptRow[]).map(fromReceiptRow);
}

export async function getReceiptByShareToken(token: string): Promise<Receipt | null> {
  const { data, error } = await supabase()
    .from("receipts")
    .select(RECEIPT_COLUMNS)
    .eq("share_token", token)
    .maybeSingle();
  if (error) throw error;
  return data ? fromReceiptRow(data as ReceiptRow) : null;
}

export async function createReceiptRow(values: {
  clientId: string;
  amount: number;
  notes?: string;
  issuedAt?: string; // ISO date the receipt is dated — defaults to now
  invoiceId?: string;
  clientPackageId?: string;
  description?: string;
  // Issue the receipt for an income entry that already exists in the books:
  // link it instead of creating a second (duplicate) income row.
  transactionId?: string;
}): Promise<Receipt> {
  const receiptNo = await nextDocNo("receipts", "RC");
  const { data, error } = await supabase()
    .from("receipts")
    .insert({
      client_id: values.clientId,
      receipt_no: receiptNo,
      amount: values.amount,
      notes: values.notes,
      invoice_id: values.invoiceId ?? null,
      client_package_id: values.clientPackageId ?? null,
      description: values.description || null,
      ...(values.issuedAt ? { created_at: values.issuedAt } : {}),
    })
    .select(RECEIPT_COLUMNS)
    .single();
  if (error) throw error;
  const receipt = fromReceiptRow(data as ReceiptRow);

  // The books: a receipt is income. Deleting the receipt removes this row
  // (transactions.receipt_id cascades).
  const { data: client } = await supabase().from("clients").select("name").eq("id", values.clientId).maybeSingle();
  const txDescription = `ใบเสร็จ ${receipt.receiptNo}${client ? ` — ${client.name}` : ""}${values.description ? ` · ${values.description}` : ""}`;
  if (values.transactionId) {
    const { error: linkError } = await supabase()
      .from("transactions")
      .update({ receipt_id: receipt.id, description: txDescription, client_id: values.clientId })
      .eq("id", values.transactionId);
    if (linkError) throw linkError;
  } else {
    const { error: txError } = await supabase().from("transactions").insert({
      type: "income",
      category: "รับชำระค่างาน",
      amount: values.amount,
      description: txDescription,
      occurred_at: (values.issuedAt ?? new Date().toISOString()).slice(0, 10),
      receipt_id: receipt.id,
      client_id: values.clientId,
    });
    if (txError) throw txError;
  }

  // Settling an invoice in full marks it paid.
  if (values.invoiceId) {
    const { data: inv } = await supabase()
      .from("invoices")
      .select("items, vat_percent, wht_percent")
      .eq("id", values.invoiceId)
      .maybeSingle();
    if (inv) {
      const total = calcQuotationTotals(inv.items as QuotationItem[], inv.vat_percent, inv.wht_percent).total;
      if (values.amount >= total) await updateInvoiceStatus(values.invoiceId, "paid");
    }
  }
  return receipt;
}

export async function deleteReceiptRow(id: string): Promise<void> {
  const { error } = await supabase().from("receipts").delete().eq("id", id);
  if (error) throw error;
}

// ── Invoices ───────────────────────────────────────────────────────────
type InvoiceRow = {
  id: string;
  client_id: string;
  invoice_no: string;
  items: QuotationItem[];
  vat_percent: number;
  wht_percent: number;
  status: Invoice["status"];
  created_at: string;
  due_date: string | null;
  payment_note: string | null;
  notes: string | null;
  share_token: string;
  client_package_id: string | null;
};

const INVOICE_COLUMNS =
  "id, client_id, invoice_no, items, vat_percent, wht_percent, status, created_at, due_date, payment_note, notes, share_token, client_package_id";

const fromInvoiceRow = (r: InvoiceRow): Invoice => ({
  id: r.id,
  clientId: r.client_id,
  invoiceNo: r.invoice_no,
  items: r.items,
  vatPercent: r.vat_percent,
  whtPercent: r.wht_percent,
  status: r.status,
  createdAt: r.created_at,
  dueDate: r.due_date ?? undefined,
  paymentNote: r.payment_note ?? undefined,
  notes: r.notes ?? undefined,
  shareToken: r.share_token,
  clientPackageId: r.client_package_id,
});

export function listInvoices(): Promise<Invoice[]> {
  return dedupe("listInvoices", listInvoicesRaw);
}

async function listInvoicesRaw(): Promise<Invoice[]> {
  const { data, error } = await supabase()
    .from("invoices")
    .select(INVOICE_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as InvoiceRow[]).map(fromInvoiceRow);
}

export async function createInvoiceRow(values: {
  clientId: string;
  items: QuotationItem[];
  vatPercent: number;
  whtPercent: number;
  issuedAt?: string;
  dueDate?: string;
  paymentNote?: string;
  notes?: string;
  clientPackageId?: string | null;
}): Promise<Invoice> {
  const invoiceNo = await nextDocNo("invoices", "IV");
  const { data, error } = await supabase()
    .from("invoices")
    .insert({
      client_id: values.clientId,
      invoice_no: invoiceNo,
      items: values.items,
      vat_percent: values.vatPercent,
      wht_percent: values.whtPercent,
      due_date: values.dueDate || null,
      payment_note: values.paymentNote,
      notes: values.notes,
      client_package_id: values.clientPackageId ?? null,
      ...(values.issuedAt ? { created_at: values.issuedAt } : {}),
    })
    .select(INVOICE_COLUMNS)
    .single();
  if (error) throw error;
  return fromInvoiceRow(data as InvoiceRow);
}

export async function updateInvoiceDate(id: string, issuedAt: string): Promise<void> {
  const { error } = await supabase().from("invoices").update({ created_at: issuedAt }).eq("id", id);
  if (error) throw error;
}

// Edit an issued receipt, and keep the income entry in the books that points
// at it (transactions.receipt_id) in step.
export async function updateReceiptRow(
  id: string,
  values: { issuedAt: string; amount: number; description?: string; notes?: string },
): Promise<void> {
  const db = supabase();
  const { data, error } = await db
    .from("receipts")
    .update({
      created_at: values.issuedAt,
      amount: values.amount,
      description: values.description || null,
      notes: values.notes || null,
    })
    .eq("id", id)
    .select("receipt_no, client_id")
    .single();
  if (error) throw error;
  const { data: client } = await db.from("clients").select("name").eq("id", data.client_id).maybeSingle();
  const { error: txError } = await db
    .from("transactions")
    .update({
      amount: values.amount,
      occurred_at: values.issuedAt.slice(0, 10),
      description: `ใบเสร็จ ${data.receipt_no}${client ? ` — ${client.name}` : ""}${values.description ? ` · ${values.description}` : ""}`,
    })
    .eq("receipt_id", id);
  if (txError) throw txError;
}

export async function updateInvoiceStatus(id: string, status: Invoice["status"]): Promise<void> {
  const { error } = await supabase().from("invoices").update({ status }).eq("id", id);
  if (error) throw error;
}

// ── Files filed under a package round (PO, slips, signed quotes sent by the client) ──
type RoundFileRow = { id: string; client_id: string; client_package_id: string; name: string; path: string; content_type: string | null; size_bytes: number | null; created_at: string };
const ROUND_FILE_COLUMNS = "id, client_id, client_package_id, name, path, content_type, size_bytes, created_at";
const fromRoundFileRow = (r: RoundFileRow): RoundFile => ({
  id: r.id,
  clientId: r.client_id,
  clientPackageId: r.client_package_id,
  name: r.name,
  path: r.path,
  contentType: r.content_type ?? undefined,
  sizeBytes: r.size_bytes ?? undefined,
  createdAt: r.created_at,
});

export async function listRoundFiles(clientId: string): Promise<RoundFile[]> {
  const { data, error } = await supabase().from("round_files").select(ROUND_FILE_COLUMNS).eq("client_id", clientId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as RoundFileRow[]).map(fromRoundFileRow);
}

// Straight into the PRIVATE bucket through a signed upload URL, then one row that files it
// under the round. Opening it later goes through /api/round-files (staff only).
export async function addRoundFile(clientId: string, clientPackageId: string, file: File): Promise<RoundFile> {
  const ext = file.name.includes(".") ? (file.name.split(".").pop() ?? "bin") : "bin";
  const res = await fetch("/api/storage/sign", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ bucket: "round-files", ext }) });
  if (!res.ok) throw new Error(`ขอลิงก์อัปโหลดไม่สำเร็จ (${res.status})`);
  const { path, token } = (await res.json()) as { path: string; token: string };
  const up = await supabase().storage.from("round-files").uploadToSignedUrl(path, token, file, { contentType: file.type || undefined });
  if (up.error) throw up.error;
  const { data, error } = await supabase()
    .from("round_files")
    .insert({ client_id: clientId, client_package_id: clientPackageId, name: file.name.slice(0, 200), path, content_type: file.type || null, size_bytes: file.size })
    .select(ROUND_FILE_COLUMNS)
    .single();
  if (error) throw error;
  return fromRoundFileRow(data as RoundFileRow);
}

export async function deleteRoundFile(id: string): Promise<void> {
  const res = await fetch(`/api/round-files?id=${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error ?? "ลบไฟล์ไม่สำเร็จ");
}

export async function deleteInvoiceRow(id: string): Promise<void> {
  const { error } = await supabase().from("invoices").delete().eq("id", id);
  if (error) throw error;
}

// ── Agency settings (single row — the "seller" info on printed docs) ────
type AgencySettingsRow = {
  name: string | null;
  address: string | null;
  phone: string | null;
  tax_id: string | null;
  bank_info: string | null;
  signature_url: string | null;
  business_type?: string | null;
  owner_name?: string | null;
};

export async function getAgencySettings() {
  const { data, error } = await supabase()
    .from("agency_settings")
    .select("name, address, phone, tax_id, bank_info, signature_url, business_type, owner_name")
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  const r = data as AgencySettingsRow | null;
  return {
    name: r?.name ?? "",
    address: r?.address ?? "",
    phone: r?.phone ?? "",
    taxId: r?.tax_id ?? "",
    bankInfo: r?.bank_info ?? "",
    signatureUrl: r?.signature_url ?? undefined,
    businessType: (r?.business_type === "company" ? "company" : "individual") as "individual" | "company",
    ownerName: r?.owner_name ?? "",
  };
}

export async function saveAgencySettings(values: {
  name: string;
  address: string;
  phone: string;
  taxId: string;
  bankInfo: string;
  signatureUrl?: string;
  businessType?: "individual" | "company";
  ownerName?: string;
}): Promise<void> {
  const { error } = await supabase()
    .from("agency_settings")
    .upsert({
      id: true,
      name: values.name,
      address: values.address,
      phone: values.phone,
      tax_id: values.taxId,
      bank_info: values.bankInfo,
      signature_url: values.signatureUrl || null,
      business_type: values.businessType ?? "individual",
      owner_name: values.ownerName?.trim() || null,
    });
  if (error) throw error;
}

// ── Transactions ───────────────────────────────────────────────────────
type TransactionRow = {
  id: string;
  type: Transaction["type"];
  category: string;
  amount: number;
  description: string | null;
  slip_url: string | null;
  occurred_at: string;
  occurred_time: string | null;
  receipt_id: string | null;
  client_id: string | null;
};

const fromTransactionRow = (r: TransactionRow): Transaction => ({
  id: r.id,
  type: r.type,
  category: r.category,
  amount: r.amount,
  description: r.description ?? undefined,
  slipUrl: r.slip_url ?? undefined,
  occurredAt: r.occurred_at,
  occurredTime: r.occurred_time?.slice(0, 5) ?? undefined,
  receiptId: r.receipt_id ?? undefined,
  clientId: r.client_id ?? undefined,
});

export function listTransactions(): Promise<Transaction[]> {
  return dedupe("listTransactions", listTransactionsRaw);
}

async function listTransactionsRaw(): Promise<Transaction[]> {
  const { data, error } = await supabase()
    .from("transactions")
    .select("id, type, category, amount, description, slip_url, occurred_at, occurred_time, receipt_id, client_id")
    .order("occurred_at", { ascending: false });
  if (error) throw error;
  return (data as TransactionRow[]).map(fromTransactionRow);
}

export async function createTransactionRow(
  values: Omit<Transaction, "id">,
): Promise<Transaction> {
  const { data, error } = await supabase()
    .from("transactions")
    .insert({
      type: values.type,
      category: values.category,
      amount: values.amount,
      description: values.description,
      slip_url: values.slipUrl,
      occurred_at: values.occurredAt,
      occurred_time: values.occurredTime || null,
      client_id: values.clientId ?? null,
    })
    .select("id, type, category, amount, description, slip_url, occurred_at, occurred_time, receipt_id, client_id")
    .single();
  if (error) throw error;
  return fromTransactionRow(data as TransactionRow);
}

export async function updateTransactionRow(
  id: string,
  values: Omit<Transaction, "id">,
): Promise<void> {
  const { error } = await supabase()
    .from("transactions")
    .update({
      type: values.type,
      category: values.category,
      amount: values.amount,
      description: values.description,
      slip_url: values.slipUrl,
      occurred_at: values.occurredAt,
      occurred_time: values.occurredTime || null,
      client_id: values.clientId ?? null,
    })
    .eq("id", id);
  if (error) throw error;
}

// Uploads go straight to Supabase Storage with a one-shot signed URL issued
// by /api/storage/sign (login-checked). Object names are random, so the
// public URL is unguessable.
async function uploadViaSignedUrl(bucket: "slips" | "client-brand" | "footage" | "shop-products", file: File): Promise<string> {
  const ext = file.name.includes(".") ? file.name.split(".").pop() : "bin";
  const res = await fetch("/api/storage/sign", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ bucket, ext }),
  });
  if (!res.ok) throw new Error(`ขอลิงก์อัปโหลดไม่สำเร็จ (${res.status})`);
  const { path, token } = (await res.json()) as { path: string; token: string };
  const { error } = await supabase().storage.from(bucket).uploadToSignedUrl(path, token, file, {
    contentType: file.type || undefined,
  });
  if (error) throw error;
  return supabase().storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

// Raw footage straight into storage (the file never passes through the server).
export async function uploadFootage(file: File): Promise<string> {
  return uploadViaSignedUrl("footage", file);
}

// Pictures attached to conversation notes
export async function uploadNoteImage(file: File): Promise<string> {
  return uploadViaSignedUrl("client-brand", file);
}

// Product pictures for the gift shop (public bucket)
export async function uploadShopImage(file: File): Promise<string> {
  return uploadViaSignedUrl("shop-products", file);
}

// Transaction slips: private bucket, the returned address only opens through /api/slips (lib/slip.ts).
export async function uploadSlip(file: File): Promise<string> {
  return uploadViaSignedUrl("slips", file);
}

export async function uploadTaskCover(file: File): Promise<string> {
  return uploadClientBrandImage(file);
}

export async function uploadClientBrandImage(file: File): Promise<string> {
  return uploadViaSignedUrl("client-brand", file);
}

export async function setClientBrandImages(id: string, images: string[]): Promise<void> {
  const { error } = await supabase().from("clients").update({ brand_images: images }).eq("id", id);
  if (error) throw error;
}

export async function deleteTransactionRow(id: string): Promise<void> {
  const { error } = await supabase().from("transactions").delete().eq("id", id);
  if (error) throw error;
}

// ── Packages ───────────────────────────────────────────────────────────
type PackageRow = {
  id: string;
  name: string;
  description: string | null;
  price: number;
  start_date: string | null;
  end_date: string | null;
  clip_count: number;
};

const PACKAGE_COLUMNS = "id, name, description, price, start_date, end_date, clip_count";

const fromPackageRow = (r: PackageRow): Package => ({
  id: r.id,
  name: r.name,
  description: r.description ?? undefined,
  price: r.price,
  startDate: r.start_date ?? undefined,
  endDate: r.end_date ?? undefined,
  clipCount: r.clip_count,
});

export function listPackages(): Promise<Package[]> {
  return dedupe("listPackages", listPackagesRaw);
}

async function listPackagesRaw(): Promise<Package[]> {
  const { data, error } = await supabase()
    .from("packages")
    .select(PACKAGE_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as PackageRow[]).map(fromPackageRow);
}

export async function createPackageRow(values: Omit<Package, "id">): Promise<Package> {
  const { data, error } = await supabase()
    .from("packages")
    .insert({
      name: values.name,
      description: values.description,
      price: values.price,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      clip_count: values.clipCount,
    })
    .select(PACKAGE_COLUMNS)
    .single();
  if (error) throw error;
  return fromPackageRow(data as PackageRow);
}

export async function updatePackageRow(id: string, values: Omit<Package, "id">): Promise<void> {
  const { error } = await supabase()
    .from("packages")
    .update({
      name: values.name,
      description: values.description,
      price: values.price,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      clip_count: values.clipCount,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function deletePackageRow(id: string): Promise<void> {
  const { error } = await supabase().from("packages").delete().eq("id", id);
  if (error) throw error;
}

// ── Client ↔ Package assignments ──────────────────────────────────────
type ClientPackageRow = {
  id: string;
  client_id: string;
  package_id: string;
  assigned_at: string;
  amount: number;
  payment_status: Client["paymentStatus"];
};

const fromClientPackageRow = (r: ClientPackageRow): ClientPackage => ({
  id: r.id,
  clientId: r.client_id,
  packageId: r.package_id,
  assignedAt: r.assigned_at,
  amount: r.amount,
  paymentStatus: r.payment_status,
});

export function listClientPackages(): Promise<ClientPackage[]> {
  return dedupe("listClientPackages", listClientPackagesRaw);
}

async function listClientPackagesRaw(): Promise<ClientPackage[]> {
  const { data, error } = await supabase()
    .from("client_packages")
    .select("id, client_id, package_id, assigned_at, amount, payment_status")
    .order("assigned_at", { ascending: false });
  if (error) throw error;
  return (data as ClientPackageRow[]).map(fromClientPackageRow);
}

// Latest client_packages row per client = the current "billing round".
export async function listCurrentClientRounds(): Promise<Record<string, ClientPackage>> {
  const all = await listClientPackages();
  const out: Record<string, ClientPackage> = {};
  for (const cp of all) {
    if (!out[cp.clientId]) out[cp.clientId] = cp; // already sorted newest-first
  }
  return out;
}

// Record a payment against a billing round: a receipt linked to that round
// (feeds the books automatically, same as any other receipt).
export async function recordRoundPayment(values: {
  clientId: string;
  clientPackageId: string;
  amount: number;
  notes?: string;
}): Promise<Receipt> {
  return createReceiptRow({
    clientId: values.clientId,
    amount: values.amount,
    notes: values.notes,
    clientPackageId: values.clientPackageId,
  });
}

// Assigning a package starts a new billing round for the client (amount
// snapshots the package's current price, so a later price change doesn't
// retroactively change what this round billed) and auto-issues a quotation
// for it. Clips/tasks are added by hand — nothing is created automatically.
export async function assignPackageToClient(clientId: string, packageId: string): Promise<ClientPackage> {
  const db = supabase();
  const { data: pkg } = await db.from("packages").select("name, price").eq("id", packageId).single();
  if (!pkg) throw new Error("ไม่พบแพ็คเกจนี้");

  const { data, error } = await db
    .from("client_packages")
    .insert({ client_id: clientId, package_id: packageId, amount: pkg.price })
    .select("id, client_id, package_id, assigned_at, amount, payment_status")
    .single();
  if (error) throw error;

  // a new package means the client is running again, whatever was set by hand before
  const { error: e2 } = await db.from("clients").update({ lifecycle: "" }).eq("id", clientId);
  if (e2) console.error(e2);

  // no quotation is made here: the team creates each document from the package card
  await syncClientPaymentStatus(clientId);
  return fromClientPackageRow(data as ClientPackageRow);
}

export async function unassignClientPackage(id: string): Promise<void> {
  const { data: row } = await supabase().from("client_packages").select("client_id").eq("id", id).maybeSingle();
  const { error } = await supabase().from("client_packages").delete().eq("id", id);
  if (error) throw error;
  if (row) await syncClientPaymentStatus(row.client_id);
}

// ── Client call/contact log ───────────────────────────────────────────
type ClientNoteRow = {
  id: string;
  client_id: string;
  note: string;
  note_date: string;
  created_at: string;
  deleted_at: string | null;
  talked_by: string | null;
  images: string[] | null;
};

const CLIENT_NOTE_COLUMNS = "id, client_id, note, note_date, created_at, deleted_at, talked_by, images";

const fromClientNoteRow = (r: ClientNoteRow): ClientNote => ({
  id: r.id,
  clientId: r.client_id,
  note: r.note,
  noteDate: r.note_date,
  createdAt: r.created_at,
  deletedAt: r.deleted_at,
  talkedBy: r.talked_by,
  images: r.images ?? [],
});

export async function listClientNotes(clientId: string): Promise<ClientNote[]> {
  const { data, error } = await supabase()
    .from("client_notes")
    .select(CLIENT_NOTE_COLUMNS)
    .eq("client_id", clientId)
    .is("deleted_at", null)
    .order("note_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ClientNoteRow[]).map(fromClientNoteRow);
}

// Latest note per client, for the table's preview column — one query for
// all clients instead of one per row.
export async function listLatestClientNotes(): Promise<Record<string, ClientNote>> {
  const { data, error } = await supabase()
    .from("client_notes")
    .select(CLIENT_NOTE_COLUMNS)
    .is("deleted_at", null)
    .order("note_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  const out: Record<string, ClientNote> = {};
  for (const row of data as ClientNoteRow[]) {
    if (!out[row.client_id]) out[row.client_id] = fromClientNoteRow(row);
  }
  return out;
}

export async function createClientNoteRow(clientId: string, note: string, noteDate: string, talkedBy?: string | null, images: string[] = []): Promise<ClientNote> {
  const { data, error } = await supabase()
    .from("client_notes")
    .insert({ client_id: clientId, note, note_date: noteDate, talked_by: talkedBy ?? null, images })
    .select(CLIENT_NOTE_COLUMNS)
    .single();
  if (error) throw error;
  return fromClientNoteRow(data as ClientNoteRow);
}

export async function updateClientNoteRow(id: string, values: { note: string; noteDate: string; talkedBy?: string | null; images?: string[] }): Promise<void> {
  const { error } = await supabase()
    .from("client_notes")
    .update({ note: values.note, note_date: values.noteDate, ...(values.talkedBy !== undefined ? { talked_by: values.talkedBy } : {}), ...(values.images !== undefined ? { images: values.images } : {}) })
    .eq("id", id);
  if (error) throw error;
}

// Soft delete — the row moves to the trash (Settings) instead of vanishing.
export async function trashClientNoteRow(id: string): Promise<void> {
  const { error } = await supabase().from("client_notes").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

export async function listTrashedClientNotes(): Promise<(ClientNote & { clientName: string })[]> {
  const { data, error } = await supabase()
    .from("client_notes")
    .select(`${CLIENT_NOTE_COLUMNS}, clients ( name )`)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });
  if (error) throw error;
  return (data as (ClientNoteRow & { clients: { name: string } | { name: string }[] | null })[]).map((r) => ({
    ...fromClientNoteRow(r),
    clientName: (Array.isArray(r.clients) ? r.clients[0]?.name : r.clients?.name) ?? "—",
  }));
}

export async function restoreClientNoteRow(id: string): Promise<void> {
  const { error } = await supabase().from("client_notes").update({ deleted_at: null }).eq("id", id);
  if (error) throw error;
}

export async function permanentlyDeleteClientNoteRow(id: string): Promise<void> {
  const { error } = await supabase().from("client_notes").delete().eq("id", id);
  if (error) throw error;
}

// ── Task settings (owner-configurable types + status colors) ───────────
export async function getTaskSettings(): Promise<TaskSettings> {
  const { mergeTaskSettings } = await import("@/lib/taskSettings");
  const { data, error } = await supabase()
    .from("task_settings")
    .select("types, status_colors")
    .eq("id", true)
    .maybeSingle();
  if (error) throw error;
  return mergeTaskSettings(
    data ? { types: data.types ?? undefined, statusColors: data.status_colors ?? undefined } : null,
  );
}

export async function saveTaskSettings(values: TaskSettings): Promise<void> {
  const { error } = await supabase()
    .from("task_settings")
    .upsert({ id: true, types: values.types, status_colors: values.statusColors });
  if (error) throw error;
}

// Bulk-create tasks named "<client>-<n>" (n = startAt … startAt+count-1).
export async function createTasksBulk(values: {
  clientId: string;
  clientName: string;
  count: number;
  startAt: number;
  type: string;
  scheduledDate: string;
  dueDate: string;
}): Promise<number> {
  const rows = Array.from({ length: values.count }, (_, i) => ({
    client_id: values.clientId,
    title: `${values.clientName}-${values.startAt + i}`,
    type: values.type,
    status: defaultStatusFor(values.type),
    scheduled_date: values.scheduledDate,
    due_date: values.dueDate,
  }));
  const { error } = await supabase().from("tasks").insert(rows);
  if (error) throw error;
  return rows.length;
}

export type ContentSetItem = { title: string; script: string; ref: string };
export type ContentSet = { id: string; name: string; items: ContentSetItem[] };

export async function listContentSets(): Promise<ContentSet[]> {
  const { data, error } = await supabase()
    .from("content_sets")
    .select("id, name, items")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.id, name: r.name, items: (r.items ?? []) as ContentSetItem[] }));
}

export async function saveContentSet(
  values: { name: string; items: ContentSetItem[] },
  id?: string,
): Promise<ContentSet> {
  const q = id
    ? supabase().from("content_sets").update(values).eq("id", id)
    : supabase().from("content_sets").insert(values);
  const { data, error } = await q.select("id, name, items").single();
  if (error) throw error;
  return { id: data.id, name: data.name, items: (data.items ?? []) as ContentSetItem[] };
}

export async function deleteContentSet(id: string): Promise<void> {
  const { error } = await supabase().from("content_sets").delete().eq("id", id);
  if (error) throw error;
}

// Stamp a content set onto a client: one task per item, titled with the item name.
export async function createTasksFromSet(values: {
  clientId: string;
  clientName: string;
  items: ContentSetItem[];
  type: string;
  scheduledDate: string;
  dueDate: string;
}): Promise<number> {
  const rows = values.items.map((it) => ({
    client_id: values.clientId,
    title: it.title.trim() || values.clientName,
    type: values.type,
    status: defaultStatusFor(values.type),
    scheduled_date: values.scheduledDate,
    due_date: values.dueDate,
    script_text: it.script || null,
    ref_link: it.ref || null,
  }));
  if (!rows.length) return 0;
  const { error } = await supabase().from("tasks").insert(rows);
  if (error) throw error;
  return rows.length;
}

// ── Contracts ──────────────────────────────────────────────────────────
type ContractRow = {
  id: string;
  contract_no: string;
  kind?: ContractKind | null;
  client_id: string | null;
  staff_id?: string | null;
  term_months?: number | null;
  payment_mode?: PaymentMode | null;
  terms?: ContractTerms | null;
  clip_count?: number | null;
  price_per_clip?: number | null;
  renewed_from?: string | null;
  estamp_ref?: string | null;
  status: Contract["status"];
  title: string;
  sign_date: string;
  start_date: string | null;
  end_date: string | null;
  package_name: string | null;
  total_amount: number;
  installments: ContractInstallment[];
  parties: Contract["parties"];
  intro: string;
  clauses: Contract["clauses"];
  closing: string;
  share_token: string;
  seller_signature_url: string | null;
  client_signer_name: string | null;
  client_signature_url: string | null;
  client_signed_at: string | null;
  client_sign_ip: string | null;
  content_hash: string | null;
  created_at: string;
};

export const CONTRACT_COLUMNS =
  "id, contract_no, kind, client_id, staff_id, term_months, payment_mode, terms, clip_count, price_per_clip, renewed_from, estamp_ref, status, title, sign_date, start_date, end_date, package_name, total_amount, installments, parties, intro, clauses, closing, share_token, seller_signature_url, client_signer_name, client_signature_url, client_signed_at, client_sign_ip, content_hash, created_at";

export const fromContractRow = (r: ContractRow): Contract => ({
  id: r.id,
  contractNo: r.contract_no,
  kind: r.kind ?? "client",
  clientId: r.client_id ?? undefined,
  staffId: r.staff_id ?? undefined,
  termMonths: r.term_months ?? undefined,
  paymentMode: r.payment_mode ?? undefined,
  terms: r.terms ?? {},
  clipCount: r.clip_count ?? undefined,
  pricePerClip: r.price_per_clip == null ? undefined : Number(r.price_per_clip),
  renewedFrom: r.renewed_from ?? undefined,
  estampRef: r.estamp_ref ?? undefined,
  status: r.status,
  title: r.title,
  signDate: r.sign_date,
  startDate: r.start_date ?? undefined,
  endDate: r.end_date ?? undefined,
  packageName: r.package_name ?? undefined,
  totalAmount: Number(r.total_amount),
  installments: r.installments ?? [],
  parties: r.parties,
  intro: r.intro,
  clauses: r.clauses ?? [],
  closing: r.closing,
  shareToken: r.share_token,
  sellerSignatureUrl: r.seller_signature_url ?? undefined,
  clientSignerName: r.client_signer_name ?? undefined,
  clientSignatureUrl: r.client_signature_url ?? undefined,
  clientSignedAt: r.client_signed_at ?? undefined,
  clientSignIp: r.client_sign_ip ?? undefined,
  contentHash: r.content_hash ?? undefined,
  createdAt: r.created_at,
});

// the client template lives in the original single-row table; the staff kinds have their own rows
export async function getContractTemplate(kind: ContractKind = "client"): Promise<ContractTemplate> {
  if (kind === "client") {
    const { data, error } = await supabase().from("contract_template").select("content").eq("id", true).maybeSingle();
    if (error) throw error;
    return (data?.content as ContractTemplate | undefined) ?? DEFAULT_CONTRACT_TEMPLATE;
  }
  const { data, error } = await supabase().from("contract_templates").select("content").eq("kind", kind).maybeSingle();
  if (error) throw error;
  return (data?.content as ContractTemplate | undefined) ?? DEFAULT_TEMPLATES[kind];
}

export async function saveContractTemplate(content: ContractTemplate, kind: ContractKind = "client"): Promise<void> {
  const now = new Date().toISOString();
  const { error } =
    kind === "client"
      ? await supabase().from("contract_template").upsert({ id: true, content, updated_at: now })
      : await supabase().from("contract_templates").upsert({ kind, content, updated_at: now });
  if (error) throw error;
}

export async function listContracts(): Promise<Contract[]> {
  const { data, error } = await supabase()
    .from("contracts")
    .select(CONTRACT_COLUMNS)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ContractRow[]).map(fromContractRow);
}

export async function getContract(id: string): Promise<Contract | null> {
  const { data, error } = await supabase().from("contracts").select(CONTRACT_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromContractRow(data as ContractRow) : null;
}

export type NewContractValues = {
  kind: ContractKind;
  clientId?: string;
  staffId?: string;
  signDate: string;
  startDate?: string;
  endDate?: string;
  packageName?: string;
  totalAmount: number;
  installments: ContractInstallment[];
  termMonths?: number;
  paymentMode?: PaymentMode;
  terms?: ContractTerms;
  clipCount?: number;
  pricePerClip?: number;
  renewedFrom?: string;
};

// Copy the template into a new draft contract: parties are snapshotted from
// the client / staff member + agency settings, {{variables}} are filled in,
// "[ระบุ…]" placeholders stay for the editor. parties.client is always the
// other side and parties.seller is always us (roles depend on the kind).
export async function createContractFromTemplate(values: NewContractValues): Promise<Contract> {
  const db = supabase();
  const kind = values.kind ?? "client";
  const [template, agency] = await Promise.all([getContractTemplate(kind), getAgencySettings()]);

  let counterparty: ContractParty;
  if (kind === "client") {
    const { data: client, error } = await db.from("clients").select("name, billing_name, address, tax_id, phone").eq("id", values.clientId ?? "").single();
    if (error || !client) throw error ?? new Error("ไม่พบลูกค้า");
    counterparty = { name: client.billing_name || client.name, address: client.address ?? "", taxId: client.tax_id ?? "", phone: client.phone ?? "" };
  } else {
    const { data: person, error } = await db.from("staff").select("name, phone").eq("id", values.staffId ?? "").single();
    if (error || !person) throw error ?? new Error("ไม่พบคนทำงาน");
    // ID card no. and address are typed by the person when they sign
    counterparty = { name: person.name, address: "", taxId: "", phone: person.phone ?? "" };
  }
  const sellerParty: ContractParty = { name: ourPartyName(agency), address: agency.address, taxId: agency.taxId, phone: agency.phone };
  const vars = {
    signDate: values.signDate,
    startDate: values.startDate,
    endDate: values.endDate,
    packageName: values.packageName,
    total: values.totalAmount,
    installments: values.installments,
    bank: agency.bankInfo || undefined,
    client: counterparty,
    seller: sellerParty,
    termMonths: values.termMonths,
    terms: values.terms,
    clipCount: values.clipCount,
    pricePerClip: values.pricePerClip,
  };
  const fill = (t: string) => fillVariables(t, vars);

  const contractNo = await nextDocNo("contracts", "CT");
  const { data, error } = await db
    .from("contracts")
    .insert({
      contract_no: contractNo,
      kind,
      client_id: kind === "client" ? values.clientId : null,
      staff_id: kind === "client" ? null : values.staffId,
      title: template.title,
      sign_date: values.signDate,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      package_name: values.packageName || null,
      total_amount: values.totalAmount,
      installments: values.installments,
      term_months: values.termMonths ?? null,
      payment_mode: values.paymentMode ?? null,
      terms: values.terms ?? {},
      clip_count: values.clipCount ?? null,
      price_per_clip: values.pricePerClip ?? null,
      renewed_from: values.renewedFrom ?? null,
      parties: { seller: sellerParty, client: counterparty, bank: agency.bankInfo || undefined },
      intro: fill(template.intro),
      clauses: template.clauses.map((c) => ({ heading: c.heading, body: fill(c.body) })),
      closing: fill(template.closing),
      seller_signature_url: agency.signatureUrl ?? null,
    })
    .select(CONTRACT_COLUMNS)
    .single();
  if (error) throw error;
  return fromContractRow(data as ContractRow);
}

export async function setContractEstampRef(id: string, ref: string): Promise<void> {
  const { error } = await supabase().from("contracts").update({ estamp_ref: ref.trim() || null }).eq("id", id);
  if (error) throw error;
}

export async function updateContractRow(
  id: string,
  values: Pick<Contract, "title" | "signDate" | "startDate" | "endDate" | "packageName" | "totalAmount" | "installments" | "parties" | "intro" | "clauses" | "closing">,
): Promise<void> {
  const { error } = await supabase()
    .from("contracts")
    .update({
      title: values.title,
      sign_date: values.signDate,
      start_date: values.startDate || null,
      end_date: values.endDate || null,
      package_name: values.packageName || null,
      total_amount: values.totalAmount,
      installments: values.installments,
      parties: values.parties,
      intro: values.intro,
      clauses: values.clauses,
      closing: values.closing,
    })
    .eq("id", id);
  if (error) throw error;
}

export async function setContractStatus(id: string, status: "draft" | "sent"): Promise<void> {
  const { error } = await supabase().from("contracts").update({ status }).eq("id", id);
  if (error) throw error;
}

export async function deleteContractRow(id: string): Promise<void> {
  const { error } = await supabase().from("contracts").delete().eq("id", id);
  if (error) throw error;
}

// ── Revisions & notifications ───────────────────────────────────────────
export type TaskRevision = { id: string; round: number; brief: string; source: "client" | "qc"; createdAt: string };

export async function listTaskRevisions(taskId: string): Promise<TaskRevision[]> {
  const { data, error } = await supabase()
    .from("task_revisions")
    .select("id, round, brief, source, created_at")
    .eq("task_id", taskId)
    .order("round", { ascending: false });
  if (error) throw error;
  return (data as { id: string; round: number; brief: string; source: "client" | "qc"; created_at: string }[]).map((r) => ({
    id: r.id,
    round: r.round,
    brief: r.brief,
    source: r.source,
    createdAt: r.created_at,
  }));
}

// the day the latest revision brief of each clip came in (for the calendar's "แก้" chips)
export async function listRevisionDays(): Promise<Map<string, string>> {
  const { data, error } = await supabase().from("task_revisions").select("task_id, created_at").order("created_at", { ascending: true });
  if (error) throw error;
  const out = new Map<string, string>();
  for (const r of (data ?? []) as { task_id: string; created_at: string }[]) out.set(r.task_id, r.created_at.slice(0, 10));
  return out;
}

export type AppNotification = {
  id: string;
  kind: string;
  taskId: string | null;
  clientId: string | null;
  title: string;
  body: string | null;
  count: number;
  createdAt: string;
  readAt: string | null;
};

// The proxy pins this to the signed-in person, whatever filter is sent.
export async function listNotifications(limit = 50): Promise<AppNotification[]> {
  const { data, error } = await supabase()
    .from("notifications")
    .select("id, kind, task_id, client_id, title, body, count, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (
    data as {
      id: string;
      kind: string;
      task_id: string | null;
      client_id: string | null;
      title: string;
      body: string | null;
      count: number;
      created_at: string;
      read_at: string | null;
    }[]
  ).map((r) => ({
    id: r.id,
    kind: r.kind,
    taskId: r.task_id,
    clientId: r.client_id,
    title: r.title,
    body: r.body,
    count: r.count,
    createdAt: r.created_at,
    readAt: r.read_at,
  }));
}

export async function markNotificationsRead(ids: string[] | "all"): Promise<void> {
  let q = supabase().from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids !== "all") {
    if (ids.length === 0) return;
    q = q.in("id", ids);
  }
  const { error } = await q;
  if (error) throw error;
}

// ── LINE digest channels (owner only; the proxy enforces it) ────────────
export type LineChannel = {
  id: string;
  name: string;
  groupId: string | null; // null until someone types the link code in the group
  sendHour: number;
  topics: string[];
  teamId: string | null;
  enabled: boolean;
  linkCode?: string | null;
  linkExpiresAt?: string | null;
};
type LineChannelRow = { id: string; name: string; group_id: string | null; send_hour: number; topics: string[]; team_id: string | null; enabled: boolean; link_code?: string | null; link_expires_at?: string | null };
const LINE_CHANNEL_COLUMNS = "id, name, group_id, send_hour, topics, team_id, enabled, link_code, link_expires_at";
const fromLineChannelRow = (r: LineChannelRow): LineChannel => ({
  id: r.id,
  name: r.name,
  groupId: r.group_id,
  sendHour: r.send_hour,
  topics: r.topics,
  teamId: r.team_id,
  enabled: r.enabled,
  linkCode: r.link_code ?? null,
  linkExpiresAt: r.link_expires_at ?? null,
});

export async function listLineChannels(): Promise<LineChannel[]> {
  const { data, error } = await supabase().from("line_channels").select(LINE_CHANNEL_COLUMNS).order("created_at");
  if (error) throw error;
  return (data as LineChannelRow[]).map(fromLineChannelRow);
}

export async function saveLineChannel(values: Omit<LineChannel, "id"> & { id?: string }): Promise<LineChannel> {
  // the group itself is attached by the link code (webhook), never typed here
  const row = {
    name: values.name.trim(),
    send_hour: values.sendHour,
    topics: values.topics,
    team_id: values.teamId,
    enabled: values.enabled,
  };
  const q = values.id
    ? supabase().from("line_channels").update(row).eq("id", values.id)
    : supabase().from("line_channels").insert(row);
  const { data, error } = await q.select(LINE_CHANNEL_COLUMNS).single();
  if (error) throw error;
  return fromLineChannelRow(data as LineChannelRow);
}

export async function deleteLineChannel(id: string): Promise<void> {
  const { error } = await supabase().from("line_channels").delete().eq("id", id);
  if (error) throw error;
}

// ── Queues (shoot batches) ───────────────────────────────────────────────
type QueueRow = { id: string; client_id: string; name: string; shoot_date: string | null; edit_date: string | null; crew: string[] | null; note: string | null };
const QUEUE_COLUMNS = "id, client_id, name, shoot_date, edit_date, crew, note";
const fromQueueRow = (r: QueueRow): Queue => ({
  id: r.id,
  clientId: r.client_id,
  name: r.name,
  shootDate: r.shoot_date ?? undefined,
  editDate: r.edit_date ?? undefined,
  crew: r.crew ?? [],
  note: r.note ?? undefined,
});

export async function listQueues(clientId?: string): Promise<Queue[]> {
  let q = supabase().from("queues").select(QUEUE_COLUMNS).order("shoot_date", { ascending: true, nullsFirst: false }).order("created_at");
  if (clientId) q = q.eq("client_id", clientId);
  const { data, error } = await q;
  if (error) throw error;
  return (data as QueueRow[]).map(fromQueueRow);
}

export async function saveQueue(values: Omit<Queue, "id"> & { id?: string }): Promise<Queue> {
  const row = {
    client_id: values.clientId,
    name: values.name.trim(),
    shoot_date: values.shootDate || null,
    edit_date: values.editDate || null,
    crew: values.crew,
    note: values.note?.trim() || null,
  };
  const q = values.id ? supabase().from("queues").update(row).eq("id", values.id) : supabase().from("queues").insert(row);
  const { data, error } = await q.select(QUEUE_COLUMNS).single();
  if (error) throw error;
  return fromQueueRow(data as QueueRow);
}

// Clips in the queue go back to "waiting for a queue" (queue_id set null by the FK).
export async function deleteQueue(id: string): Promise<void> {
  const { error } = await supabase().from("queues").delete().eq("id", id);
  if (error) throw error;
}

// ── Positions ────────────────────────────────────────────────────────────
type PositionRow = { id: string; name: string; sort_order: number; hide_internal: boolean; own_only: boolean };
const fromPositionRow = (r: PositionRow): Position => ({ id: r.id, name: r.name, sortOrder: r.sort_order, hideInternal: r.hide_internal, ownOnly: r.own_only });

export async function listPositions(): Promise<Position[]> {
  const { data, error } = await supabase().from("positions").select("id, name, sort_order, hide_internal, own_only").order("sort_order").order("created_at");
  if (error) throw error;
  return (data as PositionRow[]).map(fromPositionRow);
}

export async function createPosition(name: string, sortOrder: number): Promise<Position> {
  const { data, error } = await supabase().from("positions").insert({ name: name.trim(), sort_order: sortOrder }).select("id, name, sort_order, hide_internal, own_only").single();
  if (error) throw error;
  return fromPositionRow(data as PositionRow);
}

// Renaming also renames the free-text staff.position copy, so every screen that prints it stays right.
export async function updatePosition(id: string, values: { name?: string; hideInternal?: boolean; ownOnly?: boolean }): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (values.name !== undefined) patch.name = values.name.trim();
  if (values.hideInternal !== undefined) patch.hide_internal = values.hideInternal;
  if (values.ownOnly !== undefined) patch.own_only = values.ownOnly;
  const { error } = await supabase().from("positions").update(patch).eq("id", id);
  if (error) throw error;
  if (values.name !== undefined) await supabase().from("staff").update({ position: values.name.trim() }).eq("position_id", id);
}

export async function deletePosition(id: string): Promise<void> {
  const { error } = await supabase().from("positions").delete().eq("id", id);
  if (error) throw error;
}

// ── MC profiles (owner or MC permission; the proxy enforces it) ──────────
type McRow = {
  id: string; source_id: string; prefix: string | null; full_name: string | null; nickname: string | null;
  age: string | null; height: string | null; weight: string | null; sheet_rate: string | null;
  phone: string | null; line_id: string | null; ig: string | null; facebook: string | null;
  character: string | null; skills: string | null; experience: string | null; portfolio: string | null;
  photo_url: string | null; extra_photos: string[] | null; rate_offer: number | null; notes: string | null;
  hidden: boolean; synced_at: string | null;
};
const MC_COLUMNS =
  "id, source_id, prefix, full_name, nickname, age, height, weight, sheet_rate, phone, line_id, ig, facebook, character, skills, experience, portfolio, photo_url, extra_photos, rate_offer, notes, hidden, synced_at";
const fromMcRow = (r: McRow): McProfile => ({
  id: r.id,
  sourceId: r.source_id,
  prefix: r.prefix ?? undefined,
  fullName: r.full_name ?? undefined,
  nickname: r.nickname ?? r.full_name ?? "—",
  age: r.age ?? undefined,
  height: r.height ?? undefined,
  weight: r.weight ?? undefined,
  sheetRate: r.sheet_rate ?? undefined,
  phone: r.phone ?? undefined,
  lineId: r.line_id ?? undefined,
  ig: r.ig ?? undefined,
  facebook: r.facebook ?? undefined,
  character: r.character ?? undefined,
  skills: r.skills ?? undefined,
  experience: r.experience ?? undefined,
  portfolio: r.portfolio ?? undefined,
  photoUrl: r.photo_url ?? undefined,
  extraPhotos: r.extra_photos ?? [],
  rateOffer: r.rate_offer === null ? null : Number(r.rate_offer),
  notes: r.notes ?? undefined,
  hidden: r.hidden,
  syncedAt: r.synced_at ?? undefined,
});

export async function listMcProfiles(): Promise<McProfile[]> {
  const { data, error } = await supabase().from("mc_profiles").select(MC_COLUMNS).order("submitted_at", { ascending: false, nullsFirst: false });
  if (error) throw error;
  return (data as McRow[]).map(fromMcRow);
}

export async function getMcProfile(id: string): Promise<McProfile | null> {
  const { data, error } = await supabase().from("mc_profiles").select(MC_COLUMNS).eq("id", id).maybeSingle();
  if (error) throw error;
  return data ? fromMcRow(data as McRow) : null;
}

// Only our own fields — the sheet-owned ones are overwritten by the next sync anyway.
export async function updateMcLocal(
  id: string,
  values: { rateOffer?: number | null; notes?: string | null; hidden?: boolean; extraPhotos?: string[] },
): Promise<void> {
  const patch: Record<string, unknown> = {};
  if (values.rateOffer !== undefined) patch.rate_offer = values.rateOffer;
  if (values.notes !== undefined) patch.notes = values.notes;
  if (values.hidden !== undefined) patch.hidden = values.hidden;
  if (values.extraPhotos !== undefined) patch.extra_photos = values.extraPhotos;
  const { error } = await supabase().from("mc_profiles").update(patch).eq("id", id);
  if (error) throw error;
}

export async function getMcSettings(): Promise<{ sheetUrl: string; lastSyncedAt?: string; lastResult?: string }> {
  const { data, error } = await supabase().from("mc_settings").select("sheet_url, last_synced_at, last_result").eq("id", true).maybeSingle();
  if (error) throw error;
  return { sheetUrl: data?.sheet_url ?? "", lastSyncedAt: data?.last_synced_at ?? undefined, lastResult: data?.last_result ?? undefined };
}

export async function saveMcSheetUrl(sheetUrl: string): Promise<void> {
  const { error } = await supabase().from("mc_settings").upsert({ id: true, sheet_url: sheetUrl.trim() });
  if (error) throw error;
}

type McPackRow = { id: string; title: string; share_token: string; mc_ids: string[]; show: Record<string, boolean>; enabled: boolean; created_at: string };
const fromMcPackRow = (r: McPackRow): McPack => ({ id: r.id, title: r.title, shareToken: r.share_token, mcIds: r.mc_ids, show: r.show ?? {}, enabled: r.enabled, createdAt: r.created_at });

export async function listMcPacks(): Promise<McPack[]> {
  const { data, error } = await supabase().from("mc_packs").select("id, title, share_token, mc_ids, show, enabled, created_at").order("created_at", { ascending: false });
  if (error) throw error;
  return (data as McPackRow[]).map(fromMcPackRow);
}

export async function createMcPack(values: { title: string; mcIds: string[]; show: Record<string, boolean> }): Promise<McPack> {
  const { data, error } = await supabase()
    .from("mc_packs")
    .insert({ title: values.title.trim(), mc_ids: values.mcIds, show: values.show })
    .select("id, title, share_token, mc_ids, show, enabled, created_at")
    .single();
  if (error) throw error;
  return fromMcPackRow(data as McPackRow);
}

export async function setMcPackEnabled(id: string, enabled: boolean): Promise<void> {
  const { error } = await supabase().from("mc_packs").update({ enabled }).eq("id", id);
  if (error) throw error;
}

export async function deleteMcPack(id: string): Promise<void> {
  const { error } = await supabase().from("mc_packs").delete().eq("id", id);
  if (error) throw error;
}

// pictures added by hand to an MC profile (same bucket as the other brand images)
export async function uploadMcPhoto(file: File): Promise<string> {
  return uploadViaSignedUrl("client-brand", file);
}

// ── AI Studio: client context + writing rules ───────────────────────────
export type AiPlaybook = { key: string; title: string; content: string; updatedAt: string };
export type AiPlaybookVersion = { id: string; content: string; savedAt: string };

export async function listClientContext(clientId: string): Promise<Record<string, { content: string; updatedAt: string }>> {
  const { data, error } = await supabase().from("client_context").select("key, content, updated_at").eq("client_id", clientId);
  if (error) throw error;
  return Object.fromEntries((data as { key: string; content: string; updated_at: string }[]).map((r) => [r.key, { content: r.content, updatedAt: r.updated_at }]));
}

export async function saveClientContext(clientId: string, key: string, content: string, staffId: string): Promise<void> {
  const { error } = await supabase()
    .from("client_context")
    .upsert({ client_id: clientId, key, content, updated_by: staffId, updated_at: new Date().toISOString() }, { onConflict: "client_id,key" });
  if (error) throw error;
}

export async function listAiPlaybooks(): Promise<AiPlaybook[]> {
  const { data, error } = await supabase().from("ai_playbooks").select("key, title, content, updated_at").order("key");
  if (error) throw error;
  return (data as { key: string; title: string; content: string; updated_at: string }[]).map((r) => ({ key: r.key, title: r.title, content: r.content, updatedAt: r.updated_at }));
}

// Saving keeps the previous text as a version, so a rule change can always be undone.
export async function saveAiPlaybook(pb: AiPlaybook, newContent: string, staffId: string): Promise<void> {
  const { error: vErr } = await supabase().from("ai_playbook_versions").insert({ playbook_key: pb.key, content: pb.content, saved_by: staffId });
  if (vErr) throw vErr;
  const { error } = await supabase().from("ai_playbooks").update({ content: newContent, updated_by: staffId, updated_at: new Date().toISOString() }).eq("key", pb.key);
  if (error) throw error;
}

export async function listAiPlaybookVersions(key: string): Promise<AiPlaybookVersion[]> {
  const { data, error } = await supabase().from("ai_playbook_versions").select("id, content, saved_at").eq("playbook_key", key).order("saved_at", { ascending: false }).limit(20);
  if (error) throw error;
  return (data as { id: string; content: string; saved_at: string }[]).map((r) => ({ id: r.id, content: r.content, savedAt: r.saved_at }));
}

// ── Contract progress & payment vouchers (owner-only through the proxy) ──
export type ContractPayment = {
  id: string;
  contractId: string;
  period?: string;
  description: string;
  amount: number;
  withholding: number;
  net: number;
  paidAt?: string;
  receiptToken: string;
  payeeSignerName?: string;
  payeeSignedAt?: string;
  createdAt: string;
};

type ContractPaymentRow = {
  id: string; contract_id: string; period: string | null; description: string; amount: number; withholding: number; net: number;
  paid_at: string | null; receipt_token: string; payee_signer_name: string | null; payee_signed_at: string | null; created_at: string;
};
const PAYMENT_COLUMNS = "id, contract_id, period, description, amount, withholding, net, paid_at, receipt_token, payee_signer_name, payee_signed_at, created_at";
const fromPaymentRow = (r: ContractPaymentRow): ContractPayment => ({
  id: r.id, contractId: r.contract_id, period: r.period ?? undefined, description: r.description, amount: Number(r.amount),
  withholding: Number(r.withholding), net: Number(r.net), paidAt: r.paid_at ?? undefined, receiptToken: r.receipt_token,
  payeeSignerName: r.payee_signer_name ?? undefined, payeeSignedAt: r.payee_signed_at ?? undefined, createdAt: r.created_at,
});

export async function listContractPayments(contractId: string): Promise<ContractPayment[]> {
  const { data, error } = await supabase().from("contract_payments").select(PAYMENT_COLUMNS).eq("contract_id", contractId).order("created_at", { ascending: false });
  if (error) throw error;
  return (data as ContractPaymentRow[]).map(fromPaymentRow);
}

// a voucher is also an expense in accounting
export async function createContractPayment(v: { contractId: string; payeeName: string; period?: string; description: string; amount: number; withholding: number; paidAt: string }): Promise<ContractPayment> {
  const net = Math.round((v.amount - v.withholding) * 100) / 100;
  const tx = await createTransactionRow({
    type: "expense",
    category: "ค่าจ้างทีมงาน",
    amount: net,
    description: `${v.payeeName} · ${v.description}`,
    occurredAt: v.paidAt,
  });
  const { data, error } = await supabase()
    .from("contract_payments")
    .insert({ contract_id: v.contractId, period: v.period || null, description: v.description, amount: v.amount, withholding: v.withholding, net, paid_at: v.paidAt, transaction_id: tx.id })
    .select(PAYMENT_COLUMNS)
    .single();
  if (error) throw error;
  return fromPaymentRow(data as ContractPaymentRow);
}

export type ProgressSource = {
  tasks: { contractId: string | null; editorId: string | null; shotBy: string | null; type: string; editDate: string | null; scheduledDate: string | null; title: string }[];
  queues: { crew: string[]; shootDate: string | null }[];
};

export async function loadContractProgressSource(c: Contract): Promise<ProgressSource> {
  if (!c.staffId) return { tasks: [], queues: [] };
  const db = supabase();
  const [{ data: ts, error }, { data: qs }] = await Promise.all([
    db
      .from("tasks")
      .select("title, type, contract_id, editor_id, shot_by, edit_date, scheduled_date")
      .or(`contract_id.eq.${c.id},editor_id.eq.${c.staffId},shot_by.eq.${c.staffId}`)
      .limit(2000),
    db.from("queues").select("crew, shoot_date").contains("crew", [c.staffId]),
  ]);
  if (error) throw error;
  return {
    tasks: (ts ?? []).map((t) => ({ title: t.title, type: t.type, contractId: t.contract_id, editorId: t.editor_id, shotBy: t.shot_by, editDate: t.edit_date, scheduledDate: t.scheduled_date })),
    queues: (qs ?? []).map((q) => ({ crew: q.crew ?? [], shootDate: q.shoot_date })),
  };
}

// ── Team notes (UI v2 "โน้ต") ─────────────────────────────────────────────
export type TeamNote = { id: string; authorId: string; clientId: string | null; body: string; images: string[]; pinned: boolean; createdAt: string; updatedAt: string };
type TeamNoteRow = { id: string; author_id: string; client_id: string | null; body: string; images: string[] | null; pinned: boolean; created_at: string; updated_at: string };
const NOTE_COLUMNS = "id, author_id, client_id, body, images, pinned, created_at, updated_at";
const fromNoteRow = (r: TeamNoteRow): TeamNote => ({ id: r.id, authorId: r.author_id, clientId: r.client_id, body: r.body, images: r.images ?? [], pinned: r.pinned, createdAt: r.created_at, updatedAt: r.updated_at });

export async function listTeamNotes(opts: { authorId?: string; clientId?: string } = {}): Promise<TeamNote[]> {
  let q = supabase().from("notes").select(NOTE_COLUMNS).is("deleted_at", null).order("updated_at", { ascending: false }).limit(500);
  if (opts.authorId) q = q.eq("author_id", opts.authorId);
  if (opts.clientId) q = q.eq("client_id", opts.clientId);
  const { data, error } = await q;
  if (error) throw error;
  return (data as TeamNoteRow[]).map(fromNoteRow);
}

export async function getTeamNote(id: string): Promise<TeamNote | null> {
  const { data, error } = await supabase().from("notes").select(NOTE_COLUMNS).eq("id", id).is("deleted_at", null).maybeSingle();
  if (error) throw error;
  return data ? fromNoteRow(data as TeamNoteRow) : null;
}

export async function createTeamNote(authorId: string, values: { body?: string; clientId?: string | null } = {}): Promise<TeamNote> {
  const { data, error } = await supabase()
    .from("notes")
    .insert({ author_id: authorId, body: values.body ?? "", client_id: values.clientId ?? null })
    .select(NOTE_COLUMNS)
    .single();
  if (error) throw error;
  return fromNoteRow(data as TeamNoteRow);
}

export async function updateTeamNote(id: string, values: Partial<Pick<TeamNote, "body" | "clientId" | "images" | "pinned">>): Promise<void> {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (values.body !== undefined) patch.body = values.body;
  if (values.clientId !== undefined) patch.client_id = values.clientId;
  if (values.images !== undefined) patch.images = values.images;
  if (values.pinned !== undefined) patch.pinned = values.pinned;
  const { error } = await supabase().from("notes").update(patch).eq("id", id);
  if (error) throw error;
}

export async function trashTeamNote(id: string): Promise<void> {
  const { error } = await supabase().from("notes").update({ deleted_at: new Date().toISOString() }).eq("id", id);
  if (error) throw error;
}

// ── Client CI brand sheet ────────────────────────────────────────────────
export type ClientCi = {
  clientId: string;
  logoUrl: string;
  colors: { name: string; hex: string }[];
  fonts: { name: string; use: string }[];
  subtitleStyle: string;
  dont: string;
  files: { label: string; url: string }[];
  notes: string;
  updatedAt?: string;
};
type ClientCiRow = { client_id: string; logo_url: string | null; colors: ClientCi["colors"] | null; fonts: ClientCi["fonts"] | null; subtitle_style: string; dont: string; files: ClientCi["files"] | null; notes: string; updated_at: string };
const CI_COLUMNS = "client_id, logo_url, colors, fonts, subtitle_style, dont, files, notes, updated_at";
const fromCiRow = (r: ClientCiRow): ClientCi => ({
  clientId: r.client_id, logoUrl: r.logo_url ?? "", colors: r.colors ?? [], fonts: r.fonts ?? [], subtitleStyle: r.subtitle_style ?? "", dont: r.dont ?? "", files: r.files ?? [], notes: r.notes ?? "", updatedAt: r.updated_at,
});
export const emptyCi = (clientId: string): ClientCi => ({ clientId, logoUrl: "", colors: [], fonts: [], subtitleStyle: "", dont: "", files: [], notes: "" });

export async function getClientCi(clientId: string): Promise<ClientCi> {
  const { data, error } = await supabase().from("client_ci").select(CI_COLUMNS).eq("client_id", clientId).maybeSingle();
  if (error) throw error;
  return data ? fromCiRow(data as ClientCiRow) : emptyCi(clientId);
}

// logos for the client grid (one query)
// clips waiting at QC (for the review badge): just who they belong to
export async function listClientLogos(): Promise<Record<string, string>> {
  return memo("listClientLogos", listClientLogosRaw);
}
async function listClientLogosRaw(): Promise<Record<string, string>> {
  const { data, error } = await supabase().from("client_ci").select("client_id, logo_url").not("logo_url", "is", null);
  if (error) throw error;
  return Object.fromEntries((data ?? []).filter((r) => r.logo_url).map((r) => [r.client_id as string, r.logo_url as string]));
}

export async function saveClientCi(ci: ClientCi, staffId: string): Promise<void> {
  const { error } = await supabase()
    .from("client_ci")
    .upsert({
      client_id: ci.clientId,
      logo_url: ci.logoUrl || null,
      colors: ci.colors.filter((c) => c.name.trim() || c.hex.trim()),
      fonts: ci.fonts.filter((f) => f.name.trim()),
      subtitle_style: ci.subtitleStyle,
      dont: ci.dont,
      files: ci.files.filter((f) => f.url.trim()),
      notes: ci.notes,
      updated_by: staffId,
      updated_at: new Date().toISOString(),
    });
  if (error) throw error;
}

// ── Draft videos ─────────────────────────────────────────────────────────
// Uploads a draft for a clip straight to the private "drafts" bucket (with
// progress), then records it; a clip still in editing moves to QC.
export async function uploadDraft(taskId: string, file: File, onProgress?: (pct: number) => void): Promise<void> {
  const ext = (file.name.split(".").pop() ?? "mp4").toLowerCase();
  const res = await fetch("/api/drafts/upload-url", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId, ext }) });
  const sign = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(sign.error ?? `ขอลิงก์อัปโหลดไม่สำเร็จ (${res.status})`);
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  await new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", `${base}/storage/v1/object/upload/sign/drafts/${sign.path}?token=${encodeURIComponent(sign.token)}`);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(xhr.status === 413 ? "ไฟล์ใหญ่เกินที่ระบบรับได้" : `อัปโหลดไม่สำเร็จ (${xhr.status})`)));
    xhr.onerror = () => reject(new Error("อัปโหลดไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต"));
    xhr.send(file);
  });
  const done = await fetch("/api/drafts/uploaded", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId, path: sign.path, size: file.size }) });
  if (!done.ok) throw new Error((await done.json().catch(() => ({}))).error ?? "บันทึกดราฟไม่สำเร็จ");
}
