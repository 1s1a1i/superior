import { NextResponse } from "next/server";
import { ensureUserWorkspace, getAuthUser, listProjects, listUserWorkspaces } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Current user, primary workspace and its projects. */
export async function GET() {
  const user = await getAuthUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const workspace = await ensureUserWorkspace(user);
    const [workspaces, projects] = await Promise.all([listUserWorkspaces(user.id), listProjects(workspace.id)]);
    return NextResponse.json({
      user: { id: user.id, email: user.email, name: user.name },
      workspace,
      workspaces,
      projects,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
