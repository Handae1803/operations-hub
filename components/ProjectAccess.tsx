"use client";
import { createContext, useContext } from "react";
import type { HubProject } from "@/lib/types";

const ProjectContext = createContext<HubProject[]>([]);
export function ProjectAccess({ projects, children }: { projects: HubProject[]; children: React.ReactNode }) {
  return <ProjectContext.Provider value={projects}>{children}</ProjectContext.Provider>;
}
export function useAllowedProjects() { return useContext(ProjectContext); }
