# Deploying Superior — production guide (free tier, hackathon-safe)

Superior is built from three pieces. Only the first two need hosting; the third is optional (agents on judges' machines).

| Piece | What it is | Recommended free host |
|---|---|---|
| **Superior app** | Next.js 16 dashboard + REST API + MCP-facing tools | **Vercel (Hobby — free)** |
| **Memory engine** | Hindsight (retain / recall / reflect / observations / Pages) | **Hindsight Cloud** (`https://api.hindsight.ai`, $50 hackathon credits with promo `MEMHACK1218`) |
| **Database** | Typed workflow state (users, workspaces, projects, tasks, errors, attempts, solutions, decisions, agent tokens, GitHub items) | **Turso** (hosted libSQL/SQLite, free tier) |
| **Auth** | Sign-in for the multi-workspace product (email + password; GitHub OAuth optional) | **Supabase Auth** (free tier) — auth only, app data stays in Turso |

Result: a stable HTTPS URL like `https://superior-lake.vercel.app` that is **always on**, works for every judge, and needs no laptop, Docker or tunnel running.

```
User ──► Vercel: Supabase session cookie ──► /api/projects/[projectId]/* ──► Turso (rows scoped by project_id + membership)
Agent ─► Vercel: Authorization: Bearer sup_agt_… ──► /api/mcp (hosted Streamable HTTP, 13 tools)
                                                        │
                                                        └──► Hindsight Cloud (one bank per project: recall / reflect / Pages)
Judge ─► /p/proj_superior  (public seeded demo project — no account needed)
```

The app supports **both** modes automatically:
- **Local / self-hosted:** no env vars → SQLite file at `data/superior.db` + Hindsight at `localhost:8888` (how it runs on the dev machine today).
- **Cloud:** set `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN` + `HINDSIGHT_URL=https://api.hindsight.ai` + `HINDSIGHT_API_KEY` → same code, hosted DB and hosted memory.

---

## Step 0 — What you need (all free)

1. **Hindsight Cloud API key**
   - Sign up at <https://ui.hindsight.ai> (GitHub login works).
   - Apply promo code **`MEMHACK1218`** in Billing → $50 free credits.
   - Create an API key (starts with `hsk_…` or similar).
2. **Turso database** (2-minute CLI setup — see Step 1)
3. **Vercel account** — `vercel login` (free Hobby plan). Any account works; the repo lives at `github.com/1s1a1i/superior`.
4. **(Optional) GitHub token** — needed for "Sync GitHub" and repo ingestion on the deployed site (Vercel has no `gh` CLI). A fine-grained read-only public token or classic token with `public_repo` scope is enough.
5. **Supabase project** (auth only) — create a free project at <https://supabase.com> → **Project Settings → API** gives the URL, `anon` key and `service_role` key. Email + password sign-in works out of the box with the service role (sign-up creates already-confirmed users). To also offer **Continue with GitHub**, enable the GitHub provider under **Authentication → Providers** and add `<APP>/auth/callback` as a redirect URL — the login page shows the button automatically once enabled.

---

## Step 1 — Create the hosted database (Turso)

```bash
# install Turso CLI (Windows PowerShell)
irm https://get.tur.so/install.ps1 | iex

turso auth signup            # or: turso auth login (opens GitHub in the browser)
turso db create superior
turso db show superior --url # → libsql://superior-<org>.turso.io
turso db tokens create superior   # → token (shown once)
```

Keep these two values:
- `TURSO_DATABASE_URL=libsql://…`
- `TURSO_AUTH_TOKEN=…`

> Tables are created automatically on first use (`CREATE TABLE IF NOT EXISTS`). To add the multi-tenant tables/columns to an existing database (workspaces, users, agent_tokens, project.workspace_id/is_demo/status) and backfill the seeded project as the public demo workspace, run once:
> ```bash
> node scripts/migrate-multitenant.mjs --target cloud   # uses TURSO_* env vars
> node scripts/migrate-multitenant.mjs --target local   # local file DB
> ```

---

## Step 2 — Deploy the app to Vercel

From the repository root (already logged in with `vercel login`):

```bash
vercel link            # create/link a Vercel project (accept defaults: Next.js)
# add production env vars (repeat for each; paste values when prompted)
vercel env add HINDSIGHT_URL production          # https://api.hindsight.ai
vercel env add HINDSIGHT_API_KEY production      # your Hindsight Cloud key
vercel env add HINDSIGHT_BANK_ID production      # superior
vercel env add TURSO_DATABASE_URL production     # libsql://…
vercel env add TURSO_AUTH_TOKEN production
vercel env add GITHUB_TOKEN production           # optional, for Sync GitHub + repo ingestion
vercel env add SEED_SECRET production            # optional, enables protected force-reseed
vercel env add NEXT_PUBLIC_SUPABASE_URL production       # --type config (public)
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production   # --type config (public anon key)
vercel env add SUPABASE_SERVICE_ROLE_KEY production       # secret, server-only
vercel --prod
```

> Vercel CLI: `NEXT_PUBLIC_*` variables must be stored as **Config** (not Secret): `vercel env add NAME production --value "<value>" --type config`. The service role key is a Secret.

Alternative (no CLI): import `https://github.com/1s1a1i/superior` in the Vercel dashboard → add the same environment variables under **Settings → Environment Variables** → Deploy.

Local production check before deploying (optional):

```bash
npm run build && npm run start   # http://localhost:3000 with a real production build
```

---

## Step 3 — Seed the cloud database & memory (once)

With `APP` = your deployment URL (e.g. `https://superior.vercel.app`):

```bash
# 3.1 Create the seeded project state (allowed once on an empty DB; no secret needed)
curl -X POST https://<APP>/api/seed
# → {"seeded":true}

# 3.2 Retain everything into Hindsight Cloud and build the 6 living Pages (~4-6 min on first run)
# PowerShell:
$env:SUPERIOR_API_URL="https://<APP>"
$env:HINDSIGHT_URL="https://api.hindsight.ai"
$env:HINDSIGHT_API_KEY="<your Hindsight Cloud key>"
$env:HINDSIGHT_BANK_ID="superior"
node scripts/bootstrap-hindsight.mjs
```

`bootstrap-hindsight.mjs` works remotely: it reads project state from `SUPERIOR_API_URL` (public API), retains the documents into Hindsight (with `Authorization: Bearer $HINDSIGHT_API_KEY`), creates/patches the six Pages, waits until they contain synthesized content, and marks the memory mirror as stored via `POST /api/projects/proj_superior/brain/memory-status` — no direct SQLite access needed.

> `POST /api/seed?force=1` (wipe & re-seed) is **disabled** unless `SEED_SECRET` is set, and then requires header `x-seed-secret: <secret>` or `?secret=<secret>`. Judges/visitors cannot wipe the live demo.

---

## Step 4 — Verify the live deployment (2 minutes)

1. Open `https://<APP>/` → landing page; **Explore live demo** opens `/p/proj_superior` → KPIs populated, Project Brief living page has content, Hindsight shows **Connected**.
2. Demo project: **The Brain → Living Pages** (6 pages), **Ask the Brain** (10–75s), **Recall** return data; **Work** task move persists after reload; **Errors → E-104** shows dead ends + verified fix.
3. **Create account** at `/login?mode=signup` → lands on `/projects` → **New project** → `/onboarding`:
   - Step 1: enter a public repo (e.g. `owner/repo`) → creates the project with its own Hindsight bank.
   - Step 2: ingestion retains README / structure / manifests / commits / GitHub items and creates the 6 living Pages (pages synthesise over ~30–60s).
   - Step 3: generate an agent token, copy the hosted MCP command, run it in your agent → first call flips the onboarding card to **Agent connected** → **Enter dashboard**.
4. **Agents & MCP** in a project: token list shows `last used`; revoke kills MCP access with 401.
5. **Isolation spot-check:** `GET /api/projects/<yourProjectId>/overview` without the session cookie → `401`.

### Connecting agents to the deployed brain

**Primary — hosted MCP (nothing to run locally):**

```bash
claude mcp add --transport http superior https://<APP>/api/mcp \
  --header "Authorization: Bearer sup_agt_…"
```

Generate the `sup_agt_…` token in the dashboard: project → **Agents & MCP → Generate token**. One token = one project; it never grants workspace/settings access. Codex/OpenCode snippets are shown on the same page.

**Optional — local stdio bridge** (`mcp/server.mjs` from this repo → calls your HTTPS API):

```bash
# Claude Code
claude mcp add superior \
  -e SUPERIOR_API_URL=https://<APP> \
  -e SUPERIOR_AGENT_TOKEN=sup_agt_… \
  -e SUPERIOR_AGENT_NAME=claude-code \
  -- node /path/to/superior/mcp/server.mjs

# Codex: ~/.codex/config.toml
[mcp_servers.superior]
command = "node"
args = ["/path/to/superior/mcp/server.mjs"]
env = { SUPERIOR_API_URL = "https://<APP>", SUPERIOR_AGENT_TOKEN = "sup_agt_…", SUPERIOR_AGENT_NAME = "codex" }
```

Without `SUPERIOR_AGENT_TOKEN` the stdio bridge talks to the public demo project (`proj_superior`). You can also connect agents directly to **Hindsight Cloud's native MCP endpoint** for memory-only tools: `https://api.hindsight.ai/mcp/<bank>/` with header `Authorization: Bearer <HINDSIGHT_API_KEY>`.

The cross-agent handoff demo also works against the deployed demo project (skip `--reset`, which is a local-only convenience):

```bash
$env:SUPERIOR_API_URL="https://<APP>"
node scripts/demo-handoff.mjs
```

---

## Free-tier notes & limits

| Service | Free tier | Notes for this app |
|---|---|---|
| **Vercel Hobby** | 100 GB fast data transfer, serverless functions | `maxDuration` set per route: `ask` 120s, `verify_fix` 120s, decisions/attempts 60s. If your plan caps function duration lower, `ask_brain` / `verify_fix` may time out — verify once after deploy. Function region can be set close to Turso's region. |
| **Turso** | Starter: 500 DBs, 9 GB storage, generous row reads | Our dataset is tiny (<5 MB). Set `TURSO_DATABASE_URL`/`TURSO_AUTH_TOKEN`. |
| **Hindsight Cloud** | Free credits with promo `MEMHACK1218` ($50) | Retain/reflect/Pages run on Hindsight's LLM; response times 5–75s depending on operation. Check remaining credits in the Hindsight dashboard. |
| **GitHub sync** | GitHub REST free | Needs `GITHUB_TOKEN` on Vercel (no `gh` CLI there); local dev uses your `gh` login. |

### Common pitfalls

- **"Hindsight offline" on the deployed site** → `HINDSIGHT_URL` must be `https://api.hindsight.ai` and `HINDSIGHT_API_KEY` must be set for Production, then redeploy (`vercel --prod`).
- **Pages empty after first deploy** → you seeded the DB but did not run `node scripts/bootstrap-hindsight.mjs` with the cloud env vars.
- **Dashboard shows old/empty data after changing DB env** → env changes only apply to new deployments; run `vercel --prod` again.
- **`ask_brain` times out (MCP clients)** → Hindsight reflect can take 40–75s; raise the client's tool timeout (`tool_timeout_sec = 180` in Codex, default in Claude Code is generous) or use `recall_memory`.
- **`verify_fix` returned "Hindsight sync failed"** → the case is resolved locally; the fix mirror failed (key/credits/network). Re-run verify or `remember` once fixed.
- **Never commit `.env.local`** — use Vercel env vars / `.env.local` locally; see `.env.example`.

---

## Alternative deployments (if you prefer not to use Vercel/Turso)

1. **Single always-on Node host (Render / Railway / Fly.io / a small VPS)** — build with `npm run build`, run `npm run start` (Node 22+). Keep `data/superior.db` on a persistent disk, set only `HINDSIGHT_URL=https://api.hindsight.ai` + `HINDSIGHT_API_KEY` + `HINDSIGHT_BANK_ID=superior`. No Turso needed because the local file DB is used. Free tiers with ephemeral disks (Render free, etc.) lose SQLite data on restart — use a persistent volume or seed on boot.
2. **Docker / self-hosted Hindsight OSS** — Hindsight can run via `images.hindsight.ai/hindsight:latest` with your own Postgres + LLM key (OpenAI/Groq/Anthropic/…). Point `HINDSIGHT_URL` at it and omit `HINDSIGHT_API_KEY`. Heavier (≈2–4 GB RAM).
3. **Hugging Face Spaces (Docker, free CPU upgrade: 2 vCPU / 16 GB RAM)** — deploy the app as a Docker Space for a free public `*.hf.space` URL; it sleeps after 48h of inactivity and has no persistent volume on the free tier, so SQLite data resets on rebuild (re-seed via `POST /api/seed` + bootstrap script). Hindsight Cloud is still recommended for memory.

---

## Security checklist for the public demo

- Set **`SEED_SECRET`** so `force=1` cannot be triggered by visitors.
- Keep API keys only in Vercel env vars / local `.env.local` — `.gitignore` excludes `.env*` (except `.env.example`).
- **Multi-tenant isolation:** every `/api/projects/[projectId]/*` route checks access — public demo project (`proj_superior`) is open for judges; any other project requires a signed-in workspace member session **or** an agent bearer token bound to that exact project. Settings, token management, ingestion and deletion are owner-only.
- **Agent tokens:** stored as SHA-256 hashes only (raw token shown once); one token = one project; revoke any time from **Agents & MCP**. Tokens cannot call workspace/settings routes. The public demo has token management disabled.
- The **public demo project** (`/p/proj_superior`) is intentionally writable without login so judges can try every flow; don't store anything sensitive in it. `SEED_SECRET` protects the reset endpoint.
- Rotate the Hindsight / Turso / GitHub / Supabase keys if they are ever shared in chat or committed. `SUPABASE_SERVICE_ROLE_KEY` is server-only — never expose it to the browser.
- Hindsight Cloud keeps memory per bank; each project gets its own bank (`proj-<projectId>-<slug>`), isolated to your API key.
