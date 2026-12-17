// Shared domain types for Superior

export type TaskStatus = "backlog" | "todo" | "in_progress" | "review" | "done";
export type FeatureStatus = "planned" | "in_progress" | "beta" | "shipped";
export type ErrorStatus = "open" | "investigating" | "resolved";
export type AttemptOutcome = "failed" | "partial" | "worked";

export interface Project {
  id: string;
  name: string;
  slug: string;
  tagline: string;
  description: string;
  repo_url: string;
  github_repo: string;
  bank_id: string;
  mission: string;
  created_at: string;
  workspace_id?: string;
  is_demo?: number;
  status?: string;
  default_branch?: string;
  created_by?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  owner_id: string | null;
  is_demo: number;
  created_at: string;
}

export interface AgentTokenRow {
  id: string;
  project_id: string;
  workspace_id: string | null;
  label: string;
  agent: string | null;
  token_prefix: string;
  token_hash: string;
  created_by: string | null;
  last_used_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface Component {
  id: string;
  project_id: string;
  name: string;
  kind: string;
  description: string;
  tech: string;
  status: string;
  file_paths: string[];
  sort: number;
}

export interface Feature {
  id: string;
  project_id: string;
  name: string;
  description: string;
  status: FeatureStatus;
  progress: number;
  owner: string;
  priority: string;
  component_id: string;
  updated_at: string;
}

export interface Task {
  id: string;
  project_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: string;
  assignee: string;
  labels: string[];
  feature_id: string;
  created_at: string;
  updated_at: string;
}

export interface Decision {
  id: string;
  project_id: string;
  title: string;
  status: string;
  context: string;
  decision: string;
  consequences: string;
  alternatives: string;
  decided_by: string;
  decided_at: string;
  tags: string[];
}

export interface ErrorCase {
  id: string;
  project_id: string;
  title: string;
  fingerprint: string;
  signature: string;
  error_type: string;
  message: string;
  stack_trace: string;
  environment: string;
  severity: string;
  status: ErrorStatus;
  recurrence_count: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
  related_task_id: string | null;
  file_path: string;
  tags: string[];
  source: string;
  last_agent: string;
}

export interface ErrorAttempt {
  id: string;
  error_id: string;
  agent: string;
  approach: string;
  command: string;
  outcome: AttemptOutcome;
  failure_reason: string;
  notes: string;
  created_at: string;
}

export interface ErrorSolution {
  id: string;
  error_id: string;
  attempt_id: string | null;
  root_cause: string;
  fix_summary: string;
  fix_steps: string;
  verification: string;
  verification_evidence: string;
  verified_by: string;
  verified_at: string;
  confidence: number;
}

export interface ErrorCaseDetail extends ErrorCase {
  attempts: ErrorAttempt[];
  solutions: ErrorSolution[];
  related_task?: Task | null;
  /** Hindsight sync state of the latest verified fix: stored | queued | failed | null */
  fix_memory_status?: string | null;
}

export interface ActivityEvent {
  id: number;
  project_id: string;
  kind: string;
  actor: string;
  title: string;
  detail: string;
  created_at: string;
}

export interface GithubItem {
  id: string;
  project_id: string;
  kind: "issue" | "pr";
  number: number;
  title: string;
  state: string;
  author: string;
  labels: string[];
  url: string;
  body: string;
  created_at: string;
  updated_at: string;
  linked_error_id: string | null;
}

export interface MemoryEvent {
  id: number;
  project_id: string;
  kind: string;
  ref_id: string;
  summary: string;
  status: string;
  operation_id: string;
  tags: string[];
  created_at: string;
}

export interface BrainPage {
  id: string;
  name: string;
  content: string;
  is_stale?: boolean;
  updated_at?: string;
  tags?: string[];
  source_query?: string;
  error?: string;
}

export interface RecallResult {
  id?: string;
  text: string;
  type?: string;
  context?: string;
  tags?: string[];
  mentioned_at?: string;
  score?: number;
}
