import { redirect } from "next/navigation";
import { ensureUserWorkspace, getAuthUser } from "@/lib/auth";
import { OnboardingClient } from "./onboarding-client";

export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
  const user = await getAuthUser();
  if (!user) redirect("/login?next=/onboarding");
  const workspace = await ensureUserWorkspace(user);
  return <OnboardingClient workspace={{ id: workspace.id, name: workspace.name }} user={{ name: user.name, email: user.email }} />;
}
