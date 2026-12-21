import { ModuleGrid } from "@/components/ModuleGrid";
import { getSession } from "@/lib/auth";
import { projectsFor, canOpenModule } from "@/lib/permissions";
import { listModules } from "@/lib/store";

import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";
export const metadata = { title: "Danh mục phân hệ · Demo Property" };

export default async function DirectoryPage({ searchParams }: { searchParams: Promise<{ group?: string }> }) {
  const { group } = await searchParams;
  const user = await getSession();
  if (!user) redirect("/login");
  const projects = projectsFor(user);
  const modules = listModules().filter((item) => item.status !== "hidden");
  const allowedIds = modules.filter((item) => projects.some(project => canOpenModule(user, item.id, project.id))).map((item) => item.id);
  return (
    <main className="page home">
      <ModuleGrid
        modules={modules}
        allowedIds={allowedIds}
        projectId="hub"
        userName={user.name}
        userId={user.id}
        projectName="Demo Property"
        key={typeof group === "string" ? group : "all"}
        initialGroup={typeof group === "string" ? group : undefined}
      />
    </main>
  );
}
