import { all, getProject, nowIso, run } from "./db";
import { ghGet, ghToken, syncGitHub } from "./github";
import {
  DEFAULT_BANK,
  hsCreateMentalModel,
  hsListMentalModels,
  hsRefreshMentalModel,
  hsRetain,
  projectTags,
  type HsItem,
} from "./hindsight";

export interface PageDef {
  key: string;
  name: string;
  source_query: string;
  tags: (slug: string) => string[];
  max_tokens: number;
}

/** The six living Pages every project gets. tags_match is always "any" (see error case E-104). */
export const PAGE_DEFS: PageDef[] = [
  {
    key: "brief",
    name: "Project Brief",
    source_query:
      "What is this project, what does it do, and where does development stand right now? Summarise current focus, shipped features, open risks and recent wins.",
    tags: (slug) => [`project:${slug}`],
    max_tokens: 1100,
  },
  {
    key: "architecture",
    name: "Architecture",
    source_query:
      "What are the system components of this project, how do they fit together, which technologies do they use, and which architecture decisions govern them?",
    tags: (slug) => [`project:${slug}`, "type:architecture"],
    max_tokens: 1500,
  },
  {
    key: "decisions",
    name: "Decisions Log",
    source_query:
      "Which architecture decisions have been accepted or proposed, what problem did each solve, what was decided and what consequences must every agent respect?",
    tags: (slug) => [`project:${slug}`, "type:decision"],
    max_tokens: 1500,
  },
  {
    key: "failures",
    name: "Known Failure Patterns",
    source_query:
      "What errors have occurred in this project, what failed attempts were dead ends, and what verified fixes resolved them? Group by failure pattern and always list the dead ends first, then the verified fix with its evidence.",
    tags: (slug) => [`project:${slug}`, "type:error"],
    max_tokens: 1800,
  },
  {
    key: "progress",
    name: "Current Progress",
    source_query:
      "What features and tasks are shipped, in progress, in review, or planned — and which agents or people own them?",
    tags: (slug) => [`project:${slug}`, "type:feature", "type:task"],
    max_tokens: 1300,
  },
  {
    key: "github",
    name: "GitHub Pulse",
    source_query:
      "What GitHub issues and pull requests are open, merged or closed, what are they about, and how do they relate to known errors and work in progress?",
    tags: (slug) => [`project:${slug}`, "type:github"],
    max_tokens: 1000,
  },
];

function triggerFor(tagsMatch: "any" | "all") {
  return {
    mode: "full",
    tags_match: tagsMatch,
    fact_types: ["world", "experience", "observation"],
    exclude_mental_models: true,
    refresh_after_consolidation: false,
    min_refresh_interval_seconds: 60,
  };
}

export interface IngestResult {
  ok: boolean;
  repo: string | null;
  retained: number;
  pages_created: string[];
  pages_existing: string[];
  refresh_triggered: string[];
  warnings: string[];
  error?: string;
}

interface RepoMeta {
  full_name?: string;
  description?: string | null;
  default_branch?: string;
  language?: string | null;
  stargazers_count?: number;
  topics?: string[];
  html_url?: string;
  private?: boolean;
}

interface TreeNode {
  path: string;
  type: string;
  size?: number;
}

const MANIFEST_CANDIDATES = [
  "package.json",
  "pyproject.toml",
  "requirements.txt",
  "go.mod",
  "Cargo.toml",
  "composer.json",
  "Gemfile",
  "pom.xml",
  "build.gradle",
];

async function tryRaw(repo: string, path: string, ref: string, token: string | null): Promise<string | null> {
  try {
    const text = await ghGet<string>(`/repos/${repo}/contents/${encodeURIComponent(path).replace(/%2F/g, "/")}?ref=${encodeURIComponent(ref)}`, token, {
      raw: true,
    });
    return typeof text === "string" ? text : null;
  } catch {
    return null;
  }
}

/** Create the six living Pages for a project bank (idempotent) and trigger a first refresh. */
export async function ensureProjectPages(
  bank: string,
  slug: string,
  projectId: string
): Promise<{ created: string[]; existing: string[]; refreshed: string[]; error?: string }> {
  const created: string[] = [];
  const existing: string[] = [];
  const refreshed: string[] = [];
  let models: { id: string; name: string }[] = [];
  try {
    models = await hsListMentalModels(bank, { detail: "metadata" });
  } catch {
    models = [];
  }
  const byName = new Map(models.map((m) => [m.name, m]));
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (const p of PAGE_DEFS) {
    const cur = byName.get(p.name);
    if (cur) {
      existing.push(p.name);
      continue;
    }
    const id = `${projectId}_${p.key}`.replace(/[^a-zA-Z0-9_]/g, "_");
    try {
      await hsCreateMentalModel(bank, {
        id,
        name: p.name,
        source_query: p.source_query,
        tags: p.tags(slug),
        max_tokens: p.max_tokens,
        trigger: triggerFor("any"),
      });
      created.push(p.name);
      await sleep(400);
      try {
        await hsRefreshMentalModel(bank, id);
        refreshed.push(p.name);
      } catch {
        /* the page still builds on the next refresh */
      }
    } catch (e) {
      return { created, existing, refreshed, error: e instanceof Error ? e.message.slice(0, 300) : String(e) };
    }
  }
  return { created, existing, refreshed };
}

/**
 * Ingest a project's GitHub repository (README, structure, manifests, commits, issues/PRs) into its
 * Hindsight bank and create its living Pages. Safe to call repeatedly.
 */
export async function ingestProject(projectId: string): Promise<IngestResult> {
  const project = await getProject(projectId);
  if (!project) {
    return { ok: false, repo: null, retained: 0, pages_created: [], pages_existing: [], refresh_triggered: [], warnings: [], error: "Project not found" };
  }
  const bank = project.bank_id || DEFAULT_BANK;
  const slug = project.slug || projectId;
  const warnings: string[] = [];
  const items: HsItem[] = [];
  const docIds: { id: string; summary: string }[] = [];
  const repo = project.github_repo || "";

  // 1. Project brief document (always)
  const briefContent = [
    `Project Brief — ${project.name}`,
    project.tagline ? `Tagline: ${project.tagline}` : "",
    `Description: ${project.description || "No description provided."}`,
    repo ? `Repository: https://github.com/${repo}` : "No GitHub repository connected yet.",
    `Created: ${(project.created_at || "").slice(0, 10)}`,
  ]
    .filter(Boolean)
    .join("\n");
  items.push({
    content: briefContent,
    context: "project overview",
    tags: projectTags(slug, "project"),
    document_id: "project-brief",
    metadata: { kind: "project" },
  });
  docIds.push({ id: "project-brief", summary: `Project brief for ${project.name}` });

  // 2. Repository context from GitHub (public repos work without a token; private repos need GITHUB_TOKEN)
  let repoMeta: RepoMeta | null = null;
  if (repo) {
    const token = ghToken();
    try {
      repoMeta = await ghGet<RepoMeta>(`/repos/${repo}`, token);
    } catch (e) {
      warnings.push(
        `Could not read GitHub repo ${repo}: ${e instanceof Error ? e.message.slice(0, 160) : String(e)}${token ? "" : " (private repos need a GITHUB_TOKEN server env)"}`
      );
    }
    if (repoMeta) {
      const branch = project.default_branch || repoMeta.default_branch || "main";
      const [readme, treeResp] = await Promise.all([
        tryRaw(repo, "README.md", branch, token).then((v) => v || tryRaw(repo, "readme.md", branch, token)),
        ghGet<{ tree?: TreeNode[] }>(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`, token).catch(() => ({ tree: [] as TreeNode[] })),
      ]);
      const tree = (treeResp.tree || []).filter((n) => n.type === "blob" || n.type === "tree");
      const topLevel = [...new Set(tree.filter((n) => n.path.includes("/") ? false : true).map((n) => n.path))].slice(0, 60);
      const dirs = [...new Set(tree.filter((n) => n.path.includes("/")).map((n) => n.path.split("/")[0]))].slice(0, 40);
      const codeFiles = tree.filter((n) => n.type === "blob" && !/node_modules|\.git\/|dist\/|build\/|\.next\//.test(n.path) && /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|rb|php|cs|kt|swift|sql|md|json|toml|yaml|yml)$/i.test(n.path));
      const manifests: string[] = [];
      for (const name of MANIFEST_CANDIDATES) {
        if (tree.some((n) => n.path === name)) {
          const text = await tryRaw(repo, name, branch, token);
          if (text) manifests.push(`--- ${name} ---\n${text.slice(0, 2200)}`);
        }
      }
      const commits = await ghGet<{ commit?: { message?: string; author?: { name?: string; date?: string } }; sha?: string }[]>(
        `/repos/${repo}/commits?per_page=10`,
        token
      ).catch(() => []);

      const overview = [
        `Repository ${repoMeta.full_name || repo}`,
        repoMeta.description ? `Description: ${repoMeta.description}` : "",
        `Primary language: ${repoMeta.language || "unknown"} | Default branch: ${branch} | Stars: ${repoMeta.stargazers_count ?? 0}`,
        repoMeta.topics?.length ? `Topics: ${repoMeta.topics.join(", ")}` : "",
        readme ? `\nREADME:\n${readme.slice(0, 6500)}` : "\n(no README found)",
      ]
        .filter(Boolean)
        .join("\n");
      items.push({
        content: overview,
        context: "repository overview and README",
        tags: projectTags(slug, "repo", ["type:architecture"]),
        document_id: "repo-overview",
        metadata: { kind: "repo", repo },
      });
      docIds.push({ id: "repo-overview", summary: `Repository overview & README for ${repo}` });

      const structure = [
        `Repository structure for ${repo} (${tree.length} paths indexed)`,
        topLevel.length ? `Top-level entries: ${topLevel.join(", ")}` : "",
        dirs.length ? `Directories: ${dirs.join(", ")}` : "",
        `Source files (${codeFiles.length}):`,
        ...codeFiles.slice(0, 140).map((n) => `- ${n.path}`),
        manifests.length ? `\nManifests:\n${manifests.join("\n\n")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      items.push({
        content: structure.slice(0, 9000),
        context: "repository structure, key files and manifests",
        tags: projectTags(slug, "repo", ["type:architecture"]),
        document_id: "repo-structure",
        metadata: { kind: "architecture", repo },
      });
      docIds.push({ id: "repo-structure", summary: `Repository structure & manifests for ${repo}` });

      if (commits.length) {
        const commitDoc = [
          `Recent commits on ${repo} (${branch}):`,
          ...commits.map((c) => `- ${c.sha?.slice(0, 7) || ""} ${(c.commit?.message || "").split("\n")[0]} — ${c.commit?.author?.name || "unknown"} (${(c.commit?.author?.date || "").slice(0, 10)})`),
        ].join("\n");
        items.push({
          content: commitDoc,
          context: "recent repository commits",
          tags: projectTags(slug, "repo"),
          document_id: "repo-commits",
          metadata: { kind: "commits", repo },
        });
        docIds.push({ id: "repo-commits", summary: `Recent commits for ${repo}` });
      }

      // Issues + PRs into the structured DB (also links E-### mentions to existing error cases)
      const sync = await syncGitHub(projectId);
      if (!sync.ok) warnings.push(`GitHub issue/PR sync skipped: ${sync.error || "unknown error"}`);
    }
  }

  // GitHub pulse doc from synced items
  const ghItems = await all<{ kind: string; number: number; title: string; state: string; author: string; labels: string; linked_error_id: string | null; body: string }>(
    `SELECT kind, number, title, state, author, labels, linked_error_id, body FROM github_items WHERE project_id = ? ORDER BY number DESC LIMIT 60`,
    projectId
  );
  if (ghItems.length) {
    const ghDoc = [
      `GitHub pulse for ${repo}:`,
      ...ghItems.map(
        (g) =>
          `- [${g.kind.toUpperCase()} #${g.number} ${g.state}] ${g.title} by @${g.author}${g.linked_error_id ? ` (linked to error ${g.linked_error_id})` : ""}`
      ),
    ].join("\n");
    items.push({
      content: ghDoc,
      context: "GitHub issues and pull requests",
      tags: projectTags(slug, "github"),
      document_id: "github-pulse",
      metadata: { kind: "github", repo },
    });
    docIds.push({ id: "github-pulse", summary: `GitHub issues & PRs for ${repo}` });
  }

  // 3. Retain into the project's Hindsight bank
  let retained = 0;
  try {
    await hsRetain(bank, items, { async: false, timeoutMs: 90_000 });
    retained = items.length;
    const now = nowIso();
    for (const d of docIds) {
      await run(
        `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
        projectId,
        "ingest",
        d.id,
        d.summary,
        "stored",
        JSON.stringify(projectTags(slug, "ingest")),
        now
      );
    }
  } catch (e) {
    warnings.push(`Hindsight retain failed: ${e instanceof Error ? e.message.slice(0, 220) : String(e)}`);
    const now = nowIso();
    for (const d of docIds) {
      await run(
        `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
        projectId,
        "ingest",
        d.id,
        d.summary,
        "failed",
        JSON.stringify(projectTags(slug, "ingest")),
        now
      );
    }
  }

  // 4. Living Pages
  const pages = await ensureProjectPages(bank, slug, projectId);
  if (pages.error) warnings.push(`Pages: ${pages.error}`);

  // 5. Mark project ingested + log event
  const now = nowIso();
  await run(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `${projectId}:ingested_at`,
    now
  );
  await run(
    `INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    `${projectId}:ingest_summary`,
    JSON.stringify({ repo: repo || null, retained, warnings })
  );

  return {
    ok: retained > 0 || docIds.length > 0,
    repo: repo || null,
    retained,
    pages_created: pages.created,
    pages_existing: pages.existing,
    refresh_triggered: pages.refreshed,
    warnings,
  };
}

export async function getIngestStatus(projectId: string): Promise<{ ingested_at: string | null; warnings: string[]; repo: string | null }> {
  const row = await all<{ key: string; value: string }>(`SELECT key, value FROM settings WHERE key IN (?, ?)`, `${projectId}:ingested_at`, `${projectId}:ingest_summary`);
  const map = new Map(row.map((r) => [r.key, r.value]));
  let warnings: string[] = [];
  let repo: string | null = null;
  try {
    const parsed = map.get(`${projectId}:ingest_summary`);
    if (parsed) {
      const j = JSON.parse(parsed);
      warnings = Array.isArray(j.warnings) ? j.warnings : [];
      repo = j.repo || null;
    }
  } catch {
    /* ignore */
  }
  return { ingested_at: map.get(`${projectId}:ingested_at`) || null, warnings, repo };
}
