// Minimal, dependency-free Hindsight REST adapter for Superior.
// Docs: https://hindsight.ai/oss  ·  API base: http://localhost:8888
// Every function degrades gracefully: callers can decide whether a Hindsight failure is fatal.

export const HINDSIGHT_URL = (process.env.HINDSIGHT_URL || "http://localhost:8888").replace(/\/$/, "");
export const DEFAULT_BANK = process.env.HINDSIGHT_BANK_ID || "superior";
/** Optional bearer token — required for Hindsight Cloud (https://api.hindsight.ai), optional self-hosted. */
export const HINDSIGHT_API_KEY = process.env.HINDSIGHT_API_KEY || "";

export interface HsItem {
  content: string;
  context?: string;
  timestamp?: string;
  tags?: string[];
  metadata?: Record<string, string>;
  document_id?: string;
}

export interface HsRecallResult {
  id: string;
  text: string;
  type?: string | null;
  context?: string | null;
  mentioned_at?: string | null;
  document_id?: string | null;
  tags?: string[] | null;
  scores?: Record<string, number> | null;
}

export interface HsMentalModel {
  id: string;
  name: string;
  content?: string | null;
  source_query?: string | null;
  tags?: string[];
  is_page?: boolean | null;
  is_knowledge_page?: boolean | null;
  is_stale?: boolean | null;
  last_refreshed_at?: string | null;
  created_at?: string | null;
  trigger?: Record<string, unknown> | null;
}

export class HindsightError extends Error {
  status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
    this.name = "HindsightError";
  }
}

async function hs<T = unknown>(path: string, init?: RequestInit, timeoutMs = 120_000): Promise<T> {
  const url = `${HINDSIGHT_URL}${path}`;
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(HINDSIGHT_API_KEY ? { Authorization: `Bearer ${HINDSIGHT_API_KEY}` } : {}),
        ...(init?.headers || {}),
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new HindsightError(`Hindsight unreachable at ${HINDSIGHT_URL} (${msg})`, 0);
  }
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  if (!res.ok) {
    const detail =
      typeof data === "object" && data !== null
        ? JSON.stringify(data).slice(0, 500)
        : String(data).slice(0, 500);
    throw new HindsightError(`Hindsight ${init?.method || "GET"} ${path} → ${res.status}: ${detail}`, res.status);
  }
  return data as T;
}

// ---------- Health / stats ----------
export async function hsHealth(): Promise<{ ok: boolean; url: string; detail?: string }> {
  try {
    await hs(`/health`, { method: "GET" }, 4000);
    return { ok: true, url: HINDSIGHT_URL };
  } catch (e) {
    return { ok: false, url: HINDSIGHT_URL, detail: e instanceof Error ? e.message : String(e) };
  }
}

export async function hsStats(bank = DEFAULT_BANK): Promise<Record<string, unknown> | null> {
  try {
    return await hs<Record<string, unknown>>(`/v1/default/banks/${encodeURIComponent(bank)}/stats`, { method: "GET" }, 8000);
  } catch {
    return null;
  }
}

export async function hsListOperations(bank = DEFAULT_BANK, limit = 20): Promise<Record<string, unknown>[]> {
  try {
    const r = await hs<{ operations?: Record<string, unknown>[] } | Record<string, unknown>[]>(
      `/v1/default/banks/${encodeURIComponent(bank)}/operations?limit=${limit}`,
      { method: "GET" },
      8000
    );
    if (Array.isArray(r)) return r;
    return (r.operations as Record<string, unknown>[]) || [];
  } catch {
    return [];
  }
}

// ---------- Retain ----------
// By default Hindsight retain is synchronous (async: false): it waits for fact extraction + indexing.
// Use asyncRetain for non-critical mirrors; use retain() when the next read must see the memory.
export async function hsRetain(
  bank: string,
  items: HsItem[],
  opts: { async?: boolean; timeoutMs?: number } = {}
): Promise<{ success?: boolean; operation_id?: string; items_count?: number; [k: string]: unknown }> {
  if (!items.length) return { success: true, items_count: 0 };
  return hs(
    `/v1/default/banks/${encodeURIComponent(bank)}/memories`,
    {
      method: "POST",
      body: JSON.stringify({ items, async: opts.async ?? false }),
    },
    opts.timeoutMs ?? (opts.async ? 15_000 : 180_000)
  );
}

/**
 * Enqueue an asynchronous retain (Hindsight extracts facts in the background). Returns true when the
 * enqueue request was accepted. Awaiting the enqueue is cheap (async:true returns immediately) and —
 * unlike a detached promise — is safe in serverless runtimes where work after the response is killed.
 */
export async function fireAndForgetRetain(bank: string, items: HsItem[]): Promise<boolean> {
  if (!items.length) return true;
  try {
    await hsRetain(bank, items, { async: true, timeoutMs: 12_000 });
    return true;
  } catch {
    return false;
  }
}

// ---------- Recall ----------
export async function hsRecall(
  bank: string,
  query: string,
  opts: {
    tags?: string[];
    tags_match?: "any" | "all" | "any_strict" | "all_strict" | "exact";
    types?: string[];
    max_tokens?: number;
    budget?: "low" | "mid" | "high";
    timeoutMs?: number;
  } = {}
): Promise<{ results: HsRecallResult[]; [k: string]: unknown }> {
  const body: Record<string, unknown> = {
    query,
    max_tokens: opts.max_tokens ?? 2048,
    budget: opts.budget ?? "mid",
  };
  if (opts.tags?.length) {
    body.tags = opts.tags;
    body.tags_match = opts.tags_match ?? "any";
  }
  if (opts.types?.length) body.types = opts.types;
  const r = await hs<{ results?: HsRecallResult[] }>(
    `/v1/default/banks/${encodeURIComponent(bank)}/memories/recall`,
    { method: "POST", body: JSON.stringify(body) },
    opts.timeoutMs ?? 60_000
  );
  return { ...r, results: r.results || [] };
}

// ---------- Reflect ----------
export async function hsReflect(
  bank: string,
  query: string,
  opts: {
    context?: string;
    tags?: string[];
    tags_match?: "any" | "all" | "any_strict" | "all_strict" | "exact";
    budget?: "low" | "mid" | "high";
    max_tokens?: number;
    timeoutMs?: number;
  } = {}
): Promise<{ text: string; based_on?: unknown; usage?: unknown; [k: string]: unknown }> {
  const body: Record<string, unknown> = {
    query,
    budget: opts.budget ?? "low",
    max_tokens: opts.max_tokens ?? 1400,
  };
  if (opts.context) body.context = opts.context;
  if (opts.tags?.length) {
    body.tags = opts.tags;
    body.tags_match = opts.tags_match ?? "any";
  }
  return hs(
    `/v1/default/banks/${encodeURIComponent(bank)}/reflect`,
    { method: "POST", body: JSON.stringify(body) },
    opts.timeoutMs ?? 120_000
  );
}

// ---------- Mental models / Pages ----------
export async function hsListMentalModels(
  bank = DEFAULT_BANK,
  opts: { detail?: "basic" | "metadata" | "content" | "full"; excludePages?: boolean } = {}
): Promise<HsMentalModel[]> {
  const q = new URLSearchParams();
  q.set("detail", opts.detail ?? "content");
  if (opts.excludePages) q.set("exclude_pages", "true");
  const r = await hs<{ mental_models?: HsMentalModel[]; items?: HsMentalModel[] } | HsMentalModel[]>(
    `/v1/default/banks/${encodeURIComponent(bank)}/mental-models?${q.toString()}`,
    { method: "GET" },
    20_000
  );
  if (Array.isArray(r)) return r;
  return (r.mental_models || r.items || []) as HsMentalModel[];
}

export async function hsGetMentalModel(bank: string, id: string): Promise<HsMentalModel> {
  return hs<HsMentalModel>(
    `/v1/default/banks/${encodeURIComponent(bank)}/mental-models/${encodeURIComponent(id)}?detail=content`,
    { method: "GET" },
    20_000
  );
}

export async function hsCreateMentalModel(
  bank: string,
  input: {
    id?: string;
    name: string;
    source_query: string;
    tags?: string[];
    max_tokens?: number;
    trigger?: Record<string, unknown>;
  }
): Promise<Record<string, unknown>> {
  return hs(
    `/v1/default/banks/${encodeURIComponent(bank)}/mental-models`,
    { method: "POST", body: JSON.stringify(input) },
    30_000
  );
}

export async function hsUpdateMentalModel(
  bank: string,
  id: string,
  patch: Record<string, unknown>
): Promise<Record<string, unknown>> {
  return hs(
    `/v1/default/banks/${encodeURIComponent(bank)}/mental-models/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(patch) },
    30_000
  );
}

export async function hsRefreshMentalModel(bank: string, id: string): Promise<Record<string, unknown>> {
  return hs(
    `/v1/default/banks/${encodeURIComponent(bank)}/mental-models/${encodeURIComponent(id)}/refresh`,
    { method: "POST", body: JSON.stringify({}) },
    30_000
  );
}

export interface HsPageTreeNode {
  id: string;
  name: string;
  type?: string;
  is_stale?: boolean;
  children?: HsPageTreeNode[];
}

export async function hsPageTree(bank = DEFAULT_BANK): Promise<HsPageTreeNode[]> {
  try {
    const r = await hs<{ roots?: HsPageTreeNode[] }>(
      `/v1/default/banks/${encodeURIComponent(bank)}/pages/tree`,
      { method: "GET" },
      20_000
    );
    return r.roots || [];
  } catch {
    return [];
  }
}

export async function hsGetPage(bank: string, pageId: string): Promise<{ markdown?: string; name?: string } | null> {
  try {
    return await hs<{ markdown?: string; name?: string }>(
      `/v1/default/banks/${encodeURIComponent(bank)}/pages/${encodeURIComponent(pageId)}`,
      { method: "GET" },
      20_000
    );
  } catch {
    return null;
  }
}

// ---------- Content builders (what Superior tells Hindsight) ----------
export function errorDocumentText(e: {
  id: string;
  title: string;
  status: string;
  severity: string;
  error_type: string;
  signature: string;
  message: string;
  stack_trace?: string;
  environment?: string;
  file_path?: string;
  recurrence_count: number;
  attempts?: { agent: string; approach: string; command?: string; outcome: string; failure_reason?: string; notes?: string }[];
  solutions?: { root_cause: string; fix_summary: string; fix_steps?: string; verification?: string; verification_evidence?: string; verified_by?: string; verified_at?: string }[];
}): string {
  const lines: string[] = [];
  lines.push(`Error case ${e.id}: ${e.title}`);
  lines.push(`Status: ${e.status} | Severity: ${e.severity} | Type: ${e.error_type} | Recurrence: ${e.recurrence_count}`);
  lines.push(`Signature: ${e.signature}`);
  lines.push(`Message: ${e.message}`);
  if (e.file_path) lines.push(`Likely file: ${e.file_path}`);
  if (e.environment) lines.push(`Environment: ${e.environment}`);
  if (e.stack_trace) lines.push(`Stack / repro:\n${e.stack_trace}`);
  if (e.attempts?.length) {
    lines.push(`\nFailed / partial attempts (dead ends — do NOT retry these blindly):`);
    for (const a of e.attempts) {
      lines.push(`- [${a.outcome}] ${a.agent}: ${a.approach}${a.command ? ` (command: ${a.command})` : ""}${a.failure_reason ? ` → ${a.failure_reason}` : ""}${a.notes ? ` — ${a.notes}` : ""}`);
    }
  }
  if (e.solutions?.length) {
    lines.push(`\nVerified solutions:`);
    for (const s of e.solutions) {
      lines.push(`- Root cause: ${s.root_cause}`);
      lines.push(`  Fix: ${s.fix_summary}`);
      if (s.fix_steps) lines.push(`  Steps: ${s.fix_steps.replace(/\n/g, " | ")}`);
      if (s.verification) lines.push(`  Verification (${s.verification}): ${s.verification_evidence || "recorded"}`);
      lines.push(`  Verified by ${s.verified_by || "agent"}${s.verified_at ? ` at ${s.verified_at}` : ""}`);
    }
  } else {
    lines.push(`\nNo verified fix recorded yet.`);
  }
  return lines.join("\n");
}

export function decisionDocumentText(d: {
  id: string;
  title: string;
  status: string;
  context: string;
  decision: string;
  consequences: string;
  alternatives?: string;
  decided_by?: string;
  decided_at?: string;
}): string {
  return [
    `Decision ${d.id}: ${d.title} [${d.status}]`,
    `Decided by: ${d.decided_by || "team"} on ${(d.decided_at || "").slice(0, 10)}`,
    `Context: ${d.context}`,
    `Decision: ${d.decision}`,
    `Consequences: ${d.consequences}`,
    d.alternatives ? `Alternatives considered: ${d.alternatives}` : "",
  ].filter(Boolean).join("\n");
}

export function taskDocumentText(t: {
  id: string;
  title: string;
  status: string;
  priority: string;
  assignee: string;
  description?: string;
  labels?: string[];
}): string {
  return `Task ${t.id}: ${t.title}\nStatus: ${t.status} | Priority: ${t.priority} | Assignee: ${t.assignee || "unassigned"} | Labels: ${(t.labels || []).join(", ")}\n${t.description || ""}`;
}

export function featureDocumentText(f: {
  id: string;
  name: string;
  status: string;
  progress: number;
  owner: string;
  description?: string;
}): string {
  return `Feature ${f.id}: ${f.name}\nStatus: ${f.status} (${f.progress}%) | Owner: ${f.owner || "unassigned"}\n${f.description || ""}`;
}

export function projectTags(projectSlug: string, type: string, extra: string[] = []): string[] {
  return [`project:${projectSlug}`, `type:${type}`, ...extra];
}
