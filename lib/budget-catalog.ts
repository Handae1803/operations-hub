import groups from "./budget-groups.json";

// Budget code catalog with parent/child codes (hub_catalog.parent_code, is_group). Source: sheet Catalog_Full.
// Groups can nest (ERF → ERF5 → ERF5.1). A detailed code (mã con) can always take budget lines. A group
// (mã mẹ, including a sub-group) is only a header unless it is "budgetable": it has its own FAST code, the
// owner's file lists it as a detailed code too (lib/budget-groups.json, currently empty), or it has no children.
// Totals: a group = its direct codes + the totals of its sub-groups + its own lines.
type Row = Record<string, unknown>;

export const LISTED_GROUPS = new Set<string>((groups.listedGroups as string[]).map((code) => code.trim().toUpperCase()));

function upper(value: unknown) {
  return String(value ?? "").trim().toUpperCase();
}

/** Direct children (detailed codes and sub-groups) per group code. Codes are kept verbatim ('#', '.'). */
export function catalogChildren(catalog: Map<string, Row>) {
  const children = new Map<string, string[]>();
  catalog.forEach((row) => {
    const parent = upper(row.parent_code);
    if (!parent || parent === upper(row.code)) return;
    children.set(parent, [...(children.get(parent) || []), String(row.code)]);
  });
  return children;
}

/** Every code below a group (children, grandchildren…), in catalog order of discovery. */
export function catalogDescendants(code: unknown, children: Map<string, string[]>) {
  const out: string[] = [];
  const seen = new Set<string>();
  const walk = (key: string) => {
    for (const child of children.get(key) || []) {
      const childKey = upper(child);
      if (seen.has(childKey)) continue;
      seen.add(childKey);
      out.push(child);
      walk(childKey);
    }
  };
  walk(upper(code));
  return out;
}

/** Top-level group of a code (the code itself when it has no parent). */
export function catalogTopGroup(code: unknown, catalog: Map<string, Row>) {
  let key = upper(code);
  for (let depth = 0; depth < 10; depth += 1) {
    const parent = upper(catalog.get(key)?.parent_code);
    if (!parent || parent === key) return key;
    key = parent;
  }
  return key;
}

export function isGroupRow(row: Row | undefined) {
  return !!row && row.is_group === true;
}

export function isBudgetableRow(row: Row | undefined, children: Map<string, string[]>) {
  if (!row) return false;
  if (row.is_group !== true) return true;
  const code = upper(row.code);
  return !!String(row.fast_code ?? "").trim() || LISTED_GROUPS.has(code) || !(children.get(code) || []).length;
}
