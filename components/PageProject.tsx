import { Icon } from "@/components/icons";
import { ProjectSelect } from "@/components/ProjectSelect";

/** Project picker that belongs to the page (module header, activity, notifications), not to the shared top bar. */
export function PageProject({ projectId, allOption = false }: { projectId: string; allOption?: boolean }) {
  return (
    <div className="page-project" data-tour="project-picker">
      <span className="page-project-label"><Icon name="building" size={15} />Dự án</span>
      <ProjectSelect projectId={projectId} allOption={allOption} />
    </div>
  );
}
