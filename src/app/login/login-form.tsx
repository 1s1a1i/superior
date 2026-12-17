"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ArrowRight, GitBranch, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({
  initialMode,
  next,
  initialError,
}: {
  initialMode: "login" | "signup";
  next: string;
  initialError?: string;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">(initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"" | "email" | "github">("");
  const [error, setError] = useState(initialError || "");
  const [githubEnabled, setGithubEnabled] = useState(false);

  useEffect(() => {
    fetch("/api/auth/providers")
      .then((r) => r.json())
      .then((j) => setGithubEnabled(!!j.github))
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    if (!email.includes("@")) return setError("Enter a valid email address");
    if (password.length < 6) return setError("Password must be at least 6 characters");
    setBusy("email");
    try {
      const res = await fetch(mode === "signup" ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() || undefined, email: email.trim(), password }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Authentication failed");
      toast.success(mode === "signup" ? "Account created — welcome to Superior" : "Welcome back");
      router.push(next);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy("");
    }
  }

  return (
    <div className="rounded-2xl border border-white/[0.09] bg-white/[0.02] p-5 sm:p-6">
      <div className="mb-5 grid grid-cols-2 rounded-xl border border-white/[0.07] bg-white/[0.02] p-1">
        {(["login", "signup"] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              setMode(m);
              setError("");
            }}
            className={`h-8 rounded-lg text-[12.5px] font-medium transition-colors ${
              mode === m ? "bg-white/[0.1] text-white" : "text-neutral-400 hover:text-neutral-200"
            }`}
          >
            {m === "login" ? "Sign in" : "Create account"}
          </button>
        ))}
      </div>

      {error && (
        <div className="mb-4 rounded-xl border border-rose-400/20 bg-rose-400/[0.06] px-3.5 py-2.5 text-[12.5px] leading-relaxed text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={submit} className="space-y-3.5">
        {mode === "signup" && (
          <div className="grid gap-1.5">
            <Label htmlFor="name" className="text-[12px] text-neutral-400">Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              autoComplete="name"
              className="h-10 border-white/[0.1] bg-white/[0.03]"
            />
          </div>
        )}
        <div className="grid gap-1.5">
          <Label htmlFor="email" className="text-[12px] text-neutral-400">Email</Label>
          <Input
            id="email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            className="h-10 border-white/[0.1] bg-white/[0.03]"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="password" className="text-[12px] text-neutral-400">Password</Label>
          <Input
            id="password"
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === "signup" ? "At least 6 characters" : "Your password"}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            className="h-10 border-white/[0.1] bg-white/[0.03]"
          />
        </div>
        <Button type="submit" disabled={busy !== ""} className="h-10 w-full">
          {busy === "email" ? <Loader2 className="size-4 animate-spin" /> : null}
          {mode === "signup" ? "Create free account" : "Sign in"} <ArrowRight className="size-4" />
        </Button>
      </form>

      {githubEnabled && (
        <>
          <div className="my-4 flex items-center gap-3 text-[11px] uppercase tracking-[0.1em] text-neutral-600">
            <span className="h-px flex-1 bg-white/[0.07]" /> or <span className="h-px flex-1 bg-white/[0.07]" />
          </div>
          <Button
            type="button"
            variant="outline"
            className="h-10 w-full"
            onClick={() => {
              setBusy("github");
              window.location.href = `/api/auth/oauth/github?next=${encodeURIComponent(next)}`;
            }}
          >
            {busy === "github" ? <Loader2 className="size-4 animate-spin" /> : <GitBranch className="size-4" />} Continue with GitHub
          </Button>
        </>
      )}

      <p className="mt-4 text-center text-[11.5px] leading-relaxed text-neutral-500">
        {mode === "signup"
          ? "Your account gets a personal workspace automatically. No credit card, no setup."
          : "New here? Switch to “Create account” above — it takes one step."}
      </p>
    </div>
  );
}
