export type ModuleStatus = "open" | "soon" | "hidden";

export type Audience = "staff" | "guard" | "resident" | "finance";

export type ModuleGroupId = "report" | "patrol" | "cs" | "finance" | "internal";

export type ModuleArea = {
  id: string;
  title: string;
  body: string;
};

export type HubModule = {
  id: string;
  name: string;
  subtitle: string;
  group: ModuleGroupId;
  audience: Audience;
  status: ModuleStatus;
  experimental?: boolean;
  sortOrder: number;
  monogram: string;
  legacyUrl?: string;
  builtin: boolean;
  areas: ModuleArea[];
};

export type HubUser = {
  roleLevel?: import("./role-levels").RoleLevel;
  id: string;
  account: string;
  name: string;
  audiences: Array<Audience | "*">;
  grants: Array<{ projectId: string; role: string; allow?: string[]; deny?: string[]; codes?: string[] }>;
};

export type HubProject = {
  id: string;
  name: string;
  code: string;
};
