import assert from "node:assert/strict";
import { test } from "node:test";
import { embeddedTables } from "../src/lib/branchRules.ts";
import { clientStatus, statusByClient, workFacts } from "../src/lib/clientStatus.ts";
import { authorizeProxyRequest, type ProxyAccess } from "../src/lib/supabase/proxyRules.ts";

const A = "b0000000-0000-4000-8000-00000000000a";
const B = "b0000000-0000-4000-8000-00000000000b";
const C1 = "c0000000-0000-4000-8000-000000000001";
const perms = { documents: true, accounting: true, othersPayroll: false, mc: true, studio: true };
const scoped: ProxyAccess = { staffId: "s1", role: "staff", workspaceId: "ws", branchId: A, permissions: perms };
const central: ProxyAccess = { ...scoped, branchId: null };
const owner: ProxyAccess = { ...scoped, role: "owner" };
const run = (access: ProxyAccess, method: string, table: string, search = "", body?: unknown, prefer = "") =>
  authorizeProxyRequest({ method, path: `rest/v1/${table}`, search, body, access, prefer, hasBody: body !== undefined, contentType: "application/json" });
const q = (d: ReturnType<typeof run>) => new URLSearchParams(d.ok ? d.search : "");

const DATA = ["clients", "client_ci", "client_context", "client_notes", "client_packages", "contracts", "invoices", "queues", "quotations", "receipts", "round_files", "task_revisions", "tasks", "transactions", "ai_runs"];

test("a branch account reads only its branch, whatever filter it sends", () => {
  for (const t of DATA) assert.deepEqual(q(run(scoped, "GET", t, `?select=*&branch_id=eq.${B}`)).getAll("branch_id"), [`eq.${A}`], t);
  for (const t of ["clients", "tasks", "receipts"]) for (const m of ["PATCH", "DELETE"]) assert.equal(q(run(scoped, m, t, "?id=eq.x", m === "PATCH" ? { notes: "x" } : undefined)).get("branch_id"), `eq.${A}`);
});

test("head office and the owner are not limited", () => {
  for (const who of [central, owner]) assert.equal(q(run(who, "GET", "clients", "?select=*")).has("branch_id"), false);
});

test("team notes: own branch plus the ones not about a client", () => {
  assert.equal(q(run(scoped, "GET", "notes", "?select=id")).get("or"), `(branch_id.eq.${A},client_id.is.null)`);
});

test("related tables can't be used to look into another branch", () => {
  assert.deepEqual(embeddedTables("id, x:tasks!fk ( title ), clients(name)"), ["tasks", "clients"]);
  assert.equal(run(scoped, "GET", "packages", "?select=name,client_packages(amount)").ok, false);
  assert.equal(run(scoped, "GET", "staff", "?select=name,tasks!tasks_assignee_id_fkey(title)").ok, false);
  assert.equal(run(scoped, "GET", "clients", "?select=name,clients(name)").ok, false);
  assert.equal(run(scoped, "GET", "client_notes", "?select=note,clients ( name )").ok, true);
  assert.equal(run(central, "GET", "packages", "?select=name,client_packages(amount)").ok, true);
});

test("new rows: the client is handed back for checking; new clients get the branch", () => {
  const t = run(scoped, "POST", "tasks", "", [{ title: "t", client_id: C1 }]);
  assert.deepEqual(t.ok && t.clientIds, [C1]);
  assert.equal(run(scoped, "POST", "tasks", "", [{ title: "t" }]).ok, false);
  assert.equal(run(scoped, "POST", "tasks", "", [{ title: "t", client_id: "x),id.in.(y" }]).ok, false);
  const c = run(scoped, "POST", "clients", "", { name: "n" });
  assert.deepEqual(c.ok && c.body, { name: "n", branch_id: A, workspace_id: "ws" });
  const x = run(scoped, "POST", "transactions", "", { amount: 1 });
  assert.deepEqual(x.ok && x.body, { amount: 1, branch_id: A, workspace_id: "ws" });
  const moved = run(scoped, "PATCH", "tasks", "?id=eq.x", { client_id: C1 });
  assert.deepEqual(moved.ok && moved.clientIds, [C1]);
  const parent = run(scoped, "PATCH", "clients", "?id=eq.x", { parent_id: C1 });
  assert.deepEqual(parent.ok && parent.parentIds, [C1]);
});

test("nobody in a branch can move a client out, or overwrite a row by id", () => {
  assert.equal(run(scoped, "PATCH", "clients", "?id=eq.x", { branch_id: B }).ok, false);
  assert.equal(run(scoped, "PATCH", "clients", "?id=eq.x", { branch_id: null }).ok, false);
  assert.equal(run(scoped, "POST", "client_context", "", { id: "1", client_id: C1, key: "k" }, "resolution=merge-duplicates").ok, false);
  assert.equal(run(scoped, "POST", "client_context", "", { client_id: C1, key: "k" }, "resolution=merge-duplicates").ok, true);
  assert.equal(run(scoped, "PATCH", "staff", "?id=eq.s1", { branch_id: null }).ok, false);
});

test("branches: everyone reads, the owner edits", () => {
  assert.equal(run(scoped, "GET", "branches", "?select=*").ok, true);
  assert.equal(run(central, "POST", "branches", "", { name: "x" }).ok, false);
  assert.equal(run(owner, "POST", "branches", "", { name: "x" }).ok, true);
});

const clips = (n: number, type: string) => Array.from({ length: n }, () => ({ type }));
test("client status from the clips", () => {
  const s = (stages: { type: string }[], bought: number[], c = {}, needs = false) => clientStatus(c, workFacts(stages, bought.map((clipCount) => ({ clipCount }))), needs);
  assert.equal(s([], [20]), "active"); // bought, not started
  assert.equal(s([...clips(19, "posted"), ...clips(1, "edit")], [20]), "active");
  assert.equal(s([...clips(15, "posted"), ...clips(5, "approved")], [20]), "done");
  assert.equal(s(clips(20, "posted"), [20, 20]), "active"); // renewed, new clips not in yet
  assert.equal(s(clips(18, "posted"), [20]), "active"); // still owes two
  assert.equal(s(clips(5, "posted"), []), "done");
  assert.equal(s(clips(20, "posted"), [20], {}, true), "active"); // still to put on Drive
  assert.equal(s(clips(20, "posted"), [20], { category: "ช่องเรา" }), "active");
  assert.equal(s(clips(1, "edit"), [20], { lifecycle: "ended" }), "ended"); // set by hand wins
});

test("status map keeps each client's own work apart", () => {
  const m = statusByClient(
    [{ id: "a" }, { id: "b", lifecycle: "finished" }],
    [{ clientId: "a", type: "edit" }, { clientId: "b", type: "posted" }],
    [{ clientId: "b", packageId: "p" }],
    [{ id: "p", clipCount: 1 }],
  );
  assert.deepEqual(m, { a: { status: "active", auto: "active", rounds: 0 }, b: { status: "finished", auto: "done", rounds: 1 } });
});
