import assert from "node:assert/strict";
import { test } from "node:test";
import { clientReviewMessage, extractPersonCode, lineKind, lineRecipients, sendAfter, staffMessage } from "../src/lib/lineFlow.ts";

const e = (kind: string, toStage?: string) => ({ kind, toStage, taskTitle: "คลิป 1", clientName: "ร้านก" }) as Parameters<typeof lineKind>[0];

test("only the moments in the flow send a message", () => {
  assert.equal(lineKind(e("handoff", "edit"), "edit"), "edit");
  assert.equal(lineKind(e("editor_assigned"), "plan"), null);
  assert.equal(lineKind(e("handoff", "qc"), "qc"), "review");
  assert.equal(lineKind(e("handoff", "shoot"), "shoot"), null);
  assert.equal(lineKind(e("client_revise", "edit"), "edit"), "revise");
  assert.equal(lineKind(e("client_revise", "plan"), "plan"), null);
  assert.equal(lineKind(e("client_pass"), "approved"), "approved");
  assert.equal(lineKind(e("assigned"), "edit"), "edit");
  assert.equal(lineKind(e("assigned"), "shoot"), null);
});

test("who hears it: the keeper falls back to manager then owner, never the person who did it", () => {
  const w = { editorId: "ed", managerId: "mg", ownerId: "ow" };
  assert.deepEqual(lineRecipients("review", e("handoff", "qc"), w), ["mg"]);
  assert.deepEqual(lineRecipients("review", e("handoff", "qc"), { ownerId: "ow" }), ["ow"]);
  assert.deepEqual(lineRecipients("revise", e("qc_revise"), { ...w, assigneeId: "as" }), ["ed"]);
  assert.deepEqual(lineRecipients("revise", e("client_revise"), { ...w, assigneeId: "as" }), ["ed", "as"]);
  assert.deepEqual(lineRecipients("edit", e("handoff", "edit"), { ...w, actorId: "ed" }), []);
});

test("messages carry the brief, the 4K warning and the right page", () => {
  const c = { clientName: "ร้านก", title: "คลิป 1", round: 2, brief: "เปลี่ยนเพลง", needs4k: true, isEditor: true, ownOnly: true, taskId: "t1", editDate: "2027-01-05" };
  const m = staffMessage("revise", c);
  assert.match(m, /รอบที่ 2/);
  assert.match(m, /เปลี่ยนเพลง/);
  assert.match(m, /4K/);
  assert.match(m, /\/my-work$/);
  assert.match(staffMessage("review", { ...c, ownOnly: false }), /\/v2\/review$/);
  assert.match(clientReviewMessage(["ก", "ข"], "https://x/review"), /2 คลิป/);
});

test("quiet hours in Thailand", () => {
  const at = (iso: string) => sendAfter(new Date(iso), 8, 22).toISOString();
  assert.equal(at("2027-01-03T05:00:00Z"), "2027-01-03T05:00:00.000Z"); // 12:00
  assert.equal(at("2027-01-02T23:00:00Z"), "2027-01-03T01:00:00.000Z"); // 06:00 → 08:00 today
  assert.equal(at("2027-01-03T16:00:00Z"), "2027-01-04T01:00:00.000Z"); // 23:00 → 08:00 tomorrow
});

test("link codes are read from what people type", () => {
  assert.equal(extractPersonCode("ppl-abcd2345"), "PPL-ABCD2345");
  assert.equal(extractPersonCode("รหัส PPL-ABCD2345 ครับ"), "PPL-ABCD2345");
  for (const no of ["PP-123456", "XPPL-ABCD2345", "PPL-ABCD23456", "PPL-ABC"]) assert.equal(extractPersonCode(no), null, no);
});
