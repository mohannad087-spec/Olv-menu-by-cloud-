// Postgres محلي مؤقت للاختبارات: بيتشغّل على socket بمجلد مؤقت وبينمسح بالآخر. ما إله أي علاقة بـ Supabase.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const file = (p) => path.join(ROOT, p);
export const MIGRATION = file("accounting/schema-stock-integrity.sql");
export const ROLLBACK = file("accounting/rollback-stock-integrity.sql");
export const MIGRATION2 = file("accounting/schema-stock-integrity-phase2.sql");
export const ROLLBACK2 = file("accounting/rollback-stock-integrity-phase2.sql");
export const OWNER = "00000000-0000-4000-8000-00000000000a";
export const STAFF = "00000000-0000-4000-8000-00000000000b";

function findBin() {
  const base = "/usr/lib/postgresql";
  const dirs = [process.env.PG_BIN, ...(fs.existsSync(base) ? fs.readdirSync(base).sort((a, b) => b - a).map((v) => `${base}/${v}/bin`) : [])];
  return dirs.find((d) => d && fs.existsSync(path.join(d, "initdb"))) || null;
}
export const BIN = findBin();

export function startPg() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "olvpg-"));
  const root = process.getuid && process.getuid() === 0; // initdb برفض root
  if (root) execFileSync("chown", ["postgres", dir]);
  const run = (cmd) => (root ? execFileSync("su", ["postgres", "-c", cmd], { stdio: "pipe" }) : execFileSync("bash", ["-c", cmd], { stdio: "pipe" }));
  run(`${BIN}/initdb -D ${dir}/d -U postgres -A trust --locale=C.UTF-8 -E UTF8`);
  run(`${BIN}/pg_ctl -D ${dir}/d -o "-c listen_addresses='' -c fsync=off -k ${dir}" -l ${dir}/log -w start`);
  const base = ["-h", dir, "-U", "postgres", "-X", "-q", "-At", "-v", "ON_ERROR_STOP=1"];
  const clean = (s) => s.replace(/^psql:.*?ERROR:\s*/gm, "ERROR: ").trim();
  const raw = (db, sql) => {
    try { return execFileSync(`${BIN}/psql`, [...base, "-d", db], { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim(); }
    catch (e) { throw new Error(clean(String(e.stderr || e))); }
  };
  const as = (uid) => `set test.uid = '${uid}'; set role authenticated;\n`;
  let n = 0;
  raw("postgres", "create database base");
  raw("base", fs.readFileSync(file("tests/db/baseline.sql"), "utf8"));
  raw("base", fs.readFileSync(file("tests/db/seed.sql"), "utf8"));
  raw("postgres", "create database fixed template base");
  raw("fixed", fs.readFileSync(MIGRATION, "utf8"));
  raw("postgres", "create database phase2 template fixed");
  raw("phase2", fs.readFileSync(MIGRATION2, "utf8"));
  return {
    // قاعدة جديدة لكل اختبار. 0 = قبل أي إصلاح، 1 = المرحلة الأولى (القاعدة الحية هلأ)، 2 = مع المرحلة الثانية
    db(level = 2) {
      const lvl = Number(level === true ? 2 : level);
      const name = "t" + ++n;
      raw("postgres", `create database ${name} template ${["base", "fixed", "phase2"][lvl]}`);
      return {
        name,
        level: lvl,
        admin: (sql) => raw(name, sql),
        run: (sql, uid = OWNER) => raw(name, as(uid) + sql),
        // اتصال ثاني بنفس الوقت
        async: (sql, uid = OWNER) => new Promise((res) => {
          const p = spawn(`${BIN}/psql`, [...base, "-d", name]);
          let out = "", err = "";
          p.stdout.on("data", (d) => (out += d)); p.stderr.on("data", (d) => (err += d));
          p.on("close", (code) => res({ ok: code === 0, out: out.trim(), err: clean(err) }));
          p.stdin.end(as(uid) + sql);
        }),
      };
    },
    stop() { try { run(`${BIN}/pg_ctl -D ${dir}/d -m immediate stop`); } catch { /* واقف */ } execFileSync("rm", ["-rf", dir]); },
  };
}
