"use client";
// Chọn dự án cho trang Lịch sử hoạt động: "Tất cả dự án" hoặc một dự án. Chỉ đổi địa chỉ trang, không đổi dự án đang làm việc.
import { useRouter } from "next/navigation";
import { Icon } from "@/components/icons";

export function ActivityProjectFilter({ value, projects }: { value: string; projects: { id: string; name: string }[] }) {
  const router = useRouter();
  return (
    <label className="page-project" data-tour="project-picker">
      <span className="page-project-label"><Icon name="building" size={15} />Dự án</span>
      <span className="project-control"><select value={value} aria-label="Lọc theo dự án" onChange={(event) => router.push(event.target.value === "all" ? "/activity" : `/activity?project=${encodeURIComponent(event.target.value)}`)}>
        <option value="all">Tất cả dự án</option>
        {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
      </select></span>
    </label>
  );
}
