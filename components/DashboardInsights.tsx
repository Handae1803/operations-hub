"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon, type IconName } from "./icons";
import type { DashboardInsights as Summary } from "@/lib/dashboard-insights";

type Card = { label: string; value: string; detail: string; href: string; moduleId: string; icon: IconName; tone?: "urgent" | "watch" };
type Signal = { title: string; detail: string; href: string; moduleId: string; tone: "urgent" | "watch" | "info" };
const integer = (value: number) => new Intl.NumberFormat("vi-VN").format(value);
const money = (value: number | null) => value === null ? "Chưa đủ dữ liệu" : value >= 1e9 ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value / 1e9)} tỷ ₫` : value >= 1e6 ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value / 1e6)} triệu ₫` : `${integer(Math.round(value))} ₫`;
const shortMoney = (value: number | null) => value === null ? "—" : value >= 1e9 ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value / 1e9)} tỷ` : value >= 1e6 ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(value / 1e6)} tr` : value >= 1e3 ? `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 }).format(value / 1e3)} nghìn` : integer(Math.round(value));
const countText = (value: number | null) => value === null ? "—" : integer(value);

export function DashboardInsights({ data, projectName, onVisit }: { data: Summary; projectName: string; onVisit?: (id: string) => void }) {
  const router = useRouter();
  const [refreshing, startRefresh] = useTransition();
  const [showAll, setShowAll] = useState(false);
  const cards: Card[] = [];
  const signals: Signal[] = [];
  if (data.tasks) {
    const task = data.tasks;
    cards.push({ label: `Công việc · ${task.scope}`, value: countText(task.open), detail: task.soon > 0 ? `${task.soon} sắp đến hạn` : "Việc đang mở", href: "/m/tasks?board=open", moduleId: "tasks", icon: "check", tone: task.overdue ? "urgent" : task.soon ? "watch" : undefined });
    const firstDue = task.top.find(item => item.kind === "overdue") || task.top.find(item => item.kind === "soon");
    if (task.overdue) signals.push({ title: `${task.overdue} công việc trễ hạn`, detail: firstDue ? `${firstDue.title} · trễ ${firstDue.days} ngày · ${firstDue.assignee || "chưa giao"}` : "Xem danh sách công việc trễ hạn.", href: "/m/tasks?board=late", moduleId: "tasks", tone: "urgent" });
    else if (task.soon) signals.push({ title: `${task.soon} công việc sắp đến hạn`, detail: firstDue ? `${firstDue.title} · ${firstDue.days === 0 ? "đến hạn hôm nay" : `còn ${firstDue.days} ngày`} · ${firstDue.assignee || "chưa giao"}` : "Xem người phụ trách và xử lý trước khi quá hạn.", href: firstDue ? `/m/tasks?task=${encodeURIComponent(firstDue.id)}` : "/notifications", moduleId: "tasks", tone: "watch" });
  }
  if (data.incidents) {
    const item = data.incidents;
    cards.push({ label: "Báo cáo sự cố · chờ duyệt", value: countText(item.pending), detail: item.pending === null && item.returned === null && item.capaOverdue === null ? "Chưa tải được số liệu" : `${countText(item.returned)} cần sửa · ${countText(item.capaOverdue)} CAPA quá hạn`, href: "/m/incidents?status=pending", moduleId: "incidents", icon: "shield", tone: (item.capaOverdue || 0) > 0 ? "urgent" : (item.pending || 0) > 0 || (item.returned || 0) > 0 ? "watch" : undefined });
    if ((item.capaOverdue || 0) > 0) signals.push({ title: `${item.capaOverdue} hành động CAPA quá hạn`, detail: item.capaOverdueTop ? `Mở ${item.capaOverdueTop.reportNo} · ${item.capaOverdueTop.title}` : "Mở danh sách hồ sơ có CAPA quá hạn.", href: item.capaOverdueTop ? `/m/incidents?attention=capa-overdue&id=${encodeURIComponent(item.capaOverdueTop.id)}` : "/m/incidents?attention=capa-overdue", moduleId: "incidents", tone: "urgent" });
    if ((item.returned || 0) > 0) signals.push({ title: `${item.returned} Mẫu 01 cần chỉnh sửa`, detail: item.returnedTop ? `Mở ${item.returnedTop.reportNo} · ${item.returnedTop.title}` : "Đọc lý do trả lại trước khi gửi duyệt lần nữa.", href: item.returnedTop ? `/m/incidents?status=changes_requested&id=${encodeURIComponent(item.returnedTop.id)}` : "/m/incidents?status=changes_requested", moduleId: "incidents", tone: "watch" });
    if ((item.pending || 0) > 0) signals.push({ title: `${item.pending} Mẫu 01 đang chờ duyệt`, detail: item.pendingTop ? `Mở ${item.pendingTop.reportNo} · ${item.pendingTop.title}` : "Theo dõi hàng chờ duyệt theo dự án.", href: item.pendingTop ? `/m/incidents?status=pending&id=${encodeURIComponent(item.pendingTop.id)}` : "/m/incidents?status=pending", moduleId: "incidents", tone: "watch" });
  }
  if (data.tickets) {
    cards.push({ label: `Yêu cầu cư dân · ${data.tickets.scope.toLowerCase()}`, value: countText(data.tickets.open), detail: `${countText(data.tickets.high)} ưu tiên cao chưa xong`, href: data.tickets.moduleId === "cs-admin" ? "/m/cs-admin?status=open" : "/m/cs-resident", moduleId: data.tickets.moduleId, icon: "users", tone: (data.tickets.high || 0) > 0 ? "urgent" : undefined });
    if ((data.tickets.high || 0) > 0) signals.push({ title: `${data.tickets.high} yêu cầu cư dân ưu tiên cao`, detail: data.tickets.scope === "Của tôi" ? "Theo dõi phản hồi cho yêu cầu của bạn." : "Kiểm tra người phụ trách và trạng thái xử lý.", href: data.tickets.moduleId === "cs-admin" ? "/m/cs-admin?status=open&priority=cao" : "/m/cs-resident", moduleId: data.tickets.moduleId, tone: "urgent" });
  }
  if (data.field) {
    const fieldHref = data.field.moduleId === "patrol-admin" ? "/m/patrol-admin?tab=ton" : "/m/patrol-field?tab=phieu";
    cards.push({ label: `Tồn đọng hiện trường · ${data.field.scope.toLowerCase()}`, value: countText(data.field.open), detail: `${countText(data.field.overdue)} phiếu trễ hạn`, href: fieldHref, moduleId: data.field.moduleId, icon: "qr", tone: (data.field.overdue || 0) > 0 ? "urgent" : undefined });
    if ((data.field.alerts || 0) > 0) signals.push({ title: `${data.field.alerts} cảnh báo tuần tra chưa xem`, detail: "Vòng tuần tra thiếu điểm hoặc sự cố mức cao vừa báo từ hiện trường.", href: "/m/patrol-admin", moduleId: "patrol-admin", tone: "urgent" });
    if ((data.field.overdue || 0) > 0) signals.push({ title: `${data.field.overdue} phiếu hiện trường trễ hạn`, detail: "Ưu tiên kiểm tra các phiếu đang mở đã qua hạn.", href: fieldHref, moduleId: data.field.moduleId, tone: "urgent" });
  }
  if (data.financeAvailable) {
    cards.push({ label: `Còn phải thu · ${data.finance?.year || "năm nay"}`, value: data.finance ? money(data.finance.remaining) : "—", detail: data.finance?.receivable != null && data.finance.collected != null && data.finance.receivable > 0 ? `Đã thu ${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(data.finance.collected / data.finance.receivable * 100)}% số phải thu` : "Chưa đủ dữ liệu để tính tỷ lệ thu", href: "/m/finance?tab=tab-debt", moduleId: "finance", icon: "wallet", tone: data.finance?.aged ? "watch" : undefined });
    if (data.finance?.aged && data.finance.aged > 0) signals.push({ title: `${money(data.finance.aged)} công nợ trên 6 tháng`, detail: "Xem nhóm tuổi nợ và kế hoạch thu hồi trong phân hệ Tài chính.", href: "/m/finance?tab=tab-debt", moduleId: "finance", tone: "watch" });
    if (data.finance?.latestMonth && data.finance.previousRemaining != null && data.finance.latestRemaining != null && data.finance.latestRemaining > data.finance.previousRemaining) signals.push({ title: `Công nợ kỳ ${data.finance.latestMonth.slice(5)}/${data.finance.latestMonth.slice(0, 4)} tăng`, detail: `${money(data.finance.latestRemaining)} so với ${money(data.finance.previousRemaining)} ở kỳ có dữ liệu trước đó.`, href: "/m/finance?tab=tab-debt", moduleId: "finance", tone: "info" });
  }
  if (data.reportAvailable) {
    const reportHref = data.report?.month ? `/m/bmb?month=${encodeURIComponent(data.report.month)}` : "/m/bmb";
    cards.push({ label: "Báo cáo vận hành", value: data.report ? (data.report.status === "locked" ? "Đã khóa" : "Đang lập") : data.reportLoadFailed ? "—" : "Chưa có kỳ", detail: data.report ? `${data.report.month} · ${data.report.total !== null ? `${data.report.done}/${data.report.total} mục hoàn thành` : "chưa tải được tiến độ"}` : data.reportLoadFailed ? "Chưa tải được kỳ báo cáo" : "Mở kỳ báo cáo để bắt đầu", href: reportHref, moduleId: "bmb", icon: "chart", tone: data.report?.status === "draft" ? "watch" : undefined });
    if (data.report?.status === "draft") signals.push({ title: `Báo cáo ${data.report.month} chưa khóa`, detail: data.report.total !== null && data.report.done !== null ? `${data.report.total - data.report.done} mục chưa hoàn thành.` : "Mở kỳ để kiểm tra nội dung còn thiếu.", href: reportHref, moduleId: "bmb", tone: "info" });
  }
  const ordered = [...signals.filter(item => item.tone === "urgent"), ...signals.filter(item => item.tone === "watch"), ...signals.filter(item => item.tone === "info")];
  const visibleSignals = showAll ? ordered : ordered.slice(0, 3);
  const partial = [data.incidents?.pending, data.incidents?.returned, data.incidents?.capaOverdue, data.tickets?.open, data.tickets?.high, data.field?.open, data.field?.overdue].some(value => value === null) || (data.financeAvailable && !data.finance) || data.reportLoadFailed || (data.report !== null && data.report.total === null);
  const workTotal = data.tasks ? Math.max(0, data.tasks.total - data.tasks.cancel) : 0;
  const workPercent = workTotal && data.tasks ? Math.round(data.tasks.done / workTotal * 100) : 0;
  const trend = data.finance?.trend.filter(item => item.remaining !== null) || [];
  const trendMax = Math.max(1, ...trend.map(item => item.remaining || 0));
  const debtCurrent = trend.at(-1);
  const debtPrevious = trend.at(-2);
  const debtDelta = debtCurrent && debtPrevious ? (debtCurrent.remaining || 0) - (debtPrevious.remaining || 0) : null;
  const debtPercent = debtDelta !== null && debtPrevious?.remaining ? Math.abs(debtDelta) / debtPrevious.remaining * 100 : null;
  const periodName = (month: string) => `${month.slice(5)}/${month.slice(0, 4)}`;
  return <section className="dashboard-insights" aria-labelledby="insights-title">
    <div className="insights-head"><h2 id="insights-title">Tình hình hôm nay</h2><span className="insights-updated">Cập nhật {new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" }).format(new Date(data.readAt))} · theo quyền của bạn</span><button type="button" className="insights-refresh" disabled={refreshing} onClick={() => startRefresh(() => router.refresh())} aria-label="Làm mới số liệu tổng quan">{refreshing ? "Đang cập nhật…" : "Làm mới"}</button></div>
    {cards.length ? <div className="insight-signal-panel"><div className="section-heading"><h2>Cần xử lý và theo dõi</h2><span>{ordered.length ? `${ordered.length} nhóm việc` : partial ? "Một số nguồn chưa tải được" : "Chưa có cảnh báo từ dữ liệu đang hiển thị"}</span></div>{partial ? <p className="insight-partial" role="status">Một số số liệu chưa tải được; các cảnh báo bên dưới có thể chưa đầy đủ. Hãy thử làm mới.</p> : null}{ordered.length ? <><div className="insight-signals">{visibleSignals.map((item, index) => <Link prefetch={false} key={`${item.title}-${index}`} href={item.href} onClick={() => onVisit?.(item.moduleId)} className={`insight-signal tone-${item.tone}`}><span className="insight-signal-mark" /><span><strong>{item.title}</strong><small>{item.detail}</small></span><Icon name="arrow" size={16} /></Link>)}</div>{ordered.length > 3 && <button type="button" className="text-button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>{showAll ? "Thu gọn" : `Xem thêm ${ordered.length - 3} nhóm việc`}</button>}</> : <p className="insight-empty">{partial ? "Chưa thể kết luận vì một số nguồn chưa tải được." : "Hiện chưa có việc trễ hạn, hồ sơ chờ duyệt hoặc cảnh báo từ các phân hệ bạn được xem. Các mục chưa có dữ liệu sẽ được cập nhật khi bắt đầu sử dụng."}</p>}</div> : <div className="insight-signal-panel"><p className="insight-empty">Chưa có số liệu tổng hợp cho quyền hiện tại. <Link href="/modules">Mở danh mục phân hệ</Link> để bắt đầu ghi nhận công việc.</p></div>}
    <div className="insight-metrics">{cards.map(card => <Link prefetch={false} key={card.label} href={card.href} onClick={() => onVisit?.(card.moduleId)} className={`insight-metric${card.tone ? ` tone-${card.tone}` : ""}`}><span className="insight-metric-top"><span className="insight-metric-icon"><Icon name={card.icon} size={18} /></span><Icon name="arrow" size={15} /></span><span className="insight-metric-label">{card.label}</span><strong>{card.value}</strong><small>{card.detail}</small></Link>)}</div>
    {workTotal > 0 || trend.length >= 2 ? <div className="insight-breakdown">
      {workTotal > 0 && data.tasks ? <div className="insight-breakdown-card"><div className="section-heading"><h2>Tiến độ công việc</h2><span>{data.tasks.scope}</span></div><strong>{workPercent}% hoàn thành</strong><div className="insight-progress" role="progressbar" aria-label="Tỷ lệ công việc hoàn thành, không tính việc đã hủy" aria-valuemin={0} aria-valuemax={100} aria-valuenow={workPercent}><span style={{ width: `${workPercent}%` }} /></div><p>{integer(data.tasks.done)} đã xong · {integer(data.tasks.open)} đang mở · {integer(workTotal)} việc, không tính <span className="keep-words">đã hủy</span></p></div> : null}
      {trend.length >= 2 ? <div className="insight-breakdown-card"><div className="section-heading"><h2>Công nợ theo kỳ</h2><span>{data.finance?.year}</span></div>{debtDelta !== null && debtCurrent && debtPrevious ? <div className={`insight-period-change ${debtDelta > 0 ? "is-up" : debtDelta < 0 ? "is-down" : "is-flat"}`}><strong>{debtDelta > 0 ? "Tăng" : debtDelta < 0 ? "Giảm" : "Không đổi"} {money(Math.abs(debtDelta))}{debtPercent !== null ? ` (${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(debtPercent)}%)` : ""}</strong><span>Kỳ {periodName(debtCurrent.month)} so với {periodName(debtPrevious.month)}{debtPercent === null && debtPrevious.remaining === 0 ? " · kỳ trước bằng 0 nên không tính tỷ lệ" : ""}</span></div> : null}<div className="insight-trend" aria-label="Công nợ theo từng kỳ">{trend.map(item => <div className="insight-trend-column" key={item.month} title={`${item.month}: ${money(item.remaining)}`}><small className="insight-trend-month">{item.month.slice(5)}</small><div className="insight-trend-track"><span style={{ ["--bar" as string]: `${Math.max(4, (item.remaining || 0) / trendMax * 100)}%` }} /></div><small className="insight-trend-value">{shortMoney(item.remaining)}</small></div>)}</div><p>Số là đồng, viết tắt “tr” = triệu. Mỗi tháng phí một số, không cộng dồn.</p></div> : null}
    </div> : null}
  </section>;
}
