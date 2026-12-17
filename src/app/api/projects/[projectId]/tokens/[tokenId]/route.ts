import { NextResponse } from "next/server";
import { authorizeProjectOwner } from "@/lib/api-auth";
import { revokeAgentToken } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function DELETE(req: Request, { params }: { params: Promise<{ projectId: string; tokenId: string }> }) {
  const { projectId, tokenId } = await params;
  const a = await authorizeProjectOwner(req, projectId);
  if (!a.ok) return a.response;
  const ok = await revokeAgentToken(projectId, tokenId);
  if (!ok) return NextResponse.json({ error: "Token not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
