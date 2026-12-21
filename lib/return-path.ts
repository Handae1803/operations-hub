const LABELS: Array<[string, string]> = [
  ["/m/patrol-admin", "Tuần tra"],
  ["/m/patrol-field", "Quét tuần tra"],
  ["/m/finance", "Ngân sách và công nợ"],
  ["/m/tasks", "Giao việc"],
  ["/m/cs-admin", "Chăm sóc cư dân"],
  ["/m/cs-resident", "Cổng cư dân"],
  ["/m/bmb", "Báo cáo tháng"],
  ["/notifications", "Thông báo"],
  ["/activity", "Lịch sử hoạt động"],
];

export function safeReturn(value: string | null | undefined): string {
  if (!value || value.length > 300 || !value.startsWith("/") || value.startsWith("//") || value.includes("\\") || value.includes("\n") || value.includes("\r")) return "";
  if (value.startsWith("/login") || value.startsWith("/api/")) return "";
  try {
    const url = new URL(value, "http://hub.local");
    if (url.origin !== "http://hub.local") return "";
    return `${url.pathname}${url.search}`;
  } catch {
    return "";
  }
}

export function returnLabel(path: string): string {
  return LABELS.find(([prefix]) => path === prefix || path.startsWith(`${prefix}?`) || path.startsWith(`${prefix}/`))?.[1] || "";
}
