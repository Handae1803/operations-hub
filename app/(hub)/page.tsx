import { ModuleGrid } from "@/components/ModuleGrid";
import { getSession } from "@/lib/auth";
import { projectsFor, canOpenModule } from "@/lib/permissions";
import { listModules } from "@/lib/store";
import { redirect } from "next/navigation";
export const dynamic = "force-dynamic";
export default async function HomePage({ searchParams }: { searchParams: Promise<{ start?: string }> }) {
  const user = await getSession();
  if (!user) redirect("/login");
  const projects = projectsFor(user);
  const modules = listModules().filter(item => item.status !== "hidden");
  const allowedIds = modules.filter(item => projects.some(project => canOpenModule(user, item.id, project.id))).map(item => item.id);
  // UX-11: right after sign-in, an account with exactly one module goes straight into it.
  // The home page itself stays reachable from the logo and menu.
  const openIds = allowedIds.filter(id => modules.some(item => item.id === id && item.status === "open"));
  if ((await searchParams).start === "1" && openIds.length === 1) redirect(`/m/${encodeURIComponent(openIds[0])}`);
  return <main className="page home"><ModuleGrid modules={modules} allowedIds={allowedIds} projectId="hub" userName={user.name} userId={user.id} home projectName="Demo Property" /></main>;
}
