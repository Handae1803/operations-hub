/*
 * Bộ định dạng văn bản hành chính theo Nghị định 30/2020/NĐ-CP (Phụ lục I).
 * Dùng chung cho mọi tờ trình, báo cáo, phụ lục xuất từ phân hệ Tài chính.
 *
 * Tóm tắt quy định áp dụng:
 *  - Khổ A4; lề trên/dưới 20 mm, lề trái 30 mm, lề phải 15 mm (A4 ngang: lề hẹp cho bảng).
 *  - Phông Times New Roman; nội dung cỡ 13–14; giãn dòng 1,0–1,5; lùi đầu dòng 1 cm; cách đoạn tối thiểu 6 pt.
 *  - Tên cơ quan chủ quản: in hoa, cỡ 12–13, đứng. Tên cơ quan ban hành: in hoa, cỡ 12–13, đậm, có đường kẻ ngang 1/3–1/2 dòng chữ.
 *  - Quốc hiệu: in hoa, cỡ 12–13, đậm. Tiêu ngữ: chữ thường, cỡ 13–14, đậm, có gạch nối và đường kẻ ngang bằng độ dài dòng chữ.
 *  - Số, ký hiệu: cỡ 13. Địa danh, ngày tháng: cỡ 13–14, nghiêng; ngày dưới 10 và tháng 1, 2 có số 0 phía trước.
 *  - Tên loại văn bản: in hoa, cỡ 13–14, đậm. Trích yếu: cỡ 13–14, đậm, có đường kẻ ngang 1/3–1/2 dòng chữ bên dưới.
 *  - Công văn: trích yếu "V/v …" cỡ 12–13, đặt dưới số, ký hiệu.
 *  - "Nơi nhận:" nghiêng, đậm, cỡ 12; danh sách cỡ 11.
 *  - Quyền hạn, chức vụ người ký: in hoa, cỡ 13–14, đậm. Họ tên người ký: cỡ 13–14, đậm.
 */
(function () {
  // Đổi tên pháp lý tại đây nếu cần; mọi văn bản xuất ra sẽ dùng theo.
  var ORG = {
    parent: 'CÔNG TY DEMO PROPERTY PROPERTY MANAGEMENT',
    unitPrefix: 'BAN QUẢN LÝ TÒA NHÀ',
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /** "Hà Nội, ngày 05 tháng 01 năm 2026" — ngày < 10 và tháng 1, 2 có số 0 phía trước. */
  function dateLine(place, date) {
    var d = date instanceof Date ? date : new Date();
    var month = d.getMonth() + 1;
    return (place || '………') + ', ngày ' + pad(d.getDate()) + ' tháng ' + (month <= 2 ? pad(month) : month) + ' năm ' + d.getFullYear();
  }

  function unitName(project) {
    var name = String(project || '').trim();
    return name ? ORG.unitPrefix + ' ' + name.toUpperCase() : ORG.unitPrefix;
  }

  var CSS = [
    '@page{size:A4 portrait;margin:20mm 15mm 20mm 30mm}',
    '@page land{size:A4 landscape;margin:12mm 12mm 12mm 15mm}',
    '.nd30{font-family:"Times New Roman",Times,serif;color:#000}',
    '.nd30 p{margin:0 0 6pt;line-height:1.35;text-align:justify}',
    '.nd30 p.indent,.nd30 .indent{text-indent:1cm}',
    '.nd30-head{width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 6pt}',
    '.nd30-head td{border:0!important;padding:0!important;vertical-align:top;text-align:center;background:none!important}',
    '.nd30-head td.l{width:42%}.nd30-head td.r{width:58%}',
    '.nd30-parent{font-size:12.5pt;font-weight:400;text-transform:uppercase;line-height:1.25}',
    '.nd30-org{font-size:12.5pt;font-weight:700;text-transform:uppercase;line-height:1.25}',
    '.nd30-nation{font-size:12.5pt;font-weight:700;text-transform:uppercase;line-height:1.25;white-space:nowrap}',
    '.nd30-motto{display:inline-block;font-size:13.5pt;font-weight:700;line-height:1.25;padding-bottom:1px;border-bottom:1px solid #000}',
    '.nd30-rule{width:38%;margin:2pt auto 0;border-top:1px solid #000}',
    '.nd30-no{font-size:13pt;margin-top:8pt}',
    '.nd30-vv{font-size:12.5pt;margin-top:4pt;line-height:1.25}',
    '.nd30-date{font-size:13.5pt;font-style:italic;margin-top:10pt}',
    '.nd30-type{margin:18pt 0 2pt;font-size:14pt;font-weight:700;text-align:center;text-transform:uppercase}',
    '.nd30-summary{margin:0;font-size:14pt;font-weight:700;text-align:center;line-height:1.3}',
    '.nd30-summary-rule{width:30%;margin:3pt auto 12pt;border-top:1px solid #000}',
    '.nd30 p.nd30-to,.nd30-to{margin:6pt 0 10pt;font-size:14pt;text-align:center;text-indent:0}',
    '.nd30 p.nd30-to.left{text-align:left}',
    '.nd30-sign{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin-top:16pt;page-break-inside:avoid;break-inside:avoid}',
    '.nd30-recipients{font-size:11pt;line-height:1.3}',
    '.nd30-recipients b{display:block;font-size:12pt;font-style:italic;font-weight:700}',
    '.nd30-recipients ul{margin:0;padding:0;list-style:none}',
    '.nd30-recipients li::before{content:"- "}',
    '.nd30-signer{text-align:center;font-size:13.5pt}',
    '.nd30-authority,.nd30-role{font-weight:700;text-transform:uppercase;line-height:1.3}',
    '.nd30-sign-note{font-size:12pt;font-style:italic}',
    '.nd30-sign-space{height:28mm}',
    '.nd30-signer-name{min-height:1.3em;font-weight:700;outline:none}',
    '.nd30 [contenteditable="true"]:empty::before{content:"(Họ và tên)";color:#999;font-weight:400;font-style:italic}',
    '@media print{.nd30 [contenteditable="true"]:empty::before{content:""}}',
  ].join('');

  /**
   * Phần đầu văn bản: cơ quan (trái) và Quốc hiệu, Tiêu ngữ, địa danh ngày tháng (phải).
   * opts: { project, parent, org, no, vv, place, date }
   */
  function header(opts) {
    opts = opts || {};
    var parent = opts.parent === '' ? '' : (opts.parent || ORG.parent);
    var org = opts.org || unitName(opts.project);
    return '<table class="nd30-head"><tr>' +
      '<td class="l">' +
        (parent ? '<div class="nd30-parent" contenteditable="true">' + esc(parent) + '</div>' : '') +
        '<div class="nd30-org" contenteditable="true">' + esc(org) + '</div>' +
        '<div class="nd30-rule"></div>' +
        (opts.no ? '<div class="nd30-no">Số: <span contenteditable="true">' + esc(opts.no) + '</span></div>' : '') +
        (opts.vv ? '<div class="nd30-vv" contenteditable="true">V/v ' + esc(opts.vv) + '</div>' : '') +
      '</td>' +
      '<td class="r">' +
        '<div class="nd30-nation">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>' +
        '<div class="nd30-motto">Độc lập - Tự do - Hạnh phúc</div>' +
        '<div class="nd30-date" contenteditable="true">' + esc(dateLine(opts.place, opts.date)) + '</div>' +
      '</td></tr></table>';
  }

  /** Tên loại văn bản và trích yếu nội dung. */
  function title(type, summary) {
    return (type ? '<div class="nd30-type">' + esc(type) + '</div>' : '') +
      (summary ? '<div class="nd30-summary">' + esc(summary) + '</div><div class="nd30-summary-rule"></div>' : '');
  }

  /** "Kính gửi: …" */
  function to(recipients, left) {
    var list = [].concat(recipients || []).filter(Boolean);
    if (!list.length) return '';
    return '<p class="nd30-to' + (left ? ' left' : '') + '">Kính gửi: <span contenteditable="true">' + list.map(esc).join('; ') + '</span></p>';
  }

  /**
   * Nơi nhận và chữ ký.
   * opts: { recipients: [], authority: 'TM. BAN QUẢN LÝ', role: 'TRƯỞNG BAN', name: '' }
   */
  function sign(opts) {
    opts = opts || {};
    var recipients = (opts.recipients && opts.recipients.length ? opts.recipients : ['Như trên;', 'Lưu: VT.']);
    return '<div class="nd30-sign">' +
      '<div class="nd30-recipients"><b>Nơi nhận:</b><ul contenteditable="true">' + recipients.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul></div>' +
      '<div class="nd30-signer">' +
        (opts.authority ? '<div class="nd30-authority" contenteditable="true">' + esc(opts.authority) + '</div>' : '') +
        '<div class="nd30-role" contenteditable="true">' + esc(opts.role || 'TRƯỞNG BAN QUẢN LÝ') + '</div>' +
        '<div class="nd30-sign-note">(Ký, ghi rõ họ tên' + (opts.seal ? ', đóng dấu' : '') + ')</div>' +
        '<div class="nd30-sign-space"></div>' +
        '<div class="nd30-signer-name" contenteditable="true">' + esc(opts.name || '') + '</div>' +
      '</div></div>';
  }

  /**
   * Phần đầu văn bản trên sheet ExcelJS (dùng cho báo cáo xuất Excel).
   * Ghi vào các dòng startRow..startRow+3, trả về số dòng đã dùng.
   */
  function excelHeader(ws, opts) {
    opts = opts || {};
    var cols = Math.max(4, opts.cols || 8);
    var split = Math.max(2, Math.floor(cols * 0.42));
    var row = opts.startRow || 1;
    var font = function (extra) { var f = { name: 'Times New Roman', size: 12 }; for (var k in extra) f[k] = extra[k]; return f; };
    function put(r, c1, c2, text, f) {
      if (c2 > c1) ws.mergeCells(r, c1, r, c2);
      var cell = ws.getCell(r, c1);
      cell.value = text;
      cell.font = font(f || {});
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    }
    put(row, 1, split, opts.parent === '' ? '' : (opts.parent || ORG.parent), {});
    put(row, split + 1, cols, 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true });
    put(row + 1, 1, split, opts.org || unitName(opts.project), { bold: true });
    put(row + 1, split + 1, cols, 'Độc lập - Tự do - Hạnh phúc', { bold: true, size: 13, underline: true });
    put(row + 2, 1, split, opts.no ? 'Số: ' + opts.no : '', { size: 13 });
    put(row + 2, split + 1, cols, dateLine(opts.place, opts.date), { italic: true, size: 13 });
    return 4;
  }

  window.ND30 = { ORG: ORG, css: function () { return CSS; }, esc: esc, dateLine: dateLine, unitName: unitName, header: header, title: title, to: to, sign: sign, excelHeader: excelHeader };
})();
