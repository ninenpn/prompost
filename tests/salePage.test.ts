import assert from "node:assert/strict";
import { test } from "node:test";
import { infoLines, parsePrice } from "../src/lib/salePage.ts";
import { RESERVED_SLUGS } from "../src/lib/slug.ts";

test("price boxes", () => {
  assert.equal(parsePrice(""), null);
  assert.equal(parsePrice("40,000"), 40000);
  assert.equal(parsePrice(54000), 54000);
  for (const bad of ["0", "-5", "12.5", "abc", "99999999"]) assert.equal(parsePrice(bad), undefined);
});

test("details become bullets; the page address cannot be taken by a client link", () => {
  assert.deepEqual(infoLines(" ถ่าย 2 คิว \n\n มีซับ "), ["ถ่าย 2 คิว", "มีซับ"]);
  assert.ok(RESERVED_SLUGS.has("pricing") && RESERVED_SLUGS.has("sale-page"));
});
