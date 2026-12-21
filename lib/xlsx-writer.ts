// Small dependency-free XLSX writer: a STORE-mode ZIP with inline strings, formulas without cached values
// (the workbook asks Excel to recalculate on open) and the cell styles the finance templates need.
// Only the features used by the Hub exports are implemented; everything is written as plain SpreadsheetML.

export type FontStyle = { bold?: boolean; italic?: boolean; color?: string; size?: number };
export type AlignStyle = { horizontal?: "left" | "center" | "right"; vertical?: "top" | "center" | "bottom"; wrap?: boolean };
export type CellStyle = { font?: FontStyle; fill?: string; border?: boolean; align?: AlignStyle; numFmt?: string };
export type CellValue = string | number | { formula: string } | null | undefined;
export type Cell = { value: CellValue; style: CellStyle };
export type DataValidation = {
  sqref: string; type: "decimal" | "list"; formula1: string; allowBlank?: boolean;
  operator?: "greaterThanOrEqual"; error?: string; errorTitle?: string; prompt?: string; promptTitle?: string;
};
export type ConditionalFormat = { sqref: string; formula: string };
export type WorkbookName = { name: string; ref: string };
export type WorkbookOptions = { date?: Date; names?: WorkbookName[] };

const BORDER_COLOR = "D0D5DD";

// ---------- CRC32 (own table: zlib.crc32 is missing on older Node versions) ----------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) crc = CRC_TABLE[(crc ^ data[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// ---------- ZIP (STORE, no compression) ----------
export function zipStore(files: { name: string; data: Uint8Array }[], date = new Date()): Uint8Array {
  const dosTime = ((date.getHours() & 31) << 11) | ((date.getMinutes() & 63) << 5) | (Math.floor(date.getSeconds() / 2) & 31);
  const dosDate = (((date.getFullYear() - 1980) & 127) << 9) | (((date.getMonth() + 1) & 15) << 5) | (date.getDate() & 31);
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const size = file.data.length;
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 names
    lv.setUint16(8, 0, true); // STORE
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, name.length, true);
    lv.setUint16(28, 0, true);
    local.set(name, 30);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local, file.data);
    centrals.push(central);
    offset += local.length + size;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + centralSize + end.length);
  let at = 0;
  for (const part of [...locals, ...centrals, end]) { out.set(part, at); at += part.length; }
  return out;
}

// ---------- helpers ----------
export function colName(col: number): string {
  let name = "";
  for (let n = col; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}
export function ref(row: number, col: number) { return colName(col) + row; }
function xml(value: unknown) {
  return String(value ?? "")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function argb(color: string) { return "FF" + color.replace(/^#/, "").toUpperCase(); }

// ---------- sheets ----------
export class Sheet {
  name: string;
  cells = new Map<number, Map<number, Cell>>();
  widths = new Map<number, number>();
  heights = new Map<number, number>();
  outline = new Map<number, number>();
  merges: string[] = [];
  freeze?: { row: number; col: number };
  autoFilter?: string;
  validations: DataValidation[] = [];
  conditionalFormats: ConditionalFormat[] = [];
  summaryBelow = true;
  landscapeFitWidth = false;
  printTitleRows?: [number, number];
  constructor(name: string) { this.name = name; }
  /** Cell at (row, col), created on first use; style properties set later merge like openpyxl assignments. */
  cell(row: number, col: number, value?: CellValue): Cell {
    let line = this.cells.get(row);
    if (!line) { line = new Map(); this.cells.set(row, line); }
    let cell = line.get(col);
    if (!cell) { cell = { value: null, style: {} }; line.set(col, cell); }
    if (value !== undefined) cell.value = value;
    return cell;
  }
  get maxRow() { return Math.max(0, ...this.cells.keys()); }
}

class StyleBook {
  fonts = ['<font><sz val="11"/><color theme="1"/><name val="Calibri"/><family val="2"/><scheme val="minor"/></font>'];
  fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  borders = ['<border><left/><right/><top/><bottom/><diagonal/></border>',
    `<border><left style="thin"><color rgb="${argb(BORDER_COLOR)}"/></left><right style="thin"><color rgb="${argb(BORDER_COLOR)}"/></right><top style="thin"><color rgb="${argb(BORDER_COLOR)}"/></top><bottom style="thin"><color rgb="${argb(BORDER_COLOR)}"/></bottom><diagonal/></border>`];
  numFmts: string[] = [];
  xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  alert = false;
  private xfIndex = new Map<string, number>([["{}", 0]]);
  private index(list: string[], item: string) {
    const at = list.indexOf(item);
    if (at >= 0) return at;
    list.push(item);
    return list.length - 1;
  }
  id(style: CellStyle): number {
    const key = JSON.stringify(style);
    const known = this.xfIndex.get(key);
    if (known != null) return known;
    let fontId = 0, fillId = 0, borderId = 0, numFmtId = 0;
    if (style.font) {
      const f = style.font;
      fontId = this.index(this.fonts, "<font>" + (f.bold ? "<b/>" : "") + (f.italic ? "<i/>" : "") + `<sz val="${f.size || 11}"/>` +
        (f.color ? `<color rgb="${argb(f.color)}"/>` : '<color theme="1"/>') + '<name val="Calibri"/><family val="2"/><scheme val="minor"/></font>');
    }
    if (style.fill) fillId = this.index(this.fills, `<fill><patternFill patternType="solid"><fgColor rgb="${argb(style.fill)}"/><bgColor indexed="64"/></patternFill></fill>`);
    if (style.border) borderId = 1;
    if (style.numFmt) {
      const builtIn: Record<string, number> = { "0": 1, "#,##0": 3 };
      numFmtId = builtIn[style.numFmt] ?? 164 + this.index(this.numFmts, style.numFmt);
    }
    const a = style.align;
    const align = a ? "<alignment" + (a.horizontal ? ` horizontal="${a.horizontal}"` : "") + (a.vertical ? ` vertical="${a.vertical}"` : "") + (a.wrap ? ' wrapText="1"' : "") + "/>" : "";
    const xf = `<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0"` +
      (numFmtId ? ' applyNumberFormat="1"' : "") + (fontId ? ' applyFont="1"' : "") + (fillId ? ' applyFill="1"' : "") + (borderId ? ' applyBorder="1"' : "") +
      (align ? ' applyAlignment="1">' + align + "</xf>" : "/>");
    this.xfs.push(xf);
    this.xfIndex.set(key, this.xfs.length - 1);
    return this.xfs.length - 1;
  }
  xml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      (this.numFmts.length ? `<numFmts count="${this.numFmts.length}">` + this.numFmts.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${xml(f)}"/>`).join("") + "</numFmts>" : "") +
      `<fonts count="${this.fonts.length}">${this.fonts.join("")}</fonts><fills count="${this.fills.length}">${this.fills.join("")}</fills>` +
      `<borders count="${this.borders.length}">${this.borders.join("")}</borders>` +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      `<cellXfs count="${this.xfs.length}">${this.xfs.join("")}</cellXfs>` +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      (this.alert ? '<dxfs count="1"><dxf><font><b/><color rgb="FFB91C1C"/></font><fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/></patternFill></fill></dxf></dxfs>' : "") +
      "</styleSheet>";
  }
}

function sheetXml(sheet: Sheet, styles: StyleBook, selected: boolean) {
  const parts: string[] = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'];
  const pr = (sheet.summaryBelow ? "" : '<outlinePr summaryBelow="0"/>') + (sheet.landscapeFitWidth ? '<pageSetUpPr fitToPage="1"/>' : "");
  if (pr) parts.push("<sheetPr>" + pr + "</sheetPr>");
  let view = `<sheetView workbookViewId="0"${selected ? ' tabSelected="1"' : ""}`;
  if (sheet.freeze && (sheet.freeze.row > 1 || sheet.freeze.col > 1)) {
    const x = sheet.freeze.col - 1, y = sheet.freeze.row - 1;
    const pane = x && y ? "bottomRight" : y ? "bottomLeft" : "topRight";
    const top = ref(sheet.freeze.row, sheet.freeze.col);
    view += ">" + `<pane${x ? ` xSplit="${x}"` : ""}${y ? ` ySplit="${y}"` : ""} topLeftCell="${top}" activePane="${pane}" state="frozen"/>` +
      `<selection pane="${pane}" activeCell="${top}" sqref="${top}"/></sheetView>`;
  } else view += "/>";
  parts.push("<sheetViews>" + view + "</sheetViews>");
  const maxOutline = Math.max(0, ...sheet.outline.values());
  parts.push(`<sheetFormatPr defaultRowHeight="15"${maxOutline ? ` outlineLevelRow="${maxOutline}"` : ""}/>`);
  if (sheet.widths.size) {
    parts.push("<cols>" + [...sheet.widths.entries()].sort((a, b) => a[0] - b[0]).map(([col, width]) => `<col min="${col}" max="${col}" width="${width}" customWidth="1"/>`).join("") + "</cols>");
  }
  const rows = new Set<number>([...sheet.cells.keys(), ...sheet.heights.keys(), ...sheet.outline.keys()]);
  parts.push("<sheetData>");
  for (const r of [...rows].sort((a, b) => a - b)) {
    const height = sheet.heights.get(r);
    const level = sheet.outline.get(r);
    let row = `<row r="${r}"` + (height ? ` ht="${height}" customHeight="1"` : "") + (level ? ` outlineLevel="${level}"` : "") + ">";
    const line = sheet.cells.get(r);
    if (line) {
      for (const c of [...line.keys()].sort((a, b) => a - b)) {
        const cell = line.get(c)!;
        const s = styles.id(cell.style);
        const at = ref(r, c);
        const sAttr = s ? ` s="${s}"` : "";
        const v = cell.value;
        if (v == null || v === "") row += `<c r="${at}"${sAttr}/>`;
        else if (typeof v === "number") row += Number.isFinite(v) ? `<c r="${at}"${sAttr}><v>${v}</v></c>` : `<c r="${at}"${sAttr}/>`;
        else if (typeof v === "object") row += `<c r="${at}"${sAttr}><f>${xml(v.formula.replace(/^=/, ""))}</f></c>`;
        else row += `<c r="${at}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${xml(v)}</t></is></c>`;
      }
    }
    parts.push(row + "</row>");
  }
  parts.push("</sheetData>");
  if (sheet.autoFilter) parts.push(`<autoFilter ref="${sheet.autoFilter}"/>`);
  if (sheet.merges.length) parts.push(`<mergeCells count="${sheet.merges.length}">` + sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join("") + "</mergeCells>");
  sheet.conditionalFormats.forEach((rule, index) => {
    parts.push(`<conditionalFormatting sqref="${rule.sqref}"><cfRule type="expression" dxfId="0" priority="${index + 1}"><formula>${xml(rule.formula)}</formula></cfRule></conditionalFormatting>`);
  });
  if (sheet.validations.length) {
    parts.push(`<dataValidations count="${sheet.validations.length}">` + sheet.validations.map((d) => {
      const prompt = d.prompt ? ` showInputMessage="1"${d.promptTitle ? ` promptTitle="${xml(d.promptTitle)}"` : ""} prompt="${xml(d.prompt)}"` : "";
      return `<dataValidation type="${d.type}"${d.operator ? ` operator="${d.operator}"` : ""}${d.allowBlank ? ' allowBlank="1"' : ""} showErrorMessage="1"` +
        (d.errorTitle ? ` errorTitle="${xml(d.errorTitle)}"` : "") + (d.error ? ` error="${xml(d.error)}"` : "") + prompt +
        ` sqref="${xml(d.sqref)}"><formula1>${xml(d.formula1)}</formula1></dataValidation>`;
    }).join("") + "</dataValidations>");
  }
  parts.push('<pageMargins left="0.5" right="0.5" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>');
  if (sheet.landscapeFitWidth) parts.push('<pageSetup orientation="landscape" fitToWidth="1" fitToHeight="0"/>');
  parts.push("</worksheet>");
  return parts.join("");
}

/** Builds the .xlsx bytes for the given sheets (first sheet active). */
export function writeWorkbook(sheets: Sheet[], options: Date | WorkbookOptions = {}): Uint8Array {
  const date = options instanceof Date ? options : options.date || new Date();
  const extraNames = options instanceof Date ? [] : options.names || [];
  const styles = new StyleBook();
  styles.alert = sheets.some((sheet) => sheet.conditionalFormats.length > 0);
  const encoder = new TextEncoder();
  const sheetFiles = sheets.map((sheet, index) => ({ name: `xl/worksheets/sheet${index + 1}.xml`, data: encoder.encode(sheetXml(sheet, styles, index === 0)) }));
  const quoted = (name: string) => "'" + name.replace(/'/g, "''") + "'";
  const names: string[] = extraNames.map((item) => `<definedName name="${xml(item.name)}">${xml(item.ref)}</definedName>`);
  sheets.forEach((sheet, index) => {
    if (sheet.autoFilter) {
      const [a, b] = sheet.autoFilter.split(":");
      const abs = (cell: string) => cell.replace(/^([A-Z]+)(\d+)$/, "$$$1$$$2");
      names.push(`<definedName name="_xlnm._FilterDatabase" localSheetId="${index}" hidden="1">${xml(quoted(sheet.name))}!${abs(a)}:${abs(b || a)}</definedName>`);
    }
    if (sheet.printTitleRows) names.push(`<definedName name="_xlnm.Print_Titles" localSheetId="${index}">${xml(quoted(sheet.name))}!$${sheet.printTitleRows[0]}:$${sheet.printTitleRows[1]}</definedName>`);
  });
  const workbook = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    '<bookViews><workbookView activeTab="0"/></bookViews><sheets>' +
    sheets.map((sheet, index) => `<sheet name="${xml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`).join("") + "</sheets>" +
    (names.length ? "<definedNames>" + names.join("") + "</definedNames>" : "") +
    '<calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>';
  const workbookRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`).join("") +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const rootRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>';
  const contentTypes = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    sheets.map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("") +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>';
  return zipStore([
    { name: "[Content_Types].xml", data: encoder.encode(contentTypes) },
    { name: "_rels/.rels", data: encoder.encode(rootRels) },
    { name: "xl/workbook.xml", data: encoder.encode(workbook) },
    { name: "xl/_rels/workbook.xml.rels", data: encoder.encode(workbookRels) },
    ...sheetFiles,
    { name: "xl/styles.xml", data: encoder.encode(styles.xml()) },
  ], date);
}
