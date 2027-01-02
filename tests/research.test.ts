import assert from "node:assert/strict";
import { test } from "node:test";
import { clipUrl, dayToClip, embedUrl, ideaToClip, parseAccount, parseChannel, parsePlan, parseSearch, scriptText, summarize, type Clip, type PlanDay } from "../src/lib/research.ts";
import { validateNewTasks } from "../src/lib/aiApi.ts";
import { authorizeProxyRequest } from "../src/lib/supabase/proxyRules.ts";

const good = (r: ReturnType<typeof parseSearch>) => {
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};

test("search form: limits, defaults and allowed choices", () => {
  assert.equal(parseSearch({ topic: " a " }).ok, false);
  const { brief } = good(parseSearch({ topic: "คาเฟ่", business: ["คาเฟ่", "<x>"], clips: "99", days: "", market: "mars", platforms: ["tiktok", "vimeo"] }));
  assert.deepEqual([brief.business, brief.clips, brief.days, brief.market, brief.platforms], [["คาเฟ่"], 15, 180, "both", ["tiktok"]]);
  assert.deepEqual(good(parseSearch({ topic: "คาเฟ่", platforms: [] })).brief.platforms, ["youtube", "tiktok", "instagram"]);
  assert.equal(parseSearch({ topic: "คาเฟ่", urls: "https://youtu.be/abcdefghijk https://evil.test/x" }).ok, false);
});

test("clip links: only https on known video sites", () => {
  assert.ok(clipUrl("https://www.tiktok.com/@a/video/1234567890"));
  for (const u of ["http://youtube.com/x", "javascript:alert(1)", "https://youtube.com.evil.test/", "https://user@youtube.com/", "https://youtube.com:8080/", "x"]) assert.equal(clipUrl(u), null, u);
});

test("channel accounts from links and handles", () => {
  assert.deepEqual(parseAccount("https://www.tiktok.com/@shop.th?lang=th", "youtube"), { platform: "tiktok", handle: "shop.th" });
  assert.deepEqual(parseAccount("instagram.com/shop_th/", ""), { platform: "instagram", handle: "shop_th" });
  assert.deepEqual(parseAccount("@shop", "youtube"), { platform: "youtube", handle: "shop" });
  const id = `UC${"a".repeat(22)}`;
  assert.deepEqual(parseAccount(`https://youtube.com/channel/${id}`, ""), { platform: "youtube", handle: id });
  for (const bad of ["", "https://instagram.com/reel/abc", "https://evil.test/@a", "ร้านกาแฟ", "https://tiktok.com/%E0%A4%A"]) assert.equal(parseAccount(bad, "tiktok"), null, bad);
  assert.equal(parseAccount("@shop", "vimeo"), null);
  assert.equal(parseChannel({ account: "@shop", platform: "tiktok" }).ok, true);
});

test("plans: dates must be real and events inside the plan", () => {
  const src = { id: "s", title: "ช่อง", brief: { business: ["คาเฟ่"] } };
  const base = { start: "2026-12-28", days: 7, per_week: 9 };
  assert.equal(parsePlan({ ...base, start: "2026-02-31" }, src, []).ok, false);
  assert.equal(parsePlan({ ...base, events: [{ date: "2027-01-04", name: "x" }] }, src, []).ok, false);
  assert.equal(parsePlan({ ...base, events: [{ date: "2026-12-31", name: "" }] }, src, []).ok, false);
  const { brief } = good(parsePlan({ ...base, events: [{ date: "2027-01-03", name: "วันสุดท้าย" }, { date: "", name: "" }] }, src, ["a", "b", "c", "d"]));
  assert.deepEqual([brief.events?.length, brief.per_week, brief.viral_ids, brief.business], [1, 3, ["a", "b", "c"], ["คาเฟ่"]]);
});

test("embed players", () => {
  assert.equal(embedUrl("https://www.youtube.com/shorts/abcdefghijk"), "https://www.youtube-nocookie.com/embed/abcdefghijk?rel=0&playsinline=1");
  assert.equal(embedUrl("https://www.instagram.com/reel/Abc_12-x/"), "https://www.instagram.com/p/Abc_12-x/embed/");
  assert.ok(embedUrl("https://www.tiktok.com/@a.b/video/7300000000000000000")?.includes("/7300000000000000000?"));
  assert.equal(embedUrl("https://example.com/"), null);
});

test("picked ideas and plan days are accepted as new clips", () => {
  const clips = [{ n: 2, platform: "tiktok", url: "https://www.tiktok.com/@a/video/1", hook_img: true }] as Clip[];
  const idea = ideaToClip({ title: "ไอเดีย", pattern: "p1", from_clips: [2, 9], format: "POV", effort: "ง่าย", hook: "เปิดด้วยเมนู" }, clips);
  assert.match(idea.notes, /video\/1$/);
  const day = dayToClip({ day: 1, date: "2027-01-02", weekday: "เสาร์", title: "คลิปปีใหม่", pillar: "ราคา", format: "POV", hook: "h", outline: "o", cta: "", event: "" } as PlanDay);
  const r = validateNewTasks([idea, day].map((c) => ({ ...c, scheduledDate: "2027-01-01", editDate: "2027-01-01" })));
  assert.ok(r.ok);
  assert.deepEqual(r.rows.map((x) => x.post_date), [null, "2027-01-02"]);
  assert.equal(scriptText({ title: "", note: "", from_clips: [], rows: [{ time: "0–3 วิ", visual: "ภาพ", audio: "-", onscreen: "ข้อความ" }] }), "[0–3 วิ] ภาพ\nตัวหนังสือ: ข้อความ");
  assert.deepEqual(summarize({ clips }), { headline: "", clips: 1, covers: [2] });
});

test("research jobs can't be read through the database proxy, even embedded in clients", () => {
  const access = { staffId: "s", role: "staff" as const, workspaceId: "w", permissions: { documents: false, accounting: false, othersPayroll: false, studio: false } };
  for (const [path, search] of [["rest/v1/research_jobs", ""], ["rest/v1/clients", "?select=id,research_jobs(result)"]]) assert.equal(authorizeProxyRequest({ method: "GET", path, search, body: undefined, access }).ok, false, path + search);
});
