import { translate } from "./i18n";

/** A small local index: searching stays available even if the UI dictionary is offline. */
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLocaleLowerCase("vi").trim().replace(/\s+/g, " ");
}

const ALIASES: Record<string, string> = {
  finance: "finance accounting budget receivables debt collection công nợ ngân sách tài chính phiếu chi chi tiêu đề nghị chi khóa kỳ tờ trình thu phí mã căn 회계 예산 미수금 재무 수납",
  totrinh: "tờ trình to trinh memo proposal request approval mẫu 01a 01b 02 quỹ vận hành quỹ bảo trì khai thác sở hữu chung pdf 품의서",
  tasks: "tasks assignment chat conversation giao việc công việc hội thoại 업무 배정 작업 대화",
  incidents: "incident report safety sự cố tai nạn mẫu 01 capa 사고 보고 안전",
  onoff: "on off equipment lighting schedule thiết bị chiếu sáng lịch vận hành 설비 조명 운영 일정",
  bmb: "monthly report operations báo cáo tháng vận hành 월간 보고서 운영",
  "patrol-admin": "patrol routes QR tuần tra tuyến tem qr in tem điểm ca trực 순찰 경로",
  "patrol-field": "patrol scan QR field quét điểm hiện trường 현장 스캔 순찰",
  "cs-admin": "resident care service requests CSKH cư dân yêu cầu phiếu mã căn khiếu nại 입주민 지원 요청",
  "cs-resident": "resident portal requests cổng cư dân 입주민 포털 요청",
};
export function moduleSearchAliases(id: string): string { return ALIASES[id] || ""; }

/** Call only on entries already filtered by the account's access rights. */
export function matchesModuleSearch(query: string, values: Array<string | undefined>): boolean {
  const terms = normalizeSearch(query).split(" ").filter(Boolean);
  if (!terms.length) return true;
  const document = normalizeSearch(values.filter((value): value is string => typeof value === "string").flatMap(value => [value, translate("en", value), translate("ko", value)]).join(" "));
  return terms.every(term => document.includes(term));
}
