import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Không tìm thấy trang · Demo Property" };

/** QA-10: replaces Next's English 404 (no way back, unreadable in dark mode). */
export default function NotFound() {
  return (
    <main className="page not-found-page">
      <h1>Không tìm thấy trang</h1>
      <p className="lede">Địa chỉ này không có hoặc phân hệ đã đổi tên. Kiểm tra lại đường dẫn hoặc mở từ danh mục.</p>
      <div className="not-found-actions">
        <Link prefetch={false} className="primary" href="/">Về Trang chính</Link>
        <Link prefetch={false} className="secondary" href="/modules">Danh mục phân hệ</Link>
      </div>
    </main>
  );
}
