import assert from "node:assert/strict";
import { test } from "node:test";
import { changedFields } from "../src/lib/workflow.ts";

test("saving an old form writes only what was edited", () => {
  const loaded = { type: "pending", status: "waiting", notes: "", shots: ["ก"], editorId: undefined as string | undefined };
  assert.deepEqual(changedFields(loaded, { ...loaded, notes: "ใหม่" }), { notes: "ใหม่" });
  assert.deepEqual(changedFields(loaded, { ...loaded, shots: ["ก"] }), {});
  assert.deepEqual(changedFields(loaded, { ...loaded, editorId: "e" }), { editorId: "e" });
});
