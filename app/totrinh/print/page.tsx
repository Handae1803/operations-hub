import { notFound, redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { PROJECTS } from "@/lib/projects";
import { getTotrinh } from "@/lib/totrinh";
import { FORMS, gaps, str } from "@/lib/totrinh-forms";
import { TotrinhDocument, formLabel } from "@/components/TotrinhDocument";
import { TotrinhPrintButton } from "@/components/TotrinhPrintButton";
import "@/app/totrinh.css";

export const dynamic = "force-dynamic";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function generateMetadata({ searchParams }: { searchParams: Promise<{ projectId?: string; id?: string }> }) {
  const user = await getSession();
  const query = await searchParams;
  if (!user || !UUID.test(query.id || "") || !hasPermission(user, query.projectId || "", "totrinh.read")) return { title: "Tờ trình · Demo Property" };
  try { const item = await getTotrinh(user, query.projectId || "", query.id || ""); return { title: (item.refNo || "Tờ trình").replace(/[\\/:*?"<>|]/g, "-") }; }
  catch { return { title: "Tờ trình · Demo Property" }; }
}

export default async function TotrinhPrintPage({ searchParams }: { searchParams: Promise<{ projectId?: string; id?: string }> }) {
  const user = await getSession();
  const query = await searchParams;
  const projectId = query.projectId || "";
  const id = query.id || "";
  if (!user) redirect(`/login?next=${encodeURIComponent(`/totrinh/print?projectId=${projectId}&id=${id}`)}`);
  if (!UUID.test(id) || !hasPermission(user, projectId, "totrinh.read")) notFound();
  let item;
  try { item = await getTotrinh(user, projectId, id); }
  catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/Không tìm thấy/.test(message)) notFound();
    return <main className="tt-print"><p role="alert">Chưa tải được tờ trình. Vui lòng tải lại trang.</p></main>;
  }
  const form = FORMS[item.formCode];
  if (!form) notFound();
  // Chỉ in tờ trình đã được duyệt.
  if (item.status !== "approved") {
    const state = ({ done: "đang chờ duyệt", rejected: "bị trả lại", draft: "còn là bản nháp" } as Record<string, string>)[item.status] || "chưa được duyệt";
    return <main className="tt-print"><div className="tt-print-controls"><a href={`/m/totrinh?id=${encodeURIComponent(id)}`}>← Về tờ trình</a></div><p role="alert" className="tt-print-locked">Tờ trình này {state}. Chỉ in được sau khi người duyệt tài chính duyệt.</p></main>;
  }
  const project = PROJECTS.find(p => p.id === projectId)?.name || projectId;
  const missing = gaps(form, item.data).length;
  // Chân trang như file Word: "Tờ trình số … – Mẫu … – Trang / Page x / y" (Chrome, Edge in được ô lề trang).
  const cssText = (text: string) => `"${text.replace(/[\\"]/g, "\\$&").replace(/</g, "\\3c ").replace(/\n/g, " ")}"`;
  const footer = `@page { @bottom-center { content: ${cssText(`Tờ trình số ${str(item.data, "ref") || "…"} – ${formLabel(form)} – Trang / Page `)} counter(page) " / " counter(pages); font-family: "Times New Roman", serif; font-size: 9.5pt; color: #000; } }
@page tt-landscape { @bottom-center { content: ${cssText(`Tờ trình số ${str(item.data, "ref") || "…"} – ${formLabel(form)} – Trang / Page `)} counter(page) " / " counter(pages); font-family: "Times New Roman", serif; font-size: 9.5pt; } }`;
  return <main className="tt-print">
    <style>{footer}</style>
    <div className="tt-print-controls">
      <a href={`/m/totrinh?id=${encodeURIComponent(id)}`}>← Về tờ trình</a>
      <span>{`Đã duyệt${item.reviewedName ? ` · ${item.reviewedName}` : ""}`}{missing ? ` · còn ${missing} chỗ chữ mẫu chưa điền` : ""}</span>
      <TotrinhPrintButton gaps={missing} />
    </div>
    <p className="tt-print-tip">Trong hộp thoại in, chọn máy in “Lưu dưới dạng PDF” (Save as PDF), khổ A4, tắt “Đầu trang và chân trang” để có file PDF sạch.</p>
    <TotrinhDocument form={form} data={item.data} project={project} />
  </main>;
}
