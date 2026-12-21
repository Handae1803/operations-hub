// Bản tờ trình theo đúng bố cục mẫu Word (Times New Roman 11pt, song ngữ, phần tiếng Anh nghiêng màu #1F6E8C,
// tiêu đề mục nền #D9E2F3, chữ mẫu "[…]" chưa điền in màu xám). Không dùng hook: chạy cả trong trang in và khung xem trước.
import type { ReactNode } from "react";
import {
  arrange, blockKey, budgetCalc, compareText, fillTokens, fmt, grid3Calc, holds, isHidden, list, money, resolveLinks, revenueCalc, str,
  type Block, type Col, type Field, type FormDef, type Opt, type Row, type Section, type TotrinhData,
} from "@/lib/totrinh-forms";

type Props = { form: FormDef; data: TotrinhData; project: string };
type Ctx = { data: TotrinhData; project: string };
const box = (on: boolean) => (on ? "☒" : "☐");

/** "_chữ_" → tiếng Anh nghiêng xanh; "[…]" → chữ mẫu màu xám. */
export function Rich({ text }: { text: string }): ReactNode {
  const parts = text.split(/(_[^_\n]+_|\[[^\]\n]*\])/g);
  return <>{parts.map((part, i) => {
    if (!part) return null;
    if (/^_[^_\n]+_$/.test(part)) return <em key={i} className="tt-en">{part.slice(1, -1)}</em>;
    if (/^\[[^\]\n]*\]$/.test(part)) return <span key={i} className="tt-ph">{part}</span>;
    return <span key={i}>{part}</span>;
  })}</>;
}
function vnDate(value: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : value || "[dd/mm/yyyy]";
}
const PLAIN_LINE = /^(Lý do \/|Ban Quản lý (kiến nghị|đã thu thập)|Kính đề nghị|Kết luận)/;
function Lines({ text, plain, ctx }: { text: string; plain?: boolean; ctx: Ctx }) {
  // data-line giữ số thứ tự dòng gốc (kể cả dòng trống) để khớp với dòng ở form điền.
  const rows = (text || "").split("\n").map((line, i) => ({ line: line.trimEnd(), i })).filter(row => row.line.trim());
  if (!rows.length) return <p className="tt-ph" data-line={0}>[…]</p>;
  return <>{rows.map(({ line, i }) => {
    const t = fillTokens(line, ctx.data, ctx.project);
    if (plain) return <p key={i} data-line={i}><Rich text={t} /></p>;
    if (/^\d+\.\d+\.\s/.test(t)) return <p key={i} data-line={i} className="tt-num"><Rich text={t} /></p>;
    if (PLAIN_LINE.test(t)) return <p key={i} data-line={i}><Rich text={t} /></p>;
    return <p key={i} data-line={i} className="tt-dash"><Rich text={t} /></p>;
  })}</>;
}
function Head({ vi, en }: { vi?: string; en?: string }) {
  if (!vi) return null;
  return <h4>{vi}{en ? <> / <em className="tt-en">{en}</em></> : null}:</h4>;
}
function OptText({ o, ctx, stack, enLine }: { o: Opt; ctx: Ctx; stack?: boolean; enLine?: boolean }) {
  const vi = fillTokens(o.vi, ctx.data, ctx.project);
  const en = o.en ? fillTokens(o.en, ctx.data, ctx.project) : "";
  if (enLine && en) return <><Rich text={vi} /> /<span className="tt-stack-en"><em className="tt-en">{en}</em></span></>;
  if (stack) return <><b><Rich text={vi} /></b>{en ? <span className="tt-stack-en"><em className="tt-en">{en}</em></span> : null}</>;
  return <><Rich text={vi} />{en ? <> / <em className="tt-en">{en}</em></> : null}</>;
}

// ---------- ô dữ liệu ----------
function Choices({ field, ctx, body }: { field: Extract<Field, { opts: Opt[] }>; ctx: Ctx; body?: boolean }) {
  const values = field.kind === "radio" ? [str(ctx.data, field.key)] : list(ctx.data, field.key);
  const other = str(ctx.data, `${field.key}.other`);
  const items: ReactNode[] = field.opts.map(o => <><span className="tt-box">{box(values.includes(o.v))}</span> <OptText o={o} ctx={ctx} stack={field.stack} enLine={field.enLine && !body} /></>);
  if (field.kind === "checks") for (const extra of list(ctx.data, `${field.key}.extra`)) items.push(<><span className="tt-box">{box(true)}</span> {extra}</>);
  if (field.other) items.push(<><span className="tt-box">{box(Boolean(other))}</span> <Rich text={field.other} />: {other || "……………………………"}</>);
  if (body) return <>{field.label ? <p><Rich text={field.label} />:</p> : null}{items.map((item, i) => <p key={i} className="tt-dash">{item}</p>)}</>;
  if (field.stack || field.enLine) return <>{items.map((item, i) => <p key={i}>{item}</p>)}</>;
  const lengths = [...field.opts.map(o => o.vi.length + (o.en ? o.en.length + 3 : 0)), ...(field.kind === "checks" ? list(ctx.data, `${field.key}.extra`).map(item => item.length) : []), field.other ? 30 : 0];
  const out: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = () => { if (run.length) { out.push(<p key={out.length}>{run}</p>); run = []; } };
  items.forEach((item, i) => {
    if (lengths[i] > 60) { flush(); out.push(<p key={out.length}>{item}</p>); }
    else run.push(<span key={i} className="tt-inline">{item}</span>);
  });
  flush();
  return <>{out}</>;
}

function FieldView({ field, ctx }: { field: Field; ctx: Ctx }): ReactNode {
  const { data, project } = ctx;
  if (field.kind === "static") {
    const text = fillTokens(field.vi, data, project);
    return <>{field.bold ? <p><b><Rich text={text} /></b></p> : <p><Rich text={text} /></p>}{field.en ? <p><em className="tt-en">{fillTokens(field.en, data, project)}</em></p> : null}</>;
  }
  if (field.kind === "radio" || field.kind === "checks") return <Choices field={field} ctx={ctx} />;
  if ("print" in field && field.print === "hide") return null;
  const raw = str(data, field.key);
  const label = field.label && !(field.key === "h.amount" && !("print" in field && field.print === "inline")) ? <><Rich text={field.label} />: </> : null;
  if (field.kind === "date") return <p>{label}<Rich text={vnDate(raw)} /></p>;
  if (field.kind === "money") {
    const n = money(raw);
    const unit = field.key === "h.amount" ? str(data, "h.amountUnit") : "";
    const value = <><b>{n == null ? <span className="tt-ph">[……………………]</span> : fmt(n)} VNĐ</b>{unit ? <> <Rich text={unit} /></> : null}</>;
    if ("print" in field && field.print === "inline") return <span className="tt-inline">{label}{value}</span>;
    return <p>{label}{value}</p>;
  }
  if (field.kind === "long") return <Lines text={raw} plain ctx={ctx} />;
  const text = <Rich text={fillTokens(raw, data, project) || "[…]"} />;
  if (field.key === "h.name") return <p>{label}<b>{text}</b></p>;
  return <p>{label}{text}</p>;
}
function Items({ items, ctx }: { items: Field[]; ctx: Ctx }) {
  const out: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = () => { if (run.length) { out.push(<p key={`r${out.length}`}>{run}</p>); run = []; } };
  items.forEach((item, i) => {
    const k = "key" in item ? item.key : undefined;
    if ("print" in item && item.print === "inline") run.push(<span key={i} data-k={k}><FieldView field={item} ctx={ctx} /></span>);
    else { flush(); out.push(k ? <div key={i} data-k={k}><FieldView field={item} ctx={ctx} /></div> : <FieldView key={i} field={item} ctx={ctx} />); }
  });
  flush();
  return <>{out}</>;
}
function Label({ vi, en }: { vi: string; en?: string }) {
  return <th><strong>{vi}</strong>{en ? <em className="tt-en">{en}</em> : null}</th>;
}
function KvRows({ rows, ctx }: { rows: Row[]; ctx: Ctx }) {
  return <table className="tt-kv"><tbody>{rows.map((row, i) => <tr key={i}><Label vi={row.vi} en={row.en} /><td><Items items={row.items} ctx={ctx} /></td></tr>)}</tbody></table>;
}

// ---------- bảng ----------
function Th({ vi, en }: { vi: string; en?: string }) { return <th>{vi}{en ? <em className="tt-en">{en}</em> : null}</th>; }
function Cell({ value, money: isMoney }: { value: string; money?: boolean }) {
  const n = isMoney ? money(value) : null;
  return <td className={isMoney ? "r" : undefined}>{n != null ? fmt(n) : <Rich text={value || ""} />}</td>;
}
const cell = (value: number | null) => (value == null ? "" : fmt(value));
function GridRow({ code, vi, en, value, note, k }: { code: string; vi: string; en: string; value: string; note: string; k?: string }) {
  return <tr data-k={k}><td className="c b">{code}</td><td><b>{vi}</b><em className="tt-en tt-sub">{en}</em></td><td className="r">{value}</td><td><Rich text={note} /></td></tr>;
}

function BlockView({ block, ctx, section }: { block: Block; ctx: Ctx; section: Section }): ReactNode {
  const { data } = ctx;
  if (block.noPrint || !holds(data, block.when)) return null;
  switch (block.t) {
    case "heading": return <Head vi={block.vi} en={block.en} />;
    case "text": return <p className="tt-lead">{fillTokens(block.vi, data, ctx.project)}</p>;
    case "para": return <div className="tt-para"><Head vi={block.vi} en={block.en} /><Lines text={str(data, block.key)} plain={block.plain} ctx={ctx} /></div>;
    case "rows": return <KvRows rows={block.rows} ctx={ctx} />;
    case "field": return <div className="tt-para"><Head vi={block.vi} en={block.en} />{block.field.kind === "radio" || block.field.kind === "checks" ? <Choices field={block.field} ctx={ctx} body /> : <FieldView field={block.field} ctx={ctx} />}</div>;
    case "table": {
      const rows = data.t[block.key] || [];
      const numbered = block.key === "sched" || (section.id === "pl01" && !block.labels);
      const body = block.labels ? block.labels.map((label, i) => [label, ...(rows[i] || [])]) : rows;
      const grouped = block.groups ? block.cols.length - block.groups.reduce((total, g) => total + g.span, 0) : 0;
      const head = block.groups
        ? <><tr>{numbered ? <th rowSpan={2}>STT<em className="tt-en">No.</em></th> : null}{block.cols.slice(0, grouped).map((col, i) => <th key={i} rowSpan={2}>{col.vi}{col.en ? <em className="tt-en">{col.en}</em> : null}</th>)}{block.groups.map((g, i) => <th key={`g${i}`} colSpan={g.span}>{g.vi}{g.en ? <em className="tt-en">{g.en}</em> : null}</th>)}</tr>
          <tr>{block.cols.slice(grouped).map((col, i) => <Th key={i} vi={col.vi} en={col.en} />)}</tr></>
        : <tr>{numbered ? <Th vi="STT" en="No." /> : null}{block.cols.map((col: Col, i) => <Th key={i} vi={col.vi} en={col.en} />)}</tr>;
      let totals: ReactNode = null;
      if (block.groups && block.sums) {
        const vat = money(data.v["g.vat"]) ?? 10;
        const a = money(data.v["b.a"]);
        const sums = block.sums.map(col => ({ sum: rows.reduce((total, row) => total + (money(row[col]) || 0), 0), used: rows.some(row => money(row[col]) != null) }));
        const lead = (numbered ? 1 : 0) + grouped;
        const line = (label: ReactNode, value: (sum: number) => string, className?: string) => <tr className={className}><td colSpan={lead}>{label}</td>{block.groups!.map((g, i) => <td key={i} colSpan={g.span} className="r">{sums[i]?.used ? value(sums[i].sum) : ""}</td>)}</tr>;
        totals = <>{line(<b>Cộng trước VAT</b>, fmt)}{line(`Thuế VAT [${vat}%]`, s => fmt(s * vat / 100))}{line(<b>TỔNG CỘNG (đã bao gồm VAT)</b>, s => fmt(s * (1 + vat / 100)), "tt-total")}
          {line("So với ngân sách / hạn mức được duyệt; phần hạn mức còn lại (nếu chia giai đoạn)", s => compareText(s, a))}</>;
      }
      return <div className="tt-para"><Head vi={block.vi} en={block.en} />
        <table className={block.labels ? "tt-grid tt-crit" : "tt-grid"}><thead>{head}</thead>
          <tbody>{body.map((row, i) => {
            const conclusion = Boolean(block.labels) && /^KẾT LUẬN/.test(row[0]);
            return <tr key={i} data-row={i} className={conclusion ? "tt-conclusion" : undefined}>{numbered ? <td className="c">{i + 1}</td> : null}
              {block.cols.map((col, j) => block.labels && j === 0 ? <td key={j} className="b">{row[0]}</td> : <Cell key={j} value={row[j] || ""} money={col.kind === "money"} />)}</tr>;
          })}{totals}</tbody></table>
        {block.note ? <p className="tt-note">({block.note})</p> : null}</div>;
    }
    case "quotes": {
      const a = money(data.v["b.a"]);
      return <table className="tt-grid"><thead><tr><Th vi="STT" en="No." /><Th vi="Đơn vị cung cấp" en="Provider" /><Th vi="Giá trị / tháng hoặc giá trị gói (chưa VAT)" en="Monthly value or package value (excl. VAT)" /><Th vi={`So với ngân sách (a) = ${a == null ? "[… VNĐ]" : `${fmt(a)} VNĐ`}`} en="vs. budget (a)" /><Th vi="Đánh giá chính" en="Key assessment" /></tr></thead>
        <tbody>{(data.t.q || []).map((row, i) => <tr key={i} data-row={i}><td className="c">{i + 1}</td><td><Rich text={row[0] || ""} /></td><td className="r">{cell(money(row[1])) || <Rich text={row[1] || ""} />}</td><td>{compareText(money(row[1]), a)}</td><td><Rich text={row[2] || ""} /></td></tr>)}</tbody></table>;
    }
    case "grid3": {
      const head = data.t["g.head"] || [["", "", ""], ["", "", ""]];
      const calc = grid3Calc(data);
      const a = money(data.v["b.a"]);
      const nums = (values: number[]) => values.map((v, i) => <td key={i} className="r">{calc.used[i] ? fmt(v) : ""}</td>);
      return <table className="tt-grid"><thead><tr><Th vi="STT" en="No." /><Th vi="Hạng mục / Phạm vi công việc" en="Item / Scope of work" />{[0, 1, 2].map(i => <Th key={i} vi={`Nhà thầu ${i + 1}`} en={head[0]?.[i] || `[Contractor ${i + 1}]`} />)}</tr></thead>
        <tbody>{(data.t.g || []).map((row, i) => <tr key={i} data-row={i}><td className="c">{i + 1}</td><td><Rich text={row[0] || ""} /></td>{[1, 2, 3].map(j => <Cell key={j} value={row[j] || ""} money />)}</tr>)}
          <tr><td /><td><b>Cộng trước VAT</b></td>{nums(calc.sums)}</tr>
          <tr><td /><td>Thuế VAT [{calc.vat}%]</td>{nums(calc.taxes)}</tr>
          <tr className="tt-total"><td /><td><b>TỔNG CỘNG (đã bao gồm VAT)</b></td>{nums(calc.totals)}</tr>
          <tr><td /><td>So với ngân sách / hạn mức được duyệt</td>{calc.sums.map((s, i) => <td key={i}>{calc.used[i] ? compareText(s, a) : ""}</td>)}</tr>
          <tr><td /><td>Đánh giá chính</td>{[0, 1, 2].map(i => <td key={i}><Rich text={head[1]?.[i] || ""} /></td>)}</tr></tbody></table>;
    }
    case "budget": {
      const short = Boolean(block.short);
      const c = budgetCalc(data, short);
      const note = (k: string) => str(data, `b.n.${k}`);
      const pct = (v: number) => v.toFixed(1).replace(".", ",");
      return <><table className="tt-grid tt-budget"><thead><tr><Th vi="Mã" en="Code" /><Th vi="Chỉ tiêu" en="Item" /><Th vi="Giá trị (VNĐ) [/tháng – nếu dịch vụ định kỳ]" en="Amount (VND) [/month]" /><Th vi="Ghi chú" en="Notes" /></tr></thead>
        <tbody>
          <GridRow k="b.a" code="(a)" vi="Ngân sách được duyệt của hạng mục (năm/kỳ ngân sách hiện hành)" en="Approved budget for this line item" value={cell(c.a)} note={note("a")} />
          {short ? null : <GridRow k="b.b" code="(b)" vi="Đã sử dụng lũy kế đến ngày trình (gồm khoản đã ký HĐ/PO chưa thanh toán)" en="Cumulative amount spent / committed to date" value={cell(c.b)} note={note("b")} />}
          <GridRow k={short ? "b.c" : undefined} code="(c)" vi={short ? "Ngân sách còn lại trước đề xuất (theo FAST)" : "Ngân sách còn lại trước đề xuất (c = a − b)"} en="Remaining budget before this request" value={cell(c.c)} note={note("c")} />
          <GridRow k="b.d" code="(d)" vi="Giá trị đề nghị phê duyệt lần này (chưa VAT)" en="Amount requested in this submission (excl. VAT)" value={cell(c.d)} note={note("d")} />
          <GridRow code="(e)" vi="Ngân sách còn lại sau khi phê duyệt (e = c − d)" en="Remaining budget after approval" value={cell(c.e)} note={note("e") || (c.e == null ? "" : c.e >= 0 ? "Dư" : "Thâm hụt")} />
          {short ? null : <GridRow code="(f)" vi="Tỷ lệ sử dụng ngân sách sau phê duyệt (f = (b + d) ⁄ a × 100%)" en="Budget utilisation after approval" value={c.f == null ? "" : `${pct(c.f)}%`} note={note("f") || (c.f == null ? "" : c.f <= 100 ? "Trong ngân sách" : `Vượt ${pct(c.f - 100)}%`)} />}
        </tbody></table>
        <p>Kỳ ngân sách áp dụng / <em className="tt-en">Budget period</em>: <Rich text={str(data, "b.period") || "[…]"} /><span className="tt-gap" />Mã hạng mục ngân sách / <em className="tt-en">Budget line code</em>: <Rich text={str(data, "b.code") || "[…]"} /></p></>;
    }
    case "deficit": {
      const a = money(data.v["b.a"]), d = money(data.v["b.d"]), s3 = money(data.v["d.3"]), s4 = money(data.v["d.4"]);
      const A = a != null && d != null ? d - a : null, B = s3 != null ? s3 - (s4 || 0) : null;
      const row = (code: string, text: ReactNode, value: number | null, note = "", bold = false) => <tr className={bold ? "tt-total" : undefined}><td className="c">{code}</td><td>{bold ? <b>{text}</b> : text}</td><td className="r">{cell(value)}</td><td>{note}</td></tr>;
      return <><table className="tt-grid"><thead><tr><Th vi="STT" en="No." /><Th vi="Nội dung" en="Description" /><Th vi="Số tiền (VNĐ) [/tháng]" en="Amount (VND)" /><Th vi="Ghi chú" en="Notes" /></tr></thead>
        <tbody>{row("1", "Ngân sách được duyệt của hạng mục (a)", a)}{row("2", "Giá trị đề nghị phê duyệt (d) (chưa VAT)", d)}{row("A", "Thâm hụt cần bù đắp (A = 2 − 1)", A, "", true)}
          {row("3", <Rich text={str(data, "d.3l")} />, s3)}{row("4", <Rich text={str(data, "d.4l")} />, s4)}
          {row("B", "Chênh lệch dư có thể bù đắp (B = 3 − 4)", B, A != null && B != null ? (B >= A ? "B ≥ A: đủ bù đắp" : "B < A: chưa đủ bù đắp") : "", true)}</tbody></table>
        <p>Kết luận / <em className="tt-en">Conclusion</em>: <Rich text={str(data, "d.end").replace(/^Kết luận:\s*/, "")} /></p></>;
    }
    case "revenue": {
      const r = revenueCalc(data);
      return <table className="tt-grid tt-budget"><thead><tr><Th vi="Mã" en="Code" /><Th vi="Chỉ tiêu" en="Item" /><Th vi="Giá trị (VNĐ)" en="Amount (VND)" /><Th vi="Ghi chú" en="Notes" /></tr></thead>
        <tbody>
          <GridRow code="(a)" vi="Doanh thu khai thác dự kiến / tháng" en="Expected revenue per month" value={cell(r.a)} note={str(data, "r.na")} />
          <GridRow code="(b)" vi="Doanh thu cả thời hạn (b = a × số kỳ)" en="Revenue for the whole term" value={cell(r.b)} note={r.n ? `${fmt(r.n)} tháng` : ""} />
          <GridRow code="(c)" vi="Chi phí liên quan do quỹ chịu (điện, nước, vệ sinh, khấu hao, thuế – nếu có)" en="Related costs borne by the fund" value={cell(money(data.v["r.c"]))} note="" />
          <GridRow code="(d)" vi="Phí quản lý khai thác của Demo Property theo hợp đồng (nếu có)" en="Demo Property management fee on exploitation (if any)" value={cell(money(data.v["r.d"]))} note={str(data, "r.nd")} />
          <GridRow code="(e)" vi="Thu ròng cả thời hạn (e = b − c − d)" en="Net revenue for the whole term" value={cell(r.e)} note="" />
          <GridRow code="(f)" vi="Thu ròng bình quân / tháng (f = e ⁄ số tháng)" en="Average monthly net revenue" value={cell(r.f)} note="" />
          <GridRow code="(g)" vi="Chênh lệch so với hợp đồng / phụ lục hiện hữu (VNĐ/tháng và %)" en="Change vs existing contract / appendix" value={str(data, "r.g")} note={str(data, "h.existing") === "existing" ? "" : "Không áp dụng – khai thác mới"} />
          <GridRow code="(h)" vi="Tiền đặt cọc / bảo đảm thực hiện hợp đồng" en="Deposit / performance security" value={str(data, "r.h")} note="" />
        </tbody></table>;
    }
  }
}

// ---------- phần ký ----------
const DOTS = "[……………………………………]";
function Sign({ role, en, note, name, title, span, k, tk }: { role: string; en: string; note?: string; name?: string; title: string; span?: number; k?: string; tk?: string }) {
  return <td className="tt-sign" colSpan={span} data-k={k}><div className="tt-sign-head"><b>{role}</b><em className="tt-en">{en}</em>{note ? <small>{note}</small> : null}</div>
    <div className="tt-sign-foot"><p>Họ tên / <em className="tt-en">Full name</em>: {name ? <b>{name}</b> : <span className="tt-ph">{DOTS}</span>}</p><p data-k={tk}>Chức vụ / <em className="tt-en">Title</em>: <Rich text={title} /></p><p>Ngày / <em className="tt-en">Date</em>: ……/……/………</p></div></td>;
}
const DECISION: [string, string, boolean][] = [["Phê duyệt toàn bộ", "Approved in full", false], ["Phê duyệt có điều kiện (ghi rõ)", "Approved with conditions", true], ["Yêu cầu bổ sung, giải trình", "Returned for clarification", true], ["Không phê duyệt. Lý do", "Rejected. Reason", true]];
function Decision({ vi, en, span }: { vi: string; en: string; span?: number }) {
  return <td className="tt-decision-cell" colSpan={span}><p><b>{vi} / <em className="tt-en">{en}</em></b></p>{DECISION.map(([v, e, dots]) => <p key={v} className="tt-decision">☐ {v} / <em className="tt-en">{e}</em>{dots ? ": ……………………………" : ""}</p>)}</td>;
}
function PartHead({ cols, vi, en }: { cols: number; vi: ReactNode; en: string }) {
  return <tr><th colSpan={cols} className="tt-part"><b>{vi}</b><em className="tt-en">{en}</em></th></tr>;
}

function Signatures({ form, ctx, section }: { form: FormDef; ctx: Ctx; section: Section }) {
  const { data, project } = ctx;
  const owner = str(data, "h.to") === "cdt" ? "cdt" : "bqt";
  const ebUp = form.family === "01A" && str(data, "b.status") === "short";
  const me = form.family === "01B" && str(data, "h.me") === "yes";
  const P = project.toUpperCase();
  const company: ReactNode[] = [<Sign key="ks" role="KIỂM SOÁT" en="Reviewed by" k="s.opsName" name={str(data, "s.opsName")} title="Trưởng phòng Quản lý Vận hành" />];
  if (form.family === "01A") {
    company.push(<Sign key="pd" role={ebUp ? "PHÊ DUYỆT / THÔNG QUA (ngoài hạn mức)" : "PHÊ DUYỆT"} en={ebUp ? "Approved / Endorsed (above limit)" : "Approved by"} k="s.deputyName" name={str(data, "s.deputyName")} title="Phó Giám đốc Khối Quản lý Bất động sản" />);
    if (ebUp) company.push(<Sign key="gd" k="s.dirName" name={str(data, "s.dirName")} role="PHÊ DUYỆT – GIÁM ĐỐC CÔNG TY" en="Approved by – Director" note="(chỉ khi tăng EB ngoài hạn mức của Phó Giám đốc / above Deputy Director limit only)" title="Giám đốc Công ty TNHH Demo Property" />);
  } else {
    if (me) company.push(<Sign key="kt" k="s.techName" name={str(data, "s.techName")} role="KIỂM SOÁT KỸ THUẬT" en="Technical review" note="(chỉ khi khoản chi liên quan hệ thống cơ điện / M&E-related only)" title="Phó Giám đốc Khối Cơ điện – Năng lượng" />);
    company.push(<Sign key="tq" k="s.deputyName" name={str(data, "s.deputyName")} role="THÔNG QUA" en="Endorsed by" title="Phó Giám đốc Khối Quản lý Bất động sản" />);
    if (form.family === "02") company.push(<Sign key="bgd" k="s.dirName" name={str(data, "s.dirName")} role="PHÊ DUYỆT – BAN GIÁM ĐỐC CÔNG TY" en="Approved by – Board of Directors" note="(ký tên, đóng dấu / signature & seal)" title="Giám đốc Công ty TNHH Demo Property" />);
  }
  const n = company.length;
  const developer = str(data, "h.developer").toUpperCase();
  return <section className="tt-section tt-signs">
    <SectionTitle section={section} />
    <table className="tt-signtable"><tbody>
      <PartHead cols={2} vi={`1. BAN QUẢN LÝ TÒA NHÀ ${P} – LẬP VÀ TRÌNH`} en="BUILDING MANAGEMENT BOARD (PM UNIT) – PREPARED & SUBMITTED" />
      <tr><Sign role="NGƯỜI LẬP" en="Prepared by" k="s.prepName" tk="s.prepTitle" name={str(data, "s.prepName")} title={str(data, "s.prepTitle") || "[…]"} /><Sign role="KIỂM SOÁT VÀ TRÌNH" en="Checked & submitted by" k="s.headName" name={str(data, "s.headName")} title="Trưởng Ban Quản lý Tòa nhà" /></tr>
    </tbody></table>
    <table className="tt-signtable"><tbody>
      <PartHead cols={n} vi={form.family === "01A" ? "2. CÔNG TY TNHH DEMO PROPERTY – KIỂM SOÁT VÀ PHÊ DUYỆT" : "2. CÔNG TY TNHH DEMO PROPERTY – KIỂM SOÁT, THÔNG QUA VÀ PHÊ DUYỆT"} en={form.family === "01A" ? "DEMO PROPERTY CO., LTD. – REVIEW & APPROVAL" : "DEMO PROPERTY CO., LTD. – REVIEW, ENDORSEMENT & APPROVAL"} />
      <tr>{company}</tr>
      {form.family === "01B" ? <tr><Sign span={n - 1} k="s.dirName" name={str(data, "s.dirName")} role="PHÊ DUYỆT – BAN GIÁM ĐỐC CÔNG TY" en="Approved by – Board of Directors" note="(ký tên, đóng dấu / signature & seal)" title="Giám đốc Công ty TNHH Demo Property" /><Decision vi="Ý kiến của BGĐ Công ty" en="Approval decision" /></tr> : null}
    </tbody></table>
    {form.family === "01A" ? <table className="tt-signtable"><tbody><tr><Decision vi="Ý kiến phê duyệt của cấp phê duyệt cuối cùng" en="Approval decision" /></tr></tbody></table> : null}
    {form.family !== "01A" ? <table className="tt-signtable"><tbody>
      <tr><th colSpan={2} className="tt-part"><b>3. ĐƠN VỊ PHÊ DUYỆT – {box(owner === "bqt")} BAN QUẢN TRỊ NHÀ CHUNG CƯ {P}<span className="tt-gap" />{box(owner === "cdt")} CHỦ ĐẦU TƯ {developer || <span className="tt-ph">[TÊN CĐT]</span>}</b><em className="tt-en">APPROVING AUTHORITY – BUILDING OWNERS’ COMMITTEE / DEVELOPER</em></th></tr>
      <tr><Sign k="s.ownerName" name={str(data, "s.ownerName")} role="NGƯỜI ĐẠI DIỆN CÓ THẨM QUYỀN" en="Authorised signatory" note="(ký tên, đóng dấu / signature & seal)" title={owner === "cdt" ? "[Chức vụ] – Chủ đầu tư" : "Trưởng Ban Quản trị"} /><Decision vi="Ý kiến phê duyệt" en="Approval decision" /></tr>
    </tbody></table> : null}
  </section>;
}

function SectionTitle({ section }: { section: Section }) {
  return <div className="tt-section-title"><b>{section.no ? `${section.no}. ` : ""}{section.vi}</b><em className="tt-en">{section.en}</em></div>;
}

/** Tên mẫu như chân trang file Word, ví dụ "Mẫu 01B-Đ (đầy đủ)". */
export function formLabel(form: FormDef) { return `Mẫu ${form.code.replace("-D", "-Đ")} (${form.full ? "đầy đủ" : "rút gọn"})`; }

export function TotrinhDocument({ form: base, data: raw, project }: Props) {
  const { form, data } = arrange(base, resolveLinks(base, raw));
  const ctx: Ctx = { data, project };
  const ebUp = str(data, "b.status") === "short";
  return <article className="tt-doc" lang="vi" data-no-translate>
    <header className="tt-top"><img src="/brand/logo.svg" alt="Demo Property Management" className="tt-logo" /></header>
    <div className="tt-title">
      <h1>{form.full ? "TỜ TRÌNH ĐẦY ĐỦ" : "TỜ TRÌNH RÚT GỌN"}</h1>
      <p className="tt-title-en">{form.full ? "REQUEST FOR APPROVAL – FULL FORM" : "REQUEST FOR APPROVAL – SHORT FORM"}</p>
      <p className="tt-ref" data-k="ref">Số / <em className="tt-en">Ref No.</em>: <b><Rich text={str(data, "ref") || "[…]"} /></b></p>
      <p>Hình thức / <em className="tt-en">Form</em>: <b>{form.full ? "Tờ trình đầy đủ – Kênh C" : "Tờ trình rút gọn – Kênh B"}</b> / <b><em className="tt-en">{form.full ? "Full form – Channel C" : "Short form – Channel B"}</em></b>
        {form.family === "01A" ? <span className="tt-gap-l">{box(ebUp)} Kèm đề xuất tăng EB (mục 4.4) / <em className="tt-en">EB increase attached</em></span> : null}</p>
    </div>
    <table className="tt-kv"><tbody>
      <tr><Label vi="Loại tờ trình" en="Type of request" /><td><p><b>{form.type.vi}</b></p><p><em className="tt-en">{form.type.en}</em></p></td></tr>
      {form.header.map((row, i) => <tr key={i}><Label vi={row.vi} en={row.en} /><td className={row.vi === "Về việc" ? "tt-strong" : undefined}><Items items={row.items} ctx={ctx} /></td></tr>)}
    </tbody></table>
    {form.sections.map(section => {
      if (isHidden(section, data)) return null;
      if (section.id === "sign") return <Signatures key={section.id} form={form} ctx={ctx} section={section} />;
      if (section.no === "PL01") return <section key={section.id} className="tt-appendix">
        <div className="tt-appendix-title"><h2>{section.vi}</h2><p className="tt-title-en">{section.en}</p></div>
        <p>Kèm theo Tờ trình số <Rich text={str(data, "ref") || "[…]"} /> ngày {vnDate(str(data, "h.date"))} – <Rich text={str(data, "h.subject").split("\n")[0] || "[Về việc]"} />, Nhà chung cư {project}. Đơn vị tính: VNĐ.</p>
        {section.blocks.map((block, i) => <div key={i} className="tt-blk" data-k={blockKey(block)}><BlockView block={block} ctx={ctx} section={section} /></div>)}
      </section>;
      const files = section.id === "files" ? (data.t.att || []).filter(row => row[0]) : [];
      return <section key={section.id} className="tt-section"><SectionTitle section={section} />
        {section.blocks.map((block, i) => <div key={i} className="tt-blk" data-k={blockKey(block)}><BlockView block={block} ctx={ctx} section={section} /></div>)}
        {files.length ? <div className="tt-para" data-k="att"><p><b>Tệp đính kèm / <em className="tt-en">Attached files</em>:</b></p>{files.map((row, i) => <p key={i} className="tt-dash">{i + 1}. {row[0]}</p>)}</div> : null}</section>;
    })}
  </article>;
}
