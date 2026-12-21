function hubFinanceText(text) {
  if (!window.__hubFinancePart || !window.__hubFinancePart.korean) return text;
  return financeUiText(text);
}
function financeInitChart(element) {
  return echarts.init(element);
}
let monthlyCache = null;
let monthlyExpandedGroups = new Set();
let debtDbProjects = [];
function esc(s) {
  return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ==========================================
// GLOBALS & STATE
// ==========================================
let currentUser = null;
let currentRole = null;
let currentFiscalYear = (localStorage.getItem('demoPropertyFY') || new Date().getFullYear()).toString();
let currentFundFilter = '';
let currentProjectFilter = '';
let varianceGroupMode = 'code';
let projectsList = [];
let projectCatalog = [];
let catalogData = [];
let plansData = [];
let actualsData = [];
const FUND_TAB_IDS = {
  'Vận hành': 'fund-tab-ops',
  'Hoàn trả': 'fund-tab-hoantra',
  'Đầu tư': 'fund-tab-dautu',
  'Khai thác SHC': 'fund-tab-shc'
};
const FUND_ORDER = ['Vận hành', 'Bảo trì', 'Kết dư-Khác', 'Công ty'];
const FUND_PARENT_CATALOG_SEEDS = [
  { CatalogCode: 'QHT', Code: 'QHT', Name: 'Quỹ hoàn trả', L1: 'CHI PHÍ', L2: 'Quỹ hoàn trả', FastCode: '', Fund: 'Hoàn trả', GroupCode: 'QHT' },
  { CatalogCode: 'QDT', Code: 'QDT', Name: 'Quỹ đầu tư', L1: 'CHI PHÍ', L2: 'Quỹ đầu tư', FastCode: '', Fund: 'Đầu tư', GroupCode: 'QDT' },
  { CatalogCode: 'QSHC', Code: 'QSHC', Name: 'Quỹ khai thác sở hữu chung', L1: 'CHI PHÍ', L2: 'Quỹ khai thác sở hữu chung', FastCode: '', Fund: 'Khai thác SHC', GroupCode: 'QSHC' }
];

var FUND_SEED_CODES_ = { QHT: true, QDT: true, QSHC: true };

function ensureClientFundCatalogSeeds() { return undefined; }
function hubLegacyFundSeeds() {
  catalogData = catalogData || [];
  const have = Object.create(null);
  for (let i = 0; i < catalogData.length; i++) {
    const c = String(catalogData[i].CatalogCode || catalogData[i].Code || '').trim().toUpperCase();
    if (c) have[c] = true;
  }
  let added = false;
  FUND_PARENT_CATALOG_SEEDS.forEach(function (seed) {
    const code = String(seed.Code).toUpperCase();
    if (have[code]) return;
    catalogData.push(Object.assign({}, seed));
    have[code] = true;
    added = true;
  });
  if (added) invalidateBudgetWizardCaches_();
}

/** Gộp mã từ plans vào catalog — tránh list chỉ còn 3 mã quỹ mẹ khi sheet catalog mỏng. */
function mergeCatalogFromPlans_() {
  catalogData = catalogData || [];
  catalogData.forEach(function (row) { if (row && !row.PlanMerged) row.SheetCatalog = true; });
  const have = Object.create(null);
  for (let i = 0; i < catalogData.length; i++) {
    const c = String(catalogData[i].CatalogCode || catalogData[i].Code || '').trim().toUpperCase();
    if (c) have[c] = true;
  }
  let added = 0;
  (plansData || []).forEach(function (p) {
    if (!p || !p.Code) return;
    const code = String(p.Code).trim();
    const up = code.toUpperCase();
    if (!up || have[up]) return;
    catalogData.push({
      CatalogCode: code,
      Code: code,
      Name: p.Name || '',
      PlanMerged: true,
      L1: p.L1 || 'CHI PHÍ',
      L2: p.L2 || 'Khác',
      FastCode: p.FastCode || '',
      Fund: p.Fund || '',
      GroupCode: p.GroupCode || p.ParentCode || ''
    });
    have[up] = true;
    added++;
  });
  if (added) invalidateBudgetWizardCaches_();
  return added;
}

function catalogExpenseCount_() {
  let n = 0;
  (catalogData || []).forEach(function (c) {
    const code = String(c.CatalogCode || c.Code || '').trim().toUpperCase();
    if (!code || FUND_SEED_CODES_[code]) return;
    if (isRevenueL1(c.L1)) return;
    n++;
  });
  return n;
}

function catalogLooksIncomplete_() {
  if (catalogExpenseCount_() >= 8) return false;
  let planCodes = 0;
  const seen = Object.create(null);
  (plansData || []).forEach(function (p) {
    if (!p || !p.Code || isRevenueL1(p.L1)) return;
    const up = String(p.Code).trim().toUpperCase();
    if (!up || FUND_SEED_CODES_[up] || seen[up]) return;
    seen[up] = true;
    planCodes++;
  });
  return planCodes > catalogExpenseCount_();
}

/** Cache chỉ số cho wizard tạo ngân sách — tránh quét plans/catalog mỗi lần click. */
let _bwCache = { catFp: '', planFp: '', byCode: null, expenseRows: null, groups: null, parentByKey: null, planCodes: null };
let _bwFundCatalogEnsured = false;
let _bwDraftListSig = '';

function invalidateBudgetWizardCaches_() {
  _bwCache = { catFp: '', planFp: '', byCode: null, expenseRows: null, groups: null, parentByKey: null, planCodes: null };
  _bwDraftListSig = '';
}

function bwCatalogFingerprint_() {
  const rows = catalogData || [];
  let h = String(rows.length);
  const step = Math.max(1, Math.floor(rows.length / 24) || 1);
  for (let i = 0; i < rows.length; i += step) {
    const c = rows[i];
    h += '|' + (c.CatalogCode || c.Code || '') + ':' + (c.L2 || '');
  }
  return h;
}

function bwEnsureCatalogIndex_() {
  const fp = bwCatalogFingerprint_();
  if (_bwCache.byCode && _bwCache.catFp === fp) return _bwCache;
  const byCode = Object.create(null);
  const expenseRows = [];
  (catalogData || []).forEach(function (c) {
    const code = String(c.CatalogCode || c.Code || '').trim();
    if (code) byCode[code.toUpperCase()] = c;
    if (!isRevenueL1(c.L1)) expenseRows.push(c);
  });
  const groupItems = Object.create(null);
  const groups = [];
  expenseRows.forEach(function (c) {
    const key = budgetCodeGroupKey(c);
    if (!groupItems[key]) {
      groupItems[key] = { key: key, l2: c.L2 || 'Khác', fund: expenseFundOf(c), items: [] };
      groups.push(groupItems[key]);
    }
    groupItems[key].items.push(c);
  });
  const parentByKey = Object.create(null);
  groups.forEach(function (g) {
    g.parentCode = inferParentBudgetCode(g.items) || '';
    parentByKey[g.key] = g.parentCode;
  });
  groups.sort(function (a, b) {
    const fo = fundOrderIndex(a.fund) - fundOrderIndex(b.fund);
    if (fo) return fo;
    const pa = String(a.parentCode || '');
    const pb = String(b.parentCode || '');
    if (pa && pb && pa !== pb) return pa.localeCompare(pb, 'vi');
    return String(a.l2).localeCompare(String(b.l2), 'vi');
  });
  _bwCache = {
    catFp: fp,
    planFp: '',
    byCode: byCode,
    expenseRows: expenseRows,
    groups: groups,
    parentByKey: parentByKey,
    planCodes: null
  };
  return _bwCache;
}

/** Set mã đã có NS trong dự án + năm TC (O(1) lookup khi vẽ list). */
function bwPlanCodeSet_(project, fy) {
  const proj = normProject(project || '');
  const year = normalizeFiscalYear(fy) || 0;
  const planFp = dataFingerprint(plansData, []) + '|' + proj + '|' + year;
  if (_bwCache.planCodes && _bwCache.planFp === planFp) return _bwCache.planCodes;
  const set = Object.create(null);
  (plansData || []).forEach(function (p) {
    if (!p || !p.Code) return;
    if (p.Status === 'Deleted' || p.Status === 'Not Configured') return;
    if (normalizeFiscalYear(p.FiscalYear) !== year) return;
    if (proj && normProject(p.Project) !== proj) return;
    set[p.Code] = true;
  });
  _bwCache.planFp = planFp;
  _bwCache.planCodes = set;
  return set;
}

function fundTone(fund) {
  const f = String(fund || '').trim();
  if (f === 'Vận hành') {
    return {
      row: 'bg-violet-50 border-violet-100',
      chevron: 'text-violet-600',
      code: 'bg-violet-100 text-violet-900 border-violet-200',
      badge: 'bg-violet-100 text-violet-800 border-violet-200'
    };
  }
  if (f === 'Hoàn trả') {
    return {
      row: 'bg-amber-50 border-amber-100',
      chevron: 'text-amber-700',
      code: 'bg-amber-100 text-amber-950 border-amber-200',
      badge: 'bg-amber-100 text-amber-900 border-amber-200'
    };
  }
  if (f === 'Đầu tư') {
    return {
      row: 'bg-emerald-50 border-emerald-100',
      chevron: 'text-emerald-700',
      code: 'bg-emerald-100 text-emerald-950 border-emerald-200',
      badge: 'bg-emerald-100 text-emerald-900 border-emerald-200'
    };
  }
  if (f === 'Khai thác SHC') {
    return {
      row: 'bg-teal-50 border-teal-100',
      chevron: 'text-teal-700',
      code: 'bg-teal-100 text-teal-950 border-teal-200',
      badge: 'bg-teal-100 text-teal-900 border-teal-200'
    };
  }
  return {
    row: 'bg-slate-50 border-slate-200',
    chevron: 'text-slate-500',
    code: 'bg-white text-slate-800 border-slate-200',
    badge: 'bg-slate-100 text-slate-700 border-slate-200'
  };
}

function fundOrderIndex(fund) {
  const i = FUND_ORDER.indexOf(String(fund || '').trim());
  return i >= 0 ? i : 99;
}
let userAssignedProjects = [];
let userPmsProjectIds = [];
let debtViewerOnly = false;

let chartBudgetActual = null;
let chartCashflow = null;
let chartPieL1 = null;
let chartApproval = null;
let activeTab = 'tab-plans';
let plansPage = 1;
let actualsPage = 1;
const PLANS_PAGE_SIZE = 40;
const ACTUALS_PAGE_SIZE = 50;
let featherScheduled = null;
const _libPromises = {};

function loadScript(src, globalName) {
  if (globalName && typeof window[globalName] !== 'undefined') return Promise.resolve();
  if (_libPromises[src]) return _libPromises[src];
  _libPromises[src] = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Failed to load ' + src));
    document.head.appendChild(s);
  });
  return _libPromises[src];
}
function loadVendorLibrary(name, globalName) { return hubLoadVendorLibrary(name, globalName); }
function ensureXLSX() {
  return loadVendorLibrary('XLSX','XLSX');
}
function ensureEcharts() {
  return loadVendorLibrary('echarts','echarts');
}
function ensureHtml2pdf() {
  return loadVendorLibrary('html2pdf','html2pdf');
}
function ensureHtml2canvas() {
  return loadVendorLibrary('html2canvas','html2canvas');
}
function ensureJsPdf() {
  if ((window.jspdf && window.jspdf.jsPDF) || window.jsPDF) return Promise.resolve();
  return loadVendorLibrary('jspdf','jspdf');
}
function ensurePdfLib() {
  return loadVendorLibrary('PDFLib','PDFLib');
}
function ensureExcelJS() {
  return loadVendorLibrary('ExcelJS','ExcelJS');
}

/** google.script.run rejects Date(invalid), undefined, NaN, and non-plain objects from SheetJS. */
function sanitizeCellForGas(v) {
  if (v == null) return '';
  const t = typeof v;
  if (t === 'string' || t === 'boolean') return v;
  if (t === 'number') return isFinite(v) ? v : '';
  if (t === 'function') return '';
  if (Object.prototype.toString.call(v) === '[object Date]') {
    if (isNaN(v.getTime())) return '';
    const y = v.getFullYear();
    const m = ('0' + (v.getMonth() + 1)).slice(-2);
    const d = ('0' + v.getDate()).slice(-2);
    return y + '-' + m + '-' + d;
  }
  if (t === 'object') {
    if (v.t === 'e') return '';
    if (v.w != null && v.w !== '') return String(v.w);
    if (v.v != null && typeof v.v !== 'object') return sanitizeCellForGas(v.v);
    if (typeof v.text === 'string') return v.text;
    if (Array.isArray(v)) return v.map(sanitizeCellForGas).join(' ');
    return '';
  }
  return String(v);
}

function sanitizeAoaForGas(aoa) {
  if (!Array.isArray(aoa)) return [];
  const out = [];
  for (let r = 0; r < aoa.length; r++) {
    const row = aoa[r];
    if (row == null) continue;
    if (!Array.isArray(row)) {
      const cell = sanitizeCellForGas(row);
      if (cell !== '') out.push([cell]);
      continue;
    }
    const clean = [];
    let has = false;
    for (let c = 0; c < row.length; c++) {
      const cell = sanitizeCellForGas(row[c]);
      clean.push(cell);
      if (cell !== '' && cell !== null) has = true;
    }
    if (has) out.push(clean);
  }
  return out;
}

function readExcelAoaFromBuffer(buf) {
  const wb = XLSX.read(buf, {
    type: 'array',
    cellDates: false,
    raw: true,
    cellStyles: false,
    sheetStubs: false,
    bookVBA: false,
    bookProps: false,
    bookSheets: false
  });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  const aoa = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    blankrows: false,
    raw: true
  });
  return sanitizeAoaForGas(aoa);
}

function yieldToUi() {
  return new Promise(function (resolve) { setTimeout(resolve, 0); });
}

function scheduleFeatherIcons() {
  if (featherScheduled) return;
  if (activeTab === 'tab-monthly') return;
  featherScheduled = requestAnimationFrame(() => {
    featherScheduled = null;
    if (typeof feather !== 'undefined') feather.replace();
  });
}

function dataFingerprint(plans, actuals) {
  const pl = plans || [];
  const al = actuals || [];
  let ps = 0, as = 0;
  for (let i = 0; i < pl.length; i++) ps += Number(pl[i].TotalBudget) || 0;
  for (let i = 0; i < al.length; i++) as += Number(al[i].Amount) || 0;
  return pl.length + '|' + al.length + '|' + Math.round(ps) + '|' + Math.round(as);
}

function buildPlansByCode(plans) {
  const m = new Map();
  (plans || []).forEach(p => {
    if (!p.Code) return;
    if (!m.has(p.Code)) m.set(p.Code, []);
    m.get(p.Code).push(p);
  });
  return m;
}

let _scopeMemo = null;
function scopeMemoKey() {
  return [
    currentFiscalYear,
    currentProjectFilter || '',
    currentRole || '',
    (userAssignedProjects || []).join('|'),
    (userPmsProjectIds || []).join('|'),
    dataFingerprint(plansData, actualsData)
  ].join('\0');
}
function invalidateScopeMemo() {
  _scopeMemo = null;
  monthlyCache = null;
  invalidateBudgetWizardCaches_();
}

function initFiscalYearSelect() {
  const sel = document.getElementById('fiscal-year-select');
  if (!sel) return;
  const y = new Date().getFullYear();
  sel.innerHTML = '';
  const years = new Set([Number(currentFiscalYear)]);
  for (let i = y - 2; i <= y + 2; i++) years.add(i);
  [...years].sort((a, b) => a - b).forEach(i => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = String(i);
    if (String(i) === String(currentFiscalYear)) opt.selected = true;
    sel.appendChild(opt);
  });
}

function onFiscalYearChange() {
  const sel = document.getElementById('fiscal-year-select');
  const next = (sel && sel.value) || new Date().getFullYear().toString();
  if (String(next) === String(currentFiscalYear)) return;
  currentFiscalYear = String(next);
  localStorage.setItem('demoPropertyFY', currentFiscalYear);
  plansPage = 1;
  actualsPage = 1;
  monthlyCache = null;
  invalidateScopeMemo();
  syncReportFyLabels();
  showToast('Năm TC ' + currentFiscalYear);
  renderForTab(activeTab);
  try { parent.postMessage({ type: 'ap:year', year: String(currentFiscalYear) }, window.location.origin); } catch (e) {}
  if (typeof activeTab === 'string' && activeTab === 'tab-dashboard') {
    requestAnimationFrame(() => {
      [chartBudgetActual, chartCashflow, chartPieL1, chartApproval].forEach(c => c?.resize());
    });
  }
}

function hubSetYear(year) {
  var next = String(year || '').trim();
  if (!/^[0-9]{4}$/.test(next)) return;
  var sel = document.getElementById('fiscal-year-select');
  if (sel) {
    if (![].some.call(sel.options, function (o) { return o.value === next; })) {
      var option = document.createElement('option');
      option.value = next;
      option.textContent = next;
      sel.appendChild(option);
    }
    if (sel.value !== next) sel.value = next;
  }
  if (String(currentFiscalYear) !== next) onFiscalYearChange();
  else { try { parent.postMessage({ type: 'ap:year', year: next }, window.location.origin); } catch (e) {} }
  var debt = document.getElementById('debt-year-filter');
  if (!debt) return;
  if (![].some.call(debt.options, function (o) { return o.value === next; })) {
    var debtOption = document.createElement('option');
    debtOption.value = next;
    debtOption.textContent = next;
    debt.appendChild(debtOption);
  }
  if (debt.value !== next) {
    debt.value = next;
    if (window.__hubFinancePart && window.__hubFinancePart.debt) onDebtYearChange();
  }
}
function getPendingActualsForView() {
  return getFilteredActuals().filter(a => a.Status === 'Pending');
}
function getPendingPlansForView() {
  // Cùng nguồn với hàng chờ: theo dự án, mọi năm TC (không bị ẩn vì đang xem năm khác).
  return getPendingPlansForQueue();
}

function normProject(v) { return String(v || 'N/A').trim() || 'N/A'; }

/** Tên dự án hiển thị — cùng tên database công nợ, bỏ tiền tố «Revenue | ». Giữ dấu «-» trong tên. */
function canonicalProjectLabel(raw) {
  let s = String(raw || '').replace(/\.(xlsx|xls|csv|gsheet)$/i, '').trim();
  s = s.replace(/^revenue\s*\|\s*/i, '').trim();
  s = s.replace(/_+/g, ' ');
  s = s.replace(/\b(database|data\s*base|công\s*nợ|cong\s*no|google\s*sheet|copy\s*of)\b/ig, ' ');
  s = s.replace(/\s+/g, ' ').trim();
  return s || String(raw || '').trim();
}

function isRealDebtSpreadsheetId(id) {
  const s = String(id || '').trim();
  return !!s && s.indexOf('budget:') !== 0 && s.length >= 20;
}

function sameProjectName(a, b) {
  return normProject(canonicalProjectLabel(a)).toLowerCase() === normProject(canonicalProjectLabel(b)).toLowerCase();
}
function normalizeFiscalYear(val) {
  if (val == null || val === '') return 0;
  if (typeof val === 'number' && isFinite(val)) {
    const n = Math.floor(val);
    if (n >= 1900 && n <= 2100) return n;
  }
  const s = String(val).trim();
  if (/^(19|20)\d{2}-\d{2}-\d{2}/.test(s)) {
    if (s.includes('T')) {
      const d = new Date(s);
      if (!isNaN(d.getTime())) return d.getFullYear();
    }
    return parseInt(s.substring(0, 4), 10);
  }
  const fyMatch = s.match(/(?:FY\s*)?(20\d{2})/i);
  if (fyMatch) return parseInt(fyMatch[1], 10);
  if (/^(19|20)\d{2}$/.test(s)) return parseInt(s, 10);
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.getFullYear();
  const n = parseInt(s, 10);
  return (n >= 1900 && n <= 2100) ? n : 0;
}
function rowMatchesFy(row, fy) {
  const y = normalizeFiscalYear(row.FiscalYear);
  if (y) return y === fy;
  return false;
}
function planChartLabel(p) {
  const code = String(p.Code || '');
  if (currentProjectFilter) return code;
  const pr = normProject(p.Project);
  return pr && pr !== 'N/A' ? code + ' · ' + pr : code;
}
function matchesPmProjectScope(project) {
  if (currentRole !== 'Project Manager') return true;
  if (!userAssignedProjects || !userAssignedProjects.length) return true;
  const p = normProject(project);
  return userAssignedProjects.some(function (ap) { return sameProjectName(ap, p); });
}

function debtViewerAllowedLabels() {
  if (currentRole !== 'Debt Viewer') return null;
  const labels = [];
  function pushLabel(raw) {
    const label = canonicalProjectLabel(raw);
    if (!label || normProject(label) === 'N/A') return;
    if (!labels.some(function (x) { return sameProjectName(x, label); })) labels.push(label);
  }
  const allowPid = Object.create(null);
  (userPmsProjectIds || []).forEach(function (id) {
    const n = String(id).replace(/\D/g, '');
    if (n) allowPid[n] = true;
  });
  // Phạm vi tài khoản: PID số (364…) hoặc tên dự án NS (Harbor / Central / Green Home…)
  (userAssignedProjects || []).forEach(function (raw) {
    const s = String(raw || '').trim();
    if (!s) return;
    if (/[a-zA-ZÀ-ỹ]/.test(s)) pushLabel(s);
    else {
      const n = s.replace(/\D/g, '');
      if (n) allowPid[n] = true;
    }
  });
  const source = [].concat(projectCatalog || [], debtDbProjects || []);
  source.forEach(function (p) {
    const pid = String(p.pmsProjectId || '').replace(/\D/g, '');
    if (!pid || !allowPid[pid]) return;
    pushLabel(p.label || p.name || p.fileName);
  });
  // Chỉ còn PID, chưa map được tên file DB → dùng PID tạm
  if (!labels.length) {
    Object.keys(allowPid).forEach(function (pid) { pushLabel(pid); });
  }
  return labels;
}

function matchesDebtViewerProject(project) {
  if (currentRole !== 'Debt Viewer') return true;
  const labels = debtViewerAllowedLabels();
  if (!labels || !labels.length) return false;
  return labels.some(function (label) { return sameProjectName(label, project); });
}

function scopeLoadedFinanceData() {
  if (currentRole !== 'Debt Viewer') return;
  if (!(debtViewerAllowedLabels() || []).length) return;
  plansData = (plansData || []).filter(function (p) { return matchesDebtViewerProject(p.Project); });
  actualsData = (actualsData || []).filter(function (a) { return matchesDebtViewerProject(a.Project); });
  projectsList = (projectsList || []).filter(function (name) { return matchesDebtViewerProject(name); });
}

function getFyScopedPlans() {
  const k = scopeMemoKey();
  if (_scopeMemo && _scopeMemo.key === k && _scopeMemo.fyPlans) return _scopeMemo.fyPlans;
  const fy = normalizeFiscalYear(currentFiscalYear) || new Date().getFullYear();
  let f = plansData.filter(p => rowMatchesFy(p, fy));
  if (currentProjectFilter) {
    f = f.filter(p => sameProjectName(p.Project, currentProjectFilter));
  }
  if (currentRole === 'Project Manager' && userAssignedProjects.length) {
    f = f.filter(p => matchesPmProjectScope(p.Project));
  }
  if (currentRole === 'Debt Viewer') {
    f = f.filter(p => matchesDebtViewerProject(p.Project));
  }
  if (!_scopeMemo || _scopeMemo.key !== k) _scopeMemo = { key: k, fyPlans: f, spendApproved: null };
  else _scopeMemo.fyPlans = f;
  return f;
}
function getSpendContext(opts) {
  opts = opts || {};
  const fy = normalizeFiscalYear(opts.fy != null ? opts.fy : currentFiscalYear) || new Date().getFullYear();
  let actuals = actualsData.filter(a => {
    const y = normalizeFiscalYear(a.FiscalYear);
    if (y) return y === fy;
    if (a.Date) return String(a.Date).startsWith(String(fy));
    return false;
  });
  const project = opts.project != null ? opts.project : currentProjectFilter;
  if (project) actuals = actuals.filter(a => sameProjectName(a.Project, project));
  if (currentRole === 'Project Manager' && userAssignedProjects.length) {
    actuals = actuals.filter(a => matchesPmProjectScope(a.Project));
  }
  if (currentRole === 'Debt Viewer') {
    actuals = actuals.filter(a => matchesDebtViewerProject(a.Project));
  }
  if (opts.status) actuals = actuals.filter(a => a.Status === opts.status);
  if (opts.month) {
    const mf = Number(opts.month);
    actuals = actuals.filter(a => {
      const m = a.Month ? Number(a.Month) : (a.Date ? new Date(a.Date).getMonth() + 1 : 0);
      return m === mf;
    });
  }
  if (opts.fund) {
    const planKeys = new Set(
      getPlansView('dashboard').filter(p => expenseFundOf(p) === opts.fund).map(p => planMatchKey(p))
    );
    actuals = actuals.filter(a => planKeys.has(actualMatchKey(a)));
  }
  return { actuals, spendMap: buildPlanSpendMap(actuals), fy };
}

function getFyScopedActuals() {
  return getSpendContext().actuals;
}

function getPlansView(mode) {
  let f = getFyScopedPlans();
  if (!mode || mode === 'dashboard' || mode === 'export') return f;
  if (mode === 'table') {
    const s = (document.getElementById('plans-search')?.value || '').trim().toLowerCase();
    if (s) f = f.filter(p => (p.Code||'').toLowerCase().includes(s) || (p.Name||'').toLowerCase().includes(s) || (p.L2||'').toLowerCase().includes(s) || (p.FastCode||'').toLowerCase().includes(s));
    const l1 = document.getElementById('plans-l1-filter')?.value || '';
    if (l1) f = f.filter(p => (p.L1||'').includes(l1));
    const fund = document.getElementById('plans-fund-filter')?.value || '';
    if (fund) f = f.filter(p => expenseFundOf(p) === fund);
    const st = document.getElementById('plans-status-filter')?.value || '';
    if (st) f = f.filter(p => p.Status === st);
    if (document.getElementById('hide-empty')?.checked) f = f.filter(p => p.Status !== 'Not Configured');
  } else if (mode === 'variance') {
    const st = document.getElementById('variance-status-filter')?.value || 'approved';
    f = f.filter(p => p.Status !== 'Not Configured' && (Number(p.TotalBudget) || 0) > 0);
    if (st === 'approved') f = f.filter(p => p.Status === 'Approved');
    else if (st === 'pending') f = f.filter(p => p.Status === 'Pending');
    else f = f.filter(p => p.Status === 'Approved' || p.Status === 'Pending');
  }
  return f;
}

function renderForTab(tabId) {
  if (tabId === 'tab-operations') { renderOperationsReport(); return; }
  syncReportFyLabels();
  renderFinancePosition();
  if (tabId === 'tab-plans') {
    updatePlansSummary();
    renderPlans();
  } else if (tabId === 'tab-actuals') {
    renderActuals();
    updateApproveAllActualsButton();
  } else if (tabId === 'tab-dashboard') {
    updateDashboard();
  } else if (tabId === 'tab-variance') {
    renderVariance();
  } else if (tabId === 'tab-monthly') {
    renderMonthlyDetail();
  } else if (tabId === 'tab-admin') {
    renderUsers();
  } else if (tabId === 'tab-audit') {
    renderAuditLog();
  }
  scheduleFeatherIcons();
}

function financeDataCacheKey() {
  return 'demoPropertyFinanceData:' + String(currentUser || '').toLowerCase();
}
function invalidateDataCache() {
  try {
    localStorage.removeItem('demoPropertyFinanceData');
    localStorage.removeItem(financeDataCacheKey());
  } catch (e) { /* bộ nhớ trình duyệt */ }
  invalidateScopeMemo();
}
function planMatchKey(p) { return normProject(p.Project) + '|' + String(p.Code || ''); }
function actualMatchKey(a) { return normProject(a.Project) + '|' + String(a.Code || ''); }
function isRevenueL1(l1) { return String(l1 || '').toUpperCase().includes('DOANH THU'); }
function isExpenseL1(l1) { return String(l1 || '').toUpperCase().includes('CHI PH'); }

function buildPlanSpendMap(actuals) {
  const sm = {};
  (actuals || []).forEach(a => {
    const k = actualMatchKey(a);
    sm[k] = (sm[k] || 0) + (Number(a.Amount) || 0);
  });
  return sm;
}

function getSpentForPlan(p, spendMap) {
  return spendMap[planMatchKey(p)] || 0;
}

function findPlanForActual(a, plans) {
  const proj = normProject(a.Project);
  return (plans || []).find(p => p.Code === a.Code && normProject(p.Project) === proj)
    || (plans || []).find(p => p.Code === a.Code && normProject(p.Project) === 'N/A' && proj === 'N/A');
}

function syncReportFyLabels() {
  document.querySelectorAll('.report-fy-label').forEach(el => { el.textContent = currentFiscalYear; });
  const ht = document.getElementById('header-fy-badge');
  if (ht) ht.textContent = 'Năm TC ' + currentFiscalYear;
}

// Debounce utility
function debounce(fn, delay) {
  let timer;
  return function(...args) { clearTimeout(timer); timer = setTimeout(() => fn.apply(this, args), delay); };
}
const debouncedRenderPlans = debounce(renderPlans, 120);
const debouncedCheckBudget = debounce(checkBudget, 300);
const debouncedRenderBudgetCodeList = debounce(function () { renderBudgetCodeList(); }, 120);
const debouncedRenderBudgetWizard = debounce(function () { renderBudgetWizard(); }, 80);
const debouncedRenderSpendBudgetList = debounce(function () { renderSpendBudgetList(); }, 120);

function showLoading(msg, stage) {
  const el = document.getElementById('loading-message');
  if (el) el.textContent = msg || 'Đang đồng bộ dữ liệu...';
  const stageEl = document.getElementById('loading-stage');
  if (stageEl) stageEl.textContent = stage || 'Đang xử lý…';
  document.getElementById('loading-indicator')?.classList.remove('hidden');
  setLoadingProgress(12, msg, stage);
}
function setLoadingProgress(pct, msg, stage) {
  const p = Math.min(100, Math.max(0, Math.round(Number(pct) || 0)));
  const bar = document.getElementById('loading-bar');
  if (bar) {
    bar.style.transition = 'width 0.35s ease';
    bar.style.width = p + '%';
  }
  const inner = document.getElementById('loading-bar-inner');
  if (inner) inner.style.width = p + '%';
  const pctEl = document.getElementById('loading-percent');
  if (pctEl) pctEl.textContent = p + '%';
  if (msg) {
    const el = document.getElementById('loading-message');
    if (el) el.textContent = msg;
  }
  if (stage != null) {
    const stageEl = document.getElementById('loading-stage');
    if (stageEl) stageEl.textContent = stage;
  }
}
function hideLoading() {
  setLoadingProgress(100, null, 'Hoàn tất');
  setTimeout(() => {
    document.getElementById('loading-indicator')?.classList.add('hidden');
    const bar = document.getElementById('loading-bar');
    if (bar) bar.style.width = '0%';
    const inner = document.getElementById('loading-bar-inner');
    if (inner) inner.style.width = '0%';
    const pctEl = document.getElementById('loading-percent');
    if (pctEl) pctEl.textContent = '0%';
  }, 280);
}

function runGas(methodName) {
  const args = Array.prototype.slice.call(arguments, 1);
  return new Promise(function (resolve, reject) {
    if (typeof google === 'undefined' || !google.script || !google.script.run) {
      reject(new Error('Chỉ chạy được trên Web App Apps Script'));
      return;
    }
    const runner = google.script.run
      .withSuccessHandler(resolve)
      .withFailureHandler(function (err) {
        reject(err instanceof Error ? err : new Error(String(err && err.message ? err.message : err)));
      });
    if (typeof runner[methodName] !== 'function') {
      reject(new Error('Không tìm thấy API: ' + methodName));
      return;
    }
    runner[methodName].apply(runner, args);
  });
}

function readPickedFiles(inputId) {
  const el = document.getElementById(inputId);
  return el && el.files ? Array.prototype.slice.call(el.files) : [];
}

function validatePickedFiles(files) {
  const list = files || [];
  if (list.length > 8) return 'Tối đa 8 tệp mỗi lần';
  for (let i = 0; i < list.length; i++) {
    if (list[i].size > 8 * 1024 * 1024) return list[i].name + ' lớn hơn 8 MB';
  }
  return '';
}

function formatFileSize(n) {
  const v = Number(n) || 0;
  if (v < 1024) return v + ' B';
  if (v < 1024 * 1024) return Math.max(1, Math.round(v / 1024)) + ' KB';
  return (v / (1024 * 1024)).toFixed(1) + ' MB';
}

function fileChipsHtml(files, err) {
  if (err) return '<div class="text-[11px] font-medium text-rose-600">' + esc(err) + '</div>';
  const list = files || [];
  if (!list.length) return '';
  return list.map(function (f) {
    return '<span class="file-chip"><span class="truncate max-w-[14rem]">' + esc(f.name) + '</span><span class="text-slate-400">' + formatFileSize(f.size) + '</span></span>';
  }).join('');
}

function renderPickedFiles(inputId, labelId) {
  const box = document.getElementById(labelId);
  if (!box) return;
  const files = readPickedFiles(inputId);
  box.innerHTML = fileChipsHtml(files, validatePickedFiles(files));
}

function readFileAsBase64(file) {
  return new Promise(function (resolve, reject) {
    const reader = new FileReader();
    reader.onload = function () {
      const data = String(reader.result || '');
      const i = data.indexOf(',');
      resolve(i >= 0 ? data.slice(i + 1) : data);
    };
    reader.onerror = function () { reject(new Error('Không đọc được ' + file.name)); };
    reader.readAsDataURL(file);
  });
}

async function uploadFinanceFiles(files, label) {
  const lines = [];
  const list = files || [];
  for (let i = 0; i < list.length; i++) {
    const file = list[i];
    const base64 = await readFileAsBase64(file);
    const res = await runGas('saveFinanceAttachment', {
      name: file.name,
      mimeType: file.type || 'application/octet-stream',
      base64: base64,
      label: label || ''
    });
    if (!res || !res.success) throw new Error((res && res.error) || file.name);
    lines.push(res.name + ' | ' + res.url);
  }
  return lines.join('\n');
}

function attachmentLinksHtml(raw) {
  const lines = String(raw || '').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
  if (!lines.length) return '';
  return lines.map(function (line) {
    const parts = line.split('|');
    const left = (parts[0] || '').trim();
    const right = (parts[1] || '').trim();
    const href = /^https?:/i.test(right) || /^\/api\/finance-attachment\?key=/.test(right) ? right : (/^https?:/i.test(left) ? left : '');
    if (!href) return '';
    const name = /^https?:/i.test(left) ? 'Chứng từ' : left;
    return '<a href="' + esc(href) + '" target="_blank" rel="noopener" class="file-chip text-violet-700 hover:border-violet-300">' + esc(name) + '</a>';
  }).filter(Boolean).join('');
}

function showToast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  const border = type === 'success' ? 'border-emerald-500' : type === 'info' ? 'border-violet-500' : 'border-rose-500';
  const icon = type === 'success'
    ? '<i data-feather="check-circle" class="w-4 h-4 text-emerald-500 flex-shrink-0"></i>'
    : type === 'info'
      ? '<i data-feather="info" class="w-4 h-4 text-violet-500 flex-shrink-0"></i>'
      : '<i data-feather="alert-triangle" class="w-4 h-4 text-rose-500 flex-shrink-0"></i>';
  toast.className = 'flex items-start gap-2.5 px-4 py-3 rounded-xl bg-white border-l-4 ' + border + ' text-slate-700 text-xs font-medium transform transition-all duration-300 translate-y-10 opacity-0';
  toast.innerHTML = icon + '<span class="leading-snug pt-0.5">' + esc(String(msg)) + '</span>';
  container.appendChild(toast);
  scheduleFeatherIcons();
  requestAnimationFrame(() => { toast.classList.remove('translate-y-10', 'opacity-0'); });
  const ttl = type === 'info' ? 4200 : 3200;
  setTimeout(() => {
    toast.classList.add('opacity-0', 'translate-x-10');
    setTimeout(() => toast.remove(), 300);
  }, ttl);
}

function formatN(amount) {
  if (!amount || amount === 0) return '—';
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount);
}
function formatR(amount) {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(amount || 0);
}
function formatShort(amount) {
  if (!amount) return '0';
  const a = Math.abs(amount);
  const n = (d) => (amount / d).toFixed(1).replace('.', ',');
  if (a >= 1e9) return n(1e9) + ' tỷ';
  if (a >= 1e6) return n(1e6) + ' tr';
  if (a >= 1e3) return Math.round(amount / 1e3).toLocaleString('vi-VN') + ' nghìn';
  return String(Math.round(amount));
}

function formatCurrencyInput(input) {
  let val = input.value.replace(/\D/g, '');
  if (val !== '') {
    val = parseInt(val, 10).toLocaleString('en-US');
  }
  input.value = val;
}
function getRawAmount(id) {
  const val = document.getElementById(id).value;
  return parseFloat(String(val).replace(/[^\d]/g, '')) || 0;
}

function getStatusBadge(status) { return hubStatusBadge(status); }
function hubLegacyStatusBadge(status) {
  switch (status) {
    case 'Pending': return '<span class="badge badge-pending">Chờ duyệt</span>';
    case 'Approved': return '<span class="badge badge-approved">Đã duyệt</span>';
    case 'Rejected': return '<span class="badge badge-rejected">Từ chối</span>';
    case 'Not Configured': return '<span class="badge badge-notconfig">Chưa cấu hình</span>';
    default: return '<span class="text-[10px] text-slate-300">—</span>';
  }
}
function getOverspendBadge(type, reason) { return hubBrOverspendBadge(type, reason); }
function hubLegacyOverspendBadge(type, reason) {
  if (!type) return '';
  const tip = esc(reason || '');
  if (type === 'freeze_year') return '<span class="badge-overspend badge-over-freeze" title="' + tip + '">Đóng NS tháng</span>';
  if (type === 'over_year') return '<span class="badge-overspend badge-over-year" title="' + tip + '">Vượt năm</span>';
  return '<span class="badge-overspend badge-over-other" title="' + tip + '">Giải trình</span>';
}
function getL1Badge(l1) {
  if (!l1) return '';
  if (l1.includes('DOANH THU')) return '<span class="text-[9px] font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-100">DT</span>';
  if (l1.includes('CHI PHÍ')) return '<span class="text-[9px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.5 rounded border border-rose-100">CP</span>';
  return '';
}

// ==========================================
// API
// ==========================================
function runGoogleScript(fn, ...args) {
  return new Promise((resolve, reject) => {
    if (typeof google === 'undefined' || !google.script || !google.script.run) {
      resolve({ success: true, data: [] }); return;
    }
    google.script.run.withSuccessHandler(resolve).withFailureHandler(reject)[fn](...args);
  });
}

var hubBudgetLoaded = false;
var hubBudgetLoading = null;
function hubEnsureBudgetData() {
  if (hubBudgetLoaded) return Promise.resolve();
  if (hubBudgetLoading) return hubBudgetLoading;
  hubBudgetLoading = fetchData(false).finally(function () { hubBudgetLoading = null; });
  return hubBudgetLoading;
}
async function fetchData(force, opts) {
  opts = opts || {};
  const quiet = !!opts.quiet;
  const CACHE_KEY = financeDataCacheKey();
  let hadCache = false;
  let cacheFp = '';

  if (force) {
    monthlyCache = null;
    invalidateScopeMemo();
    if (typeof google !== 'undefined' && google.script && google.script.run) {
      google.script.run.withFailureHandler(function () {}).invalidateFinanceCache();
    }
  }

  const cachedData = force ? null : localStorage.getItem(CACHE_KEY);
  if (cachedData) {
    try {
      const parsed = JSON.parse(cachedData);
      plansData = parsed.plans || [];
      actualsData = parsed.actuals || [];
      window.__hubSpendCached = Array.isArray(parsed.actuals);
      projectsList = parsed.projects || [];
      catalogData = parsed.catalog || [];
      if (Array.isArray(parsed.projectCatalog) && parsed.projectCatalog.length) {
        projectCatalog = parsed.projectCatalog;
      }
      cacheFp = parsed.fp || dataFingerprint(plansData, actualsData);
      hadCache = true;
      populateProjectFilter();
      renderForTab(activeTab);
      const syncEl = document.getElementById('last-sync');
      if (syncEl) syncEl.textContent = 'Cache · ' + new Date().toLocaleTimeString('vi-VN');
      setLoadingProgress(35);
    } catch (e) { /* ignore corrupt cache */ }
  }
  if ((!hadCache || force) && !quiet) showLoading('Đang tải dữ liệu…');

  try {
    setLoadingProgress(hadCache && !force ? 50 : 40);
    const [rpAll, ra] = await Promise.all([
      runGoogleScript('getAllPlansData', currentUser || ''),
      runGoogleScript('getActuals', currentUser || '')
    ]);
    setLoadingProgress(70);
    if (!rpAll || rpAll.success !== true || !Array.isArray(rpAll.plans) || !Array.isArray(rpAll.catalog)) {
      throw new Error('Kế hoạch: ' + ((rpAll && rpAll.error) || 'Phản hồi không hợp lệ'));
    }
    if (!ra || ra.success !== true || !Array.isArray(ra.data)) {
      throw new Error('Chi tiêu: ' + ((ra && ra.error) || 'Phản hồi không hợp lệ'));
    }
    hubBudgetLoaded = true;
    plansData = rpAll.plans;
    actualsData = ra.data;
    setLoadingProgress(85);
    catalogData = (rpAll && rpAll.catalog) || [];
    mergeCatalogFromPlans_();
    ensureClientFundCatalogSeeds();
    // Catalog chỉ còn mã quỹ mẹ / quá mỏng → bỏ cache local để lần sau lấy lại sheet
    if (catalogLooksIncomplete_()) {
      try { localStorage.removeItem(CACHE_KEY); } catch (eThin) { /* */ }
    }
    if (rpAll && rpAll.projects && rpAll.projects.length) {
      projectsList = rpAll.projects;
    }
    if (rpAll && Array.isArray(rpAll.projectCatalog)) {
      projectCatalog = rpAll.projectCatalog;
    }
    if (!(debtDbProjects || []).length && (projectCatalog || []).length) {
      debtDbProjects = projectCatalog.filter(function (p) {
        return isRealDebtSpreadsheetId(p.spreadsheetId || p.id);
      });
    }
    if (window.__hubFinancePart && window.__hubFinancePart.debt) renderDebtDbProjectDropdown();
    scopeLoadedFinanceData();
    populateProjectFilter();
    const newFp = dataFingerprint(plansData, actualsData);
    try {
      localStorage.removeItem('demoPropertyFinanceData');
    } catch (eClr) { /* ignore */ }
    localStorage.setItem(CACHE_KEY, JSON.stringify({
      plans: plansData, actuals: actualsData, projects: projectsList, catalog: catalogData,
      projectCatalog: projectCatalog, fp: newFp, ts: Date.now()
    }));
    setLoadingProgress(95);
    if (force || !hadCache || newFp !== cacheFp) {
      invalidateScopeMemo();
      monthlyCache = null;
      renderForTab(activeTab);
    } else {
      renderMonitorBudgetQueue();
      renderFinancePosition();
    }
    if (force && !quiet) showToast('Đã đồng bộ dữ liệu mới nhất', 'success');
    const syncEl = document.getElementById('last-sync');
    if (syncEl) syncEl.textContent = 'Cập nhật: ' + new Date().toLocaleTimeString('vi-VN');
  } catch (e) { console.error('API:', e); showToast('Lỗi đồng bộ: ' + e.message, 'error'); }
  finally {
    if (!quiet) hideLoading();
    scheduleFeatherIcons();
    requestBudgetSheetFormat();
  }
}

function requestBudgetSheetFormat() {
  if (window.__HUB_HOSTED__) return;
  if (window._budgetFormatAsked) return;
  if (!(currentRole === 'Admin' || currentRole === 'Monitor' || currentRole === 'Project Manager' || (currentRole === 'Debt Viewer' && !debtViewerOnly))) return;
  window._budgetFormatAsked = true;
  runGas('ensureBudgetPlanFormat', currentUser).then(function () {
    // Catalog vừa bổ sung QHT/QDT/QSHC — tải lại để hiện trong tạo NS
    return fetchData(true, { quiet: true });
  }).catch(function () {});
}

function forceSyncData() {
  const buttons = document.querySelectorAll('.btn-force-sync, #btn-force-sync');
  buttons.forEach(function (btn) { btn.classList.add('sync-spinning'); });
  fetchData(true).finally(function () {
    buttons.forEach(function (btn) { btn.classList.remove('sync-spinning'); });
    scheduleFeatherIcons();
  });
}

function afterDataMutation(opts) {
  opts = opts || {};
  invalidateDataCache();
  monthlyCache = null;
  invalidateScopeMemo();
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run.withFailureHandler(function () {}).invalidateFinanceCache();
  }
  return fetchData(true, { quiet: !!opts.quiet });
}

function mergePlansLocally(rows) {
  if (!rows || !rows.length) return;
  rows.forEach(function (row) {
    if (!row || !row.PlanID) return;
    const idx = (plansData || []).findIndex(function (p) { return String(p.PlanID) === String(row.PlanID); });
    if (idx >= 0) plansData[idx] = Object.assign({}, plansData[idx], row);
    else plansData.push(row);
  });
  invalidateScopeMemo();
}

function focusFiscalYear(year) {
  const y = normalizeFiscalYear(year);
  if (!y) return;
  if (String(y) === String(currentFiscalYear)) return;
  currentFiscalYear = String(y);
  localStorage.setItem('demoPropertyFY', currentFiscalYear);
  const sel = document.getElementById('fiscal-year-select');
  if (sel) {
    if (![...sel.options].some(function (o) { return o.value === String(y); })) {
      const opt = document.createElement('option');
      opt.value = String(y);
      opt.textContent = String(y);
      sel.appendChild(opt);
    }
    sel.value = String(y);
  }
  invalidateScopeMemo();
}

function emptyStateHtml(opts) {
  opts = opts || {};
  const icon = opts.icon || 'inbox';
  const title = opts.title || 'Không có dữ liệu';
  const hint = opts.hint || '';
  const colspan = opts.colspan || 10;
  const actions = [];
  if (opts.showClearFilters) {
    actions.push('<button type="button" onclick="clearActiveFilters()" class="px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[10px] font-medium text-slate-600">Xóa bộ lọc</button>');
  }
  if (opts.showSync) {
    actions.push('<button type="button" onclick="forceSyncData()" class="px-2.5 py-1 rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 text-[10px] font-medium text-violet-700">Đồng bộ lại</button>');
  }
  return '<tr><td colspan="' + colspan + '" class="px-3 py-10 text-center">' +
    '<div class="empty-state">' +
    '<i data-feather="' + icon + '" class="w-8 h-8 text-slate-300"></i>' +
    '<div class="empty-state-title">' + title + '</div>' +
    (hint ? '<div class="empty-state-hint">' + hint + '</div>' : '') +
    (actions.length ? '<div class="empty-state-actions">' + actions.join('') + '</div>' : '') +
    '</div></td></tr>';
}

function clearActiveFilters() {
  const fySel = document.getElementById('fiscal-year-select');
  const proj = document.getElementById('project-filter');
  const ids = ['plans-search', 'plans-l1-filter', 'plans-fund-filter', 'plans-status-filter',
    'monthly-search', 'monthly-l1-filter'];
  ids.forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const hideEmpty = document.getElementById('hide-empty');
  if (hideEmpty) hideEmpty.checked = true;
  if (typeof paintBudgetCodeScope === 'function') paintBudgetCodeScope();
  if (proj && proj.value) {
    proj.value = '';
    onProjectChange();
    return;
  }
  renderForTab(activeTab);
}

function toggleSidebar(open) {
  const sb = document.getElementById('app-sidebar');
  const bd = document.getElementById('sidebar-backdrop');
  if (!sb) return;
  const shouldOpen = open === true || (open !== false && !sb.classList.contains('sidebar-open'));
  sb.classList.toggle('sidebar-open', shouldOpen);
  if (bd) bd.classList.toggle('hidden', !shouldOpen);
  scheduleFeatherIcons();
}

async function withExcelExport(label, fn) {
  showLoading(label || 'Đang xuất Excel...');
  try {
    await ensureExcelJS();
    await fn();
  } catch (e) {
    console.error(label || 'export', e);
    showToast('Lỗi xuất Excel: ' + (e && e.message ? e.message : e), 'error');
  } finally {
    hideLoading();
  }
}

// ==========================================
// AUTH
// ==========================================
const LOGIN_REMEMBER_KEY = 'demoPropertyRememberAccounts';
const LOGIN_REMEMBER_MAX = 8;

function readRememberedLogins_() {
  try {
    const raw = localStorage.getItem(LOGIN_REMEMBER_KEY);
    if (!raw) return { remember: true, last: '', accounts: [] };
    const o = JSON.parse(raw);
    const accounts = [];
    const seen = {};
    (Array.isArray(o && o.accounts) ? o.accounts : []).forEach(function (item) {
      const v = String(item || '').trim();
      const k = v.toLowerCase();
      if (!v || seen[k]) return;
      seen[k] = true;
      accounts.push(v);
    });
    return {
      remember: o.remember !== false,
      last: String((o && o.last) || '').trim(),
      accounts: accounts
    };
  } catch (e) {
    return { remember: true, last: '', accounts: [] };
  }
}

function writeRememberedLogins_(state) {
  try {
    localStorage.setItem(LOGIN_REMEMBER_KEY, JSON.stringify({
      remember: !!(state && state.remember),
      last: String((state && state.last) || '').trim(),
      accounts: (state && state.accounts) || []
    }));
  } catch (e) { /* private mode / quota */ }
}

function saveRememberedLogin_(account) {
  const acc = String(account || '').trim();
  const cb = document.getElementById('login-remember');
  const remember = cb ? !!cb.checked : true;
  const st = readRememberedLogins_();
  st.remember = remember;
  if (!remember) {
    writeRememberedLogins_(st);
    renderRememberedLogins_();
    return;
  }
  if (acc) {
    st.last = acc;
    const next = [acc];
    const seen = {};
    seen[acc.toLowerCase()] = true;
    (st.accounts || []).forEach(function (item) {
      const v = String(item || '').trim();
      const k = v.toLowerCase();
      if (!v || seen[k]) return;
      seen[k] = true;
      next.push(v);
    });
    st.accounts = next.slice(0, LOGIN_REMEMBER_MAX);
  }
  writeRememberedLogins_(st);
  renderRememberedLogins_();
}

function removeRememberedLogin_(account) {
  const acc = String(account || '').trim().toLowerCase();
  const st = readRememberedLogins_();
  st.accounts = (st.accounts || []).filter(function (item) {
    return String(item || '').trim().toLowerCase() !== acc;
  });
  if (String(st.last || '').trim().toLowerCase() === acc) st.last = st.accounts[0] || '';
  writeRememberedLogins_(st);
  renderRememberedLogins_();
}

function fillLoginAccount_(account) {
  const accEl = document.getElementById('login-account');
  const passEl = document.getElementById('login-password');
  if (!accEl) return;
  accEl.value = String(account || '').trim();
  if (passEl) {
    passEl.value = '';
    passEl.focus();
  }
}

function renderRememberedLogins_() {
  const listEl = document.getElementById('login-account-list');
  const wrap = document.getElementById('login-saved-accounts');
  const st = readRememberedLogins_();
  const accounts = st.accounts || [];
  if (listEl) {
    listEl.innerHTML = accounts.map(function (item) {
      return '<option value="' + esc(item) + '"></option>';
    }).join('');
  }
  if (!wrap) return;
  if (!accounts.length) {
    wrap.innerHTML = '';
    wrap.classList.add('hidden');
    wrap.onclick = null;
    return;
  }
  wrap.classList.remove('hidden');
  wrap.innerHTML = accounts.map(function (item) {
    return '<button type="button" class="login-saved-chip" data-login-pick="' + esc(item) + '" title="' + esc(item) + '">' +
      '<span>' + esc(item) + '</span>' +
      '<span class="login-saved-forget" data-login-forget="' + esc(item) + '" title="×" aria-label="×">×</span>' +
      '</button>';
  }).join('');
  wrap.onclick = function (e) {
    const forget = e.target.closest('[data-login-forget]');
    if (forget) {
      e.preventDefault();
      e.stopPropagation();
      removeRememberedLogin_(forget.getAttribute('data-login-forget'));
      return;
    }
    const pick = e.target.closest('[data-login-pick]');
    if (pick) {
      e.preventDefault();
      fillLoginAccount_(pick.getAttribute('data-login-pick'));
    }
  };
}

function applyRememberedLogin_() {
  const st = readRememberedLogins_();
  const cb = document.getElementById('login-remember');
  if (cb) cb.checked = st.remember !== false;
  const accEl = document.getElementById('login-account');
  const passEl = document.getElementById('login-password');
  if (accEl && st.remember && st.last && !String(accEl.value || '').trim()) {
    accEl.value = st.last;
    if (passEl) passEl.focus();
  }
  renderRememberedLogins_();
}

function onLoginRememberToggle() {
  const cb = document.getElementById('login-remember');
  const st = readRememberedLogins_();
  st.remember = !!(cb && cb.checked);
  if (!st.remember) st.last = '';
  writeRememberedLogins_(st);
}

function handleLogin() {
  const acc = document.getElementById('login-account').value.trim();
  const pass = document.getElementById('login-password').value.trim();
  const err = document.getElementById('login-error');
  if (!acc || !pass) { err.textContent = 'Vui lòng nhập tài khoản và mật khẩu.'; err.classList.remove('hidden'); return; }

  showLoading();
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        hideLoading();
        if (res.success) processLoginSuccess(acc, res.role, res.projects, res);
        else { err.textContent = res.error || 'Sai tài khoản hoặc mật khẩu'; err.classList.remove('hidden'); }
      })
      .withFailureHandler(e => {
        hideLoading();
        err.textContent = 'Lỗi kết nối: ' + (e && e.message ? e.message : e);
        err.classList.remove('hidden');
      })
      .login(acc, pass);
  } else {
    hideLoading();
    let role = acc === 'admin' ? 'Admin' : acc === 'pm' ? 'Project Manager' : acc === 'monitor' ? 'Monitor' : '';
    if (role && pass) processLoginSuccess(acc, role);
    else { err.textContent = 'Sai tài khoản hoặc mật khẩu'; err.classList.remove('hidden'); }
  }
}

function processLoginSuccess(user, role, projects, loginRes) {
  saveRememberedLogin_(user);
  currentUser = user; currentRole = role;
  userAssignedProjects = Array.isArray(projects) ? projects : [];
  userPmsProjectIds = (loginRes && Array.isArray(loginRes.pmsProjectIds))
    ? loginRes.pmsProjectIds
    : userAssignedProjects.map(function (s) { return String(s).replace(/\D/g, ''); }).filter(Boolean);
  // Debt Viewer luôn được tạo ngân sách / chi tiêu trong dự án được gán.
  debtViewerOnly = currentRole === 'Debt Viewer'
    ? false
    : !!(loginRes && loginRes.debtViewerOnly);
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('main-app').classList.remove('hidden');
  document.getElementById('current-user-display').textContent = currentUser;
  document.getElementById('current-user-initial').textContent = currentUser.charAt(0);
  document.getElementById('current-role-display').textContent = currentRole;
  updatePmScopeBadge();
  initFiscalYearSelect();
  resetBudgetCheck();
  applyRolePermissions();
  if (debtViewerOnly) {
    switchTab('tab-debt');
  } else if (window.__HUB_HOSTED__) {
    // Parent opens the requested tab after selecting the project. Do not load
    // budget and spending just to build the (locally seeded) project picker.
    populateProjectFilter();
  } else {
    fetchData();
  }
}

function logout() {
  if (window.top) window.top.location.href = "/";
  else location.href = "/";
}

if (document.getElementById('login-account')) applyRememberedLogin_();
document.addEventListener('DOMContentLoaded', applyRememberedLogin_);

function hubFinanceAllows(action) {
  var role = typeof currentRole === "string" ? currentRole : "";
  if (window.hubFullFinance === true || role === "Admin") {
    return action === "approve_actual" || action === "approve_plan" || action === "soft_delete" || action === "create";
  }
  var codes = window.hubPermissionCodes || null;
  var plan = window.hubCanApprovePlan === true;
  if (!codes) {
    var spend = role === "Monitor" || role === "Project Manager";
    var plans = role === "Monitor";
    var create = spend || (role === "Debt Viewer" && !debtViewerOnly);
    if (action === "approve_actual") return spend;
    if (action === "approve_plan") return plans;
    if (action === "soft_delete") return plans;
    if (action === "create") return create;
    return false;
  }
  if (action === "approve_actual") return !!codes.F4;
  if (action === "approve_plan") return !!codes.F4 && plan;
  if (action === "soft_delete") return !!codes.F7;
  if (action === "create") return !!codes.F3;
  return false;
}
function applyRolePermissions() {
  const btnImport = document.getElementById('btn-import-plans');
  const btnCreateBudget = document.getElementById('btn-create-budget');
  const btnDownload = document.getElementById('btn-download-template');
  const planActionCol = document.getElementById('plans-action-col');
  const actualActionCol = document.getElementById('actuals-action-col');
  const navAdmin = document.getElementById('nav-admin-section');
  const navAudit = document.getElementById('nav-audit-section');
  const btnApproveAll = document.getElementById('btn-approve-all-actuals');
  const btnApprovePlans = document.getElementById('btn-approve-all-plans');
  if(btnImport) btnImport.classList.add('hidden');
  if(btnCreateBudget) { btnCreateBudget.classList.add('hidden'); btnCreateBudget.classList.remove('flex'); }
  if(btnDownload) btnDownload.classList.add('hidden');
  if(planActionCol) planActionCol.style.display = 'none';
  if(actualActionCol) actualActionCol.style.display = 'none';
  if(navAdmin) navAdmin.style.display = 'none';
  if(navAudit) navAudit.style.display = 'none';
  if(btnApproveAll) { btnApproveAll.classList.add('hidden'); btnApproveAll.classList.remove('flex'); }
  if(btnApprovePlans) { btnApprovePlans.classList.add('hidden'); btnApprovePlans.classList.remove('flex'); }
  
  const canApprove = hubFinanceAllows('approve_actual');

  if (currentRole === 'Admin') {
    if(navAdmin) navAdmin.style.display = 'block';
    if(navAudit) navAudit.style.display = 'block';
    if(btnImport) { btnImport.classList.remove('hidden'); btnImport.classList.add('flex'); }
    if(btnCreateBudget) { btnCreateBudget.classList.remove('hidden'); btnCreateBudget.classList.add('flex'); }
    if(btnDownload) { btnDownload.classList.remove('hidden'); btnDownload.classList.add('flex'); }
    if(planActionCol) planActionCol.style.display = 'table-cell'; 
    if(actualActionCol) actualActionCol.style.display = 'table-cell';
  } else if (currentRole === 'Project Manager') { 
    if(btnImport) { btnImport.classList.remove('hidden'); btnImport.classList.add('flex'); }
    if(btnCreateBudget) { btnCreateBudget.classList.remove('hidden'); btnCreateBudget.classList.add('flex'); }
    if(btnDownload) { btnDownload.classList.remove('hidden'); btnDownload.classList.add('flex'); }
    if(planActionCol) planActionCol.style.display = 'table-cell';
    if(actualActionCol) actualActionCol.style.display = 'table-cell';
  } else if (currentRole === 'Monitor') { 
    if(navAudit) navAudit.style.display = 'block';
    if(btnImport) { btnImport.classList.remove('hidden'); btnImport.classList.add('flex'); }
    if(btnCreateBudget) { btnCreateBudget.classList.remove('hidden'); btnCreateBudget.classList.add('flex'); }
    if(btnDownload) { btnDownload.classList.remove('hidden'); btnDownload.classList.add('flex'); }
    if(planActionCol) planActionCol.style.display = 'table-cell'; 
    if(actualActionCol) actualActionCol.style.display = 'table-cell';
  } else if (currentRole === 'Debt Viewer') {
    if(btnCreateBudget) { btnCreateBudget.classList.remove('hidden'); btnCreateBudget.classList.add('flex'); }
    if(planActionCol) planActionCol.style.display = 'table-cell';
  }

  if (canApprove) {
    if(btnApproveAll) { btnApproveAll.classList.remove('hidden'); btnApproveAll.classList.add('flex'); }
    if(btnApprovePlans && hubFinanceAllows('approve_plan')) {
      btnApprovePlans.classList.remove('hidden');
      btnApprovePlans.classList.add('flex');
    }
  }

  // Debt Viewer: chỉ tab Công nợ + DB theo Project ID; ẩn Pull PMS / ngân sách
  const debtOnly = debtViewerOnly;
  document.querySelectorAll('.tab-btn').forEach(function (btn) {
    if (!btn || !btn.id) return;
    if (debtOnly) {
      btn.style.display = (btn.id === 'btn-tab-debt') ? '' : 'none';
    } else if (btn.style.display === 'none' && btn.id.indexOf('btn-tab-') === 0) {
      btn.style.display = '';
    }
  });
  const pullBtn = document.querySelector('button[onclick="openPmsDebtPullModal()"]');
  const hideDebtOps = debtOnly || currentRole === 'Debt Viewer';
  if (pullBtn) pullBtn.style.display = hideDebtOps ? 'none' : '';
  const updBtn = document.getElementById('btn-debt-update-month');
  if (updBtn) updBtn.style.display = hideDebtOps ? 'none' : '';

  updateApproveAllActualsButton();
  updateApproveAllPlansButton();
}

// ==========================================
// TABS
// ==========================================

// ==========================================
// PROJECT FILTER
// ==========================================
let linkingProjects = false;

var CLIENT_PROJECT_SEEDS = [
  'Maplecourt',
  'Lakeview Jardin',
  'Sunrise Tower',
  'Harbor Point',
  'Central Plaza',
  'Green Home',
  'Dự án Demo'
];

function headerProjectOptions() {
  const seen = {};
  const list = [];
  function add(label, dbId, pmsId) {
    const name = canonicalProjectLabel(label);
    const key = normProject(name).toLowerCase();
    if (!name || key === 'n/a') return;
    const realId = isRealDebtSpreadsheetId(dbId) ? String(dbId) : '';
    const pid = String(pmsId || '');
    if (seen[key] != null) {
      const cur = list[seen[key]];
      if (realId && !cur.dbId) cur.dbId = realId;
      if (pid && !cur.pmsProjectId) cur.pmsProjectId = pid;
      return;
    }
    seen[key] = list.length;
    list.push({ value: name, dbId: realId, pmsProjectId: pid });
  }
  CLIENT_PROJECT_SEEDS.forEach(function (name) { add(name, '', ''); });
  (projectCatalog || []).forEach(function (p) {
    add(p.label || p.name || p.fileName, p.spreadsheetId || p.id, p.pmsProjectId);
  });
  (debtDbProjects || []).forEach(function (p) {
    add(p.label || p.name || p.fileName, p.spreadsheetId || p.id, p.pmsProjectId);
  });
  (projectsList || []).forEach(function (name) { add(name, '', ''); });
  if (currentRole === 'Debt Viewer') {
    const labels = debtViewerAllowedLabels() || [];
    if (!labels.length) return [];
    return list.filter(function (p) {
      return labels.some(function (lab) { return sameProjectName(p.value, lab); });
    });
  }
  if (currentRole === 'Project Manager' && userAssignedProjects.length) {
    const scoped = list.filter(function (p) { return matchesPmProjectScope(p.value); });
    if (scoped.length) return scoped;
  }
  return list;
}

function populateProjectFilter() {
  const sel = document.getElementById('project-filter');
  if (!sel) return;
  const previous = currentProjectFilter || sel.value || '';
  const options = headerProjectOptions();
  const lockProject = currentRole === 'Debt Viewer';
  const allLabel = (typeof t === 'function') ? t('all_projects') : 'Tất cả Dự án';
  sel.disabled = lockProject;
  sel.title = lockProject ? 'Chỉ xem dự án được gán' : '';
  sel.innerHTML = lockProject ? '' : ('<option value="">' + allLabel + '</option>');
  if (lockProject && !options.length) {
    const empty = document.createElement('option');
    empty.value = '';
    empty.textContent = 'Chưa gán dự án';
    sel.appendChild(empty);
  }
  options.forEach(function (p) {
    const opt = document.createElement('option');
    opt.value = p.value;
    opt.textContent = p.value;
    if (p.dbId) opt.dataset.dbId = p.dbId;
    sel.appendChild(opt);
  });
  const hit = [...sel.options].find(function (o) {
    return o.value && normProject(o.value).toLowerCase() === normProject(previous).toLowerCase();
  });
  if (hit) sel.value = hit.value;
  else if (lockProject && options[0]) sel.value = options[0].value;
  else sel.value = '';
  currentProjectFilter = sel.value;
  updatePmScopeBadge();
}

function updatePmScopeBadge() {
  const badge = document.getElementById('pm-scope-badge');
  if (!badge) return;
  if (currentRole === 'Project Manager' && userAssignedProjects.length) {
    badge.textContent = 'Phạm vi: ' + userAssignedProjects.join(', ');
    badge.title = userAssignedProjects.join(', ');
    badge.classList.remove('hidden');
  } else if (currentRole === 'Debt Viewer' && ((debtViewerAllowedLabels() || []).length || (userPmsProjectIds || []).length)) {
    const names = debtViewerAllowedLabels() || [];
    badge.textContent = names.length ? names.join(', ') : ('Project ID: ' + (userPmsProjectIds || []).join(', '));
    badge.title = 'Chỉ xem dự án được gán';
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '';
    badge.title = '';
    badge.classList.add('hidden');
  }
}

function debtProjectByLabel(label) {
  const key = normProject(canonicalProjectLabel(label)).toLowerCase();
  return (debtDbProjects || []).find(function (p) {
    return normProject(canonicalProjectLabel(p.label || p.name || p.fileName)).toLowerCase() === key;
  });
}

function onProjectChange() {
  currentProjectFilter = document.getElementById('project-filter')?.value || '';
  if (!linkingProjects && currentProjectFilter && window.__hubFinancePart && window.__hubFinancePart.debt) {
    const hit = debtProjectByLabel(currentProjectFilter);
    const debtSel = document.getElementById('debt-project-filter');
    if (hit && debtSel && debtSel.value !== hit.id) {
      linkingProjects = true;
      debtSel.value = hit.id;
      syncDebtActiveDbFromUi();
      linkingProjects = false;
      if (activeTab === 'tab-debt') fetchDebtData(true);
    }
  }
  plansPage = 1;
  actualsPage = 1;
  monthlyCache = null;
  invalidateScopeMemo();
  const badge = document.getElementById('project-filter-badge');
  if (badge) {
    if (currentProjectFilter) {
      badge.textContent = 'Dự án: ' + currentProjectFilter;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }
  renderForTab(activeTab);
}



// ==========================================
// FUND FILTER (Dashboard)
// ==========================================
function setFundFilter(fund) {
  currentFundFilter = fund;
  document.querySelectorAll('.fund-pill').forEach(btn => {
    btn.className = 'fund-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all text-slate-400';
  });
  event.target.className = 'fund-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all bg-white text-slate-800 shadow-sm';
  updateDashboard();
}

// ==========================================
// VARIANCE GROUP MODE (CODE vs FAST)
// ==========================================
function setVarianceGroup(mode) {
  varianceGroupMode = mode;
  document.querySelectorAll('.vg-pill').forEach(btn => {
    btn.className = 'vg-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all text-slate-400';
  });
  document.getElementById('vg-' + mode).className = 'vg-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all bg-white text-slate-800 shadow-sm';
  renderVariance();
}

// ==========================================
// BOD CONTRACT APPENDIX EXPORT
// ==========================================
async function exportBODAppendix() {
  await hubEnsureFinancePart("reports");
  const plans = getFilteredPlans().filter(p => p.Status === 'Approved');
  if (!plans.length) { showToast('Chưa có mã ngân sách đã duyệt.', 'error'); return; }
  await withExcelExport('Đang xuất phụ lục ngân sách...', async () => {
  let stt = 0;
  const rows = [];
  const sorted = [...plans].sort((a, b) => {
    if (a.L1 !== b.L1) return (a.L1 || '').localeCompare(b.L1 || '');
    if (a.L2 !== b.L2) return (a.L2 || '').localeCompare(b.L2 || '');
    return (a.Code || '').localeCompare(b.Code || '');
  });
  sorted.forEach(p => {
    stt++;
    const total = Number(p.AnnualTotal) || 0;
    rows.push([
      stt, normProject(p.Project), p.Code, (p.Name || p.Code), getPlanAllocationLabel(p),
      'Năm', 1, total, total, Math.round(total / 12), p.Note || ''
    ]);
  });
  const wb = buildTableReportWorkbook({
    sheets: [{
      name: 'Phụ lục ngân sách',
      title: 'PHỤ LỤC NGÂN SÁCH — Năm tài chính ' + currentFiscalYear,
      subtitle: 'Dự án: ' + (currentProjectFilter || 'Tất cả dự án') + '  |  Ngày xuất: ' + new Date().toLocaleDateString('vi-VN'),
      headers: ['STT', 'Dự án', 'Mã NS', 'Hạng mục', 'Kiểu phân bổ', 'Đơn vị', 'SL', 'Đơn giá', 'Tổng năm', 'TB tháng', 'Ghi chú'],
      rows: rows,
      numCols: [8, 9, 10],
      columnWidths: [6, 16, 12, 32, 14, 8, 6, 14, 14, 12, 24]
    }]
  });
  await excelDownloadWorkbook(wb, 'Phu_Luc_Ngan_Sach_' + currentFiscalYear + '.xlsx');
  showToast('Đã xuất phụ lục ngân sách', 'success');
  });
}

async function switchTab(tabId) {
  if (debtViewerOnly && tabId !== 'tab-debt') {
    tabId = 'tab-debt';
    showToast('Tài khoản Debt Viewer chỉ xem báo cáo công nợ', 'info');
  }
  var hubPart = ({ "tab-dashboard": "reports", "tab-variance": "reports", "tab-monthly": "monthly", "tab-audit": "audit", "tab-admin": "admin", "tab-debt": "debt", "tab-operations": "operations" })[tabId];
  if (hubPart) {
    try { await hubEnsureFinancePart(hubPart); }
    catch (error) { showToast('Không tải được phần này.', 'error'); return; }
  }
  activeTab = tabId;
  if (window.__HUB_HOSTED__ && ['tab-plans', 'tab-actuals', 'tab-dashboard', 'tab-variance', 'tab-monthly', 'tab-operations'].indexOf(tabId) >= 0) {
    await hubEnsureBudgetData();
    if (activeTab !== tabId) return;
  }
  renderFinancePosition();
  toggleSidebar(false);
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active-tab'));
  document.getElementById(tabId)?.classList.remove('hidden');
  document.getElementById('btn-' + tabId)?.classList.add('active-tab');
  const titles = {
    'tab-plans': 'menu_plans',
    'tab-actuals': 'menu_actuals',
    'tab-dashboard': 'menu_dashboard',
    'tab-variance': 'menu_variance',
    'tab-monthly': 'menu_monthly',
    'tab-operations': 'menu_operations',
    'tab-debt': 'menu_debt',
    'tab-audit': 'menu_audit',
    'tab-admin': 'menu_admin'
  };
  const ht = document.getElementById('header-title');
  if (ht && titles[tabId]) {
    ht.setAttribute('data-i18n', titles[tabId]);
    ht.textContent = t(titles[tabId]);
  }
  if (tabId === 'tab-dashboard') {
    ensureEcharts().then(() => {
      if (!chartBudgetActual) initCharts();
      requestAnimationFrame(() => {
        updateDashboard();
        [chartBudgetActual, chartCashflow, chartPieL1, chartApproval].forEach(c => c?.resize());
      });
    }).catch(() => showToast(t('err_chart_lib', 'Không tải được thư viện biểu đồ'), 'error'));
  } else if (tabId === 'tab-variance') {
    renderVariance();
  } else if (tabId === 'tab-monthly') {
    monthlyCache = null;
    renderMonthlyDetail();
  } else if (tabId === 'tab-debt') {
    if (!window.__hubDebtProjectsReady || !(debtDbProjects || []).length) {
      refreshDebtDbProjectsAndLoad();
    } else {
      renderDebtDbProjectDropdown();
      if (debtActiveDbKey && !(debtOverview_ || (debtRowsData || []).length)) fetchDebtData(true);
      else renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    }
  } else if (tabId === 'tab-admin') {
    fetchUsers();
    fetchDebtMailConfig();
  } else if (tabId === 'tab-audit') {
    fetchAuditLog();
  } else {
    renderForTab(tabId);
  }
}

function renderAll() {
  renderForTab(activeTab);
}

// ==========================================
// ACTUALS
// ==========================================
function renderActuals() { return hubRenderActuals(); }
function hubLegacyRenderActuals() {
  const tbody = document.getElementById('actuals-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';
  const va = getFilteredActuals();
  const totalPages = Math.max(1, Math.ceil(va.length / ACTUALS_PAGE_SIZE));
  if (actualsPage > totalPages) actualsPage = totalPages;
  const pageStart = (actualsPage - 1) * ACTUALS_PAGE_SIZE;
  const pageItems = va.slice(pageStart, pageStart + ACTUALS_PAGE_SIZE);
  const planMap = new Map();
  plansData.forEach(p => {
    if (!p.Code) return;
    const k = normProject(p.Project) + '|' + p.Code;
    if (!planMap.has(k)) planMap.set(k, p);
  });

  pageItems.forEach(a => {
    const pk = normProject(a.Project) + '|' + a.Code;
    const p = planMap.get(pk) || findPlanForActual(a, plansData) || {};
    const aid = esc(a.ActualID || '');
    let ah = '';
    if (hubFinanceAllows('approve_actual') && a.Status === 'Pending') {
      ah = '<button type="button" data-id="' + aid + '" onclick="updateActualStatus(this.getAttribute(\'data-id\'),\'Approved\')" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Duyệt</button>' +
        '<button type="button" data-id="' + aid + '" onclick="confirmReject(this.getAttribute(\'data-id\'),\'actual\')" class="px-2 py-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10px] font-semibold">Từ chối</button>';
    }
    if (hubFinanceAllows('soft_delete') && a.Status !== 'Deleted') {
      ah += '<button type="button" data-id="' + aid + '" onclick="softDeleteActualRow(this.getAttribute(\'data-id\'))" class="btn-icon-action text-slate-400 hover:text-rose-600 hover:bg-rose-50" title="Xóa"><i data-feather="trash-2" class="w-3.5 h-3.5"></i></button>';
    }
    const explain = String(a.OverspendReason || '').trim();
    const desc = String(a.Description || '').trim();
    const filesHtml = attachmentLinksHtml(a.Attachments);
    const explainHtml = (a.OverspendType ? '<div class="mb-1">' + getOverspendBadge(a.OverspendType, a.OverspendReason) + '</div>' : '') +
      (explain ? '<div class="text-[11px] leading-snug text-amber-950 whitespace-normal">' + esc(explain) + '</div>' : '') +
      (desc ? '<div class="text-[11px] leading-snug text-slate-700 whitespace-normal mt-1"><span class="text-[10px] font-semibold text-slate-400">Mô tả</span><div class="mt-0.5">' + esc(desc) + '</div></div>' : '') +
      (filesHtml ? '<div class="flex flex-wrap gap-1 mt-1">' + filesHtml + '</div>' : '') +
      ((!explain && !desc && !filesHtml) ? '<span class="text-slate-300">—</span>' : '');
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-violet-50/40 transition-colors border-b border-slate-50';
    tr.innerHTML = `
      <td class="px-3 py-2 text-slate-500">${esc(a.Date || '')}</td>
      <td class="px-3 py-2 text-[10px] text-violet-700 font-medium">${esc(normProject(a.Project) !== 'N/A' ? normProject(a.Project) : '—')}</td>
      <td class="px-3 py-2">
        <div class="font-mono font-bold text-[11px] text-slate-800 bg-slate-100 px-1 py-0.5 rounded inline-block">${esc(a.Code || '')}</div>
        ${p.FastCode ? `<div class="font-mono text-[9px] text-slate-400 mt-0.5">${esc(p.FastCode)}</div>` : ''}
      </td>
      <td class="px-3 py-2 text-slate-600 max-w-[200px] truncate" title="${esc(p.Name||'')}">${p.Name ? esc(p.Name) : '<span class="text-slate-300 italic">Không rõ</span>'}</td>
      <td class="px-3 py-2 text-right font-bold text-slate-800 tabular-nums">${formatR(a.Amount)}</td>
      <td class="px-3 py-2 text-slate-700 max-w-[240px]">${explainHtml}</td>
      <td class="px-3 py-2 text-slate-600">${esc(a.RequestedBy||'')}</td>
      <td class="px-3 py-2 text-center">${getStatusBadge(a.Status)}</td>
      <td class="px-3 py-2 text-center"><button type="button" class="actual-history-btn btn-icon-action text-violet-500 hover:text-violet-700 hover:bg-violet-50" title="Lịch sử"><i data-feather="clock" class="w-3.5 h-3.5"></i></button></td>
      ${(hubFinanceAllows('approve_actual') || hubFinanceAllows('soft_delete')) ? `<td class="px-3 py-2 text-center"><div class="flex justify-center gap-1 items-center">${ah}</div></td>` : `<td style="display:none"></td>`}`;
    tr.querySelector('.actual-history-btn').addEventListener('click', () => openHistoryModal(a.Code, normProject(a.Project) || 'N/A'));
    tbody.appendChild(tr);
  });

  if (va.length === 0) {
    tbody.innerHTML = emptyStateHtml({
      colspan: 10,
      icon: 'clipboard',
      title: 'Chưa có phiếu chi',
      hint: currentProjectFilter
        ? ('Năm TC ' + currentFiscalYear + ' của dự án đang chọn chưa có phiếu.')
        : ('Năm TC ' + currentFiscalYear + ' chưa có phiếu chi.'),
      showClearFilters: !!currentProjectFilter,
      showSync: false
    });
  }
  const countLabel = document.getElementById('actuals-count-label');
  const pageLabel = document.getElementById('actuals-page-label');
  if (countLabel) countLabel.textContent = va.length + ' yêu cầu · trang ' + actualsPage + '/' + totalPages;
  if (pageLabel) pageLabel.textContent = 'Hiển thị ' + (pageItems.length ? (pageStart + 1) : 0) + '-' + (pageStart + pageItems.length) + ' / ' + va.length;
  updateApproveAllActualsButton();
  if (actBudgetPickKey) checkBudget();
  else renderSpendBudgetList();
  scheduleFeatherIcons();
}

function updateApproveAllActualsButton() {
  var hubBtn = document.getElementById('btn-approve-all-actuals');
  if (hubBtn) { hubBtn.classList.add('hidden'); hubBtn.classList.remove('flex'); }
}
function hubLegacyApproveAllActualsButton() {
  const btn = document.getElementById('btn-approve-all-actuals');
  const label = document.getElementById('btn-approve-all-actuals-label');
  if (!btn || !label) return;
  const canApprove = hubFinanceAllows('approve_actual');
  const pending = getPendingActualsForView().length;
  if (!canApprove) {
    btn.classList.add('hidden');
    btn.classList.remove('flex');
    return;
  }
  btn.classList.remove('hidden');
  btn.classList.add('flex');
  if (!pending) {
    btn.classList.add('hidden');
    btn.classList.remove('flex');
    return;
  }
  label.textContent = 'Duyệt tất cả (' + pending + ')';
  btn.disabled = false;
  btn.classList.remove('opacity-50', 'cursor-not-allowed');
}

function approveAllPendingActuals() { return hubApproveSelectedActuals(); }
function hubLegacyApproveAllActuals() {
  if (!hubFinanceAllows('approve_actual')) {
    showToast('Bạn không có quyền duyệt', 'error');
    return;
  }
  const pending = getPendingActualsForView();
  if (!pending.length) {
    showToast('Không còn yêu cầu nào đang chờ duyệt', 'error');
    return;
  }
  if (!confirm('Duyệt tất cả ' + pending.length + ' yêu cầu chi tiêu đang chờ?')) return;

  // Optimistic UI
  pending.forEach(a => {
    a.Status = 'Approved';
    a.ApprovedBy = currentUser;
  });
  renderForTab(activeTab);
  showLoading();

  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    hideLoading();
    showToast('Đã duyệt ' + pending.length + ' yêu cầu', 'success');
    return;
  }

  google.script.run
    .withSuccessHandler(res => {
      hideLoading();
      if (res && res.success) {
        showToast(res.message || ('Đã duyệt ' + (res.approved || pending.length) + ' yêu cầu'), 'success');
        afterDataMutation();
      } else {
        showToast('Lỗi: ' + ((res && res.error) || 'unknown'), 'error');
        afterDataMutation();
      }
    })
    .withFailureHandler(err => {
      hideLoading();
      showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
      afterDataMutation();
    })
    .approveAllActuals(currentUser, { fiscalYear: Number(currentFiscalYear), project: currentProjectFilter || '' });
}

function updateApproveAllPlansButton() {
  hubLegacyApproveAllPlansButton();
  var hubBtn = document.getElementById('btn-approve-all-plans');
  if (hubBtn) { hubBtn.classList.add('hidden'); hubBtn.classList.remove('flex'); }
}
function hubLegacyApproveAllPlansButton() {
  const btn = document.getElementById('btn-approve-all-plans');
  const label = document.getElementById('btn-approve-all-plans-label');
  if (!btn || !label) return;
  const canApprove = hubFinanceAllows('approve_plan');
  const pending = getPendingPlansForView().length;
  var planNote = document.getElementById('plan-f4-note');
  var f4Only = !!(window.hubPermissionCodes && window.hubPermissionCodes.F4 && window.hubCanApprovePlan !== true);
  if (!canApprove) {
    btn.classList.add('hidden');
    btn.classList.remove('flex');
    if (planNote) {
      planNote.hidden = !f4Only;
      planNote.textContent = f4Only ? 'Mã F4 của quản lý dự án chỉ duyệt chi tiêu, không duyệt kế hoạch.' : '';
    }
    return;
  }
  if (planNote) planNote.hidden = true;
  btn.classList.remove('hidden');
  btn.classList.add('flex');
  if (!pending) {
    btn.classList.add('hidden');
    btn.classList.remove('flex');
    return;
  }
  label.textContent = 'Duyệt tất cả (' + pending + ')';
  btn.disabled = false;
  btn.classList.remove('opacity-50', 'cursor-not-allowed');
}

function approveAllPendingPlans() { return hubApproveSelectedPlans(); }
function hubLegacyApproveAllPlans() {
  if (!hubFinanceAllows('approve_plan')) {
    showToast('Bạn không có quyền duyệt ngân sách', 'error');
    return;
  }
  const pending = getPendingPlansForView();
  if (!pending.length) {
    showToast('Không còn mã ngân sách nào đang chờ duyệt', 'error');
    return;
  }
  if (!confirm('Duyệt tất cả ' + pending.length + ' mã ngân sách đang chờ?')) return;

  pending.forEach(p => {
    p.Status = 'Approved';
    p.ApprovedBy = currentUser;
  });
  renderForTab(activeTab);
  showLoading();

  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    hideLoading();
    showToast('Đã duyệt ' + pending.length + ' mã ngân sách', 'success');
    updateApproveAllPlansButton();
    return;
  }

  google.script.run
    .withSuccessHandler(res => {
      hideLoading();
      if (res && res.success) {
        showToast(res.message || ('Đã duyệt ' + (res.approved || pending.length) + ' mã'), 'success');
        afterDataMutation({ quiet: true });
      } else {
        showToast('Lỗi: ' + ((res && res.error) || 'unknown'), 'error');
        afterDataMutation({ quiet: true });
      }
    })
    .withFailureHandler(err => {
      hideLoading();
      showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
      afterDataMutation({ quiet: true });
    })
    // Không khóa năm TC — duyệt đúng danh sách hàng chờ (có thể ngoài năm đang xem).
    .approveAllPlans(currentUser, { fiscalYear: '', project: currentProjectFilter || '', allYears: true });
}

function updatePlansSummary() {
  const fp = getFilteredPlans();
  const total = fp.length;
  const approved = fp.filter(p => p.Status === 'Approved').length;
  const pendingRows = getPendingPlansForQueue();
  const pending = pendingRows.length;
  const pendingOtherFy = pendingRows.filter(function (p) {
    return normalizeFiscalYear(p.FiscalYear) !== normalizeFiscalYear(currentFiscalYear);
  }).length;
  const revApproved = fp.filter(p => p.Status === 'Approved' && isRevenueL1(p.L1)).reduce((s,p) => s + (p.TotalBudget||0), 0);
  const expApproved = fp.filter(p => p.Status === 'Approved' && isExpenseL1(p.L1)).reduce((s,p) => s + (p.TotalBudget||0), 0);
  const elTotal = document.getElementById('summary-total-codes');
  const elApproved = document.getElementById('summary-approved');
  const elPending = document.getElementById('summary-pending');
  if (elTotal) {
    elTotal.textContent = total;
    elTotal.title = 'Số dòng ngân sách năm TC ' + currentFiscalYear;
  }
  if (elApproved) {
    elApproved.textContent = approved;
    elApproved.title = 'Đã duyệt trong năm TC ' + currentFiscalYear;
  }
  if (elPending) {
    elPending.textContent = pending;
    elPending.title = pending
      ? (pending + ' mã chờ duyệt' + (pendingOtherFy ? (' · ' + pendingOtherFy + ' ngoài năm TC ' + currentFiscalYear) : ''))
      : 'Không có mã chờ duyệt';
  }
  document.getElementById('summary-revenue').textContent = formatShort(revApproved);
  document.getElementById('summary-expense').textContent = formatShort(expApproved);
}

function renderFinancePosition() {
  const bar = document.getElementById('finance-position');
  if (!bar) return;
  if (debtViewerOnly) {
    bar.classList.add('hidden');
    return;
  }
  bar.classList.remove('hidden');
  const scope = document.getElementById('finance-position-scope');
  if (scope) scope.textContent = 'Năm TC ' + currentFiscalYear + ' · ' + (hubFace(currentProjectFilter) || 'Tất cả dự án');
  const plans = getFyScopedPlans().filter(function (p) { return p && p.Status !== 'Deleted' && isExpenseL1(p.L1); });
  const approved = plans.filter(function (p) { return p.Status === 'Approved'; });
  // Chờ duyệt NS: cùng hàng chờ (mọi năm TC theo dự án) — không lọc L1 để khỏi mất mã thiếu catalog.
  const pendingPlans = getPendingPlansForQueue();
  const spendMap = getSpendContext({ status: 'Approved' }).spendMap;
  const seen = new Set();
  let budget = 0;
  let spent = 0;
  approved.forEach(function (p) {
    budget += getPlanAnnualAmount(p);
    const k = planMatchKey(p);
    if (seen.has(k)) return;
    seen.add(k);
    spent += spendMap[k] || 0;
  });
  const pendingBudget = pendingPlans.reduce(function (s, p) { return s + getPlanAnnualAmount(p); }, 0);
  const expenseKeys = new Set(plans.map(planMatchKey));
  const pendingActuals = getSpendContext({ status: 'Pending' }).actuals.filter(function (a) {
    return expenseKeys.has(actualMatchKey(a));
  });
  const pendingSpend = pendingActuals.reduce(function (s, a) { return s + (Number(a.Amount) || 0); }, 0);
  const remain = budget - spent;
  function paint(id, n, count) {
    const el = document.getElementById(id);
    if (!el) return;
    const v = Math.round(Number(n) || 0);
    el.textContent = formatShort(v);
    el.title = formatR(v) + (count ? (' · ' + count + ' yêu cầu') : '');
  }
  const pendingOtherFy = pendingPlans.filter(function (p) {
    return normalizeFiscalYear(p.FiscalYear) !== normalizeFiscalYear(currentFiscalYear);
  }).length;
  paint('fp-budget', budget);
  paint('fp-spent', spent);
  const noApprovedSpend = !hubSpendKnown();
  if (noApprovedSpend) {
    const spentEl = document.getElementById('fp-spent');
    if (spentEl) { spentEl.textContent = 'chưa có'; spentEl.title = 'Chưa nhập chi tiêu'; spentEl.classList.add('is-unknown'); }
  } else {
    const spentEl = document.getElementById('fp-spent');
    if (spentEl) spentEl.classList.remove('is-unknown');
  }
  paintQueueMoney('fp-wait-plan', pendingBudget, pendingPlans.length);
  const waitPlanEl = document.getElementById('fp-wait-plan');
  if (waitPlanEl && pendingOtherFy) {
    waitPlanEl.title = (waitPlanEl.title || '') + ' · ' + pendingOtherFy + ' mã ngoài năm TC ' + currentFiscalYear;
  }
  paintQueueMoney('fp-wait-spend', pendingSpend, pendingActuals.length);
  hubBrNoSpendNote();
  const remainEl = document.getElementById('fp-remain');
  if (remainEl) {
    const v = Math.round(remain);
    remainEl.textContent = (typeof noApprovedSpend !== 'undefined' && noApprovedSpend) ? 'chưa có' : formatShort(v);
    remainEl.title = (typeof noApprovedSpend !== 'undefined' && noApprovedSpend) ? 'Chưa trừ được vì chưa có chi duyệt' : formatR(v);
    const spendMissing = typeof noApprovedSpend !== 'undefined' && noApprovedSpend;
    if (spendMissing) remainEl.classList.remove('text-rose-600', 'text-emerald-700');
    remainEl.classList.toggle('is-unknown', spendMissing);
    remainEl.classList.toggle('text-rose-600', v < 0);
    remainEl.classList.toggle('text-emerald-700', v >= 0);
  }
}

// ==========================================
// PLANS TABLE
// ==========================================
function getFilteredPlans() {
  return getPlansView('table');
}

function getFilteredActuals() {
  return getSpendContext().actuals;
}

function getAnalysisPlans() {
  return getPlansView('variance');
}

function getPlanMonthBudget(p, month) {
  const bt = String(p.BudgetType || '').toLowerCase();
  if (bt === 'annually') {
    let monthSum = 0;
    for (let i = 1; i <= 12; i++) monthSum += Number(p['T' + i]) || 0;
    if (monthSum > 0) return Number(p['T' + month]) || 0;
    const annual = Number(p.AnnualTotal) || Number(p.TotalBudget) || 0;
    return annual ? Math.round(annual / 12) : 0;
  }
  return Number(p['T' + month]) || 0;
}

function getPlanAnnualAmount(p) {
  // Khớp BudgetMath: tổng tháng/năm + ngân sách luân chuyển.
  if (!p) return 0;
  const carry = Number(p.CarryOverAmount) || 0;
  const bt = String(p.BudgetType || '').toLowerCase();
  if (bt === 'annually') {
    let monthSum = 0;
    for (let i = 1; i <= 12; i++) monthSum += Number(p['T' + i]) || 0;
    if (monthSum > 0) return monthSum + carry;
    const annual = Number(p.AnnualTotal) || 0;
    if (annual > 0) return annual + carry;
    return Number(p.TotalBudget) || 0;
  }
  let sum = 0;
  for (let i = 1; i <= 12; i++) sum += Number(p['T' + i]) || 0;
  if (sum > 0) return sum + carry;
  const annual = Number(p.AnnualTotal) || 0;
  if (annual > 0) return annual + carry;
  return Number(p.TotalBudget) || 0;
}

function getBudgetTypeBadge(bt, bm) {
  const t = String(bt || 'Monthly');
  const labels = {
    Monthly: 'Theo tháng', Annually: 'Cả năm', Specific: 'Tháng chọn',
    Scheduled: 'Tháng chọn', Yearly: 'Cả năm', Quarterly: 'Theo quý'
  };
  const colors = {
    Monthly: 'bg-blue-50 text-blue-700', Annually: 'bg-purple-50 text-purple-700', Specific: 'bg-amber-50 text-amber-700',
    Scheduled: 'bg-teal-50 text-teal-700', Yearly: 'bg-indigo-50 text-indigo-700', Quarterly: 'bg-fuchsia-50 text-fuchsia-700'
  };
  const every = /^every(\d+)$/i.exec(t);
  const cls = (every ? colors.Scheduled : colors[t]) || colors.Monthly;
  const label = every ? (every[1] + ' tháng/lần') : (labels[t] || t);
  let extra = '';
  if (t === 'Specific' && bm) extra = ' · T' + bm;
  if (t === 'Scheduled' && bm) extra = ' · T' + String(bm).split(',').filter(Boolean).join(', T');
  return `<span class="text-[9px] font-bold px-1 py-0.5 rounded ${cls}">${label}${extra}</span>`;
}

function formatBudgetPeriod(plan) {
  if (!plan || !plan.PeriodStart) return '';
  const fmt = function (s) {
    const q = String(s || '').match(/^(\d{4})-Q([1-4])$/i);
    if (q) return 'Q' + q[2] + '/' + q[1];
    const m = String(s || '').match(/^(\d{4})-(\d{2})$/);
    if (m) return m[2] + '/' + m[1];
    return String(s || '');
  };
  return fmt(plan.PeriodStart) + ' → ' + fmt(plan.PeriodEnd || plan.PeriodStart);
}

function getPlanAllocationLabel(p) {
  const bt = String((p && p.BudgetType) || 'Monthly');
  const low = bt.toLowerCase();
  const period = formatBudgetPeriod(p);
  if (low === 'annually' || low === 'yearly') return 'Annually' + (period ? (' · ' + period) : '');
  if (low === 'specific' || low === 'scheduled') return 'Specific' + (period ? (' · ' + period) : '');
  if (low === 'quarterly') return 'Quarterly' + (period ? (' · ' + period) : '');
  const every = /^every(\d+)$/.exec(low);
  if (every) return every[1] + ' tháng/lần' + (period ? (' · ' + period) : '');
  if (low === 'monthly' && period) return 'Monthly · ' + period;
  return 'Monthly';
}

function getPlanDetailCaption(p) {
  const proj = normProject(p.Project);
  const projLabel = proj !== 'N/A' ? proj : 'Chưa gán dự án';
  return projLabel + ' · ' + getPlanAllocationLabel(p);
}

let budgetWizardMode = 'Scheduled';
let budgetWizardMoneySource = 'month';
let budgetWizardTouched = false;
let budgetDrafts = [];
let budgetDraftEditKey = '';

function parseBudgetMoney(raw) {
  const digits = String(raw || '').replace(/[^\d]/g, '');
  if (!digits) return 0;
  const n = parseInt(digits, 10);
  return isFinite(n) ? n : 0;
}
function formatBudgetInput(n) {
  const v = Math.round(Number(n) || 0);
  if (!v) return '';
  return new Intl.NumberFormat('vi-VN').format(v);
}
function setBudgetMoneyField(id, value, sourceKey) {
  if (budgetWizardMoneySource === sourceKey) return;
  const el = document.getElementById(id);
  if (!el || document.activeElement === el) return;
  el.value = formatBudgetInput(value);
}

function budgetWizardHints() {
  return {
    Scheduled: 'Specific — tick tháng cần tiền. Mỗi tháng bằng nhau.',
    Monthly: 'Monthly — từ tháng này đến tháng kia, tháng nào cũng một số.',
    Yearly: 'Annually — nhập một cục, hệ thống chia đều cho các tháng.',
    Quarterly: 'Quarterly — nhập số mỗi quý, hệ thống chia đều cho 3 tháng.'
  };
}

function syncBudgetAmountFields() {
  const amountEl = document.getElementById('bw-amount');
  if (!amountEl) return;
  const n = parseBudgetMoney(amountEl.value);
  const monthly = document.getElementById('bw-monthly');
  const period = document.getElementById('bw-period');
  const quarter = document.getElementById('bw-quarter');
  if (monthly) monthly.value = budgetWizardMoneySource === 'month' ? String(n || '') : '';
  if (period) period.value = budgetWizardMoneySource === 'period' ? String(n || '') : '';
  if (quarter) quarter.value = budgetWizardMoneySource === 'quarter' ? String(n || '') : '';
}

function fillBudgetAmountBox() {
  const amountEl = document.getElementById('bw-amount');
  if (!amountEl) return;
  const monthly = document.getElementById('bw-monthly');
  const period = document.getElementById('bw-period');
  const quarter = document.getElementById('bw-quarter');
  const n = budgetWizardMoneySource === 'period'
    ? parseBudgetMoney(period && period.value)
    : budgetWizardMoneySource === 'quarter'
      ? parseBudgetMoney(quarter && quarter.value)
      : parseBudgetMoney(monthly && monthly.value);
  amountEl.value = formatBudgetInput(n);
}

function onBudgetWizardAmount() {
  budgetWizardTouched = true;
  syncBudgetAmountFields();
  debouncedRenderBudgetWizard();
}

function wizardModeFromStoredPlan(plan) {
  const low = String((plan && plan.BudgetType) || '').toLowerCase();
  const hasPeriod = !!(plan && plan.PeriodStart);
  if (low === 'yearly' || (low === 'annually' && hasPeriod)) return 'Yearly';
  if (low === 'scheduled' || (low === 'specific' && (hasPeriod || plan.SelectedMonths))) return 'Scheduled';
  if (low === 'quarterly') return 'Quarterly';
  if (low === 'monthly' && hasPeriod) return 'Monthly';
  return '';
}

function budgetQuarterAmountFromPlan(plan) {
  const a = String((plan && plan.PeriodStart) || '').match(/^(\d{4})-Q([1-4])$/i);
  const sumQuarter = function (row, quarter) {
    const startM = (quarter - 1) * 3 + 1;
    let sum = 0;
    for (let m = startM; m < startM + 3; m++) sum += Number(row['T' + m]) || 0;
    return sum;
  };
  if (a && normalizeFiscalYear(plan.FiscalYear) === parseInt(a[1], 10)) {
    const sum = sumQuarter(plan, parseInt(a[2], 10));
    if (sum > 0) return sum;
  }
  if (a) {
    const year = parseInt(a[1], 10);
    const row = (plansData || []).find(function (p) {
      return p.Code === plan.Code && normProject(p.Project) === normProject(plan.Project) &&
        String(p.PeriodStart || '') === String(plan.PeriodStart || '') &&
        normalizeFiscalYear(p.FiscalYear) === year;
    });
    if (row) {
      const sum = sumQuarter(row, parseInt(a[2], 10));
      if (sum > 0) return sum;
    }
  }
  return Number(plan && plan.MonthlyRate) > 0 ? Number(plan.MonthlyRate) * 3 : 0;
}

function budgetCodeBlockReason(code) {
  if (!code) return '';
  const cat = catalogByCode(code);
  if (!cat) return 'Mã này chưa có trong danh mục';
  if (isRevenueL1(cat.L1)) return 'Mã doanh thu. Form này chỉ ghi ngân sách chi phí.';
  if (cat.IsGroup && !cat.Budgetable) return 'Mã ' + code + ' là mã mẹ, không nhận số tiền. Chọn một mã con.';
  var hubKids = hubFastChildren(code);
  if (hubKids.length) return 'Mã ' + code + ' là mã FAST. Chọn một mã chi tiết thuộc mã này: ' + hubKids.slice(0, 8).join(', ') + (hubKids.length > 8 ? '…' : '');
  return '';
}

function applyBudgetWizardPreset(preset) {
  if (!preset || !preset.code) return;
  const project = preset.project || '';
  const fy = normalizeFiscalYear(currentFiscalYear) || new Date().getFullYear();
  const matches = (plansData || []).filter(function (p) {
    return p.Code === preset.code && p.Status !== 'Deleted' && p.Status !== 'Not Configured' &&
      (!project || normProject(p.Project) === normProject(project));
  });
  const plan = matches.find(function (p) { return normalizeFiscalYear(p.FiscalYear) === fy; }) || matches[0];
  if (!plan) return;
  const mode = wizardModeFromStoredPlan(plan);
  if (!mode) return;
  budgetWizardMode = mode;
  const monthlyEl = document.getElementById('bw-monthly');
  const periodEl = document.getElementById('bw-period');
  const quarterEl = document.getElementById('bw-quarter');
  if (monthlyEl && Number(plan.MonthlyRate) > 0) monthlyEl.value = formatBudgetInput(plan.MonthlyRate);
  if (mode === 'Yearly' && periodEl && Number(plan.PeriodTotal) > 0) {
    periodEl.value = formatBudgetInput(plan.PeriodTotal);
    budgetWizardMoneySource = 'period';
  } else if (mode === 'Quarterly' && quarterEl) {
    const qAmt = budgetQuarterAmountFromPlan(plan);
    if (qAmt > 0) quarterEl.value = formatBudgetInput(qAmt);
    budgetWizardMoneySource = 'quarter';
  } else {
    budgetWizardMoneySource = 'month';
  }
  if (mode === 'Scheduled') {
    const y = (String(plan.PeriodStart || '').match(/^(\d{4})/) || [])[1];
    const yearEl = document.getElementById('bw-year');
    if (y && yearEl) yearEl.value = y;
    const months = String(plan.SelectedMonths || plan.BudgetMonth || '').split(',').map(function (x) { return String(parseInt(x, 10)); });
    document.querySelectorAll('.bw-month').forEach(function (el) {
      el.checked = months.indexOf(String(el.value)) >= 0;
    });
  }
  if (mode === 'Monthly' || mode === 'Yearly') {
    const start = document.getElementById('bw-start');
    const end = document.getElementById('bw-end');
    if (start && plan.PeriodStart) start.value = String(plan.PeriodStart).slice(0, 7);
    if (end && plan.PeriodEnd) end.value = String(plan.PeriodEnd).slice(0, 7);
  }
  if (mode === 'Quarterly') {
    const a = String(plan.PeriodStart || '').match(/^(\d{4})-Q([1-4])$/i);
    const b = String(plan.PeriodEnd || '').match(/^(\d{4})-Q([1-4])$/i);
    if (a) {
      const ys = document.getElementById('bw-qy-start');
      const qs = document.getElementById('bw-q-start');
      if (ys) ys.value = a[1];
      if (qs) qs.value = a[2];
    }
    if (b) {
      const ye = document.getElementById('bw-qy-end');
      const qe = document.getElementById('bw-q-end');
      if (ye) ye.value = b[1];
      if (qe) qe.value = b[2];
    }
  }
  budgetWizardTouched = true;
  fillBudgetAmountBox();
}

function canCreateBudget() {
  return hubFinanceAllows('create');
}

function openBudgetWizard(preset) { return hubOpenBudgetGrid(preset); }
function hubLegacyOpenBudgetWizard(preset) {
  if (!canCreateBudget()) {
    showToast('Bạn không có quyền tạo ngân sách', 'error');
    return;
  }
  const modal = document.getElementById('modal-budget-wizard');
  if (!modal) return;
  // Hiện modal ngay — phần nặng chạy sau 1 frame để UI không đứng
  modal.classList.remove('hidden');
  var sideCode = preset && preset.code ? String(preset.code) : '';
  modal.classList.toggle('is-code-side', !!sideCode);
  var title = document.getElementById('bw-title');
  var lead = document.getElementById('bw-lead');
  var commit = document.getElementById('bw-commit');
  var hasPlan = false;
  if (sideCode) {
    hasPlan = (plansData || []).some(function (p) {
      return String(p.Code) === sideCode && p.Status !== 'Deleted' && p.Status !== 'Not Configured' &&
        (!preset.project || normProject(p.Project) === normProject(preset.project));
    });
  }
  var budgetCode = sideCode;
  if (sideCode && typeof hubBudgetCodeOf === 'function') {
    var sideRow = (catalogData || []).filter(function (row) { return String((row && (row.CatalogCode || row.Code)) || '') === sideCode; })[0];
    budgetCode = hubBudgetCodeOf(sideCode, sideRow && sideRow.Name);
  }
  if (title) title.textContent = sideCode ? ((hasPlan ? 'Sửa mã ' : 'Tạo mã ') + budgetCode) : 'Tạo ngân sách';
  if (lead) lead.textContent = sideCode ? ('Mã ngân sách ' + budgetCode + (budgetCode !== sideCode ? (' · dòng kế hoạch ' + sideCode) : '') + '. Đóng là chưa ghi.') : 'Chọn mã, xem số tính ra, rồi thêm vào danh sách. Lưu một lần khi xong.';
  if (commit) commit.textContent = sideCode ? 'Lưu mã này' : 'Lưu ngân sách';
  budgetWizardMode = 'Monthly';
  budgetWizardMoneySource = 'month';
  budgetWizardTouched = false;
  const fy = normalizeFiscalYear(currentFiscalYear) || new Date().getFullYear();
  const yearEl = document.getElementById('bw-year');
  if (yearEl) yearEl.value = fy;
  const start = document.getElementById('bw-start');
  const end = document.getElementById('bw-end');
  if (start && !start.value) start.value = fy + '-01';
  if (end && !end.value) end.value = fy + '-12';
  ['bw-qy-start', 'bw-qy-end'].forEach(function (id) {
    const el = document.getElementById(id);
    if (el && !el.value) el.value = fy;
  });
  ['bw-q-start', 'bw-q-end'].forEach(function (id) {
    const el = document.getElementById(id);
    if (!el || el.options.length) return;
    for (let q = 1; q <= 4; q++) {
      const opt = document.createElement('option');
      opt.value = String(q);
      opt.textContent = 'Q' + q;
      el.appendChild(opt);
    }
  });
  const qStart = document.getElementById('bw-q-start');
  const qEnd = document.getElementById('bw-q-end');
  if (qStart && !qStart.value) qStart.value = '1';
  if (qEnd) qEnd.value = '4';
  const ticks = document.getElementById('bw-month-ticks');
  if (ticks && !ticks.querySelector('.bw-chip')) {
    const frag = document.createDocumentFragment();
    for (let m = 1; m <= 12; m++) {
      const lab = document.createElement('label');
      lab.className = 'bw-chip flex items-center justify-center px-1 py-2 rounded-lg border border-slate-200 bg-white text-[11px] font-bold text-slate-700 cursor-pointer select-none';
      lab.innerHTML = '<input type="checkbox" class="bw-month sr-only" value="' + m + '" onchange="renderBudgetWizard()">T' + m;
      frag.appendChild(lab);
    }
    ticks.innerHTML = '';
    ticks.appendChild(frag);
  }
  const projInput = document.getElementById('bw-project');
  if (projInput) {
    let list = headerProjectOptions().map(function (p) { return p.value; });
    if (currentRole === 'Project Manager' && userAssignedProjects.length) {
      list = list.filter(function (p) { return matchesPmProjectScope(p); });
    }
    const debtLocked = currentRole === 'Debt Viewer';
    const preferred = (preset && preset.project) || currentProjectFilter || projInput.value || list[0] || '';
    if (preferred && list.indexOf(preferred) < 0 && !debtLocked) list.unshift(canonicalProjectLabel(preferred));
    projInput.innerHTML = list.map(function (p) {
      return '<option value="' + esc(p) + '">' + esc(p) + '</option>';
    }).join('');
    projInput.disabled = debtLocked;
    projInput.title = debtLocked ? 'Chỉ tạo ngân sách cho dự án được gán' : '';
    if (debtLocked) projInput.value = list[0] || '';
    else if (preferred) projInput.value = preferred;
  }
  const codeSearch = document.getElementById('bw-code-search');
  if (codeSearch) codeSearch.value = '';
  ['bw-amount', 'bw-monthly', 'bw-period', 'bw-quarter', 'bw-note'].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.querySelectorAll('.bw-month').forEach(function (el) { el.checked = false; });
  if (preset && preset.code) {
    const codeEl = document.getElementById('bw-code');
    if (codeEl) codeEl.value = preset.code;
  }
  if (preset && preset.project && projInput && currentRole !== 'Debt Viewer') projInput.value = preset.project;
  applyBudgetWizardPreset(preset);
  mergeCatalogFromPlans_();
  ensureClientFundCatalogSeeds();
  // Mode + list + preview sau 1 frame — tránh block mở modal
  requestAnimationFrame(function () {
    setBudgetWizardMode(budgetWizardMode || 'Monthly');
    renderBudgetCodeList();
    if (preset && preset.code) queueBudgetDraftFromForm(false);
    else renderBudgetDraftList();
    scheduleFeatherIcons();
    refreshBudgetWizardCatalogIfThin_();
  });
}

/** Nếu danh mục mỏng: tải lại sheet + đảm bảo mã quỹ mẹ, rồi vẽ lại list. */
function refreshBudgetWizardCatalogIfThin_() {
  const needFetch = catalogLooksIncomplete_() || !_bwFundCatalogEnsured;
  if (!needFetch) return;
  const box = document.getElementById('bw-code-list');
  if (box && catalogLooksIncomplete_()) {
    const tip = document.createElement('div');
    tip.id = 'bw-code-loading';
    tip.className = 'px-3 py-2 text-[11px] text-violet-700 bg-violet-50 border-b border-violet-100';
    tip.textContent = 'Đang tải đầy đủ danh mục mã ngân sách…';
    box.insertBefore(tip, box.firstChild);
  }
  const chain = (!_bwFundCatalogEnsured && !window.__HUB_HOSTED__)
    ? runGas('ensureFundCatalogCodes').catch(function () { return null; })
    : Promise.resolve(null);
  _bwFundCatalogEnsured = true;
  chain.then(function () {
    return fetchData(true, { quiet: true });
  }).then(function () {
    mergeCatalogFromPlans_();
    ensureClientFundCatalogSeeds();
    invalidateBudgetWizardCaches_();
    const m = document.getElementById('modal-budget-wizard');
    if (m && !m.classList.contains('hidden')) renderBudgetCodeList();
  }).catch(function () {
    const tip = document.getElementById('bw-code-loading');
    if (tip) tip.remove();
  });
}

let budgetCodeGroupsOpen = new Set();

function budgetCodeGroupKey(cat) {
  return expenseFundOf(cat) + '|' + (cat.L2 || 'Khác');
}

/** Mã mẹ từ GroupCode/ParentCode hoặc suy ra từ mã con (ESC1…ESC8 → ESC). */
function inferParentBudgetCode(items) { return hubInferParent(items); }
function hubLegacyInferParent(items) {
  const list = (items || []).map(function (c) {
    return String((c && (c.CatalogCode || c.Code)) || '').trim();
  }).filter(Boolean);
  if (!list.length) return '';

  const explicit = {};
  (items || []).forEach(function (c) {
    const code = String((c && (c.CatalogCode || c.Code)) || '').trim().toUpperCase();
    let g = String((c && (c.GroupCode || c.ParentCode || c.MaNhom || c.MaMe)) || '').trim();
    if (!g && (code === 'QHT' || code === 'QDT' || code === 'QSHC')) g = code;
    if (g) explicit[g.toUpperCase()] = (explicit[g.toUpperCase()] || 0) + 1;
  });
  let bestExplicit = '';
  let bestExplicitN = 0;
  Object.keys(explicit).forEach(function (k) {
    if (explicit[k] > bestExplicitN) {
      bestExplicitN = explicit[k];
      bestExplicit = k;
    }
  });
  if (bestExplicitN >= Math.max(1, Math.ceil(list.length / 2))) return bestExplicit;

  function stem(code) {
    const s = String(code || '').trim().toUpperCase();
    // ESC1 / ESC12 / EMA10 → ESC / EMA ; RO3.A giữ RO3 nếu có hậu tố chữ sau dấu chấm+số
    const m = s.match(/^(.*?)(\d+)$/);
    if (m && m[1] && /[A-Z]/.test(m[1])) {
      return m[1].replace(/[.\-_]+$/, '');
    }
    return s;
  }
  const counts = {};
  list.forEach(function (code) {
    const s = stem(code);
    if (!s) return;
    counts[s] = (counts[s] || 0) + 1;
  });
  let best = '';
  let bestN = 0;
  Object.keys(counts).forEach(function (s) {
    if (counts[s] > bestN) {
      bestN = counts[s];
      best = s;
    }
  });
  if (bestN >= 2) return best;
  if (list.length === 1 && best && best !== list[0].toUpperCase()) return best;

  let prefix = list[0].toUpperCase();
  for (let i = 1; i < list.length; i++) {
    const cur = list[i].toUpperCase();
    while (prefix && cur.indexOf(prefix) !== 0) prefix = prefix.slice(0, -1);
  }
  prefix = prefix.replace(/[\d.\-_]+$/, '');
  return prefix.length >= 2 ? prefix : (best || '');
}

/** Escape giá trị attribute trong querySelector('[attr="..."]'). */
function bwAttrEscape_(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function toggleBudgetCodeGroup(key) {
  if (budgetCodeGroupsOpen.has(key)) budgetCodeGroupsOpen.delete(key);
  else budgetCodeGroupsOpen.add(key);
  const box = document.getElementById('bw-code-list');
  const q = (document.getElementById('bw-code-search') && document.getElementById('bw-code-search').value || '').trim();
  const escKey = bwAttrEscape_(key);
  // Không search: chỉ bật/tắt class — không rebuild cả danh sách
  if (box && !q) {
    const hdr = box.querySelector('[data-gkey="' + escKey + '"]');
    if (hdr) {
      const open = budgetCodeGroupsOpen.has(key);
      const chev = hdr.querySelector('[data-chevron]');
      if (chev) chev.textContent = open ? '▼' : '▶';
      const items = box.querySelectorAll('[data-gitems="' + escKey + '"]');
      if (items.length) {
        items.forEach(function (el) { el.classList.toggle('hidden', !open); });
        return;
      }
    }
  }
  renderBudgetCodeList();
}

function renderBudgetCodeList() { return hubRenderBudgetCodeList(); }
function hubLegacyBudgetCodeList() {
  const box = document.getElementById('bw-code-list');
  if (!box) return;
  ensureClientFundCatalogSeeds();
  const idx = bwEnsureCatalogIndex_();
  const q = (document.getElementById('bw-code-search') && document.getElementById('bw-code-search').value || '').trim().toLowerCase();
  const project = (document.getElementById('bw-project') && document.getElementById('bw-project').value || '').trim();
  const selected = (document.getElementById('bw-code') && document.getElementById('bw-code').value || '').trim();
  const fy = normalizeFiscalYear(currentFiscalYear) || new Date().getFullYear();
  const planSet = bwPlanCodeSet_(project, fy);
  const draftSet = Object.create(null);
  const projKey = normProject(project);
  (budgetDrafts || []).forEach(function (d) {
    if (d && d.code && normProject(d.project) === projKey) draftSet[d.code] = true;
  });
  let groups = idx.groups || [];
  if (q) {
    const parentByKey = idx.parentByKey || {};
    groups = groups.map(function (g) {
      const items = g.items.filter(function (c) {
        const code = String(c.CatalogCode || c.Code || '').toLowerCase();
        const name = String(c.Name || '').toLowerCase();
        const l2 = String(c.L2 || '').toLowerCase();
        const fund = String(g.fund || '').toLowerCase();
        const parent = String(parentByKey[g.key] || c.GroupCode || c.ParentCode || '').toLowerCase();
        return code.indexOf(q) >= 0 || name.indexOf(q) >= 0 || l2.indexOf(q) >= 0 ||
          parent.indexOf(q) >= 0 || fund.indexOf(q) >= 0;
      });
      if (!items.length) return null;
      return { key: g.key, l2: g.l2, fund: g.fund, parentCode: g.parentCode, items: items };
    }).filter(Boolean);
  }
  if (!groups.length) {
    box.innerHTML = '<div class="px-3 py-3 text-[11px] text-slate-400">Không thấy mã chi phí</div>';
    return;
  }
  if (selected) {
    const selCat = (idx.byCode && idx.byCode[selected.toUpperCase()]) || null;
    if (selCat) budgetCodeGroupsOpen.add(budgetCodeGroupKey(selCat));
  }
  const codeCol = 'shrink-0 whitespace-nowrap';
  const parts = [];
  // Chỉ vẽ mã con của nhóm đang mở (+ khi đang tìm) — list lớn không còn đơ
  for (let gi = 0; gi < groups.length; gi++) {
    const g = groups[gi];
    const open = !!q || budgetCodeGroupsOpen.has(g.key);
    const tone = fundTone(g.fund);
    const fundLabel = fundDisplayName(g.fund);
    const parentCode = g.parentCode || '—';
    const gkeyEsc = esc(g.key);
    parts.push('<button type="button" data-gkey="' + gkeyEsc + '" onclick="toggleBudgetCodeGroup(this.getAttribute(\'data-gkey\'))" class="w-full text-left px-3 py-2.5 border-b ' + tone.row + ' flex items-center gap-2">' +
      '<span data-chevron class="' + tone.chevron + ' text-[11px] w-3 shrink-0">' + (open ? '▼' : '▶') + '</span>' +
      '<span class="font-mono text-[11px] font-extrabold ' + codeCol + ' shrink-0 truncate rounded px-1.5 py-0.5 border ' + tone.code + '" title="Mã mẹ">' + esc(parentCode) + '</span>' +
      '<span class="text-sm font-bold text-slate-800 truncate flex-1 min-w-0 text-left">' + esc(g.l2) + '</span>' +
      '<span class="text-[10px] font-bold shrink-0 rounded-full px-2 py-0.5 border ' + tone.badge + '">' + esc(fundLabel) + ' · ' + g.items.length + '</span>' +
      '</button>');
    if (!open) continue;
    const items = g.items;
    for (let ii = 0; ii < items.length; ii++) {
      const c = items[ii];
      const code = c.CatalogCode || c.Code || '';
      const has = !!planSet[code];
      const on = code === selected;
      const queued = !!draftSet[code];
      const mark = queued ? 'Đang chờ' : (has ? 'Đã có' : 'Chưa tạo');
      const markClass = queued ? 'text-violet-700' : (has ? 'text-emerald-700' : 'text-slate-400');
      parts.push('<button type="button" data-code="' + esc(code) + '" data-gitems="' + gkeyEsc + '" onclick="pickBudgetCode(this.getAttribute(\'data-code\'))" class="w-full text-left pr-3 py-2 border-b border-slate-100 flex items-center gap-2 ' +
        (on ? 'bg-violet-50' : 'hover:bg-slate-50') + '" style="padding-left:2.15rem">' +
        '<span class="font-mono text-xs font-bold text-slate-800 ' + codeCol + ' shrink-0 truncate tabular-nums">' + esc(code) + '</span>' +
        '<span class="text-xs text-slate-600 truncate flex-1 min-w-0 text-left">' + esc(c.Name || '') + '</span>' +
        '<span class="text-[10px] font-semibold shrink-0 w-16 text-right ' + markClass + '">' + mark + '</span>' +
        '</button>');
    }
  }
  box.innerHTML = parts.join('');
}

function highlightPickedBudgetCode_(code) {
  const box = document.getElementById('bw-code-list');
  if (!box) return;
  const want = String(code || '');
  box.querySelectorAll('[data-code]').forEach(function (btn) {
    const on = btn.getAttribute('data-code') === want;
    btn.classList.toggle('bg-violet-50', on);
    btn.classList.toggle('hover:bg-slate-50', !on);
  });
}

function pickBudgetCode(code) {
  const codeEl = document.getElementById('bw-code');
  if (codeEl) codeEl.value = code || '';
  const project = document.getElementById('bw-project') ? document.getElementById('bw-project').value : '';
  applyBudgetWizardPreset({ code: code, project: project });
  setBudgetWizardMode(budgetWizardMode || 'Monthly');
  const selCat = catalogByCode(code);
  if (selCat) budgetCodeGroupsOpen.add(budgetCodeGroupKey(selCat));
  // Chỉ highlight nếu nút mã đã có trong DOM; không thì vẽ lại nhóm đang mở
  const box = document.getElementById('bw-code-list');
  if (box && box.querySelector('[data-code="' + bwAttrEscape_(code) + '"]')) {
    highlightPickedBudgetCode_(code);
  } else {
    renderBudgetCodeList();
  }
}

function closeBudgetWizard(force) {
  const modal = document.getElementById('modal-budget-wizard');
  const side = !!(modal && modal.classList.contains('is-code-side'));
  if (!force && !side && budgetDrafts.length) {
    if (!confirm('Danh sách chưa lưu sẽ mất. Đóng cửa sổ?')) return;
    budgetDrafts = [];
    budgetDraftEditKey = '';
  }
  if (side) {
    budgetDrafts = [];
    budgetDraftEditKey = '';
  }
  if (modal) {
    modal.classList.add('hidden');
    modal.classList.remove('is-code-side');
  }
}

function budgetDraftModeLabel(mode) {
  return { Monthly: 'Monthly', Scheduled: 'Specific', Yearly: 'Annually', Quarterly: 'Quarterly' }[mode] || mode || '';
}

function budgetCalcFormula(input, alloc) {
  if (!alloc || !alloc.ok) return '';
  const mode = input && input.mode;
  if (mode === 'Yearly') {
    return formatBudgetInput(alloc.periodTotal) + ' ÷ ' + alloc.n + ' tháng = ' + formatBudgetInput(alloc.monthly) + ' / tháng';
  }
  if (mode === 'Quarterly') {
    return formatBudgetInput(alloc.quarterAmount) + ' × ' + alloc.quarterCount + ' quý = ' + formatBudgetInput(alloc.periodTotal);
  }
  return formatBudgetInput(alloc.monthly) + ' × ' + alloc.n + ' tháng = ' + formatBudgetInput(alloc.periodTotal);
}

function budgetDraftPeriodText(alloc) {
  if (!alloc) return '';
  const fmt = function (s) {
    const q = String(s || '').match(/^(\d{4})-Q([1-4])$/i);
    if (q) return 'Q' + q[2] + '/' + q[1];
    const m = String(s || '').match(/^(\d{4})-(\d{2})$/);
    if (m) return m[2] + '/' + m[1];
    return String(s || '');
  };
  if (alloc.selectedMonths) return 'Tháng ' + alloc.selectedMonths;
  if (!alloc.periodStart) return '';
  return fmt(alloc.periodStart) + ' → ' + fmt(alloc.periodEnd || alloc.periodStart);
}

function budgetDraftOverwriteCount(project, code, alloc) {
  if (!code || !project || !alloc || !alloc.slots) return 0;
  let n = 0;
  alloc.slots.forEach(function (s) {
    const row = (plansData || []).find(function (p) {
      return p.Code === code && p.Status !== 'Deleted' && p.Status !== 'Not Configured' &&
        normProject(p.Project) === normProject(project) && normalizeFiscalYear(p.FiscalYear) === s.year;
    });
    if (!row) return;
    const existing = planMonthsForWizard(row)[s.month] || 0;
    if (existing > 0 && existing !== s.amount) n++;
  });
  return n;
}

function buildBudgetDraftItem() {
  const input = readBudgetWizardInput();
  const code = (document.getElementById('bw-code') && document.getElementById('bw-code').value || '').trim();
  const project = (document.getElementById('bw-project') && document.getElementById('bw-project').value || '').trim();
  if (!project || !code) return null;
  if (budgetCodeBlockReason(code)) return null;
  if (typeof budgetBuildAllocation !== 'function') return null;
  const alloc = budgetBuildAllocation(input);
  if (!alloc.ok) return null;
  const cat = (catalogData || []).find(function (c) { return (c.CatalogCode || c.Code) === code; });
  const note = document.getElementById('bw-note') ? document.getElementById('bw-note').value : '';
  const description = (document.getElementById('bw-description') && document.getElementById('bw-description').value || '').trim();
  let files = readPickedFiles('bw-files');
  const fileErr = validatePickedFiles(files);
  if (fileErr) {
    showToast(fileErr, 'error');
    return null;
  }
  if (!files.length) {
    const prevKey = budgetDraftEditKey || (normProject(project) + '|' + code);
    const prev = budgetDrafts.find(function (d) { return d.key === prevKey; });
    if (prev && prev.files && prev.files.length) files = prev.files;
  }
  return {
    key: normProject(project) + '|' + code,
    project: project,
    code: code,
    name: cat ? (cat.Name || '') : '',
    fund: cat ? expenseFundOf(cat) : 'Vận hành',
    modeLabel: budgetDraftModeLabel(input.mode),
    periodText: budgetDraftPeriodText(alloc),
    formula: budgetCalcFormula(input, alloc),
    amount: alloc.periodTotal,
    description: description,
    files: files,
    months: alloc.n,
    overwrite: budgetDraftOverwriteCount(project, code, alloc),
    input: input,
    payload: {
      mode: input.mode,
      code: code,
      project: project,
      note: note,
      description: description,
      moneySource: input.moneySource,
      monthly: input.monthly,
      periodTotal: input.periodTotal,
      quarterAmount: input.quarterAmount,
      year: Number(input.year) || 0,
      months: input.months,
      start: input.start,
      end: input.end,
      startQuarter: input.startQuarter,
      endQuarter: input.endQuarter
    }
  };
}

function updateBudgetDraftLiveSummary_(liveInput, liveAlloc) {
  const total = budgetDrafts.reduce(function (s, d) { return s + (Number(d.amount) || 0); }, 0);
  const countEl = document.getElementById('bw-draft-count');
  const codesEl = document.getElementById('bw-draft-codes');
  const totalEl = document.getElementById('bw-draft-total');
  const summary = document.getElementById('bw-draft-summary');
  const commit = document.getElementById('bw-commit');
  const addBtn = document.getElementById('bw-add');
  if (addBtn) addBtn.textContent = budgetDraftEditKey ? 'Cập nhật dòng' : '+ Thêm mã';
  if (countEl) countEl.textContent = String(budgetDrafts.length);
  if (codesEl) codesEl.textContent = String(budgetDrafts.length);
  if (totalEl) totalEl.textContent = (formatBudgetInput(total) || '0') + ' ₫';
  if (summary) summary.textContent = budgetDrafts.length ? (budgetDrafts.length + ' mã') : '';
  const liveEl = document.getElementById('bw-draft-live');
  if (liveEl) {
    const input = liveInput || readBudgetWizardInput();
    const alloc = liveAlloc || (typeof budgetBuildAllocation === 'function' ? budgetBuildAllocation(input) : { ok: false });
    liveEl.textContent = alloc.ok ? ('Dòng đang nhập · ' + budgetCalcFormula(input, alloc)) : '';
  }
  if (commit) commit.disabled = !budgetDrafts.length;
}

function renderBudgetDraftList() {
  hubDraftSummary();
  updateBudgetDraftLiveSummary_();
  const box = document.getElementById('bw-draft-list');
  if (!box) return;
  const sig = budgetDrafts.map(function (d) {
    return d.key + '\t' + d.amount + '\t' + (d.formula || '') + '\t' + (d.key === budgetDraftEditKey ? '1' : '0');
  }).join('\n');
  if (sig === _bwDraftListSig && box.childNodes.length) return;
  _bwDraftListSig = sig;
  if (!budgetDrafts.length) {
    box.innerHTML = '<p class="px-2 py-6 text-center text-[11px] leading-relaxed text-slate-400">Chưa có mã.<br>Nhập xong một hạng mục rồi bấm + Thêm mã.</p>';
    return;
  }
  box.innerHTML = budgetDrafts.map(function (d) {
    const on = d.key === budgetDraftEditKey;
    return '<div class="rounded-lg border px-2.5 py-2 bg-white ' + (on ? 'border-violet-400 shadow-sm' : 'border-slate-200') + '">' +
      '<div class="flex items-start gap-1">' +
      '<button type="button" data-key="' + esc(d.key) + '" onclick="loadBudgetDraft(this.getAttribute(\'data-key\'))" class="flex-1 text-left min-w-0">' +
      '<div class="flex items-baseline justify-between gap-2">' +
      '<div class="text-[11px] font-bold text-slate-800 truncate">' + esc(d.code) + '</div>' +
      '<div class="text-[11px] font-bold text-violet-700 tabular-nums shrink-0">' + formatBudgetInput(d.amount) + '</div>' +
      '</div>' +
      '<div class="text-[10px] text-slate-500 truncate">' + esc(d.name || '') + '</div>' +
      '<div class="text-[10px] text-slate-500">' + esc(d.modeLabel) + (d.periodText ? (' · ' + esc(d.periodText)) : '') + '</div>' +
      '<div class="text-[10px] text-violet-600 tabular-nums">' + esc(d.formula || '') + '</div>' +
      (d.description ? '<div class="mt-1 text-[10px] leading-snug text-slate-600 line-clamp-2">' + esc(d.description) + '</div>' : '') +
      (d.files && d.files.length ? '<div class="mt-1"><span class="file-chip">' + d.files.length + ' chứng từ</span></div>' : '') +
      (d.overwrite ? '<div class="text-[10px] text-amber-700">Có tháng sẽ ghi đè</div>' : '') +
      '</button>' +
      '<button type="button" data-key="' + esc(d.key) + '" onclick="removeBudgetDraft(this.getAttribute(\'data-key\'))" class="text-slate-300 hover:text-rose-600 text-sm leading-none px-0.5" title="Bỏ">×</button>' +
      '</div></div>';
  }).join('');
}

function queueBudgetDraftFromForm(clearAfter) {
  const item = buildBudgetDraftItem();
  if (!item) return false;
  const idx = budgetDrafts.findIndex(function (d) { return d.key === item.key; });
  if (idx >= 0) budgetDrafts[idx] = item;
  else budgetDrafts.push(item);
  budgetDraftEditKey = '';
  if (clearAfter) clearBudgetComposerCode();
  else renderBudgetDraftList();
  return true;
}

function clearBudgetComposerCode() {
  budgetDraftEditKey = '';
  const codeEl = document.getElementById('bw-code');
  if (codeEl) codeEl.value = '';
  ['bw-amount', 'bw-monthly', 'bw-period', 'bw-quarter'].forEach(function (id) {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const desc = document.getElementById('bw-description');
  if (desc) desc.value = '';
  const files = document.getElementById('bw-files');
  if (files) files.value = '';
  renderPickedFiles('bw-files', 'bw-file-names');
  renderBudgetCodeList();
  renderBudgetWizard();
  renderBudgetDraftList();
}

function addBudgetDraft() {
  const project = (document.getElementById('bw-project') && document.getElementById('bw-project').value || '').trim();
  const code = (document.getElementById('bw-code') && document.getElementById('bw-code').value || '').trim();
  if (!project) { showToast('Chọn dự án', 'error'); return; }
  if (!code) { showToast('Chọn mã ngân sách', 'error'); return; }
  const blocked = budgetCodeBlockReason(code);
  if (blocked) { showToast(blocked, 'error'); return; }
  const input = readBudgetWizardInput();
  const alloc = typeof budgetBuildAllocation === 'function' ? budgetBuildAllocation(input) : { ok: false, error: 'Thiếu hàm phân bổ' };
  if (!alloc.ok) { showToast(alloc.error || 'Chưa đủ thông tin', 'error'); return; }
  const editing = budgetDraftEditKey;
  const replacing = !!(editing && budgetDrafts.some(function (d) { return d.key === editing; }));
  const nextKey = normProject(project) + '|' + code;
  if (editing && editing !== nextKey) {
    budgetDrafts = budgetDrafts.filter(function (d) { return d.key !== editing; });
  }
  const existed = replacing || budgetDrafts.some(function (d) { return d.key === nextKey; });
  if (!queueBudgetDraftFromForm(true)) return;
  showToast(existed ? 'Đã cập nhật trong danh sách' : 'Đã thêm vào danh sách');
}

function loadBudgetDraft(key) {
  const item = budgetDrafts.find(function (d) { return d.key === key; });
  if (!item) return;
  budgetDraftEditKey = key;
  const input = item.input || {};
  const proj = document.getElementById('bw-project');
  if (proj) proj.value = item.project;
  const codeEl = document.getElementById('bw-code');
  if (codeEl) codeEl.value = item.code;
  const monthly = document.getElementById('bw-monthly');
  const period = document.getElementById('bw-period');
  const quarter = document.getElementById('bw-quarter');
  if (monthly) monthly.value = input.monthly || '';
  if (period) period.value = input.periodTotal || '';
  if (quarter) quarter.value = input.quarterAmount || '';
  const yearEl = document.getElementById('bw-year');
  if (yearEl && input.year) yearEl.value = input.year;
  const start = document.getElementById('bw-start');
  const end = document.getElementById('bw-end');
  if (start) start.value = input.start || '';
  if (end) end.value = input.end || '';
  const qs = String(input.startQuarter || '').match(/^(\d{4})-Q([1-4])$/i);
  const qe = String(input.endQuarter || '').match(/^(\d{4})-Q([1-4])$/i);
  if (qs) {
    const ys = document.getElementById('bw-qy-start');
    const q = document.getElementById('bw-q-start');
    if (ys) ys.value = qs[1];
    if (q) q.value = qs[2];
  }
  if (qe) {
    const ye = document.getElementById('bw-qy-end');
    const q = document.getElementById('bw-q-end');
    if (ye) ye.value = qe[1];
    if (q) q.value = qe[2];
  }
  const picked = (input.months || []).map(function (m) { return String(m); });
  document.querySelectorAll('.bw-month').forEach(function (el) {
    el.checked = picked.indexOf(String(el.value)) >= 0;
  });
  budgetWizardMoneySource = input.moneySource || 'month';
  fillBudgetAmountBox();
  setBudgetWizardMode(input.mode || 'Monthly');
  const desc = document.getElementById('bw-description');
  if (desc) desc.value = item.description || '';
  const names = document.getElementById('bw-file-names');
  if (names) names.innerHTML = fileChipsHtml(item.files || [], '');
  renderBudgetCodeList();
  renderBudgetDraftList();
}

function removeBudgetDraft(key) {
  budgetDrafts = budgetDrafts.filter(function (d) { return d.key !== key; });
  if (budgetDraftEditKey === key) budgetDraftEditKey = '';
  renderBudgetDraftList();
}

async function saveBudgetDrafts() {
  if (!budgetDrafts.length) return;
  const total = budgetDrafts.reduce(function (s, d) { return s + (Number(d.amount) || 0); }, 0);
  const byFund = {};
  budgetDrafts.forEach(function (d) {
    const fund = expenseFundOf({ Fund: d.fund });
    if (!byFund[fund]) byFund[fund] = { n: 0, amount: 0 };
    byFund[fund].n++;
    byFund[fund].amount += Number(d.amount) || 0;
  });
  const overwriteN = budgetDrafts.filter(function (d) { return d.overwrite; }).length;
  const lines = ['Lưu ' + budgetDrafts.length + ' mã ngân sách?', 'Tổng ' + formatBudgetInput(total) + ' đ'];
  FUND_ORDER.forEach(function (fund) {
    if (!byFund[fund]) return;
    lines.push(fundDisplayName(fund) + ': ' + byFund[fund].n + ' mã · ' + formatBudgetInput(byFund[fund].amount));
  });
  if (overwriteN) lines.push(overwriteN + ' mã có tháng sẽ bị ghi đè. Tháng ngoài kỳ giữ nguyên.');
  lines.push(overwriteN ? 'Mã đã duyệt bị ghi đè sẽ về Chờ duyệt — cần duyệt lại.' : 'Trạng thái sau khi lưu: Chờ duyệt.');
  if (!(await hubConfirmLines('Lưu ngân sách', lines, 'Lưu ' + budgetDrafts.length + ' mã'))) return;
  showLoading('Đang lưu ngân sách...');
  let saved = 0;
  let failed = '';
  try {
    for (let i = 0; i < budgetDrafts.length; i++) {
      const item = budgetDrafts[i];
      showLoading('Đang lưu ' + item.code + '...');
      let attachments = '';
      if (item.files && item.files.length) {
        attachments = await uploadFinanceFiles(item.files, item.code);
      }
      item.payload.description = item.description || '';
      item.payload.attachments = attachments;
      const res = await runGas('createBudgetPlan', item.payload, currentUser);
      if (!res || !res.success) {
        failed = item.code + ': ' + ((res && res.error) || 'không ghi được');
        break;
      }
      if (res.plans && res.plans.length) mergePlansLocally(res.plans);
      if (res.years && res.years.length) focusFiscalYear(res.years[0]);
      if (res.project) {
        const pf = document.getElementById('project-filter');
        if (pf && (!pf.value || !sameProjectName(pf.value, res.project))) {
          const hit = [...pf.options].find(function (o) { return sameProjectName(o.value, res.project); });
          if (hit) {
            pf.value = hit.value;
            currentProjectFilter = hit.value;
          }
        }
      }
      saved++;
    }
  } catch (err) {
    failed = err && err.message ? err.message : String(err);
  }
  hideLoading();
  if (failed) {
    budgetDrafts = budgetDrafts.slice(saved);
    budgetDraftEditKey = '';
    renderBudgetDraftList();
    invalidateScopeMemo();
    renderForTab(activeTab);
    if (saved) afterDataMutation({ quiet: true });
    showToast('Đã lưu ' + saved + ' mã. Dừng ở ' + failed, 'error');
    return;
  }
  const count = budgetDrafts.length;
  budgetDrafts = [];
  budgetDraftEditKey = '';
  renderBudgetDraftList();
  closeBudgetWizard(true);
  invalidateScopeMemo();
  renderForTab(activeTab);
  showToast('Đã lưu ' + count + ' mã. Trạng thái: chờ duyệt.');
  afterDataMutation({ quiet: true });
}

function setBudgetWizardMode(mode) {
  budgetWizardMode = mode;
  budgetWizardMoneySource = mode === 'Yearly' ? 'period' : (mode === 'Quarterly' ? 'quarter' : 'month');
  syncBudgetAmountFields();
  const amountLabel = document.getElementById('bw-amount-label');
  const amountNames = {
    Scheduled: 'Số tiền mỗi tháng',
    Monthly: 'Số tiền mỗi tháng',
    Yearly: 'Tổng tiền cho cả khoảng',
    Quarterly: 'Số tiền mỗi quý'
  };
  if (amountLabel) amountLabel.textContent = amountNames[mode] || 'Số tiền';
  document.querySelectorAll('.bw-mode').forEach(function (btn) {
    const on = btn.getAttribute('data-mode') === mode;
    btn.classList.toggle('bg-violet-600', on);
    btn.classList.toggle('text-white', on);
    btn.classList.toggle('border-violet-600', on);
    btn.classList.toggle('shadow-md', on);
    btn.classList.toggle('bg-white', !on);
    btn.classList.toggle('text-slate-800', !on);
    btn.classList.toggle('border-slate-200', !on);
    btn.classList.toggle('shadow-none', !on);
  });
  const show = function (id, visible) {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !visible);
  };
  show('bw-panel-scheduled', mode === 'Scheduled');
  show('bw-panel-range', mode === 'Monthly' || mode === 'Yearly');
  show('bw-panel-quarter', mode === 'Quarterly');
  const hint = document.getElementById('bw-hint');
  if (hint) hint.textContent = budgetWizardHints()[mode] || '';
  renderBudgetWizard();
}

function onBudgetWizardMoney(source) {
  budgetWizardMoneySource = source;
  budgetWizardTouched = true;
  renderBudgetWizard();
}

function readBudgetWizardInput() {
  const months = [];
  document.querySelectorAll('.bw-month:checked').forEach(function (el) { months.push(el.value); });
  const qStart = document.getElementById('bw-q-start');
  const qEnd = document.getElementById('bw-q-end');
  const qyStart = document.getElementById('bw-qy-start');
  const qyEnd = document.getElementById('bw-qy-end');
  return {
    mode: budgetWizardMode,
    moneySource: budgetWizardMoneySource,
    monthly: parseBudgetMoney(document.getElementById('bw-monthly') && document.getElementById('bw-monthly').value),
    periodTotal: parseBudgetMoney(document.getElementById('bw-period') && document.getElementById('bw-period').value),
    quarterAmount: parseBudgetMoney(document.getElementById('bw-quarter') && document.getElementById('bw-quarter').value),
    year: document.getElementById('bw-year') ? document.getElementById('bw-year').value : '',
    months: months,
    start: document.getElementById('bw-start') ? document.getElementById('bw-start').value : '',
    end: document.getElementById('bw-end') ? document.getElementById('bw-end').value : '',
    startQuarter: (qyStart && qStart) ? (qyStart.value + '-Q' + qStart.value) : '',
    endQuarter: (qyEnd && qEnd) ? (qyEnd.value + '-Q' + qEnd.value) : ''
  };
}

function planMonthsForWizard(p) {
  const vals = {};
  let sum = 0;
  for (let m = 1; m <= 12; m++) {
    vals[m] = Number(p['T' + m]) || 0;
    sum += vals[m];
  }
  if (String(p.BudgetType || '').toLowerCase() === 'annually' && sum === 0 && typeof budgetSplitEven === 'function') {
    const annual = Number(p.AnnualTotal) || Number(p.TotalBudget) || 0;
    const parts = budgetSplitEven(annual, 12);
    for (let m = 1; m <= 12; m++) vals[m] = parts[m - 1] || 0;
  }
  return vals;
}

function budgetWizardSnapshot(project, code, alloc) {
  const proj = normProject(project);
  const rows = (plansData || []).filter(function (p) {
    return p && p.Status !== 'Deleted' && p.Status !== 'Not Configured' &&
      normProject(p.Project) === proj && !isRevenueL1(p.L1);
  });
  const overlay = alloc && alloc.ok ? alloc.byYear : null;
  const seen = {};
  let total = 0;
  let monthsWith = 0;
  const codes = {};
  const years = {};
  function absorb(codeKey, fy, monthVals, carry) {
    let sum = 0;
    let any = false;
    for (let m = 1; m <= 12; m++) {
      const v = Number(monthVals[m]) || 0;
      sum += v;
      if (v > 0) { monthsWith++; any = true; }
    }
    carry = Number(carry) || 0;
    if (any || sum > 0 || carry > 0) {
      codes[codeKey] = true;
      if (fy) years[fy] = true;
    }
    total += sum + carry;
  }
  rows.forEach(function (p) {
    const fy = normalizeFiscalYear(p.FiscalYear);
    const monthVals = planMonthsForWizard(p);
    if (overlay && code && p.Code === code && overlay[String(fy)]) {
      Object.keys(overlay[String(fy)]).forEach(function (mk) {
        monthVals[parseInt(mk, 10)] = Number(overlay[String(fy)][mk]) || 0;
      });
      seen[fy] = true;
    }
    absorb(p.Code, fy, monthVals, p.CarryOverAmount);
  });
  if (overlay && code) {
    Object.keys(overlay).forEach(function (ys) {
      const fy = parseInt(ys, 10);
      if (seen[fy]) return;
      const monthVals = {};
      for (let m = 1; m <= 12; m++) monthVals[m] = Number(overlay[ys][m]) || 0;
      absorb(code, fy, monthVals, 0);
    });
  }
  const yearCount = Object.keys(years).length;
  return {
    total: total,
    codes: Object.keys(codes).length,
    avgMonth: monthsWith ? Math.round(total / monthsWith) : 0,
    avgYear: yearCount ? Math.round(total / yearCount) : 0
  };
}

function paintBudgetMonthTicks() {
  document.querySelectorAll('.bw-month').forEach(function (el) {
    const lab = el.parentElement;
    if (!lab) return;
    const on = !!el.checked;
    lab.classList.toggle('bg-violet-600', on);
    lab.classList.toggle('text-white', on);
    lab.classList.toggle('border-violet-600', on);
    lab.classList.toggle('bg-white', !on);
    lab.classList.toggle('text-slate-700', !on);
    lab.classList.toggle('border-slate-200', !on);
  });
}

function bwPlanRowLookup_(code, project) {
  const map = Object.create(null);
  const proj = normProject(project);
  (plansData || []).forEach(function (p) {
    if (!p || p.Code !== code) return;
    if (p.Status === 'Deleted' || p.Status === 'Not Configured') return;
    if (proj && normProject(p.Project) !== proj) return;
    map[normalizeFiscalYear(p.FiscalYear)] = p;
  });
  return map;
}

function renderBudgetWizard() {
  const preview = document.getElementById('bw-preview');
  if (!preview || typeof budgetBuildAllocation !== 'function') return;
  paintBudgetMonthTicks();
  const input = readBudgetWizardInput();
  const code = (document.getElementById('bw-code') && document.getElementById('bw-code').value || '').trim();
  const project = (document.getElementById('bw-project') && document.getElementById('bw-project').value || '').trim();
  const cat = catalogByCode(code);
  const blockReason = budgetCodeBlockReason(code);
  const nameEl = document.getElementById('bw-code-name');
  if (nameEl) {
    nameEl.textContent = blockReason || (code ? ('Mã ngân sách ' + (typeof hubBudgetCodeOf === 'function' ? hubBudgetCodeOf(code, cat && cat.Name) : code) + (cat && cat.Name ? (' · ' + cat.Name) : '')) : 'Chưa chọn');
    nameEl.classList.toggle('text-rose-600', !!blockReason);
    nameEl.classList.toggle('text-slate-800', !blockReason && !!cat);
    nameEl.classList.toggle('text-slate-400', !blockReason && !cat);
  }
  const alloc = budgetBuildAllocation(input);
  const saveBtn = document.getElementById('bw-add');
  if (saveBtn) saveBtn.disabled = !!blockReason || !code || !alloc.ok;
  const setKpi = function (id, text) {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  const modeTag = document.getElementById('bw-calc-mode');
  if (modeTag) modeTag.textContent = budgetDraftModeLabel(input.mode);
  const formulaEl = document.getElementById('bw-calc-formula');
  if (!alloc.ok) {
    if (formulaEl) formulaEl.textContent = alloc.error || 'Chọn cách chia, chọn kỳ, rồi nhập số tiền';
    if (preview.dataset.empty !== '1') {
      preview.innerHTML = '<p class="text-[11px] text-slate-400 px-1 py-2">Số từng tháng hiện ở đây khi đã chọn đủ.</p>';
      preview.dataset.empty = '1';
    }
    setKpi('bw-kpi-draft', '—');
    setKpi('bw-kpi-month', '—');
    setKpi('bw-kpi-months', '—');
    const warn = document.getElementById('bw-warn');
    if (warn) { warn.textContent = ''; warn.classList.add('hidden'); }
    const uneven = document.getElementById('bw-uneven');
    if (uneven) uneven.classList.add('hidden');
    updateBudgetDraftLiveSummary_(input, alloc);
    return;
  }
  if (formulaEl) formulaEl.textContent = budgetCalcFormula(input, alloc);
  setKpi('bw-kpi-draft', formatBudgetInput(alloc.periodTotal));
  setKpi('bw-kpi-month', formatBudgetInput(alloc.monthly));
  setKpi('bw-kpi-months', String(alloc.n));
  const years = Object.keys(alloc.byYear).sort();
  const previewSig = years.join(',') + '|' + alloc.periodTotal + '|' + alloc.monthly + '|' + alloc.n + '|' + (alloc.uneven ? '1' : '0');
  if (preview.dataset.sig !== previewSig) {
    preview.innerHTML = years.map(function (y) {
      const cells = [];
      for (let m = 1; m <= 12; m++) {
        const raw = alloc.byYear[y][String(m)];
        const on = raw != null;
        const n = on ? Number(raw) : 0;
        cells.push('<div class="rounded-md px-1 py-1 text-center ' + (on ? 'bg-violet-100 text-violet-800' : 'bg-white text-slate-300') + '"><div class="text-[9px] font-bold">T' + m + '</div><div class="text-[10px] tabular-nums">' + (on && n ? formatShort(n) : '—') + '</div></div>');
      }
      return '<div class="mb-2"><div class="text-[10px] font-bold text-slate-500 mb-1">Năm ' + y + '</div><div class="grid grid-cols-6 sm:grid-cols-12 gap-1">' + cells.join('') + '</div></div>';
    }).join('');
    preview.dataset.sig = previewSig;
    preview.dataset.empty = '0';
  }
  const uneven = document.getElementById('bw-uneven');
  if (uneven) uneven.classList.toggle('hidden', !alloc.uneven);
  const overlaps = [];
  if (code && project && alloc.slots && alloc.slots.length) {
    const byYear = bwPlanRowLookup_(code, project);
    alloc.slots.forEach(function (s) {
      const row = byYear[s.year];
      if (!row) return;
      const existing = planMonthsForWizard(row)[s.month] || 0;
      if (existing > 0 && existing !== s.amount) {
        overlaps.push('T' + s.month + '/' + s.year + ' đang ' + formatShort(existing));
      }
    });
  }
  const warn = document.getElementById('bw-warn');
  if (warn) {
    if (overlaps.length) {
      warn.textContent = 'Sẽ ghi đè ' + overlaps.slice(0, 4).join(', ') + (overlaps.length > 4 ? '…' : '') + '. Tháng ngoài kỳ giữ nguyên.';
      warn.classList.remove('hidden');
    } else {
      warn.textContent = '';
      warn.classList.add('hidden');
    }
  }
  updateBudgetDraftLiveSummary_(input, alloc);
}

async function submitBudgetWizard() {
  const input = readBudgetWizardInput();
  const code = (document.getElementById('bw-code') && document.getElementById('bw-code').value || '').trim();
  const project = (document.getElementById('bw-project') && document.getElementById('bw-project').value || '').trim();
  const note = document.getElementById('bw-note') ? document.getElementById('bw-note').value : '';
  if (!project) { showToast('Chọn dự án', 'error'); return; }
  if (!code) { showToast('Chọn mã ngân sách', 'error'); return; }
  const blocked = budgetCodeBlockReason(code);
  if (blocked) { showToast(blocked, 'error'); return; }
  const alloc = budgetBuildAllocation(input);
  if (!alloc.ok) { showToast(alloc.error, 'error'); return; }
  const warn = document.getElementById('bw-warn');
  if (warn && !warn.classList.contains('hidden')) {
    if (!confirm('Một số tháng đã có ngân sách. Ghi đè những tháng trong kỳ này?')) return;
  }
  const payload = {
    mode: input.mode,
    code: code,
    project: project,
    note: note,
    moneySource: input.moneySource,
    monthly: input.monthly,
    periodTotal: input.periodTotal,
    quarterAmount: input.quarterAmount,
    year: Number(input.year) || 0,
    months: input.months,
    start: input.start,
    end: input.end,
    startQuarter: input.startQuarter,
    endQuarter: input.endQuarter
  };
  showLoading();
  try {
    const res = await runGas('createBudgetPlan', payload, currentUser);
    hideLoading();
    if (!res || !res.success) {
      showToast((res && res.error) || 'Không ghi được ngân sách', 'error');
      return;
    }
    if (res.plans && res.plans.length) mergePlansLocally(res.plans);
    if (res.years && res.years.length) focusFiscalYear(res.years[0]);
    if (res.project) {
      const pf = document.getElementById('project-filter');
      if (pf && (!pf.value || !sameProjectName(pf.value, res.project))) {
        const hit = [...pf.options].find(function (o) { return sameProjectName(o.value, res.project); });
        if (hit) {
          pf.value = hit.value;
          currentProjectFilter = hit.value;
        }
      }
    }
    showToast(res.message || 'Đã ghi ngân sách');
    closeBudgetWizard();
    invalidateScopeMemo();
    renderForTab(activeTab);
    afterDataMutation({ quiet: true });
  } catch (err) {
    hideLoading();
    showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
  }
}

function toggleMonthlyGroup(groupId) {
  const rows = document.querySelectorAll('[data-monthly-group="' + groupId + '"]');
  const parent = document.querySelector('[data-group-parent="' + groupId + '"]');
  const expandBtn = parent && parent.querySelector('.mt-expand-btn');
  const hidden = rows.length && rows[0].classList.contains('hidden');
  if (hidden) monthlyExpandedGroups.add(groupId);
  else monthlyExpandedGroups.delete(groupId);
  rows.forEach(r => r.classList.toggle('hidden', !hidden));
  if (parent) parent.classList.toggle('mt-group-expanded', hidden);
  if (expandBtn) expandBtn.textContent = hidden ? '▼' : '▶';
}

function changePlansPage(delta) {
  plansPage = Math.max(1, plansPage + delta);
  renderPlans();
}

function changeActualsPage(delta) {
  actualsPage = Math.max(1, actualsPage + delta);
  renderActuals();
}

function toggleAccordion(id) {
  const row = document.getElementById('expand-' + id);
  if (row) {
    row.classList.toggle('hidden');
    const icon = document.getElementById('icon-' + id);
    if (icon) { icon.setAttribute('data-feather', row.classList.contains('hidden') ? 'chevron-right' : 'chevron-down'); if (typeof feather !== 'undefined') feather.replace(); }
  }
}

let expenseFundTab = 'Vận hành';
let budgetTreeOpen = new Set();

function fundDisplayName(fund) { return hubFinanceText(hubFundName(fund)); }
function hubLegacyFundDisplayName(fund) {
  const f = String(fund || '').trim();
  let label = f || 'Quỹ';
  if (f === 'Khai thác SHC') label = 'Quỹ khai thác sở hữu chung';
  else if (f === 'Hoàn trả' || f === 'Đầu tư' || f === 'Vận hành') label = 'Quỹ ' + f.toLowerCase();
  return hubFinanceText(label);
}

/** Nhãn phụ dưới nhóm L2: «Chi phí vận hành» (+ % đã chi). */
function expenseFundCostLabel(fund, usedPct) { return hubFinanceText(hubFundCostLabel(fund, usedPct)); }
function hubLegacyFundCostLabel(fund, usedPct) {
  const f = String(fund || '').trim();
  const map = {
    'Vận hành': 'Chi phí vận hành',
    'Hoàn trả': 'Chi phí hoàn trả',
    'Đầu tư': 'Chi phí đầu tư',
    'Khai thác SHC': 'Chi phí khai thác SHC'
  };
  let label = map[f] || ('Chi phí ' + f.toLowerCase());
  if (usedPct != null && usedPct !== '' && isFinite(Number(usedPct))) {
    label += ' · đã chi ' + Number(usedPct) + '%';
  }
  return hubFinanceText(label);
}

function uiText(vi) {
  return hubFinanceText(String(vi == null ? '' : vi));
}

function setExpenseFundTab(fund) { return hubSetExpenseFundTab(fund); }
function hubLegacySetExpenseFundTab(fund) {
  expenseFundTab = fund || 'Vận hành';
  Object.keys(FUND_TAB_IDS).forEach(function (k) {
    const el = document.getElementById(FUND_TAB_IDS[k]);
    if (!el) return;
    el.className = 'px-3 py-1 rounded-md text-[10px] font-bold ' + (k === expenseFundTab ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400');
  });
  renderPlans();
}

function setPlansTableHeader() {
  const thead = document.querySelector('#plans-table thead tr');
  if (!thead) return;
  thead.innerHTML =
    '<th class="px-3 py-2.5 w-8"></th>' +
    '<th class="px-3 py-2.5">' + esc(uiText('Hạng mục')) + '</th>' +
    '<th class="px-3 py-2.5 text-right w-[88px]">' + esc(uiText('Số mục')) + '</th>' +
    '<th class="px-3 py-2.5 text-right w-[110px]">' + esc(uiText('Ngân sách')) + '</th>' +
    '<th class="px-3 py-2.5 text-right w-[110px]">' + esc(uiText('Đã duyệt chi')) + '</th>' +
    '<th class="px-3 py-2.5 text-right w-[110px]">' + esc(uiText('Còn lại')) + '</th>' +
    '<th class="px-3 py-2.5 text-center w-[90px]">' + esc(uiText('Trạng thái')) + '</th>' +
    '<th class="px-3 py-2.5 text-center w-[120px]" id="plans-action-col">' + esc(uiText('Thao tác')) + '</th>';
}

function openBudgetSpec() {
  const modal = document.getElementById('modal-budget-spec');
  if (modal) modal.classList.remove('hidden');
}

function closeBudgetSpec() {
  const modal = document.getElementById('modal-budget-spec');
  if (modal) modal.classList.add('hidden');
}

function expenseFundOf(cat) { return hubNormFund(cat && cat.Fund); }
function hubLegacyExpenseFundOf(cat) {
  const fund = String((cat && cat.Fund) || '').trim();
  if (fund === 'Hoàn trả' || fund === 'Đầu tư' || fund === 'Khai thác SHC') return fund;
  const key = fund.toLowerCase();
  if (key.indexOf('hoàn trả') >= 0 || key.indexOf('hoan tra') >= 0) return 'Hoàn trả';
  if (key.indexOf('đầu tư') >= 0 || key.indexOf('dau tu') >= 0) return 'Đầu tư';
  if (key.indexOf('sở hữu chung') >= 0 || key.indexOf('khai thác') >= 0 || key === 'shc') return 'Khai thác SHC';
  // Mọi mã NS cũ (Vận hành / Bảo trì / Kết dư / Công ty / …) gom vào quỹ vận hành
  return 'Vận hành';
}

function budgetActualMonth(a) {
  const raw = parseInt(String(a && a.Month != null ? a.Month : '').replace(/\D/g, ''), 10);
  if (raw >= 1 && raw <= 12) return raw;
  if (a && a.Date) {
    const d = new Date(a.Date);
    if (!isNaN(d.getTime())) return d.getMonth() + 1;
  }
  return 0;
}

function budgetRemain(budget, spent) {
  return (Number(budget) || 0) - (Number(spent) || 0);
}

function paintBudgetCodeScope() {
  var box = document.getElementById('hide-empty');
  var numbers = !box || box.checked;
  var on = document.getElementById('code-scope-numbers');
  var all = document.getElementById('code-scope-all');
  if (on) on.classList.toggle('is-on', numbers);
  if (all) all.classList.toggle('is-on', !numbers);
}
function setBudgetCodeScope(mode) {
  var box = document.getElementById('hide-empty');
  if (box) box.checked = mode !== 'all';
  paintBudgetCodeScope();
  renderPlans();
}
function buildBudgetTree(fund, opts) {
  opts = opts || {};
  const useFilters = opts.useFilters !== false;
  const side = opts.side === 'revenue' ? 'revenue' : 'expense';
  const matchL1 = side === 'revenue' ? isRevenueL1 : isExpenseL1;
  const s = useFilters ? (document.getElementById('plans-search')?.value || '').trim().toLowerCase() : '';
  const filterStatus = useFilters ? (document.getElementById('plans-status-filter')?.value || '') : '';
  const hideEmpty = useFilters && !!document.getElementById('hide-empty')?.checked && filterStatus !== 'Not Configured';
  const spend = {};
  if (side === 'expense') getSpendContext({ status: 'Approved' }).actuals.forEach(function (a) {
    const code = String(a.Code || '');
    if (!code) return;
    if (!spend[code]) spend[code] = new Array(13).fill(0);
    const m = budgetActualMonth(a);
    const amt = Number(a.Amount) || 0;
    if (m >= 1 && m <= 12) {
      spend[code][m] += amt;
      spend[code][0] += amt;
    }
  });
  const plansByCode = new Map();
  getFyScopedPlans().forEach(function (p) {
    if (!p || p.Status === 'Deleted' || !matchL1(p.L1)) return;
    const code = String(p.Code || '');
    if (!plansByCode.has(code)) plansByCode.set(code, []);
    plansByCode.get(code).push(p);
  });
  const groups = new Map();
  (catalogData || []).forEach(function (c) {
    if (!matchL1(c.L1)) return;
    if (side === 'revenue') {
      if (fund !== 'Doanh thu' && expenseFundOf(c) !== fund) return;
    } else if (expenseFundOf(c) !== fund) return;
    if (c.IsGroup && !c.Budgetable) return;
    const code = c.CatalogCode || c.Code || '';
    const name = c.Name || '';
    const hubParent = hubCatalogParent(c);
    const l2 = hubParent.name || c.L2 || 'Khác';
    if (s && !hubBudgetSearchHit(c, s)) return;
    let plist = (plansByCode.get(code) || []).slice();
    if (currentProjectFilter) plist = plist.filter(function (p) { return sameProjectName(p.Project, currentProjectFilter); });
    // Mã chờ duyệt ở năm TC khác vẫn hiện trạng thái + nút duyệt (không cộng vào ngân sách năm đang xem).
    const crossPending = getPendingPlansForQueue().filter(function (p) {
      return String(p.Code || '') === String(code) &&
        !plist.some(function (x) { return String(x.PlanID) === String(p.PlanID); });
    });
    const actionPlans = plist.concat(crossPending);
    let status = 'Not Configured';
    if (actionPlans.length) {
      if (actionPlans.some(function (p) { return p.Status === 'Pending'; })) status = 'Pending';
      else if (plist.length && plist.every(function (p) { return p.Status === 'Approved'; })) status = 'Approved';
      else status = actionPlans[0].Status || 'Pending';
    }
    if (filterStatus && status !== filterStatus) return;
    if (hideEmpty && status === 'Not Configured') return;
    const monthsB = new Array(13).fill(0);
    let pendingBudget = 0;
    plist.forEach(function (p) {
      if (p.Status === 'Pending') { pendingBudget += getPlanAnnualAmount(p); return; }
      if (p.Status !== 'Approved') return;
      for (let m = 1; m <= 12; m++) monthsB[m] += getPlanMonthBudget(p, m);
      monthsB[0] += getPlanAnnualAmount(p);
    });
    const monthsS = (spend[code] || new Array(13).fill(0)).slice();
    if (!groups.has(hubParent.code)) groups.set(hubParent.code, { l2: l2, parentCode: hubParent.code, sort: hubParent.sort, fund: fund, children: [], budget: 0, spent: 0 });
    const g = groups.get(hubParent.code);
    g.children.push({
      code: code, name: name, fast: c.FastCode || '', l2: l2, fund: c.Fund || fund,
      parent: (hubParentCode(c) && hubParentCode(c) !== code) ? hubParentCode(c) : '', top: hubParent.code === '__none' ? '' : hubParent.code, isGroup: !!c.IsGroup, sort: Number(c.SortOrder) || 0, nameEn: c.NameEn || '',
      plans: actionPlans, status: status, budget: monthsB[0], spent: monthsS[0], monthsB: monthsB, monthsS: monthsS,
      crossFyPending: crossPending.length,
      pendingBudget: pendingBudget
    });
    g.budget += monthsB[0];
    g.spent += monthsS[0];
  });
  const list = Array.from(groups.values());
  list.forEach(function (g) { g.children.sort(function (a, b) { return (b.isGroup ? 1 : 0) - (a.isGroup ? 1 : 0) || (a.sort - b.sort) || String(a.code).localeCompare(String(b.code)); }); });
  list.sort(function (a, b) { return (a.sort - b.sort) || a.l2.localeCompare(b.l2, 'vi'); });
  return list;
}

function toggleBudgetTree(key) {
  if (budgetTreeOpen.has(key)) budgetTreeOpen.delete(key);
  else budgetTreeOpen.add(key);
  renderPlans();
}

function initBudgetTreeDelegation() {
  const tbody = document.getElementById('plans-tbody');
  if (!tbody || tbody._budgetTree) return;
  tbody._budgetTree = true;
  tbody.addEventListener('click', function (e) {
    if (e.target.closest('button')) return;
    const tr = e.target.closest('tr[data-tree-key]');
    if (!tr) return;
    toggleBudgetTree(tr.getAttribute('data-tree-key'));
  });
}

function budgetMoneyHtml(n) {
  if (n == null || n === '') return '<span class="tabular-nums is-unknown" title="Chưa có số">chưa có</span>';
  const v = Math.round(Number(n));
  if (!isFinite(v)) return '<span class="tabular-nums is-unknown" title="Chưa có số">chưa có</span>';
  return '<span class="tabular-nums" title="' + esc(formatR(v)) + '">' + formatShort(v) + '</span>';
}
function budgetSpendKnown() {
  return hubSpendKnown();
}
function budgetSpendHtml(n) {
  if (!budgetSpendKnown()) return '<span class="tabular-nums text-slate-400" title="Chưa nhập chi tiêu cho năm này">chưa có</span>';
  return budgetMoneyHtml(n);
}
function budgetRemainHtml(budget, spent) {
  if (!budgetSpendKnown()) return '<span class="tabular-nums text-slate-400" title="Chưa trừ được vì chưa có chi duyệt">chưa có</span>';
  return budgetMoneyHtml(budgetRemain(budget, spent));
}
function reportSpentDoc(n) {
  if (!budgetSpendKnown()) return 'chưa có';
  const v = Math.round(Number(n) || 0);
  return v ? formatDocMoney(v) : '0';
}
function reportRemainDoc(budget, spent) {
  if (!budgetSpendKnown()) return 'chưa có';
  return reportSpentDoc(budgetRemain(budget, spent));
}
function reportSpentR(n) {
  if (!budgetSpendKnown()) return 'chưa có';
  return formatR(n);
}
function reportRemainR(budget, spent) {
  if (!budgetSpendKnown()) return 'chưa có';
  return formatR(budgetRemain(budget, spent));
}
function reportSpentShort(n) {
  if (!budgetSpendKnown()) return 'chưa có';
  return formatShort(Number(n) || 0);
}
function reportRemainShort(budget, spent) {
  if (!budgetSpendKnown()) return 'chưa có';
  return formatShort(budgetRemain(budget, spent));
}
function reportSpentCell(n) {
  if (!budgetSpendKnown()) return 'chưa có';
  return Number(n) || 0;
}
function paintQueueMoney(id, amount, count) {
  const el = document.getElementById(id);
  if (!el) return;
  const card = el.closest("button");
  if (card) card.classList.toggle("is-quiet", !count);
  if (!count) {
    el.textContent = '0 khoản';
    el.title = '0 khoản đang chờ duyệt';
    el.classList.add('is-count');
    el.classList.remove('is-unknown');
    return;
  }
  el.classList.remove('is-count');
  const v = Math.round(Number(amount) || 0);
  el.textContent = formatShort(v);
  el.title = formatR(v) + ' · ' + count + ' khoản';
}
function reportRemainCell(budget, spent) {
  if (!budgetSpendKnown()) return 'chưa có';
  return budgetRemain(budget, spent);
}

function budgetPlanActionsHtml(child) {
  const plans = child.plans || [];
  const plan = plans.length === 1 ? plans[0] : null;
  const pending = plans.filter(function (p) { return p && p.Status === 'Pending' && p.PlanID; });
  const canApprove = hubFinanceAllows('approve_plan');
  let act = '';
  if (canApprove && pending.length) {
    const ids = pending.map(function (p) { return p.PlanID; }).join(',');
    act += '<button type="button" data-ids="' + esc(ids) + '" onclick="event.stopPropagation();approvePendingPlanIds(this.getAttribute(\'data-ids\'))" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Duyệt</button>';
    if (pending.length === 1) {
      act += '<button type="button" data-id="' + esc(pending[0].PlanID) + '" onclick="event.stopPropagation();confirmReject(this.getAttribute(\'data-id\'), \'plan\')" class="px-2 py-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10px] font-semibold">Trả lại</button>';
    }
  }
  if (hubFinanceAllows('soft_delete') && plan && plan.Status !== 'Not Configured' && plan.Status !== 'Deleted') {
    act += '<button type="button" onclick="event.stopPropagation();softDeletePlanRow(\'' + esc(plan.PlanID) + '\')" class="text-slate-400 hover:text-rose-600 hover:bg-rose-50 p-0.5 rounded" title="Xóa"><i data-feather="trash-2" class="w-3.5 h-3.5"></i></button>';
  }
  const canEdit = canCreateBudget();
  if (canEdit) {
    const proj = (plan && normProject(plan.Project) !== 'N/A') ? normProject(plan.Project) : (currentProjectFilter || '');
    const verb = plan ? 'Sửa' : 'Tạo';
    act += '<button type="button" data-code="' + esc(child.code) + '" data-project="' + esc(proj) + '" onclick="event.stopPropagation();openBudgetWizard({code:this.getAttribute(\'data-code\'),project:this.getAttribute(\'data-project\')})" class="px-2 py-1 rounded-md bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-semibold">' + verb + '</button>';
  }
  return act ? '<div class="flex justify-center gap-1 items-center">' + act + '</div>' : '';
}

function approvePendingPlanIds(idList) {
  if (!hubFinanceAllows('approve_plan')) {
    showToast('Bạn không có quyền duyệt ngân sách', 'error');
    return;
  }
  const ids = String(idList || '').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (!ids.length) return;
  ids.forEach(function (id) {
    const p = (plansData || []).find(function (x) { return String(x.PlanID) === String(id); });
    if (p) {
      p.Status = 'Approved';
      p.ApprovedBy = currentUser;
    }
  });
  invalidateScopeMemo();
  renderForTab(activeTab);
  showToast(ids.length > 1 ? ('Đã duyệt ' + ids.length + ' dòng') : 'Đã duyệt mã ngân sách');
  if (typeof google === 'undefined' || !google.script || !google.script.run) return;
  let left = ids.length;
  let failed = false;
  ids.forEach(function (id) {
    google.script.run
      .withSuccessHandler(function (res) {
        left--;
        if (!res || !res.success) {
          failed = true;
          showToast(hubBrSaveError(res && res.error), 'error');
        }
        if (left <= 0) afterDataMutation({ quiet: true });
      })
      .withFailureHandler(function (err) {
        left--;
        failed = true;
        showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
        if (left <= 0) afterDataMutation({ quiet: true });
      })
      .updatePlanStatus(id, 'Approved', currentUser, '');
  });
  void failed;
}

function budgetMonthPanelHtml(child) {
  let head = '<tr><th class="px-2 py-1 text-left text-slate-400 font-semibold">Kỳ</th>';
  let bud = '<tr><td class="px-2 py-1 font-semibold text-slate-600">Ngân sách</td>';
  let spent = '<tr><td class="px-2 py-1 font-semibold text-violet-700">Đã chi</td>';
  for (let m = 1; m <= 12; m++) {
    head += '<th class="px-1.5 py-1 text-right">T' + m + '</th>';
    bud += '<td class="px-1.5 py-1 text-right">' + budgetMoneyHtml(child.monthsB[m]) + '</td>';
    spent += '<td class="px-1.5 py-1 text-right">' + budgetSpendHtml(child.monthsS[m]) + '</td>';
    if (m % 3 === 0) {
      const q = child.monthsB[m - 2] + child.monthsB[m - 1] + child.monthsB[m];
      const qs = child.monthsS[m - 2] + child.monthsS[m - 1] + child.monthsS[m];
      head += '<th class="px-1.5 py-1 text-right text-violet-700">Q' + (m / 3) + '</th>';
      bud += '<td class="px-1.5 py-1 text-right font-bold">' + budgetMoneyHtml(q) + '</td>';
      spent += '<td class="px-1.5 py-1 text-right font-bold">' + budgetSpendHtml(qs) + '</td>';
    }
  }
  head += '<th class="px-2 py-1 text-right">Năm</th></tr>';
  bud += '<td class="px-2 py-1 text-right font-bold">' + budgetMoneyHtml(child.budget) + '</td></tr>';
  spent += '<td class="px-2 py-1 text-right font-bold">' + budgetSpendHtml(child.spent) + '</td></tr>';
  let plansNote = '';
  if (child.plans.length) {
    plansNote = '<div class="flex flex-wrap gap-1.5 mb-2">' + child.plans.map(function (p) {
      return '<span class="text-[10px] px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-600">' +
        esc(normProject(p.Project) === 'N/A' ? 'Chưa gán dự án' : normProject(p.Project)) +
        ' · ' + esc(getPlanAllocationLabel(p)) +
        (formatBudgetPeriod(p) ? (' · ' + esc(formatBudgetPeriod(p))) : '') +
        '</span>';
    }).join('') + '</div>';
  } else {
    plansNote = '<div class="text-[10px] text-slate-400 mb-2">Chưa ghi ngân sách cho mã này.</div>';
  }
  return '<div class="px-3 py-2 bg-slate-50 border-t border-slate-100"><div class="mb-2">' + hubBudgetCodeBadges(child) + '</div>' + plansNote +
    '<div class="overflow-auto"><table class="w-full text-[10px] border-collapse min-w-[880px]"><thead class="text-slate-400">' + head + '</thead><tbody>' + bud + spent + '</tbody></table></div></div>';
}

function renderPlans() { return hubRenderPlans(); }
function hubLegacyRenderPlans() {
  const tbody = document.getElementById('plans-tbody');
  if (!tbody) return;
  setPlansTableHeader();
  initBudgetTreeDelegation();
  // Tab quỹ mẹ (Hoàn trả / Đầu tư / SHC): luôn hiện, kể cả khi chưa có dòng NS
  const groups = buildBudgetTree(expenseFundTab, { useFilters: true });
  const parts = [];
  let codeCount = 0;
  let budgetSum = 0;
  let spentSum = 0;
  groups.forEach(function (g) {
    codeCount += g.children.length;
    budgetSum += g.budget;
    spentSum += g.spent;
    const gKey = 'L2|' + expenseFundTab + '|' + g.l2;
    const open = budgetTreeOpen.has(gKey);
    const spendKnown = budgetSpendKnown();
    const remain = budgetRemain(g.budget, g.spent);
    const usedPct = spendKnown && g.budget ? Math.min(100, Math.round(g.spent / g.budget * 100)) : 0;
    const usedBar = spendKnown && g.budget ? '<div class="mt-1.5 h-1 max-w-[160px] rounded-full bg-violet-100 overflow-hidden" title="' + esc(uiText('Đã chi ' + usedPct + '%')) + '"><div class="h-full bg-violet-500" style="width:' + usedPct + '%"></div></div>' : '';
    const subLabel = expenseFundCostLabel(expenseFundTab, spendKnown && g.budget ? usedPct : null);
    const itemCountLabel = uiText(g.children.length + ' mục');
    parts.push('<tr class="bg-violet-50/70 cursor-pointer border-b border-violet-100" data-tree-key="' + esc(gKey) + '">' +
      '<td class="px-3 py-2 text-violet-600 font-bold">' + (open ? '▼' : '▶') + '</td>' +
      '<td class="px-3 py-2"><div class="font-bold text-slate-800" title="' + esc(uiText(g.l2)) + '" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;overflow-wrap:anywhere;white-space:normal">' + esc(uiText(g.l2)) + '</div>' + hubBudgetGroupCode(g) + '<div class="text-[10px] text-slate-400">' + esc(subLabel) + '</div>' + usedBar + '</td>' +
      '<td class="px-3 py-2 text-right font-semibold text-slate-700">' + esc(itemCountLabel) + '</td>' +
      '<td class="px-3 py-2 text-right font-bold text-slate-800">' + budgetMoneyHtml(g.budget) + '</td>' +
      '<td class="px-3 py-2 text-right font-semibold text-violet-700">' + budgetSpendHtml(g.spent) + '</td>' +
      '<td class="px-3 py-2 text-right font-semibold ' + (spendKnown ? (remain < 0 ? 'text-rose-600' : 'text-emerald-700') : 'text-slate-400') + '">' + budgetRemainHtml(g.budget, g.spent) + '</td>' +
      '<td class="px-3 py-2"></td>' +
      '<td class="px-3 py-2"></td></tr>');
    if (!open) return;
    g.children.forEach(function (child) {
      const cKey = 'CD|' + expenseFundTab + '|' + child.code;
      const cOpen = budgetTreeOpen.has(cKey);
      const cRemain = budgetRemain(child.budget, child.spent);
      const subCount = uiText(child.plans.length ? (child.plans.length + ' dòng') : '12 tháng');
      const childName = uiText(child.name || '');
      parts.push('<tr class="cursor-pointer hover:bg-slate-50 border-b border-slate-50' + (child.status === 'Not Configured' ? ' opacity-60' : '') + '" data-tree-key="' + esc(cKey) + '">' +
        '<td class="px-3 py-1.5 text-slate-400 pl-6">' + (cOpen ? '▼' : '▶') + '</td>' +
        '<td class="px-3 py-1.5"><div class="flex items-center gap-2">' + hubBudgetCodeBadges(child) + '<span class="text-slate-600 truncate" title="' + esc(childName) + '">' + esc(childName) + '</span></div>' +
        (function () {
          const meta = [];
          if (child.fast) meta.push('FAST ' + child.fast);
          if (child.crossFyPending) meta.push(uiText(child.crossFyPending + ' chờ duyệt ngoài năm TC ' + currentFiscalYear));
          return meta.length ? '<div class="text-[10px] text-slate-400 mt-0.5">' + esc(meta.join(' · ')) + '</div>' : '';
        })() + '</td>' +
        '<td class="px-3 py-1.5 text-right text-[10px] text-slate-500">' + esc(subCount) + '</td>' +
        '<td class="px-3 py-1.5 text-right font-bold text-slate-800">' + budgetMoneyHtml(child.budget) + '</td>' +
        '<td class="px-3 py-1.5 text-right text-violet-700">' + budgetSpendHtml(child.spent) + '</td>' +
        '<td class="px-3 py-1.5 text-right ' + (spendKnown ? (cRemain < 0 ? 'text-rose-600' : 'text-emerald-700') : 'text-slate-400') + '">' + budgetRemainHtml(child.budget, child.spent) + '</td>' +
        '<td class="px-3 py-1.5 text-center">' + getStatusBadge(child.status) + '</td>' +
        '<td class="px-3 py-1.5 text-center" onclick="event.stopPropagation()">' + budgetPlanActionsHtml(child) + '</td></tr>');
      if (cOpen) {
        parts.push('<tr><td colspan="8" class="p-0">' + budgetMonthPanelHtml(child) + '</td></tr>');
      }
    });
  });

  const countLabel = document.getElementById('plans-count-label');
  const pageLabel = document.getElementById('plans-page-label');
  const totalLabel = document.getElementById('plans-total-label');
  if (countLabel) countLabel.textContent = uiText(groups.length + ' nhóm · ' + codeCount + ' mã');
  if (pageLabel) pageLabel.textContent = fundDisplayName(expenseFundTab);
  if (totalLabel) totalLabel.textContent = !hubSpendKnown()
    ? uiText('NS ' + formatShort(budgetSum) + ' · Chưa có chi duyệt')
    : uiText('NS ' + formatShort(budgetSum) + ' · Đã chi ' + formatShort(spentSum) + ' · Còn ' + formatShort(budgetRemain(budgetSum, spentSum)));

  if (!groups.length) {
    const hasFilter = !!(document.getElementById('plans-search')?.value || document.getElementById('plans-status-filter')?.value || currentProjectFilter);
    tbody.innerHTML = emptyStateHtml({
      colspan: 8,
      icon: 'inbox',
      title: hasFilter ? uiText('Không có mã khớp bộ lọc') : uiText('Chưa có mã chi phí ' + expenseFundTab.toLowerCase()),
      hint: hasFilter ? uiText('Thử xóa tìm kiếm hoặc đổi dự án / năm tài chính.') : uiText('Danh mục chưa có mã thuộc nhóm này.'),
      showClearFilters: hasFilter,
      showSync: !hasFilter
    });
  } else {
    tbody.innerHTML = parts.join('');
  }
  updateApproveAllPlansButton();
  renderMonitorBudgetQueue();
  scheduleFeatherIcons();
}

function planRequestMonthText(p) {
  const bits = [];
  for (let m = 1; m <= 12; m++) {
    const v = Number(p['T' + m]) || 0;
    if (v) bits.push('T' + m + ' ' + formatShort(v));
  }
  return bits.join(' · ');
}

function getPendingPlansForQueue() {
  // Hàng chờ duyệt = theo dự án đang chọn, mọi năm TC (tránh ẩn vì đang xem năm khác).
  let pending = (plansData || []).filter(function (p) {
    return p && p.PlanID && String(p.Status || '').trim() === 'Pending';
  });
  if (currentProjectFilter) {
    pending = pending.filter(function (p) { return sameProjectName(p.Project, currentProjectFilter); });
  }
  if (currentRole === 'Project Manager' && userAssignedProjects.length) {
    pending = pending.filter(function (p) { return matchesPmProjectScope(p.Project); });
  }
  if (currentRole === 'Debt Viewer') {
    pending = pending.filter(function (p) { return matchesDebtViewerProject(p.Project); });
  }
  pending.sort(function (a, b) {
    const ya = normalizeFiscalYear(a.FiscalYear) || 0;
    const yb = normalizeFiscalYear(b.FiscalYear) || 0;
    if (ya !== yb) return yb - ya;
    return String(a.Code || '').localeCompare(String(b.Code || ''));
  });
  return pending;
}

function isPlansRequestQueueOpen() {
  try {
    const v = localStorage.getItem('demoPropertyPlansQueueOpen');
    if (v === '0') return false;
    if (v === '1') return true;
  } catch (e) { /* ignore */ }
  return true;
}

function applyPlansRequestQueueOpen(open) {
  const list = document.getElementById('plans-request-list');
  const chevron = document.getElementById('plans-request-chevron');
  const toggle = document.getElementById('plans-request-toggle');
  const header = toggle;
  if (list) list.classList.toggle('hidden', !open);
  if (chevron) chevron.textContent = open ? '▼' : '▶';
  if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  if (header) header.classList.toggle('border-b', open);
}

function togglePlansRequestQueue() {
  const open = !isPlansRequestQueueOpen();
  try { localStorage.setItem('demoPropertyPlansQueueOpen', open ? '1' : '0'); } catch (e) { /* ignore */ }
  applyPlansRequestQueueOpen(open);
}

function renderMonitorBudgetQueue() { return hubRenderBudgetQueue(); }
function hubLegacyBudgetQueue() {
  const box = document.getElementById('plans-request-queue');
  const list = document.getElementById('plans-request-list');
  const summary = document.getElementById('plans-request-summary');
  if (!box || !list) return;
  const canSee = hubFinanceAllows('approve_plan');
  if (!canSee) {
    box.classList.add('hidden');
    return;
  }
  const pending = getPendingPlansForQueue();
  if (!pending.length) {
    box.classList.add('hidden');
    if (summary) summary.textContent = '';
    list.innerHTML = '';
    return;
  }
  box.classList.remove('hidden');
  const total = pending.reduce(function (s, p) { return s + getPlanAnnualAmount(p); }, 0);
  const otherFy = pending.filter(function (p) {
    return normalizeFiscalYear(p.FiscalYear) !== normalizeFiscalYear(currentFiscalYear);
  }).length;
  if (summary) summary.textContent = pending.length + ' yêu cầu · Tổng ' + formatR(total) + (otherFy ? (' · ' + otherFy + ' mã ngoài năm TC ' + currentFiscalYear) : '');
  applyPlansRequestQueueOpen(isPlansRequestQueueOpen());
  list.innerHTML = pending.map(function (p) {
    const id = esc(p.PlanID);
    const months = planRequestMonthText(p);
    const rate = Number(p.MonthlyRate) || 0;
    const who = p.RequestedBy ? (' · ' + esc(p.RequestedBy)) : '';
    const fy = normalizeFiscalYear(p.FiscalYear) || '';
    return '<div class="px-3 py-2.5 flex items-start justify-between gap-3 bg-white">' +
      '<div class="min-w-0">' +
        '<div class="flex items-center gap-2 flex-wrap"><span class="font-mono font-bold text-[11px] text-slate-800 bg-slate-100 px-1 py-0.5 rounded">' + esc(p.Code || '') + '</span>' +
        (fy ? '<span class="text-[10px] font-bold text-amber-700 bg-amber-50 border border-amber-100 rounded px-1.5 py-0.5">FY ' + fy + '</span>' : '') +
        getBudgetTypeBadge(p.BudgetType, p.BudgetMonth) +
        '<span class="text-[11px] text-slate-700">' + esc(p.Name || '') + '</span></div>' +
        '<div class="text-[10px] text-violet-700 mt-1">' + esc(normProject(p.Project) === 'N/A' ? 'Chưa gán dự án' : normProject(p.Project)) +
        (formatBudgetPeriod(p) ? (' · ' + esc(formatBudgetPeriod(p))) : '') + who + '</div>' +
        (rate ? '<div class="text-[10px] text-slate-500 mt-1">Số tiền kỳ ' + formatR(rate) + (p.PeriodTotal ? (' · Tổng kỳ ' + formatR(p.PeriodTotal)) : '') + '</div>' : '') +
        (months ? '<div class="text-[10px] text-slate-500 mt-1 leading-snug">' + esc(months) + '</div>' : '') +
        ((p.Description || p.Attachments || p.Note) ? '<div class="mt-1.5 rounded-lg bg-slate-50 border border-slate-100 px-2 py-1.5">' +
          (p.Description ? '<div class="text-[11px] text-slate-700 whitespace-normal leading-snug">' + esc(p.Description) + '</div>' : '') +
          (p.Attachments ? '<div class="flex flex-wrap gap-1 mt-1">' + attachmentLinksHtml(p.Attachments) + '</div>' : '') +
          (p.Note ? '<div class="text-[10px] text-slate-500 mt-1">' + esc(p.Note) + '</div>' : '') +
        '</div>' : '') +
      '</div>' +
      '<div class="shrink-0 text-right">' +
        '<div class="text-[10px] text-slate-400">Yêu cầu</div>' +
        '<div class="text-sm font-extrabold text-slate-800 tabular-nums">' + formatR(getPlanAnnualAmount(p)) + '</div>' +
        '<div class="mt-1.5 flex justify-end gap-1">' +
          '<button type="button" data-ids="' + id + '" onclick="approvePendingPlanIds(this.getAttribute(\'data-ids\'))" class="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold">Duyệt</button>' +
          '<button type="button" data-id="' + id + '" onclick="confirmReject(this.getAttribute(\'data-id\'), \'plan\')" class="px-2 py-1 rounded-md border border-rose-200 text-rose-600 hover:bg-rose-50 text-[10px] font-semibold">Từ chối</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }).join('');
}

function fundReportLabel(fund) {
  return 'Chi phí ' + String(fund || '').toLowerCase();
}
function fundReportSlug(fund) {
  var key = String(fund || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return key || 'quy';
}
function statusReportLabel(st) {
  const s = String(st || '');
  if (s === 'Approved') return 'Đã duyệt';
  if (s === 'Pending') return 'Chờ duyệt';
  if (s === 'Rejected') return 'Từ chối';
  if (s === 'Not Configured') return 'Chưa cấu hình';
  return s || '—';
}
function downloadReportHtml(html, filename) {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 1500);
}

function catalogByCode(code) {
  const want = String(code || '').trim().toUpperCase();
  if (!want) return null;
  const idx = bwEnsureCatalogIndex_();
  if (idx.byCode && idx.byCode[want]) return idx.byCode[want];
  return (catalogData || []).find(function (c) {
    return String(c.CatalogCode || c.Code || '').trim().toUpperCase() === want;
  }) || null;
}

function parentCodeOf(codeOrCat) { return hubParentCode(typeof codeOrCat === 'object' ? codeOrCat : catalogByCode(codeOrCat)) || String((codeOrCat && typeof codeOrCat === 'object' ? (codeOrCat.CatalogCode || codeOrCat.Code) : codeOrCat) || ''); }
function hubLegacyParentCodeOf(codeOrCat) {
  const cat = (codeOrCat && typeof codeOrCat === 'object')
    ? codeOrCat
    : catalogByCode(codeOrCat);
  if (!cat) {
    const code = String(codeOrCat || '').trim();
    return inferParentBudgetCode([{ Code: code, CatalogCode: code }]) || code;
  }
  const fund = expenseFundOf(cat);
  const l2 = cat.L2 || '';
  const siblings = (catalogData || []).filter(function (c) {
    return !isRevenueL1(c.L1) && expenseFundOf(c) === fund && String(c.L2 || '') === String(l2);
  });
  return inferParentBudgetCode(siblings.length ? siblings : [cat]) ||
    String(cat.CatalogCode || cat.Code || '');
}

function parentNameOf(parentCode, fallbackL2) {
  const cat = catalogByCode(parentCode);
  if (cat) return cat.Name || cat.L2 || parentCode;
  return fallbackL2 || parentCode;
}

function planTypeLabel(p) {
  const bt = String((p && p.BudgetType) || 'Monthly');
  const low = bt.toLowerCase();
  if (low === 'annually' || low === 'yearly') return 'Annually';
  if (low === 'specific' || low === 'scheduled') return 'Specific';
  if (low === 'quarterly') return 'Quarterly';
  return 'Monthly';
}

function planNotesText(p) {
  const parts = [];
  if (p && p.Description) parts.push(String(p.Description).trim());
  if (p && p.Note) parts.push(String(p.Note).trim());
  return parts.filter(Boolean).join(' | ');
}

function groupChildrenByParent(children) {
  const map = new Map();
  (children || []).forEach(function (c) {
    const parent = parentCodeOf(c.code) || c.code;
    if (!map.has(parent)) {
      map.set(parent, {
        parentCode: parent,
        parentName: parentNameOf(parent, c.l2),
        children: [],
        budget: 0,
        spent: 0
      });
    }
    const g = map.get(parent);
    g.children.push(c);
    g.budget += Number(c.budget) || 0;
    g.spent += Number(c.spent) || 0;
  });
  return Array.from(map.values()).sort(function (a, b) {
    return hubSortOf(a.parentCode) - hubSortOf(b.parentCode) || String(a.parentCode).localeCompare(String(b.parentCode), 'vi');
  });
}

function collectBudgetReportData() {
  const hubSideRaw = window.__hubProposalOpts && window.__hubProposalOpts.side;
  const hubSide = hubSideRaw === 'revenue' || hubSideRaw === 'both' ? hubSideRaw : 'expense';
  const wantExpense = hubSide === 'expense' || hubSide === 'both';
  const wantRevenue = hubSide === 'revenue' || hubSide === 'both';
  function buildPack(fund, side) {
    const groups = hubProposalGroups(buildBudgetTree(fund, { useFilters: false, side: side }));
    let budget = 0, spent = 0, codes = 0;
    const parentGroups = [];
    groups.forEach(function (g) {
      budget += g.budget;
      spent += g.spent;
      codes += g.children.length;
      groupChildrenByParent(g.children).forEach(function (pg) {
        parentGroups.push({
          l2: g.l2,
          parentCode: pg.parentCode,
          parentName: pg.parentName,
          children: pg.children,
          budget: pg.budget,
          spent: pg.spent,
          remain: budgetRemain(pg.budget, pg.spent)
        });
      });
    });
    if (window.__hubProposalOpts) { parentGroups.length = 0; hubFastParentGroups(groups).forEach(function (pg) { parentGroups.push(pg); }); parentGroups.sort(hubFastGroupOrder); }
    else parentGroups.sort(function (a, b) {
      const l2 = String(a.l2).localeCompare(String(b.l2), 'vi');
      if (l2) return l2;
      return String(a.parentCode).localeCompare(String(b.parentCode), 'vi');
    });
    const revenue = side === 'revenue';
    return {
      fund: fund,
      side: side,
      label: revenue ? 'Doanh thu' : fundReportLabel(fund),
      displayName: revenue ? 'Doanh thu' : fundDisplayName(fund),
      slug: revenue ? 'doanh-thu' : fundReportSlug(fund),
      groups: groups,
      parentGroups: parentGroups,
      budget: budget,
      spent: spent,
      remain: budgetRemain(budget, spent),
      codes: codes
    };
  }
  const packs = [];
  if (wantExpense) {
    FUND_ORDER.forEach(function (fund) {
      const pack = buildPack(fund, 'expense');
      if (!window.__hubProposalOpts || window.__hubProposalOpts.includeEmpty || pack.codes > 0) packs.push(pack);
    });
  }
  if (wantRevenue) {
    const pack = buildPack('Doanh thu', 'revenue');
    if (!window.__hubProposalOpts || window.__hubProposalOpts.includeEmpty || pack.codes > 0) packs.push(pack);
  }
  const pending = getPendingPlansForQueue();
  const fyPlans = getFyScopedPlans().filter(function (p) {
    if (!p || p.Status === 'Deleted') return false;
    if (hubSide === 'revenue') return isRevenueL1(p.L1);
    if (hubSide === 'both') return isExpenseL1(p.L1) || isRevenueL1(p.L1);
    return isExpenseL1(p.L1);
  });
  const detailRows = [];
  fyPlans.forEach(function (p) {
    const cat = catalogByCode(p.Code);
    const parent = parentCodeOf(cat || p.Code);
    const months = [];
    for (let m = 1; m <= 12; m++) months.push(getPlanMonthBudget(p, m));
    detailRows.push({
      plan: p,
      project: normProject(p.Project),
      fund: isRevenueL1((cat && cat.L1) || p.L1) ? 'Doanh thu' : expenseFundOf(cat || { Fund: p.Fund }),
      l1: (cat && cat.L1) || p.L1 || '',
      l2: (cat && cat.L2) || p.L2 || '',
      parentCode: parent,
      parentName: parentNameOf(parent, (cat && cat.L2) || p.L2 || ''),
      code: p.Code || '',
      name: p.Name || (cat && cat.Name) || '',
      fast: p.FastCode || (cat && cat.FastCode) || '',
      type: planTypeLabel(p),
      typeDetail: getPlanAllocationLabel(p),
      period: formatBudgetPeriod(p),
      months: months,
      annual: getPlanAnnualAmount(p),
      total: Number(p.TotalBudget) || getPlanAnnualAmount(p),
      carry: Number(p.CarryOverAmount) || 0,
      status: statusReportLabel(p.Status),
      notes: planNotesText(p),
      requestedBy: p.RequestedBy || '',
      approvedBy: p.ApprovedBy || ''
    });
  });
  detailRows.sort(function (a, b) {
    const fo = fundOrderIndex(a.fund) - fundOrderIndex(b.fund);
    if (fo) return fo;
    const pa = String(a.parentCode).localeCompare(String(b.parentCode), 'vi');
    if (pa) return pa;
    return String(a.code).localeCompare(String(b.code), 'vi');
  });
  const hubReportOpts = window.__hubProposalOpts || null;
  const reportFy = String(normalizeFiscalYear(currentFiscalYear) || '');
  const reportPending = pending.filter(function (p) {
    if (String(normalizeFiscalYear(p.FiscalYear) || '') !== reportFy) return false;
    if (hubSide === 'revenue') return isRevenueL1(p.L1);
    if (hubSide === 'both') return isExpenseL1(p.L1) || isRevenueL1(p.L1);
    return isExpenseL1(p.L1);
  });
  const reportRows = detailRows.filter(function (row) {
    if (hubReportOpts && hubReportOpts.scope === 'pending' && row.status !== 'Chờ duyệt') return false;
    if (hubReportOpts && hubReportOpts.includeEmpty) return true;
    const amount = (row.months || []).reduce(function (sum, month) { return sum + Math.abs(Number(month) || 0); }, Math.abs(Number(row.annual) || 0) + Math.abs(Number(row.total) || 0));
    return amount > 0 || row.status === 'Chờ duyệt';
  });
  const grandBudget = packs.reduce(function (s, p) { return s + p.budget; }, 0);
  const grandSpent = packs.reduce(function (s, p) { return s + p.spent; }, 0);
  return {
    project: currentProjectFilter || 'Tất cả dự án',
    fy: String(currentFiscalYear),
    side: hubSide,
    packs: packs,
    pending: reportPending,
    pendingTotal: reportPending.reduce(function (s, p) { return s + getPlanAnnualAmount(p); }, 0),
    fyPlans: fyPlans,
    detailRows: reportRows,
    approvedCount: fyPlans.filter(function (p) { return p.Status === 'Approved'; }).length,
    pendingFyCount: fyPlans.filter(function (p) { return p.Status === 'Pending'; }).length,
    rejectedCount: fyPlans.filter(function (p) { return p.Status === 'Rejected'; }).length,
    grandBudget: grandBudget,
    grandSpent: grandSpent,
    grandRemain: budgetRemain(grandBudget, grandSpent),
    codeCount: packs.reduce(function (s, p) { return s + p.codes; }, 0),
    groupCount: packs.reduce(function (s, p) { return s + p.groups.length; }, 0),
    parentCount: packs.reduce(function (s, p) { return s + p.parentGroups.length; }, 0),
    exportedBy: currentUser || '',
    exportedAt: new Date()
  };
}

function docSoTien(n) {
  n = Math.round(Number(n) || 0);
  if (!isFinite(n) || n === 0) return 'Không đồng';
  if (n < 0) return 'Âm ' + docSoTien(-n);
  const d = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
  function read3(num, full) {
    const tram = Math.floor(num / 100);
    const chuc = Math.floor((num % 100) / 10);
    const dv = num % 10;
    let s = '';
    if (tram > 0) s += d[tram] + ' trăm';
    else if (full) s += 'không trăm';
    if (chuc > 1) {
      s += (s ? ' ' : '') + d[chuc] + ' mươi';
      if (dv === 1) s += ' mốt';
      else if (dv === 4) s += ' tư';
      else if (dv === 5) s += ' lăm';
      else if (dv > 0) s += ' ' + d[dv];
    } else if (chuc === 1) {
      s += (s ? ' ' : '') + 'mười';
      if (dv === 5) s += ' lăm';
      else if (dv > 0) s += ' ' + d[dv];
    } else if (dv > 0) {
      if (s) s += ' lẻ';
      s += (s ? ' ' : '') + d[dv];
    }
    return s.replace(/\s+/g, ' ').trim();
  }
  const unit = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ'];
  const groups = [];
  let x = n;
  while (x > 0) {
    groups.push(x % 1000);
    x = Math.floor(x / 1000);
  }
  const parts = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i]) continue;
    const spoken = read3(groups[i], i < groups.length - 1);
    parts.push((spoken + (unit[i] ? ' ' + unit[i] : '')).trim());
  }
  const text = parts.join(' ').replace(/\s+/g, ' ').trim();
  return text.charAt(0).toUpperCase() + text.slice(1) + ' đồng';
}

function formatDocMoney(n) {
  const v = Math.round(Number(n) || 0);
  if (!v) return '';
  return v.toLocaleString('vi-VN');
}

function formatDocTrieu(n) {
  const v = Number(n) || 0;
  if (!Math.round(v)) return '—';
  const t = Math.round(v / 1e5) / 10;
  return t.toLocaleString('vi-VN', { maximumFractionDigits: 1 });
}

async function exportBudgetOfficialDoc() { return hubOpenProposalDialog(); }
async function hubLegacyExportBudgetOfficialDoc() {
  const d = collectBudgetReportData();
  if (!d.grandBudget && !d.pending.length && !d.codeCount) {
    showToast('Chưa có số ngân sách để lập tờ trình.', 'error');
    return;
  }
  const now = d.exportedAt;
  const hubOpts = window.__hubProposalOpts || {};
  const hubDocDate = /^\d{4}-\d{2}-\d{2}$/.test(hubOpts.date || '') ? new Date(hubOpts.date + 'T00:00:00') : now;
  const dd = String(hubDocDate.getDate()).padStart(2, '0');
  const mm = String(hubDocDate.getMonth() + 1).padStart(2, '0');
  const yyyy = hubDocDate.getFullYear();
  const place = hubOpts.place || '………';
  const dateLine = 'ngày ' + dd + ' tháng ' + mm + ' năm ' + yyyy;
  const projSlug = String(d.project).replace(/[^\wÀ-ỹ]+/gi, '').slice(0, 18) || 'ALL';
  const docNo = hubOpts.docNo || ('………/TT-NS-' + d.fy);
  const utilPct = d.grandBudget ? Math.round(d.grandSpent / d.grandBudget * 100) : 0;
  const moneyOrDash = function (n) {
    const v = Math.round(Number(n) || 0);
    return v ? formatDocMoney(v) : '—';
  };

  const sideWord = d.side === 'revenue' ? 'doanh thu' : d.side === 'both' ? 'chi phí và doanh thu' : 'chi phí';
  const expensePacks = d.packs.filter(function (p) { return p.side !== 'revenue'; });
  const revenuePacks = d.packs.filter(function (p) { return p.side === 'revenue'; });
  const expenseBudget = expensePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const expenseSpent = expensePacks.reduce(function (s, p) { return s + (Number(p.spent) || 0); }, 0);
  const revenueBudget = revenuePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const expenseUtil = expenseBudget ? Math.round(expenseSpent / expenseBudget * 100) : 0;
  const kpiRows = d.side === 'both'
    ? (
      '<tr><td class="c">1</td><td>Tổng ngân sách chi phí năm tài chính ' + esc(d.fy) + '</td><td class="r">' + formatDocMoney(expenseBudget) + '</td><td class="words">' + esc(docSoTien(expenseBudget)) + '</td></tr>' +
      '<tr><td class="c">2</td><td>Tổng ngân sách doanh thu năm tài chính ' + esc(d.fy) + '</td><td class="r">' + formatDocMoney(revenueBudget) + '</td><td class="words">' + esc(docSoTien(revenueBudget)) + '</td></tr>' +
      '<tr><td class="c">3</td><td>Đã duyệt chi (chỉ quỹ chi phí)</td><td class="r">' + reportSpentDoc(expenseSpent) + '</td><td></td></tr>' +
      '<tr><td class="c">4</td><td>Còn lại chi phí (= NS chi phí − Đã duyệt chi)</td><td class="r">' + reportRemainDoc(expenseBudget, expenseSpent) + '</td><td></td></tr>' +
      '<tr><td class="c">5</td><td>Tỷ lệ sử dụng ngân sách chi phí</td><td class="r">' + (budgetSpendKnown() ? expenseUtil + '%' : 'chưa có') + '</td><td>Không gộp doanh thu vào tỷ lệ này</td></tr>' +
      '<tr><td class="c">6</td><td>Số mã FAST / mã chi tiết</td><td class="r">' + hubFastCount(d) + ' / ' + d.codeCount + '</td><td>' + (hubNoFastCount(d) ? hubNoFastCount(d) + ' mã chưa gán mã FAST' : '') + '</td></tr>' +
      '<tr><td class="c">7</td><td>Dòng ngân sách đã duyệt / đang chờ duyệt / đã trả lại (năm ' + esc(d.fy) + ')</td><td class="r">' + d.approvedCount + ' / ' + d.pendingFyCount + ' / ' + d.rejectedCount + '</td><td></td></tr>' +
      '<tr><td class="c">8</td><td>Ngân sách chờ duyệt trong năm tờ trình</td><td class="r">' + d.pending.length + '</td><td class="r">' + moneyOrDash(d.pendingTotal) + '</td></tr>'
    )
    : (
      '<tr><td class="c">1</td><td>Tổng ngân sách ' + sideWord + ' năm tài chính ' + esc(d.fy) + '</td><td class="r">' + formatDocMoney(d.grandBudget) + '</td><td class="words">' + esc(docSoTien(d.grandBudget)) + '</td></tr>' +
      '<tr><td class="c">2</td><td>' + (d.side === 'revenue' ? 'Đã thu ghi nhận (nếu có)' : 'Tổng đã duyệt chi') + '</td><td class="r">' + reportSpentDoc(d.grandSpent) + '</td><td></td></tr>' +
      '<tr><td class="c">3</td><td>Số còn lại (= Ngân sách − Đã chi)</td><td class="r">' + reportRemainDoc(d.grandBudget, d.grandSpent) + '</td><td></td></tr>' +
      '<tr><td class="c">4</td><td>Tỷ lệ sử dụng ngân sách</td><td class="r">' + (d.side === 'revenue' ? '—' : (budgetSpendKnown() ? utilPct + '%' : 'chưa có')) + '</td><td></td></tr>' +
      '<tr><td class="c">5</td><td>Số mã FAST / mã chi tiết</td><td class="r">' + hubFastCount(d) + ' / ' + d.codeCount + '</td><td>' + (hubNoFastCount(d) ? hubNoFastCount(d) + ' mã chưa gán mã FAST' : '') + '</td></tr>' +
      '<tr><td class="c">6</td><td>Số nhóm hạng mục (cấp 2)</td><td class="r">' + d.groupCount + '</td><td></td></tr>' +
      '<tr><td class="c">7</td><td>Dòng ngân sách đã duyệt / đang chờ duyệt / đã trả lại (năm ' + esc(d.fy) + ')</td><td class="r">' + d.approvedCount + ' / ' + d.pendingFyCount + ' / ' + d.rejectedCount + '</td><td></td></tr>' +
      '<tr><td class="c">8</td><td>Ngân sách chờ duyệt trong năm tờ trình</td><td class="r">' + d.pending.length + '</td><td class="r">' + moneyOrDash(d.pendingTotal) + '</td></tr>'
    );

  const fundRows = d.packs.map(function (p, i) {
    return '<tr><td class="c">' + (i + 1) + '</td><td>' + esc(p.displayName) + '</td><td class="c">' + p.parentGroups.length +
      '</td><td class="c">' + p.codes + '</td><td class="r">' + moneyOrDash(p.budget) +
      '</td><td class="r">' + (p.side === 'revenue' ? '—' : reportSpentDoc(p.spent)) + '</td><td class="r">' + (p.side === 'revenue' ? '—' : reportRemainDoc(p.budget, p.spent)) + '</td></tr>';
  }).join('') +
    (d.side === 'both'
      ? '<tr class="tot"><td colspan="4" class="r">Tổng chi phí</td><td class="r">' + formatDocMoney(expenseBudget) +
        '</td><td class="r">' + reportSpentDoc(expenseSpent) + '</td><td class="r">' + reportRemainDoc(expenseBudget, expenseSpent) + '</td></tr>' +
        '<tr class="tot"><td colspan="4" class="r">Tổng doanh thu</td><td class="r">' + formatDocMoney(revenueBudget) +
        '</td><td class="r">—</td><td class="r">—</td></tr>'
      : '<tr class="tot"><td colspan="4" class="r">Tổng cộng</td><td class="r">' + formatDocMoney(d.grandBudget) +
        '</td><td class="r">' + reportSpentDoc(d.grandSpent) + '</td><td class="r">' + reportRemainDoc(d.grandBudget, d.grandSpent) + '</td></tr>');

  const parentCatalog = window.__hubProposalOpts ? '' : d.packs.map(function (p, pi) {
    const pl = String.fromCharCode(65 + pi);
    if (!p.parentGroups.length) {
      return '<section class="page sheet-landscape" id="dm-' + p.slug + '"><h3 class="pl-title">PHỤ LỤC ' + pl + '</h3>' +
        '<p class="pl-sub">DANH MỤC MÃ MẸ VÀ MÃ CON — ' + esc(p.displayName.toUpperCase()) +
        '<br><span class="normal">Kèm theo Tờ trình số: <span contenteditable="true">' + esc(docNo) + '</span> &nbsp;|&nbsp; Đơn vị tính: đồng &nbsp;|&nbsp; Khổ in: A4 ngang</span></p>' +
        '<p class="center muted">Chưa có mã ngân sách thuộc quỹ này.</p></section>';
    }
    const body = p.parentGroups.map(function (pg) {
      const kids = pg.children || [];
      const head = '<tr class="grp"><td colspan="6">Mã mẹ <span class="code">' + esc(pg.parentCode) + '</span> — ' +
        esc(pg.parentName) + ' &nbsp;·&nbsp; ' + esc(pg.l2) + ' &nbsp;·&nbsp; ' + kids.length +
        ' mã con &nbsp;·&nbsp; NS ' + (formatDocMoney(pg.budget) || '0') + ' đ &nbsp;·&nbsp; Đã duyệt chi ' + reportSpentDoc(pg.spent) + ' đ</td></tr>';
      const rows = kids.map(function (c, idx) {
        return '<tr><td class="c">' + (idx + 1) + '</td><td class="c code">' + esc(c.code) + '</td><td class="name">' +
          esc(c.name) + '</td><td class="r">' + moneyOrDash(c.budget) + '</td><td class="r">' + reportSpentDoc(c.spent) +
          '</td><td class="r">' + reportRemainDoc(c.budget, c.spent) + '</td></tr>';
      }).join('');
      return head + rows;
    }).join('');
    return '<section class="page sheet-landscape" id="dm-' + p.slug + '">' +
      '<h3 class="pl-title">PHỤ LỤC ' + pl + '</h3>' +
      '<p class="pl-sub">DANH MỤC MÃ MẸ VÀ MÃ CON — ' + esc(p.displayName.toUpperCase()) +
      '<br><span class="normal">Kèm theo Tờ trình số: <span contenteditable="true">' + esc(docNo) + '</span> &nbsp;|&nbsp; Đơn vị tính: đồng &nbsp;|&nbsp; Khổ in: A4 ngang</span></p>' +
      '<p class="sumline">Mã mẹ: <b>' + p.parentGroups.length + '</b> &nbsp;|&nbsp; Mã con: <b>' + p.codes +
      '</b> &nbsp;|&nbsp; Ngân sách: <b>' + formatDocMoney(p.budget) + '</b> đồng &nbsp;(<i>' + esc(docSoTien(p.budget)) + '</i>)</p>' +
      '<table class="grid"><colgroup><col style="width:6%"><col style="width:10%"><col style="width:42%">' +
      '<col style="width:14%"><col style="width:14%"><col style="width:14%"></colgroup><thead><tr>' +
      '<th>STT</th><th>Mã</th><th>Hạng mục</th><th>Ngân sách</th><th>Đã chi</th><th>Còn lại</th>' +
      '</tr></thead><tbody>' + body +
      '<tr class="tot"><td colspan="3" class="r">Cộng ' + esc(p.displayName) + '</td><td class="r">' + formatDocMoney(p.budget) +
      '</td><td class="r">' + reportSpentDoc(p.spent) + '</td><td class="r">' + reportRemainDoc(p.budget, p.spent) + '</td></tr></tbody></table></section>';
  }).join('');

  const monthHeads = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(function (m) {
    return '<th class="m">T' + m + '</th>';
  }).join('');
  const monthColgroup = '<col class="c-stt"><col class="c-code"><col class="c-name">' +
    '<col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m">' +
    '<col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m"><col class="c-m">' +
    '<col class="c-year">';
  const detail = d.packs.map(function (p, pi) {
    const pl = String.fromCharCode(65 + pi);
    const body = p.parentGroups.map(function (pg) {
      const kids = (pg.children || []).filter(function (c) {
        if (window.__hubProposalOpts && window.__hubProposalOpts.includeEmpty) return true;
        return (Number(c.budget) || 0) || (Number(c.spent) || 0) || c.status === 'Pending';
      });
      if (!kids.length) return '';
      const head = '<tr class="grp"><td colspan="16">' + (window.__hubProposalOpts ? 'Mã FAST' : 'Mã mẹ') + ' <span class="code">' + esc(pg.parentCode) + '</span> — ' +
        esc(pg.parentName) + ' &nbsp;·&nbsp; ' + esc(pg.l2) + ' &nbsp;·&nbsp; ' + kids.length +
        ' mã con &nbsp;·&nbsp; NS ' + (formatDocMoney(pg.budget) || '0') + ' đ &nbsp;·&nbsp; Đã duyệt chi ' + reportSpentDoc(pg.spent) + ' đ</td></tr>';
      const rows = kids.map(function (c, idx) {
        let months = '';
        for (let m = 1; m <= 12; m++) months += '<td class="num">' + moneyOrDash(c.monthsB[m]) + '</td>';
        const noteBits = (c.plans || []).map(planNotesText).filter(Boolean);
        const note = noteBits.length ? Array.from(new Set(noteBits)).join(' | ') : '';
        return '<tr><td class="c">' + (idx + 1) + '</td><td class="c code">' + esc(c.code) + (c.parent && c.parent !== c.code ? '<br><span style="font-size:7.5px;font-weight:400">' + esc(c.parent) + '</span>' : '') + '</td><td class="name"><span>' +
          esc(c.name) + '</span></td>' + months +
          '<td class="num">' + moneyOrDash(c.budget) + '</td></tr>' +
          (note ? '<tr class="note-row"><td></td><td colspan="15"><span class="label">Ghi chú:</span> ' + esc(note) + '</td></tr>' : '');
      }).join('');
      return head + rows;
    }).join('') || '<tr><td colspan="16" class="c">Không có hạng mục.</td></tr>';
    return '<section class="page sheet-landscape" id="pl-' + p.slug + '">' +
      '<h3 class="pl-title">PHỤ LỤC CHI TIẾT ' + pl + '</h3>' +
      '<p class="pl-sub">PHÂN BỔ NGÂN SÁCH THEO THÁNG T1–T12 — ' + esc(p.displayName.toUpperCase()) +
      '<br><span class="normal">Kèm theo Tờ trình số: <span contenteditable="true">' + esc(docNo) + '</span> &nbsp;|&nbsp; Đơn vị tính: đồng &nbsp;|&nbsp; Khổ in: A4 ngang</span></p>' +
      '<p class="sumline">Ngân sách: <b>' + formatDocMoney(p.budget) + '</b> đồng (<i>' + esc(docSoTien(p.budget)) +
      '</i>) &nbsp;|&nbsp; Đã chi: <b>' + reportSpentDoc(p.spent) + '</b> &nbsp;|&nbsp; Còn lại: <b>' + reportRemainDoc(p.budget, p.spent) + '</b></p>' +
      '<table class="month-grid"><colgroup>' + monthColgroup + '</colgroup><thead><tr><th>STT</th><th>Mã</th><th>Hạng mục</th>' +
      monthHeads + '<th>Năm</th></tr></thead><tbody>' + body +
      '<tr class="tot"><td colspan="15" class="r">Cộng ' + esc(p.displayName) + '</td><td class="num">' + formatDocMoney(p.budget) +
      '</td></tr></tbody></table></section>';
  }).join('');

  const pendingRows = d.pending.length
    ? d.pending.map(function (p, i) {
        return '<tr><td class="c">' + (i + 1) + '</td><td class="c code">' + esc(parentCodeOf(p.Code)) + '</td><td class="c code">' +
          esc(p.Code || '') + '</td><td>' + esc(p.Name || '') + '</td><td class="c">' +
          esc(String(normalizeFiscalYear(p.FiscalYear) || '')) + '</td><td>' + esc(normProject(p.Project)) +
          '</td><td class="c">' + esc(planTypeLabel(p)) + '</td><td class="r">' + formatDocMoney(getPlanAnnualAmount(p)) +
          '</td><td>' + esc(p.RequestedBy || '') + '</td><td class="sm">' + esc(planNotesText(p)) + '</td></tr>';
      }).join('')
    : '<tr><td colspan="10" class="c">Không có yêu cầu chờ duyệt.</td></tr>';

  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>Tờ trình ' + esc(docNo) + '</title><style>' +
    '@page{size:A4 portrait;margin:16mm 16mm 16mm 18mm}' +
    '@page cover{size:A4 portrait;margin:18mm 18mm 18mm 22mm}' +
    '@page land{size:A4 landscape;margin:8mm}' +
    '*{box-sizing:border-box}' +
    'body{margin:0;background:#c5cdd8;color:#000;font:13.5px/1.5 "Times New Roman",Times,serif}' +
    '.bar{position:sticky;top:0;z-index:9;display:flex;justify-content:space-between;align-items:center;gap:12px;' +
    'padding:10px 18px;background:#1a1a1a;color:var(--card, #ffffff);font:12px/1.3 "Segoe UI",sans-serif}' +
    '.bar b{font-weight:600;letter-spacing:.02em}.bar button{border:0;border-radius:4px;padding:8px 16px;' +
    'background:var(--card, #ffffff);color:#111;font-weight:700;cursor:pointer}' +
    '.page{margin:14px auto;background:var(--card, #ffffff);box-shadow:0 8px 28px rgba(0,0,0,.18)}' +
    '.page.sheet-portrait,.page.cover{width:210mm;min-height:297mm;padding:18mm 18mm 16mm 20mm}' +
    '.page.sheet-landscape{width:297mm;min-height:210mm;padding:10mm 10mm}' +
    '.head{display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:8px}' +
    '.left,.right{text-align:center}' +
    '.org-name{font-weight:700;text-transform:uppercase;font-size:13.5px;line-height:1.35}' +
    '.org-line{width:42%;border-bottom:1px solid #000;margin:4px auto 8px}' +
    '.nation{font-weight:700;text-transform:uppercase;font-size:13.5px;letter-spacing:.3px;line-height:1.35}' +
    '.motto{font-style:italic;font-size:13.5px;margin-top:2px}' +
    '.nation-line{width:38%;border-bottom:1px solid #000;margin:4px auto 8px}' +
    '.doc-no{font-size:13.5px;margin-top:2px}.date{font-style:italic;font-size:13.5px;margin-top:6px}' +
    '.doc-type{text-align:center;font-weight:700;font-size:18px;text-transform:uppercase;margin:18px 0 4px;letter-spacing:1px}' +
    '.doc-title{text-align:center;font-weight:700;font-size:14.5px;margin:0 0 4px}' +
    '.doc-vv{text-align:center;font-size:13.5px;margin:0 0 14px}' +
    'h2{font-size:13.5px;font-weight:700;margin:16px 0 8px;text-transform:uppercase}' +
    'h3.pl-title{text-align:center;font-size:16px;font-weight:700;margin:0 0 4px;letter-spacing:.8px;white-space:nowrap}' +
    '.pl-sub{text-align:center;font-weight:700;font-size:13px;margin:0 0 6px;line-height:1.35;text-transform:uppercase}' +
    '.pl-sub .normal{font-weight:400;text-transform:none;font-size:12px}' +
    'p{margin:5px 0;text-align:justify}.indent{text-indent:1.2em}' +
    '.center{text-align:center}.muted{color:#333}.tiny{font-size:11px;margin-top:2px;font-weight:400}' +
    '.sumline{text-align:center;margin:4px 0 8px;font-size:12px;font-weight:400}' +
    '.toc{margin:6px 0 10px 22px;padding:0}.toc li{margin:4px 0;line-height:1.45}.toc a{color:#000;text-decoration:none}' +
    'table{width:100%;border-collapse:collapse;table-layout:fixed;margin:8px 0 12px}' +
    'th,td{border:1px solid #777;padding:7px 7px 9px;vertical-align:middle;font-size:12.5px;font-weight:400;line-height:1.15}' +
    'th{background:#f4f4f4;font-weight:600;text-align:center;font-size:12px;padding:8px 6px}' +
    'td.r,th.r{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}' +
    'td.c,th.c{text-align:center}' +
    'tr.tot td{font-weight:600;background:#f3f3f3}' +
    'tr.grp td{background:#f6f6f6;font-weight:600;white-space:normal}' +
    '.code{font-family:"Times New Roman",Times,serif;font-weight:600}' +
    '.sm{font-size:11px;line-height:1.35}.words{font-style:italic;font-size:11.5px}' +
    '.kids{font-size:12px;line-height:1.45}.child-line{margin:1px 0}' +
    '.child-line .idx{display:inline-block;min-width:16px;color:#444}' +
    'table.month-grid{table-layout:fixed;width:100%;margin:4px 0 0}' +
    'table.month-grid th,table.month-grid td{padding:0;font-size:10px;line-height:1;vertical-align:middle;height:24px}' +
    'table.month-grid th{font-size:10px;white-space:nowrap;font-weight:600;height:22px;line-height:22px;padding:0 3px}' +
    'table.month-grid col.c-stt{width:10mm}table.month-grid col.c-code{width:16mm}' +
    'table.month-grid col.c-name{width:46mm}table.month-grid col.c-m{width:13.5mm}' +
    'table.month-grid col.c-year{width:18mm}' +
    'table.month-grid td.name{white-space:normal;text-align:left;line-height:1.25;height:auto;padding:5px 4px}' +
    'table.month-grid td.num,table.month-grid td.c,table.month-grid td.code{' +
    'text-align:center;white-space:nowrap;height:24px;line-height:24px;padding:0 3px 2px}' +
    'table.month-grid td.num{text-align:right;font-variant-numeric:tabular-nums;font-size:9.5px}' +
    'table.month-grid td.code{white-space:nowrap}' +
    'table.month-grid tr.grp td,table.month-grid tr.tot td{height:auto;line-height:1.25;padding:5px 4px}' +
    'tr.note-row td{border-top:0;font-size:10.5px;color:#333;background:#fafafa;font-style:italic}' +
    'tr.note-row .label{font-weight:600;font-style:italic}' +
    '.sign-wrap{display:grid;grid-template-columns:1.1fr 1fr;gap:24px;margin-top:18px;page-break-inside:avoid}' +
    '.noi-nhan{font-size:12.5px}.noi-nhan b{font-size:13px}.noi-nhan ul{margin:4px 0 0 16px;padding:0}' +
    '.ky{text-align:center}.ky .role{font-weight:700;text-transform:uppercase;font-size:12.5px}' +
    '.ky .hint{font-style:italic;font-size:12px;margin-top:2px}.ky .space{height:72px}' +
    '.ky .name{font-weight:700;min-height:18px;outline:none}' +
    '.signs4{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:22px;page-break-inside:avoid}' +
    '.sign{text-align:center}.sign .role{font-weight:700;text-transform:uppercase;font-size:11.5px}' +
    '.sign .hint{font-style:italic;font-size:11px}.sign .space{height:70px}' +
    '.sign .who{border-bottom:1px dotted #000;min-height:18px;outline:none;margin:0 6px}' +
    '.foot-note{margin-top:14px;font-size:11px;font-style:italic;border-top:1px solid #999;padding-top:6px}' +
    '.unit{font-size:12px;font-style:italic;margin:2px 0 8px}' +
    '[contenteditable=true]{border-bottom:1px dotted #666;outline:none}' +
    '@media print{body{background:var(--card, #ffffff)}.bar,.foot-note{display:none}' +
    '.page{margin:0;box-shadow:none;page-break-after:always;break-after:page}' +
    '.page.cover,.page.sheet-portrait{width:auto;min-height:auto;padding:0;page:cover}' +
    '.page.sheet-landscape{width:auto;min-height:auto;padding:0;page:land}' +
    'a{text-decoration:none}thead{display:table-header-group}tr{page-break-inside:avoid}[contenteditable=true]{border:0}}' +
    '</style></head><body>' +
    '<div class="bar"><b>TỜ TRÌNH NGÂN SÁCH</b><span>Tờ trình / danh mục: A4 dọc &nbsp;·&nbsp; Phụ lục tháng: A4 ngang</span>' +
    '<button type="button" onclick="(function(){var fn=window.opener&&window.opener.downloadBudgetProposalPdf;var name=\'' + String('ToTrinh_NganSach_' + d.fy + '_' + projSlug + '.pdf').replace(/[^\w.-]+/g, '') + '\';if(!fn){window.print();return;}fn(\'<!DOCTYPE html>\'+document.documentElement.outerHTML,name).catch(function(e){alert(e&&e.message||e);});})()">Tải PDF từ bản này</button></div>' +

    '<section class="page cover sheet-portrait">' +
    '<div class="head"><div class="left"><div class="org-name" contenteditable="true">BAN QUẢN LÝ DỰ ÁN<br>' + esc(d.project) +
    '</div><div class="org-line"></div><div class="doc-no">Số: <b contenteditable="true">' + esc(docNo) +
    '</b></div></div><div class="right"><div class="nation">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>' +
    '<div class="motto">Độc lập - Tự do - Hạnh phúc</div><div class="nation-line"></div>' +
    '<div class="date" contenteditable="true">' + esc(place) + ', ' + esc(dateLine) + '</div></div></div>' +

    '<div class="doc-type">TỜ TRÌNH</div>' +
    '<div class="doc-title">Về việc trình báo cáo ngân sách ' + sideWord + ' năm tài chính ' + esc(d.fy) + '</div>' +
    '<div class="doc-vv">V/v: Phê duyệt / xem xét ngân sách ' + sideWord + ' dự án <b>' + esc(d.project) + '</b></div>' +

    '<p><b>Kính gửi:</b> <span contenteditable="true">' + esc(hubOpts.toText || 'Ban Quản trị / Ban Quản lý / Các bên liên quan') + '</span></p>' +
    '<p class="indent">Căn cứ chức năng, nhiệm vụ của Ban Quản lý dự án; căn cứ kế hoạch vận hành và phân bổ ngân sách năm tài chính ' +
    esc(d.fy) + '; căn cứ số liệu ngân sách — chi tiêu đã được ghi nhận trên hệ thống Quản lý Tài chính Demo Property tại thời điểm <b>' +
    esc(now.toLocaleString('vi-VN')) + '</b>' + (d.exportedBy ? (' (người xuất: <b>' + esc(d.exportedBy) + '</b>)') : '') +
    ', Ban Quản lý kính trình nội dung như sau:</p>' +

    '<h2>I. Căn cứ và mục đích</h2>' +
    '<p class="indent">1. Căn cứ kế hoạch vận hành, phân bổ nguồn quỹ và quản lý ngân sách ' + sideWord + ' năm tài chính ' + esc(d.fy) +
    ' của dự án <b>' + esc(d.project) + '</b>.</p>' +
    '<p class="indent">2. Căn cứ các nguồn quỹ của danh mục đang dùng' +
    (d.packs.length ? ': <b>' + esc(d.packs.map(function (p) { return p.displayName; }).join('; ')) + '</b>.' : '.') + '</p>' +
    '<p class="indent">3. Mục đích: tổng hợp chỉ số ngân sách; ' +
    (window.__hubProposalOpts ? 'tổng hợp theo mã FAST; chi tiết phân bổ theo tháng của từng quỹ; ' : 'trình bày cấu trúc <b>mã mẹ — danh sách mã con</b>; chi tiết phân bổ theo tháng; ') +
    'danh sách đang chờ duyệt, làm cơ sở xem xét, phê duyệt và giám sát thực hiện.</p>' +

    '<h2>II. Tóm tắt chỉ số ngân sách</h2>' +
    '<p class="unit">Đơn vị tính: đồng.</p>' +
    '<table><thead><tr><th style="width:40px">STT</th><th>Chỉ tiêu</th><th style="width:120px">Giá trị</th><th>Ghi chú / bằng chữ</th></tr></thead><tbody>' +
    kpiRows + '</tbody></table>' +

    '<h2>III. Tổng hợp theo quỹ</h2>' +
    '<table><thead><tr><th style="width:40px">STT</th><th>Quỹ</th><th style="width:80px">' + (window.__hubProposalOpts ? 'Số mã FAST' : 'Số mã mẹ') + '</th><th style="width:70px">Số mã con</th>' +
    '<th style="width:100px">Ngân sách</th><th style="width:100px">Đã duyệt chi</th><th style="width:100px">Còn lại</th></tr></thead><tbody>' +
    fundRows + '</tbody></table>' +
    '<p class="indent">' + (d.side === 'both'
      ? ('Tổng ngân sách chi phí năm tài chính ' + esc(d.fy) + ': <b>' + formatDocMoney(expenseBudget) + '</b> đồng. Tổng ngân sách doanh thu: <b>' + formatDocMoney(revenueBudget) + '</b> đồng. Không cộng chung hai bên khi đối chiếu chi.')
      : ('Tổng ngân sách ' + sideWord + ' năm tài chính ' + esc(d.fy) + ': <b>' + formatDocMoney(d.grandBudget) + '</b> đồng (<i>' + esc(docSoTien(d.grandBudget)) + '</i>).')) + '</p>' +

    '<h2>IV. Nội dung phụ lục kèm theo</h2>' +
    '<p class="indent">Tờ trình này kèm theo các phụ lục sau (là phần không tách rời):</p>' +
    '<ol class="toc"><li><a href="#fast-summary">Phụ lục FAST — Tổng hợp theo mã FAST</a></li>' +
    (window.__hubProposalOpts ? '' : d.packs.map(function (p, i) {
      return '<li>Phụ lục ' + String.fromCharCode(65 + i) +
        ' — Danh mục mã mẹ / mã con: ' + esc(p.displayName) + '</li>';
    }).join('')) +
    d.packs.map(function (p, i) {
      return '<li><a href="#pl-' + p.slug + '">Phụ lục chi tiết ' + String.fromCharCode(65 + i) +
        ' — Phân bổ theo tháng T1–T12: ' + esc(p.displayName) + '</a></li>';
    }).join('') +
    '<li><a href="#pending">Phụ lục — Ngân sách đang chờ duyệt</a></li>' + (window.__hubProposalOpts && d.side !== 'revenue' ? '<li><a href="#pending-spend">Phụ lục — Yêu cầu chi đang chờ duyệt</a></li>' : '') +
    '</ol>' +

    '<div class="proposal-end" style="page-break-inside:avoid;break-inside:avoid"><h2>V. Đề xuất</h2>' +
    '<p class="indent">1. Kính đề nghị các cấp có thẩm quyền xem xét, cho ý kiến và phê duyệt nội dung tờ trình kèm phụ lục.</p>' +
    '<p class="indent">2. Giao Ban Quản lý tổ chức theo dõi, kiểm soát chi tiêu theo đúng mã ngân sách đã được duyệt.</p>' +
    '<p class="indent">3. Tờ trình được lập thành <b contenteditable="true">02 (hai)</b> bản có giá trị pháp lý như nhau.</p>' +

    '<div class="sign-wrap">' +
    '<div class="noi-nhan"><b>Nơi nhận:</b><ul contenteditable="true">' +
    '<li>Như kính gửi;</li><li>Lưu: VT, BQL.</li></ul></div>' +
    '</div>' +

    '<div class="signs4">' +
    [['Người lập biểu', hubOpts.preparer], ['Kế toán trưởng', hubOpts.accountant], ['Trưởng ban quản lý', hubOpts.manager], ['Đại diện ban quản trị', hubOpts.board]].map(function (pair) {
      return '<div class="sign"><div class="role">' + pair[0] + '</div><div class="hint">(Ký, ghi rõ họ tên)</div>' +
        '<div class="space"></div><div class="who" contenteditable="true">' + esc(pair[1] || '') + '</div></div>';
    }).join('') +
    '</div></div>' +
    '<p class="foot-note">Số tờ trình, địa danh và họ tên người ký cần được hoàn thiện trước khi trình ký.</p>' +
    '</section>' +

    hubProposalFastAppendix(d, docNo) +
    parentCatalog +
    detail +

    '<section class="page sheet-landscape" id="pending">' +
    '<h3 class="pl-title">PHỤ LỤC</h3>' +
    '<p class="pl-sub">NGÂN SÁCH ĐANG CHỜ DUYỆT<br><span class="normal">Kèm theo Tờ trình số: <span contenteditable="true">' +
    esc(docNo) + '</span> &nbsp;|&nbsp; Đơn vị tính: đồng &nbsp;|&nbsp; Khổ in: A4 ngang</span></p>' +
    '<table class="grid"><thead><tr><th>STT</th><th>Mã mẹ</th><th>Mã con</th><th>Hạng mục</th><th>Năm TC</th><th>Dự án</th>' +
    '<th>Loại</th><th>Số tiền</th><th>Người yêu cầu</th><th>Ghi chú</th></tr></thead><tbody>' + pendingRows +
    '<tr class="tot"><td colspan="7" class="r">Tổng chờ duyệt</td><td class="r">' + moneyOrDash(d.pendingTotal) +
    '</td><td colspan="2"></td></tr></tbody></table></section>' +
    (window.__hubProposalOpts && d.side !== 'revenue' ? hubProposalPendingSpendAppendix(d, docNo) : '') +
    '</body></html>';

  if (hubOpts.preview) { hubOpenHtmlDoc(html, 'ToTrinh_NganSach_' + d.fy + '_' + projSlug + '.html'); return; }
  try {
    await downloadBudgetProposalPdf(html, 'ToTrinh_NganSach_' + d.fy + '_' + projSlug + '.pdf');
    runGas('recordBudgetMinutes', currentUser, {
      docNo: docNo, project: d.project, year: d.fy,
      total: d.grandBudget, codes: d.codeCount, kind: 'to_trinh', scope: hubOpts.scope || 'year'
    }).catch(function () {});
    showToast('Đã tải tờ trình PDF. Điền số văn bản và họ tên trước khi trình ký.', 'success');
  } catch (err) {
    console.error('Budget proposal PDF export failed', err);
    showToast('Không xuất được tờ trình PDF: ' + (err && err.message || err), 'error');
  }
}

function getJsPdfCtor_() {
  if (window.jspdf && window.jspdf.jsPDF) return window.jspdf.jsPDF;
  if (window.jsPDF) return window.jsPDF;
  throw new Error('jsPDF chưa tải');
}

function mmToPx_(mm) {
  return Math.round(mm * 96 / 25.4);
}

function paginateProposalSection_(section, pageHpx) {
  section.style.minHeight = '0';
  section.style.height = 'auto';
  // The cover contains several tables and prose blocks; splitting only its first
  // table would leave later blocks clipped by the fixed PDF page canvas.
  if (section.classList.contains('cover')) return paginateProposalBlocks_(section, pageHpx);
  const table = section.querySelector('table');
  if (table && table.tBodies[0] && table.tBodies[0].rows.length) {
    return paginateProposalTable_(section, table, pageHpx);
  }
  return paginateProposalBlocks_(section, pageHpx);
}

function paginateProposalTable_(section, table, pageHpx) {
  const tbody = table.tBodies[0];
  const rows = Array.from(tbody.rows);
  const thead = table.tHead;
  const secTop = section.getBoundingClientRect().top;
  const tableTop = table.getBoundingClientRect().top;
  const theadH = thead ? thead.getBoundingClientRect().height : 0;
  const topH = Math.max(0, tableTop - secTop) + theadH;
  const budget = Math.max(90, pageHpx - 18);
  const hOf = function (row) { return Math.ceil(row.getBoundingClientRect().height || 22); };
  const units = [];
  for (let i = 0; i < rows.length; i++) {
    const unit = { nodes: [rows[i]], h: hOf(rows[i]) };
    if (rows[i + 1] && rows[i + 1].classList.contains('note-row')) {
      unit.nodes.push(rows[i + 1]);
      unit.h += hOf(rows[i + 1]);
      i++;
    }
    units.push(unit);
  }
  if (!units.length) return [section];
  const chunks = [];
  let cur = [];
  let used = topH;
  units.forEach(function (unit) {
    if (cur.length && used + unit.h > budget) {
      const last = cur[cur.length - 1];
      if (cur.length > 1 && last.nodes.length === 1 && last.nodes[0].classList.contains('grp')) {
        cur.pop();
        chunks.push(cur);
        cur = [last, unit];
        used = topH + last.h + unit.h;
        return;
      }
      chunks.push(cur);
      cur = [unit];
      used = topH + unit.h;
      return;
    }
    cur.push(unit);
    used += unit.h;
  });
  if (cur.length) chunks.push(cur);
  if (chunks.length <= 1) return [section];
  const parent = section.parentNode;
  const pages = chunks.map(function (chunk, idx) {
    const clone = section.cloneNode(true);
    if (idx > 0) {
      const title = clone.querySelector('.pl-title');
      if (title && title.textContent.indexOf('(tiếp theo)') < 0) {
        title.textContent = title.textContent.replace(/\s+$/, '') + ' (tiếp theo)';
      }
      const sum = clone.querySelector('.sumline');
      if (sum) sum.remove();
    }
    const cloneBody = clone.querySelector('tbody');
    cloneBody.innerHTML = '';
    chunk.forEach(function (unit) {
      unit.nodes.forEach(function (node) { cloneBody.appendChild(node.cloneNode(true)); });
    });
    parent.insertBefore(clone, section);
    return clone;
  });
  section.remove();
  return pages;
}

function paginateProposalBlocks_(section, pageHpx) {
  if (section.scrollHeight <= pageHpx + 6) return [section];
  const kids = [];
  Array.from(section.children).forEach(function (el) {
    if (el.offsetHeight > pageHpx - 72 && el.children && el.children.length > 1) {
      Array.from(el.children).forEach(function (child) { kids.push(child); });
    } else kids.push(el);
  });
  if (kids.length < 2) return [section];
  const css = section.ownerDocument.defaultView.getComputedStyle(section);
  const budget = Math.max(90, pageHpx - parseFloat(css.paddingTop || 0) - parseFloat(css.paddingBottom || 0) - 48);
  const chunks = [];
  let cur = [];
  let start = 0;
  kids.forEach(function (el, i) {
    // Keep a section heading with its first paragraph or summary table.
    let next = el;
    if (el.tagName === 'H2' && kids[i + 1]) {
      next = kids[i + 1];
      if (next.classList.contains('unit') && kids[i + 2] && kids[i + 2].tagName === 'TABLE') next = kids[i + 2];
    }
    const bottom = next.offsetTop + next.offsetHeight;
    if (!cur.length) start = el.offsetTop;
    if (cur.length && bottom - start > budget) {
      chunks.push(cur);
      cur = [el];
      start = el.offsetTop;
    } else {
      cur.push(el);
    }
  });
  if (cur.length) chunks.push(cur);
  if (chunks.length <= 1) return [section];
  const parent = section.parentNode;
  const pages = chunks.map(function (chunk, idx) {
    const clone = section.cloneNode(false);
    chunk.forEach(function (el) { clone.appendChild(el.cloneNode(true)); });
    if (idx > 0) {
      const heading = section.ownerDocument.createElement('h3');
      heading.className = 'pl-title';
      heading.textContent = 'TỜ TRÌNH (tiếp theo)';
      clone.insertBefore(heading, clone.firstChild);
    }
    parent.insertBefore(clone, section);
    return clone;
  });
  section.remove();
  return pages;
}

function proposalPdfTextRuns_(section, pageW, pageH) {
  const doc=section.ownerDocument, win=doc.defaultView, box=section.getBoundingClientRect();
  const walker=doc.createTreeWalker(section,win.NodeFilter.SHOW_TEXT),range=doc.createRange(),runs=[];
  let node;
  while((node=walker.nextNode())) {
    const parent=node.parentElement;
    if(!parent||parent.closest('script,style,.bar,.foot-note')||!node.nodeValue.trim())continue;
    const style=win.getComputedStyle(parent),fontPx=parseFloat(style.fontSize)||13;
    const weight=parseInt(style.fontWeight,10)||(/bold/i.test(style.fontWeight)?700:400);
    const ink={fontPx:fontPx,fontStyle:(weight>=600?'bold':'')+(/italic|oblique/.test(style.fontStyle)?'italic':''),color:style.color};
    const words=node.nodeValue.matchAll(/\S+\s*/g);
    let line=null;
    for(const word of words){
      const value=word[0].trim();range.setStart(node,word.index);range.setEnd(node,word.index+value.length);
      const rect=range.getBoundingClientRect();
      if(!value||!rect.width||!rect.height)continue;
      if(line&&Math.abs(line.top-rect.top)<3){line.end=word.index+value.length;line.right=rect.right;line.bottom=rect.bottom;}
      else{
        if(line)runs.push({text:node.nodeValue.slice(line.start,line.end).trim(),...line,...ink});
        line={start:word.index,end:word.index+value.length,left:rect.left,top:rect.top,bottom:rect.bottom,right:rect.right};
      }
    }
    if(line)runs.push({text:node.nodeValue.slice(line.start,line.end).trim(),...line,...ink});
  }
  range.detach();
  return runs.map(r=>({text:r.text,x:Math.max(1,(r.left-box.left)*pageW/box.width),y:Math.max(1,(r.bottom-box.top)*pageH/box.height),width:Math.max(0,(r.right-r.left)*pageW/box.width),fontSize:Math.max(5,r.fontPx*0.75),fontStyle:r.fontStyle||'normal',color:r.color}))
    .filter(r=>r.x<pageW&&r.y<pageH);
}

let proposalPdfSerifCache=null;
async function downloadBudgetProposalPdf(html, filename) {
  await Promise.all([ensureHtml2canvas(), ensureJsPdf()]);
  const fontBytes=proposalPdfSerifCache||(proposalPdfSerifCache=Object.fromEntries(await Promise.all(
    ['normal','bold','italic','bolditalic'].map(async style=>[style,await hubPdfFontBytes(style)]))));
  if(Object.values(fontBytes).some(value=>!(value instanceof ArrayBuffer)))throw new Error('Không tải được phông chữ PDF Unicode');
  const html2canvasFn = window.html2canvas;
  if (!html2canvasFn) throw new Error('html2canvas chưa tải');
  const JsPDF = getJsPdfCtor_();
  const host = document.createElement('iframe');
  host.setAttribute('aria-hidden', 'true');
  host.style.cssText = 'position:fixed;left:0;top:0;border:0;opacity:0;pointer-events:none;z-index:-1;background:#fff';
  document.body.appendChild(host);
  try {
    const doc = host.contentDocument;
    const win = host.contentWindow;
    doc.open();
    doc.write(html);
    doc.close();
    const hide = doc.createElement('style');
    hide.textContent = 'html,body{margin:0!important;padding:0!important;background:#fff!important;overflow:visible!important}' +
      '.bar,.foot-note{display:none!important}' +
      '.page{margin:0!important;box-shadow:none!important;position:relative!important;left:0!important;right:auto!important;transform:none!important;overflow:hidden!important}' +
      '[contenteditable=true]{border:0!important}' +
      'th,td{vertical-align:middle!important}' +
      'table.month-grid td.num,table.month-grid td.c,table.month-grid td.code{' +
      'height:26px!important;line-height:24px!important;padding:0 3px 3px!important}' +
      'table.month-grid td.name{padding:6px 4px 7px!important}' +
      'thead{display:table-header-group}tr{page-break-inside:avoid}' +
      '.pdf-vector-ink,.pdf-vector-ink *{color:transparent!important;-webkit-text-fill-color:transparent!important;text-shadow:none!important}';
    doc.head.appendChild(hide);
    if (doc.fonts && doc.fonts.ready) await doc.fonts.ready;
    const waitFrame = function () {
      return new Promise(function (resolve) { win.requestAnimationFrame(function () { win.requestAnimationFrame(resolve); }); });
    };
    const originals = Array.from(doc.querySelectorAll('.page'));
    if (!originals.length) throw new Error('Tờ trình không có nội dung.');
    const pages = [];
    originals.forEach(function (section) {
      const landscape = section.classList.contains('sheet-landscape');
      const pageW = landscape ? 297 : 210;
      const pageH = landscape ? 210 : 297;
      const widthPx = mmToPx_(pageW);
      const heightPx = mmToPx_(pageH);
      host.style.width = widthPx + 'px';
      section.style.margin = '0';
      section.style.width = pageW + 'mm';
      section.style.maxWidth = pageW + 'mm';
      section.style.minHeight = '0';
      host.style.height = Math.max(heightPx, section.scrollHeight + 48) + 'px';
      void section.offsetHeight;
      const split = paginateProposalSection_(section, heightPx);
      split.forEach(function (page) {
        page.setAttribute('data-land', landscape ? '1' : '0');
        page.setAttribute('data-pw', String(pageW));
        page.setAttribute('data-ph', String(pageH));
        pages.push(page);
      });
    });
    let pdf = null;
    for (let i = 0; i < pages.length; i++) {
      showLoading('Đang dựng trang ' + (i + 1) + '/' + pages.length + '…');
      await new Promise(function (resolve) { setTimeout(resolve, 0); });
      const section = pages[i];
      const landscape = section.getAttribute('data-land') === '1';
      const pageW = Number(section.getAttribute('data-pw')) || (landscape ? 297 : 210);
      const pageH = Number(section.getAttribute('data-ph')) || (landscape ? 210 : 297);
      const widthPx = mmToPx_(pageW);
      const heightPx = mmToPx_(pageH);
      host.style.width = widthPx + 'px';
      host.style.height = (heightPx + 24) + 'px';
      section.style.margin = '0';
      section.style.width = pageW + 'mm';
      section.style.maxWidth = pageW + 'mm';
      section.style.minHeight = pageH + 'mm';
      section.style.overflow = 'hidden';
      void section.offsetWidth;
      await waitFrame();
      const textRuns=proposalPdfTextRuns_(section,pageW,pageH);
      section.classList.add('pdf-vector-ink');
      const canvas = await html2canvasFn(section, {
        scale: 2,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
        x: 0,
        y: 0,
        scrollX: 0,
        scrollY: 0,
        windowWidth: widthPx,
        windowHeight: heightPx,
        width: widthPx,
        height: heightPx
      });
      section.classList.remove('pdf-vector-ink');
      const orient = landscape ? 'landscape' : 'portrait';
      if (!pdf) {
        pdf = new JsPDF({ unit: 'mm', format: 'a4', orientation: orient });
        for (const style of Object.keys(fontBytes)) {
          const file='DejaVuSerif-'+style+'.ttf';
          pdf.addFileToVFS(file, await hubPdfFontBinary(fontBytes[style]));
          pdf.addFont(file,'DejaVuSerif',style);
        }
      } else pdf.addPage('a4', orient);
      pdf.addImage(canvas.toDataURL('image/jpeg', 0.93), 'JPEG', 0, 0, pageW, pageH);
      textRuns.forEach(function(run){
        const rgb=(run.color.match(/\d+/g)||[]).slice(0,3).map(Number);
        pdf.setTextColor(rgb.length===3?rgb[0]:0,rgb.length===3?rgb[1]:0,rgb.length===3?rgb[2]:0);
        pdf.setFont('DejaVuSerif',run.fontStyle);pdf.setFontSize(run.fontSize);
        const measured=pdf.getTextWidth(run.text),scale=measured>0?Math.max(0.5,Math.min(1.5,run.width/measured)):1;
        pdf.text(run.text,run.x,run.y,{horizontalScale:scale});
      });
    }
    if (!pdf) throw new Error('Không tạo được PDF');
    pdf.save(filename);
  } finally {
    host.remove();
  }
}

function exportBudgetHtmlReport() {
  if (!window.__hubProposalRun) {
    window.__hubProposalKind = 'html';
    return hubOpenProposalDialog();
  }
  const d = collectBudgetReportData();
  if (!d.grandBudget && !d.pending.length && !d.codeCount) {
    showToast('Chưa có dữ liệu ngân sách để xuất báo cáo HTML.', 'error');
    return;
  }
  const htmlExpensePacks = d.packs.filter(function (p) { return p.side !== 'revenue'; });
  const htmlRevenuePacks = d.packs.filter(function (p) { return p.side === 'revenue'; });
  const htmlExpenseBudget = htmlExpensePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const htmlExpenseSpent = htmlExpensePacks.reduce(function (s, p) { return s + (Number(p.spent) || 0); }, 0);
  const htmlRevenueBudget = htmlRevenuePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const utilBase = d.side === 'both' ? htmlExpenseBudget : d.grandBudget;
  const utilSpent = d.side === 'both' ? htmlExpenseSpent : d.grandSpent;
  const utilPct = utilBase ? Math.round(utilSpent / utilBase * 100) : 0;
  const barPct = Math.max(0, Math.min(100, utilPct));
  const nav = d.packs.map(function (p) {
    return '<a href="#fund-' + p.slug + '">' + esc(p.displayName) + '</a>';
  }).join('') + '<a href="#pending">Chờ duyệt (' + d.pending.length + ')</a><a href="#toc">Mục lục</a>';

  const kpiCards = d.side === 'both'
    ? (
      '<div class="kpis">' +
        '<div class="kpi"><div class="lab">NS chi phí</div><div class="val">' + formatR(htmlExpenseBudget) + '</div></div>' +
        '<div class="kpi"><div class="lab">NS doanh thu</div><div class="val">' + formatR(htmlRevenueBudget) + '</div></div>' +
        '<div class="kpi"><div class="lab">Đã duyệt chi</div><div class="val v">' + reportSpentR(htmlExpenseSpent) + '</div></div>' +
        '<div class="kpi"><div class="lab">Còn lại chi phí</div><div class="val ' + (budgetSpendKnown() ? ((htmlExpenseBudget - htmlExpenseSpent) < 0 ? 'bad' : 'ok') : '') + '">' + reportRemainR(htmlExpenseBudget, htmlExpenseSpent) + '</div></div>' +
        '<div class="kpi"><div class="lab">% dùng chi phí</div><div class="val">' + (budgetSpendKnown() ? utilPct + '%' : 'chưa có') + '</div><div class="bar"><i style="width:' + (budgetSpendKnown() ? barPct : 0) + '%"></i></div></div>' +
        '<div class="kpi"><div class="lab">Chờ duyệt</div><div class="val warn">' + d.pending.length + '</div><div class="sub">' + formatR(d.pendingTotal) + '</div></div>' +
      '</div>'
    )
    : (
      '<div class="kpis">' +
        '<div class="kpi"><div class="lab">Ngân sách</div><div class="val">' + formatR(d.grandBudget) + '</div></div>' +
        '<div class="kpi"><div class="lab">' + (d.side === 'revenue' ? 'Đã thu (nếu có)' : 'Đã duyệt chi') + '</div><div class="val v">' + reportSpentR(d.grandSpent) + '</div></div>' +
        '<div class="kpi"><div class="lab">Còn lại</div><div class="val ' + (budgetSpendKnown() ? (d.grandRemain < 0 ? 'bad' : 'ok') : '') + '">' + reportRemainR(d.grandBudget, d.grandSpent) + '</div></div>' +
        '<div class="kpi"><div class="lab">% sử dụng</div><div class="val">' + (d.side === 'revenue' ? '—' : (budgetSpendKnown() ? utilPct + '%' : 'chưa có')) + '</div><div class="bar"><i style="width:' + (d.side === 'revenue' ? 0 : (budgetSpendKnown() ? barPct : 0)) + '%"></i></div></div>' +
        '<div class="kpi"><div class="lab">Mã FAST / mã chi tiết</div><div class="val">' + (typeof hubFastCount === 'function' ? hubFastCount(d) : d.parentCount) + ' / ' + d.codeCount + '</div></div>' +
        '<div class="kpi"><div class="lab">Chờ duyệt</div><div class="val warn">' + d.pending.length + '</div><div class="sub">' + formatR(d.pendingTotal) + '</div></div>' +
      '</div>'
    );

  const tocList = '<ol id="toc" class="toc">' +
    '<li><a href="#overview">I. Tổng quan chỉ số</a></li>' +
    '<li><a href="#by-fund">II. Tổng hợp theo quỹ</a></li>' +
    d.packs.map(function (p, i) {
      return '<li><a href="#fund-' + p.slug + '">III.' + (i + 1) + ' ' + esc(p.displayName) + '</a></li>';
    }).join('') +
    '<li><a href="#pending">IV. Ngân sách chờ duyệt</a></li>' +
    '</ol>';

  const fundSummary = '<table class="sum"><thead><tr><th>STT</th><th>Quỹ</th><th>Mã FAST</th><th>Mã con</th><th>Ngân sách</th><th>Đã duyệt chi</th><th>Còn lại</th><th>%</th></tr></thead><tbody>' +
    d.packs.map(function (p, i) {
      const pct = budgetSpendKnown() && p.budget ? Math.round(p.spent / p.budget * 100) : 0;
      return '<tr><td>' + (i + 1) + '</td><td><a href="#fund-' + p.slug + '">' + esc(p.displayName) + '</a></td><td>' + p.parentGroups.length +
        '</td><td>' + p.codes + '</td><td class="r">' + formatR(p.budget) + '</td><td class="r">' + reportSpentR(p.spent) +
        '</td><td class="r">' + reportRemainR(p.budget, p.spent) + '</td><td class="r">' + (budgetSpendKnown() ? pct + '%' : 'chưa có') + '</td></tr>';
    }).join('') +
    '<tr class="tot"><td colspan="4">Tổng</td><td class="r">' + formatR(d.grandBudget) + '</td><td class="r">' + reportSpentR(d.grandSpent) +
    '</td><td class="r">' + reportRemainR(d.grandBudget, d.grandSpent) + '</td><td class="r">' + (budgetSpendKnown() ? utilPct + '%' : 'chưa có') + '</td></tr></tbody></table>';

  const sections = d.packs.map(function (p) {
    const blocks = p.parentGroups.map(function (pg) {
      const kids = pg.children.map(function (child) {
        let head = '<tr><th>Kỳ</th>';
        let bRow = '<tr><td>Ngân sách</td>';
        let sRow = '<tr><td>Đã duyệt chi</td>';
        let rRow = '<tr><td>Còn lại</td>';
        for (let m = 1; m <= 12; m++) {
          head += '<th>T' + m + '</th>';
          const b = child.monthsB[m] || 0;
          const s = child.monthsS[m] || 0;
          bRow += '<td>' + formatShort(b) + '</td>';
          sRow += '<td>' + (budgetSpendKnown() ? formatShort(s) : 'chưa có') + '</td>';
          rRow += '<td>' + (budgetSpendKnown() ? formatShort(b - s) : 'chưa có') + '</td>';
        }
        head += '<th>Năm</th></tr>';
        bRow += '<td><b>' + formatShort(child.budget) + '</b></td></tr>';
        sRow += '<td><b>' + reportSpentShort(child.spent) + '</b></td></tr>';
        rRow += '<td><b>' + reportRemainShort(child.budget, child.spent) + '</b></td></tr>';
        const st = statusReportLabel(child.status);
        const typeBits = (child.plans || []).map(function (pl) { return getPlanAllocationLabel(pl); });
        const typeLabel = typeBits.length ? Array.from(new Set(typeBits)).join('; ') : '';
        return '<details class="child"><summary><span class="code">' + esc(child.code) + '</span> ' + esc(child.name) +
          '<span class="badge">' + esc(st) + '</span>' +
          (typeLabel ? '<span class="badge type">' + esc(typeLabel) + '</span>' : '') +
          '<span class="meta">' + formatShort(child.budget) + ' · chi ' +
          reportSpentShort(child.spent) + ' · còn ' + reportRemainShort(child.budget, child.spent) + '</span></summary>' +
          '<table>' + head + bRow + sRow + rRow + '</table></details>';
      }).join('');
      return '<details class="parent" open><summary><span class="code">' + esc(pg.parentCode) + '</span> <b>' + esc(pg.parentName) +
        '</b><span class="meta">' + pg.children.length + ' mã con · NS ' + formatShort(pg.budget) + ' · chi ' +
        reportSpentShort(pg.spent) + ' · còn ' + (budgetSpendKnown() ? formatShort(pg.remain) : 'chưa có') + '</span></summary>' + kids + '</details>';
    }).join('') || '<p class="empty">Không có mã trong quỹ này.</p>';
    return '<section id="fund-' + p.slug + '" class="sec"><h2>' + esc(p.displayName) + '</h2>' +
      '<div class="sec-kpi">NS ' + formatR(p.budget) + ' · Đã duyệt chi ' + reportSpentR(p.spent) + ' · Còn ' + reportRemainR(p.budget, p.spent) +
      ' · ' + p.parentGroups.length + ' mã mẹ · ' + p.codes + ' mã con</div>' + blocks + '</section>';
  }).join('');

  const pendingBlock = '<section id="pending" class="sec"><h2>IV. Ngân sách chờ duyệt</h2>' +
    (d.pending.length
      ? ('<p class="hint">' + d.pending.length + ' yêu cầu · Tổng ' + formatR(d.pendingTotal) +
        ' · năm TC ' + esc(d.fy) + ' · đã trả lại ' + d.rejectedCount + ' dòng</p><table class="sum"><thead><tr><th>STT</th><th>Mã mẹ</th><th>Mã con</th><th>Hạng mục</th><th>FY</th><th>Dự án</th><th>Loại</th><th>Số tiền</th><th>Người yêu cầu</th></tr></thead><tbody>' +
        d.pending.map(function (p, i) {
          return '<tr><td>' + (i + 1) + '</td><td class="code">' + esc(parentCodeOf(p.Code)) + '</td><td class="code">' + esc(p.Code || '') +
            '</td><td>' + esc(p.Name || '') + '</td><td>' + esc(String(normalizeFiscalYear(p.FiscalYear) || '')) +
            '</td><td>' + esc(normProject(p.Project)) + '</td><td>' + esc(planTypeLabel(p)) +
            '</td><td class="r">' + formatR(getPlanAnnualAmount(p)) + '</td><td>' + esc(p.RequestedBy || '') + '</td></tr>';
        }).join('') + '</tbody></table>')
      : '<p class="empty">Không có yêu cầu chờ duyệt.</p>') +
    '</section>';

  const html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Báo cáo ngân sách ' + esc(d.fy) + ' — ' + esc(d.project) + '</title><style>' +
    ':root{--bg:#eef2f7;--card:#ffffff;--ink:#172b4d;--tx:#172b4d;--muted:#52627a;--mut:#52627a;--line:#d7e0ea;--surface-soft:#f4f7fc;--brand:#0f2744;--accent:#8a6a12;--ok:#059669;--warn:#d97706;--bad:#e11d48}' +
    '*{box-sizing:border-box}body{margin:0;font:14px/1.5 "Be Vietnam Pro",Segoe UI,sans-serif;background:var(--bg, #f3f6fb);color:var(--ink)}' +
    '.topbar{position:sticky;top:0;z-index:10;background:rgba(15,39,68,.94);color:var(--card, #ffffff);backdrop-filter:blur(8px);padding:10px 16px;display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}' +
    '.topbar button,.topbar a.btn{background:#c9a227;color:#111;border:0;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer;text-decoration:none;font-size:12px}' +
    'main{max-width:1140px;margin:0 auto;padding:20px 16px 56px}' +
    'h1{margin:0 0 4px;font-size:24px;letter-spacing:-.02em;color:var(--brand)}h2{margin:0 0 8px;font-size:18px;color:var(--brand)}.meta{color:var(--muted);font-size:12px;margin:0 0 14px}' +
    'nav.pill{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0 18px}nav.pill a{background:var(--card, #ffffff);border:1px solid var(--line, #dce3ec);border-radius:999px;padding:6px 12px;text-decoration:none;color:var(--tx, #172b4d);font-weight:700;font-size:12px}' +
    '.kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:12px 0 18px}' +
    '.kpi{background:var(--card, #ffffff);border:1px solid var(--line, #dce3ec);border-radius:14px;padding:12px 14px;box-shadow:0 1px 2px rgba(15,23,42,.04)}' +
    '.kpi .lab{font-size:10px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}.kpi .val{font-size:18px;font-weight:800;margin-top:4px}.kpi .val.v{color:var(--brand)}.kpi .val.ok{color:var(--ok, #176546)}.kpi .val.bad{color:var(--bad, #b42318)}.kpi .val.warn{color:var(--warn)}' +
    '.kpi .sub{font-size:11px;color:var(--muted);margin-top:2px}.kpi .bar{height:6px;background:var(--line, #dce3ec);border-radius:99px;margin-top:8px;overflow:hidden}.kpi .bar i{display:block;height:100%;background:linear-gradient(90deg,#c9a227,#8a6a12)}' +
    '.sec{background:var(--card, #ffffff);border:1px solid var(--line, #dce3ec);border-radius:16px;padding:16px;margin:14px 0;box-shadow:0 1px 2px rgba(15,23,42,.03)}' +
    '.sec-kpi{color:var(--tx, #172b4d);font-size:13px;margin-bottom:10px}.hint{color:var(--muted);font-size:12px}' +
    'details{border:1px solid var(--line, #dce3ec);border-radius:12px;margin:8px 0;padding:8px 12px;background:var(--card, #ffffff)}details.child{margin-left:12px;background:var(--surface-soft, #f4f7fc)}' +
    'summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between}summary .meta{font-weight:600}' +
    '.code{font-family:ui-monospace,Consolas,monospace;font-weight:800;background:#e8eef6;color:#0f2744;padding:2px 6px;border-radius:6px;font-size:12px}' +
    '.badge{font-size:10px;font-weight:800;padding:2px 8px;border-radius:999px;background:#fff7ed;color:#c2410c;border:1px solid #ffedd5}' +
    '.badge.type{background:#eef6ff;color:#1d4ed8;border-color:#dbeafe}' +
    'table{width:100%;border-collapse:collapse;margin-top:8px;font-size:12px}th,td{border-bottom:1px solid var(--line, #dce3ec);padding:6px 7px;text-align:right}th:first-child,td:first-child,td:nth-child(2),td:nth-child(3){text-align:left}' +
    'table.sum th{background:var(--surface-soft, #f4f7fc);text-align:left}table.sum td.r,table.sum th:nth-child(n+5){text-align:right}tr.tot td{font-weight:800;background:var(--surface-soft, #f4f7fc)}' +
    '.toc{background:var(--card, #ffffff);border:1px solid var(--line, #dce3ec);border-radius:14px;padding:14px 14px 14px 32px;margin:12px 0}.toc a{color:var(--brand);text-decoration:none;font-weight:600}' +
    '.empty{color:var(--muted);font-size:13px;padding:8px 0}.foot{margin-top:20px;color:var(--muted);font-size:11px}' +
    '@media print{body{background:#fff}.topbar{display:none}details,details>*{display:block}nav.pill{display:none}}' +
    '</style></head><body>' +
    '<div class="topbar"><div><b>Báo cáo ngân sách HTML</b> · FY ' + esc(d.fy) + ' · ' + esc(d.project) + '</div>' +
    '<div style="display:flex;gap:8px"><button onclick="document.querySelectorAll(\'details\').forEach(function(d){d.open=true})">Mở tất cả</button>' +
    '<button onclick="document.querySelectorAll(\'details\').forEach(function(d){d.open=false})">Thu gọn</button>' +
    '<button onclick="document.querySelectorAll(\'details\').forEach(function(el){el.open=true});setTimeout(function(){window.print()},60)">In / PDF</button></div></div>' +
    '<main><h1>Báo cáo tình hình ngân sách ' + (d.side === 'revenue' ? 'doanh thu' : d.side === 'both' ? 'chi phí và doanh thu' : 'chi phí') + '</h1>' +
    '<p class="meta">Số lấy từ sổ Hub của ' + esc(d.project) + ', năm TC ' + esc(d.fy) + '. Ngân sách là dòng đã duyệt. ' +
    (d.side === 'revenue' ? 'Báo cáo chỉ gồm doanh thu.' : budgetSpendKnown() ? 'Đã duyệt chi là phiếu chi đã duyệt.' : 'Sổ chi chưa có phiếu duyệt, nên ô chi phí ghi chưa có.') +
    ' Đã trả lại: ' + d.rejectedCount + ' dòng.' +
    ' Xuất ' + esc(d.exportedAt.toLocaleString('vi-VN')) +
    (d.exportedBy ? (' · ' + esc(d.exportedBy)) : '') + '</p>' +
    '<nav class="pill">' + nav + '</nav>' +
    '<section id="overview" class="sec"><h2>I. Tổng quan chỉ số</h2>' + kpiCards + tocList + '</section>' +
    '<section id="by-fund" class="sec"><h2>II. Tổng hợp theo quỹ</h2>' + fundSummary + '</section>' +
    sections + pendingBlock +
    '<p class="foot">Demo Property · Quản lý Tài chính · File độc lập, mở bằng trình duyệt · Có thể In / lưu PDF.</p>' +
    '</main></body></html>';

  const projSlug = String(d.project).replace(/[^\wÀ-ỹ]+/gi, '').slice(0, 18) || 'ALL';
  const reportName = 'BaoCao_NganSach_' + d.fy + '_' + projSlug + '.html';
  if (typeof hubOpenHtmlDoc === 'function') hubOpenHtmlDoc(html, reportName);
  else downloadReportHtml(html, reportName);
  runGas('recordBudgetMinutes', currentUser, {
    docNo: (window.__hubProposalOpts && window.__hubProposalOpts.docNo) || '', project: d.project, year: d.fy,
    total: d.grandBudget, codes: d.codeCount, kind: 'bao_cao_html', scope: (window.__hubProposalOpts && window.__hubProposalOpts.scope) || 'year'
  }).catch(function () {});
  showToast('Đã mở báo cáo HTML. Nếu trình duyệt chặn cửa sổ, file được tải về.');
}

/** Alias tương thích nút cũ */
function exportBudgetMinutes() { return exportBudgetOfficialDoc(); }
function exportBudgetTreeHtml() { return exportBudgetHtmlReport(); }


// ==========================================
// ACTIONS
// ==========================================
function allocateBudget(total, type, months) {
  let t = new Array(12).fill(0);
  if (!total || total <= 0) return t;
  const tp = (type || 'monthly').toString().toLowerCase().trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd').replace(/\u0110/g, 'D');

  if (tp === 'monthly' || tp === 'hang thang' || tp === 'thang') {
    const v = Math.round(total / 12);
    t.fill(v);
    t[11] = total - v * 11;
  } else if (tp === 'quarterly' || tp === 'hang quy' || tp === 'quy') {
    const v = Math.round(total / 4);
    t[2] = v; t[5] = v; t[8] = v; t[11] = total - v * 3;
  } else if (tp === 'biannual' || tp === '2 lan' || tp === 'nua nam') {
    const v = Math.round(total / 2);
    t[5] = v; t[11] = total - v;
  } else if (tp === 'annual' || tp === '1 lan' || tp === 'nam') {
    const m = parseInt(months) || 1;
    t[Math.max(0, Math.min(11, m - 1))] = total;
  } else if (tp === 'specific' || tp === 'tuy chon' || tp === 'chi dinh') {
    const ms = String(months || '').split(/[,;\s]+/).map(s => parseInt(s)).filter(n => n >= 1 && n <= 12);
    if (ms.length > 0) {
      const v = Math.round(total / ms.length);
      ms.forEach((m, i) => { t[m - 1] = (i === ms.length - 1) ? total - v * (ms.length - 1) : v; });
    } else { t[0] = total; }
  } else if (tp === 'custom' || tp === 'tu nhap') {
    return null; // signal: use T01-T12 columns directly
  } else {
    // Fallback: treat as monthly
    const v = Math.round(total / 12);
    t.fill(v);
    t[11] = total - v * 11;
  }
  return t;
}

function pickImportSheetName(names, kind) {
  const norm = s => String(s || '').toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/g, 'd');
  const patterns = kind === 'actual'
    ? ['nhap chi tieu', 'chi tieu', 'actual', 'spending']
    : ['nhap ns', 'ngan sach', 'budget', 'plan'];
  for (const p of patterns) {
    const hit = (names || []).find(n => norm(n).indexOf(p) !== -1);
    if (hit) return hit;
  }
  return (names && names[0]) || '';
}

function hubShowBudgetPreview(fileName, preview, onConfirm, onRemap) {
  var old = document.getElementById('hub-import-preview');
  if (old) old.remove();
  var root = document.createElement('div');
  root.id = 'hub-import-preview';
  root.className = 'hub-sheet';
  var card = document.createElement('div');
  card.className = 'hub-sheet-card';
  var title = document.createElement('h2');
  title.textContent = 'Xem trước file';
  var intro = document.createElement('p');
  intro.textContent = fileName + ' · mẫu ' + (preview.version || 'chưa có phiên bản') + ' · ' + (preview.ready || 0) + ' dòng đạt · bỏ qua ' + (preview.skipped || 0) + ' dòng trống số tiền.';
  var totals = document.createElement('p');
  totals.className = 'hub-sheet-total';
  totals.textContent = 'Tổng cột Số tiền ' + (preview.fileAmount == null ? 'chưa có' : Number(preview.fileAmount).toLocaleString('vi-VN')) + ' · tổng sẽ ghi theo tháng ' + (preview.monthAmount == null ? 'chưa có' : Number(preview.monthAmount).toLocaleString('vi-VN')) + '. Chưa ghi vào sổ.';
  card.appendChild(title);
  card.appendChild(intro);
  card.appendChild(totals);
  hubImportPreviewTabs(card, preview, fileName);
  var actions = document.createElement('div');
  actions.className = 'hub-sheet-actions';
  var close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Đóng, không ghi';
  close.onclick = function () { root.remove(); };
  var write = document.createElement('button');
  write.type = 'button';
  write.className = 'is-primary';
  write.textContent = preview.canCommit ? 'Ghi ' + (preview.ready || 0) + ' dòng' : ((preview.errors || []).length ? 'Sửa ' + preview.errors.length + ' lỗi để ghi' : 'Chưa có dòng để ghi');
  write.disabled = !preview.canCommit;
  write.onclick = function () { root.remove(); onConfirm(); };
  if (typeof onRemap === "function") {
    var remap = document.createElement("button");
    remap.type = "button";
    remap.textContent = "Chọn lại cột";
    remap.className = "hub-sheet-quiet";
    remap.onclick = function () { root.remove(); onRemap(); };
    actions.appendChild(remap);
  }
  actions.appendChild(close);
  actions.appendChild(write);
  card.appendChild(actions);
  root.appendChild(card);
  document.body.appendChild(root);
}
function hubOfferImportRollback(message, batchId) {
  if (!batchId) { showToast(message, 'success'); return; }
  var old = document.getElementById('hub-import-preview');
  if (old) old.remove();
  var root = document.createElement('div');
  root.id = 'hub-import-preview';
  root.className = 'hub-sheet';
  var card = document.createElement('div');
  card.className = 'hub-sheet-card is-narrow';
  var title = document.createElement('h2');
  title.textContent = 'Đã ghi lần nhập';
  var intro = document.createElement('p');
  intro.textContent = message + ' Các dòng vẫn chờ duyệt thì hoàn tác được. Dòng đã duyệt phải điều chỉnh riêng.';
  var actions = document.createElement('div');
  actions.className = 'hub-sheet-actions';
  var keep = document.createElement('button');
  keep.type = 'button';
  keep.textContent = 'Giữ các dòng';
  keep.onclick = function () { root.remove(); };
  var undo = document.createElement('button');
  undo.type = 'button';
  undo.className = 'is-primary';
  undo.textContent = 'Hoàn tác lần nhập';
  undo.onclick = function () {
    root.remove();
    showLoading();
    google.script.run
      .withSuccessHandler(function (res) {
        hideLoading();
        showToast((res && (res.message || res.error)) || 'Đã xử lý', res && res.success ? 'success' : 'error');
        if (res && res.success) afterDataMutation();
      })
      .withFailureHandler(function (err) {
        hideLoading();
        showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
      })
      .rollbackImportBatch(batchId);
  };
  actions.appendChild(keep);
  actions.appendChild(undo);
  card.appendChild(title);
  card.appendChild(intro);
  card.appendChild(actions);
  root.appendChild(card);
  document.body.appendChild(root);
}
function hubHeaderLabel(value) {
  var text = String(value == null ? "" : value).trim();
  if (text.slice(-3) === "(*)") text = text.slice(0, -3).trim();
  if (text.slice(-1) === "*") text = text.slice(0, -1).trim();
  return text;
}
function hubNeedsColumnMap(preview) {
  if (!preview || preview.canCommit || (preview.ready || 0) > 0) return false;
  var errors = preview.errors || [];
  if (!errors.length) return false;
  return errors.every(function (item) {
    var column = String(item.column || "");
    var fix = String(item.fix || "");
    return column === "template_version" || column === "Tiêu đề" || fix.indexOf("Thêm cột này") >= 0 || fix.indexOf("Thêm đúng tên cột") >= 0;
  });
}
function hubAskColumnMap(aoa, fields, onDone) {
  var old = document.getElementById("hub-import-preview");
  if (old) old.remove();
  var choices = [];
  var limit = Math.min(aoa.length, 15);
  for (var i = 0; i < limit; i++) {
    if (!Array.isArray(aoa[i])) continue;
    var filled = 0;
    aoa[i].forEach(function (cell) { if (String(cell == null ? "" : cell).trim()) filled += 1; });
    if (filled >= 2) choices.push(i);
  }
  if (!choices.length) { showToast("Không thấy dòng tiêu đề trong file.", "error"); return; }
  var best = choices[0];
  var bestScore = -1;
  choices.forEach(function (index) {
    var labels = aoa[index].map(hubHeaderLabel);
    var score = (fields || []).filter(function (field) { return labels.indexOf(field.name) >= 0; }).length;
    if (score > bestScore) { bestScore = score; best = index; }
  });
  var root = document.createElement("div");
  root.id = "hub-import-preview";
  root.className = "hub-sheet";
  var card = document.createElement("div");
  card.className = "hub-sheet-card";
  var title = document.createElement("h2");
  title.textContent = "Chọn cột trong file";
  var intro = document.createElement("p");
  intro.textContent = "Tên cột chưa khớp mẫu. Gắn mỗi mục với một cột. Mục tiền không chọn sẽ để trống, không ghi thành 0. Chưa ghi vào sổ.";
  var headerLabel = document.createElement("label");
  headerLabel.textContent = "Dòng tiêu đề";
  var headerSelect = document.createElement("select");
  choices.forEach(function (index) {
    var option = document.createElement("option");
    option.value = String(index);
    var sample = aoa[index].map(hubHeaderLabel).filter(Boolean).slice(0, 6).join(" · ");
    option.textContent = "Dòng " + (index + 1) + (sample ? " · " + sample : "");
    headerSelect.appendChild(option);
  });
  headerSelect.value = String(best);
  var fieldsBox = document.createElement("div");
  function drawFields() {
    fieldsBox.innerHTML = "";
    var row = aoa[Number(headerSelect.value)] || [];
    var used = {};
    (fields || []).forEach(function (field) {
      var line = document.createElement("label");
      line.className = "hub-sheet-field";
      var name = document.createElement("span");
      name.textContent = field.name + (field.required ? " · bắt buộc" : "");
      var select = document.createElement("select");
      select.dataset.field = field.name;
      select.dataset.required = field.required ? "1" : "0";
      var empty = document.createElement("option");
      empty.value = "";
      empty.textContent = "Không lấy";
      select.appendChild(empty);
      var match = "";
      for (var index = 0; index < row.length; index++) {
        var option = document.createElement("option");
        option.value = String(index);
        var label = hubHeaderLabel(row[index]);
        option.textContent = "Cột " + (index + 1) + (label ? " · " + label : "");
        select.appendChild(option);
        if (!match && label === field.name && !used[index]) match = String(index);
      }
      if (match) { select.value = match; used[match] = true; }
      line.appendChild(name);
      line.appendChild(select);
      fieldsBox.appendChild(line);
    });
  }
  headerSelect.onchange = drawFields;
  var actions = document.createElement("div");
  actions.className = "hub-sheet-actions";
  var close = document.createElement("button");
  close.type = "button";
  close.textContent = "Đóng, không ghi";
  close.onclick = function () { root.remove(); };
  var next = document.createElement("button");
  next.type = "button";
  next.className = "is-primary";
  next.textContent = "Xem trước";
  next.onclick = function () {
    var columns = {};
    var missing = [];
    var used = {};
    Array.prototype.forEach.call(fieldsBox.querySelectorAll("select"), function (select) {
      if (!select.value) {
        if (select.dataset.required === "1") missing.push(select.dataset.field);
        return;
      }
      if (used[select.value]) missing.push(select.dataset.field);
      used[select.value] = true;
      columns[select.dataset.field] = Number(select.value);
    });
    if (missing.length) { showToast("Chọn mỗi mục một cột riêng: " + missing.join(", "), "error"); return; }
    root.remove();
    onDone({ headerRow: Number(headerSelect.value), columns: columns });
  };
  actions.appendChild(close);
  actions.appendChild(next);
  card.appendChild(title);
  card.appendChild(intro);
  card.appendChild(headerLabel);
  card.appendChild(headerSelect);
  card.appendChild(fieldsBox);
  card.appendChild(actions);
  root.appendChild(card);
  document.body.appendChild(root);
  drawFields();
}
function hubRunImport(fileName, aoa, opts, previewName, commitName, doneMessage) {
  window.__hubImportAoa = aoa;
  showLoading();
  var call = google.script.run.withSuccessHandler(function (res) {
    hideLoading();
    if (!res || res.success === false) {
      showToast("Lỗi: " + ((res && res.error) || "unknown"), "error");
      return;
    }
    if (!opts.columns && hubNeedsColumnMap(res)) {
      hubAskColumnMap(aoa, opts.hubFields, function (mapped) {
        opts.headerRow = mapped.headerRow;
        opts.columns = mapped.columns;
        hubRunImport(fileName, aoa, opts, previewName, commitName, doneMessage);
      });
      return;
    }
    hubShowBudgetPreview(fileName, res, function () {
      showLoading();
      var commit = google.script.run.withSuccessHandler(function (done) {
        hideLoading();
        if (done && done.success) {
          afterDataMutation();
          hubOfferImportRollback(done.message || doneMessage, done.batchId);
        } else {
          showToast((done && done.error) || "Chưa ghi dòng nào", "error");
        }
      }).withFailureHandler(function (err) {
        hideLoading();
        showToast("Lỗi server: " + (err && err.message ? err.message : err), "error");
      });
      var body = Object.assign({}, opts, { confirm: true, fingerprint: res.fingerprint });
      delete body.hubFields;
      commit[commitName](aoa, body);
    }, opts.columns ? function () {
      hubAskColumnMap(aoa, opts.hubFields, function (mapped) {
        opts.headerRow = mapped.headerRow;
        opts.columns = mapped.columns;
        hubRunImport(fileName, aoa, opts, previewName, commitName, doneMessage);
      });
    } : null);
  }).withFailureHandler(function (err) {
    hideLoading();
    showToast("Lỗi server: " + (err && err.message ? err.message : err), "error");
  });
  var sent = Object.assign({}, opts);
  delete sent.hubFields;
  call[previewName](aoa, sent);
}
function importDebtHub(event) {
  var file = event.target.files && event.target.files[0];
  if (!file) return;
  event.target.value = '';
  if (typeof google === 'undefined' || !google.script || !google.script.run) { showToast('Chưa nối được Hub', 'error'); return; }
  var reader = new FileReader();
  reader.onload = async function (e) {
    showLoading();
    try {
      await ensureXLSX();
      var workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: false, raw: true });
      var sheetName = workbook.SheetNames[0];
      var aoa = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, defval: '', blankrows: true, raw: true }).slice(0, 2001);
      var opts = { sheet: sheetName };
      if (currentProjectFilter) opts.project = currentProjectFilter;
      opts.hubFields = [
        { name: "Tòa", required: !currentProjectFilter },
        { name: "Mã căn", required: true },
        { name: "Kỳ phí", required: true },
        { name: "Phải thu", required: false },
        { name: "Đã thu", required: false },
        { name: "Còn lại", required: false }
      ];
      hubRunImport(file.name, aoa, opts, "previewDebtImport", "commitDebtImport", "Đã ghi công nợ");
    } catch (err) { hideLoading(); showToast('Lỗi đọc file: ' + err.message, 'error'); }
  };
  reader.readAsArrayBuffer(file);
}
function importPlans(event) {
  const file = event.target.files[0]; if (!file) return;
  event.target.value = '';
  if (typeof google === 'undefined' || !google.script || !google.script.run) { showToast("Simulation: " + file.name, 'success'); return; }
  const reader = new FileReader();
  reader.onload = async (e) => {
    showLoading();
    try {
      await ensureXLSX();
      const wb = XLSX.read(new Uint8Array(e.target.result), {type:'array', cellDates: false, raw: false});
      let sheet = wb.Sheets[pickImportSheetName(wb.SheetNames, 'plan')];
      const sheetName = pickImportSheetName(wb.SheetNames, 'plan');
      const aoa = XLSX.utils.sheet_to_json(sheet, {header: 1, defval: '', blankrows: true, raw: true}).slice(0, 2001);
      const opts = { multiFy: true, sheet: sheetName };
      if (currentProjectFilter) opts.project = currentProjectFilter;

      opts.hubFields = [
        { name: "Năm FY", required: true },
        { name: "Dự án", required: !currentProjectFilter },
        { name: "Mã NS", required: true },
        { name: "Hạng mục", required: false },
        { name: "Kiểu", required: true },
        { name: "Số tiền", required: true },
        { name: "Từ kỳ", required: false },
        { name: "Đến kỳ", required: false },
        { name: "Tháng chọn", required: false },
        { name: "Ghi chú", required: false }
      ];
      hubRunImport(file.name, aoa, opts, "previewBudgetImport", "commitBudgetImport", "Đã ghi ngân sách");
    } catch(err) { hideLoading(); showToast("Lỗi đọc file: "+err.message, 'error'); }
  };
  reader.readAsArrayBuffer(file);
}


async function downloadPlanTemplate() { return hubDownloadPlanTemplate(); }
async function hubLegacyPlanTemplate() {
  try { await ensureXLSX(); } catch (e) { showToast('Không tải được thư viện Excel', 'error'); return; }
  const sampleProject = currentProjectFilter || (projectsList && projectsList[0]) || '';
  const mainHeaders = ['Năm FY', 'Dự án', 'Mã NS', 'Hạng mục', 'Kiểu', 'Số tiền', 'Từ kỳ', 'Đến kỳ', 'Tháng chọn', 'Ghi chú'];
  const mainData = [
    ['template_version', 'hub-budget-1'],
    ['TEMPLATE NGÂN SÁCH CHI PHÍ — điền rồi dùng Nhập file. Dòng để trống Số tiền sẽ được bỏ qua.'],
    ['Kiểu: monthly | annually | quarterly | specific. Mã NS để dạng văn bản. Xem sheet Hướng dẫn.'],
    mainHeaders
  ];

  const sorted = [...(catalogData || [])].filter(function (c) { return !isRevenueL1(c.L1); }).sort(function (a, b) {
    if (a.L1 !== b.L1) return (a.L1 || '').localeCompare(b.L1 || '');
    if (a.L2 !== b.L2) return (a.L2 || '').localeCompare(b.L2 || '');
    const codeA = a.Code || a.CatalogCode || '';
    const codeB = b.Code || b.CatalogCode || '';
    return codeA.localeCompare(codeB);
  });

  function templatePeriodLabel(s) {
    const q = String(s || '').match(/^(\d{4})-Q([1-4])$/i);
    if (q) return 'Q' + q[2] + '/' + q[1];
    const m = String(s || '').match(/^(\d{4})-(\d{2})$/);
    if (m) return m[2] + '/' + m[1];
    return '';
  }

  function templateKind(plan) {
    const mode = wizardModeFromStoredPlan(plan);
    if (mode === 'Monthly') return 'monthly';
    if (mode === 'Yearly') return 'annually';
    if (mode === 'Quarterly') return 'quarterly';
    if (mode === 'Scheduled') return 'specific';
    return '';
  }

  sorted.forEach(function (c) {
    const code = c.Code || c.CatalogCode || '';
    const plans = (plansData || []).filter(function (p) {
      return p.Code === code && p.Status !== 'Deleted' && p.Status !== 'Not Configured' &&
        (!sampleProject || normProject(p.Project) === normProject(sampleProject));
    });
    const withPeriod = plans.filter(function (p) { return templateKind(p); });
    const fy = normalizeFiscalYear(currentFiscalYear);
    const seed = withPeriod.find(function (p) { return normalizeFiscalYear(p.FiscalYear) === fy; }) || withPeriod[0];
    if (!seed) {
      mainData.push([currentFiscalYear, sampleProject, code, c.Name || '', '', '', '', '', '', '']);
      return;
    }
    const kind = templateKind(seed);
    let amount = 0;
    if (kind === 'annually') amount = Number(seed.PeriodTotal) || 0;
    else if (kind === 'quarterly') amount = budgetQuarterAmountFromPlan(seed);
    else amount = Number(seed.MonthlyRate) || 0;
    const yearCell = (String(seed.PeriodStart || '').match(/^(20\d{2})/) || [])[1] || currentFiscalYear;
    mainData.push([
      yearCell,
      seed.Project || sampleProject,
      code,
      c.Name || '',
      kind,
      amount || '',
      templatePeriodLabel(seed.PeriodStart),
      templatePeriodLabel(seed.PeriodEnd),
      kind === 'specific' ? (seed.SelectedMonths || '') : '',
      seed.Note || ''
    ]);
  });

  if (!sorted.length) {
    mainData.push([currentFiscalYear, sampleProject, '', 'Danh mục chưa có mã chi phí', '', '', '', '', '', '']);
  }

  const ws1 = XLSX.utils.aoa_to_sheet(mainData);
  ws1['!cols'] = [{wch:18}, {wch:18}, {wch:14}, {wch:36}, {wch:14}, {wch:16}, {wch:14}, {wch:14}, {wch:16}, {wch:28}];
  for (var hubCodeRow = 4; hubCodeRow < mainData.length + 30; hubCodeRow++) {
    var hubCodeAddr = XLSX.utils.encode_cell({ r: hubCodeRow, c: 2 });
    if (!ws1[hubCodeAddr]) ws1[hubCodeAddr] = { t: 's', v: '' };
    ws1[hubCodeAddr].t = 's';
    ws1[hubCodeAddr].z = '@';
  }
  ws1['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: mainData.length + 29, c: 9 } });

  const guideData = [
    ['HƯỚNG DẪN NHẬP NGÂN SÁCH'],
    [],
    ['Cách dùng: Tải file này, điền các dòng cần ghi, rồi bấm Nhập file trên app. Dòng không có Số tiền được bỏ qua, ngân sách đang có giữ nguyên.'],
    ['File chỉ liệt kê mã chi phí. Mã doanh thu không nằm trong file này.'],
    [],
    ['CỘT', 'ĐIỀN GÌ'],
    ['Năm FY', 'Năm của kỳ. Với specific đây là năm các tháng được tick.'],
    ['Dự án', 'Đúng tên dự án trên app.'],
    ['Mã NS', 'Mã chi phí đã có trong danh mục. Không sửa mã.'],
    ['Kiểu', 'monthly, annually, quarterly hoặc specific.'],
    ['Số tiền', 'monthly và specific: số mỗi tháng. annually: một cục cho cả kỳ. quarterly: số mỗi quý. Viết 400000 hoặc 400.000.'],
    ['Từ kỳ / Đến kỳ', 'monthly và annually: 03/2026 và 04/2027. quarterly: Q2/2026 và Q3/2026. specific: có thể để trống.'],
    ['Tháng chọn', 'Chỉ specific. Ví dụ 3,5,6. Mỗi tháng nhận đúng Số tiền.'],
    ['Ghi chú', 'Tùy chọn.'],
    [],
    ['VÍ DỤ — các dòng này chỉ để đọc, không copy vào sheet Nhập NS nếu mã không có trong danh mục'],
    ['Kiểu', 'Số tiền', 'Từ kỳ', 'Đến kỳ', 'Tháng chọn', 'Kết quả'],
    ['monthly', '400000', '03/2026', '04/2027', '', '14 tháng, mỗi tháng 400.000'],
    ['annually', '1000000', '03/2026', '05/2026', '', '1.000.000 chia đều 3 tháng, tháng cuối nhận phần dư'],
    ['quarterly', '300000', 'Q2/2026', 'Q3/2026', '', 'Mỗi quý 300.000, chia đều 3 tháng của quý'],
    ['specific', '400000', '', '', '3,5,6', 'Tháng 3, 5 và 6 mỗi tháng 400.000'],
    [],
    ['LƯU Ý'],
    ['1. Sau khi nhập, trạng thái về Chờ duyệt.'],
    ['2. Chỉ các tháng trong kỳ bị ghi lại. Tháng ngoài kỳ giữ số cũ.'],
    ['3. Kỳ cắt qua năm được tách thành một dòng mỗi năm tài chính.'],
    ['4. File Excel cũ (Tổng Ngân sách, Kiểu phân bổ, không có Từ kỳ) vẫn nhập được theo cách cũ.']
  ];
  const ws2 = XLSX.utils.aoa_to_sheet(guideData);
  ws2['!cols'] = [{wch:22}, {wch:28}, {wch:16}, {wch:16}, {wch:16}, {wch:55}];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws1, 'Nhập NS');
  XLSX.utils.book_append_sheet(wb, ws2, 'Hướng dẫn');
  XLSX.writeFile(wb, 'Template_NganSach_' + currentFiscalYear + '.xlsx');
}

function updatePlanStatus(id, status, reason = '') {
  // Optimistic UI Update
  const p = plansData.find(x => String(x.PlanID) === String(id));
  if (p) {
    p.Status = status;
    if (status === 'Approved') p.ApprovedBy = currentUser;
    if (reason) { p.ReviewNote = reason; p.ReviewedBy = currentUser; p.ReviewedAt = new Date().toISOString(); }
  }
  invalidateScopeMemo();
  renderForTab(activeTab);
  showToast(status === 'Approved' ? 'Đã duyệt mã ngân sách.' : 'Đã trả lại mã ngân sách.');

  // Background Sync + làm mới hàng chờ (không chặn UI)
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        if (!res || !res.success) {
          showToast(hubBrSaveError(res && res.error), 'error');
        }
        afterDataMutation({ quiet: true });
      })
      .withFailureHandler(err => {
        showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
        afterDataMutation({ quiet: true });
      })
      .updatePlanStatus(id, status, currentUser, reason);
  }
}

function updateActualStatus(id, status, reason = '') {
  const a = actualsData.find(x => x.ActualID == id);
  const isFreeze = status === 'Approved' && a && a.OverspendType === 'freeze_year';
  if (a) {
    a.Status = status;
    a.ReviewedBy = currentUser;
    a.ReviewedAt = new Date().toISOString();
    if (reason) a.ReviewNote = reason;
  }
  renderForTab(activeTab);
  if (!isFreeze) {
    showToast(status === 'Approved' ? 'Đã duyệt yêu cầu chi.' : 'Đã trả lại yêu cầu chi.');
  } else {
    showToast('Đang duyệt và điều chỉnh kế hoạch NS tháng...', 'info');
  }

  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        if (!res || !res.success) {
          showToast(hubBrSaveError(res && res.error), 'error');
          afterDataMutation({ quiet: true });
          return;
        }
        if (isFreeze) {
          if (res.freezeApplied) {
            showToast('Đã duyệt · chuyển ' + formatShort(res.freezeTransferred || 0) + ' NS tháng sau → tháng chi', 'success');
          } else if (res.freezeError) {
            showToast('Đã duyệt nhưng chưa đóng NS: ' + res.freezeError, 'error');
          } else {
            showToast('Đã duyệt yêu cầu chi tiêu');
          }
        }
        afterDataMutation({ quiet: true });
      })
      .withFailureHandler(err => {
        showToast('Lỗi server: ' + (err && err.message ? err.message : err), 'error');
        afterDataMutation({ quiet: true });
      })
      .updateActualStatus(id, status, currentUser, reason);
  }
}

function confirmReject(id, type) { return hubConfirmReject(id, type); }
function hubLegacyConfirmReject(id, type) {
  const modal = document.getElementById('modal-action');
  const txt = document.getElementById('modal-action-reason');
  const btn = document.getElementById('modal-action-submit');
  txt.value = '';
  modal.classList.remove('hidden');
  btn.onclick = () => {
    const reason = txt.value.trim();
    if (!reason) { showToast('Vui lòng nhập lý do từ chối', 'error'); return; }
    closeActionModal();
    if (type === 'plan') updatePlanStatus(id, 'Rejected', reason);
    else updateActualStatus(id, 'Rejected', reason);
  };
}
function closeActionModal() { document.getElementById('modal-action').classList.add('hidden'); }

let lastBudgetCheck = null;
let dashboardL1Scope = 'expense';
let varianceL1Scope = 'expense';
let monthlyL1Scope = 'expense';

function getActualMonthNum(a) {
  if (a && a.Month) {
    const s = String(a.Month);
    if (/^\d{4}-\d{2}/.test(s)) return parseInt(s.substring(5, 7), 10);
    const n = parseInt(s.replace(/\D/g, ''), 10);
    if (n >= 1 && n <= 12) return n;
  }
  if (a && a.Date) {
    const d = new Date(a.Date);
    if (!isNaN(d.getTime())) return d.getMonth() + 1;
  }
  return 0;
}

function resolveActualFormMonth() {
  const mEl = document.getElementById('act-month')?.value || '';
  if (/^\d{4}-\d{2}/.test(mEl)) return parseInt(mEl.substring(5, 7), 10);
  const dEl = document.getElementById('act-date')?.value || '';
  if (/^\d{4}-\d{2}/.test(dEl)) return parseInt(dEl.substring(5, 7), 10);
  return new Date().getMonth() + 1;
}

function actualMatchesPlanScope(a, plan) {
  if (!a || !plan) return false;
  if (actualMatchKey(a) !== planMatchKey(plan)) return false;
  const py = normalizeFiscalYear(plan.FiscalYear);
  if (!py) return true;
  const ay = normalizeFiscalYear(a.FiscalYear);
  if (ay) return ay === py;
  if (a.Date) return String(a.Date).startsWith(String(py));
  return false;
}

function getMonthSpendForPlan(plan, month, statuses) {
  const want = statuses || ['Approved', 'Pending'];
  return (actualsData || []).filter(a => {
    if (!want.includes(a.Status)) return false;
    if (!actualMatchesPlanScope(a, plan)) return false;
    return getActualMonthNum(a) === month;
  }).reduce((s, a) => s + (Number(a.Amount) || 0), 0);
}

function onOverspendTypeChange() {
  document.querySelectorAll('.os-option').forEach(function (lab) {
    const checked = !!(lab.querySelector('input[type="radio"]:checked'));
    lab.classList.toggle('os-option-on', checked);
  });
  scheduleFeatherIcons();
}

function setOverspendPanel(state) {
  const panel = document.getElementById('overspend-panel');
  const title = document.getElementById('overspend-panel-title');
  const typeWrap = document.getElementById('overspend-type-wrap');
  const reason = document.getElementById('act-overspend-reason');
  if (!panel) return;
  const over = !!(state && (state.overMonth || state.overYear));
  if (reason) {
    reason.classList.toggle('border-amber-400', over);
    reason.classList.toggle('bg-amber-50', over);
  }
  if (!over) {
    panel.classList.add('hidden');
    document.querySelectorAll('input[name="overspend-type"]').forEach(r => { r.checked = false; });
    return;
  }
  panel.classList.remove('hidden');
  if (state.overYear) {
    if (title) title.textContent = 'Vượt ngân sách năm — vẫn lưu được nếu có giải trình';
    if (typeWrap) typeWrap.classList.add('hidden');
  } else if (state.overMonth) {
    if (title) title.textContent = 'Vượt ngân sách tháng — chọn lý do, rồi ghi giải trình nếu cần';
    if (typeWrap) typeWrap.classList.remove('hidden');
    var hubOnly = document.querySelector('input[name="overspend-type"]');
    if (hubOnly) hubOnly.checked = true;
    onOverspendTypeChange();
  }
  scheduleFeatherIcons();
}

function clearActualFieldErrors() {
  const form = document.getElementById('actual-form');
  form.querySelectorAll('[data-actual-error]').forEach(node => node.remove());
  form.querySelectorAll('[data-actual-invalid]').forEach(node => {
    node.removeAttribute('aria-invalid');
    node.removeAttribute('aria-errormessage');
    node.removeAttribute('data-actual-invalid');
  });
}
function showActualFieldError(id, message) {
  const field = document.getElementById(id);
  if (!field) return;
  const error = document.createElement('p');
  error.id = id + '-error';
  error.dataset.actualError = 'true';
  error.setAttribute('role', 'alert');
  error.style.cssText = 'color:var(--bad, #b42318);font-size:13px;margin:6px 0;';
  error.textContent = message;
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-errormessage', error.id);
  field.setAttribute('data-actual-invalid', 'true');
  field.insertAdjacentElement('afterend', error);
  if (field.type !== 'file') field.focus();
  else field.closest('label')?.scrollIntoView({ block: 'nearest' });
}
let actualSubmitting = false;
let actualReviewKey = '';
let actualUploadedFiles = [];
let actualDraftId = '';
function invalidateActualReview() {
  actualReviewKey = '';
  const review = document.getElementById('act-review');
  if (review) { review.classList.add('hidden'); review.innerHTML = ''; }
  const button = document.querySelector('#actual-form button[type="submit"]');
  if (button && !actualSubmitting) button.innerHTML = '<i data-feather="send" class="w-3.5 h-3.5"></i> Xem lại yêu cầu';
  scheduleFeatherIcons();
}
function actualAttachmentText(files, label) {
  return files.map(function (file) {
    const cached = actualUploadedFiles.find(function (item) { return item.file === file && item.label === label; });
    return cached ? cached.name + ' | ' + cached.url : '';
  }).filter(Boolean).join('\n');
}
async function uploadActualFiles(files, label, spendId) {
  const hub = typeof window.hubActorId !== 'undefined';
  const projectId = hub ? (window.__hubProject || '') : '';
  for (const file of files) {
    if (actualUploadedFiles.some(function (item) { return item.file === file && item.label === label && item.spendId === spendId; })) continue;
    let res;
    if (hub) {
      const types = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv' };
      const ext = String(file.name.split('.').pop() || '').toLowerCase();
      const mime = file.type || types[ext] || '';
      const start = await fetch('/api/finance-attachment', { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify({ projectId: projectId, spendId: spendId, name: file.name, mime: mime, size: file.size }) });
      res = await start.json().catch(function () { return null; });
      if (!start.ok || !res || !res.signedUrl) throw new Error((res && res.error) || 'Không chuẩn bị được chứng từ ' + file.name);
      const upload = new FormData();
      upload.append('cacheControl', '3600');
      upload.append('', file.type ? file : new File([file], file.name, { type: mime }));
      const stored = await fetch(res.signedUrl, { method: 'PUT', body: upload });
      if (!stored.ok) throw new Error('Không tải được chứng từ ' + file.name + '. Thử lại sau.');
    } else {
      res = await runGas('saveFinanceAttachment', {
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64: await readFileAsBase64(file),
        label: label || ''
      });
      if (!res || !res.success) throw new Error((res && res.error) || file.name);
    }
    actualUploadedFiles.push({ file: file, label: label, spendId: spendId, name: res.name, url: res.url });
  }
  return actualAttachmentText(files, label);
}
async function submitActual(e) {
  e.preventDefault();
  if (actualSubmitting) return;
  clearActualFieldErrors();
  const form = e.target;
  const button = form.querySelector('button[type="submit"]');
  actualSubmitting = true;
  form.setAttribute('aria-busy', 'true');
  if (button) { button.disabled = true; button.textContent = 'Đang gửi yêu cầu…'; }
  try { await submitActualRequest(e); }
  catch (err) { showToast('Chưa lưu được yêu cầu. Nội dung đã nhập' + (actualUploadedFiles.length ? ' và chứng từ đã tải lên' : '') + ' được giữ để thử lại. ' + (err && err.message ? err.message : String(err)), 'error'); }
  finally {
    actualSubmitting = false;
    form.removeAttribute('aria-busy');
    if (button) {
      button.disabled = false;
      button.innerHTML = actualReviewKey
        ? '<i data-feather="send" class="w-3.5 h-3.5"></i> Xác nhận gửi yêu cầu'
        : '<i data-feather="send" class="w-3.5 h-3.5"></i> Xem lại yêu cầu';
    }
    scheduleFeatherIcons();
  }
}

async function submitActualRequest(e) {
  e.preventDefault();
  const amt = getRawAmount('act-amount');
  if (!Number.isFinite(amt) || amt <= 0) { showActualFieldError('act-amount', 'Số tiền phải là số hợp lệ và lớn hơn 0.'); return; }

  checkBudget();
  const chk = lastBudgetCheck;
  if (!chk || !chk.plan) {
    showToast('Chọn một ngân sách đã duyệt trước khi gửi.', 'error');
    document.getElementById('act-budget-list')?.focus();
    return;
  }

  const files = readPickedFiles('act-files');
  const fileErr = validatePickedFiles(files);
  if (fileErr) { showActualFieldError('act-files', fileErr); return; }

  let overspendType = '';
  let overspendReason = (document.getElementById('act-overspend-reason')?.value || '').trim();

  if (chk.overYear) {
    if (overspendReason.length < 10) {
      showActualFieldError('act-overspend-reason', 'Vượt ngân sách năm: cần giải trình ít nhất 10 ký tự.');
      setOverspendPanel(chk);
      return;
    }
    overspendType = 'over_year';
  } else if (chk.overMonth) {
    overspendType = document.querySelector('input[name="overspend-type"]:checked')?.value || '';
    if (!overspendType) {
      showActualFieldError('act-overspend-reason', 'Chọn lý do vượt ngân sách tháng trước khi gửi.');
      setOverspendPanel(chk);
      return;
    }
    if (overspendType === 'other' && overspendReason.length < 10) {
      showActualFieldError('act-overspend-reason', 'Nhập giải trình chi tiết, ít nhất 10 ký tự.');
      return;
    }
    if (overspendType === 'freeze_year') {
      overspendReason = overspendReason || 'Ngân sách tháng này sẽ không dùng nữa cho đến cuối năm';
    }
  }

  const description = (document.getElementById('act-description')?.value || '').trim();
  if (description.length < 10) { showActualFieldError('act-description', 'Ghi nội dung chi, ít nhất 10 ký tự.'); return; }
  if (!actualDraftId) actualDraftId = 'ACT-' + Date.now();
  const code = document.getElementById('act-code').value.trim();
  const date = document.getElementById('act-date').value;
  const month = document.getElementById('act-month').value;
  const note = document.getElementById('act-note').value.trim();
  const reviewKey = JSON.stringify({ plan: spendPlanKey(chk.plan), date: date, month: month, amount: amt, note: note, description: description, overspendType: overspendType, overspendReason: overspendReason, files: files.map(function (f) { return [f.name, f.size, f.lastModified]; }) });
  if (actualReviewKey !== reviewKey) {
    actualReviewKey = reviewKey;
    const review = document.getElementById('act-review');
    if (review) {
      review.innerHTML = hubActualReviewHtml(chk, code, date, month, amt, description, note, overspendType ? overspendReason : '', files);
      review.classList.remove('hidden');
      review.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    const button = document.querySelector('#actual-form button[type="submit"]');
    if (button) button.textContent = 'Xác nhận gửi yêu cầu';
    return;
  }
  let attachments = '';
  if (files.length) {
    showLoading('Đang tải chứng từ...');
    try {
      attachments = await uploadActualFiles(files, code, actualDraftId);
    } catch (err) {
      hideLoading();
      showActualFieldError('act-files', 'Không tải được chứng từ: ' + (err && err.message ? err.message : err));
      return;
    }
    hideLoading();
  }

  const payload = {
    id: actualDraftId,
    date: document.getElementById('act-date').value,
    month: document.getElementById('act-month').value,
    code: code,
    amount: amt,
    note: document.getElementById('act-note').value.trim(),
    description: description,
    attachments: attachments,
    requestedBy: currentUser,
    project: (chk.plan && normProject(chk.plan.Project) !== 'N/A') ? chk.plan.Project : (currentProjectFilter || ''),
    overspendType: overspendType === 'other' && chk.overMonth && !chk.overYear ? 'month' : overspendType,
    overspendReason: overspendReason,
    resubmitOf: window.__hubResubmitOf || ''
  };

  if (typeof google === 'undefined' || !google.script || !google.script.run) throw new Error('Không kết nối được dịch vụ lưu dữ liệu.');
  await new Promise((resolve, reject) => {
    google.script.run
      .withSuccessHandler(res => res && res.success ? resolve(res) : reject(new Error((res && res.error) || 'Máy chủ chưa xác nhận lưu yêu cầu.')))
      .withFailureHandler(err => reject(new Error(err && err.message ? err.message : String(err))))
      .saveActual(payload);
  });
  actualsData.push({
    ActualID: payload.id,
    CreatedAt: new Date().toISOString(),
    CreatedBy: window.hubActorId || '',
    ResubmitOf: payload.resubmitOf || '',
    Date: payload.date,
    Month: payload.month,
    Code: payload.code,
    Project: (chk.plan && normProject(chk.plan.Project) !== 'N/A') ? chk.plan.Project : (currentProjectFilter || 'N/A'),
    FiscalYear: normalizeFiscalYear(payload.month ? String(payload.month).substring(0, 4) : (payload.date ? String(payload.date).substring(0, 4) : currentFiscalYear)),
    Amount: payload.amount,
    RequestedBy: currentUser,
    Status: 'Pending',
    Note: payload.note,
    Description: description,
    Attachments: attachments,
    OverspendType: overspendType,
    OverspendReason: overspendReason
  });

  e.target.reset();
  actualUploadedFiles = [];
  actualDraftId = '';
  invalidateActualReview();
  renderPickedFiles('act-files', 'act-file-names');
  resetBudgetCheck();
  renderForTab(activeTab);
  if (payload.resubmitOf) { const hubOld = actualsData.find(x => String(x.ActualID) === String(payload.resubmitOf)); if (hubOld) hubOld.ResubmittedAs = payload.id; }
  hubCancelResubmit();
  hubBrDialog({ title: 'Đã gửi yêu cầu chi ' + payload.id, html: '<p>Yêu cầu đang chờ duyệt. Ghi lại số phiếu để tra cứu.</p>', okLabel: 'Sao chép', onOk: function () { hubBrCopy(payload.id); return false; }, cancelLabel: 'Đóng' });
  afterDataMutation({ quiet: true });

}

function resetBudgetCheck() {
  invalidateActualReview();
  document.getElementById('act-budget-panel')?.classList.remove('budget-picked');
  const changeBudget = document.getElementById('act-change-budget');
  changeBudget?.classList.add('hidden');
  changeBudget?.setAttribute('aria-expanded', 'false');
  lastBudgetCheck = null;
  actBudgetPickKey = '';
  setTimeout(hubPickedBanner, 0);
  setOverspendPanel(null);
  const reason = document.getElementById('act-overspend-reason');
  if (reason) {
    reason.value = '';
    reason.classList.remove('border-amber-400', 'bg-amber-50');
  }
  const label = document.getElementById('act-selected-label');
  if (label) {
    label.textContent = 'Chưa chọn ngân sách';
    label.className = 'text-[11px] font-semibold text-slate-400 truncate';
  }
  const el = document.getElementById('budget-check-result');
  if (el) {
    el.className = 'flex flex-col justify-center items-center bg-slate-50/60 rounded-lg border border-dashed border-slate-200 p-4';
    el.innerHTML = '<div class="budget-check-idle"><i data-feather="info" class="w-6 h-6 text-slate-300"></i><span>Chọn một ngân sách bên trái, rồi nhập số tiền để ước lượng phần còn lại.</span></div>';
  }
  const d = new Date();
  const dateEl = document.getElementById('act-date');
  const monthEl = document.getElementById('act-month');
  if (dateEl) dateEl.value = hubLocalDate(d);
  if (monthEl) { monthEl.value = hubLocalDate(d).slice(0, 7); delete monthEl.dataset.touched; }
  const btnSubmit = document.querySelector('#actual-form button[type="submit"]');
  if (btnSubmit) {
    btnSubmit.classList.remove('bg-red-600', 'hover:bg-red-700', 'bg-amber-600', 'hover:bg-amber-700');
    btnSubmit.classList.add('bg-violet-600', 'hover:bg-violet-700');
    btnSubmit.innerHTML = '<i data-feather="send" class="w-3.5 h-3.5"></i> Xem lại yêu cầu';
  }
  scheduleFeatherIcons();
}

let actBudgetPickKey = '';

function toggleActualBudgetPicker() {
  const panel = document.getElementById('act-budget-panel');
  if (!panel) return;
  panel.classList.toggle('budget-picked');
  const expanded = !panel.classList.contains('budget-picked');
  const button = document.getElementById('act-change-budget');
  if (button) { button.setAttribute('aria-expanded', String(expanded)); button.textContent = expanded ? 'Thu gọn' : 'Đổi ngân sách'; }
  if (!panel.classList.contains('budget-picked')) {
    panel.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    document.getElementById('act-budget-search')?.focus();
  }
}

function spendPlanKey(p) {
  return normProject(p && p.Project) + '|' + String((p && p.Code) || '');
}

function approvedSpendPlans() {
  return getFyScopedPlans().filter(function (p) {
    return p && p.Status === 'Approved' && p.Code && !isRevenueL1(p.L1);
  });
}

function findSpendPlanByKey(key) {
  return approvedSpendPlans().find(function (p) { return spendPlanKey(p) === key; }) || null;
}

function pickSpendBudget(key) {
  invalidateActualReview();
  actBudgetPickKey = key || '';
  const plan = findSpendPlanByKey(actBudgetPickKey);
  const codeEl = document.getElementById('act-code');
  if (codeEl) codeEl.value = plan ? (plan.Code || '') : '';
  document.getElementById('act-budget-panel')?.classList.toggle('budget-picked', !!plan);
  const changeBudget = document.getElementById('act-change-budget');
  changeBudget?.classList.toggle('hidden', !plan);
  changeBudget?.setAttribute('aria-expanded', 'false');
  if (changeBudget) changeBudget.textContent = 'Đổi ngân sách';
  const label = document.getElementById('act-selected-label');
  if (label) {
    label.textContent = plan ? ((plan.Code || '') + ' · ' + hubBrPlanName(plan)) : 'Chưa chọn ngân sách';
    label.className = plan
      ? 'text-[11px] font-semibold text-violet-700 truncate'
      : 'text-[11px] font-semibold text-slate-400 truncate';
  }
  const box = document.getElementById('act-budget-list');
  if (box) {
    box.querySelectorAll('[data-key]').forEach(function (btn) {
      const on = btn.getAttribute('data-key') === actBudgetPickKey;
      btn.classList.toggle('border-violet-300', on);
      btn.classList.toggle('bg-violet-50', on);
      btn.classList.toggle('border-slate-200', !on);
      btn.classList.toggle('bg-white', !on);
    });
  }
  checkBudget({ skipList: true });
  hubPickedBanner();
}

function renderSpendBudgetList() { return hubRenderSpendBudgetList(); }
function hubLegacySpendBudgetList() {
  const box = document.getElementById('act-budget-list');
  if (!box) return;
  const q = (document.getElementById('act-budget-search')?.value || '').trim().toLowerCase();
  const amount = getRawAmount('act-amount');
  const spendMap = getSpendContext({ status: 'Approved' }).spendMap;
  let rows = approvedSpendPlans();
  if (q) {
    rows = rows.filter(function (p) {
      return (String(p.Code || '') + ' ' + String(p.Name || '') + ' ' + normProject(p.Project)).toLowerCase().indexOf(q) >= 0;
    });
  }
  rows.sort(function (a, b) {
    const pa = normProject(a.Project);
    const pb = normProject(b.Project);
    if (pa !== pb) return pa.localeCompare(pb, 'vi');
    return String(a.Code || '').localeCompare(String(b.Code || ''), 'vi');
  });
  if (!rows.length) {
    box.innerHTML = '<div class="text-[11px] text-slate-400 px-2 py-6 text-center">Chưa có ngân sách đã duyệt trong năm và dự án đang chọn.</div>';
    return;
  }
  box.innerHTML = rows.map(function (p) {
    const key = spendPlanKey(p);
    const on = key === actBudgetPickKey;
    const spendKnown = budgetSpendKnown();
    const yearBudget = getPlanAnnualAmount(p);
    const yearSpent = spendKnown ? getSpentForPlan(p, spendMap) : 0;
    const remain = spendKnown ? yearBudget - yearSpent : 0;
    const after = spendKnown ? remain - (on ? amount : 0) : 0;
    const over = spendKnown && on && amount > 0 && ((yearBudget > 0 && after < 0) || (lastBudgetCheck && lastBudgetCheck.plan && spendPlanKey(lastBudgetCheck.plan) === key && (lastBudgetCheck.overMonth || lastBudgetCheck.overYear)));
    return '<button type="button" data-key="' + esc(key) + '" onclick="pickSpendBudget(this.getAttribute(\'data-key\'))" class="w-full text-left px-2.5 py-2 rounded-lg border ' + (on ? 'border-violet-300 bg-violet-50' : 'border-slate-200 bg-white hover:bg-slate-50') + '">' +
      '<div class="flex items-center justify-between gap-2"><span class="font-mono font-bold text-[11px] text-slate-800">' + esc(p.Code) + '</span>' + getBudgetTypeBadge(p.BudgetType, p.BudgetMonth) + '</div>' +
      '<div class="text-[11px] text-slate-600 truncate mt-0.5">' + esc(p.Name || '') + '</div>' +
      '<div class="text-[10px] text-violet-700 mt-0.5">' + esc(normProject(p.Project) === 'N/A' ? '' : normProject(p.Project)) + (formatBudgetPeriod(p) ? (' · ' + esc(formatBudgetPeriod(p))) : '') + '</div>' +
      '<div class="grid grid-cols-3 gap-1 mt-1.5 text-[10px]">' +
        '<div><div class="text-slate-400">Hiện có</div><div class="font-bold text-slate-800 tabular-nums">' + formatR(yearBudget) + '</div></div>' +
        '<div><div class="text-slate-400">Đã dùng</div><div class="font-bold tabular-nums ' + (spendKnown ? 'text-violet-700' : 'text-slate-400') + '">' + (spendKnown ? formatR(yearSpent) : 'chưa có') + '</div></div>' +
        '<div><div class="text-slate-400">Còn lại</div><div class="font-bold tabular-nums ' + (!spendKnown ? 'text-slate-400' : remain < 0 ? 'text-rose-600' : 'text-emerald-700') + '">' + (spendKnown ? formatR(remain) : 'chưa có') + '</div></div>' +
      '</div>' +
      (on && amount > 0 ? '<div class="mt-1.5 text-[10px] font-semibold ' + (!spendKnown ? 'text-slate-500' : over ? 'text-rose-700' : 'text-emerald-700') + '">' + (spendKnown ? ('Ước lượng còn lại ' + formatR(after) + (over ? ' · vượt ngân sách' : '')) : 'Chưa ước lượng được vì chưa có chi duyệt') + '</div>' : '') +
    '</button>';
  }).join('');
}

function checkBudget(opts) {
  const amount = getRawAmount('act-amount');
  const el = document.getElementById('budget-check-result');
  if (!el) return;
  const skipList = !!(opts && opts.skipList);
  const plan = actBudgetPickKey ? findSpendPlanByKey(actBudgetPickKey) : null;
  if (!plan) {
    el.className = 'flex flex-col justify-center items-center bg-slate-50/60 rounded-lg border border-dashed border-slate-200 p-4';
    el.innerHTML = '<div class="budget-check-idle"><i data-feather="info" class="w-6 h-6 text-slate-300"></i><span>Chọn một ngân sách bên trái, rồi nhập số tiền để ước lượng phần còn lại.</span></div>';
    lastBudgetCheck = null;
    setOverspendPanel(null);
    if (!skipList) renderSpendBudgetList();
    scheduleFeatherIcons();
    return;
  }

  const month = resolveActualFormMonth();
  const yearBudget = getPlanAnnualAmount(plan);
  const monthBudget = getPlanMonthBudget(plan, month);
  const spendKnown = budgetSpendKnown();
  const yearSpent = spendKnown ? getSpentForPlan(plan, getSpendContext({ status: 'Approved' }).spendMap) : 0;
  const monthSpent = spendKnown ? getMonthSpendForPlan(plan, month, ['Approved']) : 0;
  const monthPending = spendKnown ? getMonthSpendForPlan(plan, month, ['Pending']) : 0;
  const yearPending = spendKnown ? (actualsData || []).filter(a =>
    a.Status === 'Pending' && actualMatchesPlanScope(a, plan)
  ).reduce((s, a) => s + (Number(a.Amount) || 0), 0) : 0;
  const shown = (n) => spendKnown ? formatR(n) : '<span class="text-slate-400" title="Chưa nhập chi tiêu cho năm này">chưa có</span>';

  const monthAfter = monthSpent + monthPending + amount;
  const yearAfter = yearSpent + yearPending + amount;
  // Tháng = 0 nhưng đã có NS năm → chi tháng đó vẫn tính vượt tháng (Specific/Quarterly).
  const overMonth = amount > 0 && monthAfter > monthBudget && (monthBudget > 0 || yearBudget > 0);
  const overYear = yearBudget > 0 && yearAfter > yearBudget;
  const monthRemain = monthBudget - monthSpent;
  const yearRemain = yearBudget - yearSpent;

  lastBudgetCheck = { plan, month, monthBudget, yearBudget, monthSpent, yearSpent, amount, overMonth, overYear };

  let statusCls = 'bg-emerald-50 border-emerald-100';
  let statusText = 'Hợp lệ — trong hạn mức tháng và năm';
  let statusIcon = 'check-circle';
  let statusColor = 'text-emerald-600';
  if (!spendKnown) {
    statusCls = 'bg-slate-50 border-slate-200';
    statusText = 'Không tải được danh sách chi — chưa ước lượng được phần còn lại';
    statusIcon = 'info';
    statusColor = 'text-slate-500';
  } else if (overYear) {
    statusCls = 'bg-rose-50 border-rose-200';
    statusText = 'Vượt ngân sách năm — bắt buộc giải trình';
    statusIcon = 'alert-octagon';
    statusColor = 'text-rose-600';
  } else if (overMonth) {
    statusCls = 'bg-amber-50 border-amber-200';
    statusText = 'Vượt ngân sách tháng — cần giải trình';
    statusIcon = 'alert-triangle';
    statusColor = 'text-amber-700';
  }

  const bar = (spent, bud) => {
    if (!spendKnown) return '<div class="mt-1.5 text-[10px] text-slate-400">chưa có</div>';
    const pct = bud ? Math.min(100, Math.round(spent / bud * 100)) : 0;
    const color = pct > 100 ? 'bg-rose-500' : pct > 80 ? 'bg-amber-400' : 'bg-emerald-400';
    return '<div class="flex items-center gap-2 mt-1.5"><div class="progress-bar flex-1"><div class="progress-fill ' + color + '" style="width:' + Math.min(pct, 100) + '%"></div></div><span class="text-[9px] font-bold tabular-nums text-slate-500 w-8 text-right">' + pct + '%</span></div>';
  };

  el.className = 'flex-1 flex flex-col';
  el.innerHTML = '<div class="p-3 ' + statusCls + ' border rounded-xl w-full text-left text-xs space-y-2.5 shadow-sm">' +
    '<div class="' + statusColor + ' font-bold flex items-center gap-1.5 text-[12px]"><i data-feather="' + statusIcon + '" class="w-4 h-4"></i> ' + statusText + '</div>' +
    '<div class="text-[10px] text-slate-500 leading-snug">' + esc(plan.Name || plan.Code) + ' · <span class="font-medium text-violet-700">' + esc(normProject(plan.Project)) + '</span> · Tháng T' + month + ' · ' + esc(getPlanAllocationLabel(plan)) + '</div>' +
    (spendKnown && !getSpendContext().actuals.length ? '<div class="text-slate-500 text-xs">Chưa có yêu cầu chi nào trong năm ' + esc(String(currentFiscalYear)) + '.</div>' : '') +
    '<div class="grid grid-cols-2 gap-2">' +
      '<div class="bg-white/90 rounded-lg p-2.5 border border-slate-100/80 space-y-0.5">' +
        '<div class="text-[9px] font-bold text-slate-500 uppercase tracking-wide mb-1">Tháng T' + month + '</div>' +
        '<div class="budget-row"><span>Hạn mức</span><b>' + formatR(monthBudget) + '</b></div>' +
        '<div class="budget-row"><span>Đã duyệt chi</span><b>' + shown(monthSpent) + '</b></div>' +
        '<div class="budget-row"><span data-ex=\"remainingShort\">Còn lại</span><b class="' + (spendKnown && monthRemain < 0 ? 'text-rose-600' : '') + '">' + shown(monthRemain) + '</b></div>' +
        '<div class="budget-row"><span>Ước lượng còn</span><b class="' + (spendKnown && (monthRemain - amount) < 0 ? 'text-rose-600' : spendKnown ? 'text-emerald-700' : 'text-slate-400') + '">' + shown(spendKnown ? monthRemain - amount : null) + '</b></div>' +
        bar(monthAfter, monthBudget) +
      '</div>' +
      '<div class="bg-white/90 rounded-lg p-2.5 border border-slate-100/80 space-y-0.5">' +
        '<div class="text-[9px] font-bold text-slate-500 uppercase tracking-wide mb-1">Cả năm</div>' +
        '<div class="budget-row"><span>Hạn mức</span><b>' + formatR(yearBudget) + '</b></div>' +
        '<div class="budget-row"><span>Đã duyệt chi</span><b>' + shown(yearSpent) + '</b></div>' +
        '<div class="budget-row"><span data-ex=\"remainingShort\">Còn lại</span><b class="' + (spendKnown && yearRemain < 0 ? 'text-rose-600' : '') + '">' + shown(yearRemain) + '</b></div>' +
        '<div class="budget-row"><span>Ước lượng còn</span><b class="' + (spendKnown && (yearRemain - amount) < 0 ? 'text-rose-600' : spendKnown ? 'text-emerald-700' : 'text-slate-400') + '">' + shown(spendKnown ? yearRemain - amount : null) + '</b></div>' +
        bar(yearAfter, yearBudget) +
      '</div>' +
    '</div>' +
    (monthPending || yearPending ? '<div class="text-[10px] text-amber-800 bg-amber-100/60 border border-amber-200/60 rounded-md px-2 py-1">Đang chờ duyệt · tháng ' + formatR(monthPending) + ' · năm ' + formatR(yearPending) + '</div>' : '') +
  '</div>';

  setOverspendPanel(lastBudgetCheck);

  const btnSubmit = document.querySelector('#actual-form button[type="submit"]');
  if (btnSubmit) {
    btnSubmit.classList.remove('bg-violet-600', 'hover:bg-violet-700', 'bg-red-600', 'hover:bg-red-700', 'bg-amber-600', 'hover:bg-amber-700');
    if (overYear) {
      btnSubmit.classList.add('bg-red-600', 'hover:bg-red-700');
      btnSubmit.innerHTML = '<i data-feather="send" class="w-3.5 h-3.5"></i> Gửi kèm giải trình';
    } else if (overMonth) {
      btnSubmit.classList.add('bg-amber-600', 'hover:bg-amber-700');
      btnSubmit.innerHTML = '<i data-feather="send" class="w-3.5 h-3.5"></i> Gửi kèm giải trình';
    } else {
      btnSubmit.classList.add('bg-violet-600', 'hover:bg-violet-700');
      btnSubmit.innerHTML = '<i data-feather="send" class="w-3.5 h-3.5"></i> Gửi';
    }
    btnSubmit.disabled = false;
  }
  if (!skipList) debouncedRenderSpendBudgetList();
  scheduleFeatherIcons();
}

// ==========================================
// MODAL
// ==========================================
function openHistoryModal(code, project) {
  document.getElementById('modal-history').classList.remove('hidden');
  document.getElementById('modal-history-code').textContent = code + (project && project !== 'N/A' ? ' · ' + project : '');
  const tbody = document.getElementById('modal-history-tbody');
  const h = getFilteredActuals().filter(a => a.Code === code && (!project || project === 'N/A' || normProject(a.Project) === normProject(project)));
  const spendRows = h.map(x => `<tr class="hover:bg-slate-50"><td class="px-4 py-2 border-b border-slate-100 text-slate-500">${x.Date||''}</td><td class="px-4 py-2 border-b border-slate-100 text-[10px] text-slate-400">Chi tiêu</td><td class="px-4 py-2 border-b border-slate-100 text-right font-bold tabular-nums">${formatR(x.Amount)}</td><td class="px-4 py-2 border-b border-slate-100 text-slate-600">${x.RequestedBy||''}</td><td class="px-4 py-2 border-b border-slate-100 text-center">${getStatusBadge(x.Status)}</td><td class="px-4 py-2 border-b border-slate-100 text-slate-400">${x.Note||''}</td></tr>`).join('');
  tbody.innerHTML = spendRows || '<tr><td colspan="6" class="px-4 py-4 text-center text-slate-400 italic text-xs">Đang tải...</td></tr>';

  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        const audits = (res && res.data) || [];
        const auditRows = audits.map(r => {
          const ts = r.Timestamp ? new Date(r.Timestamp).toLocaleString('vi-VN') : '';
          return `<tr class="hover:bg-amber-50/40 bg-amber-50/20"><td class="px-4 py-2 border-b border-slate-100 text-slate-500">${ts}</td><td class="px-4 py-2 border-b border-slate-100 text-[10px] text-amber-700 font-semibold">Nhật ký</td><td class="px-4 py-2 border-b border-slate-100 text-right font-mono text-[10px]">${r.Action||''}</td><td class="px-4 py-2 border-b border-slate-100 text-slate-600">${r.User||''}</td><td class="px-4 py-2 border-b border-slate-100 text-center"><span class="text-[10px] text-slate-500">${r.Entity||''}</span></td><td class="px-4 py-2 border-b border-slate-100 text-slate-400">${r.Detail||''}</td></tr>`;
        }).join('');
        tbody.innerHTML = (spendRows + auditRows) || '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400 italic text-xs">Không có lịch sử.</td></tr>';
        scheduleFeatherIcons();
      })
      .withFailureHandler(() => {
        if (!spendRows) tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400 italic text-xs">Không có lịch sử.</td></tr>';
      })
      .getAuditLog(50, null, code);
  } else if (!spendRows) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-6 text-center text-slate-400 italic text-xs">Không có lịch sử.</td></tr>';
  }
  scheduleFeatherIcons();
}
function closeHistoryModal() { document.getElementById('modal-history').classList.add('hidden'); }

function softDeletePlanRow(planId) {
  if (currentRole !== 'Admin' && currentRole !== 'Monitor') { showToast('Bạn không có quyền xóa', 'error'); return; }
  if (!confirm('Xóa kế hoạch ngân sách này?')) return;
  plansData = plansData.filter(p => p.PlanID !== planId);
  renderForTab(activeTab);
  showToast('Đã xóa kế hoạch');
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => { if (!res || !res.success) { showToast(res.error || 'Lỗi xóa', 'error'); afterDataMutation(); } })
      .withFailureHandler(err => { showToast(String(err), 'error'); afterDataMutation(); })
      .softDeletePlan(planId, currentUser);
  }
}

function softDeleteActualRow(actualId) {
  if (currentRole !== 'Admin' && currentRole !== 'Monitor') { showToast('Bạn không có quyền xóa', 'error'); return; }
  if (!confirm('Xóa yêu cầu chi tiêu này?')) return;
  actualsData = actualsData.filter(a => a.ActualID !== actualId);
  renderForTab(activeTab);
  showToast('Đã xóa yêu cầu');
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => { if (!res || !res.success) { showToast(res.error || 'Lỗi xóa', 'error'); afterDataMutation(); } })
      .withFailureHandler(err => { showToast(String(err), 'error'); afterDataMutation(); })
      .softDeleteActual(actualId, currentUser);
  }
}

// ==========================================
// DASHBOARD
// ==========================================
function setDashboardL1Scope(scope) {
  dashboardL1Scope = scope || 'expense';
  ['expense', 'revenue', 'all'].forEach(function (s) {
    const el = document.getElementById('dash-scope-' + s);
    if (!el) return;
    el.className = 'dash-scope-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ' +
      (s === dashboardL1Scope ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400');
  });
  updateDashboard();
}
function setVarianceL1Scope(scope) {
  varianceL1Scope = scope || 'expense';
  ['expense', 'revenue', 'all'].forEach(function (s) {
    const el = document.getElementById('var-scope-' + s);
    if (!el) return;
    el.className = 'var-scope-pill px-2.5 py-1 rounded-md text-[10px] font-bold transition-all ' +
      (s === varianceL1Scope ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400');
  });
  renderVariance();
}
function setMonthlyL1Scope(scope) {
  monthlyL1Scope = scope || 'all';
  ['expense', 'revenue', 'all'].forEach(function (s) {
    const el = document.getElementById('mo-scope-' + s);
    if (!el) return;
    el.className = 'mo-scope-pill px-2 py-1 rounded-md text-[10px] font-bold transition-all ' +
      (s === monthlyL1Scope ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400');
  });
  const sel = document.getElementById('monthly-l1-filter');
  if (sel) {
    if (monthlyL1Scope === 'expense') sel.value = 'CHI PHÍ';
    else if (monthlyL1Scope === 'revenue') sel.value = 'DOANH THU';
    else sel.value = '';
  }
  renderMonthlyDetail();
}
function onMonthlyL1FilterChange() {
  const v = (document.getElementById('monthly-l1-filter')?.value || '').toUpperCase();
  if (v.includes('CHI PH')) monthlyL1Scope = 'expense';
  else if (v.includes('DOANH THU')) monthlyL1Scope = 'revenue';
  else monthlyL1Scope = 'all';
  ['expense', 'revenue', 'all'].forEach(function (s) {
    const el = document.getElementById('mo-scope-' + s);
    if (!el) return;
    el.className = 'mo-scope-pill px-2 py-1 rounded-md text-[10px] font-bold transition-all ' +
      (s === monthlyL1Scope ? 'bg-white text-slate-800 shadow-sm' : 'text-slate-400');
  });
  renderMonthlyDetail();
}

function updateDashboard() {
  try { hubDashboardRequests(); } catch (hubError) { /* the overview still renders */ }
  let fp = getPlansView('dashboard');
  const spendCtx = getSpendContext({ status: 'Approved' });
  let fa = spendCtx.actuals;
  let spendMap = spendCtx.spendMap;
  if (currentFundFilter) {
    fp = fp.filter(p => expenseFundOf(p) === currentFundFilter);
    const fundKeys = new Set(fp.map(p => planMatchKey(p)));
    fa = fa.filter(a => fundKeys.has(actualMatchKey(a)));
    spendMap = buildPlanSpendMap(fa);
  }

  const mf = document.getElementById('dashboard-month-filter')?.value || 'ALL';
  const apAll = fp.filter(p => p.Status === 'Approved');
  const revPlans = apAll.filter(p => isRevenueL1(p.L1));
  const expPlansAll = apAll.filter(p => isExpenseL1(p.L1));
  const chartBase = dashboardL1Scope === 'revenue' ? revPlans
    : (dashboardL1Scope === 'all' ? apAll : expPlansAll);

  let aa = fa;
  if (mf !== 'ALL') {
    const mfNum = parseInt(mf, 10);
    aa = fa.filter(a => {
      const m = a.Month ? Number(a.Month) : (a.Date ? new Date(a.Date).getMonth() + 1 : 0);
      return m === mfNum;
    });
    spendMap = buildPlanSpendMap(aa);
  }

  const sumBudget = (plans) => mf === 'ALL'
    ? plans.reduce((s, p) => s + (Number(p.TotalBudget) || 0), 0)
    : plans.reduce((s, p) => s + getPlanMonthBudget(p, parseInt(mf, 10)), 0);
  const sumSpent = (plans) => plans.reduce((s, p) => s + getSpentForPlan(p, spendMap), 0);

  const tbExp = sumBudget(expPlansAll);
  const tsExp = sumSpent(expPlansAll);
  const tbRev = sumBudget(revPlans);
  const tsRev = sumSpent(revPlans);
  const rem = tbExp - tsExp;
  const util = tbExp ? ((tsExp / tbExp) * 100).toFixed(1) : 0;
  const revPct = tbRev ? ((tsRev / tbRev) * 100).toFixed(1) : 0;

  const setTxt = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  const spendKnown = hubSpendKnown();
  const setMoney = (id, value) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = spendKnown ? value : 'chưa có';
    el.title = spendKnown ? '' : 'Chưa nhập chi tiêu';
  };
  setTxt('kpi-total-budget', formatShort(tbExp));
  setMoney('kpi-total-spend', formatShort(tsExp));
  setMoney('kpi-remaining', formatShort(rem));
  setMoney('kpi-utilization', util + '%');
  setTxt('kpi-rev-budget', formatShort(tbRev));
  setMoney('kpi-rev-actual', formatShort(tsRev));
  setMoney('kpi-rev-pct', revPct + '%');
  const utilBar = document.getElementById('kpi-util-bar');
  if (utilBar) {
    utilBar.style.width = spendKnown ? Math.min(util, 100) + '%' : '0%';
    utilBar.className = spendKnown ? `progress-fill ${util > 90 ? 'bg-red-500' : util > 70 ? 'bg-amber-400' : 'bg-emerald-400'}` : 'progress-fill';
  }
  const kpiNote = document.getElementById('kpi-scope-note');
  if (kpiNote) {
    const scopeLabel = dashboardL1Scope === 'revenue' ? 'Doanh thu' : dashboardL1Scope === 'all' ? 'Tất cả' : 'Chi phí';
    kpiNote.textContent = 'Năm TC ' + currentFiscalYear + ' · ' + (hubFace(currentProjectFilter) || 'Tất cả dự án') +
      ' · ' + apAll.length + ' mã đã duyệt · Biểu đồ ' + scopeLabel +
      ' · Doanh thu ' + formatShort(tbRev) + ' · Chi phí ' + formatShort(tbExp) +
      ((tsExp || tsRev) ? (' · Đã ghi nhận ' + formatShort(tsRev + tsExp)) : ' · Thực chi chưa có phát sinh');
    let monthMismatch = 0;
    apAll.forEach(function (plan) {
      let monthSum = 0;
      for (let month = 1; month <= 12; month++) monthSum += Number(plan['T' + month]) || 0;
      const yearTotal = Number(plan.AnnualTotal) || 0;
      if (monthSum && yearTotal && Math.abs(yearTotal - monthSum) > 1) monthMismatch += 1;
    });
    if (monthMismatch) kpiNote.textContent += ' · ' + monthMismatch + ' mã lệch tổng năm và tổng 12 tháng';
  }

  const chartPlans = chartBase.filter(p => (Number(p.TotalBudget) || 0) > 0).slice().sort((a, b) => (Number(b.TotalBudget) || 0) - (Number(a.TotalBudget) || 0)).slice(0, 12);
  const cl = chartPlans.map(p => planChartLabel(p));
  const bbc = {}, sbc = {};
  chartPlans.forEach(p => {
    const lbl = planChartLabel(p);
    if (!cl.includes(lbl)) return;
    bbc[lbl] = mf === 'ALL' ? p.TotalBudget : getPlanMonthBudget(p, parseInt(mf, 10));
    sbc[lbl] = getSpentForPlan(p, spendMap);
  });
  if (chartBudgetActual) chartBudgetActual.setOption({ legend:{data: spendKnown ? ['Ngân sách','Thực chi'] : ['Ngân sách']}, xAxis:{data:cl}, series:[{data:cl.map(c=>bbc[c]||0)},{data: spendKnown ? cl.map(c=>sbc[c]||0) : []}] });
  const chartHead = document.querySelector('#chart-budget-actual')?.previousElementSibling?.querySelector('h3');
  if (chartHead) chartHead.textContent = cl.length + ' mã lớn nhất / ' + chartBase.filter(p => (Number(p.TotalBudget) || 0) > 0).length + ' mã ' + (dashboardL1Scope === 'revenue' ? 'doanh thu' : dashboardL1Scope === 'all' ? 'tất cả' : 'chi phí') + (spendKnown ? '' : ' · chưa vẽ cột chi');

  if (chartPieL1) chartPieL1.setOption({ series:[{data:[
    {value: tbRev, name:'Doanh thu', itemStyle:{color:'#0f9f6e'}},
    {value: tbExp, name:'Chi phí', itemStyle:{color:'#e11d48'}}
  ]}] });

  let sbm = {}, bbm = {};
  const cashKeys = new Set(chartBase.map(p => planMatchKey(p)));
  fa.filter(a => a.Status === 'Approved' && cashKeys.has(actualMatchKey(a))).forEach(a => {
    const m = a.Month ? Number(a.Month) : (new Date(a.Date).getMonth() + 1);
    sbm[m] = (sbm[m] || 0) + a.Amount;
  });
  chartBase.forEach(p => { for (let i = 1; i <= 12; i++) bbm[i] = (bbm[i] || 0) + getPlanMonthBudget(p, i); });
  const ml = Array.from({length:12},(_,i)=>String(i+1));
  if (chartCashflow) chartCashflow.setOption({ legend:{data: spendKnown ? ['Ngân sách','Chi tiêu'] : ['Ngân sách']}, xAxis:{data:ml.map(m=>'T'+m)}, series:[{data:ml.map(m=>bbm[m]||0)},{data: spendKnown ? ml.map(m=>sbm[m]||0) : [], showSymbol: !!spendKnown, lineStyle:{opacity: spendKnown ? 1 : 0}, areaStyle:{opacity: spendKnown ? 1 : 0}}] });
  const cashHead = document.querySelector('#chart-cashflow')?.previousElementSibling?.querySelector('h3');
  if (cashHead) cashHead.textContent = spendKnown ? 'Ngân sách và thực chi theo tháng' : 'Ngân sách theo tháng · chưa vẽ đường chi';

  renderCashflowForecast(bbm, sbm);

  const pendingC = getPendingPlansForQueue().length;
  const approvedC = fp.filter(p=>p.Status==='Approved').length;
  const rejectedC = fp.filter(p=>p.Status==='Rejected').length;
  const notconfigC = fp.filter(p=>p.Status==='Not Configured').length;
  if (chartApproval) { const approvalSlices = [{value:approvedC,name:'Đã duyệt',itemStyle:{color:'#0f9f6e'}},{value:pendingC,name:'Chờ duyệt',itemStyle:{color:'#f59e0b'}},{value:rejectedC,name:'Từ chối',itemStyle:{color:'#ef4444'}},{value:notconfigC,name:'Chưa cấu hình',itemStyle:{color:'#94a3b8'}}].filter(function (x) { return x.value > 0; }); chartApproval.setOption({ series:[{data: approvalSlices.length ? approvalSlices : [{value:0,name:'Chưa có',itemStyle:{color:'#94a3b8'}}]}] }); const approvalHead = document.querySelector('#chart-approval')?.previousElementSibling?.querySelector('h3'); if (approvalHead) approvalHead.textContent = 'Phê duyệt · ' + approvedC + ' đã duyệt' + (pendingC ? (' · ' + pendingC + ' chờ') : ''); }

  renderTopOverbudget(chartBase, aa);
  renderProjectComparison();
  if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
  storeChartDataCache(expPlansAll, apAll, aa, bbm, sbm, fp);
  if (window.hubPaintTheme) window.hubPaintTheme();
}

let chartDataCache = { budgetActual: [], pieL1: [], cashflow: [], approval: [] };
let chartDataModalRows = [];
let chartDataModalKey = '';
let selectedProjectDetail = '';

function storeChartDataCache(expPlans, ap, aa, bbm, sbm, fp) {
  const spendMap = buildPlanSpendMap(aa);
  chartDataCache.budgetActual = expPlans
    .filter(p => (Number(p.TotalBudget) || 0) > 0 || getSpentForPlan(p, spendMap) > 0)
    .map(p => ({
      label: planChartLabel(p),
      name: p.Name || '',
      budget: Number(p.TotalBudget) || 0,
      spent: getSpentForPlan(p, spendMap)
    }));
  const rev = ap.filter(p=>(p.L1||'').includes('DOANH THU')).reduce((s,p)=>s+(p.TotalBudget||0),0);
  const exp = ap.filter(p=>(p.L1||'').includes('CHI PHÍ')).reduce((s,p)=>s+(p.TotalBudget||0),0);
  chartDataCache.pieL1 = [
    { label: 'Doanh thu', value: rev },
    { label: 'Chi phí', value: exp }
  ];
  chartDataCache.cashflow = Array.from({length:12}, (_,i) => ({
    label: 'T' + (i+1), budget: bbm[i+1]||0, spent: hubSpendKnown() ? (sbm[i+1]||0) : null
  }));
  chartDataCache.approval = [
    { label: 'Đã duyệt', value: fp.filter(p=>p.Status==='Approved').length },
    { label: 'Chờ duyệt', value: getPendingPlansForQueue().length },
    { label: 'Từ chối', value: fp.filter(p=>p.Status==='Rejected').length },
    { label: 'Chưa cấu hình', value: fp.filter(p=>p.Status==='Not Configured').length }
  ];
}

function getProjectMetricsList() {
  const savedProject = currentProjectFilter;
  currentProjectFilter = '';
  _scopeMemo = null;
  const plans = getAnalysisPlans();
  const actuals = getFilteredActuals().filter(a => a.Status === 'Approved');
  currentProjectFilter = savedProject;
  _scopeMemo = null;
  const names = new Set();
  plans.forEach(p => names.add(p.Project || 'N/A'));
  if (!names.size) names.add('N/A');
  return Array.from(names).sort().map(proj => {
    const pp = plans.filter(p => normProject(p.Project) === normProject(proj));
    const codes = pp.map(p => p.Code);
    const budget = pp.reduce((s, p) => s + (Number(p.TotalBudget) || 0), 0);
    const rev = pp.filter(p => (p.L1||'').includes('DOANH THU')).reduce((s,p) => s + (Number(p.TotalBudget)||0), 0);
    const expBudget = budget - rev;
    const spent = actuals.filter(a => normProject(a.Project) === normProject(proj) && codes.includes(a.Code))
      .reduce((s,a) => s + a.Amount, 0);
    const expSpent = actuals.filter(a => {
      if (normProject(a.Project) !== normProject(proj)) return false;
      const pl = pp.find(p => p.Code === a.Code);
      return pl && !isRevenueL1(pl.L1);
    }).reduce((s,a) => s + a.Amount, 0);
    const util = budget ? (spent / budget * 100) : 0;
    return { proj, budget, rev, expBudget, spent, expSpent, util, codes: pp.length, variance: budget - spent };
  });
}

function renderProjectComparison() {
  const el = document.getElementById('project-compare-list');
  const fyEl = document.getElementById('proj-compare-fy');
  if (!el) return;
  if (fyEl) fyEl.textContent = currentFiscalYear;
  const items = getProjectMetricsList();
  if (!items.length) {
    el.innerHTML = '<div class="text-xs text-slate-400 col-span-3 py-6 text-center">Chưa có dữ liệu. Vui lòng nhập ngân sách và phê duyệt.</div>';
    return;
  }
  const spendKnown = hubSpendKnown();
  el.innerHTML = items.map(it => {
    const utilColor = it.util > 100 ? 'text-rose-600' : it.util > 80 ? 'text-amber-600' : 'text-emerald-600';
    const barColor = it.util > 100 ? 'bg-rose-500' : it.util > 80 ? 'bg-amber-400' : 'bg-emerald-400';
    return `<button type="button" onclick="openProjectDetailModal('${it.proj.replace(/'/g, "\\'")}')" class="text-left p-3 rounded-xl border border-slate-200 hover:border-violet-300 hover:shadow-md transition-all bg-gradient-to-br from-white to-slate-50${sameProjectName(it.proj, currentProjectFilter) ? ' is-current' : ''}">
      <div class="font-bold text-sm text-slate-800 mb-2">${it.proj}${sameProjectName(it.proj, currentProjectFilter) ? ' <span class="dash-now">Đang xem</span>' : ''}</div>
      <div class="grid grid-cols-2 gap-2 text-[10px]">
        <div><span class="text-slate-400">NS chi phí</span><div class="font-bold tabular-nums">${formatShort(it.expBudget)}</div></div>
        <div><span class="text-slate-400">Đã duyệt chi</span><div class="font-bold tabular-nums text-violet-600">${spendKnown ? formatShort(it.spent) : 'chưa có'}</div></div>
        <div><span class="text-slate-400">NS doanh thu</span><div class="tabular-nums">${formatShort(it.rev)}</div></div>
        <div><span class="text-slate-400">% đã dùng</span><div class="font-bold ${spendKnown ? utilColor : 'text-slate-400'}">${spendKnown ? it.util.toFixed(1) + '%' : 'chưa có'}</div></div>
      </div>
      <div class="progress-bar mt-2 h-1.5"><div class="progress-fill ${barColor}" style="width:${spendKnown ? Math.min(it.util,100) : 0}%"></div></div>
      <div class="text-[9px] text-slate-400 mt-1">${it.codes} mã · Chênh lệch ${spendKnown ? formatShort(it.variance) : 'chưa có'}</div>
    </button>`;
  }).join('');
}

function openProjectDetailModal(proj) {
  selectedProjectDetail = proj;
  document.getElementById('project-detail-name').textContent = proj;
  document.getElementById('modal-project-detail').classList.remove('hidden');
  renderProjectDetailTable();
  scheduleFeatherIcons();
}
function closeProjectDetailModal() {
  document.getElementById('modal-project-detail').classList.add('hidden');
}
function applyProjectFilterFromModal() {
  const sel = document.getElementById('project-filter');
  if (sel) { sel.value = selectedProjectDetail === 'N/A' ? '' : selectedProjectDetail; onProjectChange(); }
  closeProjectDetailModal();
  showToast('Đã lọc dashboard theo dự án: ' + selectedProjectDetail, 'success');
}
function renderProjectDetailTable() {
  const thead = document.getElementById('project-detail-thead');
  const tbody = document.getElementById('project-detail-tbody');
  const view = document.getElementById('project-detail-view')?.value || 'summary';
  const sq = (document.getElementById('project-detail-search')?.value || '').toLowerCase();
  const plans = getAnalysisPlans().filter(p => normProject(p.Project) === normProject(selectedProjectDetail));
  const actuals = getFilteredActuals().filter(a => a.Status === 'Approved' && normProject(a.Project) === normProject(selectedProjectDetail));
  const spendMap = buildPlanSpendMap(actuals);

  if (view === 'summary') {
    thead.innerHTML = '<tr><th class="px-3 py-2">Chỉ số</th><th class="px-3 py-2 text-right">Giá trị</th></tr>';
    const m = getProjectMetricsList().find(x => x.proj === selectedProjectDetail) || {};
    tbody.innerHTML = [
      ['Tổng ngân sách', m.budget], ['Doanh thu KH', m.rev], ['Chi phí KH', m.expBudget],
      ['Thực chi lũy kế', hubSpendKnown() ? m.spent : 'chưa có'], ['% sử dụng', hubSpendKnown() ? (m.util ? m.util.toFixed(1) + '%' : '0%') : 'chưa có'],
      ['Chênh lệch', hubSpendKnown() ? m.variance : 'chưa có'], ['Số mã NS', m.codes]
    ].map(r => `<tr class="hover:bg-slate-50"><td class="px-3 py-2">${r[0]}</td><td class="px-3 py-2 text-right font-bold tabular-nums">${typeof r[1]==='number'?formatR(r[1]):r[1]}</td></tr>`).join('');
    return;
  }
  if (view === 'monthly') {
    thead.innerHTML = '<tr><th class="px-2 py-2">Tháng</th><th class="px-2 py-2 text-right">Thực chi</th></tr>';
    const sm = {};
    actuals.forEach(a => {
      const m = a.Month ? Number(a.Month) : (new Date(a.Date).getMonth()+1);
      sm[m] = (sm[m]||0) + a.Amount;
    });
    tbody.innerHTML = Array.from({length:12}, (_,i) => i+1).map(m =>
      `<tr><td class="px-2 py-1">T${String(m).padStart(2,'0')}</td><td class="px-2 py-1 text-right tabular-nums">${actuals.length ? formatR(sm[m]||0) : 'chưa có'}</td></tr>`
    ).join('');
    return;
  }
  thead.innerHTML = '<tr><th class="px-2 py-2">Mã</th><th class="px-2 py-2">Tên</th><th class="px-2 py-2 text-right">NS</th><th class="px-2 py-2 text-right">Chi</th><th class="px-2 py-2 text-right">%</th><th class="px-2 py-2">Loại NS</th></tr>';
  let rows = plans.filter(p => (Number(p.TotalBudget)||0) > 0).map(p => {
    const spent = getSpentForPlan(p, spendMap);
    const pct = p.TotalBudget ? spent/p.TotalBudget*100 : 0;
    return { code: p.Code, name: p.Name, budget: p.TotalBudget, spent, pct, bt: p.BudgetType||'Monthly' };
  });
  if (sq) rows = rows.filter(r => r.code.toLowerCase().includes(sq) || (r.name||'').toLowerCase().includes(sq));
  rows.sort((a,b) => b.spent - a.spent);
  tbody.innerHTML = rows.map(r => `<tr class="hover:bg-slate-50">
    <td class="px-2 py-1 font-mono text-[10px]">${r.code}</td>
    <td class="px-2 py-1 truncate max-w-[200px]">${r.name||''}</td>
    <td class="px-2 py-1 text-right tabular-nums">${formatR(r.budget)}</td>
    <td class="px-2 py-1 text-right tabular-nums font-bold ${r.spent>r.budget?'text-rose-600':''}">${actuals.length ? formatR(r.spent) : 'chưa có'}</td>
    <td class="px-2 py-1 text-right">${actuals.length ? r.pct.toFixed(1) + '%' : 'chưa có'}</td>
    <td class="px-2 py-1">${getBudgetTypeBadge(r.bt,'')}</td>
  </tr>`).join('') || '<tr><td colspan="6" class="py-6 text-center text-slate-400">Không có dữ liệu</td></tr>';
}

function openChartDataModal(chartKey, focusLabel) {
  chartDataModalKey = chartKey;
  let rows = [];
  let title = '';
  if (chartKey === 'budget-actual') {
    title = 'Ngân sách vs Thực chi theo mã NS' + (focusLabel ? ' — ' + focusLabel : '');
    rows = chartDataCache.budgetActual.map(r => ({
      label: r.label, sub: r.name, value: r.spent, value2: r.budget
    }));
    if (focusLabel) {
      rows = rows.filter(r => r.label === focusLabel);
      if (!rows.length) {
        rows = chartDataCache.budgetActual.map(r => ({
          label: r.label, sub: r.name, value: r.spent, value2: r.budget
        }));
      }
    }
  } else if (chartKey === 'pie-l1') {
    title = 'Cơ cấu NS theo phân loại' + (focusLabel ? ' — ' + focusLabel : '');
    rows = chartDataCache.pieL1.map(r => ({ label: r.label, value: r.value }));
    if (focusLabel) rows = rows.filter(r => r.label === focusLabel);
  } else if (chartKey === 'cashflow') {
    title = 'Dòng tiền theo tháng' + (focusLabel ? ' — ' + focusLabel : '');
    rows = chartDataCache.cashflow.map(r => ({
      label: r.label, value: r.spent, value2: r.budget
    }));
    if (focusLabel) rows = rows.filter(r => r.label === focusLabel);
  } else if (chartKey === 'approval') {
    title = 'Trạng thái phê duyệt' + (focusLabel ? ' — ' + focusLabel : '');
    rows = chartDataCache.approval.map(r => ({ label: r.label, value: r.value }));
    if (focusLabel) rows = rows.filter(r => r.label === focusLabel);
  }
  chartDataModalRows = rows;
  document.getElementById('chart-data-title').textContent = title;
  document.getElementById('chart-data-search').value = '';
  const thead = document.getElementById('chart-data-thead-row');
  if (chartKey === 'budget-actual' || chartKey === 'cashflow') {
    thead.innerHTML = '<th class="px-3 py-2">Nhãn</th><th class="px-3 py-2">Mô tả</th><th class="px-3 py-2 text-right">Thực chi</th><th class="px-3 py-2 text-right">Ngân sách</th>';
  } else {
    thead.innerHTML = '<th class="px-3 py-2">Nhãn</th><th class="px-3 py-2 text-right">Giá trị</th><th class="px-3 py-2 text-right">%</th>';
  }
  filterChartDataTable();
  document.getElementById('modal-chart-data').classList.remove('hidden');
  scheduleFeatherIcons();
}
function closeChartDataModal() {
  document.getElementById('modal-chart-data').classList.add('hidden');
}
function filterChartDataTable() {
  const sq = (document.getElementById('chart-data-search')?.value || '').trim().toLowerCase();
  const sort = document.getElementById('chart-data-sort')?.value || 'value-desc';
  let rows = [...chartDataModalRows];
  if (sq) rows = rows.filter(r => (r.label||'').toLowerCase().includes(sq) || (r.sub||'').toLowerCase().includes(sq));
  const total = rows.reduce((s,r) => s + (Number(r.value)||0), 0) || 1;
  if (sort === 'value-desc') rows.sort((a,b) => (b.value||0) - (a.value||0));
  else if (sort === 'value-asc') rows.sort((a,b) => (a.value||0) - (b.value||0));
  else rows.sort((a,b) => String(a.label).localeCompare(String(b.label)));
  const tbody = document.getElementById('chart-data-tbody');
  const hasDual = chartDataModalKey === 'budget-actual' || chartDataModalKey === 'cashflow';
  const spendKnown = !hasDual || hubSpendKnown();
  tbody.innerHTML = rows.map(r => hasDual
    ? `<tr class="hover:bg-violet-50/40"><td class="px-3 py-1.5 font-mono text-[10px]">${esc(r.label)}</td><td class="px-3 py-1.5 text-slate-500 truncate max-w-[200px]">${esc(r.sub||'')}</td><td class="px-3 py-1.5 text-right tabular-nums font-bold">${spendKnown ? formatR(r.value) : 'chưa có'}</td><td class="px-3 py-1.5 text-right tabular-nums">${formatR(r.value2)}</td></tr>`
    : `<tr class="hover:bg-violet-50/40"><td class="px-3 py-1.5">${esc(r.label)}</td><td class="px-3 py-1.5 text-right tabular-nums font-bold">${formatR(r.value)}</td><td class="px-3 py-1.5 text-right text-slate-500">${((r.value/total)*100).toFixed(1)}%</td></tr>`
  ).join('') || `<tr><td colspan="${hasDual ? 4 : 3}" class="py-8 text-center text-slate-400">Không có dữ liệu (Năm TC ${esc(currentFiscalYear)})</td></tr>`;
}

function renderCashflowForecast(bbm, sbm) {
  const tbody = document.getElementById('cashflow-forecast-tbody');
  if (!tbody) return;
  if (!hubSpendKnown()) {
    const plan = [];
    let sumP = 0;
    for (let m = 1; m <= 12; m++) { const p = Number(bbm[m]) || 0; plan.push(p); sumP += p; }
    const td = (v, cls) => `<td class="px-2 py-1.5 text-right tabular-nums ${cls || ''}">${typeof v === 'number' ? formatShort(v) : v}</td>`;
    const line = (label, arr, total, labelCls, valCls) => `<tr><td class="px-2 py-1.5 font-semibold ${labelCls || 'text-slate-700'}">${label}</td>${arr.map(v => td(v, valCls)).join('')}${td(total, 'font-bold ' + (valCls || ''))}</tr>`;
    const blank = Array.from({ length: 12 }, () => 'chưa có');
    tbody.innerHTML = line('Ngân sách', plan, sumP, 'text-slate-700', 'text-slate-700') + line('Thực chi', blank, 'chưa có', 'text-violet-700', 'text-violet-600') + line('Còn lại', blank, 'chưa có', 'text-emerald-700', 'text-emerald-600') + line('Dự báo', blank, 'chưa có', 'text-cyan-700', 'text-cyan-600');
    return;
  }
  const now = new Date();
  const curMonth = (Number(currentFiscalYear) === now.getFullYear()) ? (now.getMonth() + 1) : 12;
  const plan = [], actual = [], remain = [], forecast = [];
  let sumP = 0, sumA = 0, sumR = 0, sumF = 0;

  let ytdPlan = 0, ytdActual = 0;
  for (let m = 1; m <= curMonth; m++) {
    ytdPlan += Number(bbm[m]) || 0;
    ytdActual += Number(sbm[m]) || 0;
  }
  const ap = getAnalysisPlans().filter(p => p.Status === 'Approved');
  const annualPlan = ap.reduce((s, p) => s + getPlanAnnualAmount(p), 0);
  const remainingAnnual = Math.max(0, annualPlan - ytdActual);
  const futureMonths = Math.max(1, 12 - curMonth);
  const runRate = remainingAnnual / futureMonths;

  for (let m = 1; m <= 12; m++) {
    const p = Number(bbm[m]) || 0;
    const a = Number(sbm[m]) || 0;
    const r = p - a;
    const f = m <= curMonth ? a : runRate;
    plan.push(p); actual.push(a); remain.push(r); forecast.push(f);
    sumP += p; sumA += a; sumR += r; sumF += f;
  }
  const cell = (v, cls) => `<td class="px-2 py-1.5 text-right tabular-nums ${cls||''}">${formatShort(v)}</td>`;
  const row = (label, arr, total, labelCls, valCls) =>
    `<tr><td class="px-2 py-1.5 font-semibold ${labelCls||'text-slate-700'}">${label}</td>${arr.map(v => cell(v, valCls)).join('')}${cell(total, 'font-bold ' + (valCls||''))}</tr>`;
  tbody.innerHTML =
    row('Ngân sách', plan, sumP, 'text-slate-700', 'text-slate-700') +
    row('Thực chi', actual, sumA, 'text-violet-700', 'text-violet-600') +
    row('Còn lại', remain, sumR, 'text-emerald-700', 'text-emerald-600') +
    row('Dự báo', forecast, sumF, 'text-cyan-700', 'text-cyan-600');
}

function renderTopOverbudget(approvedPlans, approvedActuals) { return hubRenderTopOverbudget(approvedPlans, approvedActuals); }
function hubLegacyTopOverbudget(approvedPlans, approvedActuals) {
  const tbody = document.getElementById('top-overbudget-tbody');
  if (!tbody) return;
  const spendMap = buildPlanSpendMap(approvedActuals);
  let items = approvedPlans.filter(p => p.TotalBudget > 0 && isExpenseL1(p.L1)).map(p => {
    const spent = getSpentForPlan(p, spendMap);
    const variance = p.TotalBudget - spent;
    const pct = p.TotalBudget ? (spent / p.TotalBudget * 100) : 0;
    return { code: p.Code, name: p.Name, budget: p.TotalBudget, spent, variance, pct };
  }).filter(it => it.spent > it.budget).sort((a,b) => a.variance - b.variance).slice(0, 10);
  if (!items.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="px-3 py-8 text-center text-slate-400">' + ((approvedActuals || []).length ? 'Chưa có mã nào chi vượt ngân sách đã duyệt.' : 'Chưa có phát sinh chi. Sheet chi tiêu chưa có dòng, nên chưa có mã vượt hạn mức.') + '</td></tr>';
    return;
  }

  tbody.innerHTML = items.map(it => {
    const barColor = it.pct > 100 ? 'bg-red-500' : it.pct > 80 ? 'bg-amber-400' : 'bg-emerald-400';
    const varClass = it.variance < 0 ? 'var-negative' : 'var-positive';
    return `<tr class="hover:bg-slate-50">
      <td class="px-3 py-1.5 font-mono font-bold text-[11px]">${it.code}</td>
      <td class="px-3 py-1.5 text-slate-600 max-w-[200px] truncate">${it.name||''}</td>
      <td class="px-3 py-1.5 text-right tabular-nums">${formatR(it.budget)}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold">${formatR(it.spent)}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold ${varClass}">${formatR(it.variance)}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold ${it.pct>100?'text-red-600':''}">${it.pct.toFixed(1)}%</td>
      <td class="px-3 py-1.5"><div class="progress-bar"><div class="progress-fill ${barColor}" style="width:${Math.min(it.pct,100)}%"></div></div></td>
    </tr>`;
  }).join('');
}

window.addEventListener('resize', () => { [chartBudgetActual,chartCashflow,chartPieL1,chartApproval].forEach(c=>c?.resize()); });

// ==========================================
// SHORTCUTS & MODALS
// ==========================================
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey && e.key === 'k') {
    e.preventDefault();
    const el = document.getElementById('plans-search') || document.getElementById('monthly-search');
    el?.focus();
  }
  if (e.key === 'Escape') {
    closeBudgetWizard();
    closeActionModal();
    closeUserModal();
    closeDrilldownModal();
    closeChartDataModal();
    closeProjectDetailModal();
    const mh = document.getElementById('modal-history');
    if (mh && !mh.classList.contains('hidden')) closeHistoryModal();
  }
});

let drilldownData = [];
let currentDrilldownSort = { col: 'budget', dir: 'desc' };
function closeDrilldownModal() { document.getElementById('modal-drilldown').classList.add('hidden'); }
function openDrilldownModal(l1Name) {
  document.getElementById('drilldown-title').textContent = l1Name + ' · FY ' + currentFiscalYear;
  const ap = getFyScopedPlans().filter(p => p.Status === 'Approved' && (p.L1 || '').toUpperCase().includes(l1Name));
  const spendMap = buildPlanSpendMap(getFyScopedActuals().filter(a => a.Status === 'Approved'));
  drilldownData = ap.map(p => {
    const spent = getSpentForPlan(p, spendMap);
    return { code: p.Code, name: (normProject(p.Project) !== 'N/A' ? normProject(p.Project) + ' — ' : '') + (p.Name || ''), l2: p.L2, budget: p.TotalBudget, spent, pct: p.TotalBudget ? (spent/p.TotalBudget*100) : 0 };
  });
  sortDrilldown('budget');
  document.getElementById('modal-drilldown').classList.remove('hidden');
}

function sortDrilldown(col) {
  if (currentDrilldownSort.col === col) {
    currentDrilldownSort.dir = currentDrilldownSort.dir === 'asc' ? 'desc' : 'asc';
  } else { currentDrilldownSort.col = col; currentDrilldownSort.dir = 'desc'; }
  
  drilldownData.sort((a,b) => {
    const v = currentDrilldownSort.dir === 'asc' ? 1 : -1;
    return a[col] > b[col] ? v : (a[col] < b[col] ? -v : 0);
  });
  
  const tbody = document.getElementById('drilldown-tbody');
  const spendKnown = hubSpendKnown();
  tbody.innerHTML = drilldownData.map(i => `
    <tr class="hover:bg-slate-50">
      <td class="px-4 py-2 font-mono text-xs text-slate-500">${i.code}</td>
      <td class="px-4 py-2 font-medium text-slate-700">${i.name}</td>
      <td class="px-4 py-2 text-slate-500 text-[10px]">${i.l2}</td>
      <td class="px-4 py-2 text-right font-medium text-slate-700">${formatR(i.budget)}</td>
      <td class="px-4 py-2 text-right font-medium ${i.spent > i.budget ? 'text-rose-600' : 'text-slate-700'}">${spendKnown ? formatR(i.spent) : 'chưa có'}</td>
      <td class="px-4 py-2 text-right text-slate-500">
        <div class="flex items-center justify-end gap-2">
          <div class="w-16 h-1.5 bg-slate-200 rounded-full overflow-hidden"><div class="h-full ${i.pct>100?'bg-rose-500':'bg-violet-500'}" style="width:${spendKnown ? Math.min(i.pct,100) : 0}%"></div></div>
          <span>${spendKnown ? i.pct.toFixed(1) + '%' : 'chưa có'}</span>
        </div>
      </td>
    </tr>
  `).join('');
  scheduleFeatherIcons();
}

let currentVarSort = { col: 'variance', dir: 'asc' };
function sortVariance(col) {
  if (currentVarSort.col === col) currentVarSort.dir = currentVarSort.dir === 'asc' ? 'desc' : 'asc';
  else { currentVarSort.col = col; currentVarSort.dir = 'asc'; }
  renderVariance();
}





// ==========================================
// IMPORT ACTUALS
// ==========================================
function importActuals(event) {
  const file = event.target.files[0]; if (!file) return;
  event.target.value = '';
  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    showToast('Simulation: ' + file.name, 'success'); return;
  }
  const reader = new FileReader();
  reader.onload = async function(e) {
    showLoading();
    try {
      await ensureXLSX();
      const workbook = XLSX.read(new Uint8Array(e.target.result), { type: 'array', cellDates: false, raw: false });
      const sheetName = pickImportSheetName(workbook.SheetNames, 'actual');
      const firstSheet = workbook.Sheets[sheetName];
      const aoa = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '', blankrows: true, raw: true }).slice(0, 2001);
      const opts = { multiFy: true, sheet: sheetName };
      if (currentProjectFilter) opts.project = currentProjectFilter;
      opts.hubFields = [
        { name: "Dự án", required: !currentProjectFilter },
        { name: "Mã NS", required: true },
        { name: "Số tiền", required: true },
        { name: "Ngày", required: true },
        { name: "Ghi chú", required: false }
      ];
      hubRunImport(file.name, aoa, opts, "previewSpendImport", "commitSpendImport", "Đã ghi chi tiêu");
    } catch (err) {
      hideLoading();
      showToast('Lỗi đọc file: ' + err.message, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

async function downloadActualsTemplate() { return hubDownloadActualsTemplate(); }
async function hubLegacyActualsTemplate() {
  try { await ensureXLSX(); } catch (e) { showToast('Không tải được thư viện Excel', 'error'); return; }
  const sampleProject = currentProjectFilter || (headerProjectOptions()[0] && headerProjectOptions()[0].value) || '';
  const data = [
    ['template_version', 'hub-spend-1'],
    ['Để trống Số tiền thì dòng được bỏ qua, không ghi thành 0. Ngày ghi yyyy-mm-dd. Mã NS là văn bản.'],
    ['Dự án', 'Mã NS', 'Số tiền', 'Ngày', 'Ghi chú']
  ];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 14 }, { wch: 16 }, { wch: 30 }];
  for (var hubSpendRow = 3; hubSpendRow < 40; hubSpendRow++) {
    var hubSpendAddr = XLSX.utils.encode_cell({ r: hubSpendRow, c: 1 });
    if (!ws[hubSpendAddr]) ws[hubSpendAddr] = { t: 's', v: '' };
    ws[hubSpendAddr].t = 's';
    ws[hubSpendAddr].z = '@';
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: 39, c: 4 } });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Nhập chi tiêu');
  XLSX.writeFile(wb, 'Template_ChiTieu_' + currentFiscalYear + '.xlsx');
}

// ==========================================
// BILINGUAL (I18N)
// ==========================================
let currentLang = ['vi','en','ko'].includes(localStorage.getItem('demoPropertyLang')) ? localStorage.getItem('demoPropertyLang') : 'vi';
const i18n = {
  vi: {
    app_title: 'Quản lý Tài chính',
    brand_sub: 'Demo Property',
    nav_sec_run: 'Vận hành',
    nav_sec_watch: 'Theo dõi',
    nav_sec_collect: 'Thu',
    nav_sec_system: 'Hệ thống',
    nav_plans: 'Ngân sách',
    nav_actuals: 'Chi tiêu',
    nav_dashboard: 'Tổng quan',
    nav_variance: 'Chênh lệch',
    nav_monthly: 'Theo tháng',
    nav_debt: 'Công nợ',
    nav_audit: 'Nhật ký',
    nav_admin: 'Người dùng',
    btn_spec: 'Quy cách',
    fp_budget: 'Ngân sách đã duyệt',
    fp_spent: 'Đã duyệt chi',
    fp_remain: 'Còn lại',
    fp_wait_plan: 'Chờ duyệt ngân sách',
    fp_wait_spend: 'Chờ duyệt chi',
    fp_rule: 'Còn lại = ngân sách đã duyệt − chi đã duyệt. Khoản đang chờ chưa trừ vào còn lại.',
    menu_plans: 'Ngân sách',
    menu_actuals: 'Chi tiêu',
    menu_dashboard: 'Tổng quan',
    menu_variance: 'Chênh lệch',
    menu_monthly: 'Theo tháng',
    menu_debt: 'Công nợ',
    menu_audit: 'Nhật ký hệ thống',
    menu_admin: 'Quản lý người dùng',
    login_account: 'Tài khoản',
    login_password: 'Mật khẩu',
    login_account_ph: 'Tài khoản hoặc email',
    login_password_ph: 'Nhập mật khẩu',
    login_remember: 'Ghi nhớ tài khoản trên máy này',
    login_btn: 'Đăng nhập',
    logout_btn: 'Về Hub',
    all_projects: 'Tất cả Dự án',
    fy_label: 'Năm TC:',
    sync_btn: 'Đồng bộ',
    sync_title: 'Tải lại số liệu',
    lbl_total_items: 'Tổng mã',
    lbl_approved: 'Đã duyệt',
    lbl_pending: 'Chờ duyệt',
    lbl_rejected: 'Từ chối',
    lbl_revenue: 'Tổng Doanh thu',
    lbl_expense: 'Tổng Chi phí',
    lbl_total_budget: 'Tổng ngân sách năm',
    col_code: 'Mã NS',
    col_project: 'Dự án',
    col_fast: 'Mã FAST',
    col_name: 'Hạng mục',
    col_type: 'Loại',
    col_fund: 'Nguồn Quỹ',
    col_total_budget: 'Tổng NS',
    col_status: 'Trạng thái',
    col_action: 'Thao tác',
    btn_import: 'Nhập file',
    btn_export_report: 'Xuất Báo cáo',
    btn_template: 'Tải Template',
    btn_approve_all: 'Duyệt tất cả',
    btn_prev: '← Trước',
    btn_next: 'Sau →',
    btn_refresh: 'Làm mới',
    btn_close: 'Đóng',
    btn_reset: 'Reset',
    empty_no_data: 'Chưa có dữ liệu. Vui lòng nhập file ngân sách.',
    actuals_form_title: 'Tạo Yêu cầu Chi tiêu',
    actuals_list_title: 'Danh sách yêu cầu',
    col_amount: 'Số tiền',
    col_date: 'Ngày chi',
    btn_submit: 'Gửi yêu cầu',
    search_plans_ph: 'Tìm mã NS, tên hạng mục...',
    hide_empty: 'Ẩn chưa cấu hình',
    all_l1: 'Tất cả phân loại',
    all_fund: 'Tất cả Nguồn quỹ',
    all_status: 'Tất cả trạng thái',
    err_chart_lib: 'Không tải được thư viện biểu đồ',
    debt_title: 'Công nợ theo thời điểm',
    debt_subtitle: 'Công nợ của dự án đang chọn, được tổng hợp từ dữ liệu đã nhập. Phải thu, đã thu và còn lại theo căn và tháng phí.',
    debt_update_month: 'Nhập công nợ',
    debt_pull_pms: 'Pull PMS',
    debt_export_html: 'Xuất HTML',
    debt_excel: 'Excel',
    debt_refresh: 'Làm mới',
    debt_db: 'Chọn Database',
    debt_db_ph: 'Chọn Database…',
    debt_year: 'Năm',
    debt_all_years: 'Tất cả năm',
    debt_fee_month: 'Tháng phí',
    debt_all_months: 'Tất cả tháng',
    debt_fee_type: 'Loại phí',
    debt_all_fees: 'Tất cả loại phí',
    debt_search_apt: 'Tìm căn',
    debt_search_ph: 'Mã / tên căn hộ…',
    debt_only_debt: 'Chỉ còn nợ',
    debt_hide_zero: 'Ẩn phí = 0',
    debt_rate_label: 'Đã thu / Phải thu',
    debt_hero_eyebrow: 'Báo cáo công nợ',
    debt_hero_sub: 'Số của dự án đang chọn. Ô trống là chưa có số.',
    debt_receivable: 'Phải thu',
    debt_collected: 'Đã thu',
    debt_remaining: 'Còn phải thu',
    debt_remaining_short: 'Còn nợ',
    debt_left: 'Còn lại',
    debt_apts_unique: 'Số căn có phí',
    debt_debtors: 'Căn còn nợ',
    debt_fee_rows: 'Dòng tháng phí',
    debt_view_overview: 'Tổng quan',
    debt_view_rate: 'Tỷ lệ thu',
    debt_view_time: 'Theo thời gian',
    debt_view_units: 'Căn hộ & đôn thu',
    debt_rate_table_title: 'Tỷ lệ thu theo tháng',
    debt_rate_table_sub: 'Phải thu tháng → đã thu tháng → lũy kế tháng trước. % = đã thu / phải thu của tháng phí (tính đến thời điểm database).',
    debt_rate_grp_now: 'Tháng này',
    debt_rate_grp_prior: 'Lũy kế tháng trước',
    debt_rate_grp_cum: 'Lũy kế đến tháng này',
    debt_rate_col_rec: 'Phải thu',
    debt_rate_col_col: 'Đã thu',
    debt_rate_col_rem: 'Còn nợ',
    debt_rate_col_rate: 'Tỷ lệ thu',
    debt_rate_total: 'Lũy kế',
    debt_rate_empty: 'Chưa có dữ liệu tháng phí để tính tỷ lệ thu.',
    debt_rate_note: 'Cột lũy kế tháng trước = tổng các tháng phí đứng trước dòng đó. Click một tháng để xem căn còn nợ.',
    debt_fee_structure: 'Cơ cấu theo nhóm phí',
    debt_fee_structure_sub: 'Tỷ trọng phải thu, đã thu và còn lại theo từng loại phí',
    debt_total_rec: 'Tổng phải thu',
    debt_total_rec_hint: 'Nghĩa vụ',
    debt_total_col: 'Tổng đã thu',
    debt_total_col_hint: 'Đã về quỹ',
    debt_total_rem: 'Tổng còn lại',
    debt_total_rem_hint: 'Cần đôn',
    debt_aging: 'Tuổi nợ',
    debt_hot: 'Căn nóng — nợ tăng liên tục',
    debt_fee_alloc: 'Phân bổ theo nhóm phí',
    debt_fee_pie: 'Phân bổ nợ theo danh mục',
    debt_fee_progress: 'Tiến độ thu theo nhóm phí',
    debt_trend_months: 'Xu hướng công nợ theo tháng',
    debt_rate_months: 'Tỷ lệ thu theo tháng',
    debt_fee_line: 'Diễn biến nợ theo nhóm phí',
    debt_fee_trend_table: 'Bảng diễn biến nợ theo nhóm phí',
    debt_heatmap: 'Heatmap tháng × nhóm phí',
    debt_top_apts: 'Top căn còn nợ',
    debt_long: 'Nợ tồn kéo dài',
    debt_long_fee: 'Cơ cấu phí trong nhóm',
    debt_long_fee_loading: 'Đang tải cơ cấu phí…',
    debt_watch: 'Ưu tiên đôn thu',
    debt_apt_list: 'Danh sách căn hộ',
    debt_sort_rem: 'Sắp xếp: còn nợ ↓',
    debt_sort_rate: 'Sắp xếp: % thu ↑',
    debt_sort_code: 'Sắp xếp: mã căn',
    debt_col_stt: 'STT',
    debt_col_apt_name: 'Tên căn hộ',
    debt_col_apt_code: 'Mã căn hộ',
    debt_col_pct_col: '% đã thu',
    debt_col_pct_rem: '% còn lại',
    debt_col_fee_cats: 'Danh mục nợ phí',
    debt_detail: 'Chi tiết',
    debt_drawer_title: 'Chi tiết căn hộ',
    debt_by_fee_month: 'Theo tháng phí',
    debt_fee_detail_hint: 'Chi tiết phí · xanh = giá mới · đỏ = giá cũ / 2026',
    debt_months_owed: 'Số tháng nợ',
    debt_fee_component: 'Thành phần phí',
    debt_units_count: 'Số căn',
    debt_share: 'Tỷ trọng',
    debt_fee_group: 'Nhóm phí',
    debt_month: 'Tháng',
    debt_aging_1: '1–3 tháng',
    debt_aging_2_3: '2–3 tháng',
    debt_aging_4: '4–6 tháng',
    debt_aging_over: 'trên 6 tháng',
    debt_long_under1: 'Dưới 1 năm',
    debt_long_1to2: '1–2 năm',
    debt_long_over2: 'Trên 2 năm',
    debt_long_hint1: '1–12 tháng',
    debt_long_hint2: '13–24 tháng',
    debt_long_hint3: '> 24 tháng',
    debt_group: 'Nhóm',
    debt_no_data: 'Chưa có công nợ',
    debt_pct_collected: '% đã thu',
    debt_db_none: 'Chưa chọn nguồn công nợ',
    debt_all_fees_short: 'Tất cả phí',
    debt_units_word: 'căn',
    debt_still_owing: 'còn nợ',
    debt_money_axis: 'Tiền',
    debt_rate_axis: '% thu',
    debt_compare_vs: 'So với năm',
    debt_reason: 'Lý do',
    debt_age: 'Tuổi nợ',
    debt_apt_code_short: 'Mã căn',
    debt_apt_name_short: 'Tên căn',
    debt_tier1: 'Lớp 1',
    debt_tier2: 'Lớp 2',
    debt_tier3: 'Lớp 3',
    debt_all: 'Tất cả',
    debt_matched: 'Khớp',
    debt_mismatch: 'Lệch',
    debt_total_remaining: 'Tổng còn nợ',
    debt_month_total: 'Tổng tháng',
    debt_scroll_months: '↔ Kéo ngang để xem các tháng trước · {n} tháng · đang ở tháng gần nhất',
    debt_no_fee_groups: 'Chưa có nhóm phí',
    debt_parts_new: 'Mới còn',
    debt_parts_old: 'Cũ/2026 còn',
    debt_no_data_short: 'Chưa có dữ liệu',
    debt_filter_by: 'Lọc theo',
    debt_empty_rec: 'Chưa có phải thu',
    debt_empty_col: 'Chưa có đã thu',
    debt_empty_rem: 'Không còn nợ',
    debt_aging_empty: 'Chưa có căn còn nợ để phân nhóm aging',
    debt_hot_window: 'Cửa sổ',
    debt_hot_need: 'Cần ≥ 2 tháng dữ liệu',
    debt_hot_filter_hint: 'Bỏ lọc tháng (hoặc import đủ ≥ 2 tháng) để phát hiện căn nóng',
    debt_hot_empty: 'Không có căn nợ tăng liên tục trong cửa sổ gần nhất',
    debt_sum_tier: 'Σ lớp',
    debt_gap_amt: 'Lệch',
    debt_long_empty: 'Chưa có dữ liệu nợ tồn',
    debt_long_empty_group: 'Không có căn trong nhóm này',
    debt_long_month_filter_hint: ' (đang lọc 1 tháng — bỏ lọc tháng để xem nợ kéo dài)',
    debt_matrix_empty: 'Không có chi tiết phí × tháng',
    debt_fee_mix_empty: 'Không có thành phần phí trong nhóm này',
    debt_heat_empty: 'Chưa có dữ liệu heatmap',
    debt_no_owed_fees: 'Không còn loại phí nợ',
    debt_drawer_sub: '{n} tháng phí · còn nợ {amt}',
    debt_no_month_data: 'Không có dữ liệu tháng này',
    debt_month_prefix: 'Tháng',
    debt_no_fee_split: 'Không tách được chi tiết phí',
    debt_group_variant: 'Nhóm / biến thể',
    debt_bundled: '(gộp)',
    debt_remain_word: 'Còn',
    debt_watch_empty: 'Không có căn trong danh sách ưu tiên đôn (cần nợ kéo dài hoặc căn nóng)',
    debt_expand: 'Mở rộng',
    debt_fee_trend_empty: 'Chưa có diễn biến nợ theo nhóm phí',
    debt_click_month: 'Click một tháng để xem danh sách căn còn nợ trong tháng đó',
    debt_click_month_short: 'Click một tháng để xem danh sách căn còn nợ',
    debt_view_debtors_month: 'Xem căn còn nợ tháng này',
    debt_debtors_month_title: 'Căn còn nợ ·',
    debt_no_debtors_month: 'Không có căn còn nợ tháng này',
    debt_month_debt: 'Nợ tháng này',
    debt_no_chart: 'Không vẽ được biểu đồ.',
    debt_chart_detail: 'Chi tiết biểu đồ',
    debt_apt_unique_suffix: 'căn có phí',
    debt_apt_priority_suffix: 'căn ưu tiên',
    debt_months_word: 'tháng',
    debt_units_dot: 'căn ·',
    debt_group_total: 'Tổng nhóm',
    debt_drill_hint: '{n} căn · click dòng để mở chi tiết căn',
    audit_title: 'Nhật ký Hệ thống'
  },
  en: {
    app_title: 'Finance',
    brand_sub: 'Demo Property',
    nav_sec_run: 'Operate',
    nav_sec_watch: 'Review',
    nav_sec_collect: 'Collect',
    nav_sec_system: 'System',
    nav_plans: 'Budget',
    nav_actuals: 'Spending',
    nav_dashboard: 'Overview',
    nav_variance: 'Variance',
    nav_monthly: 'By month',
    nav_debt: 'Receivables',
    nav_audit: 'Log',
    nav_admin: 'Users',
    btn_spec: 'Standard',
    fp_budget: 'Approved budget',
    fp_spent: 'Approved spend',
    fp_remain: 'Remaining',
    fp_wait_plan: 'Budget awaiting approval',
    fp_wait_spend: 'Spend awaiting approval',
    fp_rule: 'Remaining = approved budget − approved spend. Pending items are not deducted yet.',
    menu_plans: 'Budget',
    menu_actuals: 'Spending',
    menu_dashboard: 'Overview',
    menu_variance: 'Variance',
    menu_monthly: 'By month',
    menu_debt: 'Receivables',
    menu_audit: 'System Log',
    menu_admin: 'User Management',
    login_account: 'Account',
    login_password: 'Password',
    login_account_ph: 'Account or email',
    login_password_ph: 'Enter password',
    login_remember: 'Remember account on this device',
    login_btn: 'Sign in',
    logout_btn: 'Hub',
    all_projects: 'All Projects',
    fy_label: 'FY:',
    sync_btn: 'Sync',
    sync_title: 'Reload figures',
    lbl_total_items: 'Total codes',
    lbl_approved: 'Approved',
    lbl_pending: 'Pending',
    lbl_rejected: 'Rejected',
    lbl_revenue: 'Total Revenue',
    lbl_expense: 'Total Expense',
    lbl_total_budget: 'Total FY Budget',
    col_code: 'Code',
    col_project: 'Project',
    col_fast: 'FAST',
    col_name: 'Item',
    col_type: 'Type',
    col_fund: 'Fund',
    col_total_budget: 'Budget',
    col_status: 'Status',
    col_action: 'Action',
    btn_import: 'Import',
    btn_export_report: 'Export Report',
    btn_template: 'Download Template',
    btn_approve_all: 'Approve all',
    btn_prev: '← Prev',
    btn_next: 'Next →',
    btn_refresh: 'Refresh',
    btn_close: 'Close',
    btn_reset: 'Reset',
    empty_no_data: 'No data yet. Please import a budget file.',
    actuals_form_title: 'Create Expense Request',
    actuals_list_title: 'Request History',
    col_amount: 'Amount',
    col_date: 'Date',
    btn_submit: 'Submit',
    search_plans_ph: 'Search code, item name...',
    hide_empty: 'Hide not configured',
    all_l1: 'All categories',
    all_fund: 'All funds',
    all_status: 'All statuses',
    err_chart_lib: 'Failed to load chart library',
    debt_title: 'Receivables as of date',
    debt_subtitle: 'Receivables for the selected project, read from the database.',
    debt_update_month: 'Update this month',
    debt_pull_pms: 'Pull PMS',
    debt_export_html: 'Export HTML',
    debt_excel: 'Excel',
    debt_refresh: 'Refresh',
    debt_db: 'Select Database',
    debt_db_ph: 'Select Database…',
    debt_year: 'Year',
    debt_all_years: 'All years',
    debt_fee_month: 'Fee month',
    debt_all_months: 'All months',
    debt_fee_type: 'Fee type',
    debt_all_fees: 'All fee types',
    debt_search_apt: 'Search unit',
    debt_search_ph: 'Unit code / name…',
    debt_only_debt: 'Outstanding only',
    debt_hide_zero: 'Hide fee = 0',
    debt_rate_label: 'Collected / Receivable',
    debt_hero_eyebrow: 'Receivables report',
    debt_hero_sub: 'Figures for the selected project. A blank cell is unknown.',
    debt_receivable: 'Receivable',
    debt_collected: 'Collected',
    debt_remaining: 'Outstanding',
    debt_remaining_short: 'Outstanding',
    debt_left: 'Remaining',
    debt_apts_unique: 'Units (unique)',
    debt_debtors: 'Units in debt',
    debt_fee_rows: 'Fee-month rows',
    debt_view_overview: 'Overview',
    debt_view_rate: 'Collection rate',
    debt_view_time: 'By time',
    debt_view_units: 'Units & collection',
    debt_rate_table_title: 'Monthly collection rate',
    debt_rate_table_sub: 'Monthly receivable → collected in month → prior cumulative. % = collected / receivable of the fee month (as of the database snapshot).',
    debt_rate_grp_now: 'This month',
    debt_rate_grp_prior: 'Prior cumulative',
    debt_rate_grp_cum: 'Cumulative to date',
    debt_rate_col_rec: 'Receivable',
    debt_rate_col_col: 'Collected',
    debt_rate_col_rem: 'Outstanding',
    debt_rate_col_rate: 'Collection rate',
    debt_rate_total: 'Total',
    debt_rate_empty: 'No fee-month data to compute collection rate.',
    debt_rate_note: 'Prior cumulative = sum of fee months before that row. Click a month to see units still owing.',
    debt_fee_structure: 'Breakdown by fee group',
    debt_fee_structure_sub: 'Share of receivable, collected and remaining by fee type',
    debt_total_rec: 'Total receivable',
    debt_total_rec_hint: 'Obligation',
    debt_total_col: 'Total collected',
    debt_total_col_hint: 'Received',
    debt_total_rem: 'Total remaining',
    debt_total_rem_hint: 'To chase',
    debt_aging: 'Aging by months overdue',
    debt_hot: 'Hot units — rising debt',
    debt_fee_alloc: 'Allocation by fee group',
    debt_fee_pie: 'Debt by category',
    debt_fee_progress: 'Collection progress by fee',
    debt_trend_months: 'Receivables trend by month',
    debt_rate_months: 'Collection rate by month',
    debt_fee_line: 'Debt trend by fee group',
    debt_fee_trend_table: 'Fee-group debt trend table',
    debt_heatmap: 'Heatmap month × fee group',
    debt_top_apts: 'Top units outstanding',
    debt_long: 'Long-outstanding debt',
    debt_long_fee: 'Fee mix in group',
    debt_long_fee_loading: 'Loading fee mix…',
    debt_watch: 'Collection priority',
    debt_apt_list: 'Unit list',
    debt_sort_rem: 'Sort: outstanding ↓',
    debt_sort_rate: 'Sort: % collected ↑',
    debt_sort_code: 'Sort: unit code',
    debt_col_stt: '#',
    debt_col_apt_name: 'Unit name',
    debt_col_apt_code: 'Unit code',
    debt_col_pct_col: '% collected',
    debt_col_pct_rem: '% remaining',
    debt_col_fee_cats: 'Fee categories',
    debt_detail: 'Detail',
    debt_drawer_title: 'Unit detail',
    debt_by_fee_month: 'By fee month',
    debt_fee_detail_hint: 'Fee detail · green = new price · red = old / 2026',
    debt_months_owed: 'Months overdue',
    debt_fee_component: 'Fee component',
    debt_units_count: 'Units',
    debt_share: 'Share',
    debt_fee_group: 'Fee group',
    debt_month: 'Month',
    debt_group: 'Group',
    debt_no_data: 'No receivables data',
    debt_pct_collected: '% collected',
    debt_db_none: 'No Database selected',
    debt_all_fees_short: 'All fees',
    debt_units_word: 'units',
    debt_still_owing: 'owing',
    debt_money_axis: 'Amount',
    debt_rate_axis: '% collected',
    debt_compare_vs: 'Compare vs year',
    debt_reason: 'Reason',
    debt_age: 'Debt age',
    debt_apt_code_short: 'Unit code',
    debt_apt_name_short: 'Unit name',
    debt_aging_1: '1 month',
    debt_aging_2_3: '2–3 months',
    debt_aging_4: '≥ 4 months',
    debt_long_under1: 'Under 1 year',
    debt_long_1to2: '1–2 years',
    debt_long_over2: 'Over 2 years',
    debt_long_hint1: '1–12 months',
    debt_long_hint2: '13–24 months',
    debt_long_hint3: '> 24 months',
    debt_tier1: 'Level 1',
    debt_tier2: 'Level 2',
    debt_tier3: 'Level 3',
    debt_all: 'All',
    debt_matched: 'Matched',
    debt_mismatch: 'Gap',
    debt_total_remaining: 'Total outstanding',
    debt_month_total: 'Month total',
    debt_scroll_months: '↔ Scroll for earlier months · {n} months · showing latest',
    debt_no_fee_groups: 'No fee groups yet',
    debt_parts_new: 'New remaining',
    debt_parts_old: 'Old/2026 remaining',
    debt_no_data_short: 'No data yet',
    debt_filter_by: 'Filter by',
    debt_empty_rec: 'No receivables',
    debt_empty_col: 'No collections',
    debt_empty_rem: 'No outstanding',
    debt_aging_empty: 'No debtors to age',
    debt_hot_window: 'Window',
    debt_hot_need: 'Need ≥ 2 months of data',
    debt_hot_filter_hint: 'Clear the month filter (or import ≥ 2 months) to detect hot units',
    debt_hot_empty: 'No units with continuously rising debt in the latest window',
    debt_sum_tier: 'Σ level',
    debt_gap_amt: 'Gap',
    debt_long_empty: 'No long-outstanding data',
    debt_long_empty_group: 'No units in this group',
    debt_long_month_filter_hint: ' (one-month filter on — clear it to see long-outstanding debt)',
    debt_matrix_empty: 'No fee × month detail',
    debt_fee_mix_empty: 'No fee components in this group',
    debt_heat_empty: 'No heatmap data yet',
    debt_no_owed_fees: 'No outstanding fee types',
    debt_drawer_sub: '{n} fee months · outstanding {amt}',
    debt_no_month_data: 'No data for this month',
    debt_month_prefix: 'Month',
    debt_no_fee_split: 'Could not split fee detail',
    debt_group_variant: 'Group / variant',
    debt_bundled: '(bundled)',
    debt_remain_word: 'Left',
    debt_watch_empty: 'No units on the collection-priority list (need long-standing or hot debt)',
    debt_expand: 'Expand',
    debt_fee_trend_empty: 'No fee-group debt trend yet',
    debt_click_month: 'Click a month to see units still owing that month',
    debt_click_month_short: 'Click a month to see units still owing',
    debt_view_debtors_month: 'View units owing this month',
    debt_debtors_month_title: 'Units in debt ·',
    debt_no_debtors_month: 'No units owing this month',
    debt_month_debt: 'This month debt',
    debt_no_chart: 'Could not render chart.',
    debt_chart_detail: 'Chart detail',
    debt_apt_unique_suffix: 'units (unique)',
    debt_apt_priority_suffix: 'priority units',
    debt_months_word: 'mo',
    debt_units_dot: 'units ·',
    debt_group_total: 'Group total',
    debt_drill_hint: '{n} units · click a row for unit detail',
    audit_title: 'System Log'
  }
};

function t(key, fallback) {
  const d = i18n[currentLang] || i18n.vi;
  if (d && d[key] != null) return d[key];
  if (i18n.vi && i18n.vi[key] != null) return i18n.vi[key];
  return fallback != null ? fallback : key;
}

function hubFoldBudgetText(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9]+/g, ' ').trim();
}
function hubBudgetCodeOf(code, name) {
  var planCode = String(code || '').trim();
  return planCode;
}
function hubBudgetCodeBadges(child) {
  var planCode = String((child && child.code) || '');
  var budgetCode = hubBudgetCodeOf(planCode, (child && child.name) || '');
  var html = '<span class="inline-flex items-center gap-1 shrink-0 whitespace-nowrap"><span class="text-[10px] font-semibold text-slate-500">Mã ngân sách</span><span class="font-mono font-bold text-[12px] text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">' + esc(budgetCode) + '</span></span>';
  if (budgetCode && planCode && budgetCode !== planCode) html += '<span class="font-mono text-[10px] text-slate-400 shrink-0 whitespace-nowrap" title="Mã dòng kế hoạch">' + esc(planCode) + '</span>';
  return html;
}
function hubBudgetGroupCode(group) {
  var children = (group && group.children) || [];
  if (children.length !== 1) return '';
  return '<div class="mt-1">' + hubBudgetCodeBadges(children[0]) + '</div>';
}
function debtFeeLab(label) {
  if (!label) return '';
  if (currentLang === 'ko' && typeof financeUiText === 'function') return financeUiText(label);
  if (currentLang !== 'en') return String(label);
  const m = {
    "Phí điện":"Electricity fee","Phí điện theo giá cũ":"Electricity fee (old rate)",
    "Phí nước":"Water fee","Phí nước 2026":"Water fee 2026",
    "Phí quản lý":"Management fee","Phí Quản Lý Căn Hộ":"Apartment management fee",
    "Phí Quản lý":"Management fee","Phí QL":"Management fee",
    "Phí thu gom rác sinh hoạt":"Domestic waste collection fee","Phí thu gom rác":"Waste collection fee",
    "Phí xe":"Vehicle / parking fee","Gửi xe":"Parking fee",
    "Phí xe ô tô theo quý":"Quarterly car parking fee","Quản Lý Ô Đậu Xe":"Car parking management",
    "Phí Quản Lý Vệ sinh Ô đậu Xe Hơi":"Car parking sanitation fee",
    "Phí Quản Lý Vệ Sinh Ô Đậu Xe Hơi":"Car parking sanitation fee",
    "Phí vệ sinh":"Sanitation fee","Phí gửi xe":"Parking fee",
    "TỔNG":"TOTAL","Tổng cộng":"Grand total","Còn phải thu":"Outstanding",
    "Tháng thông báo phí":"Fee notice month","Phải thu":"Receivable","Đã thu":"Collected"
  };
  if (m[label]) return m[label];
  const str = String(label);
  const keys = Object.keys(m).sort(function (a, b) { return b.length - a.length; });
  for (let i = 0; i < keys.length; i++) {
    const k = keys[i];
    if (k.length >= 4 && str.indexOf(k) === 0) return m[k] + str.slice(k.length);
  }
  return str;
}

function debtAgingLab(b) {
  if (!b) return '';
  const map = { m1: 'debt_aging_1', m2_3: 'debt_aging_4', m4: 'debt_aging_over' };
  return map[b.key] ? t(map[b.key]) : (b.label || '');
}

function debtReasonLab(r) {
  if (!r) return '';
  if (currentLang === 'ko' && typeof financeUiText === 'function') return financeUiText(r);
  if (currentLang !== 'en') return r;
  const m = { 'Nóng + kéo dài': 'Hot + long-standing', 'Nợ kéo dài': 'Long-standing debt', 'Căn nóng': 'Hot unit' };
  return m[r] || r;
}

function debtLongLab(b) {
  if (!b) return { label: '', hint: '' };
  const map = { lt12: 'debt_long_under1', under1y: 'debt_long_under1', y13_24: 'debt_long_1to2', gt24: 'debt_long_over2' };
  const hintMap = { lt12: 'debt_long_hint1', under1y: 'debt_long_hint1', y13_24: 'debt_long_hint2', gt24: 'debt_long_hint3' };
  let label = b.label || '';
  let hint = b.hint || '';
  if (b.key === 'all' || label === 'Tất cả') {
    label = t('debt_all');
  } else if (map[b.key]) {
    label = t(map[b.key]);
    if (hintMap[b.key]) hint = t(hintMap[b.key]);
  } else if (currentLang !== 'vi') {
    label = String(label)
      .replace(/(\d+)\s*tháng/gi, '$1 ' + t('debt_months_word'))
      .replace(/tháng/gi, t('debt_months_word'));
    hint = String(hint)
      .replace(/(\d+)\s*tháng/gi, '$1 ' + t('debt_months_word'))
      .replace(/tháng/gi, t('debt_months_word'));
  }
  return { label: label, hint: hint };
}

function setI18nElText(el, text) {
  if (!el) return;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') {
    if (el.type === 'button' || el.type === 'submit') el.value = text;
    else el.placeholder = text;
    return;
  }
  if (el.tagName === 'OPTION') {
    el.textContent = text;
    return;
  }
  const nodes = Array.from(el.childNodes);
  const textNodes = nodes.filter(n => n.nodeType === 3 && n.nodeValue.trim());
  if (textNodes.length === 1 && nodes.some(n => n.nodeType === 1)) {
    textNodes[0].nodeValue = (textNodes[0].nodeValue.match(/^\s*/) || [''])[0] + text + (textNodes[0].nodeValue.match(/\s*$/) || [''])[0];
    return;
  }
  if (textNodes.length && !nodes.some(n => n.nodeType === 1)) {
    el.textContent = text;
    return;
  }
  el.textContent = text;
}

function toggleLanguage() {
  setLanguage(['vi','en','ko'][(['vi','en','ko'].indexOf(currentLang)+1)%3]);
}

function applyLanguage() {
  const d = i18n[currentLang] || i18n.vi;
  document.documentElement.lang = currentLang;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (d[k] != null) setI18nElText(el, d[k]);
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
    const k = el.getAttribute('data-i18n-placeholder');
    if (d[k] != null) el.placeholder = d[k];
  });
  document.querySelectorAll('[data-i18n-title]').forEach(el => {
    const k = el.getAttribute('data-i18n-title');
    if (d[k] != null) el.title = d[k];
  });

  const tabMap = {
    'tab-plans': 'menu_plans',
    'tab-actuals': 'menu_actuals',
    'tab-dashboard': 'menu_dashboard',
    'tab-variance': 'menu_variance',
    'tab-monthly': 'menu_monthly',
    'tab-operations': 'menu_operations',
    'tab-debt': 'menu_debt',
    'tab-audit': 'menu_audit',
    'tab-admin': 'menu_admin'
  };
  const activeEl = document.querySelector('.tab-content:not(.hidden)');
  const ht = document.getElementById('header-title');
  if (ht && activeEl && tabMap[activeEl.id]) {
    ht.setAttribute('data-i18n', tabMap[activeEl.id]);
    ht.textContent = t(tabMap[activeEl.id]);
  }

  ['vi','en','ko'].forEach(function (lang) {
    const button = document.getElementById('lang-' + lang);
    if (!button) return;
    const selected = currentLang === lang;
    ['bg-white','text-slate-800','shadow-sm'].forEach(c => button.classList.toggle(c, selected));
    button.classList.toggle('text-slate-400', !selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  if (activeTab === 'tab-operations' && typeof renderOperationsReport === 'function') renderOperationsReport();

  try {
    if (typeof activeTab !== 'undefined' && activeTab === 'tab-debt' && typeof renderDebtDashboard === 'function' && ((typeof debtOverview_ !== 'undefined' && debtOverview_) || (typeof debtRowsData !== 'undefined' && debtRowsData && debtRowsData.length))) {
      renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    }
  } catch (e) { /* ignore */ }
}

document.addEventListener('DOMContentLoaded', () => {
  applyRememberedLogin_();
  setTimeout(function () {
    var hubLang = (currentLang === "en" || currentLang === "ko") ? hubEnsureFinancePart("korean") : Promise.resolve();
    hubLang.then(function () { applyLanguage(); }).catch(function () { applyLanguage(); });
  }, 100);
});


var hubFinanceParts = {"reports":["/m3/assets/83754c09322b8d1f.js?v=159"],"monthly":["/m3/assets/547bcdefdf4a4e17.js"],"audit":["/m3/assets/805f61f725de6064.js"],"admin":["/m3/assets/e34eebb76e9d8fc9.js"],"debt":["/m3/assets/e0059c9bf6372039.js"],"korean":["/m3/assets/5f8db618ceb58878.js"],"operations":["/m3/assets/830a62e6824be2c6.js?v=147","/m3/assets/be649ea6d402d710.js"]};
function hubEnsureFinancePart(name) {
  var list = hubFinanceParts[name] || [];
  if (!list.length) return Promise.resolve();
  if (!window.__hubFinancePart) window.__hubFinancePart = {};
  if (window.__hubFinancePart[name]) return window.__hubFinancePart[name];
  window.__hubFinancePart[name] = list.reduce(function (chain, url) {
    return chain.then(function () {
      return new Promise(function (resolve, reject) {
        var script = document.createElement("script");
        script.src = url;
        script.onload = function () { resolve(); };
        script.onerror = function () { reject(new Error("Không tải được phần trang")); };
        document.head.appendChild(script);
      });
    });
  }, Promise.resolve()).catch(function (error) {
    window.__hubFinancePart[name] = null;
    throw error;
  });
  return window.__hubFinancePart[name];
}
function hubStubFinance(part, name) {
  var stub = function () {
    var args = arguments;
    var self = this;
    return hubEnsureFinancePart(part).then(function () {
      var real = window[name];
      if (real === stub) throw new Error("Chưa tải được phần trang");
      return real.apply(self, args);
    });
  };
  window[name] = stub;
}
hubStubFinance("reports", "getVarianceItemsForView");
hubStubFinance("reports", "renderVariance");
hubStubFinance("reports", "initCharts");
hubStubFinance("reports", "excelApplyRowStyle");
hubStubFinance("reports", "excelSetRowValues");
hubStubFinance("reports", "excelDownloadWorkbook");
hubStubFinance("reports", "buildMonthlyExcelWorkbook");
hubStubFinance("reports", "buildVarianceExcelWorkbook");
hubStubFinance("reports", "buildTableReportWorkbook");
hubStubFinance("reports", "exportBudgetReport");
hubStubFinance("reports", "exportActualsReport");
hubStubFinance("reports", "exportVarianceReport");
hubStubFinance("reports", "exportMultiYearVariance");
hubStubFinance("reports", "exportFastReconciliation");
hubStubFinance("reports", "exportDashboardPDF");
hubStubFinance("monthly", "debouncedRenderMonthly");
hubStubFinance("monthly", "initMonthlyTableDelegation");
hubStubFinance("monthly", "buildMonthlyTheadHtml");
hubStubFinance("monthly", "setMonthlyView");
hubStubFinance("monthly", "buildMonthlyCache");
hubStubFinance("monthly", "computeMonthlyPlanValues");
hubStubFinance("monthly", "monthlyCellsFromValues");
hubStubFinance("monthly", "monthlyPlanRowHtml");
hubStubFinance("monthly", "monthlyGroupParentHtml");
hubStubFinance("monthly", "getMonthlyPlansForView");
hubStubFinance("monthly", "renderMonthlyDetail");
hubStubFinance("monthly", "fmtC");
hubStubFinance("monthly", "exportMonthlyExcel");
hubStubFinance("audit", "fetchAuditLog");
hubStubFinance("audit", "renderAuditLog");
hubStubFinance("admin", "fetchUsers");
hubStubFinance("admin", "renderUsers");
hubStubFinance("admin", "fetchDebtMailConfig");
hubStubFinance("admin", "fillDebtMailProjectSelect_");
hubStubFinance("admin", "renderDebtMailTable");
hubStubFinance("admin", "saveDebtMailRow");
hubStubFinance("admin", "deleteDebtMailRow");
hubStubFinance("admin", "renderUserPermCodes_");
hubStubFinance("admin", "collectUserPermCodes_");
hubStubFinance("admin", "applyRoleDefaultCodes_");
hubStubFinance("admin", "openUserModal");
hubStubFinance("admin", "closeUserModal");
hubStubFinance("admin", "submitUser");
hubStubFinance("admin", "runVerifyDebtPermissions");
hubStubFinance("admin", "runSeedDebtViewerAccounts");
hubStubFinance("admin", "deleteUser");
hubStubFinance("debt", "formatDebtMoney");
hubStubFinance("debt", "debtCanonicalAptKey");
hubStubFinance("debt", "debtSortPeriods");
hubStubFinance("debt", "debtPeriodSortKey");
hubStubFinance("debt", "formatDebtMonthLabel");
hubStubFinance("debt", "debtCalendarYearMonths");
hubStubFinance("debt", "debtAptMonthColumns");
hubStubFinance("debt", "debtScrollMatrixToEnd");
hubStubFinance("debt", "parseFeesJson");
hubStubFinance("debt", "feesOfRow");
hubStubFinance("debt", "hydrateDebtRows_");
hubStubFinance("debt", "debtHeatColor");
hubStubFinance("debt", "debtPeriodYear");
hubStubFinance("debt", "getDebtFilterState");
hubStubFinance("debt", "onDebtFilterChange");
hubStubFinance("debt", "resetDebtFilters");
hubStubFinance("debt", "setDebtFeeFilter");
hubStubFinance("debt", "updateDebtFeeDropdown");
hubStubFinance("debt", "syncDebtActiveDbFromUi");
hubStubFinance("debt", "requestedDebtYear_");
hubStubFinance("debt", "applyDebtFetchResult_");
hubStubFinance("debt", "fetchDebtData");
hubStubFinance("debt", "renderDebtDbProjectDropdown");
hubStubFinance("debt", "refreshDebtDbProjectsAndLoad");
hubStubFinance("debt", "onDebtDbProjectChange");
hubStubFinance("debt", "refreshDebtFromDb");
hubStubFinance("debt", "refreshDebtSourcesAndLoad");
hubStubFinance("debt", "onDebtSourceChange");
hubStubFinance("debt", "closeDebtImportModal");
hubStubFinance("debt", "debtClientCurrentFeeMonth");
hubStubFinance("debt", "debtRecordMatchesCurrentMonth");
hubStubFinance("debt", "importDebtAsOfExcel");
hubStubFinance("debt", "closePmsDebtPullModal");
hubStubFinance("debt", "openPmsDebtPullModal");
hubStubFinance("debt", "renderPmsDebtPullMappingRows_");
hubStubFinance("debt", "collectPmsDebtPullMappingRows_");
hubStubFinance("debt", "reloadPmsDebtPullMapping");
hubStubFinance("debt", "savePmsDebtPullSecrets");
hubStubFinance("debt", "testPmsDebtPullConnection");
hubStubFinance("debt", "runPmsDebtPull");
hubStubFinance("debt", "runPmsDebtPullAll");
hubStubFinance("debt", "updateDebtYearDropdown");
hubStubFinance("debt", "onDebtYearChange");
hubStubFinance("debt", "updateDebtMonthDropdown");
hubStubFinance("debt", "filterDebtRows");
hubStubFinance("debt", "projectDebtRowsByFee");
hubStubFinance("debt", "debtFeeCatalog");
hubStubFinance("debt", "ensureDebtFeeSlot");
hubStubFinance("debt", "sliceDebtOverview_");
hubStubFinance("debt", "sliceDebtKpi_");
hubStubFinance("debt", "ensureDebtUnits_");
hubStubFinance("debt", "ensureDebtUnitDetail_");
hubStubFinance("debt", "computeDebtAnalytics");
hubStubFinance("debt", "computeDebtDepthInsights");
hubStubFinance("debt", "buildDebtWatchlist");
hubStubFinance("debt", "computeDebtYoY");
hubStubFinance("debt", "buildDebtLongBuckets");
hubStubFinance("debt", "debtLongFindNode_");
hubStubFinance("debt", "renderDebtFeeProgress");
hubStubFinance("debt", "renderDebtBreakBars");
hubStubFinance("debt", "renderDebtTotalBreakdown");
hubStubFinance("debt", "renderDebtAgingCards");
hubStubFinance("debt", "renderDebtHotList");
hubStubFinance("debt", "setDebtLongTier1");
hubStubFinance("debt", "setDebtLongTier2");
hubStubFinance("debt", "setDebtLongTier3");
hubStubFinance("debt", "setDebtLongTab");
hubStubFinance("debt", "toggleDebtLongExpand");
hubStubFinance("debt", "debtLongPillHtml_");
hubStubFinance("debt", "debtLongBindTabs_");
hubStubFinance("debt", "renderDebtLongDebtTable");
hubStubFinance("debt", "renderDebtFeeMonthMatrix");
hubStubFinance("debt", "debtAggregateFeeRows_");
hubStubFinance("debt", "renderDebtLongFeeSide");
hubStubFinance("debt", "debtHeatValue");
hubStubFinance("debt", "renderDebtHeatmapMatrix");
hubStubFinance("debt", "renderDebtAptTable");
hubStubFinance("debt", "toggleDebtAptExpand");
hubStubFinance("debt", "openDebtDrawer");
hubStubFinance("debt", "setDebtDrawerMonth");
hubStubFinance("debt", "renderDebtDrawerFees");
hubStubFinance("debt", "closeDebtDrawer");
hubStubFinance("debt", "fmtDelta");
hubStubFinance("debt", "renderDebtYoYStrip");
hubStubFinance("debt", "renderDebtWatchlist");
hubStubFinance("debt", "renderDebtPrintSummary");
hubStubFinance("debt", "debtTimeZoom");
hubStubFinance("debt", "cloneDebtZoom");
hubStubFinance("debt", "mountDebtExpandButtons");
hubStubFinance("debt", "resizeDebtCharts");
hubStubFinance("debt", "switchDebtView");
hubStubFinance("debt", "formatDebtSheetMoney_");
hubStubFinance("debt", "formatDebtRatePct_");
hubStubFinance("debt", "debtRateTone_");
hubStubFinance("debt", "debtRateTh_");
hubStubFinance("debt", "debtRateMoneyTd_");
hubStubFinance("debt", "debtRatePctTd_");
hubStubFinance("debt", "buildDebtMonthRateRows_");
hubStubFinance("debt", "renderDebtMonthRateTable");
hubStubFinance("debt", "renderDebtFeeTrendTable");
hubStubFinance("debt", "openDebtMonthAptDrill");
hubStubFinance("debt", "safeDebtSetOption");
hubStubFinance("debt", "closeDebtChartExpand");
hubStubFinance("debt", "openDebtChartExpand");
hubStubFinance("debt", "renderDebtDashboard");
hubStubFinance("debt", "debtExcelStamp_");
hubStubFinance("debt", "debtExcelFilterMetaRows_");
hubStubFinance("debt", "debtExcelNewWb_");
hubStubFinance("debt", "debtExcelAddMetaSheet_");
hubStubFinance("debt", "debtExcelStyleHeader_");
hubStubFinance("debt", "debtExcelWriteHeaderRow_");
hubStubFinance("debt", "debtExcelNumCell_");
hubStubFinance("debt", "debtExcelAddDetailSheet_");
hubStubFinance("debt", "debtExcelAddFeePivot_");
hubStubFinance("debt", "debtExcelAddAptFeeMatrix_");
hubStubFinance("debt", "debtExcelAddMonthHist_");
hubStubFinance("debt", "debtExcelMonthDotLabel_");
hubStubFinance("debt", "debtExcelAddHierarchicalLongDetail_");
hubStubFinance("debt", "debtExcelAddLongFlatDetail_");
hubStubFinance("debt", "debtGetFilteredApts_");
hubStubFinance("debt", "downloadDebtTableExcel");
hubStubFinance("debt", "debtDlLong_");
hubStubFinance("debt", "debtDlLongFee_");
hubStubFinance("debt", "debtDlApts_");
hubStubFinance("debt", "debtDlWatch_");
hubStubFinance("debt", "debtDlFeeTrend_");
hubStubFinance("debt", "debtDlAging_");
hubStubFinance("debt", "debtDlMonthRate_");
hubStubFinance("debt", "exportDebtExcelPack");
hubStubFinance("debt", "exportDebtReportHtml");
hubStubFinance("korean", "setLanguage");
hubStubFinance("korean", "financeDynamicPhrase");
hubStubFinance("korean", "financePhraseMap");
hubStubFinance("korean", "financeUiText");
hubStubFinance("korean", "translateFinanceUi");
hubStubFinance("operations", "opsEffectiveMapping");
hubStubFinance("operations", "opsColumn");
hubStubFinance("operations", "opsAddress");
hubStubFinance("operations", "opsMonth");
hubStubFinance("operations", "opsCodeMatches");
hubStubFinance("operations", "opsFinite");
hubStubFinance("operations", "opsFeeKey");
hubStubFinance("operations", "opsDefaultRevenueRow");
hubStubFinance("operations", "opsYtdCount");
hubStubFinance("operations", "opsPeriod");
hubStubFinance("operations", "opsSetPeriod");
hubStubFinance("operations", "opsPaintMappingBoard");
hubStubFinance("operations", "opsAdaptPeriodSheets");
hubStubFinance("operations", "opsBuildModel");
hubStubFinance("operations", "opsText");
hubStubFinance("operations", "opsConfigKey");
hubStubFinance("operations", "opsReadConfigForKey");
hubStubFinance("operations", "opsReadConfig");
hubStubFinance("operations", "opsLocalConfig");
hubStubFinance("operations", "opsSaveConfig");
hubStubFinance("operations", "opsConflictLine");
hubStubFinance("operations", "opsShowConfigConflict");
hubStubFinance("operations", "opsResolveConfigConflict");
hubStubFinance("operations", "opsLoadConfig");
hubStubFinance("operations", "opsRenderShell");
hubStubFinance("operations", "renderOperationsReport");
hubStubFinance("operations", "opsChangeYear");
hubStubFinance("operations", "opsChangePeriod");
hubStubFinance("operations", "opsSaveMapping");
hubStubFinance("operations", "loadOperationsReport");
hubStubFinance("operations", "opsRebuild");
hubStubFinance("operations", "opsSelectPage");
hubStubFinance("operations", "opsMoveDebtPage");
hubStubFinance("operations", "opsDisplay");
hubStubFinance("operations", "opsRenderPage");
hubStubFinance("operations", "opsCreateExport");
hubStubFinance("operations", "exportOperationsReport");
