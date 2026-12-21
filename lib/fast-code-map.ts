import data from "./fast-codes.json";

// Official FAST code list from the owner (lib/fast-codes.json, built by scripts/import-fast-codes.py).
// Codes are never guessed: a budget code maps to its catalog fast_code, or to itself when it is an
// official FAST detail code (projects such as Harbor budget directly on CF.OE07); otherwise to nothing.
export type FastGroup = { code: string; kind: string; en: string; vi: string };
export type FastDetail = { code: string; group: string; kind: string; en: string; vi: string };

export const FAST_GROUPS = new Map<string, FastGroup>((data.groups as FastGroup[]).map((group) => [group.code, group]));
export const FAST_CODES = new Map<string, FastDetail>((data.codes as FastDetail[]).map((code) => [code.code, code]));

function norm(value: unknown) {
  return String(value ?? "").trim().toUpperCase();
}

export function isOfficialFastCode(code: unknown) {
  return FAST_CODES.has(norm(code));
}

/** FAST code a budget line rolls up to: catalog fast_code first, else the code itself when it is official. */
export function fastCodeOf(code: unknown, catalogFast: unknown) {
  const fromCatalog = String(catalogFast ?? "").trim();
  if (fromCatalog) return fromCatalog;
  const own = norm(code);
  return FAST_CODES.has(own) ? own : "";
}
