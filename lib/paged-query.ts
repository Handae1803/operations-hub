type PageResult<T> = {
  data: T[] | null;
  count: number | null;
  error: { message: string } | null;
};

/** Read a bounded, ordered result without silently accepting a truncated Data API page. */
export async function readPages<T>(
  page: (from: number, to: number) => Promise<PageResult<T>>,
  label: string,
  maxRows = 5000,
  pageSize = 500,
): Promise<T[]> {
  const rows: T[] = [];
  let expected: number | null = null;
  for (let from = 0; from < maxRows; from += pageSize) {
    const result = await page(from, from + pageSize - 1);
    if (result.error) throw new Error(`Không đọc được ${label}: ${result.error.message}`);
    if (typeof result.count !== "number") throw new Error(`Không xác định được tổng số ${label}.`);
    if (result.count > maxRows) throw new DataLimitExceeded(`${label} vượt giới hạn ${maxRows} dòng. Cần lọc hoặc chia trang trên giao diện.`);
    if (expected !== null && result.count !== expected) throw new Error(`${label} đã thay đổi trong lúc tải. Vui lòng tải lại.`);
    expected = result.count;
    const chunk = result.data || [];
    const needed = Math.min(pageSize, expected - from);
    if (chunk.length !== needed) throw new Error(`${label} tải chưa đầy đủ. Vui lòng thử lại.`);
    rows.push(...chunk);
    if (rows.length === expected) return rows;
  }
  if (rows.length !== expected) throw new Error(`${label} tải chưa đầy đủ. Vui lòng thử lại.`);
  return rows;
}
import { DataLimitExceeded } from "./data-limit";

