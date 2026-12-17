import { NextResponse } from "next/server";
import { authorizeProject, authorizeProjectOwner } from "@/lib/api-auth";
import { createAgentToken, listAgentTokens } from "@/lib/auth";

export const dynamic = "force-dynamic";

const MAX_TOKENS_PER_PROJECT = 10;

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  if (a.ctx.via !== "user" || a.ctx.isDemo) return NextResponse.json({ tokens: [], can_manage: false });
  return NextResponse.json({ tokens: await listAgentTokens(projectId), can_manage: true });
}

export async function POST(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProjectOwner(req, projectId);
  if (!a.ok) return a.response;
  try {
    const body = await req.json().catch(() => ({}));
    const active = (await listAgentTokens(projectId)).filter((t) => !t.revoked_at);
    if (active.length >= MAX_TOKENS_PER_PROJECT) {
      return NextResponse.json(
        { error: `Token limit reached (${MAX_TOKENS_PER_PROJECT} active tokens). Revoke an old token first.` },
        { status: 400 }
      );
    }
    const label = String(body.label || body.agent || "Agent").trim().slice(0, 60) || "Agent";
    const agent = body.agent ? String(body.agent).slice(0, 40) : null;
    const created = await createAgentToken({
      projectId,
      workspaceId: a.ctx.project.workspace_id || null,
      label,
      agent,
      createdBy: a.user.id,
    });
    return NextResponse.json({ token: created }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
