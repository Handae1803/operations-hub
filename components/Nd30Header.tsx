// Thể thức văn bản theo Nghị định 30/2020/NĐ-CP cho các bản in trong Hub.
// Cùng quy cách với bộ định dạng public/m3/nd30.js dùng cho phân hệ Tài chính.
export const ND30_PARENT = "CÔNG TY DEMO PROPERTY PROPERTY MANAGEMENT";
export const ND30_UNIT_PREFIX = "BAN QUẢN LÝ TÒA NHÀ";

const pad = (n: number) => String(n).padStart(2, "0");

/** "Hà Nội, ngày 05 tháng 01 năm 2026" — ngày < 10 và tháng 1, 2 có số 0 phía trước. */
export function nd30DateLine(date: Date, place = "………") {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", day: "numeric", month: "numeric", year: "numeric" }).formatToParts(date);
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value || 0);
  const month = get("month");
  return `${place}, ngày ${pad(get("day"))} tháng ${month <= 2 ? pad(month) : month} năm ${get("year")}`;
}

export function Nd30Header({ project, no, date }: { project: string; no?: string; date: Date }) {
  return (
    <table className="nd30-head">
      <tbody>
        <tr>
          <td className="l">
            <div className="nd30-parent">{ND30_PARENT}</div>
            <div className="nd30-org">{`${ND30_UNIT_PREFIX} ${project}`.toUpperCase()}</div>
            <div className="nd30-rule" />
            {no ? <div className="nd30-no">Số: {no}</div> : null}
          </td>
          <td className="r">
            <div className="nd30-nation">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div className="nd30-motto">Độc lập - Tự do - Hạnh phúc</div>
            <div className="nd30-date">{nd30DateLine(date)}</div>
          </td>
        </tr>
      </tbody>
    </table>
  );
}

export function Nd30Title({ type, summary, note }: { type: string; summary: string; note?: string }) {
  return (
    <header className="nd30-title">
      <div className="nd30-type">{type}</div>
      <div className="nd30-summary">{summary}</div>
      <div className="nd30-summary-rule" />
      {note ? <p className="nd30-title-note">{note}</p> : null}
    </header>
  );
}
