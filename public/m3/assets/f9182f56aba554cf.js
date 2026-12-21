
/**
 * Pure import parsers — shared by Web App (Apps Script) and Node unit tests.
 * No SpreadsheetApp / google dependencies.
 */

function importNormalizeHeader(str) {
  return String(str == null ? '' : str)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\u0111/g, 'd')
    .trim();
}

/** Column headers are short labels; prose notes in template rows must not match. */
function importIsShortHeaderCell(cell) {
  var kn = importNormalizeHeader(cell);
  return kn.length > 0 && kn.length <= 45;
}

function importCellIsCodeHeader(cell) {
  if (!importIsShortHeaderCell(cell)) return false;
  var kn = importNormalizeHeader(cell);
  if (kn.indexOf('ma') === -1) return false;
  return kn.indexOf('ns') !== -1 || kn.indexOf('code') !== -1 ||
    (kn.indexOf('ngan') !== -1 && kn.indexOf('sach') !== -1);
}

function importCellIsAmountHeader(cell) {
  if (!importIsShortHeaderCell(cell)) return false;
  var kn = importNormalizeHeader(cell);
  return kn.indexOf('so tien') !== -1 || kn.indexOf('amount') !== -1 || kn === 'tien';
}

function importCellIsBudgetTotalHeader(cell) {
  if (!importIsShortHeaderCell(cell)) return false;
  var kn = importNormalizeHeader(cell);
  return kn.indexOf('tong') !== -1 || kn.indexOf('total') !== -1 || kn.indexOf('so tien') !== -1 ||
    (kn.indexOf('ngan sach') !== -1 && kn.indexOf('tong') !== -1);
}

function importCellIsMonthColHeader(cell) {
  if (!importIsShortHeaderCell(cell)) return false;
  var kn = importNormalizeHeader(cell);
  return /^t0?[1-9]$|^t1[0-2]$/.test(kn) || (kn.indexOf('thang') !== -1 && kn.length < 20);
}

function importHeaderKeyIsFy(kn2) {
  if (!kn2) return false;
  if (kn2.indexOf('fiscal') !== -1) return true;
  if (kn2.indexOf('fy') !== -1 && kn2.indexOf('nam') !== -1) return true;
  if (kn2 === 'fy' || kn2.indexOf('nam fy') === 0) return true;
  if (kn2.indexOf('nam') !== -1 && kn2.indexOf('tai chinh') !== -1) return true;
  return false;
}

function importFindActualHeaderRow(aoa) {
  for (var i = 0; i < aoa.length; i++) {
    var row = aoa[i];
    if (!row || !row.length) continue;
    var hasCode = false;
    var hasAmt = false;
    for (var c = 0; c < row.length; c++) {
      if (importCellIsCodeHeader(row[c])) hasCode = true;
      if (importCellIsAmountHeader(row[c])) hasAmt = true;
    }
    if (hasCode && hasAmt) return i;
  }
  return -1;
}

function importFindPlanHeaderRow(aoa) {
  for (var i = 0; i < aoa.length; i++) {
    var row = aoa[i];
    if (!row || !row.length) continue;
    var hasCode = false;
    var hasVal = false;
    for (var c = 0; c < row.length; c++) {
      if (importCellIsCodeHeader(row[c])) hasCode = true;
      if (importCellIsBudgetTotalHeader(row[c]) || importCellIsMonthColHeader(row[c])) hasVal = true;
    }
    if (hasCode && hasVal) return i;
  }
  return -1;
}

function importFormatDateValue(v) {
  if (v == null || v === '') return '';
  if (Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime())) {
    return v.getFullYear() + '-' + String(v.getMonth() + 1).padStart(2, '0') + '-' + String(v.getDate()).padStart(2, '0');
  }
  var n = Number(v);
  if (!isNaN(n) && n > 20000 && n < 120000) {
    var d = new Date((n - 25569) * 86400 * 1000);
    if (!isNaN(d.getTime())) {
      return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0');
    }
  }
  var s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.substring(0, 10);
  var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) return m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
  return s;
}

function importParseDateParts(dateVal, monthVal) {
  var year = new Date().getFullYear();
  var month = new Date().getMonth() + 1;
  var dateStr = importFormatDateValue(new Date());
  var normalized = importFormatDateValue(dateVal);
  if (normalized && /^\d{4}-\d{2}-\d{2}/.test(normalized)) {
    dateStr = normalized.substring(0, 10);
    year = parseInt(dateStr.substring(0, 4), 10) || year;
    month = parseInt(dateStr.substring(5, 7), 10) || month;
  }
  if (monthVal != null && monthVal !== '') {
    var m = String(monthVal).trim();
    if (/^\d{4}-\d{2}/.test(m)) {
      year = parseInt(m.substring(0, 4), 10) || year;
      month = parseInt(m.substring(5, 7), 10) || month;
    } else if (/^\d{1,2}$/.test(m)) {
      month = parseInt(m, 10) || month;
    }
  }
  return { year: year, month: month, dateStr: dateStr };
}

function importResolveBudgetType(allocType) {
  var tp = importNormalizeHeader(allocType || '');
  if (!tp) return 'Monthly';
  if (tp === 'monthly' || tp === 'hang thang' || tp === 'thang') return 'Monthly';
  if (tp === 'annually' || tp === 'annual' || tp === '1 lan' || tp === 'nam' || tp === 'hang nam') return 'Annually';
  if (tp === 'specific' || tp === 'cu the' || tp === 'chi dinh' || tp === 'tuy chon') return 'Specific';
  if (tp === 'quarterly' || tp === 'hang quy' || tp === 'quy' || tp === 'biannual' || tp === '2 lan' || tp === 'nua nam') return 'Monthly';
  return 'Monthly';
}

/**
 * Build month allocation + canonical BudgetType for sheet storage.
 * Monthly: split evenly T1-T12
 * Annually: T1-T12 = 0, annualTotal holds full year amount (no monthly split)
 * Specific: full amount in budgetMonth only
 */
function importBuildBudgetAllocation(total, allocType, targetMonths) {
  var bt = importResolveBudgetType(allocType);
  var budgetMonth = '';
  var months = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  var annualTotal = 0;
  if (!total || total <= 0) {
    return { budgetType: bt, budgetMonth: budgetMonth, months: months, annualTotal: 0 };
  }

  if (bt === 'Annually') {
    return { budgetType: 'Annually', budgetMonth: '', months: months, annualTotal: total };
  }

  if (bt === 'Specific') {
    var parts = String(targetMonths || '1').split(/[,;\s]+/).map(function (x) {
      return parseInt(x, 10);
    }).filter(function (n) { return n >= 1 && n <= 12; });
    var m = parts.length ? parts[0] : 1;
    months[m - 1] = total;
    return { budgetType: 'Specific', budgetMonth: String(m), months: months, annualTotal: total };
  }

  var allocated = importAllocateBudget(total, allocType || 'monthly', targetMonths);
  if (!allocated) allocated = importAllocateBudget(total, 'monthly', '');
  for (var i = 0; i < 12; i++) months[i] = allocated[i] || 0;
  annualTotal = months.reduce(function (s, v) { return s + v; }, 0);
  return { budgetType: 'Monthly', budgetMonth: '', months: months, annualTotal: annualTotal };
}

function importAllocateBudget(total, type, months) {
  var t = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  if (!total || total <= 0) return t;
  var tp = String(type || 'monthly').toLowerCase().trim();
  tp = importNormalizeHeader(tp);

  if (tp === 'monthly' || tp === 'hang thang' || tp === 'thang') {
    var v = Math.round(total / 12);
    for (var i = 0; i < 12; i++) t[i] = v;
    t[11] = total - v * 11;
  } else if (tp === 'quarterly' || tp === 'hang quy' || tp === 'quy') {
    var vq = Math.round(total / 4);
    t[2] = vq; t[5] = vq; t[8] = vq; t[11] = total - vq * 3;
  } else if (tp === 'biannual' || tp === '2 lan' || tp === 'nua nam') {
    var vb = Math.round(total / 2);
    t[5] = vb; t[11] = total - vb;
  } else if (tp === 'annual' || tp === '1 lan' || tp === 'nam') {
    var m = parseInt(months, 10) || 1;
    t[Math.max(0, Math.min(11, m - 1))] = total;
  } else if (tp === 'specific' || tp === 'cu the') {
    var parts = String(months || '').split(/[,;\s]+/).map(function (x) { return parseInt(x, 10); }).filter(function (n) { return n >= 1 && n <= 12; });
    if (!parts.length) return null;
    var vs = Math.round(total / parts.length);
    for (var j = 0; j < parts.length; j++) {
      t[parts[j] - 1] = (j === parts.length - 1) ? (total - vs * (parts.length - 1)) : vs;
    }
  } else if (tp === 'custom' || tp === 'tuy chon') {
    return null;
  } else {
    var vd = Math.round(total / 12);
    for (var k = 0; k < 12; k++) t[k] = vd;
    t[11] = total - vd * 11;
  }
  return t;
}

/**
 * Parse plan import AOA (array of arrays).
 * CRITICAL: blank / invalid rows must be skipped with continue semantics — never abort the whole file.
 *
 * @param {Array<Array>} aoa
 * @param {{year?:number, project?:string}} options
 * @returns {{mapped: Array, errors: Array<string>, headerRowIdx: number}}
 */
function parsePlanImportAoa(aoa, options) {
  options = options || {};
  var year = Number(options.year) || new Date().getFullYear();
  var project = options.project || 'N/A';
  var mapped = [];
  var errors = [];

  if (!aoa || !aoa.length) {
    return { mapped: mapped, errors: ['Empty sheet'], headerRowIdx: -1 };
  }

  var headerRowIdx = importFindPlanHeaderRow(aoa);
  var headers = [];
  if (headerRowIdx !== -1) {
    headers = aoa[headerRowIdx].map(function (cell) { return String(cell == null ? '' : cell).toLowerCase().trim(); });
  }

  if (headerRowIdx === -1) {
    return { mapped: mapped, errors: ["Không tìm thấy dòng tiêu đề chứa 'Mã NS'"], headerRowIdx: -1 };
  }

  for (var r = headerRowIdx + 1; r < aoa.length; r++) {
    var rowArray = aoa[r];
    if (!rowArray || !rowArray.length) continue;

    var obj = {};
    for (var j = 0; j < headers.length; j++) {
      obj[headers[j]] = rowArray[j];
    }

    var code = '';
    var note = '';
    var rowYear = year;
    var rowProject = project;
    var totalAmt = 0;
    var allocType = '';
    var targetMonths = '';
    var manualT = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    var hasManualCols = false;

    for (var key in obj) {
      if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
      var kl = String(key).toLowerCase().trim();
      var kn2 = importNormalizeHeader(kl);
      var v = obj[key];

      if (kn2.indexOf('ma') !== -1 && (kn2.indexOf('ns') !== -1 || kn2.indexOf('code') !== -1 || kn2.indexOf('ngan sach') !== -1)) {
        code = String(v == null ? '' : v).trim();
        if (code === 'undefined' || code === 'null') code = '';
      } else if (
        kn2.indexOf('tong') !== -1 || kn2.indexOf('total') !== -1 || kn2.indexOf('so tien') !== -1 ||
        (kn2.indexOf('ngan sach') !== -1 && kn2.indexOf('tong') !== -1)
      ) {
        totalAmt = parseFloat(v) || 0;
      } else if (kn2.indexOf('phan bo') !== -1 || kn2.indexOf('kieu') !== -1 || kn2.indexOf('allocation') !== -1 || kn2.indexOf('type') !== -1) {
        allocType = String(v == null ? '' : v).trim();
      } else if (kn2.indexOf('thang') !== -1 && (kn2.indexOf('cu the') !== -1 || kn2.indexOf('ap dung') !== -1 || kn2.indexOf('target') !== -1)) {
        targetMonths = String(v == null ? '' : v).trim();
      } else if (kn2.indexOf('ghi chu') !== -1 || kn2.indexOf('note') !== -1) {
        note = String(v == null ? '' : v);
      } else if (importHeaderKeyIsFy(kn2)) {
        rowYear = parseInt(v, 10) || rowYear;
      } else if (kn2.indexOf('du an') !== -1 || kn2.indexOf('project') !== -1) {
        rowProject = String(v == null ? '' : v).trim() || rowProject;
      } else {
        for (var m = 1; m <= 12; m++) {
          if (kl === 't' + m || kl === 't0' + m || kl === 't' + String(m).padStart(2, '0')) {
            manualT[m - 1] = parseFloat(v) || 0;
            if (manualT[m - 1] !== 0) hasManualCols = true;
          }
        }
      }
    }

    // Skip blank / title rows — MUST continue, not abort whole file
    if (!code) continue;

    var t;
    var budgetType = 'Monthly';
    var budgetMonth = '';
    var annualTotal = 0;

    if (totalAmt > 0 && allocType) {
      var built = importBuildBudgetAllocation(totalAmt, allocType, targetMonths);
      t = built.months;
      budgetType = built.budgetType;
      budgetMonth = built.budgetMonth;
      annualTotal = built.annualTotal;
      if (built.budgetType !== 'Annually' && importAllocateBudget(totalAmt, allocType, targetMonths) === null) {
        t = hasManualCols ? manualT : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
      }
    } else if (hasManualCols) {
      t = manualT;
      annualTotal = manualT.reduce(function (s, v) { return s + v; }, 0);
      var nz = [];
      for (var mi = 0; mi < 12; mi++) { if (manualT[mi]) nz.push(mi + 1); }
      if (nz.length === 1) { budgetType = 'Specific'; budgetMonth = String(nz[0]); }
    } else if (totalAmt > 0) {
      var built2 = importBuildBudgetAllocation(totalAmt, 'monthly', '');
      t = built2.months;
      budgetType = built2.budgetType;
      annualTotal = built2.annualTotal;
    } else {
      continue;
    }

    var allZero = budgetType !== 'Annually';
    if (budgetType === 'Annually') {
      allZero = false;
    } else {
      for (var z = 0; z < 12; z++) {
        if (t[z]) { allZero = false; break; }
      }
    }
    if (allZero) continue;

    mapped.push({
      code: code,
      note: note,
      year: rowYear,
      project: rowProject,
      budgetType: budgetType,
      budgetMonth: budgetMonth,
      annualTotal: annualTotal || totalAmt,
      T1: t[0], T2: t[1], T3: t[2], T4: t[3], T5: t[4], T6: t[5],
      T7: t[6], T8: t[7], T9: t[8], T10: t[9], T11: t[10], T12: t[11]
    });
  }

  if (!mapped.length) {
    errors.push("Không tìm thấy dữ liệu hợp lệ (cần Mã NS + Tổng/Phân bổ hoặc T01-T12)");
  }

  return { mapped: mapped, errors: errors, headerRowIdx: headerRowIdx };
}

/**
 * Parse actuals import AOA.
 */
function parseActualImportAoa(aoa, options) {
  options = options || {};
  var mapped = [];
  var errors = [];
  if (!aoa || !aoa.length) return { mapped: mapped, errors: ['Empty sheet'], headerRowIdx: -1 };

  var headerRowIdx = importFindActualHeaderRow(aoa);
  var headers = [];
  if (headerRowIdx !== -1) {
    headers = aoa[headerRowIdx].map(function (cell) { return String(cell == null ? '' : cell).trim(); });
  }

  var start;
  if (headerRowIdx === -1) {
    headerRowIdx = 0;
    headers = ['Mã NS', 'Số tiền', 'Ngày', 'Ghi chú'];
    start = 0;
  } else {
    start = headerRowIdx + 1;
  }

  for (var r = start; r < aoa.length; r++) {
    var rowArray = aoa[r];
    if (!rowArray || !rowArray.length) continue;

    var code = '';
    var amount = 0;
    var date = '';
    var note = '';
    var rowProject = options.project || '';
    var rowFy = 0;

    if (headers.length && start > headerRowIdx) {
      var obj = {};
      for (var j = 0; j < headers.length; j++) obj[headers[j]] = rowArray[j];
      for (var key in obj) {
        if (!Object.prototype.hasOwnProperty.call(obj, key)) continue;
        var kn2 = importNormalizeHeader(key);
        var v = obj[key];
        if (kn2.indexOf('ma') !== -1 && (kn2.indexOf('ns') !== -1 || kn2.indexOf('code') !== -1 || kn2.indexOf('ngan sach') !== -1)) {
          code = String(v == null ? '' : v).trim();
        } else if (kn2.indexOf('so tien') !== -1 || kn2.indexOf('amount') !== -1 || kn2 === 'tien') {
          amount = parseFloat(v) || 0;
        } else if (kn2.indexOf('ngay') !== -1 || kn2.indexOf('date') !== -1) {
          date = importFormatDateValue(v);
        } else if ((kn2.indexOf('nam') !== -1 && kn2.indexOf('fy') !== -1) || kn2.indexOf('fiscal year') !== -1) {
          rowFy = parseInt(v, 10) || 0;
        } else if (kn2.indexOf('ghi chu') !== -1 || kn2.indexOf('note') !== -1) {
          note = String(v == null ? '' : v).trim();
        } else if (kn2.indexOf('du an') !== -1 || kn2.indexOf('project') !== -1) {
          rowProject = String(v == null ? '' : v).trim();
        }
      }
    } else {
      code = String(rowArray[0] == null ? '' : rowArray[0]).trim();
      amount = parseFloat(rowArray[1]) || 0;
      date = rowArray[2] != null ? String(rowArray[2]).trim() : '';
      note = rowArray[3] != null ? String(rowArray[3]).trim() : '';
    }

    if (!code || amount <= 0) continue;
    var item = { code: code, amount: amount, date: date, note: note, project: rowProject || options.project || 'N/A' };
    if (rowFy) item.fy = rowFy;
    mapped.push(item);
  }

  if (!mapped.length) errors.push('Không tìm thấy dữ liệu chi tiêu hợp lệ');
  return { mapped: mapped, errors: errors, headerRowIdx: headerRowIdx };
}

// ========== DEBT MANAGEMENT PARSERS ==========

function importFixExcelAptName(val) {
  if (Object.prototype.toString.call(val) === '[object Date]' && !isNaN(val.getTime())) {
    var d = val.getDate();
    var m = val.getMonth() + 1;
    var y = val.getFullYear();
    return String(d).padStart(2, '0') + '.' + String(m).padStart(2, '0') + '.' + String(y).slice(-2);
  }
  return String(val == null ? '' : val).trim();
}

function importParseMoneyCell(v) {
  if (v == null || v === '') return 0;
  if (typeof v === 'number' && isFinite(v)) return v;
  // Ô tiền từng bị format Text — Sheets trả chuỗi "5,361,600" / "5.361.600", không phải số.
  if (Object.prototype.toString.call(v) === '[object Date]') return 0;
  var s = String(v).replace(/[^\d,.\-]/g, '').trim();
  if (!s || s === '-' || s === '.' || s === ',') return 0;
  var neg = s.charAt(0) === '-';
  if (neg) s = s.slice(1);
  var dots = (s.match(/\./g) || []).length;
  var commas = (s.match(/,/g) || []).length;
  if (commas > 0 && dots > 0) {
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (commas > 1 || dots > 1) {
    s = s.replace(/[.,]/g, '');
  } else if (commas === 1) {
    var frac = s.split(',')[1] || '';
    s = frac.length === 3 ? s.replace(',', '') : s.replace(',', '.');
  } else if (dots === 1) {
    var fracD = s.split('.')[1] || '';
    if (fracD.length === 3) s = s.replace('.', '');
  }
  var n = parseFloat(s);
  if (!isFinite(n)) return 0;
  return neg ? -n : n;
}

function importLooksLikePeriod(s) {
  s = String(s || '').trim();
  return /^(0?[1-9]|1[0-2])[\/\-](20\d{2}|\d{2})$/.test(s) || /^20\d{2}[\/\-](0?[1-9]|1[0-2])$/.test(s);
}

function importNormalizePeriod(s) {
  if (Object.prototype.toString.call(s) === '[object Date]' && !isNaN(s.getTime())) {
    var mm = ('0' + (s.getMonth() + 1)).slice(-2);
    var yy = String(s.getFullYear());
    return mm + '/' + yy;
  }
  if (typeof s === 'number' && isFinite(s) && s > 20000 && s < 80000) {
    var epoch = new Date(Date.UTC(1899, 11, 30));
    var dt = new Date(epoch.getTime() + Math.round(s) * 86400000);
    if (!isNaN(dt.getTime())) {
      return ('0' + (dt.getUTCMonth() + 1)).slice(-2) + '/' + dt.getUTCFullYear();
    }
  }
  s = String(s || '').trim();
  var m;
  m = s.match(/^(0?[1-9]|1[0-2])[\/\-.](20\d{2}|\d{2})$/);
  if (m) {
    var mm2 = ('0' + m[1]).slice(-2);
    var yy2 = m[2].length === 2 ? ('20' + m[2]) : m[2];
    return mm2 + '/' + yy2;
  }
  m = s.match(/^(20\d{2})[\/\-.](0?[1-9]|1[0-2])$/);
  if (m) return ('0' + m[2]).slice(-2) + '/' + m[1];
  var parsed = Date.parse(s);
  if (!isNaN(parsed)) {
    var d2 = new Date(parsed);
    if (!isNaN(d2.getTime()) && d2.getFullYear() >= 2000 && d2.getFullYear() <= 2100) {
      return ('0' + (d2.getMonth() + 1)).slice(-2) + '/' + d2.getFullYear();
    }
  }
  return s;
}

/**
 * Báo cáo công nợ cập nhật theo thời điểm (format cuối).
 * Header nhóm phí (row0) + Phải thu/Đã thu/Còn phải thu (row1).
 * Mỗi dự án có thể khác cột phí (Thu Duc / Lakeview / Maplecourt…).
 * Chỉ gộp biến thể rõ: điện+giá cũ → dien; nước+2026 → nuoc.
 * Phí xe / quản lý ô đậu tách riêng — không nuốt vào «quản lý».
 */
function importClassifyDebtFeeTitle(title, colStart) {
  var raw = String(title || '').trim();
  var kn = importNormalizeHeader(raw);

  if (kn.indexOf('dien') !== -1 && (kn.indexOf('gia cu') !== -1 || kn.indexOf('theo gia cu') !== -1 || /\bcu\b/.test(kn))) {
    return { group: 'dien', label: 'Phí điện', tone: 'old', partLabel: raw || 'Phí điện theo giá cũ' };
  }
  if (kn.indexOf('dien') !== -1) {
    return { group: 'dien', label: 'Phí điện', tone: 'new', partLabel: raw || 'Phí điện' };
  }
  if (kn.indexOf('nuoc') !== -1 && (kn.indexOf('2026') !== -1 || /\b26\b/.test(kn))) {
    return { group: 'nuoc', label: 'Phí nước', tone: 'old', partLabel: raw || 'Phí nước 2026' };
  }
  if (kn.indexOf('nuoc') !== -1) {
    return { group: 'nuoc', label: 'Phí nước', tone: 'new', partLabel: raw || 'Phí nước' };
  }
  if (kn.indexOf('rac') !== -1 || kn.indexOf('garbage') !== -1) {
    return { group: 'rac', label: 'Phí thu gom rác', tone: '', partLabel: raw || 'Phí thu gom rác sinh hoạt' };
  }

  // Ô tô / ô đậu xe — trước «quản lý» để không bị gộp nhầm (Lakeview, Maplecourt)
  var isCar =
    kn.indexOf('o to') !== -1 || kn.indexOf('oto') !== -1 ||
    kn.indexOf('o dau xe') !== -1 || kn.indexOf('xe hoi') !== -1 ||
    kn.indexOf('xe o') !== -1;
  if (isCar) {
    if (kn.indexOf('theo quy') !== -1 || (kn.indexOf('quy') !== -1 && kn.indexOf('xe') !== -1)) {
      return { group: 'xe_oto', label: 'Phí xe ô tô theo quý', tone: '', partLabel: raw || 'Phí xe ô tô theo quý' };
    }
    return { group: 'xe_odo', label: raw || 'Quản lý ô đậu xe', tone: '', partLabel: raw || 'Quản lý ô đậu xe' };
  }

  // Gửi xe / phí xe thường
  if (kn === 'gui xe' || kn.indexOf('gui xe') === 0 || kn.indexOf('phi gui xe') !== -1) {
    return { group: 'xe', label: raw || 'Gửi xe', tone: '', partLabel: raw || 'Gửi xe' };
  }
  if (kn === 'phi xe' || kn.indexOf('phi xe ') === 0 || kn === 'parking' || kn.indexOf('parking') !== -1) {
    return { group: 'xe', label: raw || 'Phí xe', tone: '', partLabel: raw || 'Phí xe' };
  }

  // Quản lý căn hộ / phí quản lý thuần
  if (kn.indexOf('quan ly') !== -1 || kn.indexOf('management') !== -1) {
    if (
      kn === 'phi quan ly' || kn === 'quan ly' ||
      kn.indexOf('can ho') !== -1 || kn.indexOf('phi quan ly can') !== -1
    ) {
      return { group: 'quan_ly', label: 'Phí quản lý', tone: '', partLabel: raw || 'Phí quản lý' };
    }
    // Biến thể quản lý khác của dự án → giữ group riêng theo slug
    var gQl = kn.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || ('fee_' + colStart);
    return { group: gQl, label: raw || gQl, tone: '', partLabel: raw || gQl };
  }

  if (kn.indexOf('xe') !== -1) {
    return { group: 'xe', label: raw || 'Phí xe', tone: '', partLabel: raw || 'Phí xe' };
  }

  var g = kn.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || ('fee_' + colStart);
  return { group: g, label: raw || g, tone: '', partLabel: raw || g };
}

function parseDebtAsOfAoa(aoa, options) {
  options = options || {};
  var mapped = [];
  var errors = [];
  if (!aoa || !aoa.length) return { mapped: [], errors: ['File trống'], feeGroups: [] };

  var headIdx = -1;
  for (var i = 0; i < Math.min(12, aoa.length); i++) {
    var row = aoa[i] || [];
    var joined = row.map(function (c) { return importNormalizeHeader(c); }).join('|');
    if (joined.indexOf('ma can') !== -1 || (joined.indexOf('ten can') !== -1 && joined.indexOf('thang') !== -1)) {
      headIdx = i;
      break;
    }
    if (joined.indexOf('stt') !== -1 && joined.indexOf('phi') !== -1) { headIdx = i; break; }
  }
  if (headIdx < 0) {
    return { mapped: [], errors: ['Không tìm thấy dòng tiêu đề (STT / Mã căn hộ / Tháng thông báo phí)'], feeGroups: [] };
  }

  var row0 = aoa[headIdx] || [];
  var row1 = aoa[headIdx + 1] || [];
  var colCode = -1, colName = -1, colMonth = -1, colStt = -1;
  for (var c = 0; c < Math.max(row0.length, row1.length, 8); c++) {
    var kn = importNormalizeHeader(row0[c] || row1[c] || '');
    if (colStt < 0 && (kn === 'stt' || kn === 'no')) colStt = c;
    if (colName < 0 && (kn.indexOf('ten can') !== -1 || kn.indexOf('ten ch') !== -1 || kn === 'ten can ho')) colName = c;
    if (colCode < 0 && (kn.indexOf('ma can') !== -1 || kn.indexOf('ma ch') !== -1 || kn.indexOf('ma can ho') !== -1)) colCode = c;
    if (colMonth < 0 && kn.indexOf('thang') !== -1 && (kn.indexOf('thong bao') !== -1 || kn.indexOf('phi') !== -1 || kn.indexOf('bc') !== -1)) colMonth = c;
  }
  if (colName < 0) colName = 1;
  if (colCode < 0) colCode = 2;
  if (colMonth < 0) colMonth = 3;

  var feeBlocks = [];
  var totalBlock = null;
  for (var fc = 0; fc < row0.length; fc++) {
    var title = String(row0[fc] || '').trim();
    if (!title) continue;
    if (fc <= Math.max(colCode, colName, colMonth, colStt < 0 ? 0 : colStt)) continue;
    var tkn = importNormalizeHeader(title);
    if (tkn === 'tong' || tkn.indexOf('tong') === 0) {
      totalBlock = { start: fc, title: title };
      continue;
    }
    feeBlocks.push({ start: fc, title: title, meta: importClassifyDebtFeeTitle(title, fc) });
  }
  if (!feeBlocks.length) {
    return { mapped: [], errors: ['Không nhận diện được nhóm phí (Phí điện, Phí nước…)'], feeGroups: [] };
  }

  var dataStart = headIdx + 1;
  for (var s = headIdx + 1; s < Math.min(headIdx + 5, aoa.length); s++) {
    var probe = importNormalizeHeader((aoa[s] || [])[feeBlocks[0].start] || '');
    var codeProbe = String((aoa[s] || [])[colCode] || '').trim();
    if (probe.indexOf('phai thu') !== -1 || probe.indexOf('(1)') !== -1 || !codeProbe) {
      dataStart = s + 1;
      continue;
    }
    break;
  }

  for (var r = dataStart; r < aoa.length; r++) {
    var line = aoa[r] || [];
    var sttCell = String(line[colStt >= 0 ? colStt : 0] || '').trim();
    var aptName = String(line[colName] || '').trim();
    var aptCode = String(line[colCode] || '').trim();
    var feeMonth = importNormalizePeriod(line[colMonth] || '');
    if (/tong\s*cong/i.test(sttCell) || /tong\s*cong/i.test(aptName)) continue;
    if (!aptCode && !aptName) continue;
    if (!aptCode) aptCode = aptName;
    if (!feeMonth) continue;

    var fees = {};
    feeBlocks.forEach(function (blk) {
      var rec = importParseMoneyCell(line[blk.start]);
      var colv = importParseMoneyCell(line[blk.start + 1]);
      var rem = importParseMoneyCell(line[blk.start + 2]);
      if (!rec && !colv && !rem) return;
      var m = blk.meta;
      if (!fees[m.group]) {
        fees[m.group] = { group: m.group, label: m.label, receivable: 0, collected: 0, remaining: 0, parts: [] };
      }
      fees[m.group].receivable += rec;
      fees[m.group].collected += colv;
      fees[m.group].remaining += rem;
      fees[m.group].parts.push({
        key: m.group + '_' + (m.tone || 'main'),
        label: m.partLabel,
        tone: m.tone || 'main',
        receivable: rec,
        collected: colv,
        remaining: rem
      });
    });

    var receivable = 0, collected = 0, remaining = 0;
    if (totalBlock) {
      receivable = importParseMoneyCell(line[totalBlock.start]);
      collected = importParseMoneyCell(line[totalBlock.start + 1]);
      remaining = importParseMoneyCell(line[totalBlock.start + 2]);
    }
    if (!receivable && !collected && !remaining) {
      Object.keys(fees).forEach(function (g) {
        receivable += fees[g].receivable;
        collected += fees[g].collected;
        remaining += fees[g].remaining;
      });
    }
    if (!receivable && !collected && !remaining && !Object.keys(fees).length) continue;

    mapped.push({
      ApartmentCode: aptCode,
      ApartmentName: aptName || aptCode,
      FeeMonth: feeMonth,
      Receivable: receivable,
      Collected: collected,
      RemainingDebt: remaining,
      FeesJson: JSON.stringify(fees)
    });
  }

  if (!mapped.length) errors.push('Không có dòng dữ liệu căn hộ hợp lệ');
  return {
    mapped: mapped,
    errors: errors,
    feeGroups: feeBlocks.map(function (b) { return b.meta; }),
    headerRowIdx: headIdx
  };
}



