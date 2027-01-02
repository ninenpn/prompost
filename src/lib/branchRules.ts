// Branch scoping, shared by the /api/sb proxy and the server routes. Pure (unit-tested).
//
// A staff member with a branch sees only that branch's clients and everything that hangs off
// them. Staff with no branch (head office) and the owner see every branch.

// Tables whose rows carry the client's branch_id (kept by the database, migration 0073).
export const BRANCH_TABLES = new Set([
  "ai_runs",
  "client_ci",
  "client_context",
  "client_notes",
  "client_packages",
  "clients",
  "contracts",
  "invoices",
  "notes",
  "queues",
  "quotations",
  "receipts",
  "round_files",
  "task_revisions",
  "tasks",
  "transactions",
]);

const ID = /^[0-9a-f-]{36}$/i;

// Every related table a PostgREST select pulls in: "name(", "alias:name(", "name!hint(". One entry
// per "(": whatever isn't written plainly (quoted, spread) comes back as is, so it matches no allowed name.
export function embeddedTables(select: string): string[] {
  return [...select.matchAll(/([^,()]*)\(/g)].map((m) => m[1].replace(/^[^:]*:/, "").replace(/![a-z0-9_]+/gi, "").trim().toLowerCase());
}

export type BranchDecision =
  | { ok: false; reason: string }
  | {
      ok: true;
      params: URLSearchParams;
      body: unknown;
      clientIds: string[]; // the route must confirm each is a client of the caller's branch
      parentIds: string[]; // same, or already the main client of one of the branch's clients
    };

const no = (reason: string): BranchDecision => ({ ok: false, reason });

export function applyBranch(input: { method: string; table: string; params: URLSearchParams; body: unknown; merge: boolean; branchId: string }): BranchDecision {
  const { table, branchId } = input;
  const method = input.method.toUpperCase();
  const params = new URLSearchParams(input.params);
  const scoped = BRANCH_TABLES.has(table);

  // a related table inside a read is not filtered by branch, so only the ones that can't lead
  // out of the branch: a row's own client, or the shared package list
  const allowed = scoped && table !== "clients" ? ["clients", "packages"] : [];
  for (const name of embeddedTables(params.get("select") ?? "")) if (!allowed.includes(name)) return no("this related data is not available to a branch account");

  if (!scoped) return { ok: true, params, body: input.body, clientIds: [], parentIds: [] };

  const clientIds = new Set<string>();
  const parentIds = new Set<string>();
  let body = input.body;
  if (method === "POST" || method === "PATCH" || method === "PUT") {
    if (method === "PUT") return no("not available to a branch account");
    const rows = (Array.isArray(body) ? body : [body]).filter((r): r is Record<string, unknown> => !!r && typeof r === "object");
    for (const row of rows) {
      if ("branch_id" in row && row.branch_id !== branchId) return no("you can only work in your own branch");
      if (input.merge && "id" in row) return no("overwriting rows is not allowed here");
      if (table === "clients") {
        if (row.parent_id != null) {
          if (typeof row.parent_id !== "string" || !ID.test(row.parent_id)) return no("invalid client");
          parentIds.add(row.parent_id);
        }
        continue;
      }
      if (row.client_id != null) {
        if (typeof row.client_id !== "string" || !ID.test(row.client_id)) return no("invalid client");
        clientIds.add(row.client_id);
      } else if (method === "POST" && table !== "transactions" && table !== "notes") return no("a client is required");
    }
    // new clients, and income/expenses without a client, belong to the branch of whoever adds them
    if (method === "POST" && (table === "clients" || table === "transactions")) {
      const stamp = (r: unknown) => (r && typeof r === "object" ? { ...(r as Record<string, unknown>), branch_id: branchId } : r);
      body = Array.isArray(body) ? body.map(stamp) : stamp(body);
      const columns = params.get("columns");
      if (columns && !/\bbranch_id\b/.test(columns)) params.set("columns", `${columns},"branch_id"`);
    }
  }
  if (method !== "POST") {
    // team notes that aren't about a client are shared by everyone
    if (table === "notes") params.append("or", `(branch_id.eq.${branchId},client_id.is.null)`);
    else {
      params.delete("branch_id");
      params.set("branch_id", `eq.${branchId}`);
    }
  }
  return { ok: true, params, body, clientIds: [...clientIds], parentIds: [...parentIds] };
}
