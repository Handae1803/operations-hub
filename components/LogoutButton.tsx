"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";
import { clearTicketDrafts } from "@/lib/ticket-draft";
import { clearReportDrafts } from "@/lib/report-draft";

export function LogoutButton({ className = "text-link" }: { className?: string }) {
  const router = useRouter();

  async function logout() {
    await fetch("/api/logout", { method: "POST" });
    clearTicketDrafts();
    clearReportDrafts();
    try {
      for (let i = sessionStorage.length - 1; i >= 0; i--) {
        const key = sessionStorage.key(i);
        if(key?.startsWith("ap-onoff-draft-"))sessionStorage.removeItem(key);
        if (key?.startsWith("ap-ticket-filters-") || key?.startsWith("ap-incident-filters-") || (key?.startsWith("ap-task-chat-draft-") || key?.startsWith("ap-task-filters-")) || key?.startsWith("ap-finance-filters-") || key?.startsWith("ap-finance-tab-") || key?.startsWith("ap-debt-month-") || key?.startsWith("demo-property:analysis-draft:v1:") || key?.startsWith("demo-property:capa-draft:v1:")) sessionStorage.removeItem(key);
      }
    } catch {}
    // QA-21: Finance keeps a copy of budget and spending data in localStorage for fast reopening.
    // On shared reception/guard devices it must not outlive the session.
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key?.startsWith("demoPropertyFinanceData")) localStorage.removeItem(key);
      }
    } catch {}
    router.push("/login");
    router.refresh();
  }

  return (
    <button className={className} type="button" aria-label="Đăng xuất" onClick={logout}>
      <Icon name="logout" size={16} />
      <span className="nav-label">Đăng xuất</span>
    </button>
  );
}
