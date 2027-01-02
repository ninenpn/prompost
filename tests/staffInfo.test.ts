import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_INFO, cleanInfo, missingForSubmit, sniffDoc, validThaiId } from "../src/lib/staffInfo.ts";

// made-up number with a correct check digit
const ID = "1234567890121";

test("Thai ID check digit", () => {
  assert.ok(validThaiId(ID));
  assert.ok(!validThaiId("1234567890123"));
  assert.ok(!validThaiId("123"));
});

test("input is trimmed, ID loses dashes, a bad date is dropped", () => {
  const c = cleanInfo({ legalName: "  ทดสอบ  ", idNumber: "1-2345-67890-12-1", birthDate: "2000-99-99", extra: "x" });
  assert.equal(c.legalName, "ทดสอบ");
  assert.equal(c.idNumber, ID);
  assert.equal(c.birthDate, "");
  assert.equal("extra" in c, false);
});

test("what blocks sending", () => {
  assert.ok(missingForSubmit(EMPTY_INFO, []).length >= 8);
  const full = { ...EMPTY_INFO, legalName: "ก", idNumber: ID, birthDate: "2000-01-01", idAddress: "ก", currentAddress: "ก", emergencyName: "ก", emergencyPhone: "0800000000", bankName: "ก", bankAccountNo: "1", bankAccountName: "ก" };
  assert.deepEqual(missingForSubmit(full, ["id_card", "bank_book"]), []);
  assert.deepEqual(missingForSubmit(full, ["id_card"]), ["รูปหน้าสมุดบัญชี"]);
  assert.deepEqual(missingForSubmit({ ...full, idNumber: "1234567890123" }, ["id_card", "bank_book"]), ["เลขบัตรไม่ถูกต้อง"]);
  assert.deepEqual(missingForSubmit({ ...full, idNumber: "AB123456" }, ["id_card", "bank_book"]), []);
});

test("files are judged by their contents", () => {
  assert.equal(sniffDoc(new Uint8Array([0xff, 0xd8, 0xff, 0]))?.ext, "jpg");
  assert.equal(sniffDoc(new TextEncoder().encode("%PDF-1.7"))?.ext, "pdf");
  assert.equal(sniffDoc(new TextEncoder().encode("<svg onload=x>")), null);
});
