import { execFileSync } from "node:child_process";
import { addEvent, all, batch, get, getProject, nowIso, PROJECT_ID, run } from "./db";
import type { GithubItem } from "./types";

export function ghToken(): string | null {
  if (process.env.GITHUB_TOKEN) return process.env.GITHUB_TOKEN;
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  try {
    const out = execFileSync("gh", ["auth", "token"], { encoding: "utf8", timeout: 8000, windowsHide: true });
    const t = out.trim();
    return t || null;
  } catch {
    return null;
  }
}

export async function ghGet<T>(path: string, token: string | null, opts: { raw?: boolean } = {}): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: opts.raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
      "User-Agent": "superior-project-brain",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GitHub ${path} → ${res.status} ${text.slice(0, 120)}`);
  }
  if (opts.raw) return (await res.text()) as unknown as T;
  return (await res.json()) as T;
}

export async function getGithubItems(projectId: string = PROJECT_ID): Promise<GithubItem[]> {
  const rows = await all<GithubItem & { labels: unknown }>(
    `SELECT * FROM github_items WHERE project_id = ? ORDER BY CASE kind WHEN 'pr' THEN 0 ELSE 1 END, number DESC`,
    projectId
  );
  return rows.map((r) => ({ ...r, labels: safeLabels(r.labels) }));
}

function safeLabels(v: unknown): string[] {
  if (Array.isArray(v)) return v.map(String);
  if (typeof v !== "string") return [];
  try {
    const p = JSON.parse(v);
    return Array.isArray(p) ? p.map(String) : [];
  } catch {
    return [];
  }
}

interface GhIssue {
  number: number;
  title: string;
  state: string;
  user?: { login?: string };
  labels?: (string | { name?: string })[];
  html_url?: string;
  body?: string | null;
  created_at?: string;
  updated_at?: string;
  pull_request?: unknown;
}
interface GhPull extends GhIssue {
  merged_at?: string | null;
  draft?: boolean;
}

export interface SyncResult {
  ok: boolean;
  error?: string;
  repo?: string;
  issues?: number;
  prs?: number;
  synced_at?: string;
  message?: string;
}

export async function syncGitHub(projectId: string = PROJECT_ID): Promise<SyncResult> {
  const project = await getProject(projectId);
  if (!project?.github_repo) return { ok: false, error: "No GitHub repository is connected to this project yet." };
  const token = ghToken();
  let repo: { full_name?: string; description?: string; stargazers_count?: number; open_issues_count?: number };
  let issues: GhIssue[];
  let pulls: GhPull[];
  try {
    [repo, issues, pulls] = await Promise.all([
      ghGet<{ full_name?: string; description?: string; stargazers_count?: number; open_issues_count?: number }>(`/repos/${project.github_repo}`, token),
      ghGet<GhIssue[]>(`/repos/${project.github_repo}/issues?state=all&per_page=40&sort=updated`, token),
      ghGet<GhPull[]>(`/repos/${project.github_repo}/pulls?state=all&per_page=40&sort=updated`, token),
    ]);
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), repo: project.github_repo };
  }

  const existing = await all<{ kind: string; number: number; linked_error_id: string | null }>(
    `SELECT kind, number, linked_error_id FROM github_items WHERE project_id = ?`,
    projectId
  );
  const linkMap = new Map(existing.map((r) => [`${r.kind}:${r.number}`, r.linked_error_id]));
  const knownErrors = new Set((await all<{ id: string }>(`SELECT id FROM errors WHERE project_id = ?`, projectId)).map((r) => r.id));
  const linkFor = (kind: string, number: number, title: string, body: string | null | undefined): string | null => {
    const mentioned = `${title}\n${body || ""}`.match(/\bE-\d{3}\b/g) || [];
    const match = mentioned.find((m) => knownErrors.has(m));
    return match || linkMap.get(`${kind}:${number}`) || null;
  };

  const now = nowIso();
  const stmts: { sql: string; args?: unknown[] }[] = [];
  stmts.push({ sql: `DELETE FROM github_items WHERE project_id = ?`, args: [projectId] });
  const insertSql = `INSERT OR REPLACE INTO github_items (id, project_id, kind, number, title, state, author, labels, url, body, created_at, updated_at, linked_error_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`;

  let issueCount = 0;
  let prCount = 0;
  for (const it of issues) {
    if (it.pull_request) continue;
    const labels = (it.labels || []).map((l) => (typeof l === "string" ? l : l.name || "")).filter(Boolean);
    stmts.push({
      sql: insertSql,
      args: [
        `GH-${it.number}`,
        projectId,
        "issue",
        it.number,
        it.title,
        it.state === "open" ? "open" : "closed",
        it.user?.login || "unknown",
        JSON.stringify(labels),
        it.html_url || "",
        (it.body || "").slice(0, 2000),
        it.created_at || now,
        it.updated_at || now,
        linkFor("issue", it.number, it.title, it.body),
      ],
    });
    issueCount++;
  }
  for (const pr of pulls) {
    const labels = (pr.labels || []).map((l) => (typeof l === "string" ? l : l.name || "")).filter(Boolean);
    const state = pr.merged_at ? "merged" : pr.state === "open" ? "open" : "closed";
    stmts.push({
      sql: insertSql,
      args: [
        `GH-${pr.number}`,
        projectId,
        "pr",
        pr.number,
        pr.title,
        state,
        pr.user?.login || "unknown",
        JSON.stringify(labels),
        pr.html_url || "",
        (pr.body || "").slice(0, 2000),
        pr.created_at || now,
        pr.updated_at || now,
        linkFor("pr", pr.number, pr.title, pr.body),
      ],
    });
    prCount++;
  }
  stmts.push({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [`${projectId}:github_synced_at`, now],
  });
  stmts.push({
    sql: `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    args: [
      `${projectId}:github_repo_meta`,
      JSON.stringify({ full_name: repo.full_name, description: repo.description, stars: repo.stargazers_count, open_issues: repo.open_issues_count }),
    ],
  });
  try {
    await batch(stmts);
    await addEvent(projectId, "github", "GitHub Sync", `Synced ${project.github_repo}`, `${issueCount} issues · ${prCount} pull requests`);
    await refreshTaskFromPrs(projectId);
    return {
      ok: true,
      repo: project.github_repo,
      issues: issueCount,
      prs: prCount,
      synced_at: now,
      message: `Synced ${issueCount} issues and ${prCount} pull requests from ${project.github_repo}`,
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e), repo: project.github_repo };
  }
}

async function refreshTaskFromPrs(projectId: string) {
  const merged = await all<GithubItem>(`SELECT * FROM github_items WHERE project_id = ? AND kind = 'pr' AND state = 'merged'`, projectId);
  for (const pr of merged) {
    const m = String(pr.title).match(/\bT-\d+\b/);
    if (!m) continue;
    await run(`UPDATE tasks SET status = 'done', updated_at = ? WHERE id = ? AND project_id = ? AND status IN ('review','in_progress')`, nowIso(), m[0], projectId);
  }
}

export async function getGithubMeta(projectId: string = PROJECT_ID): Promise<{ synced_at: string | null; repo_meta: Record<string, unknown> | null }> {
  const [a, b] = await Promise.all([
    get<{ value: string }>(`SELECT value FROM settings WHERE key = ?`, `${projectId}:github_synced_at`),
    get<{ value: string }>(`SELECT value FROM settings WHERE key = ?`, `${projectId}:github_repo_meta`),
  ]);
  let meta: Record<string, unknown> | null = null;
  try {
    meta = b?.value ? JSON.parse(b.value) : null;
  } catch {
    meta = null;
  }
  return { synced_at: a?.value || null, repo_meta: meta };
}
