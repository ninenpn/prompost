// SERVER-ONLY. Linking LINE chats to people and clients, and the send queue.
import { createHash, randomInt } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { workspaceDb, type WorkspaceDb } from "@/lib/supabase/workspaceDb";
import { lineEnabledFor, lineTokenSet } from "@/lib/lineDigest";
import type { NotifyContext, NotifyEvent } from "@/lib/notify";
import {
  APP_URL, CLIENT_HOURS, CODE_ALPHABET, STAFF_HOURS, clientFinalMessage, clientReviewMessage, lineKind, lineRecipients, sendAfter, staffMessage,
} from "@/lib/lineFlow";

const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const CODE_MINUTES = 15;
const REVIEW_BATCH_MINUTES = 10; // several clips passing QC together become one message to the client

export type Target = { staffId: string } | { clientId: string };

export async function createLinkCode(workspaceId: string, target: Target): Promise<string> {
  const code = `PPL-${Array.from({ length: 8 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("")}`;
  const db = workspaceDb(workspaceId);
  const col = "staffId" in target ? { staff_id: target.staffId } : { client_id: target.clientId };
  await db.from("line_link_codes").delete().match(col); // only the newest code works
  const { error } = await db.from("line_link_codes").insert({ code_hash: hash(code), ...col, expires_at: new Date(Date.now() + CODE_MINUTES * 60_000).toISOString() });
  if (error) throw error;
  return code;
}

// "https://line.me/R/oaMessage/…": opens our OA's chat with the code already typed
let basicId: string | null = null;
export async function chatLink(code: string): Promise<string | null> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return null;
  if (!basicId) {
    const r = await fetch("https://api.line.me/v2/bot/info", { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
    basicId = r?.ok ? ((await r.json()) as { basicId?: string }).basicId ?? null : null;
  }
  return basicId ? `https://line.me/R/oaMessage/${encodeURIComponent(basicId)}/?${encodeURIComponent(code)}` : null;
}

// A code typed into a chat. Staff codes work only in a 1:1 chat; client codes also in a group.
export async function redeemCode(code: string, chatId: string, isGroup: boolean): Promise<string> {
  const admin = createAdminClient();
  const { data: row } = await admin.from("line_link_codes").select("*").eq("code_hash", hash(code)).is("used_at", null).gt("expires_at", new Date().toISOString()).maybeSingle();
  if (!row) return "❌ รหัสไม่ถูกต้องหรือหมดอายุแล้ว\nกดขอรหัสใหม่ในระบบอีกครั้ง";
  if (row.staff_id && isGroup) return "รหัสของพนักงานต้องส่งในแชตส่วนตัวกับบัญชีนี้เท่านั้น";
  // claim the code first: it must work once
  const { data: claimed } = await admin.from("line_link_codes").update({ used_at: new Date().toISOString() }).eq("code_hash", row.code_hash).is("used_at", null).select("code_hash");
  if (!claimed?.length) return "❌ รหัสนี้ถูกใช้ไปแล้ว";
  const db = workspaceDb(row.workspace_id);
  const col = row.staff_id ? { staff_id: row.staff_id } : { client_id: row.client_id };
  await db.from("line_links").update({ active: false }).match({ ...col, active: true });
  const { error } = await db.from("line_links").insert({ ...col, chat_type: isGroup ? "group" : "user", chat_id: chatId });
  if (error) return "เชื่อมไม่สำเร็จ ลองขอรหัสใหม่";
  const { data: who } = row.staff_id
    ? await db.from("staff").select("name").eq("id", row.staff_id).maybeSingle()
    : await db.from("clients").select("name").eq("id", row.client_id).maybeSingle();
  return `✅ เชื่อมแล้วกับ "${who?.name ?? ""}"\nจะได้รับแจ้งเตือนงานที่นี่ (ยกเลิกได้ในระบบ)`;
}

export async function unlinkChat(chatId: string) {
  await createAdminClient().from("line_links").update({ active: false }).eq("chat_id", chatId).eq("active", true);
}

type Queued = { link_id: string; task_id: string | null; kind: string; dedupe_key: string; stage_key: string; body: string; send_after: string };

async function queue(db: WorkspaceDb, rows: Queued[]) {
  if (!rows.length) return;
  const { error } = await db.from("line_outbox").upsert(rows, { onConflict: "workspace_id,dedupe_key", ignoreDuplicates: true });
  if (error) console.error("line queue", error.message);
}

const clientLink = (c: { slug: string | null; portal_token: string }) => `${APP_URL}${c.slug ? `/${c.slug}` : `/portal/${c.portal_token}`}/review`;

// Called for every task event, after the in-app notifications.
export async function queueTaskLine(db: WorkspaceDb, e: NotifyEvent, ctx: NotifyContext, taskId: string) {
  if (!lineTokenSet() || !(await lineEnabledFor(db.workspaceId))) return;
  const { data: t } = await db
    .from("tasks")
    .select("id, title, type, edit_date, revision_count, revision_brief, stage_at, client_id, clients(name, slug, portal_token, portal_enabled, line_notify, needs_4k, category)")
    .eq("id", taskId)
    .maybeSingle();
  if (!t) return;
  const client = (Array.isArray(t.clients) ? t.clients[0] : t.clients) as { name: string; slug: string | null; portal_token: string; portal_enabled: boolean; line_notify: boolean; needs_4k: boolean; category: string } | null;
  const stageKey = t.stage_at ?? "";
  const now = new Date();

  // the client: their clip is ready to check
  if (e.kind === "handoff" && e.toStage === "pending" && t.type === "pending" && client?.line_notify && client.portal_enabled && !client.category) {
    const { data: link } = await db.from("line_links").select("id").eq("client_id", t.client_id).eq("active", true).maybeSingle();
    if (link) {
      const at = sendAfter(new Date(now.getTime() + REVIEW_BATCH_MINUTES * 60_000), ...CLIENT_HOURS);
      await queue(db, [{ link_id: link.id, task_id: t.id, kind: "client_review", dedupe_key: `client_review:${t.id}:${stageKey}`, stage_key: stageKey, body: t.title, send_after: at.toISOString() }]);
    }
  }

  const kind = lineKind(e, t.type);
  if (!kind) return;
  const { data: owner } = await db.from("staff").select("id").eq("role", "owner").eq("is_active", true).order("created_at").limit(1).maybeSingle();
  const ids = lineRecipients(kind, e, { ...ctx, ownerId: owner?.id });
  if (!ids.length) return;
  const [{ data: links }, { data: people }] = await Promise.all([
    db.from("line_links").select("id, staff_id").in("staff_id", ids).eq("active", true),
    db.from("staff").select("id, permissions, is_active").in("id", ids),
  ]);
  const at = sendAfter(now, ...STAFF_HOURS).toISOString();
  await queue(
    db,
    (links ?? []).flatMap((l) => {
      const person = (people ?? []).find((p) => p.id === l.staff_id);
      if (!person?.is_active) return [];
      const body = staffMessage(kind, {
        clientName: client?.name ?? "", title: t.title, editDate: t.edit_date, round: t.revision_count, brief: t.revision_brief ?? e.brief, needs4k: client?.needs_4k,
        isEditor: l.staff_id === (ctx.editorId ?? ctx.assigneeId), ownOnly: Boolean((person.permissions as { ownOnly?: boolean } | null)?.ownOnly), taskId: t.id,
      });
      return [{ link_id: l.id, task_id: t.id, kind, dedupe_key: `${kind}:${t.id}:${stageKey}:${l.id}`, stage_key: stageKey, body, send_after: at }];
    }),
  );
  await flushLine();
}

// The final file is on Drive: the client gets the download link.
export async function queueClientFinal(db: WorkspaceDb, task: { id: string; title: string; client_id: string }, url: string) {
  if (!lineTokenSet() || !(await lineEnabledFor(db.workspaceId))) return;
  const { data: c } = await db.from("clients").select("line_notify, category").eq("id", task.client_id).maybeSingle();
  if (!c?.line_notify || c.category) return;
  const { data: link } = await db.from("line_links").select("id").eq("client_id", task.client_id).eq("active", true).maybeSingle();
  if (!link) return;
  await queue(db, [{ link_id: link.id, task_id: task.id, kind: "client_final", dedupe_key: `client_final:${task.id}:${url}`, stage_key: "", body: clientFinalMessage(task.title, url), send_after: sendAfter(new Date(), ...CLIENT_HOURS).toISOString() }]);
  await flushLine();
}

// Clips a client has not looked at for two days: one reminder each.
export async function queueClientReminders(now = new Date()) {
  const admin = createAdminClient();
  const { data: links } = await admin.from("line_links").select("id, workspace_id, client_id, clients(line_notify, portal_enabled, category)").eq("active", true).not("client_id", "is", null);
  for (const l of links ?? []) {
    const c = (Array.isArray(l.clients) ? l.clients[0] : l.clients) as { line_notify: boolean; portal_enabled: boolean; category: string } | null;
    if (!c?.line_notify || !c.portal_enabled || c.category) continue;
    const db = workspaceDb(l.workspace_id);
    const { data: waiting } = await db.from("tasks").select("id, title, stage_at").eq("client_id", l.client_id).eq("type", "pending").eq("stage_at_approx", false).lt("stage_at", new Date(now.getTime() - 48 * 3600_000).toISOString());
    const at = sendAfter(now, ...CLIENT_HOURS).toISOString();
    await queue(db, (waiting ?? []).map((t) => ({ link_id: l.id, task_id: t.id, kind: "client_remind", dedupe_key: `client_remind:${t.id}:${t.stage_at}`, stage_key: t.stage_at, body: t.title, send_after: at })));
  }
}

async function push(to: string, text: string, retryKey: string): Promise<{ ok: boolean; retry: boolean; error: string }> {
  const res = await fetch("https://api.line.me/v2/bot/message/push", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`, "X-Line-Retry-Key": retryKey },
    body: JSON.stringify({ to, messages: [{ type: "text", text: text.slice(0, 4900) }] }),
  }).catch(() => null);
  if (!res) return { ok: false, retry: true, error: "network" };
  if (res.ok || res.status === 409) return { ok: true, retry: false, error: "" }; // 409: LINE already accepted this retry key
  return { ok: false, retry: res.status === 429 || res.status >= 500, error: `${res.status} ${(await res.text()).slice(0, 200)}` };
}

type Row = { id: string; workspace_id: string; link_id: string; task_id: string | null; kind: string; stage_key: string; body: string; attempts: number; retry_key: string };
const BATCHED = new Set(["client_review", "client_remind"]);

// Send whatever is due. Safe to call from anywhere, any time: rows are claimed one sender at a time.
export async function flushLine(max = 50): Promise<{ sent: number; failed: number; skipped: number }> {
  const result = { sent: 0, failed: 0, skipped: 0 };
  if (!lineTokenSet()) return result;
  const admin = createAdminClient();
  const { data, error } = await admin.rpc("claim_line_outbox", { max_rows: max });
  if (error || !data?.length) return result;
  const rows = data as Row[];
  const [{ data: links }, { data: tasks }] = await Promise.all([
    admin.from("line_links").select("id, chat_id, active, client_id, clients(slug, portal_token)").in("id", rows.map((r) => r.link_id)),
    admin.from("tasks").select("id, stage_at").in("id", rows.flatMap((r) => (r.task_id ? [r.task_id] : []))),
  ]);
  const done = (ids: string[], patch: Record<string, unknown>) => admin.from("line_outbox").update(patch).in("id", ids);

  // drop what is no longer true, then group a client's clips into one message
  const groups = new Map<string, Row[]>();
  for (const r of rows) {
    const link = links?.find((l) => l.id === r.link_id);
    const stale = r.stage_key && r.task_id && Date.parse(tasks?.find((t) => t.id === r.task_id)?.stage_at ?? "") !== Date.parse(r.stage_key);
    if (!link?.active || stale || !(await lineEnabledFor(r.workspace_id))) {
      await done([r.id], { status: "skipped" });
      result.skipped++;
      continue;
    }
    const key = BATCHED.has(r.kind) ? `${r.kind}:${r.link_id}` : r.id;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  for (const group of groups.values()) {
    const first = group[0];
    const link = links!.find((l) => l.id === first.link_id)!;
    const c = (Array.isArray(link.clients) ? link.clients[0] : link.clients) as { slug: string | null; portal_token: string } | null;
    const text = BATCHED.has(first.kind) ? clientReviewMessage(group.map((g) => g.body), clientLink(c!), first.kind === "client_remind") : first.body;
    const sent = await push(link.chat_id, text, first.retry_key);
    const ids = group.map((g) => g.id);
    if (sent.ok) {
      await done(ids, { status: "sent", sent_at: new Date().toISOString(), error: "" });
      result.sent++;
    } else if (sent.retry && first.attempts < 5) {
      await done(ids, { status: "queued", error: sent.error, send_after: new Date(Date.now() + first.attempts * 10 * 60_000).toISOString() });
    } else {
      await done(ids, { status: "failed", error: sent.error });
      result.failed++;
    }
  }
  return result;
}
