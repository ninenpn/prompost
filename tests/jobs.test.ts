import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAnswers, checkStep1, fixUrl, isUrl, lineKey, normalizePhone, PHOTO_PREFIX, photoBytes, QUESTIONS } from "../src/lib/jobs.ts";

// made-up applicant
const step1 = {
  fullName: "ทดสอบ ระบบ",
  nickname: "เทส",
  age: "24",
  phone: "+66 81-234-5678",
  lineId: "@Test.Line ",
  province: "กรุงเทพฯ – บางนา",
  vehicle: "moto",
  phoneModel: "iPhone 16 Pro",
  editDevice: ["mac", "phone", "bogus"],
  startWhen: "15",
  expectedSalary: "18000",
};

test("phone and LINE ID normalize so duplicates match", () => {
  assert.equal(normalizePhone("+66 81-234-5678"), "0812345678");
  assert.equal(normalizePhone("081 234 5678"), "0812345678");
  assert.equal(lineKey("@Test.Line "), "test.line");
  assert.equal(lineKey("test.line"), lineKey("@TEST.LINE"));
});

test("step 1 cleans values and reports the first missing field", () => {
  const ok = checkStep1(step1);
  assert.ok(ok.ok);
  if (ok.ok) {
    assert.equal(ok.value.phone, "0812345678");
    assert.deepEqual(ok.value.editDevice, ["mac", "phone"]);
  }
  const bad = checkStep1({ ...step1, phone: "12" });
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.field, "phone");
  const noAge = checkStep1({ ...step1, age: "" });
  assert.ok(!noAge.ok && noAge.field === "age");
  const noVehicle = checkStep1({ ...step1, vehicle: "plane" });
  assert.ok(!noVehicle.ok && noVehicle.field === "vehicle");
});

test("urls must be real http(s) links", () => {
  assert.ok(isUrl("https://www.tiktok.com/@x/video/1"));
  assert.ok(!isUrl("tiktok.com/@x"));
  assert.ok(!isUrl("javascript:alert(1)"));
  assert.ok(!isUrl("https://localhost"));
  assert.equal(fixUrl("www.tiktok.com/@x/video/1"), "https://www.tiktok.com/@x/video/1");
  assert.equal(fixUrl("vt.tiktok.com/ZS123/"), "https://vt.tiktok.com/ZS123/");
  assert.equal(fixUrl("my drive"), "my drive");
});

test("creator answers: needs 3 portfolio links, both ideas and a camera score", () => {
  const good = {
    portfolio: ["https://a.example/1", "https://a.example/2", "https://a.example/3", ""],
    behind: "เล่า",
    massUrl: "https://b.example/v",
    massWhy: "เพราะ",
    idea1: { hook: "h", body: "b", cta: "c" },
    idea2: { hook: "h", body: "b", cta: "c" },
    camera: 4,
    business: ["food", "nope"],
    gsuite: "ok",
    sneaky: "dropped",
  };
  const r = checkAnswers("creator", good);
  assert.ok(r.ok);
  if (r.ok) {
    assert.deepEqual(r.value.portfolio, ["https://a.example/1", "https://a.example/2", "https://a.example/3"]);
    assert.deepEqual(r.value.business, ["food"]);
    assert.equal(r.value.sneaky, undefined);
  }
  const two = checkAnswers("creator", { ...good, portfolio: ["https://a.example/1", "https://a.example/2"] });
  assert.ok(!two.ok && two.key === "portfolio");
  const noCta = checkAnswers("creator", { ...good, idea2: { hook: "h", body: "b" } });
  assert.ok(!noCta.ok && noCta.key === "idea2");
});

test("editor answers: one portfolio list, software (with other), wfh", () => {
  const good = { portfolio: ["https://x.example/1"], software: ["capcut", "other"], softwareOther: "Final Cut", speed: "2 ชม.", wfh: "ready" };
  const r = checkAnswers("editor", good);
  assert.ok(r.ok);
  if (r.ok) assert.equal(r.value.softwareOther, "Final Cut");
  const badLink = checkAnswers("editor", { ...good, portfolio: ["my drive"] });
  assert.ok(!badLink.ok && badLink.key === "portfolio");
});

test("profile photo: only a real small JPEG data URL passes", () => {
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString("base64");
  assert.ok(photoBytes(`${PHOTO_PREFIX}${jpeg}`));
  assert.equal(photoBytes(`${PHOTO_PREFIX}${Buffer.alloc(300, 7).toString("base64")}`), null); // not a JPEG
  assert.equal(photoBytes("data:image/png;base64,AAAA"), null);
  assert.equal(photoBytes(`${PHOTO_PREFIX}${"A".repeat(800_000)}`), null); // too big
  assert.equal(photoBytes(42), null);
});
