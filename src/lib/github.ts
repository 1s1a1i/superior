import { execFileSync } from "node:child_process";
import { getDb, getProject, PROJECT_ID, addEvent, nowIso } from "./db";
import type { GithubItem } from "./types";

function ghToken(): string | null {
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

async function ghGet<T>(path: string, token: string | null): Promise<T> {
  const res = await fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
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
  return (await res.json()) as T;
}

export function getGithubItems(): GithubItem[] {
  const db = getDb();
  const rows = db
    .prepare(`SELECT * FROM github_items WHERE project_id = ? ORDER BY CASE kind WHEN 'pr' THEN 0 ELSE 1 END, number DESC`)
    .all(PROJECT_ID) as unknown as (GithubItem & { labels: unknown })[];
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

export async function syncGitHub(): Promise<SyncResult> {
  const project = getProject();
  if (!project?.github_repo) return { ok: false, error: "No github_repo configured on the project" };
  const token = ghToken();
  const db = getDb();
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

  // Preserve error links that already exist for the same item number + kind
  const existing = db.prepare(`SELECT kind, number, linked_error_id FROM github_items WHERE project_id = ?`).all(PROJECT_ID) as { kind: string; number: number; linked_error_id: string | null }[];
  const linkMap = new Map(existing.map((r) => [`${r.kind}:${r.number}`, r.linked_error_id]));
  const knownErrors = new Set((db.prepare(`SELECT id FROM errors WHERE project_id = ?`).all(PROJECT_ID) as { id: string }[]).map((r) => r.id));
  // Link an item to a known error case when its title/body references one (e.g. "Tracked as error case E-104").
  const linkFor = (kind: string, number: number, title: string, body: string | null | undefined): string | null => {
    const mentioned = `${title}\n${body || ""}`.match(/\bE-\d{3}\b/g) || [];
    const match = mentioned.find((m) => knownErrors.has(m));
    return match || linkMap.get(`${kind}:${number}`) || null;
  };

  const now = nowIso();
  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare(`DELETE FROM github_items WHERE project_id = ?`).run(PROJECT_ID);
    const ins = db.prepare(
      `INSERT OR REPLACE INTO github_items (id, project_id, kind, number, title, state, author, labels, url, body, created_at, updated_at, linked_error_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`
    );
    let issueCount = 0;
    let prCount = 0;
    for (const it of issues) {
      if (it.pull_request) continue;
      const labels = (it.labels || []).map((l) => (typeof l === "string" ? l : l.name || "")).filter(Boolean);
      ins.run(
        `GH-${it.number}`,
        PROJECT_ID,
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
        linkFor("issue", it.number, it.title, it.body)
      );
      issueCount++;
    }
    for (const pr of pulls) {
      const labels = (pr.labels || []).map((l) => (typeof l === "string" ? l : l.name || "")).filter(Boolean);
      const state = pr.merged_at ? "merged" : pr.state === "open" ? "open" : "closed";
      ins.run(
        `GH-${pr.number}`,
        PROJECT_ID,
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
        linkFor("pr", pr.number, pr.title, pr.body)
      );
      prCount++;
    }
    db.prepare(`INSERT INTO settings (key, value) VALUES ('github_synced_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(now);
    db.prepare(`INSERT INTO settings (key, value) VALUES ('github_repo_meta', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).run(
      JSON.stringify({ full_name: repo.full_name, description: repo.description, stars: repo.stargazers_count, open_issues: repo.open_issues_count })
    );
    db.exec("COMMIT");
    addEvent(PROJECT_ID, "github", "GitHub Sync", `Synced ${project.github_repo}`, `${issueCount} issues · ${prCount} pull requests`);
    refreshTaskFromPrs();
    return { ok: true, repo: project.github_repo, issues: issueCount, prs: prCount, synced_at: now, message: `Synced ${issueCount} issues and ${prCount} pull requests from ${project.github_repo}` };
  } catch (e) {
    db.exec("ROLLBACK");
    return { ok: false, error: e instanceof Error ? e.message : String(e), repo: project.github_repo };
  }
}

function refreshTaskFromPrs() {
  // Simple linkage: a merged PR whose title mentions a task id (T-###) moves that task to done if it is in review.
  const db = getDb();
  const merged = db.prepare(`SELECT * FROM github_items WHERE project_id = ? AND kind = 'pr' AND state = 'merged'`).all(PROJECT_ID) as unknown as GithubItem[];
  for (const pr of merged) {
    const m = String(pr.title).match(/\bT-\d+\b/);
    if (!m) continue;
    db.prepare(`UPDATE tasks SET status = 'done', updated_at = ? WHERE id = ? AND status IN ('review','in_progress')`).run(nowIso(), m[0]);
  }
}

export function getGithubMeta(): { synced_at: string | null; repo_meta: Record<string, unknown> | null } {
  const db = getDb();
  const a = db.prepare(`SELECT value FROM settings WHERE key = 'github_synced_at'`).get() as { value: string } | undefined;
  const b = db.prepare(`SELECT value FROM settings WHERE key = 'github_repo_meta'`).get() as { value: string } | undefined;
  let meta: Record<string, unknown> | null = null;
  try {
    meta = b?.value ? JSON.parse(b.value) : null;
  } catch {
    meta = null;
  }
  return { synced_at: a?.value || null, repo_meta: meta };
}
