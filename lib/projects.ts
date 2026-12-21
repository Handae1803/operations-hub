import type { HubProject } from "./types";

export const PROJECTS: HubProject[] = [
  { id: "sunrise", name: "Sunrise Tower", code: "PRJ 101" },
  { id: "lakeview", name: "Lakeview", code: "PRJ 102" },
  { id: "maplecourt", name: "Maple Court", code: "PRJ 103" },
  { id: "harbor", name: "Harbor Point", code: "Harbor" },
  { id: "central", name: "Central Plaza", code: "Central" },
  { id: "greenhome", name: "Green Home", code: "Green Home" },
];

export function findProject(id: string | undefined): HubProject {
  return PROJECTS.find((item) => item.id === id) ?? PROJECTS[0];
}
