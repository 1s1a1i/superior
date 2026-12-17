#!/usr/bin/env node
// Evidence check for error case E-102: two OS processes writing concurrent multi-row transactions
// to the same SQLite database. Compares a rollback-journal / busy_timeout=0 baseline against
// Superior's configuration (WAL + busy_timeout=5000 + BEGIN IMMEDIATE).
//
// Usage: node scripts/check-sqlite-concurrency.mjs

import { DatabaseSync } from "node:sqlite";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const WORKERS = 2;
const WRITES_PER_WORKER = 20;
const ROWS_PER_WRITE = 3;

const workerCode = `
const { DatabaseSync } = require("node:sqlite");
const dbPath = process.env.DB_PATH, workerId = process.env.WORKER_ID, writes = Number(process.env.WRITES), mode = process.env.MODE;
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA busy_timeout = " + (mode === "wal" ? "5000" : "0") + ";");
let ok = 0, busy = 0, other = "";
const ins = db.prepare("INSERT INTO writes (worker, n, k, payload, created_at) VALUES (?, ?, ?, ?, ?)");
for (let i = 0; i < writes; i++) {
  try {
    db.exec(mode === "wal" ? "BEGIN IMMEDIATE" : "BEGIN");
    for (let k = 0; k < ${ROWS_PER_WRITE}; k++) ins.run(Number(workerId), i, k, "x".repeat(300), new Date().toISOString());
    db.exec("COMMIT");
    ok++;
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch {}
    if (/locked|busy/i.test(String(e.message))) busy++;
    else other = String(e.message).slice(0, 160);
  }
}
db.close();
console.log(JSON.stringify({ workerId, ok, busy, other }));
`;

function runWorker(dbPath, workerId, mode) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["-e", workerCode], {
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
      env: { ...process.env, DB_PATH: dbPath, WORKER_ID: String(workerId), WRITES: String(WRITES_PER_WORKER), MODE: mode },
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (err += d));
    child.on("close", () => {
      try {
        resolve(JSON.parse(out.trim().split("\n").pop() || "{}"));
      } catch {
        resolve({ workerId, ok: 0, busy: 0, other: err.slice(0, 200) || "worker returned no output" });
      }
    });
  });
}

function freshDb(file, wal) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    try { fs.rmSync(file + suffix, { force: true }); } catch {}
  }
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = ${wal ? "WAL" : "DELETE"};`);
  db.exec("CREATE TABLE writes (id INTEGER PRIMARY KEY AUTOINCREMENT, worker INTEGER, n INTEGER, k INTEGER, payload TEXT, created_at TEXT)");
  db.close();
}

async function scenario(mode) {
  const file = path.join(os.tmpdir(), `superior-sqlite-check-${mode}-${Date.now()}.db`);
  freshDb(file, mode === "wal");
  const results = await Promise.all(Array.from({ length: WORKERS }, (_, i) => runWorker(file, i + 1, mode)));
  if (process.env.DEBUG_CHECK) console.error(`[debug ${mode}]`, JSON.stringify(results));
  const ok = results.reduce((a, r) => a + (r.ok || 0), 0);
  const busy = results.reduce((a, r) => a + (r.busy || 0), 0);
  const other = results.map((r) => r.other).filter(Boolean).join(" | ");
  let rows = 0;
  try {
    const check = new DatabaseSync(file);
    rows = check.prepare("SELECT COUNT(*) AS c FROM writes").get().c;
    check.close();
  } catch {}
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    try { fs.rmSync(file + suffix, { force: true }); } catch {}
  }
  return { mode, workers: WORKERS, attempts: WORKERS * WRITES_PER_WORKER, ok, busy, other, rows };
}

const baseline = await scenario("rollback");
console.log(`baseline (rollback journal, busy_timeout=0): ${baseline.ok}/${baseline.attempts} transactions ok · ${baseline.busy} SQLITE_BUSY${baseline.other ? " · other: " + baseline.other : ""}`);
const fixed = await scenario("wal");
console.log(`fixed    (WAL + busy_timeout=5000 + BEGIN IMMEDIATE): ${fixed.ok}/${fixed.attempts} transactions ok · ${fixed.busy} SQLITE_BUSY · ${fixed.rows} rows committed${fixed.other ? " · other: " + fixed.other : ""}`);
const pass = fixed.busy === 0 && fixed.ok === fixed.attempts;
console.log(`\nRESULT: ${pass ? "PASS — WAL + busy_timeout=5000 eliminates SQLITE_BUSY under concurrent writers" : "FAIL"}`);
process.exit(pass ? 0 : 1);
