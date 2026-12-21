"use client";

export function TotrinhPrintButton({ gaps }: { gaps: number }) {
  return <button type="button" className="tt-print-button" onClick={() => {
    if (gaps && !window.confirm(`Còn ${gaps} chỗ chữ mẫu “[…]” chưa điền. Vẫn in?`)) return;
    window.print();
  }}>In hoặc lưu PDF</button>;
}
