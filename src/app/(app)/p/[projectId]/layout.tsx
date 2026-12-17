import { notFound, redirect } from "next/navigation";
import { AppShell } from "@/components/app-shell";
import { ProjectProvider } from "@/components/project-context";
import { getAuthUser, isWorkspaceMember } from "@/lib/auth";
import { getProject } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function ProjectLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const project = await getProject(projectId);
  if (!project) notFound();
  const isDemo = !!project.is_demo;
  if (!isDemo) {
    const user = await getAuthUser();
    if (!user) redirect(`/login?next=${encodeURIComponent(`/p/${projectId}`)}`);
    const member = project.workspace_id ? await isWorkspaceMember(project.workspace_id, user.id) : false;
    if (!member) redirect("/projects");
  }
  return (
    <ProjectProvider
      value={{ projectId: project.id, projectName: project.name, isDemo, canManage: !isDemo }}
    >
      <AppShell>{children}</AppShell>
    </ProjectProvider>
  );
}
