import crypto from "node:crypto";
import { addEvent, all, get, getProject, nowIso, nextId, PROJECT_ID, run } from "./db";
import type { ErrorAttempt, ErrorCase, ErrorCaseDetail, ErrorSolution } from "./types";
import {
  DEFAULT_BANK,
  errorDocumentText,
  fireAndForgetRetain,
  hsListMentalModels,
  hsRefreshMentalModel,
  hsRetain,
  projectTags,
  type HsItem,
} from "./hindsight";

function parseRow(row: Record<string, unknown>): ErrorCase {
  const r = { ...row } as unknown as ErrorCase & { tags: unknown };
  r.tags = Array.isArray(r.tags) ? r.tags : safeJsonArray(r.tags);
  return r;
}

function safeJsonArray(v: unknown): string[] {
  if (typeof v !== "string") return [];
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

export function normalizeForFingerprint(input: string): string {
  return input
    .toLowerCase()
    .replace(/[a-z]:\\[^\s)'"]+/g, "<path>")
    .replace(/\/(?:[\w.-]+\/)+[\w.-]+/g, "<path>")
    .replace(/0x[0-9a-f]+/g, "<hex>")
    .replace(/:\d+(?::\d+)?/g, ":<n>")
    .replace(/\b\d+(?:\.\d+)?\b/g, "<n>")
    .replace(/['"`]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

export function computeFingerprint(errorType: string, message: string, title = ""): string {
  const basis = normalizeForFingerprint(`${errorType || "error"} | ${message || title}`);
  const hash = crypto.createHash("sha1").update(basis).digest("hex").slice(0, 10);
  return `fp-${hash}`;
}

/** Resolve the per-project Hindsight bank + tag slug. */
async function ctx(projectId: string) {
  const project = await getProject(projectId);
  return { projectId, bank: project?.bank_id || DEFAULT_BANK, slug: project?.slug || "superior" };
}

export interface ErrorListItem extends ErrorCase {
  attempts_count: number;
  failed_attempts_count: number;
  verified_fix: ErrorSolution | null;
}

export async function listErrors(projectId: string = PROJECT_ID): Promise<ErrorListItem[]> {
  const errs = (
    await all<Record<string, unknown>>(
      `SELECT * FROM errors WHERE project_id = ? ORDER BY CASE status WHEN 'open' THEN 0 WHEN 'investigating' THEN 1 ELSE 2 END, datetime(last_seen_at) DESC`,
      projectId
    )
  ).map(parseRow);
  return Promise.all(
    errs.map(async (e) => {
      const attempts = await all<ErrorAttempt>(`SELECT * FROM error_attempts WHERE error_id = ? ORDER BY datetime(created_at) ASC`, e.id);
      const sols = await all<Record<string, unknown>>(`SELECT * FROM error_solutions WHERE error_id = ? ORDER BY datetime(verified_at) DESC`, e.id);
      return {
        ...e,
        attempts_count: attempts.length,
        failed_attempts_count: attempts.filter((a) => a.outcome === "failed").length,
        verified_fix: sols.length ? (sols[0] as unknown as ErrorSolution) : null,
      };
    })
  );
}

export async function getErrorDetail(id: string, projectId: string = PROJECT_ID): Promise<ErrorCaseDetail | null> {
  const raw = await get<Record<string, unknown>>(`SELECT * FROM errors WHERE id = ? AND project_id = ?`, id, projectId);
  if (!raw) return null;
  const e = parseRow(raw);
  const [attempts, solutions, related_task] = await Promise.all([
    all<ErrorAttempt>(`SELECT * FROM error_attempts WHERE error_id = ? ORDER BY datetime(created_at) ASC`, id),
    all<ErrorSolution>(`SELECT * FROM error_solutions WHERE error_id = ? ORDER BY datetime(verified_at) DESC`, id),
    e.related_task_id ? get<import("./types").Task>(`SELECT * FROM tasks WHERE id = ? AND project_id = ?`, e.related_task_id, projectId) : Promise.resolve(undefined),
  ]);
  let fix_memory_status: string | null = null;
  if (solutions.length) {
    const me = await get<{ status: string }>(
      `SELECT status FROM memory_events WHERE project_id = ? AND kind = 'fix' AND ref_id = ? ORDER BY id DESC LIMIT 1`,
      projectId,
      solutions[0].id
    );
    fix_memory_status = me?.status || null;
  }
  return { ...e, attempts, solutions, related_task: related_task || null, fix_memory_status };
}

async function logMemory(projectId: string, kind: string, refId: string, summary: string, status: string, tags: string[]) {
  await run(
    `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
    projectId,
    kind,
    refId,
    summary,
    status,
    JSON.stringify(tags),
    nowIso()
  );
}

export interface LogErrorInput {
  title: string;
  message: string;
  error_type?: string;
  stack_trace?: string;
  environment?: string;
  severity?: string;
  file_path?: string;
  tags?: string[];
  agent?: string;
  task_id?: string;
  source?: string;
}

export interface LogErrorResult {
  error: ErrorCaseDetail;
  existing: boolean;
  recurred_after_fix: boolean;
  guidance: string;
}

/** Log an error. Deduplicates by fingerprint/signature/title so recurrence is tracked on one case file. */
export async function logError(input: LogErrorInput, projectId: string = PROJECT_ID): Promise<LogErrorResult> {
  const { bank, slug } = await ctx(projectId);
  const agent = input.agent || "Agent";
  const errorType = input.error_type || "Error";
  const title = (input.title || input.message || "Untitled error").trim().slice(0, 240);
  const message = (input.message || "").trim().slice(0, 4000);
  const fingerprint = computeFingerprint(errorType, message || title, title);
  const signature = `${errorType}: ${(message.split("\n")[0] || title).slice(0, 140)}`;

  const candidates = (await all<Record<string, unknown>>(`SELECT * FROM errors WHERE project_id = ?`, projectId)).map(parseRow);
  const match = candidates.find(
    (e) =>
      e.fingerprint === fingerprint ||
      e.signature === signature ||
      e.title.trim().toLowerCase() === title.toLowerCase()
  );

  const now = nowIso();
  if (match) {
    const recurredAfterFix = match.status === "resolved";
    await run(
      `UPDATE errors SET recurrence_count = recurrence_count + 1, last_seen_at = ?, last_agent = ?, status = ?, resolved_at = ? WHERE id = ?`,
      now,
      agent,
      recurredAfterFix ? "investigating" : match.status === "open" ? "investigating" : match.status,
      recurredAfterFix ? null : match.resolved_at,
      match.id
    );
    if (input.stack_trace && !match.stack_trace) {
      await run(`UPDATE errors SET stack_trace = ? WHERE id = ?`, input.stack_trace.slice(0, 6000), match.id);
    }
    await addEvent(
      projectId,
      "error",
      agent,
      recurredAfterFix ? `Recurred after fix: ${match.id}` : `Reported ${match.id} again (recurrence ${match.recurrence_count + 1})`,
      `${title}${recurredAfterFix ? " — the verified fix may be incomplete" : ""}`
    );
    const detail = (await getErrorDetail(match.id, projectId))!;
    const deadEnds = detail.attempts.filter((a) => a.outcome === "failed");
    const guidance = buildGuidance(detail, deadEnds);
    await fireAndForgetRetain(bank, [
      {
        content: `Error ${match.id} occurred again (recurrence ${match.recurrence_count + 1}) reported by ${agent}: ${title}\nMessage: ${message}${recurredAfterFix ? "\nIMPORTANT: it recurred after a verified fix — the previous fix may be incomplete." : ""}`,
        context: "error occurrence",
        tags: projectTags(slug, "error", ["status:" + (recurredAfterFix ? "recurred" : "open")]),
        document_id: `error-${match.id}`,
        metadata: { error_id: match.id, kind: "error_recurrence" },
      },
    ]);
    return { error: detail, existing: true, recurred_after_fix: recurredAfterFix, guidance };
  }

  const id = await nextId("E-", "errors");
  await run(
    `INSERT INTO errors (id, project_id, title, fingerprint, signature, error_type, message, stack_trace, environment, severity, status, recurrence_count, first_seen_at, last_seen_at, resolved_at, related_task_id, file_path, tags, source, last_agent)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    projectId,
    title,
    fingerprint,
    signature,
    errorType,
    message,
    (input.stack_trace || "").slice(0, 6000),
    input.environment || "",
    input.severity || "medium",
    "open",
    1,
    now,
    now,
    null,
    input.task_id || null,
    input.file_path || "",
    JSON.stringify(input.tags || []),
    input.source || "agent",
    agent
  );
  await addEvent(projectId, "error", agent, `Reported ${id}`, title);
  const detail = (await getErrorDetail(id, projectId))!;
  const text = errorDocumentText(detail);
  await logMemory(projectId, "error", id, `Error case ${id}: ${title}`, "queued", projectTags(slug, "error"));
  try {
    await hsRetain(
      bank,
      [
        {
          content: text,
          context: `error case ${id}`,
          tags: projectTags(slug, "error"),
          document_id: `error-${id}`,
          metadata: { error_id: id, kind: "error", status: "open" },
        },
      ],
      { async: true, timeoutMs: 12_000 }
    );
    await run(`UPDATE memory_events SET status = 'stored' WHERE project_id = ? AND ref_id = ? AND kind = 'error'`, projectId, id);
  } catch {
    await run(`UPDATE memory_events SET status = 'failed' WHERE project_id = ? AND ref_id = ? AND kind = 'error'`, projectId, id);
  }

  return {
    error: detail,
    existing: false,
    recurred_after_fix: false,
    guidance: `New case file ${id} created (fingerprint ${fingerprint}). No verified fix yet. Record what you try with add_debug_attempt; when something actually works, call verify_fix with evidence.`,
  };
}

function buildGuidance(detail: ErrorCaseDetail, deadEnds: ErrorAttempt[]): string {
  const lines: string[] = [];
  lines.push(`Known case ${detail.id} — "${detail.title}" (status: ${detail.status}, recurrences: ${detail.recurrence_count}).`);
  if (detail.solutions.length) {
    const s = detail.solutions[0];
    lines.push(`VERIFIED FIX (${s.verified_by}): ${s.fix_summary}`);
    lines.push(`Root cause: ${s.root_cause}`);
    if (s.verification_evidence) lines.push(`Evidence: ${s.verification_evidence}`);
  } else {
    lines.push(`No verified fix yet.`);
  }
  if (deadEnds.length) {
    lines.push(`DEAD ENDS — do NOT retry these approaches:`);
    for (const a of deadEnds) lines.push(`- ${a.approach}${a.failure_reason ? ` → ${a.failure_reason}` : ""}`);
  }
  const provisional = detail.attempts.filter((a) => a.outcome === "worked");
  for (const a of provisional) lines.push(`Provisional (worked, unverified): ${a.approach}${a.notes ? ` — ${a.notes}` : ""}`);
  return lines.join("\n");
}

export interface AddAttemptInput {
  agent?: string;
  approach: string;
  command?: string;
  outcome: "failed" | "partial" | "worked";
  failure_reason?: string;
  notes?: string;
}

export async function addAttempt(errorId: string, input: AddAttemptInput, projectId: string = PROJECT_ID): Promise<{ error: ErrorCaseDetail; attempt: ErrorAttempt } | null> {
  const { bank, slug } = await ctx(projectId);
  const detail = await getErrorDetail(errorId, projectId);
  if (!detail) return null;
  const agent = input.agent || "Agent";
  const outcome = ["failed", "partial", "worked"].includes(input.outcome) ? input.outcome : "failed";
  const attemptId = await nextId("A-", "error_attempts");
  const now = nowIso();
  await run(
    `INSERT INTO error_attempts (id, error_id, agent, approach, command, outcome, failure_reason, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    attemptId,
    errorId,
    agent,
    input.approach.slice(0, 1000),
    (input.command || "").slice(0, 2000),
    outcome,
    (input.failure_reason || "").slice(0, 1500),
    (input.notes || "").slice(0, 1500),
    now
  );
  if (detail.status === "open") {
    await run(`UPDATE errors SET status = 'investigating', last_seen_at = ?, last_agent = ? WHERE id = ?`, now, agent, errorId);
  } else {
    await run(`UPDATE errors SET last_seen_at = ?, last_agent = ? WHERE id = ?`, now, agent, errorId);
  }
  const label = outcome === "failed" ? "Failed attempt" : outcome === "partial" ? "Partial attempt" : "Working attempt (unverified)";
  await addEvent(projectId, "agent", agent, `${label} on ${errorId}`, input.approach + (input.failure_reason ? ` → ${input.failure_reason}` : ""));
  await logMemory(projectId, "attempt", attemptId, `Attempt ${attemptId} on ${errorId} (${outcome}): ${input.approach}`, "queued", projectTags(slug, "attempt"));

  const updated = (await getErrorDetail(errorId, projectId))!;
  const narr = `Attempt ${attemptId} on error ${errorId} by ${agent} [${outcome}]: ${input.approach}${input.command ? `\nCommand: ${input.command}` : ""}${input.failure_reason ? `\nWhy it did not work: ${input.failure_reason}` : ""}${input.notes ? `\nNotes: ${input.notes}` : ""}`;
  const items: HsItem[] = [
    {
      content: narr,
      context: `debugging attempt for ${errorId}`,
      tags: projectTags(slug, "attempt", [`error:${errorId}`, `outcome:${outcome}`]),
      document_id: `attempt-${attemptId}`,
      metadata: { error_id: errorId, attempt_id: attemptId, outcome, agent },
    },
    ...(outcome === "worked"
      ? [
          {
            content: errorDocumentText(updated),
            context: `error case ${errorId}`,
            tags: projectTags(slug, "error", ["status:" + updated.status]),
            document_id: `error-${errorId}`,
            metadata: { error_id: errorId, kind: "error", status: updated.status },
          },
        ]
      : []),
  ];
  const enqueued = await fireAndForgetRetain(bank, items);
  if (enqueued) await run(`UPDATE memory_events SET status = 'stored' WHERE project_id = ? AND ref_id = ? AND kind = 'attempt'`, projectId, attemptId);
  else await run(`UPDATE memory_events SET status = 'failed' WHERE project_id = ? AND ref_id = ? AND kind = 'attempt'`, projectId, attemptId);
  return { error: updated, attempt: updated.attempts.find((a) => a.id === attemptId)! };
}

export interface VerifyFixInput {
  root_cause: string;
  fix_summary: string;
  fix_steps?: string;
  verification: string;
  verification_evidence: string;
  verified_by?: string;
  attempt_id?: string;
  confidence?: number;
}

export async function verifyFix(
  errorId: string,
  input: VerifyFixInput,
  projectId: string = PROJECT_ID
): Promise<{ error: ErrorCaseDetail; solution: ErrorSolution; hindsight: { stored: boolean; error?: string; pages_refreshed?: string[] } } | null> {
  const { bank, slug } = await ctx(projectId);
  const detail = await getErrorDetail(errorId, projectId);
  if (!detail) return null;
  const verifiedBy = input.verified_by || "Agent";
  const now = nowIso();
  const solId = await nextId("S-", "error_solutions");
  await run(
    `INSERT INTO error_solutions (id, error_id, attempt_id, root_cause, fix_summary, fix_steps, verification, verification_evidence, verified_by, verified_at, confidence) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    solId,
    errorId,
    input.attempt_id || null,
    input.root_cause.slice(0, 2000),
    input.fix_summary.slice(0, 2000),
    (input.fix_steps || "").slice(0, 4000),
    input.verification.slice(0, 200),
    input.verification_evidence.slice(0, 2000),
    verifiedBy,
    now,
    Math.max(0, Math.min(100, input.confidence ?? 90))
  );
  await run(`UPDATE errors SET status = 'resolved', resolved_at = ?, last_seen_at = ?, last_agent = ? WHERE id = ?`, now, now, verifiedBy, errorId);
  await addEvent(projectId, "fix", verifiedBy, `Verified fix for ${errorId}`, input.fix_summary.slice(0, 180));
  await logMemory(projectId, "fix", solId, `Verified fix ${solId} for ${errorId}: ${input.fix_summary.slice(0, 120)}`, "queued", projectTags(slug, "fix"));

  const updated = (await getErrorDetail(errorId, projectId))!;
  const text = errorDocumentText(updated);
  const tags = projectTags(slug, "error", ["status:resolved", "verified:true"]);
  const hindsight: { stored: boolean; error?: string; pages_refreshed?: string[] } = { stored: false };

  try {
    await hsRetain(
      bank,
      [
        {
          content: text,
          context: `resolved error case ${errorId} with verified fix`,
          tags,
          document_id: `error-${errorId}`,
          metadata: { error_id: errorId, kind: "error", status: "resolved", verified: "true" },
        },
      ],
      { async: false, timeoutMs: 90_000 }
    );
    hindsight.stored = true;
    await run(`UPDATE memory_events SET status = 'stored' WHERE project_id = ? AND kind = 'fix' AND ref_id = ?`, projectId, solId);
    try {
      const models = await hsListMentalModels(bank, { detail: "metadata" });
      const targets = models.filter((m) => /fail|error|bug|incident|playbook/i.test(m.name));
      await Promise.all(targets.map((m) => hsRefreshMentalModel(bank, m.id).catch(() => {})));
      hindsight.pages_refreshed = targets.map((m) => m.name);
    } catch {
      /* page refresh is best-effort */
    }
  } catch (e) {
    hindsight.error = e instanceof Error ? e.message.slice(0, 300) : String(e);
    await run(`UPDATE memory_events SET status = 'failed' WHERE project_id = ? AND kind = 'fix' AND ref_id = ?`, projectId, solId);
  }

  const finalDetail = (await getErrorDetail(errorId, projectId))!;
  return { error: finalDetail, solution: finalDetail.solutions.find((s) => s.id === solId)!, hindsight };
}

export async function searchErrors(query: string, projectId: string = PROJECT_ID): Promise<{ query: string; matches: ErrorCaseDetail[] }> {
  const q = query.trim().toLowerCase();
  const allErrs = (await all<Record<string, unknown>>(`SELECT * FROM errors WHERE project_id = ?`, projectId)).map(parseRow);
  if (!q) {
    const matches = await Promise.all(allErrs.map((e) => getErrorDetail(e.id, projectId)));
    return { query, matches: matches.filter((m): m is ErrorCaseDetail => !!m) };
  }
  const tokens = q.split(/\s+/).filter((t) => t.length > 1);
  const scored = allErrs
    .map((e) => {
      const hay = `${e.id} ${e.title} ${e.message} ${e.signature} ${e.fingerprint} ${e.error_type} ${e.file_path} ${(e.tags || []).join(" ")}`.toLowerCase();
      let score = 0;
      if (e.id.toLowerCase() === q || e.fingerprint?.toLowerCase() === q) score += 100;
      if (hay.includes(q)) score += 40;
      for (const t of tokens) if (hay.includes(t)) score += 6;
      return { e, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const matches = await Promise.all(scored.map((s) => getErrorDetail(s.e.id, projectId)));
  return { query, matches: matches.filter((m): m is ErrorCaseDetail => !!m) };
}

export async function refreshErrorPages(bank: string = DEFAULT_BANK): Promise<{ refreshed: string[] }> {
  try {
    const models = await hsListMentalModels(bank, { detail: "metadata" });
    const targets = models.filter((m) => /fail|error|bug|incident|playbook/i.test(m.name));
    for (const m of targets) await hsRefreshMentalModel(bank, m.id).catch(() => {});
    return { refreshed: targets.map((m) => m.name) };
  } catch {
    return { refreshed: [] };
  }
}

export async function projectBank(projectId: string = PROJECT_ID): Promise<string> {
  return (await getProject(projectId))?.bank_id || DEFAULT_BANK;
}
