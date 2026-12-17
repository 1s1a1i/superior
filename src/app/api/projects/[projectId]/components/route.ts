import { NextResponse } from "next/server";
import { authorizeProject } from "@/lib/api-auth";
import { getComponents } from "@/lib/queries";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const a = await authorizeProject(req, projectId);
  if (!a.ok) return a.response;
  return NextResponse.json({ components: await getComponents(projectId) });
}
