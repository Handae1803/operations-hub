import { AccessDenied } from "./permissions";

export function rejectSelfApproval(actorId: string, createdBy: unknown, label: string) {
  if (actorId && String(createdBy || "") === actorId) {
    throw new AccessDenied(`Người lập không tự duyệt ${label}.`);
  }
}

export { bulkApprovalNote } from "./bulk-approval-note";
