# Superior — One project. One evolving brain. Any agent.

**Superior is a persistent project intelligence layer that keeps every AI coding agent synchronized with a software project's complete development context.** It continuously tracks architecture, features, tasks, decisions, errors, failed debugging attempts, verified fixes, logs, GitHub issues and PRs — and serves that knowledge to Claude Code, Codex, OpenCode or any MCP client through one shared brain powered by **Hindsight**.

Built for **HackwithHyderabad 4.0 — "AI Agents That Learn Using Hindsight"**.

> **Live app:** <https://superior-lake.vercel.app> · **Public demo project:** <https://superior-lake.vercel.app/p/proj_superior> · **Repo:** <https://github.com/1s1a1i/superior> · **Stack:** Vercel (app) + Turso (libSQL) + Hindsight Cloud (memory) + Supabase Auth — see [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
>
> **Multi-workspace product (v2):** sign in with Supabase Auth → get a personal workspace → create a project from a GitHub repo → each project gets **its own isolated Hindsight bank, its own six living Pages, its own structured data and its own agent tokens** → connect your agent first through a **hosted Streamable-HTTP MCP endpoint** (`https://<app>/api/mcp`) with one command. The original seeded project stays available as a public **Live demo** at `/p/proj_superior`.
>
> **Guides:** [Product walkthrough & documentation guide](docs/WALKTHROUGH.md) · [Demo video script](docs/VIDEO-SCRIPT.md) · [Deployment guide](docs/DEPLOYMENT.md)

> **The problem:** every AI coding agent starts from zero. Context is trapped in per-tool sessions, stale docs and raw logs. The same bug gets debugged twice, settled decisions get re-litigated, and switching agents means explaining the project again.
>
> **The idea:** make development context a first-class, curated, queryable artifact outside any single agent — with a dedicated **error intelligence** system that remembers what already failed and which fix was actually verified.

---

## How Hindsight memory is used (the core of the project)

Hindsight is not a side feature here — it **is** the brain. Superior has no vector DB, no custom RAG, no second memory store.

| Superior capability | How Hindsight powers it |
|---|---|
| **Shared project memory** | One isolated Hindsight **bank per project** (`superior`). Every architecture note, feature, task, decision, error case, attempt, verified fix and GitHub item is retained into it with typed tags (`project:superior`, `type:decision|error|attempt|fix|feature|task|architecture|github|log`). |
| **Typed retrieval** | `recall` runs Hindsight's four strategies (semantic + BM25 + graph + temporal) with `tags` filters — e.g. only `type:error` memories, or one case `error:E-104`. Exposed as the `recall_memory` MCP tool and the **Brain → Recall** view. |
| **Reasoning over the project** | `reflect` synthesises answers across memories, observations and pages — **Ask the Brain** in the dashboard and the `ask_brain` MCP tool. |
| **Learning over time** | Retained facts are consolidated into Hindsight **observations** (deduplicated, evidence-backed beliefs) automatically in the background. |
| **Living documentation** | Six Hindsight **Pages / mental models** — *Project Brief, Architecture, Decisions Log, Known Failure Patterns, Current Progress, GitHub Pulse* — each answers one question and is rewritten by Hindsight as memory changes. Read in the **Brain → Living Pages** view. |
| **Read-after-write correctness** | `verify_fix` and `add_decision` use **synchronous retain** (Hindsight `async: false`) so the very next agent can recall the new knowledge immediately; noisy mirrors use async retain. This rule came from error case **E-101** in the brain itself. |
| **Dedupe & freshness** | Error case files are identified by a normalised fingerprint; recurring failures increment the same case (and reopen a resolved case if a "fixed" failure comes back). `verify_fix` schedules a refresh of the *Known Failure Patterns* page. |
| **Inspectability** | The full memory bank is browsable in the open-source Hindsight Control Plane (`:9999`) — banks, memories, observations, pages, operations. |

**Why memory is the star (before / after):**
- *Without Superior:* a new agent asked to debug `E-104` guesses. In our own seeded history, **Claude Code** already tried two dead ends on that case — retrying the refresh and recreating the page — wasting time and tokens.
- *With Superior:* the agent calls `search_errors("Known Failure Patterns page empty")`, gets the two dead ends **first**, then the verified fix with evidence (`tags_match: 'any'`, 4.5k chars generated vs. empty before), and skips the loop. After it verifies its own fix, a **different agent** (Codex) — in a new process with zero shared chat history — immediately recalls both the dead ends and the verified fix through Hindsight.

---

## Architecture

```
┌────────────────────┐   ┌────────────────────┐   ┌────────────────────┐
│  Claude Code       │   │  Codex CLI         │   │  OpenCode / any    │
│  (MCP client)      │   │  (MCP client)      │   │  MCP client        │
└─────────┬──────────┘   └─────────┬──────────┘   └─────────┬──────────┘
          │ stdio MCP              │ stdio MCP              │
          └────────────────────────┼────────────────────────┘
                                   ▼
                    ┌──────────────────────────────┐
                    │  Superior MCP Gateway        │  mcp/server.mjs  (13 tools)
                    │  get_project_context · recall_memory · ask_brain · remember
                    │  search_errors · report_error · add_debug_attempt · verify_fix
                    │  create_task · update_task · add_feature · add_decision · log_progress
                    └──────────────┬───────────────┘
                                   │ REST (localhost:3000/api)
                    ┌──────────────▼───────────────┐
                    │  Superior Core (Next.js 16)  │
                    │  SQLite (WAL) = typed state  │──── sync/async retain ────┐
                    │  Errors · tasks · decisions  │                            │
                    │  Features · GitHub · events  │◄─── recall · reflect ─────┤
                    └──────────────┬───────────────┘                            │
                                   │ dashboard (React 19 + shadcn/ui)            │
                    ┌──────────────▼───────────────┐                            │
                    │  Brain Dashboard             │              ┌─────────────▼──────────────┐
                    │  Overview · Brain · Work     │  :9999       │  Hindsight memory engine   │
                    │  Decisions · Errors · GitHub │◄──explorer───│  API :8888 · bank superior │
                    │  Agents & MCP                │              │  retain · recall · reflect │
                    └──────────────────────────────┘              │  observations · Pages      │
                                                                  │  PostgreSQL+pgvector (pg0) │
                                                                  │  MCP /mcp/superior/        │
                                                                  └────────────────────────────┘
```

**Separation of concerns (D-002 in the brain):** SQLite is the fast, deterministic system of record for typed workflow state (tasks, error case files, attempts, solutions). Hindsight is the memory and intelligence layer — semantic/keyword/graph/temporal recall, reasoning, consolidation into observations and living Pages. Every meaningful write is mirrored into Hindsight with typed tags.

---

## Features

- **Overview** — project KPIs, the Hindsight-written Project Brief, current focus, momentum chart, open error cases, agents in sync, architecture components, recent activity.
- **The Brain** — browse Hindsight living Pages (markdown, staleness, rewrite-from-memory), **Ask the Brain** (reflect), **Recall** (raw memory search with tags/types/scores), **Memory stream** (every write mirrored + add a memory).
- **Error Intelligence** — case files with fingerprint dedupe, severity, recurrence tracking, attempt timeline (failed attempts = *dead ends*), verified fixes with evidence and confidence, and "Recall from the brain" semantic lookup.
- **Work** — feature cards (status + progress editable) and a 5-column task board (backlog → todo → in progress → review → done) with one-click moves.
- **Decisions** — architecture decision records (accepted / proposed / superseded) that agents are told to respect.
- **GitHub Pulse** — issues and pull requests synced via the GitHub API (`gh` session), linked to error cases where known.
- **Agents & MCP** — copy-paste connection snippets for Claude Code / Codex CLI / OpenCode, all 13 MCP tools, live agent activity, and the Hindsight native layer endpoints.

### The MCP tools (`mcp/server.mjs`)

| Tool | What it does |
|---|---|
| `get_project_context` | First call of a session: state of work, focus tasks, key decisions, open errors (with dead-end counts), recent activity + Hindsight Project Brief. |
| `recall_memory` | Hindsight recall over the bank, optional tag filter. |
| `ask_brain` | Hindsight reflect — reasoned answer across memory + pages. |
| `remember` | Synchronous retain of a durable fact/lesson. |
| `search_errors` | Search error case files — **always returns dead ends before fixes**. |
| `report_error` | Fingerprint + dedupe. Known case → returns dead ends + verified fix immediately; new case → creates file and retains it. |
| `add_debug_attempt` | Record a failed (dead end) / partial / worked (provisional) approach. |
| `verify_fix` | Requires evidence; resolves the case, sync-retains the full narrative into Hindsight, refreshes failure pages. |
| `create_task` / `update_task` | Work board management. |
| `add_feature` | Create or update features/progress. |
| `add_decision` | Record an ADR, synchronously retained. |
| `log_progress` | Append to the project timeline + memory stream. |

---

## Demo: the cross-agent handoff (60 seconds)

The seeded project *is* Superior itself (dogfooding) — its brain contains six days of realistic history including 5 error cases, 10 attempts (6 dead ends), 3 verified fixes, 6 ADRs and a GitHub pulse.

**Live handoff script:**

```bash
node scripts/demo-handoff.mjs --reset   # optional: reopen E-104 with its 2 dead ends
node scripts/demo-handoff.mjs           # Agent A (Claude Code) verifies a fix → Agent B (Codex) recalls it
```

1. **Agent A — Claude Code** connects to the Superior MCP server, calls `get_project_context`, and re-reports **E-104** ("Hindsight Page rebuilds with empty content after adding a second tag"). Superior matches the fingerprint and returns the two known dead ends.
2. Claude Code records another **dead end** ("raise `max_tokens` → still empty"), then the working approach (`trigger.tags_match: 'any'`), and calls **`verify_fix`** with evidence. Superior resolves the case, **synchronously retains** the resolved narrative in Hindsight, and schedules a refresh of the *Known Failure Patterns* page.
3. **Agent B — Codex** starts fresh (new process, no shared chat history), calls **`search_errors`** and **`recall_memory`**. It receives the **three dead ends** and the **verified fix** with evidence — straight from Superior + Hindsight.
4. The dashboard's **Error Intelligence**, **Brain**, and **Agents & MCP** views show the same trail live.

You can also drive it from real agent CLIs after connecting them (see below): ask Claude Code/Codex to *"use Superior to check what is known about E-104 before debugging, then record your attempt"*.

---

## Quickstart (Windows, no Docker required)

Prerequisites: **Node 22+**, **Python 3.11+**, git, and an LLM for Hindsight — either an API key (OpenAI/Anthropic/Gemini/Groq/DeepSeek/…) **or** a logged-in Codex CLI (`codex login`, uses ChatGPT Plus/Pro, no API key).

### 1. Start Hindsight (memory engine)

```powershell
python -m venv $HOME\.hindsight\venv
$HOME\.hindsight\venv\Scripts\python.exe -m pip install --no-cache-dir "hindsight-api-slim[embedded-db,local-onnx]" flashrank

$env:HINDSIGHT_API_LLM_PROVIDER="openai-codex"     # or: groq / openai / gemini / anthropic / ...
# $env:HINDSIGHT_API_LLM_API_KEY="..."              # only needed for API-key providers
$env:HINDSIGHT_API_EMBEDDINGS_PROVIDER="onnx"       # local ONNX embeddings, no PyTorch
$env:HINDSIGHT_API_RERANKER_PROVIDER="rrf"          # instant RRF ranking (flashrank works too but is slow on CPU once the bank grows)
$env:HINDSIGHT_API_WORKER_ID="superior-local"       # stable worker id across restarts
$HOME\.hindsight\venv\Scripts\hindsight-api.exe
```

> **Reranker tip:** with the local FlashRank cross-encoder, recall on a ~100-memory bank scored ~250 candidates in 15–60s on CPU. Switching `HINDSIGHT_API_RERANKER_PROVIDER=rrf` keeps Hindsight's four retrieval strategies + reciprocal-rank fusion and brings recall down to ~2–4s. Use FlashRank/ONNX rerankers (or Hindsight Inference) when you need maximum ranking quality and have the CPU/GPU budget.

API: `http://localhost:8888` (health: `/health`, OpenAPI docs: `/docs`). The first start downloads the ONNX embedding model and starts embedded PostgreSQL (`pg0`) in `~/.hindsight/data`.

> Optional: Hindsight Control Plane UI on `:9999` — `npx @vectorize-io/hindsight-control-plane --port 9999 --api-url http://localhost:8888`, or use `docker run` with `images.hindsight.ai/hindsight:latest` as described in [Hindsight's docs](https://hindsight.ai/oss/developer/installation).

### 2. Start Superior

```powershell
npm install
npm run dev          # http://localhost:3000
```

### 3. Seed the project brain

```powershell
# (with the app running) create the demo SQLite state + mirror log (scoped to proj_superior only)
curl.exe -X POST "http://localhost:3000/api/seed?force=1"

# retain everything into the demo Hindsight bank and bootstrap the six living Pages (takes ~3-5 min on first run)
node scripts/bootstrap-hindsight.mjs
```

For a signed-in **user project**, none of this manual seeding is needed: `/onboarding` calls `POST /api/projects/<projectId>/ingest`, which reads the repo from GitHub, retains it into that project's own Hindsight bank and creates the six Pages.

`bootstrap-hindsight.mjs` retains: project brief + 6 architecture components, 6 decisions, 5 error case files (including all attempts and verified fixes), features/tasks progress and the GitHub pulse. It then creates/patches the Pages with `tags_match: "any"` (see E-104) and polls until every page has synthesized content.

Pages are **not** rebuilt after every consolidation wave (`refresh_after_consolidation: false`): a cascade of background LLM refreshes keeps Hindsight's workers busy and slows recall. Refresh them on demand from **The Brain → Refresh all pages / Rewrite from memory**, or automatically for *Known Failure Patterns* when `verify_fix` resolves an error.

### 4. (Optional) Sync GitHub

The demo tracks `VishruthSai123/superior-brain`. Click **Sync GitHub** (or `POST /api/projects/proj_superior/github/sync`); Superior uses your `gh` CLI session (or `GITHUB_TOKEN`) to pull issues and pull requests. Each user project has its own `github_repo` and sync endpoint (`/api/projects/<projectId>/github/sync`).

### 5. Connect your coding agents (hosted MCP — recommended)

In the dashboard open your project → **Agents & MCP** → **Generate token**. A token is bound to exactly one project and can be revoked at any time. Then paste one command into your agent (no local server, no tunnel, nothing to keep running):

**Claude Code**

```powershell
claude mcp add --transport http superior https://superior-lake.vercel.app/api/mcp --header "Authorization: Bearer sup_agt_…"
```

**Codex CLI** — append to `~/.codex/config.toml` (Codex reads TOML under `[mcp_servers.<name>]`; a JSON `mcpServers` block is ignored — that was error E-103):

```toml
[mcp_servers.superior]
url = "https://superior-lake.vercel.app/api/mcp"
http_headers = { Authorization = "Bearer sup_agt_…" }
startup_timeout_sec = 20
tool_timeout_sec = 180
```

**OpenCode** — add to your `opencode.json`:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "superior": {
      "type": "remote",
      "url": "https://superior-lake.vercel.app/api/mcp",
      "headers": { "Authorization": "Bearer sup_agt_…" },
      "enabled": true
    }
  }
}
```

**Local stdio bridge (optional):** `mcp/server.mjs` exposes the same 13 tools over stdio for clients that cannot use HTTP MCP. Point it at the same token:

```powershell
claude mcp add superior -e SUPERIOR_API_URL=https://superior-lake.vercel.app -e SUPERIOR_AGENT_TOKEN=sup_agt_… -e SUPERIOR_AGENT_NAME=claude-code -- node C:/path/to/superior/mcp/server.mjs
```

Without a token the stdio bridge falls back to the public demo project (`proj_superior`). Ask the agent: *"Use Superior's `get_project_context` before we start."* — the first authenticated call marks the agent as connected in onboarding.

**Onboarding flow:** `/` → sign in → `/onboarding`: **1)** connect a repo (or start blank), **2)** Superior retains README/structure/manifests/commits/issues/PRs into the project's Hindsight bank and builds its six living Pages, **3)** generate a token and copy the MCP command; the page detects the agent's first call live and unlocks the dashboard at `/p/<projectId>`.

---

## Project structure

```
src/
  app/
    page.tsx                  # Landing (sign in / live demo)
    login/                    # Email + password auth (Supabase), optional GitHub OAuth
    projects/                 # Workspace dashboard: project cards + new project
    onboarding/               # 3-step wizard: repo → brain/Pages → connect agent first
    auth/callback/            # Supabase OAuth / email-link callback
    (app)/p/[projectId]/      # Project-scoped dashboard (layout resolves auth/demo access)
      page.tsx                # Overview
      brain/                  # Living Pages · Ask · Recall · Memory stream
      work/                   # Features + task board
      decisions/              # ADR log
      errors/ + errors/[id]/  # Error Intelligence case files
      github/                 # GitHub Pulse
      agents/                 # Agent tokens + hosted MCP connection hub
    api/
      auth/ (login, signup, logout, providers, oauth/github)   me/
      workspaces/[workspaceId]/projects/
      projects/[projectId]/   # project settings, tokens, ingest, activity, overview, tasks, features,
                              # decisions, components, errors/*, brain/*, github/*
      mcp/                    # Hosted Streamable-HTTP MCP endpoint (Bearer sup_agt_…)
      agent/me/               # Token → project resolution for the stdio bridge
      seed/                   # Demo project seeding (force reset requires SEED_SECRET)
  lib/
    db.ts                     # libSQL (Turso / local SQLite) schema + demo seed
    auth.ts / api-auth.ts     # Supabase auth, workspaces, agent tokens, project authorisation
    ingest.ts                 # Repo → Hindsight ingestion + per-project living Pages
    mcp-server.ts             # Shared 13-tool MCP server (used by /api/mcp)
    mutations.ts              # Shared task/feature/decision/activity writes (REST + MCP)
    hindsight.ts              # Hindsight REST adapter (retain/recall/reflect/pages/stats)
    errors.ts                 # fingerprinting, dedupe, attempts, verify_fix, search
    queries.ts / github.ts    # overview aggregations, GitHub sync
  components/                 # app shell (workspace switcher), project context, shadcn/ui primitives
mcp/server.mjs                # Optional stdio bridge (13 tools, token or demo mode)
scripts/
  migrate-multitenant.mjs     # adds multi-tenant tables/columns + demo workspace
  bootstrap-hindsight.mjs     # seed the demo Hindsight bank + living Pages
  demo-handoff.mjs            # cross-agent handoff demo (Claude Code → Codex)
  test-mcp.mjs                # MCP smoke tests (read / workflow / recall)
data/superior.db              # local SQLite (gitignored; cloud uses Turso)
```

## Environment variables

| Variable | Default | Used by |
|---|---|---|
| `HINDSIGHT_URL` | `http://localhost:8888` | app, scripts — set to `https://api.hindsight.ai` for Hindsight Cloud |
| `HINDSIGHT_API_KEY` | — | app, scripts — Bearer token for Hindsight Cloud (not needed for local OSS Hindsight) |
| `HINDSIGHT_BANK_ID` | `superior` | app, scripts |
| `HINDSIGHT_CP_URL` | `http://localhost:9999` (or `https://ui.hindsight.ai` when a cloud key is set) | "Memory explorer" link |
| `TURSO_DATABASE_URL` | — | app — when set, uses hosted Turso (libSQL) instead of the local SQLite file |
| `TURSO_AUTH_TOKEN` | — | app — Turso token |
| `SUPERIOR_DB_PATH` | `./data/superior.db` | app — local SQLite path (ignored when `TURSO_DATABASE_URL` is set) |
| `NEXT_PUBLIC_SUPABASE_URL` | — | app — Supabase project URL (auth only) |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | — | app — Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | — | app — server-only: creates confirmed users on sign-up (never sent to the browser) |
| `SUPERIOR_API_URL` | `http://localhost:3000` | MCP server, scripts, MCP snippet base URL |
| `SUPERIOR_AGENT_TOKEN` | — | stdio bridge only — project-scoped `sup_agt_…` token (falls back to the demo project when unset) |
| `SUPERIOR_AGENT_NAME` | `mcp-agent` | MCP server (stamped on writes) |
| `GITHUB_TOKEN` | falls back to `gh auth token` | GitHub sync (required on Vercel) |
| `SEED_SECRET` | — | when set, `POST /api/seed?force=1` requires `x-seed-secret` / `?secret=` |

## Design notes & lessons encoded in the brain

- **Hindsight retain is asynchronous unless `async: false`** — read-after-write paths (fix verification, decisions, manual notes) use synchronous retain; everything else mirrors asynchronously. (E-101)
- **Multi-tag mental models default to `tags_match: all_strict`** — pages with more than one tag must set `tags_match: "any"` (and include `world/experience/observation` fact types) or they can rebuild empty. (E-104 — the live demo case)
- **SQLite in WAL mode with `busy_timeout=5000`** avoids `SQLITE_BUSY` when the dev server, scripts and MCP mirror writes overlap. (E-102)
- **A fix is verified only with evidence** — `verify_fix` requires root cause, fix summary and verification evidence; unverified "worked" attempts stay provisional. (D-003)
- **Memory never breaks a user write** — Hindsight failures are caught and surfaced in the Memory stream as `queued/failed`, while SQLite stays authoritative.

## Deployment (free, production-ready, always-on)

Full guide → **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)**. The recommended free stack:

| Piece | Host | Free option |
|---|---|---|
| Superior app (Next.js dashboard + REST API) | **Vercel Hobby** | `vercel --prod` from this repo |
| Database (typed workflow state) | **Turso** (hosted libSQL/SQLite) | `turso db create superior` |
| Memory engine (recall · reflect · observations · Pages) | **Hindsight Cloud** | sign up at <https://ui.hindsight.ai>, promo `MEMHACK1218` → $50 credits |

The codebase is environment-driven:
- **Local / single host:** no env → SQLite file `data/superior.db` + Hindsight at `localhost:8888`.
- **Serverless cloud:** `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` → hosted libSQL; `HINDSIGHT_URL=https://api.hindsight.ai` + `HINDSIGHT_API_KEY` → Hindsight Cloud. Same code, same APIs, no refactor.
- **Production build:** `npm run build && npm run start` passes with all API routes dynamic.
- **Post-deploy seeding:** `POST https://<app>/api/seed` (once on the empty DB) then `SUPERIOR_API_URL=https://<app> HINDSIGHT_URL=https://api.hindsight.ai HINDSIGHT_API_KEY=… node scripts/bootstrap-hindsight.mjs` — the bootstrap script is fully remote (it marks mirror state through `POST /api/brain/memory-status`, no local SQLite access).
- **Safety:** `POST /api/seed?force=1` is blocked unless `SEED_SECRET` is configured and supplied via `x-seed-secret`; set `GITHUB_TOKEN` on Vercel so **Sync GitHub** works without the `gh` CLI.
- **Agents against the cloud brain:** use the **hosted MCP endpoint** `https://<app>/api/mcp` with a per-project `Authorization: Bearer sup_agt_…` token generated in the dashboard (or set `SUPERIOR_API_URL` + `SUPERIOR_AGENT_TOKEN` for the stdio bridge). Hindsight Cloud's native MCP endpoint `https://api.hindsight.ai/mcp/<bank>/` remains available for inspecting a project's raw bank.
- **Auth & isolation:** Supabase Auth (email + password; GitHub OAuth if enabled on the Supabase project). Every `/api/projects/[projectId]/*` route checks: public demo project → open; agent bearer token → must belong to that project; signed-in user → must be a member of the project's workspace. Settings, tokens, ingestion and deletion are owner-only; agent tokens can use the 13 MCP tools for their one project only.

## Credits & licenses

- **Hindsight** — MIT, [hindsightai/hindsight](https://github.com/hindsightai/hindsight) (Vectorize AI / Hindsight AI). Memory engine, observations, pages, Control Plane and MCP.
- **Superior** uses **Next.js 16**, **React 19**, **shadcn/ui** (Base UI), **Tailwind CSS v4**, **Recharts**, **lucide-react**, **react-markdown**, **@modelcontextprotocol/sdk**, and Node's built-in `node:sqlite`.
- Patterns for error intelligence (fingerprint normalisation, dead-end tracking, evidence-gated verification) were informed by small open-source debugging-memory tools such as [Moth](https://github.com/stfade/moth), [agent-memory-mcp](https://github.com/msking18/agent-memory-mcp) and [never-again](https://github.com/nicoalbo0/never-again); project-board + brain workflows were informed by [Clara](https://github.com/sherwinvishesh/clara) and [kanban-mcp](https://github.com/multidimensionalcats/kanban-mcp).

---

*One project. One evolving brain. Any agent.*
