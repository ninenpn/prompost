import assert from "node:assert/strict";
import { test } from "node:test";
import { slipPath } from "../src/lib/slip.ts";

test("the stored slip address gives the file's name in the bucket, and nothing else", () => {
  assert.equal(slipPath("https://x.supabase.co/storage/v1/object/public/slips/ab-12.jpg"), "ab-12.jpg");
  assert.equal(slipPath("https://x.supabase.co/storage/v1/object/public/slips/1700000000-a_b.png?t=1"), "1700000000-a_b.png");
  for (const bad of [null, undefined, "", "blob:abc", "https://x/storage/v1/object/public/client-brand/a.jpg", "https://x/slips/../contracts/a.png", "https://x/slips/", "https://x/slips/%2e%2e"]) assert.equal(slipPath(bad), null, String(bad));
});
