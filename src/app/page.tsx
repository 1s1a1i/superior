import Link from "next/link";
import {
  ArrowRight,
  BrainCircuit,
  Bug,
  CheckCircle2,
  GitBranch,
  KeyRound,
  Layers,
  Plug,
  Sparkles,
  Workflow,
} from "lucide-react";
import { getAuthUser } from "@/lib/auth";
import { getProject, PROJECT_ID } from "@/lib/db";

export const dynamic = "force-dynamic";

function Logo() {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-white text-[#171717]">
      <BrainCircuit className="size-[18px]" strokeWidth={2.2} />
    </span>
  );
}

const FEATURES = [
  {
    icon: BrainCircuit,
    title: "One brain per project",
    text: "Every project gets its own isolated Hindsight memory bank. Retain facts, recall evidence, reflect across everything — tagged and scoped to that project only.",
  },
  {
    icon: Bug,
    title: "Error intelligence that learns",
    text: "Failures become fingerprinted case files. Failed attempts become dead ends future agents skip; verified fixes are retained synchronously with evidence.",
  },
  {
    icon: Layers,
    title: "Living Pages",
    text: "Hindsight writes and rewrites Project Brief, Architecture, Decisions Log, Known Failure Patterns, Current Progress and GitHub Pulse as the project evolves.",
  },
  {
    icon: Plug,
    title: "Connect any agent over MCP",
    text: "A hosted Streamable-HTTP MCP endpoint exposes 13 tools to Claude Code, Codex, OpenCode or any MCP client. One token, one project, no local server.",
  },
];

const STEPS = [
  {
    n: "01",
    title: "Sign in & create a workspace",
    text: "Your personal workspace holds your projects. Each project has its own repo, its own Hindsight bank and its own agent tokens.",
  },
  {
    n: "02",
    title: "Connect a repository",
    text: "Point Superior at a GitHub repo. It reads the README, structure, manifests, commits, issues and PRs, retains them into Hindsight and builds the living Pages.",
  },
  {
    n: "03",
    title: "Connect your agent first",
    text: "Generate a project-scoped token and paste one command into your agent. The moment it calls get_project_context, you're connected — then open the dashboard.",
  },
];

export default async function LandingPage() {
  const user = await getAuthUser();
  const demoExists = !!(await getProject(PROJECT_ID));

  return (
    <div className="min-h-screen bg-background">
      {/* Nav */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-background/85 backdrop-blur">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-3 px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <Logo />
            <span className="text-[15px] font-semibold tracking-tight text-white">Superior</span>
          </Link>
          <nav className="ml-6 hidden items-center gap-5 text-[13px] text-neutral-400 sm:flex">
            <a href="#how" className="transition-colors hover:text-white">How it works</a>
            <a href="#features" className="transition-colors hover:text-white">Features</a>
            {demoExists && (
              <Link href={`/p/${PROJECT_ID}`} className="transition-colors hover:text-white">Live demo</Link>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user ? (
              <Link
                href="/projects"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-[13px] font-medium text-[#171717] transition-colors hover:bg-neutral-200"
              >
                Open workspace <ArrowRight className="size-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="inline-flex h-9 items-center rounded-lg px-3 text-[13px] text-neutral-300 transition-colors hover:bg-white/[0.06] hover:text-white"
                >
                  Sign in
                </Link>
                <Link
                  href="/login?mode=signup"
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white px-3.5 text-[13px] font-medium text-[#171717] transition-colors hover:bg-neutral-200"
                >
                  Get started <ArrowRight className="size-3.5" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="mx-auto w-full max-w-6xl px-4 pb-16 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/[0.1] bg-white/[0.03] px-3 py-1 text-[11.5px] text-neutral-300">
              <Sparkles className="size-3" /> Persistent project intelligence · Powered by Hindsight
            </div>
            <h1 className="text-[36px] font-semibold leading-[1.08] tracking-tight text-white sm:text-[56px]">
              One project. One evolving brain.
              <span className="block text-neutral-400">Any agent.</span>
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-[15px] leading-relaxed text-neutral-400 sm:text-[16px]">
              Superior gives every repository its own Hindsight-powered memory: architecture, decisions, tasks, error case files, dead
              ends and verified fixes. Connect your coding agent over MCP and it picks up exactly where the last session stopped.
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-2.5 sm:flex-row">
              <Link
                href={user ? "/onboarding" : "/login?mode=signup"}
                className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-white px-6 text-[14px] font-medium text-[#171717] transition-colors hover:bg-neutral-200 sm:w-auto"
              >
                Start free — connect your repo <ArrowRight className="size-4" />
              </Link>
              {demoExists && (
                <Link
                  href={`/p/${PROJECT_ID}`}
                  className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-white/[0.12] bg-white/[0.03] px-6 text-[14px] font-medium text-neutral-100 transition-colors hover:bg-white/[0.07] sm:w-auto"
                >
                  Explore live demo
                </Link>
              )}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-[12px] text-neutral-500">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5" /> Free to start</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5" /> Hosted MCP — nothing to run locally</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="size-3.5" /> Workspace &amp; project isolation</span>
            </div>
          </div>

          {/* Mock terminal / agent connect card */}
          <div className="mx-auto mt-14 max-w-3xl overflow-hidden rounded-2xl border border-white/[0.09] bg-[#111111] shadow-2xl shadow-black/40">
            <div className="flex items-center gap-2 border-b border-white/[0.07] px-4 py-2.5">
              <span className="size-2.5 rounded-full bg-white/15" />
              <span className="size-2.5 rounded-full bg-white/10" />
              <span className="size-2.5 rounded-full bg-white/[0.07]" />
              <span className="mono ml-2 text-[11px] text-neutral-500">connect an agent</span>
            </div>
            <div className="space-y-2 p-4 sm:p-5">
              <div className="mono overflow-x-auto whitespace-pre text-[11.5px] leading-relaxed text-neutral-300 sm:text-[12px]">
                <span className="text-neutral-500">$</span> claude mcp add --transport http superior \<br />
                <span className="pl-4">https://your-app.vercel.app/api/mcp \</span><br />
                <span className="pl-4">--header &quot;Authorization: Bearer sup_agt_••••&quot;</span>
              </div>
              <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.025] p-3.5 text-[12.5px] leading-relaxed text-neutral-400">
                <span className="inline-flex items-center gap-1.5 font-medium text-neutral-100">
                  <Workflow className="size-3.5" /> Agent connected
                </span>
                <div className="mt-1">
                  <span className="mono text-neutral-300">get_project_context</span> → Project Brief + open error cases + decisions + focus tasks from Hindsight.
                </div>
              </div>
              <div className="mono flex flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px] text-neutral-500">
                <span>13 MCP tools</span>
                <span>·</span>
                <span>6 living Pages</span>
                <span>·</span>
                <span>1 Hindsight bank per project</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="border-t border-white/[0.06] py-16 sm:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-neutral-500">How it works</div>
            <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-white sm:text-[34px]">Agent-first onboarding, in three steps</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
                <div className="mono text-[12px] text-neutral-600">{s.n}</div>
                <div className="mt-3 flex size-9 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-neutral-200">
                  {s.n === "01" ? <KeyRound className="size-4" /> : s.n === "02" ? <GitBranch className="size-4" /> : <Plug className="size-4" />}
                </div>
                <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-white">{s.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-neutral-400">{s.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-white/[0.06] py-16 sm:py-20">
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-neutral-500">What a project brain remembers</div>
            <h2 className="mt-2 text-[28px] font-semibold tracking-tight text-white sm:text-[34px]">Memory your agents can act on</h2>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-6">
                <f.icon className="size-5 text-neutral-300" />
                <h3 className="mt-4 text-[16px] font-semibold tracking-tight text-white">{f.title}</h3>
                <p className="mt-2 text-[13px] leading-relaxed text-neutral-400">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t border-white/[0.06] py-16">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start justify-between gap-6 px-4 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="text-[24px] font-semibold tracking-tight text-white sm:text-[28px]">Give your next agent a running start.</h2>
            <p className="mt-1.5 text-[13.5px] text-neutral-400">Sign in, connect a repo, connect your agent — your project brain is live in minutes.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link
              href={user ? "/onboarding" : "/login?mode=signup"}
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-white px-6 text-[14px] font-medium text-[#171717] transition-colors hover:bg-neutral-200"
            >
              Get started <ArrowRight className="size-4" />
            </Link>
            {demoExists && (
              <Link
                href={`/p/${PROJECT_ID}`}
                className="inline-flex h-11 items-center justify-center rounded-xl border border-white/[0.12] px-6 text-[14px] font-medium text-neutral-100 transition-colors hover:bg-white/[0.06]"
              >
                Explore the demo
              </Link>
            )}
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.06] py-8">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-center justify-between gap-3 px-4 text-[12px] text-neutral-500 sm:flex-row sm:px-6">
          <span className="inline-flex items-center gap-2">
            <BrainCircuit className="size-3.5" /> Superior · Project intelligence layer
          </span>
          <span>Memory powered by Hindsight · Next.js on Vercel · Turso · Supabase Auth</span>
        </div>
      </footer>
    </div>
  );
}
