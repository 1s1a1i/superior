import { redirect } from "next/navigation";
import { ensureUserWorkspace, getAuthUser, listProjects, listUserWorkspaces } from "@/lib/auth";
import { ProjectsClient } from "./projects-client";

export const dynamic = "force-dynamic";

export default async function ProjectsPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/projects");
  const workspace = await ensureUserWorkspace(user);
  const [projects, workspaces] = await Promise.all([listProjects(workspace.id), listUserWorkspaces(user.id)]);
  return (
    <ProjectsClient
      user={{ id: user.id, name: user.name, email: user.email }}
      workspace={{ id: workspace.id, name: workspace.name }}
      workspaces={workspaces.map((w) => ({ id: w.id, name: w.name }))}
      projects={projects.map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description || "",
        github_repo: p.github_repo || "",
        created_at: p.created_at,
        tasks_total: p.tasks_total || 0,
        tasks_done: p.tasks_done || 0,
        errors_open: p.errors_open || 0,
        tokens_count: p.tokens_count || 0,
      }))}
    />
  );
}
