import { NextResponse } from "next/server";
import { verifyAgentToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Lets an agent (or the stdio bridge) resolve which project its bearer token belongs to. */
export async function GET(req: Request) {
  const h = req.headers.get("authorization") || "";
  const m = h.match(/^Bearer\s+(.+)$/i);
  const raw = m ? m[1].trim() : "";
  const tok = await verifyAgentToken(raw);
  if (!tok) return NextResponse.json({ error: "Invalid or revoked agent token" }, { status: 401 });
  return NextResponse.json({
    projectId: tok.project.id,
    projectName: tok.project.name,
    repo: tok.project.github_repo || null,
    bankId: tok.project.bank_id,
    slug: tok.project.slug,
    agentLabel: tok.label,
  });
}
