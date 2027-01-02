// Authorization rules for the /api/sb database proxy. Pure and dependency-free
// so it can be unit-tested (tests/proxyRules.test.ts) without a server.
//
// The browser's Supabase client sends every REST/Storage call to /api/sb/*;
// the route checks the login session and then calls Supabase with the
// service-role key. These rules are the only thing standing between a logged-in
// staff member's DevTools and the whole database, so they are deliberately
// conservative: unknown tables and RPCs are refused.

import { applyBranch, embeddedTables } from "../branchRules.ts";

export type ProxyAccess = {
  staffId: string;
  role: "owner" | "staff";
  hideInternal?: boolean; // position that must not see internal data (e.g. edit difficulty)
  ownOnly?: boolean; // locked to /api/my/* — the generic database proxy is closed to them (except their own inbox)
  branchId?: string | null; // staff of one branch: only that branch's clients (null = every branch)
  workspaceId: string; // every row read or written is pinned to this workspace
  permissions: { documents: boolean; accounting: boolean; financialTotals?: boolean; othersPayroll: boolean; mc?: boolean; studio?: boolean };
};

export type ProxyDecision =
  | { ok: true; search: string; minimalReturn?: boolean; body?: unknown; clientIds?: string[]; parentIds?: string[] }
  | { ok: false; status: number; reason: string };

const deny = (status: number, reason: string): ProxyDecision => ({ ok: false, status, reason });

// Tables the app reads/writes through the browser client.
const TABLES = new Set([
  "agency_settings",
  "ai_playbook_versions",
  "ai_playbooks",
  "ai_runs",
  "branches",
  "client_ci",
  "client_context",
  "client_notes",
  "client_packages",
  "clients",
  "content_sets",
  "contract_payments",
  "contract_signer_info",
  "contract_template",
  "contract_templates",
  "contracts",
  "doc_counters", // read-only: numbers are issued through the next_doc_no rpc
  "invoices",
  "leave_requests",
  "line_channels",
  "mc_packs",
  "mc_profiles",
  "mc_settings",
  "notes",
  "notifications",
  "packages",
  "payroll_entries",
  "positions",
  "queues",
  "quotations",
  "receipts",
  "round_files",
  "staff",
  "task_revisions",
  "task_settings",
  "tasks",
  "teams",
  "transactions",
]);

// Money documents: anyone logged in may read (except the transactions ledger, see below), but writing needs the documents or accounting
// permission.
const FINANCIAL_TABLES = new Set([
  "agency_settings",
  "contract_template",
  "contracts",
  "invoices",
  "quotations",
  "receipts",
  "round_files",
  "transactions",
]);

const SELF_EDITABLE_STAFF_COLUMNS = new Set(["name", "photo_url", "bank_name", "bank_account_no", "bank_account_name"]);

// What someone earns and where it is paid is for the owner, people with the payroll permission, and
// the person themselves (a query pinned to their own id).
//
// This is a list of what may be named, not of what may not: the database also accepts the name of a
// function where a column goes (`select=row_to_json` returns the whole row), and filters and sorting
// can be used to guess a hidden value.
const STAFF_PAY_COLUMNS = ["base_salary", "bank_name", "bank_account_no", "bank_account_name"];
const STAFF_OPEN_COLUMNS = [
  "id", "name", "position", "phone", "email", "hire_date", "avatar_color", "role", "can_view_accounting", "permissions",
  "photo_url", "team_id", "position_id", "branch_id", "is_active", "created_at", "workspace_id",
];
const QUERY_OPTIONS = new Set(["limit", "offset", "columns", "on_conflict"]);

function staffReadDenied(table: string, method: string, params: URLSearchParams, access: ProxyAccess): string | null {
  const select = params.getAll("select").join(",");
  const isOwner = access.role === "owner";
  // a related table could be staff under another name, so only the two the app asks for
  if (!isOwner && embeddedTables(select).some((t) => t !== "clients" && t !== "packages")) return "this related data is not available here";
  if (table !== "staff") return null;

  const own = params.getAll("id").length === 1 && params.get("id") === `eq.${access.staffId}`;
  const seesPay = isOwner || access.permissions.othersPayroll || own;
  const allowed = new Set(seesPay ? [...STAFF_OPEN_COLUMNS, ...STAFF_PAY_COLUMNS] : STAFF_OPEN_COLUMNS);
  const refused = "salary and bank details are private";

  for (const [key, value] of params.entries()) {
    if (key === "select" || QUERY_OPTIONS.has(key)) continue;
    if (key === "order") {
      if (value.split(",").some((c) => !allowed.has(c.trim().split(".")[0]))) return refused;
    } else if (!allowed.has(key)) return refused; // includes and=/or=, which the app doesn't use here
  }

  const columns = select.replace(/[a-z0-9_:!]+\([^()]*\)/gi, "").split(",").map((c) => c.trim()).filter(Boolean); // the owner's related tables set aside
  const reads = method === "GET" || method === "HEAD";
  if (!select.trim()) return reads && !seesPay ? "name the columns you need" : null;
  for (const c of columns) {
    if (c === "*" && isOwner) continue;
    if (!allowed.has(c.replace(/^[^:]+:(?!:)/, "").replace(/::\w+$/, ""))) return refused;
  }
  return null;
}

const RPCS = new Set(["next_doc_no"]);

function bodyRows(body: unknown): Record<string, unknown>[] {
  if (Array.isArray(body)) return body.filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
  return body && typeof body === "object" ? [body as Record<string, unknown>] : [];
}

type ProxyInput = {
  method: string;
  path: string;
  search: string;
  body: unknown;
  access: ProxyAccess;
  contentType?: string; // of the request body, when there is one
  hasBody?: boolean;
  prefer?: string; // the Prefer header
};

// Server-only tables (logins, workspaces, join requests, client-link PINs, rate counters) and
// login secrets, and research jobs (linked to clients, so embeddable): never named anywhere in a
// proxied request — not as a table, not embedded
// (`staff?select=accounts(...)`, `account_id(...)`), not as a filter on an embedded column.
const SERVER_ONLY = /\b(accounts|workspaces|workspace_join_requests|client_portal_pins|auth_rate_events|password_hash|pin_hash|account_id|created_by_account|research_jobs)\b|workspace_id\s*[(!]/i;

// The database accepts a function's name where a column goes: `select=row_to_json` returns the whole
// row, hidden columns included. No column here is named like one of these.
const WHOLE_ROW = /\b(\w*json\w*|record_\w+|hash_record\w*|array_agg|quote_\w+|concat\w*|string_agg|xml\w*|hstore|pg_\w+)\b/i;

// Upsert that overwrites an existing row (Prefer: resolution=merge-duplicates) is an update in
// disguise; outside the owner it's allowed only where it can't do more than a PATCH could.
const MERGE_UPSERT_TABLES = new Set(["agency_settings", "client_context", "client_ci"]);

// Workspace isolation, applied after the permission rules: reads, updates and deletes are
// filtered to the caller's workspace (any workspace_id the caller sent is replaced), new rows
// are stamped with it, and the document-number rpc counts in it. The database refuses a row
// whose parent is in another workspace and never lets a row change workspace.
export function authorizeProxyRequest(input: ProxyInput): ProxyDecision {
  const ws = input.access.workspaceId;
  if (!ws) return deny(401, "no workspace");
  const params0 = new URLSearchParams(input.search);
  for (const [k, v] of params0.entries()) if (SERVER_ONLY.test(k) || SERVER_ONLY.test(v)) return deny(403, "not available here");
  for (const [k, v] of params0.entries()) if (WHOLE_ROW.test(k) || (/^(select|order|(not\.)?(and|or))$/i.test(k) && WHOLE_ROW.test(v))) return deny(403, "not available here");
  if (SERVER_ONLY.test(decodeURIComponent(input.path))) return deny(403, "not available here");
  const m = input.method.toUpperCase();
  // the rules read JSON bodies; any other body type (form-encoded, CSV) would slip past them
  if (m !== "GET" && m !== "HEAD" && input.hasBody && !/json/i.test(input.contentType ?? "")) return deny(415, "send JSON");
  if (m === "POST" && /merge-duplicates/i.test(input.prefer ?? "") && input.access.role !== "owner") {
    const t = input.path.split("/").filter(Boolean)[2] ?? "";
    if (!MERGE_UPSERT_TABLES.has(t)) return deny(403, "overwriting rows is not allowed here");
  }
  let decision = authorizeCore(input);
  if (!decision.ok) return decision;
  const method = input.method.toUpperCase();
  const parts = input.path.split("/").filter(Boolean);

  // staff of one branch: reads and writes stay inside it
  if (input.access.branchId && input.access.role !== "owner" && parts[2] !== "rpc") {
    const b = applyBranch({ method, table: parts[2], params: new URLSearchParams(decision.search), body: input.body, merge: /merge-duplicates/i.test(input.prefer ?? ""), branchId: input.access.branchId });
    if (!b.ok) return deny(403, b.reason);
    decision = { ...decision, search: `?${b.params.toString()}`, clientIds: b.clientIds, parentIds: b.parentIds };
    input = { ...input, body: b.body };
  }

  if (parts[2] === "rpc") {
    const body = input.body && typeof input.body === "object" && !Array.isArray(input.body) ? input.body : {};
    return { ...decision, body: { ...(body as Record<string, unknown>), p_workspace: ws } };
  }

  if (method === "POST") {
    if (input.body === undefined || input.body === null) return deny(400, "a body is required");
    const stamp = (r: unknown) => (r && typeof r === "object" && !Array.isArray(r) ? { ...(r as Record<string, unknown>), workspace_id: ws } : r);
    return { ...decision, body: Array.isArray(input.body) ? input.body.map(stamp) : stamp(input.body) };
  }

  const params = new URLSearchParams(decision.search);
  params.delete("workspace_id");
  params.set("workspace_id", `eq.${ws}`);
  let body = input.body;
  if (method === "PATCH" || method === "PUT") {
    // a write may not try to move rows to another workspace
    const rows = bodyRows(input.body);
    if (rows.some((r) => "workspace_id" in r && r.workspace_id !== ws)) return deny(403, "rows cannot change workspace");
    if (method === "PUT") body = Array.isArray(input.body) ? input.body : { ...(input.body as Record<string, unknown>), workspace_id: ws };
  }
  return { ...decision, search: `?${params.toString()}`, ...(body !== input.body ? { body } : {}) };
}

function authorizeCore(input: {
  method: string;
  path: string; // e.g. "rest/v1/clients" or "storage/v1/object/slips/abc.png"
  search: string; // leading "?" or ""
  body: unknown; // parsed JSON body when there is one
  access: ProxyAccess;
}): ProxyDecision {
  const method = input.method.toUpperCase();
  const { access } = input;
  const isOwner = access.role === "owner";
  const canWriteFinance = isOwner || access.permissions.documents || access.permissions.accounting;
  const parts = input.path.split("/").filter(Boolean);
  const write = method !== "GET" && method !== "HEAD";

  // ── Storage is never proxied: uploads use signed URLs from /api/storage/sign
  if (parts[0] === "storage") return deny(403, "storage is not available through the proxy");

  if (parts[0] !== "rest" || parts[1] !== "v1" || !parts[2]) return deny(404, "unknown path");

  // ── RPC ────────────────────────────────────────────────────────────────
  if (parts[2] === "rpc") {
    const fn = parts[3] ?? "";
    if (!RPCS.has(fn) || method !== "POST") return deny(403, "rpc not allowed");
    return canWriteFinance ? { ok: true, search: input.search } : deny(403, "needs documents/accounting permission");
  }

  const table = parts[2];
  if (!TABLES.has(table)) return deny(403, `table "${table}" not allowed`);
  if (access.ownOnly && table !== "notifications") return deny(403, "this account only has access to its own work (/my-work)");

  let search = input.search;
  const params = new URLSearchParams(search);

  const pay = staffReadDenied(table, method, params, access);
  if (pay) return deny(403, pay);

  // login secrets never pass through here: logins live in the server-only accounts table
  // (set via /api/staff/accounts), and the old pin_hash / account link can't be read or written
  if (table === "staff" && /pin_hash|account_id/i.test(search)) return deny(403, "login fields are not available here");
  if (table === "staff" && write) {
    for (const row of bodyRows(input.body)) {
      if ("pin_hash" in row || "account_id" in row) return deny(403, "login fields are not available here");
    }
  }

  if (table === "staff" && write && !isOwner) {
    if (method !== "PATCH") return deny(403, "owner only");
    if (params.get("id") !== `eq.${access.staffId}`) return deny(403, "you can only edit your own profile");
    for (const row of bodyRows(input.body)) {
      for (const key of Object.keys(row)) {
        if (!SELF_EDITABLE_STAFF_COLUMNS.has(key)) return deny(403, `column "${key}" is owner-only`);
      }
    }
  }

  if (table === "payroll_entries" && !isOwner && !access.permissions.othersPayroll) {
    if (!write) {
      // read-your-own-only: pin the query to the caller's rows
      params.set("staff_id", `eq.${access.staffId}`);
      search = `?${params.toString()}`;
    } else if (method === "POST") {
      for (const row of bodyRows(input.body)) {
        if (row.staff_id !== access.staffId) return deny(403, "payroll rows are owner-only");
        // the page only opens this month's row; bonus, deductions and "paid" are the owner's
        for (const key of Object.keys(row)) if (!["staff_id", "period_month", "base_salary"].includes(key)) return deny(403, `column "${key}" is owner-only`);
      }
    } else {
      return deny(403, "payroll is owner-only");
    }
  }

  if (table === "leave_requests" && write) {
    if (method === "POST") {
      if (!isOwner) {
        for (const row of bodyRows(input.body)) {
          if (row.staff_id !== access.staffId) return deny(403, "you can only file your own leave");
        }
      }
    } else if (!isOwner) {
      return deny(403, "owner only");
    }
  }

  // AI Studio data (client context, writing rules, run log): owner or the studio permission;
  // the rules themselves are changed by the owner only, runs/versions are written by the server
  if ((table === "client_context" || table === "ai_playbooks" || table === "ai_playbook_versions" || table === "ai_runs") && !isOwner && !access.permissions.studio) {
    return deny(403, "needs the AI Studio permission");
  }
  if (table === "ai_playbooks" && write && !isOwner) return deny(403, "only the owner edits the writing rules");
  if ((table === "ai_runs" || table === "ai_playbook_versions") && write && !isOwner) return deny(403, "written by the server");

  // MC data (phone / Line / real names): owner or the MC permission only
  if ((table === "mc_profiles" || table === "mc_packs" || table === "mc_settings") && !isOwner && !access.permissions.mc) {
    return deny(403, "needs the MC permission");
  }
  // sheet-owned columns are written only by the sync; people edit our own fields
  if (table === "mc_profiles" && write) {
    if (method !== "PATCH") return deny(403, "profiles come from the sheet sync");
    const LOCAL = new Set(["rate_offer", "notes", "hidden", "extra_photos"]);
    for (const row of bodyRows(input.body)) for (const k of Object.keys(row)) if (!LOCAL.has(k)) return deny(403, `column "${k}" comes from the sheet`);
  }
  if (table === "mc_settings" && write && !isOwner) return deny(403, "owner only");
  if ((table === "positions") && write && !isOwner) return deny(403, "owner only");

  // Internal-only data: people in a "hide internal" position never get the
  // edit_difficulty column — not in reads, not in what a write returns, not as a filter.
  let minimalReturn = false;
  if (access.hideInternal && table !== "tasks" && (/edit_difficulty/i.test(search) || /\btasks\s*(![\w]+)?\s*\(/i.test(params.get("select") ?? ""))) {
    return deny(403, "embedding tasks is not available for this position");
  }
  if (table === "tasks" && access.hideInternal) {
    if (/edit_difficulty/i.test(params.get("order") ?? "") || [...params.entries()].some(([k, v]) => k !== "select" && /edit_difficulty/i.test(`${k}=${v}`))) {
      return deny(403, "edit_difficulty is not available");
    }
    if (write) {
      for (const row of bodyRows(input.body)) if ("edit_difficulty" in row) return deny(403, "edit_difficulty is not editable for this position");
    }
    const select = params.get("select");
    if (select === null || select.trim() === "" || select.includes("*")) {
      if (!write) return deny(403, "list the columns you need (select=…)");
    } else {
      const cols = select.split(",").map((c) => c.trim()).filter((c) => c && !/^edit_difficulty$/i.test(c));
      params.set("select", cols.join(","));
      search = `?${params.toString()}`;
    }
    if (write && (select === null || select.includes("*"))) minimalReturn = true;
  }

  if ((table === "task_settings" || table === "teams" || table === "branches") && write && !isOwner) return deny(403, "owner only");
  // revision history is written by the server routes only
  if (table === "task_revisions" && write) return deny(403, "written by the server only");

  // everyone sees (and marks read) only their own inbox; rows are created server-side
  if (table === "notifications") {
    if (method === "GET" || method === "HEAD") {
      params.set("recipient_id", `eq.${access.staffId}`);
      search = `?${params.toString()}`;
    } else if (method === "PATCH") {
      params.set("recipient_id", `eq.${access.staffId}`);
      search = `?${params.toString()}`;
      for (const row of bodyRows(input.body)) {
        for (const key of Object.keys(row)) if (key !== "read_at") return deny(403, `column "${key}" is not editable`);
      }
    } else {
      return deny(403, "notifications are created by the server");
    }
  }

  if (table === "line_channels" && !isOwner) return deny(403, "owner only");

  // team notes: everyone reads them; you write only your own (the owner may edit any)
  if (table === "notes" && write) {
    if (method === "POST") {
      for (const row of bodyRows(input.body)) if (row.author_id !== access.staffId) return deny(403, "notes are created as yourself");
    } else if (!isOwner) {
      params.set("author_id", `eq.${access.staffId}`);
      search = `?${params.toString()}`;
    }
    for (const row of bodyRows(input.body)) if (method === "PATCH" && "author_id" in row && row.author_id !== access.staffId && !isOwner) return deny(403, "cannot reassign a note");
  }

  // contracts with team members / outsource (and what they typed when signing) are the owner's only;
  // everyone else is pinned to client contracts
  if ((table === "contract_signer_info" || table === "contract_payments" || table === "contract_templates") && !isOwner) return deny(403, "owner only");
  if (table === "contract_signer_info" && write) return deny(403, "written when the contract is signed");
  if (table === "contracts" && !isOwner) {
    if (method === "POST") {
      for (const row of bodyRows(input.body)) if (row.kind !== undefined && row.kind !== "client") return deny(403, "staff contracts are owner-only");
    } else {
      params.set("kind", "eq.client");
      search = `?${params.toString()}`;
    }
  }
  if (table === "doc_counters" && write) return deny(403, "use the next_doc_no rpc");

  // the ledger holds every expense, salaries included; the reports page (financialTotals) adds it up
  if (table === "transactions" && !canWriteFinance && !access.permissions.financialTotals) {
    return deny(403, "needs the accounting or documents permission");
  }

  if (FINANCIAL_TABLES.has(table) && write && !canWriteFinance) {
    return deny(403, "needs documents/accounting permission");
  }

  return minimalReturn ? { ok: true, search, minimalReturn } : { ok: true, search };
}
