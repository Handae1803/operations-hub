// Cash-flow forecast shared by the Excel template and the Dòng tiền report.
// The row tree is the official sheet "3. Tổng hợp & dòng tiền": line G is operating-account net cash.
import layoutFile from "@/data/cashflow-report-layout.json";

export type CashflowCatalogRow = {
  code: string; name: string; name_en?: string; kind: string; fast_code?: string; fund?: string;
  parent_code?: string; is_group?: boolean; sort_order?: number | string;
  report_group?: string; change_note?: string;
};
export type CashflowBudgetRow = {
  code?: string; status?: string; month?: string | number | null;
  [key: string]: unknown;
};
export type CashflowExpr = { id: string; sign: number };
export type CashflowLayoutNode = {
  id: string; label: string; labelEn?: string; role: "section" | "group" | "line" | "calc";
  match?: "parent" | "code" | "typefund" | "refundMaint"; code?: string; kind?: string; fund?: string;
  exclude?: string[]; expr?: CashflowExpr[]; children?: CashflowLayoutNode[];
};
export type CashflowMonth = { label: string; year: string; month: number; hasBudget: boolean };
export type CashflowStatementRow = {
  id: string; role: CashflowLayoutNode["role"]; depth: number; label: string; labelEn: string;
  reference: boolean; values: Array<number | null>;
  forecast: Array<number | null>; variance: Array<number | null>;
};
export type CashflowStatement = {
  months: CashflowMonth[]; rows: CashflowStatementRow[];
  net: Array<number | null>; netForecast: Array<number | null>;
  hasForecast: boolean;
};

export const CASHFLOW_LAYOUT = layoutFile.rows as CashflowLayoutNode[];

/** Display label used by the Excel dropdowns and the report SUMIFS. */
export function fundLabel(fund: unknown): string {
  const text = String(fund ?? "").trim();
  if (text === "Vận hành" || text === "Quỹ vận hành") return "Quỹ vận hành";
  if (text === "Bảo trì" || text === "Quỹ bảo trì") return "Quỹ bảo trì";
  if (text === "Kết dư-Khác" || text === "Kết dư – Khác" || text === "Kết dư - Khác") return "Kết dư – Khác";
  return text;
}

/** Short fund stored on hub_catalog, so budget tabs do not split on the word "Quỹ". */
export function fundKey(fund: unknown): string {
  const label = fundLabel(fund);
  if (label === "Quỹ vận hành") return "Vận hành";
  if (label === "Quỹ bảo trì") return "Bảo trì";
  if (label === "Kết dư – Khác") return "Kết dư-Khác";
  return label;
}

/** Month labels T12/2026, T01/2027… from a YYYY-MM start. */
export function cashflowMonths(from: string, count: number): string[] {
  const match = /^(\d{4})-(\d{2})$/.exec(from);
  if (!match) throw new Error("Tháng bắt đầu không hợp lệ");
  let year = Number(match[1]);
  let month = Number(match[2]);
  const out: string[] = [];
  for (let i = 0; i < count; i++) {
    out.push(`T${String(month).padStart(2, "0")}/${year}`);
    month += 1;
    if (month > 12) { month = 1; year += 1; }
  }
  return out;
}

export function cashflowSlots(from: string, count: number) {
  return cashflowMonths(from, count).map((label) => {
    const match = /^T(\d{2})\/(\d{4})$/.exec(label)!;
    return { label, year: match[2], month: Number(match[1]) };
  });
}

/** AP_PMD_DuThuChi_PRJ103_T12.2026-T02.2027.xlsx */
export function cashflowFileName(projectCode: string, months: string[]) {
  const code = String(projectCode || "").replace(/[^A-Za-z0-9]+/g, "") || "DA";
  const span = `${months[0].replace("/", ".")}-${months[months.length - 1].replace("/", ".")}`;
  return `AP_PMD_DuThuChi_${code}_${span}.xlsx`;
}

type BudgetIndex = { amounts: Map<string, Map<string, Map<number, number>>>; years: Set<string> };

function indexBudgets(rows: CashflowBudgetRow[]): BudgetIndex {
  const amounts = new Map<string, Map<string, Map<number, number>>>();
  const years = new Set<string>();
  for (const row of rows) {
    if (String(row.status || "") !== "approved") continue;
    const code = String(row.code || "").trim().toUpperCase();
    const year = String(row.month ?? "");
    if (!code || !/^\d{4}$/.test(year)) continue;
    years.add(year);
    const byYear = amounts.get(code) || new Map<string, Map<number, number>>();
    const byMonth = byYear.get(year) || new Map<number, number>();
    for (let month = 1; month <= 12; month++) {
      const raw = row[`t${month}`];
      const value = typeof raw === "number" ? raw : typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
      if (!Number.isFinite(value) || value === 0) continue;
      byMonth.set(month, (byMonth.get(month) || 0) + value);
    }
    byYear.set(year, byMonth);
    amounts.set(code, byYear);
  }
  return { amounts, years };
}

/** Approved budget per catalog code, aligned to the forecast months. Null means the cell stays blank. */
export function approvedAmounts(rows: CashflowBudgetRow[], from: string, count: number): Map<string, Array<number | null>> {
  const { amounts, years } = indexBudgets(rows);
  const slots = cashflowSlots(from, count);
  const out = new Map<string, Array<number | null>>();
  for (const [code, byYear] of amounts) {
    const values = slots.map((slot) => (years.has(slot.year) ? byYear.get(slot.year)?.get(slot.month) ?? null : null));
    if (values.some((value) => value != null)) out.set(code, values);
  }
  return out;
}

function parentOf(row: CashflowCatalogRow): string {
  const parent = String(row.parent_code || "").trim();
  if (parent && parent.toUpperCase() !== row.code.toUpperCase()) return parent;
  if (String(row.fast_code || "").trim()) return row.code;
  return "";
}

function matches(row: CashflowCatalogRow, node: CashflowLayoutNode): boolean {
  const fund = fundKey(row.fund);
  const code = row.code.toUpperCase();
  if (node.match === "parent") return parentOf(row).toUpperCase() === String(node.code || "").toUpperCase() && fundKey(node.fund) === fund;
  if (node.match === "code") return code === String(node.code || "").toUpperCase() && (!node.fund || fundKey(node.fund) === fund);
  if (node.match === "typefund") {
    if (row.kind !== node.kind || fundKey(node.fund) !== fund) return false;
    return !(node.exclude || []).some((item) => item.toUpperCase() === code);
  }
  if (node.match === "refundMaint") return row.kind === "CHI PHÍ" && fundKey(node.fund) === fund && code !== "EMO8" && code !== "EMO9";
  return false;
}

function indexNodes(nodes: CashflowLayoutNode[], into = new Map<string, CashflowLayoutNode>()) {
  for (const node of nodes) {
    into.set(node.id, node);
    if (node.children) indexNodes(node.children, into);
  }
  return into;
}

function evalTree(
  catalog: CashflowCatalogRow[],
  months: CashflowMonth[],
  amountOf: (row: CashflowCatalogRow, monthIndex: number, month: CashflowMonth) => number | null,
  mode: "budget" | "forecast",
) {
  const nodes = indexNodes(CASHFLOW_LAYOUT);
  const values = new Map<string, Array<number | null>>();
  const evalNode = (node: CashflowLayoutNode): Array<number | null> => {
    const known = values.get(node.id);
    if (known) return known;
    let result: Array<number | null>;
    if (node.role === "line") {
      result = months.map((month, index) => {
        if (mode === "budget" && !month.hasBudget) return null;
        let sum = 0;
        let any = false;
        for (const row of catalog) {
          if (!matches(row, node)) continue;
          const value = amountOf(row, index, month);
          if (value == null) continue;
          sum += value;
          any = true;
        }
        if (mode === "forecast") return any ? sum : null;
        return sum;
      });
    } else if (node.role === "calc") {
      const parts = (node.expr || []).map((term) => ({ sign: term.sign, values: evalNode(nodes.get(term.id)!) }));
      result = months.map((_, index) => {
        if (mode === "budget") {
          return parts.some((part) => part.values[index] == null)
            ? null
            : parts.reduce((sum, part) => sum + part.sign * (part.values[index] as number), 0);
        }
        if (parts.every((part) => part.values[index] == null)) return null;
        return parts.reduce((sum, part) => sum + part.sign * (Number(part.values[index]) || 0), 0);
      });
    } else {
      const parts = (node.children || []).map((child) => evalNode(child));
      result = months.map((_, index) => {
        if (mode === "budget") {
          return parts.some((part) => part[index] == null)
            ? null
            : parts.reduce((sum, part) => sum + (part[index] as number), 0);
        }
        if (parts.every((part) => part[index] == null)) return null;
        return parts.reduce((sum, part) => sum + (Number(part[index]) || 0), 0);
      });
    }
    values.set(node.id, result);
    return result;
  };
  CASHFLOW_LAYOUT.forEach(evalNode);
  return values;
}

/**
 * Report from the approved budget, with optional dự kiến loaded from the filled Excel template.
 * A month with no approved budget stays null rather than zero.
 */
export function buildCashflowStatement(
  catalog: CashflowCatalogRow[],
  budgets: CashflowBudgetRow[],
  from: string,
  count: number,
  forecast?: Map<string, Array<number | null>>,
): CashflowStatement {
  const { amounts, years } = indexBudgets(budgets);
  const months: CashflowMonth[] = cashflowSlots(from, count).map((slot) => ({ ...slot, hasBudget: years.has(slot.year) }));
  const budgetValues = evalTree(
    catalog,
    months,
    (row, _index, month) => amounts.get(row.code.toUpperCase())?.get(month.year)?.get(month.month) ?? null,
    "budget",
  );
  const hasForecast = !!(forecast && [...forecast.values()].some((values) => values.some((value) => value != null)));
  const forecastValues = hasForecast
    ? evalTree(catalog, months, (row, index) => {
      const values = forecast!.get(row.code.toUpperCase());
      if (!values) return null;
      const value = values[index];
      return value == null ? null : Number(value);
    }, "forecast")
    : new Map<string, Array<number | null>>();
  const rows: CashflowStatementRow[] = [];
  const walk = (list: CashflowLayoutNode[], depth: number, reference: boolean) => {
    for (const node of list) {
      const memo = reference || node.id === "M";
      const values = budgetValues.get(node.id) || months.map(() => null);
      const forecastRow = hasForecast ? (forecastValues.get(node.id) || months.map(() => null)) : months.map(() => null);
      const variance = months.map((_, index) => {
        if (values[index] == null || forecastRow[index] == null) return null;
        return (values[index] as number) - (forecastRow[index] as number);
      });
      rows.push({
        id: node.id, role: node.role, depth, label: node.label, labelEn: node.labelEn || "", reference: memo,
        values, forecast: forecastRow, variance,
      });
      if (node.children) walk(node.children, depth + 1, memo);
    }
  };
  walk(CASHFLOW_LAYOUT, 0, false);
  return {
    months,
    rows,
    net: budgetValues.get("G") || months.map(() => null),
    netForecast: hasForecast ? (forecastValues.get("G") || months.map(() => null)) : months.map(() => null),
    hasForecast,
  };
}
