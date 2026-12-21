import type { Ticket } from "./work-shared";

export type TicketSla = { responseHours: number | null; resolutionHours: number | null };

export function parseTicketSla(value: string | undefined): number | null {
  if (!value || !/^\d{1,3}$/.test(value)) return null;
  const hours = Number(value);
  return hours >= 1 && hours <= 720 ? hours : null;
}

export function normalizeTicketSlaInput(response: unknown, resolution: unknown) {
  const responseHours = String(response ?? "").trim();
  const resolutionHours = String(resolution ?? "").trim();
  if ((responseHours && parseTicketSla(responseHours) === null) || (resolutionHours && parseTicketSla(resolutionHours) === null)) {
    throw new Error("Thời hạn cần là số giờ từ 1 đến 720, hoặc để trống.");
  }
  if (responseHours && resolutionHours && Number(resolutionHours) < Number(responseHours)) {
    throw new Error("Hạn xử lý cần bằng hoặc dài hơn hạn phản hồi.");
  }
  return { responseHours, resolutionHours };
}

export function ticketAttention(ticket: Ticket, sla: TicketSla, nowMs: number) {
  const createdMs = Date.parse(ticket.createdAt);
  const firstResponse = ticket.messages.find(message => !message.internal && message.by !== ticket.createdBy);
  const firstResponseMs = firstResponse ? Date.parse(firstResponse.at) : NaN;
  const open = ticket.status !== "done";
  const validDate = Number.isFinite(createdMs);
  return {
    firstResponseAt: Number.isFinite(firstResponseMs) ? firstResponse!.at : null,
    awaitingResponse: open && !firstResponse,
    waitingHours: validDate ? Math.max(0, Math.floor((nowMs - createdMs) / 3_600_000)) : null,
    responseOverdue: open && !firstResponse && validDate && sla.responseHours !== null && nowMs > createdMs + sla.responseHours * 3_600_000,
    resolutionOverdue: open && validDate && sla.resolutionHours !== null && nowMs > createdMs + sla.resolutionHours * 3_600_000,
  };
}
