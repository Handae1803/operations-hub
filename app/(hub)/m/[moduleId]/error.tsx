"use client";

import Link from "next/link";

export default function ModuleError({ reset }: { reset: () => void }) {
  return (
    <main className="page">
      <section className="empty-state">
        <h1>Chưa tải được phân hệ</h1>
        <p>Kiểm tra kết nối rồi thử lại.</p>
        <button type="button" className="primary" onClick={reset}>Thử lại</button>
        <Link href="/">Về Trang chính</Link>
      </section>
    </main>
  );
}
