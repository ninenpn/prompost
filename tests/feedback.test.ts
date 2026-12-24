import { test } from "node:test";
import assert from "node:assert/strict";
import { EVENTS, SKIP, average, checkFeedback, getEvent, toCsv, type Answers } from "../src/lib/feedback.ts";
import { RESERVED_SLUGS } from "../src/lib/slug.ts";

const ev = EVENTS["bk-outing"];
function full(): Answers {
  const a: Answers = {};
  for (const q of ev.questions) {
    if (q.kind === "score") a[q.key] = 5;
    if (q.kind === "ratings") a[q.key] = Object.fromEntries(q.items.map(([k]) => [k, 4]));
    if (q.kind === "single") a[q.key] = q.options[0][0];
  }
  return a;
}

test("a full answer passes; comments are optional and unknown keys are dropped", () => {
  const c = checkFeedback(ev, { ...full(), junk: "x", liked: "  สนุก " });
  assert.ok(c.ok);
  if (c.ok) {
    assert.equal(c.value.liked, "สนุก");
    assert.ok(!("junk" in c.value) && !("improve" in c.value));
  }
});

test("missing or invalid ratings are reported; skipping an activity is fine", () => {
  const a = full();
  (a.activities as Record<string, unknown>).star = SKIP;
  assert.ok(checkFeedback(ev, a).ok);
  for (const v of [undefined, 0, 6, 2.5, "5"]) {
    (a.activities as Record<string, unknown>).star = v;
    const c = checkFeedback(ev, a);
    assert.ok(!c.ok && c.key === "activities");
  }
  const none = checkFeedback(ev, null);
  assert.ok(!none.ok && none.key === "overall");
});

test("averages leave out people who did not join", () => {
  assert.deepEqual(average([5, 3, SKIP, undefined]), { avg: 4, n: 2 });
  assert.deepEqual(average([SKIP]), { avg: null, n: 0 });
});

test("CSV has one column per question and never contains a live formula", () => {
  const csv = toCsv(ev, [{ id: "1", name: '=HYPERLINK("x")', team: "", answers: full(), createdAt: "2026-12-24T05:00:00Z" }]);
  const [head, row] = csv.split("\r\n");
  assert.equal(head.split('","').length, row.split('","').length);
  assert.ok(row.includes(`"'=HYPERLINK(""x"")"`));
});

test("unknown events are refused and /feedback can't be a client's link", () => {
  assert.equal(getEvent("nope"), null);
  assert.equal(getEvent("constructor"), null);
  assert.ok(RESERVED_SLUGS.has("feedback"));
});
