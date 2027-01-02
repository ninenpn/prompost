import assert from "node:assert/strict";
import { test } from "node:test";
import { daysSince, waitLevel } from "../src/lib/waiting.ts";

test("days are counted by the Thai calendar", () => {
  const now = new Date("2027-01-03T03:00:00Z"); // 10:00 on the 3rd
  assert.equal(daysSince("2027-01-02T18:00:00Z", now), 0); // 01:00 on the 3rd
  assert.equal(daysSince("2027-01-02T16:00:00Z", now), 1); // 23:00 on the 2nd
  assert.equal(daysSince("2026-12-27T05:00:00Z", now), 7);
  assert.equal(daysSince("2027-01-09T00:00:00Z", now), 0);
  assert.deepEqual([0, 2, 3, 6, 7].map(waitLevel), ["ok", "ok", "slow", "slow", "late"]);
});
