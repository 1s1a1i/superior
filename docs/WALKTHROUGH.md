# Superior — Product Walkthrough & Documentation Guide

This is the canonical walkthrough of the multi-workspace Superior product: what a user sees from
**landing → sign-up → workspace → onboarding (repo → brain → connect agent) → dashboard**, and what
happens behind the scenes at each step. Use it as the outline for the README, the demo video, the
submission write-up and any article/blog post.

| | |
|---|---|
| **Live app** | https://superior-lake.vercel.app |
| **Public demo project** (no login) | https://superior-lake.vercel.app/p/proj_superior |
| **Repo** | https://github.com/1s1a1i/superior (mirror: `VishruthSai123/superior-brain`) |
| **Stack** | Next.js 16 on Vercel Hobby · Turso (libSQL) · Hindsight Cloud · Supabase Auth |
| **Docs** | [`README.md`](../README.md) · [`docs/DEPLOYMENT.md`](DEPLOYMENT.md) · [`docs/VIDEO-SCRIPT.md`](VIDEO-SCRIPT.md) · [`.env.example`](../.env.example) |

---

## 1. Landing — `/`

A public marketing/entry page with three clear paths:

1. **Get started** → `/login?mode=signup` (creates account + workspace)
2. **Sign in** → `/login`
3. **Explore live demo** → `/p/proj_superior` (the seeded demo project, no account needed)

It explains the value proposition (*One project. One evolving brain. Any agent.*), the three-step
agent-first onboarding, and the four pillars: one brain per project, error intelligence, living Pages,
hosted MCP for any agent. The header switches to **Open workspace** when a Supabase session cookie
is present.

**What to document:** landing hero, the "Connect an agent" terminal card, the 3-step "How it works",
and the demo link.

---

## 2. Authentication — `/login`

- **Email + password** (primary): `POST /api/auth/signup` creates an already-confirmed Supabase user
  with the **service role** (server-only) and signs the user in with session cookies; `POST /api/auth/login`
  signs in; `POST /api/auth/logout` signs out.
- **GitHub OAuth** (optional): `/api/auth/oauth/github` → Supabase → `/auth/callback`. The login page
  checks `/api/auth/providers` and only shows **Continue with GitHub** when the GitHub provider is
  enabled in the Supabase project (currently disabled → email + password is the live path).
- Sessions are read server-side with `@supabase/ssr` (`getAuthUser()`), with a refresh-token retry.
- **Auth is only identity.** Application data (workspaces, projects, tasks, errors, tokens) lives in
  Turso, never in Supabase tables.

**First login:** `ensureUserWorkspace(user)` upserts the `users` row and creates a personal workspace
(`workspaces` + `workspace_members` owner row) if the user doesn't have one yet.

**What to document:** the auth choice (Supabase Auth only), the service-role auto-confirm flow, and
the optional GitHub OAuth switch.

---

## 3. Workspace dashboard — `/projects`

Server-rendered page (redirects guests to `/login?next=/projects`). Shows:

- Workspace name + user name/email + **Sign out**
- Project cards: name, connected repo (`github_repo`), task progress (`done/total`), open errors,
  active agent tokens, created time → click opens `/p/<projectId>`
- Empty state with **New project** → `/onboarding`
- Aside link to **Explore live demo** (`/p/proj_superior`)

Everywhere in the dashboard the sidebar has a **workspace/project switcher** listing the user's
projects, **New project**, **All projects**, the Hindsight memory status card, and the account block.

**What to document:** screenshot of a workspace with 2–3 project cards and the switcher open.

---

## 4. Onboarding — `/onboarding` (the core UX moment)

Three-step wizard, account required. This is the flow to show in the video and describe in the docs.

### Step 1 — Connect a repository
Fields: GitHub repo (`owner/repo` or full URL, optional — blank projects are allowed), project name
(auto-fills from the repo name), optional description.

**Behind the scenes**
- `POST /api/workspaces/[workspaceId]/projects` (requires signed-in workspace member, max 10 projects)
- Creates a `projects` row: `id = p_<hex>`, unique `slug`, **`bank_id = proj-<id>-<slug>`**, `workspace_id`,
  `is_demo = 0`, `github_repo`, `repo_url`, `created_by`, mission text.
- Logs a `Project created` event.

### Step 2 — Build your project brain
The wizard automatically calls `POST /api/projects/[projectId]/ingest` and shows a live checklist.

**Behind the scenes (`src/lib/ingest.ts`)**
1. Reads GitHub (via `GITHUB_TOKEN` on Vercel / `gh` locally): repo metadata, README, recursive file
   tree, manifests (`package.json`, `pyproject.toml`, `requirements.txt`, `go.mod`, `Cargo.toml`, …),
   recent commits, and runs the project's own GitHub issue/PR sync (linking any `E-###` mentions).
2. Builds memory documents (project brief, repo overview, structure/manifests, commits, GitHub pulse)
   and calls **Hindsight retain synchronously** into the project's bank:
   `POST /v1/default/banks/<bank_id>/memories` with `async: false`.
3. Records each document in `memory_events` (`kind = ingest`, `status = stored | failed`) and stores
   `ingested_at` / `ingest_summary` in `settings`.
4. Calls `ensureProjectPages()` → creates the six Hindsight **mental models** (Pages) with
   `tags_match: "any"` and `refresh_after_consolidation: false`, then triggers a refresh:
   *Project Brief, Architecture, Decisions Log, Known Failure Patterns, Current Progress, GitHub Pulse*.
5. Returns `{ retained, pages_created, pages_existing, warnings }`.

The UI then polls `GET /api/projects/[projectId]/brain/pages` every 3.5 s and ticks each Page from
"writing…" to ✓ as Hindsight finishes synthesising (typically **30–60 s**; the user can continue
immediately — Pages keep building in the background).

**What to document:** the checklist screenshot, the six Page rows, and the timing note
(ingest ~15–40 s, Pages ~30–60 s). Mention warnings surface gracefully (e.g. private repo without token).

### Step 3 — Connect your agent first
Pick agent (Claude Code / Codex / OpenCode / Cursor / Other) + optional label → **Generate token &
connection command**.

**Behind the scenes**
- `POST /api/projects/[projectId]/tokens` (owner only): generates `sup_agt_<48 hex>`, stores only the
  **SHA-256 hash** + `token_prefix` (first 16 chars) in `agent_tokens`; raw token is returned **once**.
  Cap: 10 active tokens per project.
- The page renders client-specific commands for the **hosted MCP endpoint** `${origin}/api/mcp`:
  - Claude Code: `claude mcp add --transport http superior https://<app>/api/mcp --header "Authorization: Bearer sup_agt_…"`
  - Codex: `[mcp_servers.superior]` with `url` + `http_headers`
  - OpenCode: `mcp.superior = { type: "remote", url, headers }`
  - Any MCP client: JSON `mcpServers` with `type: "http"` + headers
- **Live connection detection:** `POST /api/mcp` calls `verifyAgentToken()` which updates
  `agent_tokens.last_used_at`; on first use it also logs an `Agent connected: <label>` event.
  The onboarding page polls `GET /api/projects/[projectId]` every 3.5 s and flips the status card to
  **"Agent connected ✓"** → **Enter dashboard** → `/p/<projectId>`.
- "Skip for now — go to dashboard" is always available if the user wants to connect the agent later.

**What to document:** the generated-command tabs, the raw-token-shown-once box, the waiting →
connected state transition, and the 13 tools list.

---

## 5. Project dashboard — `/p/[projectId]/*`

Access is resolved in `src/app/(app)/p/[projectId]/layout.tsx`:
- Demo project (`is_demo = 1`): open to everyone
- Otherwise: signed-in user must be a workspace member (guests redirect to `/login?next=/p/<id>`)

| Page | Route | What it shows / does |
|---|---|---|
| Overview | `/p/<id>` | KPIs (features, tasks, verified fixes, dead ends, memories), **Project Brief** living page, current focus, open error cases, momentum chart, agents in sync, architecture components |
| The Brain | `/p/<id>/brain` | **Living Pages** (6 Hindsight mental models, refresh all/one), **Ask the Brain** (Hindsight reflect), **Recall** (raw memories with tags), **Memory stream** (memory writes + add a manual note) |
| Error Intelligence | `/p/<id>/errors` | Case files list/filter, report error (fingerprinted + deduped), open case detail `/p/<id>/errors/<caseId>`: dead ends, partial/provisional attempts, verified fix with evidence, recall related memories, record attempt, verify fix (evidence required, synchronous retain + refresh *Known Failure Patterns*) |
| Work | `/p/<id>/work` | Feature list with inline status/progress editing + 5-column task board (backlog → todo → in progress → review → done), create task; every change mirrored to Hindsight |
| Decisions | `/p/<id>/decisions` | Architecture decision records, filter by status, record decision (synchronous retain) |
| GitHub Pulse | `/p/<id>/github` | Synced issues/PRs with state, labels, linked error cases; **Sync GitHub** button |
| Agents & MCP | `/p/<id>/agents` | Agent tokens (create/last used/revoke), hosted MCP snippets per client, stdio bridge command, 13 tools, agents in sync, Hindsight native layer (API URL, bank, control plane) |

All client pages use `useProject()` (`src/components/project-context.tsx`):
`api("/errors")` → `/api/projects/<projectId>/errors`, `href("/errors")` → `/p/<projectId>/errors`.

**What to document:** one screenshot + a sentence per page; call out the **Error Intelligence** case
file as the differentiator (dead ends before fixes; evidence-gated verification).

---

## 6. Public demo project — `/p/proj_superior`

- Seeded with realistic history: 4 features / 9, 6 tasks / 15, 6 decisions, 5 error case files,
  GitHub issues/PRs linked to `E-104` / `E-101`, 6 living Pages built in Hindsight bank `superior`.
- Open to judges **without login**; token management and settings are disabled for guests
  (sign in + create a project to connect your own agent).
- `E-104` tells the real story encoded in the brain: multi-tag mental models defaulted to
  `all_strict` and produced empty Pages; the fix was `tags_match: "any"` with explicit fact types.
- Reset path (admin only): `POST /api/seed?force=1` with `x-seed-secret: <SEED_SECRET>`, then
  `node scripts/bootstrap-hindsight.mjs` with cloud env vars.

---

## 7. Security & isolation model (document this clearly)

- **Humans:** Supabase session cookie → `getAuthUser()`; every project API route checks workspace
  membership through `authorizeProject` (`src/lib/api-auth.ts`).
- **Agents:** `Authorization: Bearer sup_agt_…` → SHA-256 lookup in `agent_tokens` → must be active
  and belong to the **same project** as the URL. Token first use sets `last_used_at` + logs the event.
  One token = one project; tokens get the 13 MCP tools only, never workspace/settings/token routes.
- **Owner-only actions:** `PATCH`/`DELETE /api/projects/[id]`, `/tokens` create/revoke, `/ingest`.
- **Demo project:** deliberately open for judges (`is_demo`); cannot be deleted or reconfigured via
  owner routes.
- **Hosted MCP:** `/api/mcp` is stateless Streamable HTTP (`enableJsonResponse: true`); invalid,
  revoked or missing token → `401`. No session state is stored on the server.
- **Secrets:** `SUPABASE_SERVICE_ROLE_KEY`, `HINDSIGHT_API_KEY`, `TURSO_AUTH_TOKEN`, `GITHUB_TOKEN`,
  `SEED_SECRET` are server-only env vars. Agent tokens are stored hashed and shown once.
- **Hindsight isolation:** one bank per project (`proj-<id>-<slug>`); demo uses `superior`. All
  memories are tagged `project:<slug>` + `type:<kind>`.

---

## 8. API reference (for docs / submission)

| Area | Endpoint | Auth |
|---|---|---|
| Auth | `POST /api/auth/signup` · `POST /api/auth/login` · `POST /api/auth/logout` · `GET /api/auth/providers` · `GET /api/auth/oauth/github` · `GET /auth/callback` | public / cookie |
| Me | `GET /api/me` | session cookie |
| Workspace | `POST /api/workspaces/[workspaceId]/projects` | session + member |
| Project | `GET/PATCH/DELETE /api/projects/[projectId]` | GET: project access · PATCH/DELETE: owner |
| Tokens | `GET/POST /api/projects/[projectId]/tokens` · `DELETE …/tokens/[tokenId]` | GET: member/demo · POST/DELETE: owner |
| Ingest | `POST /api/projects/[projectId]/ingest` | user/demo |
| Dashboard data | `GET …/overview` · `…/activity` (GET/POST) · `…/components` · `…/tasks` (GET/POST) · `…/tasks/[id]` (PATCH) · `…/features` (GET/POST) · `…/features/[id]` (PATCH) · `…/decisions` (GET/POST) · `…/github` · `…/github/sync` (POST) | project access |
| Error intelligence | `…/errors` (GET/POST) · `…/errors/lookup?q=` · `…/errors/[id]` · `…/errors/[id]/attempts` (POST) · `…/errors/[id]/verify` (POST) | project access |
| Brain | `…/brain/status` · `…/brain/pages` · `…/brain/pages/refresh` (POST) · `…/brain/ask` (POST) · `…/brain/recall` (POST) · `…/brain/remember` (POST) · `…/brain/memory-status` (POST) | project access |
| Hosted MCP | `POST /api/mcp` (JSON-RPC; 13 tools) | `Authorization: Bearer sup_agt_…` |
| Agent helper | `GET /api/agent/me` (token → project/bank) | `Authorization: Bearer sup_agt_…` |
| Demo seed | `POST /api/seed` (`?force=1` + `x-seed-secret`) | admin |

**Project access** = demo project open · signed-in workspace member · or agent token for that project.

---

## 9. Data model (Turso / libSQL)

- `users` (mirror of Supabase user), `workspaces`, `workspace_members` (owner/member)
- `projects` (+ `workspace_id`, `is_demo`, `status`, `default_branch`, `created_by`, unique `bank_id`)
- `agent_tokens` (`project_id`, `workspace_id`, `label`, `agent`, `token_prefix`, `token_hash`,
  `last_used_at`, `revoked_at`, `created_by`)
- Existing project-scoped tables (unchanged schema, now filtered by `project_id`):
  `components`, `features`, `tasks`, `decisions`, `errors`, `error_attempts`, `error_solutions`,
  `events`, `github_items`, `memory_events`, `settings` (keys prefixed `<projectId>:`)

Migration for existing databases: `node scripts/migrate-multitenant.mjs --target cloud|local`
(idempotent; adds tables/columns and flags `proj_superior` as the demo project).

---

## 10. Hindsight usage (the mandatory part — make it explicit in docs)

| Primitive | Where Superior uses it |
|---|---|
| **Bank per project** | `projects.bank_id`; demo = `superior` |
| **Retain** | Repo ingest (synchronous), error case files, attempts (`async`), verified fixes (**sync**), decisions (**sync**), manual notes (**sync**), tasks/features/activity (`async`) — all tagged `project:<slug>`, `type:<kind>` |
| **Recall** | Brain → Recall, `recall_memory` MCP tool; `tags_match: "any"`, tag scoped |
| **Reflect** | Brain → Ask the Brain, `ask_brain` MCP tool |
| **Observations / consolidation** | Automatic in Hindsight background workers; memory stream shows mirror state |
| **Mental models (Pages)** | 6 living Pages per project; `tags_match: "any"`, `refresh_after_consolidation: false`, refresh on demand; `verify_fix` refreshes *Known Failure Patterns* |
| **Control plane** | Memory explorer link (`https://ui.hindsight.ai` on cloud) |

**Lessons encoded as error cases in the demo brain:** `E-101` (retain is async by default → use
`async: false` for read-after-write), `E-102` (SQLite WAL + busy_timeout), `E-103` (Codex reads TOML
config), `E-104` (multi-tag mental model defaults to `all_strict` → set `tags_match: "any"`).

---

## 11. Verified live (summary for the submission)

Automated end-to-end QA against `https://superior-lake.vercel.app` passed 44/45 checks (the one
mismatch was expecting issues on a repo that has none):

- Landing, login, guest redirects (`/projects`, `/onboarding`, `/p/<private>`)
- Demo dashboard + demo APIs public; demo token creation blocked
- Sign-up → session cookie → `/api/me` → create project (own bank) → anonymous access blocked
- Hosted MCP: `initialize`, `tools/list` (13 tools), `get_project_context`, `report_error` (new case),
  `add_debug_attempt` (dead end), `recall_memory`, `add_decision` (**sync retained: stored**),
  `create_task`, `log_progress`, activity shows *Agent connected*
- Repo ingestion: retained repo docs, created 6 Pages, Pages synthesised (all 6 have content)
- Invalid/revoked tokens → `401`; agent tokens cannot manage tokens/settings; project delete cascades
- Real sign-up → onboarding → project creation verified with a live account

---

## 12. Documentation checklist (what to keep up to date)

| Doc | Purpose | Status |
|---|---|---|
| `README.md` | Overview, Hindsight usage, architecture, quickstart, hosted MCP connect, env vars, project structure | ✅ updated |
| `docs/WALKTHROUGH.md` (this) | Product walkthrough from onboarding → dashboard, API reference, data model, security, verification | ✅ |
| `docs/DEPLOYMENT.md` | Free-tier deploy guide: Turso, Supabase Auth, Vercel env vars, migration, seeding, verification, pitfalls | ✅ updated |
| `docs/VIDEO-SCRIPT.md` | Scene-by-scene demo video script + 60 s cutdown + screenshot checklist | ✅ |
| `.env.example` | Every env var incl. Supabase + `SUPERIOR_AGENT_TOKEN` | ✅ updated |
| `docs/images/` | Dashboard screenshots (overview, E-104, living pages, agents/MCP, brain tabs, work, decisions, GitHub) | ✅ captured |
| `docs/images/` (onboarding set) | Landing, login, projects, onboarding steps 1–3, agent-connected, terminal MCP call — list in `docs/VIDEO-SCRIPT.md` | ⬜ capture before submission |

**Submission write-up template (problem → solution → how Hindsight is used):**
1. **Problem** — every agent starts from zero; context trapped in sessions; bugs re-debugged; decisions re-litigated.
2. **Solution** — Superior: multi-workspace project intelligence with per-project Hindsight banks, Error Intelligence, living Pages, and a hosted MCP endpoint (13 tools) any agent connects to in one command.
3. **How Hindsight is used** — retain / recall / reflect / observations / mental models (Pages); one isolated bank per project; sync retain for verified fixes and decisions; tags + tags_match any; Pages refresh policy.
4. **What's novel** — error case files with dead ends + evidence-gated verification; agent-first onboarding with live connection detection; one-token-one-project hosted MCP; live Pages per project.
5. **Architecture** — Next.js on Vercel · Turso · Hindsight Cloud · Supabase Auth; diagram from README.
6. **Demo + code** — live URL, demo project URL, repo URL, video link.
7. **Verification & limits** — QA summary; public-repo ingestion without a per-user GitHub token; GitHub OAuth optional (enable in Supabase to show the button).

**Social/community post template (short):**
> Built **Superior** for HackwithHyderabad 4.0 — every project gets its own evolving brain on Hindsight.
> Sign up → connect a repo → it ingests the codebase, writes 6 living Pages, and gives you a hosted MCP command for Claude Code / Codex / OpenCode.
> Agents remember dead ends, verified fixes, decisions and progress. One token, one project, zero local servers.
> Live: https://superior-lake.vercel.app · Demo: https://superior-lake.vercel.app/p/proj_superior · Code: https://github.com/1s1a1i/superior
> #Hindsight #MCP #AIAgents #HackwithHyderabad
