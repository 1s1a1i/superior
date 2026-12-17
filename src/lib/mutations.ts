import { addEvent, all, batch, get, getProject, nextId, nowIso, run } from "./db";
import { getDecisions, getFeatures, getTasks } from "./queries";
import {
  decisionDocumentText,
  DEFAULT_BANK,
  featureDocumentText,
  fireAndForgetRetain,
  hsRetain,
  projectTags,
  taskDocumentText,
} from "./hindsight";
import type { Decision, Feature, Task } from "./types";

export async function projectCtx(projectId: string): Promise<{ bank: string; slug: string }> {
  const project = await getProject(projectId);
  return { bank: project?.bank_id || DEFAULT_BANK, slug: project?.slug || projectId };
}

// ───────────────────────────── Tasks ─────────────────────────────

export interface CreateTaskInput {
  title: string;
  description?: string;
  status?: string;
  priority?: string;
  assignee?: string;
  labels?: string[];
  feature_id?: string;
  actor?: string;
}

export async function createTask(projectId: string, body: CreateTaskInput): Promise<Task> {
  const { bank, slug } = await projectCtx(projectId);
  const title = String(body.title || "").trim();
  if (!title) throw new Error("title is required");
  const id = await nextId("T-", "tasks");
  const now = nowIso();
  const status = ["backlog", "todo", "in_progress", "review", "done"].includes(body.status || "") ? body.status! : "todo";
  const priority = ["P0", "P1", "P2"].includes(body.priority || "") ? body.priority! : "P1";
  const assignee = String(body.assignee || "Unassigned");
  const actor = String(body.actor || body.assignee || "Human");
  const labels = Array.isArray(body.labels) ? body.labels.map(String) : [];
  const feature_id = body.feature_id ? String(body.feature_id) : "";
  await run(
    `INSERT INTO tasks (id, project_id, title, description, status, priority, assignee, labels, feature_id, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    projectId,
    title.slice(0, 240),
    String(body.description || "").slice(0, 4000),
    status,
    priority,
    assignee,
    JSON.stringify(labels),
    feature_id,
    now,
    now
  );
  await addEvent(projectId, "task", actor, `Created ${id}`, title);
  await fireAndForgetRetain(bank, [
    {
      content: taskDocumentText({ id, title, status, priority, assignee, description: body.description, labels }),
      context: `task ${id}`,
      tags: projectTags(slug, "task", ["status:" + status]),
      document_id: `task-${id}`,
      metadata: { task_id: id, kind: "task" },
    },
  ]);
  return (await getTasks(projectId)).find((t) => t.id === id)!;
}

export async function updateTask(
  projectId: string,
  id: string,
  body: Record<string, unknown>
): Promise<Task | null> {
  const { bank, slug } = await projectCtx(projectId);
  const cur = await get<Record<string, unknown>>(`SELECT * FROM tasks WHERE id = ? AND project_id = ?`, id, projectId);
  if (!cur) return null;
  const actor = String(body.actor || "Human");
  const next: Record<string, unknown> = { ...cur };
  for (const k of ["title", "description", "status", "priority", "assignee", "feature_id"] as const) {
    if (body[k] !== undefined) next[k] = String(body[k]);
  }
  if (Array.isArray(body.labels)) next.labels = JSON.stringify(body.labels.map(String));
  await run(
    `UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, assignee = ?, labels = ?, feature_id = ?, updated_at = ? WHERE id = ? AND project_id = ?`,
    String(next.title),
    String(next.description || ""),
    String(next.status),
    String(next.priority),
    String(next.assignee),
    String(next.labels || "[]"),
    String(next.feature_id || ""),
    nowIso(),
    id,
    projectId
  );
  const changed: string[] = [];
  if (body.status !== undefined && body.status !== cur.status) changed.push(`status ${cur.status} → ${body.status}`);
  if (body.assignee !== undefined && body.assignee !== cur.assignee) changed.push(`assignee → ${body.assignee}`);
  const verb = body.status === "done" && cur.status !== "done" ? `Completed ${id}` : `Updated ${id}`;
  await addEvent(projectId, "task", actor, verb, `${next.title}${changed.length ? ` (${changed.join(", ")})` : ""}`);
  let labels: string[] = [];
  try {
    labels = JSON.parse(String(next.labels || "[]"));
  } catch {
    labels = [];
  }
  await fireAndForgetRetain(bank, [
    {
      content: taskDocumentText({
        id,
        title: String(next.title),
        status: String(next.status),
        priority: String(next.priority),
        assignee: String(next.assignee),
        description: String(next.description || ""),
        labels,
      }),
      context: `task ${id}`,
      tags: projectTags(slug, "task", ["status:" + String(next.status)]),
      document_id: `task-${id}`,
      metadata: { task_id: id, kind: "task" },
    },
  ]);
  return (await getTasks(projectId)).find((t) => t.id === id) || null;
}

// ───────────────────────────── Features ─────────────────────────────

export interface CreateFeatureInput {
  name: string;
  description?: string;
  status?: string;
  progress?: number;
  owner?: string;
  priority?: string;
  component_id?: string;
  actor?: string;
}

export async function createFeature(projectId: string, body: CreateFeatureInput): Promise<Feature> {
  const { bank, slug } = await projectCtx(projectId);
  const name = String(body.name || "").trim();
  if (!name) throw new Error("name is required");
  const id = await nextId("F-", "features", "id", 2);
  const now = nowIso();
  const status = ["planned", "in_progress", "beta", "shipped"].includes(body.status || "") ? body.status! : "planned";
  const progress = Math.max(0, Math.min(100, Number(body.progress ?? 0)));
  const owner = String(body.owner || "Unassigned");
  const priority = String(body.priority || "P1");
  const component_id = String(body.component_id || "");
  const actor = String(body.actor || "Human");
  await run(
    `INSERT INTO features (id, project_id, name, description, status, progress, owner, priority, component_id, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)`,
    id,
    projectId,
    name.slice(0, 200),
    String(body.description || "").slice(0, 3000),
    status,
    progress,
    owner,
    priority,
    component_id,
    now
  );
  await addEvent(projectId, "feature", actor, `Added feature ${id}`, `${name} (${status} ${progress}%)`);
  await fireAndForgetRetain(bank, [
    {
      content: featureDocumentText({ id, name, status, progress, owner, description: body.description }),
      context: `feature ${id}`,
      tags: projectTags(slug, "feature", ["status:" + status]),
      document_id: `feature-${id}`,
      metadata: { feature_id: id, kind: "feature" },
    },
  ]);
  return (await getFeatures(projectId)).find((f) => f.id === id)!;
}

export async function updateFeature(
  projectId: string,
  id: string,
  body: Record<string, unknown>
): Promise<Feature | null> {
  const { bank, slug } = await projectCtx(projectId);
  const cur = await get<Record<string, unknown>>(`SELECT * FROM features WHERE id = ? AND project_id = ?`, id, projectId);
  if (!cur) return null;
  const next: Record<string, unknown> = { ...cur };
  for (const k of ["name", "description", "status", "owner", "priority", "component_id"] as const) {
    if (body[k] !== undefined) next[k] = String(body[k]);
  }
  if (body.progress !== undefined) next.progress = Math.max(0, Math.min(100, Number(body.progress)));
  await run(
    `UPDATE features SET name = ?, description = ?, status = ?, progress = ?, owner = ?, priority = ?, component_id = ?, updated_at = ? WHERE id = ? AND project_id = ?`,
    String(next.name),
    String(next.description || ""),
    String(next.status),
    Number(next.progress ?? 0),
    String(next.owner || "Unassigned"),
    String(next.priority || "P1"),
    String(next.component_id || ""),
    nowIso(),
    id,
    projectId
  );
  const actor = String(body.actor || "Human");
  await addEvent(projectId, "feature", actor, `Updated feature ${id}`, `${next.name} → ${next.status} (${next.progress}%)`);
  await fireAndForgetRetain(bank, [
    {
      content: featureDocumentText({
        id,
        name: String(next.name),
        status: String(next.status),
        progress: Number(next.progress ?? 0),
        owner: String(next.owner || ""),
        description: String(next.description || ""),
      }),
      context: `feature ${id}`,
      tags: projectTags(slug, "feature", ["status:" + String(next.status)]),
      document_id: `feature-${id}`,
      metadata: { feature_id: id, kind: "feature" },
    },
  ]);
  return (await getFeatures(projectId)).find((f) => f.id === id) || null;
}

// ───────────────────────────── Decisions ─────────────────────────────

export interface CreateDecisionInput {
  title: string;
  status?: string;
  context?: string;
  decision?: string;
  consequences?: string;
  alternatives?: string;
  decided_by?: string;
  actor?: string;
  tags?: string[];
}

export async function createDecision(
  projectId: string,
  body: CreateDecisionInput
): Promise<{ decision: Decision | undefined; memory: "stored" | "failed" }> {
  const { bank, slug } = await projectCtx(projectId);
  const title = String(body.title || "").trim();
  if (!title) throw new Error("title is required");
  const id = await nextId("D-", "decisions");
  const now = nowIso();
  const status = ["accepted", "proposed", "superseded"].includes(body.status || "") ? body.status! : "accepted";
  const decided_by = String(body.decided_by || body.actor || "Agent");
  const tags = Array.isArray(body.tags) ? body.tags.map(String) : [];
  await run(
    `INSERT INTO decisions (id, project_id, title, status, context, decision, consequences, alternatives, decided_by, decided_at, tags) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    projectId,
    title.slice(0, 240),
    status,
    String(body.context || "").slice(0, 3000),
    String(body.decision || "").slice(0, 3000),
    String(body.consequences || "").slice(0, 3000),
    String(body.alternatives || "").slice(0, 2000),
    decided_by,
    now,
    JSON.stringify(tags)
  );
  await addEvent(
    projectId,
    "decision",
    decided_by,
    `${status === "proposed" ? "Proposed" : "Recorded"} ${id}: ${title}`,
    body.decision ? String(body.decision).slice(0, 160) : ""
  );
  const doc = {
    id,
    title,
    status,
    context: String(body.context || ""),
    decision: String(body.decision || ""),
    consequences: String(body.consequences || ""),
    alternatives: String(body.alternatives || ""),
    decided_by,
    decided_at: now,
  };
  let memory: "stored" | "failed" = "failed";
  try {
    await hsRetain(
      bank,
      [
        {
          content: decisionDocumentText(doc),
          context: `decision ${id}`,
          tags: projectTags(slug, "decision", ["status:" + status]),
          document_id: `decision-${id}`,
          metadata: { decision_id: id, kind: "decision", status },
        },
      ],
      { async: false, timeoutMs: 45_000 }
    );
    memory = "stored";
  } catch {
    memory = "failed";
  }
  await run(
    `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
    projectId,
    "decision",
    id,
    `Decision ${id}: ${title}`,
    memory,
    JSON.stringify(projectTags(slug, "decision")),
    now
  );
  return { decision: (await getDecisions(projectId)).find((d) => d.id === id), memory };
}

// ───────────────────────────── Activity / memories ─────────────────────────────

export async function logActivity(
  projectId: string,
  input: { title: string; detail?: string; actor?: string }
): Promise<{ ok: boolean }> {
  const { bank, slug } = await projectCtx(projectId);
  const title = String(input.title || "").trim();
  if (!title) throw new Error("title is required");
  const actor = String(input.actor || "Human");
  const detail = String(input.detail || "");
  const now = nowIso();
  await addEvent(projectId, "agent", actor, title.slice(0, 240), detail.slice(0, 600));
  const tags = projectTags(slug, "log", [`agent:${actor}`]);
  await run(
    `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
    projectId,
    "log",
    "agent",
    `${actor}: ${title}`.slice(0, 200),
    "queued",
    JSON.stringify(tags),
    now
  );
  const enqueued = await fireAndForgetRetain(bank, [
    {
      content: `Progress log by ${actor}: ${title}${detail ? `\n${detail}` : ""}`,
      context: "agent progress log",
      tags,
      metadata: { actor, kind: "log" },
    },
  ]);
  await run(
    `UPDATE memory_events SET status = ? WHERE project_id = ? AND kind = 'log' AND ref_id = 'agent' AND status = 'queued'`,
    enqueued ? "stored" : "failed",
    projectId
  );
  return { ok: true };
}

export async function rememberMemory(
  projectId: string,
  input: { content: string; context?: string; actor?: string; kind?: string }
): Promise<{ ok: boolean; result: unknown }> {
  const { bank, slug } = await projectCtx(projectId);
  const content = String(input.content || "").trim();
  if (!content) throw new Error("content is required");
  const actor = String(input.actor || "Human");
  const kind = String(input.kind || "memory");
  const tags = projectTags(slug, kind, ["source:dashboard"]);
  const r = await hsRetain(
    bank,
    [
      {
        content: content.slice(0, 8000),
        context: String(input.context || "manual note from dashboard"),
        tags,
        metadata: { kind, actor },
      },
    ],
    { async: false, timeoutMs: 60_000 }
  );
  await addEvent(projectId, "memory", actor, "Added a memory to the brain", content.slice(0, 140));
  await run(
    `INSERT INTO memory_events (project_id, kind, ref_id, summary, status, tags, created_at) VALUES (?,?,?,?,?,?,?)`,
    projectId,
    kind,
    "manual",
    content.slice(0, 140),
    "stored",
    JSON.stringify(tags),
    nowIso()
  );
  return { ok: true, result: r };
}

/** Delete every row belonging to a project (used by project deletion). */
export async function deleteProjectData(projectId: string): Promise<void> {
  const errorIds = (await all<{ id: string }>(`SELECT id FROM errors WHERE project_id = ?`, projectId)).map((r) => r.id);
  const stmts: { sql: string; args?: unknown[] }[] = [];
  for (const eid of errorIds) {
    stmts.push({ sql: `DELETE FROM error_attempts WHERE error_id = ?`, args: [eid] });
    stmts.push({ sql: `DELETE FROM error_solutions WHERE error_id = ?`, args: [eid] });
  }
  for (const t of ["components", "features", "tasks", "decisions", "errors", "events", "github_items", "memory_events", "agent_tokens"]) {
    stmts.push({ sql: `DELETE FROM ${t} WHERE project_id = ?`, args: [projectId] });
  }
  stmts.push({ sql: `DELETE FROM settings WHERE key LIKE ?`, args: [`${projectId}:%`] });
  stmts.push({ sql: `DELETE FROM projects WHERE id = ?`, args: [projectId] });
  await batch(stmts);
}
