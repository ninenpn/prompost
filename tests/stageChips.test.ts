import test from "node:test";
import assert from "node:assert/strict";
import { inStageChip } from "../src/lib/stageChips.ts";

test("revision and Drive chips follow what the editor sees", () => {
  assert.equal(inStageChip({ type: "edit", revisionCount: 2 }, "_revise"), true);
  assert.equal(inStageChip({ type: "edit", revisionCount: 0 }, "_revise"), false);
  assert.equal(inStageChip({ type: "approved", finalUrl: "" }, "_drive"), true);
  assert.equal(inStageChip({ type: "approved", finalUrl: "https://drive.google.com/x" }, "_drive"), false);
});

test("unknown stages fall under อื่นๆ", () => {
  assert.equal(inStageChip({ type: "legacy" }, "other"), true);
  assert.equal(inStageChip({ type: "edit" }, "other"), false);
});
