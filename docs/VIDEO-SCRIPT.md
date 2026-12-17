# Superior — Demo Video Script (2:45–3:00)

**Live app:** https://superior-lake.vercel.app
**Public demo project:** https://superior-lake.vercel.app/p/proj_superior
**Repo:** https://github.com/1s1a1i/superior

Target length: **2:45–3:00** (a 60-second cutdown is at the bottom for social posts / submission blurbs).
Record at 1920×1080 (or 1440×900), 100–110% browser zoom, dark theme, in a fresh browser window.
Record the **voiceover separately** and lay it over the capture for clean audio.

---

## Before you hit record (10-minute pre-flight)

- [ ] Open a **fresh private/incognito window** (so no old session cookie lands you mid-app).
- [ ] Have a **second window with a terminal** open, with your coding agent (`claude` / `codex` / `opencode`) logged in and ready.
- [ ] Have the hosted MCP endpoint ready to copy: `https://superior-lake.vercel.app/api/mcp`
- [ ] Pick a **public repo to onboard on camera** (e.g. `1s1a1i/superior`, or your own small public repo with a README). The name auto-fills from `owner/repo`.
- [ ] Use a **fresh demo account** (e.g. `demo.<something>@example.com` + a throwaway password) — `/projects` starts empty, which shows the onboarding flow properly. Don't type a real personal password on camera.
- [ ] Check the **shared demo project** state right before recording: open `/p/proj_superior` and `/p/proj_superior/errors`. It is publicly writable, so confirm `E-104` still shows the dead ends + verified fix you want to talk about. Don't click *Verify fix* on the shared demo unless you intend to change it.
- [ ] Make sure **no secrets are visible** on screen: never show the Hindsight key, Turso token, Supabase service-role key, or `.env` files. The `sup_agt_…` token generated on camera is fine — revoke it after recording from **Agents & MCP**.
- [ ] Know your cut points: **onboarding step 2 takes real time** (repo ingest ~15–40 s, Pages synthesise ~30–60 s). Record it honestly, then **jump-cut** with a caption: *"Pages finish synthesising in the background in about a minute."*
- [ ] Optional captions to add in editing: *"One isolated Hindsight bank per project"*, *"Dead ends remembered, verified fixes recalled"*, *"Hosted MCP — one command, no local server"*.

---

## Scene-by-scene script

### Scene 0 — Hook (0:00–0:15)
**Screen:** Landing page `https://superior-lake.vercel.app` — hero + hosted MCP card. Slow scroll from headline to the connect card. Cursor gently highlights the hero title.

**Voiceover:**
> "Every AI coding agent starts from zero. Context is trapped in sessions, the same bug gets debugged twice, and switching agents means explaining the project all over again. Superior fixes that: one project, one evolving brain — powered by Hindsight — that any agent connects to in a single command."

**On-screen text:** `Superior — One project. One evolving brain. Any agent.`

---

### Scene 1 — Landing in 10 seconds (0:15–0:25)
**Screen:** Landing page. Point at the three feature cards ("One brain per project", "Error intelligence that learns", "Living Pages", "Connect any agent over MCP"). Then hover/click **Explore live demo**.

**Voiceover:**
> "This is live, multi-tenant, and free to try. Signed-in users get their own workspace and their own projects — and there's a public demo project anyone can explore right now. Let's open it."

---

### Scene 2 — Live demo tour (0:25–1:10)

**2a. Overview (0:25–0:35)**
**Screen:** `https://superior-lake.vercel.app/p/proj_superior`
**Actions:** Land on Overview. Pause on the KPI row, then the **Project Brief** living page on the right (scroll it slightly), then the **Open error cases** and **Momentum** chart.

**Voiceover:**
> "This is the seeded demo project. On the left: the project's own Hindsight bank and living Pages. In the centre: state of work, verified fixes, dead ends remembered and open error cases. The Project Brief isn't hand-written — Hindsight writes it from project memory and rewrites it as the project learns."

**2b. The Brain — Living Pages, Ask, Recall (0:35–0:52)**
**Screen:** Sidebar → **The Brain**.
**Actions:**
1. **Living Pages** tab: click *Project Brief* then *Architecture* then *Known Failure Patterns* — show the rendered markdown.
2. **Ask the Brain** tab: type *"Where does development stand right now?"* → Send. (Reflect takes ~10–40 s; jump-cut the wait, show the answer.)
3. **Recall** tab: search *"Known Failure Patterns empty"* → show raw memories with tag chips (`type:error`, `error:E-104`).

**Voiceover:**
> "Superior doesn't have a second memory store — Hindsight *is* the brain. Six living Pages — Project Brief, Architecture, Decisions Log, Known Failure Patterns, Current Progress, GitHub Pulse — are Hindsight mental models, rebuilt on demand. Ask the Brain uses Hindsight reflect to reason across everything. Recall hits the raw memory bank — facts, experiences and consolidated observations — with tag scopes."

**2c. Error Intelligence — the killer feature (0:52–1:10)**
**Screen:** Sidebar → **Error Intelligence** → click **E-104**.
**Actions:** Scroll the case file: dead ends first, then the verified fix with evidence, then the memory status ("Stored in Hindsight"). Optionally open the **Record attempt** dialog and close it (no need to write in the shared demo).
**Then:** Sidebar → **Work** → click one arrow on a task to move it → toast "Status retained into Hindsight memory" → reload the page to show it persisted (Turso). Quick cut to **Decisions** and **GitHub Pulse**.

**Voiceover:**
> "This is error intelligence that actually learns. Every failure becomes a fingerprinted case file. Failed attempts are kept as dead ends, so the next agent skips them. Only a fix verified with evidence resolves the case — and it's synchronously retained in Hindsight, so the very next agent recalls it immediately. Tasks, decisions and GitHub issues are tracked the same way — every write flows back into memory."

---

### Scene 3 — The main event: onboarding your own project (1:10–2:15)

**3a. Sign up → workspace (1:10–1:25)**
**Screen:** Sidebar account → **Sign out** → landing → **Get started** → `/login?mode=signup`.
**Actions:** Switch to **Create account**, type name + demo email + password → **Create free account**. Land on `/projects` (empty workspace). Click **New project**.

**Voiceover:**
> "Now the real product: your own workspace. Sign up with email and password — Supabase Auth handles identity, and you get a personal workspace automatically. Each project you create gets its own repo, its own Hindsight bank and its own agent tokens."

**3b. Step 1 — Connect a repository (1:25–1:35)**
**Screen:** `/onboarding` Step 1.
**Actions:** Paste the repo (`owner/repo` or full GitHub URL) — project name auto-fills. Click **Create project & build brain**.

**Voiceover:**
> "Step one: point Superior at a GitHub repo. Readme, file structure, manifests, recent commits, issues and PRs — Superior is about to read it all and turn it into memory."

**3c. Step 2 — Brain build & living Pages (1:35–1:50)**
**Screen:** `/onboarding` Step 2 checklist.
**Actions:** Show "Reading <repo> and retaining into Hindsight…" → "Retained N documents" → the six Page rows ticking to ✓. Jump-cut the wait; add caption *"Ingest ~20s · Pages synthesise in the background ~30–60s"*. Click **Continue — connect your agent**.

**Voiceover:**
> "Superior creates a dedicated Hindsight memory bank for this project — completely isolated from every other project — retains the repo context, then asks Hindsight to write the same six living Pages for this codebase. The Pages keep synthesising in the background while we move on."

**3d. Step 3 — Connect your agent first (1:50–2:15)**
**Screen:** `/onboarding` Step 3.
**Actions:**
1. Agent: **Claude Code** (or your chosen agent), label e.g. `Claude Code — demo`. Click **Generate token & connection command**.
2. Show the token shown once (blur if you like), then the **Claude Code** tab with the one-line command. Click **Copy command**.
3. Switch to terminal, paste and run:
   ```bash
   claude mcp add --transport http superior https://superior-lake.vercel.app/api/mcp \
     --header "Authorization: Bearer sup_agt_…"
   ```
4. In your agent, type: *"Use Superior to get project context before we start."* → show the agent calling `get_project_context` and returning the Project Brief, decisions, open errors.
5. Switch back to the browser — the card has flipped to **"Agent connected ✓"** (live detection via token first-use) → click **Enter dashboard**.

**Voiceover:**
> "Step three is the magic moment. Generate a project-scoped token — it's shown once, stored only as a hash, and can only touch this one project. Paste one command into Claude Code, Codex, OpenCode or any MCP client — there's no local server and nothing running on your laptop. The moment your agent calls get_project_context over our hosted MCP endpoint, Superior detects it live, marks the agent connected, and your project brain is officially in service."

*Optional cut if short on time: skip recording the terminal and show the Agents & MCP page command snippets, then the connected state.*

---

### Scene 4 — Architecture & close (2:15–2:45)
**Screen:** The new project's dashboard `/p/<projectId>` (Overview, then **Agents & MCP** page showing the token list + 13 tools + Hindsight native layer card). Optionally cut to a simple architecture card/README diagram.

**Voiceover:**
> "Behind the scenes: Supabase Auth for identity, Turso for structured project data, Hindsight Cloud for memory — one bank per project — and a hosted Streamable-HTTP MCP server exposing 13 tools to every agent. Dead ends, verified fixes, decisions, tasks, features and progress all round-trip through Hindsight, so every session starts smarter than the last. Superior — one project, one evolving brain, any agent. Live link and repo are in the description."

**End card:**
```
Superior
One project. One evolving brain. Any agent.

Live:  https://superior-lake.vercel.app
Demo:  https://superior-lake.vercel.app/p/proj_superior
Code:  https://github.com/1s1a1i/superior
Built with: Hindsight Cloud · Vercel · Turso · Supabase Auth
```

---

## Shorter 60-second cutdown (for social posts / submission blurb)

| Time | Screen | Voiceover |
|---|---|---|
| 0:00–0:08 | Landing hero | "Every AI coding agent starts from zero. Superior gives every project its own evolving brain — powered by Hindsight — that any agent connects to in one command." |
| 0:08–0:20 | Demo Overview → Brain (Living Pages) | "One Hindsight bank per project. Six living Pages — brief, architecture, decisions, failure patterns, progress, GitHub pulse — rewritten from memory as the project learns." |
| 0:20–0:32 | Demo E-104 case file | "Error intelligence that learns: failed attempts become dead ends the next agent skips, and verified fixes are retained synchronously with evidence." |
| 0:32–0:48 | Onboarding step 1 → 2 → 3 (fast cuts) | "Sign up, connect a repo — Superior ingests it into its own bank — then generate a token and paste one hosted-MCP command into Claude Code, Codex or OpenCode. When the agent makes its first call, you're connected." |
| 0:48–1:00 | Agent calling `get_project_context` → dashboard → end card | "No local server. No tunnel. One project, one evolving brain, any agent." |

---

## Screenshot checklist (existing set in `docs/images/`)

Already captured and committed:

- `docs/images/01-overview.png` — project overview (KPIs + Project Brief)
- `docs/images/03-error-e104.png` · `03b-e104-dead-ends.png` · `03c-error-intelligence-list.png` — Error Intelligence
- `docs/images/04-living-pages.png` · `04b-known-failure-patterns.png` — The Brain → Living Pages
- `docs/images/05-agents-mcp.png` · `05b-mcp-tools.png` · `06-agent-activity.png` · `06-agents-in-sync.png` — Agents & MCP
- `docs/images/07-ask-the-brain.png` · `08-memory-stream.png` · `09-recall.png` — Brain tabs
- `docs/images/10-work.png` · `11-decisions.png` · `12-github-pulse.png` — Work, Decisions, GitHub Pulse
- `docs/images/_cover.html` · `_architecture.html` — cover / architecture graphics source

**Still worth capturing for the onboarding story** (save into `docs/images/`):

1. `00-landing.png` — landing hero
2. `02-login.png` — Create account tab
3. `02b-projects.png` — workspace with project cards (after onboarding)
4. `02c-onboarding-step1.png` — Connect a repository form
5. `02d-onboarding-step2.png` — ingest checklist + Pages synthesising
6. `02e-onboarding-step3-connected.png` — token + hosted MCP command + "Agent connected ✓"
7. `02f-terminal-mcp.png` — terminal showing `claude mcp add` + the agent calling `get_project_context`

Tip: capture screenshots at 1440×900 with dark theme; crop to the browser content (no bookmarks bar / tabs).
