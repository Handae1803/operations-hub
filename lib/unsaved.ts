"use client";

// UX-03: screens holding work that would be lost register it here, so switching building can ask first.
// Only things not kept elsewhere belong here (drafts already saved per building in sessionStorage do not).

const pending = new Map<string, string>();

/** Mark (label) or clear (null) unsaved work for a screen. */
export function setUnsaved(key: string, label: string | null) {
  if (label) pending.set(key, label);
  else pending.delete(key);
}

/** Ask before discarding unsaved work; true when it is fine to continue. */
export function confirmDiscard(action: string): boolean {
  if (!pending.size || typeof window === "undefined") return true;
  const what = [...new Set(pending.values())].join(", ");
  return window.confirm(`Bạn có ${what} chưa gửi. ${action} sẽ bỏ phần này. Tiếp tục?`);
}
