"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowRight,
  BrainCircuit,
  Check,
  CheckCircle2,
  CircleAlert,
  Copy,
  GitBranch,
  KeyRound,
  Loader2,
  Plus,
  Terminal,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { buildHttpSnippets } from "@/lib/mcp-snippets";

interface IngestResponse {
  ok: boolean;
  repo: string | null;
  retained: number;
  pages_created: string[];
  pages_existing: string[];
  refresh_triggered: string[];
  warnings: string[];
  error?: string;
}

interface CreatedToken {
  id: string;
  raw: string;
  label: string;
  agent: string | null;
}

const AGENTS = ["Claude Code", "Codex", "OpenCode", "Cursor", "Other"];

const AGENT_TO_TAB: Record<string, string> = {
  "Claude Code": "claude",
  Codex: "codex",
  OpenCode: "opencode",
};

const TAB_CLASS =
  "h-8 flex-none rounded-full border-0 px-3.5 text-[12.5px] font-medium text-neutral-400 shadow-none transition-colors hover:bg-transparent hover:text-neutral-200 data-active:border-0 data-active:bg-white/[0.1] data-active:text-white dark:data-active:border-0 dark:data-active:bg-white/[0.1] dark:data-active:text-white dark:data-active:shadow-none";

const selectCls =
  "h-10 w-full rounded-lg border border-white/[0.12] bg-white/[0.03] px-3 text-[13px] text-neutral-200 outline-none transition-colors focus:border-white/30";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function OnboardingClient({
  workspace,
  user,
}: {
  workspace: { id: string; name: string };
  user: { name: string; email: string };
}) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1
  const [repo, setRepo] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");

  // Step 2
  const [project, setProject] = useState<{ id: string; name: string; github_repo: string } | null>(null);
  const [ingestState, setIngestState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [ingest, setIngest] = useState<IngestResponse | null>(null);
  const [ingestError, setIngestError] = useState("");
  const [pages, setPages] = useState<{ name: string; ready: boolean }[]>([]);
  const startGuard = useRef("");

  // Step 3
  const [agentType, setAgentType] = useState("Claude Code");
  const [tokenLabel, setTokenLabel] = useState("");
  const [token, setToken] = useState<CreatedToken | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenError, setTokenError] = useState("");
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState("");
  const [mcpUrl, setMcpUrl] = useState("/api/mcp");
  const [snippetTab, setSnippetTab] = useState("claude");

  useEffect(() => {
    setMcpUrl(`${window.location.origin}/api/mcp`);
  }, []);

  // ── Step 1: create project ──────────────────────────────────────────────
  function onRepoChange(v: string) {
    setRepo(v);
    const t = v.trim();
    const m = t.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/i) || t.match(/^([\w.-]+)\/([\w.-]+)$/);
    if (!nameTouched && m?.[2]) setName(m[2]);
  }

  async function createProject(e: React.FormEvent) {
    e.preventDefault();
    if (creating) return;
    setFormError("");
    const repoInput = repo.trim();
    if (!name.trim()) return setFormError("Give your project a name");
    if (
      repoInput &&
      !/^(https?:\/\/)?(www\.)?github\.com\/[\w.-]+\/[\w.-]+/i.test(repoInput) &&
      !/^[\w.-]+\/[\w.-]+$/.test(repoInput)
    ) {
      return setFormError("Repository should look like owner/repo or a full GitHub URL");
    }
    setCreating(true);
    try {
      const res = await fetch(`/api/workspaces/${workspace.id}/projects`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), github_repo: repoInput, description: description.trim() }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not create project");
      const p = j.project;
      setProject({ id: p.id, name: p.name, github_repo: p.github_repo || "" });
      setIngestState("idle");
      setIngest(null);
      setPages([]);
      setStep(2);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  }

  // ── Step 2: ingest repo + build living Pages ────────────────────────────
  const pollPages = useCallback(async (projectId: string, names: string[]) => {
    let current = names.map((n) => ({ name: n, ready: false }));
    for (let i = 0; i < 12; i++) {
      await sleep(3500);
      try {
        const r = await fetch(`/api/projects/${projectId}/brain/pages`, { cache: "no-store" });
        if (!r.ok) continue;
        const j = await r.json();
        const models: { name: string; content?: string }[] = j.pages || [];
        const readyCount = models.filter((m) => (m.content || "").trim().length > 80).length;
        current = names.map((n) => {
          const m = models.find((x) => x.name === n);
          return { name: n, ready: !!m && (m.content || "").trim().length > 80 };
        });
        setPages(current);
        if (readyCount >= Math.min(names.length, 2)) break;
      } catch {
        /* keep polling */
      }
    }
  }, []);

  const runIngest = useCallback(async () => {
    if (!project) return;
    setIngestState("running");
    setIngestError("");
    setIngest(null);
    try {
      const res = await fetch(`/api/projects/${project.id}/ingest`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      const j: IngestResponse = await res.json();
      if (!res.ok || j.error) throw new Error(j.error || "Ingestion failed");
      setIngest(j);
      setIngestState("done");
      const names = [...(j.pages_created || []), ...(j.pages_existing || [])];
      setPages(names.map((n) => ({ name: n, ready: false })));
      if (names.length) pollPages(project.id, names);
    } catch (err) {
      setIngestError(err instanceof Error ? err.message : String(err));
      setIngestState("error");
    }
  }, [project, pollPages]);

  useEffect(() => {
    if (step === 2 && project && ingestState === "idle" && startGuard.current !== project.id) {
      startGuard.current = project.id;
      runIngest();
    }
  }, [step, project, ingestState, runIngest]);

  // ── Step 3: token + wait for first agent call ───────────────────────────
  async function createToken() {
    if (!project || tokenBusy) return;
    setTokenBusy(true);
    setTokenError("");
    try {
      const agent = agentType;
      const label = tokenLabel.trim() || agent;
      const res = await fetch(`/api/projects/${project.id}/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ label, agent }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not create token");
      const t = j.token;
      setToken({ id: t.id, raw: t.token, label: t.label, agent: t.agent });
      setSnippetTab(AGENT_TO_TAB[agent] || "generic");
      toast.success("Token created — copy the command for your agent");
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : String(err));
    } finally {
      setTokenBusy(false);
    }
  }

  useEffect(() => {
    if (step !== 3 || !project || !token || connected) return;
    let alive = true;
    const check = async () => {
      try {
        const r = await fetch(`/api/projects/${project.id}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const row = (j.tokens || []).find((t: { id: string; last_used_at: string | null }) => t.id === token.id);
        if (alive && row?.last_used_at) setConnected(true);
      } catch {
        /* ignore */
      }
    };
    check();
    const t = setInterval(check, 3500);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [step, project, token, connected]);

  async function copy(text: string, key: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      toast.success("Copied to clipboard");
      setTimeout(() => setCopied(""), 1800);
    } catch {
      toast.error("Copy failed — select the text manually");
    }
  }

  const snippets = buildHttpSnippets(mcpUrl, token?.raw || "");
  const tabKeys = Object.keys(snippets);
  const pagesReady = pages.filter((p) => p.ready).length;

  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-4xl items-center gap-3 px-4 sm:px-6">
          <Link href="/projects" className="flex items-center gap-2.5">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#171717]">
              <BrainCircuit className="size-[18px]" strokeWidth={2.2} />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-white">Superior</span>
          </Link>
          <div className="ml-auto flex items-center gap-3 text-[12px] text-neutral-500">
            <span className="hidden sm:inline">{workspace.name}</span>
            <Link href="/projects" className="rounded-lg border border-white/[0.1] px-2.5 py-1.5 text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white">
              All projects
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
        <div className="mb-8 text-center">
          <div className="text-[11.5px] font-medium uppercase tracking-[0.14em] text-neutral-500">New project · Hi {user.name.split(" ")[0]}</div>
          <h1 className="mt-2 text-[26px] font-semibold tracking-tight text-white sm:text-[30px]">
            {step === 1 ? "Connect a repository" : step === 2 ? "Build your project brain" : "Connect your agent first"}
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-[13.5px] leading-relaxed text-neutral-400">
            {step === 1
              ? "Pick a GitHub repo and Superior gives it a dedicated Hindsight memory bank and six living Pages. No repo yet? Start blank and connect one later."
              : step === 2
                ? "Superior retains the project context into Hindsight, then Hindsight writes the living Pages your agents will read."
                : "Generate a project-scoped token and paste one command into your agent. The moment it calls Superior, you're live."}
          </p>
        </div>

        {/* Stepper */}
        <div className="mb-6 flex items-center justify-center gap-2 text-[12px]">
          {[
            { n: 1, label: "Repository" },
            { n: 2, label: "Brain" },
            { n: 3, label: "Agent" },
          ].map((s, i) => (
            <div key={s.n} className="flex items-center gap-2">
              {i > 0 && <span className="h-px w-8 bg-white/[0.1] sm:w-12" />}
              <span
                className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 ${
                  step === s.n
                    ? "border-white/25 bg-white/[0.08] font-medium text-white"
                    : step > s.n
                      ? "border-white/[0.08] text-neutral-300"
                      : "border-white/[0.06] text-neutral-600"
                }`}
              >
                {step > s.n ? <Check className="size-3" /> : <span className="mono text-[10.5px]">{s.n}</span>}
                {s.label}
              </span>
            </div>
          ))}
        </div>

        {/* ───────── Step 1 ───────── */}
        {step === 1 && (
          <Card className="py-0">
            <form onSubmit={createProject} className="space-y-4 p-5 sm:p-6">
              {formError && (
                <div className="rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-rose-200">{formError}</div>
              )}
              <div className="grid gap-1.5">
                <Label htmlFor="repo" className="text-[12.5px] text-neutral-300">
                  GitHub repository <span className="text-neutral-500">(optional — you can start blank)</span>
                </Label>
                <div className="relative">
                  <GitBranch className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-neutral-500" />
                  <Input
                    id="repo"
                    value={repo}
                    onChange={(e) => onRepoChange(e.target.value)}
                    placeholder="owner/repo or https://github.com/owner/repo"
                    className="h-10 border-white/[0.1] bg-white/[0.03] pl-9"
                    autoComplete="off"
                  />
                </div>
                <p className="text-[11.5px] text-neutral-500">
                  Public repos work out of the box. Superior reads the README, file structure, manifests, recent commits, issues and PRs.
                </p>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pname" className="text-[12.5px] text-neutral-300">Project name</Label>
                <Input
                  id="pname"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameTouched(true);
                  }}
                  placeholder="e.g. superior-brain"
                  className="h-10 border-white/[0.1] bg-white/[0.03]"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="pdesc" className="text-[12.5px] text-neutral-300">
                  What is this project? <span className="text-neutral-500">(optional)</span>
                </Label>
                <Textarea
                  id="pdesc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="One or two sentences about what the project does. This seeds the Project Brief and the brain's mission."
                  className="min-h-[80px] border-white/[0.1] bg-white/[0.03]"
                />
              </div>
              <div className="flex flex-col-reverse items-stretch justify-between gap-2 pt-1 sm:flex-row sm:items-center">
                <Link href="/projects" className="text-center text-[12.5px] text-neutral-500 transition-colors hover:text-neutral-300">
                  Cancel
                </Link>
                <Button type="submit" disabled={creating} className="h-10 px-5">
                  {creating ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  {creating ? "Creating project…" : "Create project & build brain"}
                  {!creating && <ArrowRight className="size-4" />}
                </Button>
              </div>
            </form>
          </Card>
        )}

        {/* ───────── Step 2 ───────── */}
        {step === 2 && project && (
          <Card className="py-0">
            <div className="p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
                <div>
                  <div className="text-[15px] font-semibold text-white">{project.name}</div>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-neutral-500">
                    <GitBranch className="size-3" /> {project.github_repo || "Blank project — no repository connected"}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] px-2.5 py-1 text-[11px] text-neutral-400">
                  <span className="size-1.5 rounded-full bg-emerald-400" /> Project created
                </span>
              </div>

              <div className="mt-4 space-y-2.5">
                <StepRow state="done" label="Project created" detail="Dedicated Hindsight memory bank reserved for this project." />
                <StepRow
                  state={ingestState === "running" ? "running" : ingestState === "error" ? "error" : ingestState === "done" ? "done" : "idle"}
                  label={
                    ingestState === "running"
                      ? project.github_repo
                        ? `Reading ${project.github_repo} and retaining into Hindsight…`
                        : "Retaining your project brief into Hindsight…"
                      : ingestState === "done"
                        ? ingest?.repo
                          ? `Retained ${ingest.retained} documents from ${ingest.repo}`
                          : "Project brief retained into Hindsight"
                        : ingestState === "error"
                          ? "Could not finish retaining project context"
                          : "Waiting to start"
                  }
                  detail={
                    ingestState === "error"
                      ? ingestError
                      : ingestState === "done"
                        ? "README, structure, manifests, commits and GitHub items are now searchable memory."
                        : "This usually takes 10–40 seconds."
                  }
                />
                <StepRow
                  state={
                    ingestState === "done"
                      ? pages.length > 0 && pagesReady >= pages.length
                        ? "done"
                        : "running"
                      : "idle"
                  }
                  label={
                    ingestState === "done"
                      ? `Living Pages — ${pagesReady}/${pages.length} synthesised`
                      : "Living Pages"
                  }
                  detail="Hindsight is writing Project Brief, Architecture, Decisions Log, Known Failure Patterns, Current Progress and GitHub Pulse. They keep updating in the background."
                />
              </div>

              {pages.length > 0 && (
                <div className="mt-4 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {pages.map((p) => (
                    <div key={p.name} className="flex items-center gap-2 rounded-lg border border-white/[0.07] bg-white/[0.02] px-3 py-2 text-[12.5px] text-neutral-300">
                      {p.ready ? <CheckCircle2 className="size-3.5 shrink-0 text-emerald-400" /> : <Loader2 className="size-3.5 shrink-0 animate-spin text-neutral-500" />}
                      <span className="truncate">{p.name}</span>
                      {!p.ready && <span className="ml-auto shrink-0 text-[11px] text-neutral-500">writing…</span>}
                    </div>
                  ))}
                </div>
              )}

              {ingest?.warnings?.length ? (
                <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/[0.05] px-3.5 py-3 text-[12px] leading-relaxed text-amber-100/90">
                  <div className="mb-1 inline-flex items-center gap-1.5 font-medium text-amber-100">
                    <CircleAlert className="size-3.5" /> Notes
                  </div>
                  <ul className="list-disc space-y-1 pl-5">
                    {ingest.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {ingestState === "error" && (
                <div className="mt-4 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3.5 py-3 text-[12.5px] leading-relaxed text-rose-200">
                  {ingestError}
                </div>
              )}

              <div className="mt-6 flex flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center">
                {ingestState === "error" ? (
                  <Button
                    variant="outline"
                    onClick={() => {
                      startGuard.current = "";
                      setIngestState("idle");
                    }}
                    className="h-10"
                  >
                    Retry ingestion
                  </Button>
                ) : (
                  <span className="text-[12px] text-neutral-500">
                    {ingestState === "done" ? "Pages can keep synthesising while you continue." : "Hang tight — the brain is being built."}
                  </span>
                )}
                <Button
                  onClick={() => setStep(3)}
                  disabled={ingestState === "running" || ingestState === "idle"}
                  className="h-10 px-5"
                >
                  {ingestState === "done" ? "Continue — connect your agent" : ingestState === "error" ? "Continue anyway" : "Building brain…"}
                  <ArrowRight className="size-4" />
                </Button>
              </div>
            </div>
          </Card>
        )}

        {/* ───────── Step 3 ───────── */}
        {step === 3 && project && (
          <div className="space-y-3">
            {!token ? (
              <Card className="py-0">
                <div className="p-5 sm:p-6">
                  <div className="flex items-center gap-2">
                    <KeyRound className="size-4 text-neutral-400" />
                    <h2 className="text-[15px] font-semibold text-white">Generate an agent token for {project.name}</h2>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-neutral-400">
                    The token is bound to this project only. Agents use it to call Superior&apos;s hosted MCP endpoint at{" "}
                    <span className="mono text-neutral-300">{mcpUrl}</span>.
                  </p>
                  {tokenError && (
                    <div className="mt-3 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3.5 py-2.5 text-[12.5px] text-rose-200">{tokenError}</div>
                  )}
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label className="text-[12px] text-neutral-400">Which agent are you connecting?</Label>
                      <select value={agentType} onChange={(e) => setAgentType(e.target.value)} className={selectCls}>
                        {AGENTS.map((a) => (
                          <option key={a} value={a} className="bg-zinc-900">
                            {a}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label className="text-[12px] text-neutral-400">Label <span className="text-neutral-500">(optional)</span></Label>
                      <Input
                        value={tokenLabel}
                        onChange={(e) => setTokenLabel(e.target.value)}
                        placeholder={`e.g. ${agentType} on my laptop`}
                        className="h-10 border-white/[0.1] bg-white/[0.03]"
                      />
                    </div>
                  </div>
                  <div className="mt-5 flex flex-col-reverse items-stretch justify-between gap-2 sm:flex-row sm:items-center">
                    <button
                      type="button"
                      onClick={() => router.push(`/p/${project.id}`)}
                      className="text-center text-[12.5px] text-neutral-500 transition-colors hover:text-neutral-300"
                    >
                      Skip for now — go to dashboard
                    </button>
                    <Button onClick={createToken} disabled={tokenBusy} className="h-10 px-5">
                      {tokenBusy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                      {tokenBusy ? "Generating…" : "Generate token & connection command"}
                    </Button>
                  </div>
                </div>
              </Card>
            ) : (
              <>
                <Card className="py-0">
                  <div className="p-5 sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Terminal className="size-4 text-neutral-400" />
                        <h2 className="text-[15px] font-semibold text-white">Connect {token.agent || token.label} to {project.name}</h2>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/[0.06] px-2.5 py-1 text-[11px] text-emerald-200">
                        <span className="size-1.5 rounded-full bg-emerald-400" /> Token ready
                      </span>
                    </div>

                    <div className="mt-3 rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[12px] text-neutral-400">Agent token — shown once, copy it now</span>
                        <Button variant="ghost" size="xs" onClick={() => copy(token.raw, "token")}>
                          {copied === "token" ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />} Copy token
                        </Button>
                      </div>
                      <code className="mono mt-2 block break-all rounded-lg border border-white/[0.07] bg-black/30 px-3 py-2 text-[11.5px] text-neutral-100">{token.raw}</code>
                    </div>

                    <div className="mt-4">
                      <Tabs value={snippetTab} onValueChange={setSnippetTab}>
                        <TabsList className="no-scrollbar h-10 max-w-full justify-start overflow-x-auto rounded-full border border-white/[0.07] bg-white/[0.03] p-1">
                          {tabKeys.map((k) => (
                            <TabsTrigger key={k} value={k} className={TAB_CLASS}>
                              {snippets[k].label}
                            </TabsTrigger>
                          ))}
                        </TabsList>
                        {tabKeys.map((k) => (
                          <TabsContent key={k} value={k} className="mt-3">
                            <div className="overflow-hidden rounded-xl border border-white/[0.08] bg-[#1a1a1a]">
                              <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2">
                                <span className="mono text-[11px] text-neutral-500">{snippets[k].file}</span>
                                <Button variant="ghost" size="xs" onClick={() => copy(snippets[k].code, k)}>
                                  {copied === k ? <Check className="size-3 text-emerald-400" /> : <Copy className="size-3" />} {copied === k ? "Copied" : "Copy command"}
                                </Button>
                              </div>
                              <pre className="scroll-thin overflow-x-auto p-4 text-[11.5px] leading-relaxed text-neutral-300">{snippets[k].code}</pre>
                            </div>
                            <p className="mt-2.5 text-[12px] leading-relaxed text-neutral-500">{snippets[k].note}</p>
                          </TabsContent>
                        ))}
                      </Tabs>
                    </div>

                    <div className="mt-4 rounded-xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-[12px] leading-relaxed text-neutral-400">
                      <span className="font-medium text-neutral-200">After running the command:</span> start (or restart) your agent and say{" "}
                      <span className="text-neutral-200">“Use Superior to get project context before we start.”</span> It will call{" "}
                      <span className="mono text-neutral-300">get_project_context</span> — that first call marks the agent as connected.
                    </div>
                  </div>
                </Card>

                <Card className={connected ? "border-emerald-400/25 bg-emerald-400/[0.035] py-0" : "py-0"}>
                  <div className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    {connected ? (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-400/15 text-emerald-300">
                          <CheckCircle2 className="size-4" />
                        </span>
                        <div>
                          <div className="text-[14px] font-semibold text-white">Agent connected</div>
                          <div className="mt-0.5 text-[12.5px] leading-relaxed text-neutral-300">
                            <span className="font-medium">{token.label}</span> made its first MCP call. Your project brain is live and remembering.
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-white/[0.06] text-neutral-300">
                          <Loader2 className="size-4 animate-spin" />
                        </span>
                        <div>
                          <div className="text-[14px] font-semibold text-white">Waiting for your agent&apos;s first call…</div>
                          <div className="mt-0.5 text-[12.5px] leading-relaxed text-neutral-400">
                            This page detects the connection automatically. You can also continue now and connect the agent whenever you like.
                          </div>
                        </div>
                      </div>
                    )}
                    <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                      <Button
                        onClick={() => router.push(`/p/${project.id}`)}
                        className={`h-10 px-5 ${connected ? "bg-emerald-300 text-[#0b1a12] hover:bg-emerald-200" : ""}`}
                        variant={connected ? undefined : "outline"}
                      >
                        {connected ? "Enter dashboard" : "Go to dashboard anyway"} <ArrowRight className="size-4" />
                      </Button>
                    </div>
                  </div>
                </Card>
              </>
            )}
          </div>
        )}

        <div className="mt-6 text-center text-[11.5px] text-neutral-600">
          Project brain powered by Hindsight · Structured data in Turso · Hosted on Vercel
        </div>
      </main>
    </div>
  );
}

function StepRow({
  state,
  label,
  detail,
}: {
  state: "idle" | "running" | "done" | "error";
  label: string;
  detail: string;
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
      <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center">
        {state === "done" ? (
          <CheckCircle2 className="size-4 text-emerald-400" />
        ) : state === "running" ? (
          <Loader2 className="size-4 animate-spin text-neutral-300" />
        ) : state === "error" ? (
          <CircleAlert className="size-4 text-rose-300" />
        ) : (
          <span className="size-2 rounded-full bg-neutral-600" />
        )}
      </span>
      <div className="min-w-0">
        <div className={`text-[13px] font-medium ${state === "idle" ? "text-neutral-500" : "text-neutral-100"}`}>{label}</div>
        <div className="mt-0.5 text-[12px] leading-relaxed text-neutral-500">{detail}</div>
      </div>
    </div>
  );
}
