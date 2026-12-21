"use client";

import { useRouter } from "next/navigation";
import { useAllowedProjects } from "@/components/ProjectAccess";
import { useEffect, useState, useTransition } from "react";
import { confirmDiscard } from "@/lib/unsaved";

/** Value of the "Tất cả dự án" option; the page hears it as an "ap:project-scope" event with project "". */
export const ALL_PROJECTS = "__all";

export function ProjectSelect({ projectId, className = "", onPick, allOption = false }: { projectId: string; className?: string; onPick?: (projectId: string) => void; allOption?: boolean }) {
  const router = useRouter();
  const projects = useAllowedProjects();
  const [saving, setSaving] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const pending = saving || refreshing;
  const [error, setError] = useState("");
  // With allOption the page opens on every project (managers look at totals first).
  const [value, setValue] = useState(allOption ? ALL_PROJECTS : projectId);
  useEffect(() => { if (!allOption) setValue(projectId); }, [projectId, allOption]);
  const announce = (scope: string) => window.dispatchEvent(new CustomEvent("ap:project-scope", { detail: { project: scope } }));

  async function onProject(next: string) {
    if (pending || next === value) return;
    if (allOption && next === ALL_PROJECTS) { setValue(next); announce(""); return; }
    // Same working project as before "Tất cả": only the view changes, nothing to save.
    if (allOption && next === projectId) { setValue(next); announce(next); return; }
    const nextName = projects.find(project => project.id === next)?.name ?? "dự án khác";
    if (!confirmDiscard(`Chuyển sang ${nextName}`)) return;
    setValue(next);
    onPick?.(next);
    setSaving(true); setError("");
    try {
    const response = await fetch("/api/project", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ projectId: next }),
    });
    if (!response.ok) throw new Error("Không thể chuyển dự án. Kiểm tra quyền rồi thử lại.");
    if (allOption) announce(next);
    startRefresh(() => router.refresh());
    } catch (error) {
      setValue(allOption ? value : projectId);
      onPick?.(projectId);
      setError(error instanceof Error ? error.message : "Không thể chuyển dự án.");
    }
    finally { setSaving(false); }
  }

  return (
    <span className="project-control" aria-busy={pending}><select className={className} aria-label="Dự án đang xem" disabled={pending} value={value} onChange={(event) => void onProject(event.target.value)}>
      {allOption ? <option value={ALL_PROJECTS}>Tất cả dự án</option> : null}
      {projects.map((project) => (
        <option key={project.id} value={project.id}>
          {project.name}
        </option>
      ))}
    </select>{pending ? <small role="status" className="project-status">Đang chuyển sang {projects.find(project => project.id === value)?.name ?? "dự án đã chọn"}…</small> : null}{error ? <small role="alert" className="error">{error}</small> : null}</span>
  );
}
