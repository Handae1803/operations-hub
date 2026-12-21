import Link from "next/link";
import { Icon, moduleIcon } from "@/components/icons";
import { groupMeta } from "@/lib/navigation";
import { PageProject } from "@/components/PageProject";
import type { HubModule } from "@/lib/types";

/** Shared title bar for every module: which group it belongs to, what it is, and where it runs. */
export function ModuleHeader({ moduleItem, projectName, projectId }: { moduleItem: HubModule; projectName: string; projectId?: string }) {
  const group = groupMeta(moduleItem.group);
  return (
    <header className="module-header" data-tour="module-header" title={moduleItem.subtitle}>
      <span className="module-header-icon" aria-hidden="true"><Icon name={moduleIcon(moduleItem.id)} size={20} /></span>
      <div className="module-header-copy">
        <p className="module-header-eyebrow">
          <Link prefetch={false} href={`/modules?group=${moduleItem.group}`}>{group.title}</Link>
          {projectId ? null : <><span aria-hidden="true">·</span><span>{projectName}</span></>}
        </p>
        <h1>
          {moduleItem.name}
          {moduleItem.experimental ? <><span className="sr-only">, </span><span className="module-header-badge">Thử nghiệm</span></> : null}
        </h1>
        <p className="module-header-sub">{moduleItem.subtitle}</p>
      </div>
      {projectId ? <PageProject projectId={projectId} allOption={moduleItem.id === "finance"} /> : null}
    </header>
  );
}
