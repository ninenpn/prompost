// The LINE message flow: who hears about what, what it says, and when it may be sent. Pure (unit-tested).
import type { NotifyEvent } from "./notify.ts";

export const APP_URL = "https://prompost.app";

export type LineKind = "edit" | "review" | "revise" | "approved";

// Which events are worth a personal message (the bell in the app keeps everything else).
export function lineKind(e: NotifyEvent, stage: string): LineKind | null {
  if (e.kind === "handoff" && e.toStage === "edit" && stage === "edit") return "edit";
  // a clip given to someone while it is already in editing (new tasks start there without a hand-off)
  if ((e.kind === "editor_assigned" || e.kind === "assigned") && stage === "edit") return "edit";
  if (e.kind === "handoff" && e.toStage === "qc" && stage === "qc") return "review";
  if ((e.kind === "qc_revise" || e.kind === "client_revise") && stage === "edit") return "revise";
  if (e.kind === "client_pass") return "approved";
  return null;
}

export type Who = { actorId?: string; assigneeId?: string | null; editorId?: string | null; managerId?: string | null; ownerId?: string | null };

// The person looking after the clip: the responsible person, else the client's manager, else the owner.
export function lineRecipients(kind: LineKind, e: NotifyEvent, w: Who): string[] {
  const editor = w.editorId ?? w.assigneeId;
  const keeper = w.assigneeId ?? w.managerId ?? w.ownerId;
  const ids =
    kind === "edit" ? [editor]
    : kind === "review" ? [keeper]
    : kind === "revise" ? [editor, ...(e.kind === "client_revise" ? [keeper] : [])]
    : [keeper, editor]; // approved: the editor still puts the file on Drive
  return [...new Set(ids.filter((id): id is string => Boolean(id) && id !== w.actorId))];
}

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n)}…` : s);
const dateTh = (iso?: string | null) => (iso ? new Date(`${iso.slice(0, 10)}T12:00:00+07:00`).toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }) : "");

export type MessageContext = { clientName: string; title: string; editDate?: string | null; round?: number; brief?: string; needs4k?: boolean; isEditor: boolean; ownOnly: boolean; taskId: string };

export function staffMessage(kind: LineKind, c: MessageContext): string {
  const who = `${c.clientName} · ${c.title}`;
  const page = c.ownOnly ? `${APP_URL}/my-work` : kind === "edit" ? `${APP_URL}/tasks/${c.taskId}` : `${APP_URL}/v2/review`;
  const head =
    kind === "edit" ? `🎬 งานตัดต่อเข้าคิว\n${who}`
    : kind === "review" ? `👀 ดราฟมาแล้ว รอตรวจ\n${who}`
    : kind === "revise" ? `✏️ สั่งแก้ รอบที่ ${c.round ?? 1}\n${who}`
    : `✅ ลูกค้าอนุมัติแล้ว\n${who}${c.isEditor ? "\nส่งไฟล์ Final ขึ้น Drive แล้ววางลิงก์ในระบบ" : ""}`;
  return [
    head,
    kind !== "review" && kind !== "approved" && c.editDate ? `กำหนดส่ง: ${dateTh(c.editDate)}` : "",
    c.needs4k && c.isEditor && kind !== "review" ? "⚠️ ลูกค้ารายนี้ต้องการไฟล์ 4K" : "",
    kind === "revise" && c.brief ? `\nที่ต้องแก้:\n${clip(c.brief.trim(), 900)}` : "",
    `\n${page}`,
  ].filter(Boolean).join("\n");
}

export const clientReviewMessage = (titles: string[], link: string, reminder = false) =>
  [
    reminder ? `⏰ มีคลิปรอคุณตรวจอยู่ ${titles.length} คลิป` : `🎬 มี ${titles.length} คลิปรอคุณตรวจ`,
    ...titles.slice(0, 10).map((t) => `• ${clip(t, 80)}`),
    titles.length > 10 ? `และอีก ${titles.length - 10} คลิป` : "",
    `\nดูและอนุมัติได้ที่\n${link}`,
  ].filter(Boolean).join("\n");

export const clientFinalMessage = (title: string, url: string) => `📦 ไฟล์คลิปพร้อมดาวน์โหลดแล้ว\n${clip(title, 120)}\n\n${url}`;

// Quiet hours in Thailand: a message made outside from..to waits until the next "from".
export function sendAfter(now: Date, from: number, to: number): Date {
  const local = new Date(now.getTime() + 7 * 3600_000);
  const h = local.getUTCHours();
  if (h >= from && h < to) return now;
  const day = h >= to ? 1 : 0;
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + day, from) - 7 * 3600_000);
}

export const STAFF_HOURS = [8, 22] as const;
export const CLIENT_HOURS = [9, 20] as const;

// one-time link codes: no 0/O/1/I, typed or pre-filled into the chat
export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const extractPersonCode = (text: string | undefined) => {
  const m = /(?:^|[^A-Z0-9])PPL-([A-HJ-NP-Z2-9]{8})(?![A-Z0-9])/i.exec(text ?? "");
  return m ? `PPL-${m[1].toUpperCase()}` : null;
};
