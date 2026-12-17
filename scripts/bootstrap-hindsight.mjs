#!/usr/bin/env node
// Seeds the Hindsight bank from Superior's project state and bootstraps living Pages.
// Usage: node scripts/bootstrap-hindsight.mjs [--pages-only] [--memories-only] [--refresh-pages]
// Requires: Superior app on :3000 (seeded) and Hindsight API on :8888.

const APP = (process.env.SUPERIOR_API_URL || "http://localhost:3000").replace(/\/$/, "");
const HS = (process.env.HINDSIGHT_URL || "http://localhost:8888").replace(/\/$/, "");
const BANK = process.env.HINDSIGHT_BANK_ID || "superior";
const PROJECT_ID = process.env.SUPERIOR_PROJECT_ID || "proj_superior";
const API = `${APP}/api/projects/${PROJECT_ID}`;
const HS_KEY = process.env.HINDSIGHT_API_KEY || "";
const HS_AUTH = HS_KEY ? { Authorization: `Bearer ${HS_KEY}` } : {};
const ARGS = new Set(process.argv.slice(2));

async function j(url, opts = {}, timeoutMs = 240_000) {
  // Attach the Hindsight API key only to Hindsight requests (not to the Superior app API).
  const auth = url.startsWith(HS) ? HS_AUTH : {};
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", ...auth, ...(opts.headers || {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) throw new Error(`${opts.method || "GET"} ${url} â†’ ${res.status}: ${typeof data === "string" ? data.slice(0, 300) : JSON.stringify(data).slice(0, 400)}`);
  return data;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

const P = "project:superior";
const tags = (type, extra = []) => [P, `type:${type}`, ...extra];

async function retain(items, label) {
  if (!items.length) return;
  const started = Date.now();
  log(`retain â†’ ${label} (${items.length} document${items.length === 1 ? "" : "s"})â€¦`);
  const r = await j(`${HS}/v1/default/banks/${BANK}/memories`, { method: "POST", body: JSON.stringify({ items, async: false }) });
  log(`  âœ“ ${label} stored in ${((Date.now() - started) / 1000).toFixed(1)}s (items=${r.items_count ?? items.length})`);
  return r;
}

async function seedMemories() {
  const [ov, errorsResp, decisionsResp, githubResp, activityResp] = await Promise.all([
    j(`${API}/overview`),
    j(`${API}/errors`),
    j(`${API}/decisions`),
    j(`${API}/github`),
    j(`${API}/activity?limit=200`),
  ]);
  const errors = errorsResp.errors || [];
  const decisions = decisionsResp.decisions || [];
  const components = ov.components || [];
  const features = ov.features || [];
  const tasks = activityResp.tasks || [];
  const githubItems = githubResp.items || [];
  const project = ov.project;

  // 1. Project brief + architecture
  const archItems = [
    {
      content: `Project Brief â€” ${project.name}: ${project.tagline}\n${project.description}\nRepository: ${project.repo_url}\nThe project uses a single Hindsight memory bank "${BANK}". Current state of development: ${ov.stats.featuresShipped}/${ov.stats.featuresTotal} features shipped, ${ov.stats.tasksDone}/${ov.stats.tasksTotal} tasks done, ${ov.stats.tasksByStatus.in_progress} in progress, ${ov.stats.verifiedFixes} verified fixes, ${ov.stats.errorsOpen + ov.stats.errorsInvestigating} open or investigating error cases, ${ov.stats.openIssues} open GitHub issues and ${ov.stats.openPRs} open pull requests.`,
      context: "project overview",
      tags: [P, "type:project"],
      document_id: "project-brief",
      metadata: { kind: "project" },
    },
    ...components.map((c) => ({
      content: `Architecture component ${c.id} â€” ${c.name} (${c.kind}, status: ${c.status}).\n${c.description}\nTechnology: ${c.tech}\nFiles / surfaces: ${(c.file_paths || []).join(", ")}`,
      context: "system architecture",
      tags: tags("architecture"),
      document_id: `component-${c.id}`,
      metadata: { component_id: c.id, kind: "architecture" },
    })),
  ];
  await retain(archItems, "project brief + architecture");

  // 2. Decisions
  const decItems = decisions.map((d) => ({
    content: `Decision ${d.id}: ${d.title} [${d.status}]\nDecided by ${d.decided_by} on ${(d.decided_at || "").slice(0, 10)}.\nContext: ${d.context}\nDecision: ${d.decision}\nConsequences: ${d.consequences}\nAlternatives considered: ${d.alternatives}`,
    context: "architecture decision record",
    tags: tags("decision", [`status:${d.status}`]),
    document_id: `decision-${d.id}`,
    metadata: { decision_id: d.id, kind: "decision", status: d.status },
  }));
  await retain(decItems, "decisions (ADRs)");

  // 3. Error case files (full narrative: dead ends + verified fixes)
  const errItems = errors.map((e) => {
    const lines = [];
    lines.push(`Error case ${e.id}: ${e.title} [status: ${e.status}, severity: ${e.severity}, recurrence: ${e.recurrence_count}]`);
    lines.push(`Signature: ${e.signature}`);
    lines.push(`Fingerprint: ${e.fingerprint}`);
    lines.push(`Message: ${e.message}`);
    lines.push(`Environment: ${e.environment}`);
    if (e.file_path) lines.push(`Likely file: ${e.file_path}`);
    if (e.stack_trace) lines.push(`Stack / repro:\n${e.stack_trace}`);
    const attempts = e.attempts || [];
    const deadEnds = attempts.filter((a) => a.outcome === "failed");
    if (deadEnds.length) {
      lines.push(`Dead ends (failed attempts â€” agents must NOT retry these):`);
      for (const a of deadEnds) lines.push(`- ${a.agent}: ${a.approach}${a.command ? ` (command: ${a.command})` : ""} â†’ ${a.failure_reason}`);
    }
    const partial = attempts.filter((a) => a.outcome === "partial");
    for (const a of partial) lines.push(`Partial attempt by ${a.agent}: ${a.approach} â€” ${a.notes}`);
    if (e.verified_fix) {
      const s = e.verified_fix;
      lines.push(`VERIFIED FIX (verified by ${s.verified_by}): ${s.fix_summary}`);
      lines.push(`Root cause: ${s.root_cause}`);
      if (s.fix_steps) lines.push(`Steps: ${s.fix_steps.replace(/\n/g, " | ")}`);
      lines.push(`Verification (${s.verification}): ${s.verification_evidence}`);
    } else {
      lines.push(`No verified fix yet.`);
    }
    return {
      content: lines.join("\n"),
      context: `error case ${e.id}`,
      tags: tags("error", [`status:${e.status}`, ...(e.verified_fix ? ["verified:true"] : [])]),
      document_id: `error-${e.id}`,
      metadata: { error_id: e.id, kind: "error", status: e.status },
    };
  });
  await retain(errItems, "error case files (attempts + verified fixes)");

  // 4. Features, task board, GitHub pulse (consolidated documents)
  const progressDoc = [
    `Features and development progress for ${project.name}:`,
    ...features.map((f) => `- ${f.id} ${f.name} â€” status ${f.status}, ${f.progress}% complete, owner ${f.owner}, priority ${f.priority}. ${f.description}`),
    "",
    "Task board state (by status):",
    ...["in_progress", "review", "todo", "backlog", "done"].map((st) => {
      const list = tasks.filter((t) => t.status === st);
      return `${st.replace("_", " ").toUpperCase()}: ` + (list.map((t) => `${t.id} ${t.title} (${t.assignee}, ${t.priority})`).join("; ") || "none");
    }),
  ].join("\n");
  const ghDoc = [
    `GitHub pulse for ${project.github_repo}:`,
    ...githubItems.map((g) => `- [${g.kind.toUpperCase()} #${g.number} ${g.state}] ${g.title} by @${g.author} labels: ${(g.labels || []).join(", ")}${g.linked_error_id ? ` linked to error ${g.linked_error_id}` : ""}. ${g.body}`),
  ].join("\n");
  await retain(
    [
      { content: progressDoc, context: "features, tasks and progress", tags: tags("feature", ["type:task"]), document_id: "progress-snapshot", metadata: { kind: "progress" } },
      { content: ghDoc, context: "GitHub issues and pull requests", tags: tags("github"), document_id: "github-pulse", metadata: { kind: "github" } },
    ],
    "features, tasks, GitHub pulse"
  );
}

const PAGES = [
  {
    id: "page_brief",
    name: "Project Brief",
    source_query: "What is this project, what does it do, and where does development stand right now? Summarise current focus, shipped features, open risks and recent wins.",
    tags: [P],
    tags_match: "any",
    max_tokens: 1100,
  },
  {
    id: "page_architecture",
    name: "Architecture",
    source_query: "What are the system components of this project, how do they fit together, which technologies do they use, and which architecture decisions govern them?",
    tags: [P, "type:architecture"],
    tags_match: "any",
    max_tokens: 1500,
  },
  {
    id: "page_decisions",
    name: "Decisions Log",
    source_query: "Which architecture decisions have been accepted or proposed, what problem did each solve, what was decided and what consequences must every agent respect?",
    tags: [P, "type:decision"],
    tags_match: "any",
    max_tokens: 1500,
  },
  {
    id: "page_failures",
    name: "Known Failure Patterns",
    source_query: "What errors have occurred in this project, what failed attempts were dead ends, and what verified fixes resolved them? Group by failure pattern and always list the dead ends first, then the verified fix with its evidence.",
    tags: [P, "type:error"],
    tags_match: "any",
    max_tokens: 1800,
  },
  {
    id: "page_progress",
    name: "Current Progress",
    source_query: "What features and tasks are shipped, in progress, in review, or planned â€” and which agents or people own them?",
    tags: ["type:feature", "type:task"],
    tags_match: "any",
    max_tokens: 1300,
  },
  {
    id: "page_github",
    name: "GitHub Pulse",
    source_query: "What GitHub issues and pull requests are open, merged or closed, what are they about, and how do they relate to known errors and work in progress?",
    tags: ["type:github"],
    tags_match: "any",
    max_tokens: 1000,
  },
];

async function listModels() {
  const r = await j(`${HS}/v1/default/banks/${BANK}/mental-models?detail=content`);
  return r.mental_models || r.items || (Array.isArray(r) ? r : []);
}

async function bootstrapPages() {
  let existing = [];
  try {
    existing = await listModels();
  } catch (e) {
    log("could not list mental models:", e.message);
  }
  const byName = new Map(existing.map((m) => [m.name, m]));
  const triggerFor = (p) => ({
    mode: "full",
    tags_match: p.tags_match,
    fact_types: ["world", "experience", "observation"],
    exclude_mental_models: true,
    // Pages are refreshed explicitly (UI button, verify_fix) instead of after every consolidation wave:
    // a cascading auto-refresh storm keeps Hindsight's LLM workers busy and makes recall slow.
    refresh_after_consolidation: false,
    min_refresh_interval_seconds: 60,
  });
  // NOTE: tags_match is set explicitly to "any" on purpose. A multi-tag mental model defaults to
  // all_strict and rebuilds from zero memories (empty page) â€” that pitfall is error case E-104.
  for (const p of PAGES) {
    const cur = byName.get(p.name);
    try {
      if (cur) {
        log(`page exists: ${p.name} (${cur.id}) â†’ patch trigger`);
        await j(`${HS}/v1/default/banks/${BANK}/mental-models/${cur.id}`, {
          method: "PATCH",
          body: JSON.stringify({ source_query: p.source_query, tags: p.tags, max_tokens: p.max_tokens, trigger: triggerFor(p) }),
        });
        await j(`${HS}/v1/default/banks/${BANK}/mental-models/${cur.id}/refresh`, { method: "POST", body: "{}" }).catch(() => {});
      } else {
        log(`create page: ${p.name}`);
        const r = await j(`${HS}/v1/default/banks/${BANK}/mental-models`, {
          method: "POST",
          body: JSON.stringify({ id: p.id, name: p.name, source_query: p.source_query, tags: p.tags, max_tokens: p.max_tokens, trigger: triggerFor(p) }),
        });
        log(`  created ${p.name} â†’ ${JSON.stringify(r).slice(0, 120)}`);
        await sleep(1500);
        await j(`${HS}/v1/default/banks/${BANK}/mental-models/${p.id}/refresh`, { method: "POST", body: "{}" }).catch(() => {});
      }
    } catch (e) {
      log(`  âœ— page ${p.name}: ${e.message}`);
    }
  }
}

async function waitForPages(minReady = PAGES.length, timeoutMs = 420_000) {
  const started = Date.now();
  let last = "";
  while (Date.now() - started < timeoutMs) {
    let models = [];
    try {
      models = await listModels();
    } catch (e) {
      log("poll error:", e.message);
    }
    const want = PAGES.map((p) => p.name);
    const ready = models.filter((m) => want.includes(m.name) && (m.content || "").trim().length > 80);
    const status = models
      .filter((m) => want.includes(m.name))
      .map((m) => `${m.name}:${(m.content || "").trim().length}ch${m.is_stale ? "(stale)" : ""}`)
      .join(" | ");
    if (status !== last) {
      log(`pages â†’ ${status}`);
      last = status;
    }
    if (ready.length >= minReady) {
      log(`all ${ready.length} pages have content âœ“`);
      return models;
    }
    await sleep(6000);
  }
  log("timed out waiting for pages; continuing with what exists");
  return listModels();
}

async function markMemoryStored() {
  // Works for local and remote deployments: the app owns the database, not this script.
  try {
    await j(`${API}/brain/memory-status`, { method: "POST", body: JSON.stringify({ action: "mark_stored" }) }, 20_000);
    log("memory_events marked stored");
  } catch (e) {
    log("could not update memory_events:", e.message);
  }
}

async function main() {
  log(`bootstrap â†’ app=${APP} hindsight=${HS} bank=${BANK}`);
  const health = await j(`${HS}/health`, {}, 8000).catch((e) => ({ error: e.message }));
  log("hindsight health:", JSON.stringify(health).slice(0, 160));
  if (!ARGS.has("--pages-only") && !ARGS.has("--refresh-pages")) {
    await seedMemories();
    await markMemoryStored();
  }
  if (!ARGS.has("--memories-only")) {
    await bootstrapPages();
    await waitForPages();
  }
  log("done.");
}

main().catch((e) => {
  console.error("bootstrap failed:", e.message);
  process.exit(1);
});
