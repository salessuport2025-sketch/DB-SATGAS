import { test } from "node:test";
import assert from "node:assert/strict";
import { driveTarget } from "../functions/api/photo.js";

test("proxy foto hanya menerima thumbnail dan file Drive, selain itu ditolak", () => {
  assert.ok(driveTarget("https://drive.google.com/thumbnail?id=1AbCdEfGhIjK&sz=w1000"));
  assert.ok(driveTarget("https://drive.google.com/uc?export=view&id=1AbCdEfGhIjK"));
  assert.equal(driveTarget("https://evil.test/thumbnail?id=1AbCdEfGhIjK"), null);
  assert.equal(driveTarget("http://drive.google.com/thumbnail?id=1AbCdEfGhIjK"), null);
  assert.equal(driveTarget("https://drive.google.com/file/d/1AbCdEfGhIjK/view"), null);
  assert.equal(driveTarget("https://drive.google.com/thumbnail?id=../../x"), null);
  assert.equal(driveTarget("javascript:alert(1)"), null);
});
