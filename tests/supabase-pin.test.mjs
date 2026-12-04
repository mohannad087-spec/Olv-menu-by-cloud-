// مكتبة Supabase بالمتصفح لازم تكون مثبّتة على إصدار دقيق (مو @2 اللي بيتغيّر لحاله)، ونفس إصدار سيرفر المحل
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./helpers.mjs";

function htmlFiles(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".git") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) htmlFiles(p, out);
    else if (e.name.endsWith(".html")) out.push(p);
  }
  return out;
}

test("كل صفحات HTML بتحمّل supabase-js بنفس الإصدار الدقيق، ونفسه بـ local-server", () => {
  const pinned = JSON.parse(fs.readFileSync(path.join(ROOT, "local-server/package.json"), "utf8")).dependencies["@supabase/supabase-js"];
  assert.match(pinned, /^\d+\.\d+\.\d+$/, "local-server لازم يثبّت إصدار دقيق");
  let n = 0;
  for (const f of htmlFiles(ROOT)) {
    const s = fs.readFileSync(f, "utf8");
    for (const m of s.matchAll(/@supabase\/supabase-js@([^"'\/\s>]*)/g)) {
      n++;
      assert.equal(m[1], pinned, `${path.relative(ROOT, f)}: إصدار supabase-js لازم يكون ${pinned}`);
    }
  }
  assert.ok(n > 0);
});
