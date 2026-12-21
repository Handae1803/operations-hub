export function applyColumnMap(
  raw: unknown[],
  columns: unknown,
  headerRow: unknown,
  headers: readonly string[],
  version: string,
): { aoa: unknown[][] } | { error: string } | null {
  if (columns == null || columns === "") return null;
  if (!columns || typeof columns !== "object" || Array.isArray(columns)) return { error: "Bảng chọn cột không hợp lệ. Chưa ghi dòng nào." };
  const allowed = new Set(headers);
  const entries = Object.entries(columns as Record<string, unknown>);
  if (!entries.length) return { error: "Chọn cột cho các mục cần ghi. Chưa ghi dòng nào." };
  const map = new Map<string, number>();
  const used = new Set<number>();
  for (const [name, index] of entries) {
    if (!allowed.has(name)) return { error: "Mục không có trong mẫu. Chưa ghi dòng nào." };
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || index > 60) return { error: "Cột chọn không hợp lệ. Chưa ghi dòng nào." };
    if (used.has(index)) return { error: "Mỗi cột trong file chỉ gắn một mục. Chưa ghi dòng nào." };
    used.add(index);
    map.set(name, index);
  }
  if (typeof headerRow !== "number" || !Number.isInteger(headerRow) || headerRow < 0 || headerRow >= raw.length) {
    return { error: "Chọn dòng tiêu đề trong file. Chưa ghi dòng nào." };
  }
  const selected = headers.filter((name) => map.has(name));
  const aoa: unknown[][] = Array.from({ length: raw.length }, () => []);
  const header = selected.slice();
  if (headerRow === 0) header.push("template_version", version);
  else aoa[0] = ["template_version", version];
  aoa[headerRow] = header;
  for (let index = headerRow + 1; index < raw.length; index += 1) {
    const row = raw[index];
    if (!Array.isArray(row)) continue;
    aoa[index] = selected.map((name) => row[map.get(name) as number] ?? "");
  }
  return { aoa };
}
