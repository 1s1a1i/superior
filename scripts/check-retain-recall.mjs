#!/usr/bin/env node
// Evidence check for error case E-101: a synchronous retain must be immediately recallable,
// unlike an async retain. Writes a disposable document, checks recall, then removes it.
//
// Usage: node scripts/check-retain-recall.mjs [--runs=3]

const HS = (process.env.HINDSIGHT_URL || "http://localhost:8888").replace(/\/$/, "");
const BANK = process.env.HINDSIGHT_BANK_ID || "superior";
const HS_KEY = process.env.HINDSIGHT_API_KEY || "";
const HS_AUTH = HS_KEY ? { Authorization: `Bearer ${HS_KEY}` } : {};
const runsArg = process.argv.find((a) => a.startsWith("--runs="));
const RUNS = Math.max(1, Math.min(10, Number(runsArg?.split("=")[1] || 3)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, opts = {}, timeoutMs = 180_000) {
  const res = await fetch(HS + path, {
    ...opts,
    headers: { "Content-Type": "application/json", ...HS_AUTH, ...(opts.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${path} → ${res.status}: ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

async function main() {
  const health = await call("/health", {}, 8000).catch((e) => ({ error: e.message }));
  if (health.error) {
    console.error("Hindsight is not reachable:", health.error);
    process.exit(1);
  }
  console.log(`Hindsight reachable at ${HS} · bank=${BANK} · runs=${RUNS}`);
  let syncPass = 0;
  let asyncPass = 0;
  for (let i = 1; i <= RUNS; i++) {
    const runId = `${Date.now()}-${i}`;
    const docId = `check-sync-${runId}`;
    const token = `SYNC-RETAIN-CHECK-${runId}`;
    const content = `Read-after-write probe ${token}: Superior error case E-101 check. The marker token is ${token}.`;
    // 1) synchronous retain (async:false) → recall immediately
    const t0 = Date.now();
    await call(`/v1/default/banks/${BANK}/memories`, {
      method: "POST",
      body: JSON.stringify({
        items: [{ content, context: "retain-recall check", tags: ["project:superior", "type:test"], document_id: docId, metadata: { check: "E-101", token } }],
        async: false,
      }),
    });
    const retainMs = Date.now() - t0;
    const recall = await call(`/v1/default/banks/${BANK}/memories/recall`, {
      method: "POST",
      body: JSON.stringify({ query: token, max_tokens: 512, budget: "low" }),
    });
    const syncHit = (recall.results || []).some((r) => (r.text || "").includes(token) || r.document_id === docId);
    if (syncHit) syncPass++;
    console.log(`run ${i}/${RUNS} → sync retain ${retainMs} ms · immediate recall: ${syncHit ? "HIT" : "MISS"} (${(recall.results || []).length} results)`);

    // 2) async retain (async:true) → recall 300 ms later (expected: often missing)
    const docIdAsync = `check-async-${runId}`;
    const tokenAsync = `ASYNC-RETAIN-CHECK-${runId}`;
    await call(`/v1/default/banks/${BANK}/memories`, {
      method: "POST",
      body: JSON.stringify({
        items: [{ content: `Read-after-write probe ${tokenAsync}: async retain race demonstration. Marker ${tokenAsync}.`, context: "retain-recall check", tags: ["project:superior", "type:test"], document_id: docIdAsync, metadata: { check: "E-101", token: tokenAsync } }],
        async: true,
      }),
    });
    await sleep(300);
    const recallAsync = await call(`/v1/default/banks/${BANK}/memories/recall`, {
      method: "POST",
      body: JSON.stringify({ query: tokenAsync, max_tokens: 512, budget: "low" }),
    });
    const asyncHit = (recallAsync.results || []).some((r) => (r.text || "").includes(tokenAsync) || r.document_id === docIdAsync);
    if (!asyncHit) asyncPass++;
    console.log(`run ${i}/${RUNS} → async retain + 300 ms → immediate recall: ${asyncHit ? "HIT (indexed fast)" : "MISS (race confirmed)"}`);

    // cleanup (best effort) — wait briefly for the async op, then delete both documents
    await sleep(1500);
    for (const id of [docId, docIdAsync]) {
      await call(`/v1/default/banks/${BANK}/documents/${encodeURIComponent(id)}`, { method: "DELETE" }, 30_000).catch(() => {});
    }
  }
  console.log(`\nRESULT: sync retain → immediate recall ${syncPass}/${RUNS} · async retain race observed ${asyncPass}/${RUNS}`);
  process.exit(syncPass === RUNS ? 0 : 1);
}

main().catch((e) => {
  console.error("check failed:", e.message);
  process.exit(1);
});
