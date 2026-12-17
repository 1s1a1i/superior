import { all, getProject, PROJECT_ID, parseJson } from "./db";
import { listErrors } from "./errors";
import { getGithubItems, getGithubMeta } from "./github";
import type { ActivityEvent, Component, Decision, ErrorCase, Feature, MemoryEvent, Project, Task } from "./types";
import { DEFAULT_BANK, hsHealth, hsListMentalModels, hsStats, type HsMentalModel } from "./hindsight";

export async function getTasks(projectId: string = PROJECT_ID): Promise<Task[]> {
  const rows = await all<Task & { labels: unknown }>(`SELECT * FROM tasks WHERE project_id = ? ORDER BY id ASC`, projectId);
  return rows.map((r) => ({ ...r, labels: parseJson<string[]>(r.labels, []) }));
}

export async function getFeatures(projectId: string = PROJECT_ID): Promise<Feature[]> {
  return all<Feature>(`SELECT * FROM features WHERE project_id = ? ORDER BY id ASC`, projectId);
}

export async function getDecisions(projectId: string = PROJECT_ID): Promise<Decision[]> {
  const rows = await all<Decision & { tags: unknown }>(`SELECT * FROM decisions WHERE project_id = ? ORDER BY datetime(decided_at) DESC`, projectId);
  return rows.map((r) => ({ ...r, tags: parseJson<string[]>(r.tags, []) }));
}

export async function getComponents(projectId: string = PROJECT_ID): Promise<Component[]> {
  const rows = await all<Component & { file_paths: unknown }>(`SELECT * FROM components WHERE project_id = ? ORDER BY sort ASC`, projectId);
  return rows.map((r) => ({ ...r, file_paths: parseJson<string[]>(r.file_paths, []) }));
}

export async function getActivity(projectId: string = PROJECT_ID, limit = 60): Promise<ActivityEvent[]> {
  return all<ActivityEvent>(`SELECT * FROM events WHERE project_id = ? ORDER BY id DESC LIMIT ?`, projectId, limit);
}

export async function getMemoryEvents(projectId: string = PROJECT_ID, limit = 200): Promise<MemoryEvent[]> {
  const rows = await all<MemoryEvent & { tags: unknown }>(`SELECT * FROM memory_events WHERE project_id = ? ORDER BY id DESC LIMIT ?`, projectId, limit);
  return rows.map((r) => ({ ...r, tags: parseJson<string[]>(r.tags, []) }));
}

export interface OverviewPayload {
  project: Project;
  stats: {
    featuresShipped: number;
    featuresTotal: number;
    featuresAvgProgress: number;
    tasksDone: number;
    tasksTotal: number;
    tasksByStatus: Record<string, number>;
    errorsOpen: number;
    errorsInvestigating: number;
    errorsResolved: number;
    verifiedFixes: number;
    deadEnds: number;
    openIssues: number;
    openPRs: number;
    mergedPRs: number;
    memoryStored: number;
    memoryTotal: number;
  };
  focus: (Task & { feature_name?: string })[];
  openErrors: (ErrorCase & { attempts_count: number; dead_end_count: number })[];
  recentEvents: ActivityEvent[];
  components: Component[];
  features: Feature[];
  pages: { id: string; name: string; is_stale: boolean; last_refreshed_at: string | null; chars: number }[];
  agents: { name: string; actions: number; last_active: string }[];
  velocity: { day: string; label: string; done: number; memories: number; errors: number }[];
  github: { items: number; openIssues: number; openPRs: number; synced_at: string | null; repo_meta: Record<string, unknown> | null };
  hindsight: { ok: boolean; url: string; stats: Record<string, unknown> | null; bank: string };
}

// Pages are cached per Hindsight bank (one bank per project).
const pagesCache = new Map<string, { at: number; models: HsMentalModel[] }>();

export async function getBrainModels(bank: string = DEFAULT_BANK, force = false): Promise<{ models: HsMentalModel[]; ok: boolean; error?: string }> {
  const hit = pagesCache.get(bank);
  if (!force && hit && Date.now() - hit.at < 4000) {
    return { models: hit.models, ok: true };
  }
  try {
    const models = await hsListMentalModels(bank, { detail: "content" });
    pagesCache.set(bank, { at: Date.now(), models });
    return { models, ok: true };
  } catch (e) {
    return { models: [], ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function getOverview(projectId: string = PROJECT_ID): Promise<OverviewPayload | null> {
  const project = await getProject(projectId);
  if (!project) return null;
  const bank = project.bank_id || DEFAULT_BANK;
  const [tasks, features, components, errors, ghItems, ghMeta, events, memEvents, activityAll] = await Promise.all([
    getTasks(projectId),
    getFeatures(projectId),
    getComponents(projectId),
    listErrors(projectId),
    getGithubItems(projectId),
    getGithubMeta(projectId),
    getActivity(projectId, 40),
    getMemoryEvents(projectId, 500),
    getActivity(projectId, 300),
  ]);

  const tasksByStatus: Record<string, number> = { backlog: 0, todo: 0, in_progress: 0, review: 0, done: 0 };
  for (const t of tasks) tasksByStatus[t.status] = (tasksByStatus[t.status] || 0) + 1;
  const featuresShipped = features.filter((f) => f.status === "shipped").length;
  const featuresAvgProgress = features.length ? Math.round(features.reduce((a, f) => a + (f.progress || 0), 0) / features.length) : 0;
  const featMap = new Map(features.map((f) => [f.id, f.name]));

  const focus = tasks
    .filter((t) => t.status === "in_progress" || t.status === "review")
    .map((t) => ({ ...t, feature_name: featMap.get(t.feature_id) }));

  const openErrors = errors
    .filter((e) => e.status !== "resolved")
    .map((e) => ({ ...e, dead_end_count: e.failed_attempts_count, attempts_count: e.attempts_count }))
    .slice(0, 5);

  const agentsMap = new Map<string, { name: string; actions: number; last_active: string }>();
  for (const ev of activityAll) {
    const actor = ev.actor || "System";
    if (actor === "Hindsight" || actor === "System" || actor === "Superior" || actor === "GitHub Sync") continue;
    const cur = agentsMap.get(actor) || { name: actor, actions: 0, last_active: ev.created_at };
    cur.actions += 1;
    if (ev.created_at > cur.last_active) cur.last_active = ev.created_at;
    agentsMap.set(actor, cur);
  }

  // 7-day velocity series
  const days: { day: string; label: string; done: number; memories: number; errors: number }[] = [];
  const now = new Date();
  for (let i = 6; i >= 0; i--) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const next = new Date(d);
    next.setDate(next.getDate() + 1);
    const inDay = (iso: string | null | undefined) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= d.getTime() && t < next.getTime();
    };
    days.push({
      day: d.toISOString().slice(0, 10),
      label: d.toLocaleDateString("en-US", { weekday: "short" }),
      done: tasks.filter((t) => t.status === "done" && inDay(t.updated_at)).length,
      memories: memEvents.filter((m) => inDay(m.created_at)).length,
      errors: errors.filter((e) => inDay(e.last_seen_at)).length,
    });
  }

  const health = await hsHealth();
  const stats = health.ok ? await hsStats(bank) : null;
  const brain = await getBrainModels(bank);

  return {
    project,
    stats: {
      featuresShipped,
      featuresTotal: features.length,
      featuresAvgProgress,
      tasksDone: tasksByStatus.done,
      tasksTotal: tasks.length,
      tasksByStatus,
      errorsOpen: errors.filter((e) => e.status === "open").length,
      errorsInvestigating: errors.filter((e) => e.status === "investigating").length,
      errorsResolved: errors.filter((e) => e.status === "resolved").length,
      verifiedFixes: errors.reduce((a, e) => a + (e.verified_fix ? 1 : 0), 0),
      deadEnds: errors.reduce((a, e) => a + e.failed_attempts_count, 0),
      openIssues: ghItems.filter((g) => g.kind === "issue" && g.state === "open").length,
      openPRs: ghItems.filter((g) => g.kind === "pr" && g.state === "open").length,
      mergedPRs: ghItems.filter((g) => g.kind === "pr" && g.state === "merged").length,
      memoryStored: memEvents.filter((m) => m.status === "stored").length,
      memoryTotal: memEvents.length,
    },
    focus,
    openErrors,
    recentEvents: events.slice(0, 12),
    components,
    features,
    pages: brain.models.map((m) => ({
      id: m.id,
      name: m.name,
      is_stale: !!m.is_stale,
      last_refreshed_at: m.last_refreshed_at || null,
      chars: (m.content || "").length,
    })),
    agents: [...agentsMap.values()].sort((a, b) => b.actions - a.actions),
    velocity: days,
    github: {
      items: ghItems.length,
      openIssues: ghItems.filter((g) => g.kind === "issue" && g.state === "open").length,
      openPRs: ghItems.filter((g) => g.kind === "pr" && g.state === "open").length,
      synced_at: ghMeta.synced_at,
      repo_meta: ghMeta.repo_meta,
    },
    hindsight: { ok: health.ok, url: health.url, stats, bank },
  };
}
