export const REPORT_SECTIONS = [
  "Tổng quan vận hành",
  "Hành chính",
  "Pháp lý và hồ sơ",
  "An ninh và trật tự",
  "Dịch vụ thuê ngoài",
  "Dịch vụ vệ sinh",
  "Thu gom và xử lý rác",
  "Kiểm soát côn trùng",
  "Chăm sóc cảnh quan",
  "Dịch vụ hồ bơi",
  "Kỹ thuật và năng lượng",
  "Tài chính và quỹ",
  "CSKH và hài lòng",
  "Kế hoạch kỳ tới",
  "Chữ ký",
];

export const ISSUE_TYPES = [
  { code: "ISS_BV_01", label: "Hành lang" },
  { code: "ISS_BV_02", label: "Thang máy" },
  { code: "ISS_BV_03", label: "Hầm xe" },
  { code: "ISS_BV_04", label: "Sảnh" },
  { code: "ISS_BV_05", label: "Cổng" },
  { code: "ISS_BV_06", label: "Camera" },
  { code: "ISS_BV_99", label: "Khác, an ninh" },
  { code: "ISS_VS_01", label: "Sàn" },
  { code: "ISS_VS_02", label: "Thùng rác" },
  { code: "ISS_VS_03", label: "Kính" },
  { code: "ISS_VS_04", label: "Toilet" },
  { code: "ISS_VS_05", label: "Cây xanh" },
  { code: "ISS_VS_99", label: "Khác, vệ sinh" },
  { code: "ISS_CM_01", label: "Hỏng thiết bị" },
];

export type Base = {
  id: string;
  projectId: string;
  createdAt: string;
  createdBy: string;
  createdName: string;
};

export type ReportSection = { id: string; title: string; note: string; done: boolean };

export type Report = Base & {
  month: string;
  status: "draft" | "locked";
  sections: ReportSection[];
  lockedAt?: string;
  snapshot?: { openIssues: number; debtLines: number; budgetLines: number };
};

export type Point = Base & {
  code: string;
  name: string;
  zone: string;
  floor: string;
  active: boolean;
  qrToken: string;
};

export type Scan = Base & {
  pointId: string;
  pointCode: string;
  shift: string;
  businessDate: string;
  submissionId: string;
  note: string;
  photoKey: string;
  scanMethod: "qr" | "manual";
  manualReason: string;
  count?: number;
  /** Số lượt hợp lệ trong dòng gộp của màn hình quản trị. */
  validCount?: number;
  scannedAt?: string;
  flags?: string[];
};

export type FieldIssue = Base & {
  code: string;
  title: string;
  place: string;
  assignee: string;
  due: string;
  status: "open" | "done";
  closedAt?: string;
  pointId?: string;
  severity?: string;
  photoKey?: string;
};

export const ISSUE_SEVERITIES = [
  { code: "thap", label: "Thấp" },
  { code: "trung-binh", label: "Trung bình" },
  { code: "cao", label: "Cao" },
  { code: "khan", label: "Khẩn cấp" },
] as const;

export type PatrolAlert = {
  id: string;
  kind: "missed_round" | "issue";
  title: string;
  businessDate: string;
  shift: string;
  createdAt: string;
  detail: Record<string, unknown>;
};

export type TicketMessage = { at: string; by: string; name: string; text: string; internal: boolean };

export type Ticket = Base & {
  unit: string;
  category: string;
  title: string;
  body: string;
  priority: "thuong" | "cao";
  status: "new" | "doing" | "done";
  assignee: string;
  messages: TicketMessage[];
};

export type Debt = Base & {
  unitCode: string;
  unitName: string;
  feeMonth: string;
  receivable: number | null;
  collected: number | null;
  remaining: number | null;
  detail: string;
  prepaid: boolean;
  removed: boolean;
  source: string;
};

export type DebtMonth = {
  month: string;
  count: number;
  receivable: number | null;
  collected: number | null;
  remaining: number | null;
  opening?: number | null;
  ledgerReceivable?: number | null;
  collectedInMonth?: number | null;
  prepaidApplied?: number | null;
  ledgerRemaining?: number | null;
};

export type Budget = Base & {
  code: string;
  name: string;
  month: string;
  planned: number | null;
  spent: number | null;
  note: string;
  status: "draft" | "approved";
};

export type Proposal = Base & {
  title: string;
  amount: number | null;
  reason: string;
  status: "draft" | "submitted" | "approved" | "rejected";
};

export type Unit = { id: string; projectId: string; code: string; name: string };

export type ShiftRow = Base & {
  code: string;
  name: string;
  startLabel: string;
  endLabel: string;
  note: string;
  roundMinutes?: number | null;
};

export type RouteRow = Base & {
  name: string;
  zone: string;
  note: string;
  pointIds: string[];
};

export type SettingRow = { projectId: string; moduleId: string; key: string; value: string };

export type GroupRow = Base & { moduleId: string; name: string; note: string };

export type Spend = Base & {
  budgetId: string | null;
  name: string;
  month: string;
  amount: number | null;
  note: string;
};

export type OpsLine = Base & { name: string; month: string; note: string };

export type RosterRow = Base & { person: string; groupId: string | null; groupName: string; note: string };

export type TaskNote = { at: string; by: string; name: string; text: string };

export type TaskItem = Base & {
  title: string;
  detail: string;
  assignee: string;
  due: string;
  status: "open" | "doing" | "done" | "cancel";
  comments: TaskNote[];
};

export type HubEvent = {
  id: string;
  projectId: string;
  moduleId: string;
  at: string;
  actorId: string;
  name: string;
  title: string;
  detail: string;
};

export type DeskData = {
  reports: Report[];
  points: Point[];
  scans: Scan[];
  issues: FieldIssue[];
  tickets: Ticket[];
  debts: Debt[];
  debtMonths: DebtMonth[];
  debtMonth: string;
  budgets: Budget[];
  proposals: Proposal[];
  tasks: TaskItem[];
  units: Unit[];
  shifts: ShiftRow[];
  routes: RouteRow[];
  settings: SettingRow[];
  groups: GroupRow[];
  spends: Spend[];
  ops: OpsLine[];
  roster: RosterRow[];
  scanTotal: number;
  scanDate: string;
};

export function parseMoney(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  let body = raw.replace(/\s/g, "");
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(body)) body = body.replace(/\./g, "").replace(",", ".");
  else if (body.includes(",") && !body.includes(".")) body = body.replace(",", ".");
  const number = Number(body);
  if (!Number.isFinite(number)) return null;
  return number;
}
