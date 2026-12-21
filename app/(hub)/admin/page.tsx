import { redirect } from "next/navigation";
import { AdminModules } from "@/components/AdminModules";
import { getSession, isAdmin } from "@/lib/auth";
import { listModules } from "@/lib/store";

export const dynamic = "force-dynamic";
export const metadata = { title: "Cấu hình phân hệ · Demo Property" };

export default async function AdminPage() {
  const user = await getSession();
  if (!user) redirect("/login");
  if (!isAdmin(user)) redirect("/");
  return (
    <main className="page">
      <h1>Cấu hình phân hệ</h1>
      <p className="lede">Mỗi thẻ là một phân hệ. Đổi tên, quyền, hoặc ẩn ngay trên thẻ.</p>
      <AdminModules modules={listModules()} />
    </main>
  );
}
