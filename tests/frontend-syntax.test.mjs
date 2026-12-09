// Memastikan semua modul frontend bisa di-parse. Satu salah ketik membuat halaman tidak jalan sama sekali.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const files = [
  "js/app.js", "js/core.js", "js/km306-pdf.js", "js/km306-ppt.js", "js/km306-logos.js", "js/km306-cover-bg.js",
  "form/js/app.js", "form/js/photos.js",
  "admin/js/admin.js",
];

for (const f of files) {
  test(`modul ${f} bisa di-parse`, () => {
    const r = spawnSync(process.execPath, ["--input-type=module", "--check"], { input: readFileSync(f, "utf8"), encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  });
}
