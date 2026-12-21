import fs from "fs";
import path from "path";
import { BUILTIN_MODULES } from "./catalog";
import type { Audience, HubModule, ModuleGroupId, ModuleStatus } from "./types";

type Override = Partial<Pick<HubModule, "name" | "subtitle" | "status" | "sortOrder" | "group" | "audience">> & {
  id: string;
};

type CatalogFile = {
  overrides: Override[];
  custom: HubModule[];
};

const filePath = path.join(process.cwd(), "data", "catalog.json");

const STATUSES: ModuleStatus[] = ["open", "soon", "hidden"];
const GROUPS: ModuleGroupId[] = ["report", "patrol", "cs", "finance", "internal"];
const AUDIENCES: Audience[] = ["staff", "guard", "resident", "finance"];

function emptyFile(): CatalogFile {
  return { overrides: [], custom: [] };
}

function readFile(): CatalogFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(filePath, "utf8")) as CatalogFile;
    return {
      overrides: Array.isArray(parsed.overrides) ? parsed.overrides : [],
      custom: Array.isArray(parsed.custom) ? parsed.custom : [],
    };
  } catch {
    return emptyFile();
  }
}

function writeFile(data: CatalogFile) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
}

export function safeLegacyUrl(url: string | undefined): string {
  if (!url) return "";
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" && parsed.hostname === "script.google.com") return parsed.toString();
  } catch {
    return "";
  }
  return "";
}

export function listModules(): HubModule[] {
  const stored = readFile();
  const overrides = new Map(stored.overrides.map((item) => [item.id, item]));
  const builtins = BUILTIN_MODULES.map((item) => {
    const over = overrides.get(item.id);
    return {
      ...item,
      name: over?.name?.trim() || item.name,
      subtitle: over?.subtitle?.trim() || item.subtitle,
      group: over?.group && GROUPS.includes(over.group) ? over.group : item.group,
      audience: over?.audience && AUDIENCES.includes(over.audience) ? over.audience : item.audience,
      status: over?.status && STATUSES.includes(over.status) ? over.status : item.status,
      sortOrder: typeof over?.sortOrder === "number" ? over.sortOrder : item.sortOrder,
      legacyUrl: safeLegacyUrl(item.legacyUrl),
    };
  });
  const custom = stored.custom
    .filter((item) => item && item.id && item.name)
    .map((item) => ({
      ...item,
      builtin: false,
      legacyUrl: safeLegacyUrl(item.legacyUrl),
      areas: item.areas?.length
        ? item.areas
        : [{ id: "home", title: "Module này", body: item.subtitle || "Module được thêm trong Management Hub." }],
    }));
  return [...builtins, ...custom].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "vi"));
}

export function getModule(id: string): HubModule | undefined {
  return listModules().find((item) => item.id === id);
}

function slug(value: string): string {
  const cleaned = value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 32);
  return cleaned || "module";
}

export function saveModule(input: {
  id?: string;
  name: string;
  subtitle: string;
  group: string;
  audience: string;
  status: string;
}) {
  const name = input.name.trim();
  if (!name) throw new Error("Thiếu tên module");
  const group = GROUPS.includes(input.group as ModuleGroupId) ? (input.group as ModuleGroupId) : "internal";
  const audience = AUDIENCES.includes(input.audience as Audience) ? (input.audience as Audience) : "staff";
  const status = STATUSES.includes(input.status as ModuleStatus) ? (input.status as ModuleStatus) : "open";
  const subtitle = input.subtitle.trim();
  const data = readFile();

  if (input.id && BUILTIN_MODULES.some((item) => item.id === input.id)) {
    const rest = data.overrides.filter((item) => item.id !== input.id);
    data.overrides = [...rest, { id: input.id, name, subtitle, group, audience, status }];
    writeFile(data);
    return input.id;
  }

  if (input.id && data.custom.some((item) => item.id === input.id)) {
    data.custom = data.custom.map((item) =>
      item.id === input.id ? { ...item, name, subtitle, group, audience, status } : item
    );
    writeFile(data);
    return input.id;
  }

  const modules = listModules();
  const base = slug(name);
  let id = base;
  let n = 2;
  while (modules.some((item) => item.id === id) || data.custom.some((item) => item.id === id)) {
    id = `${base}-${n}`;
    n += 1;
  }
  const sortOrder = Math.max(0, ...modules.map((item) => item.sortOrder)) + 10;
  data.custom.push({
    id,
    name,
    subtitle: subtitle || "Module mới trong Hub",
    group,
    audience,
    status,
    sortOrder,
    monogram: name.slice(0, 2).toUpperCase(),
    builtin: false,
    areas: [{ id: "home", title: name, body: subtitle || "Module được thêm trong Management Hub." }],
  });
  writeFile(data);
  return id;
}

export function removeCustomModule(id: string) {
  const data = readFile();
  if (!data.custom.some((item) => item.id === id)) return;
  data.custom = data.custom.filter((item) => item.id !== id);
  writeFile(data);
}
