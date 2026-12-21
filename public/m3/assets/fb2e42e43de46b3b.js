// ========== DEBT / CÔNG NỢ THEO THỜI ĐIỂM ==========
let debtRowsData = [];
let debtAnalyticsCache = null;
let debtSelectedApt = null;
let debtDrawerMonth = '';
let debtExpandedApts = {};
let debtExpandedLong = {};
let debtLongL1 = 'lt12';
let debtLongL2 = 'all';
let debtLongL3 = 'all';
/** @deprecated alias — giữ tương thích chỗ cũ */
let debtLongTab = 'lt12';

/** Migrate legacy key spreadsheetId::sheetName → spreadsheetId only */
(function migrateDebtDbKeyStorage_() {
  const raw = localStorage.getItem('demoPropertyDebtDbKey') || '';
  const i = raw.indexOf('::');
  if (i >= 0) {
    const sid = raw.slice(0, i);
    localStorage.setItem('demoPropertyDebtDbKey', sid);
  }
})();
let debtActiveDbKey = localStorage.getItem('demoPropertyDebtDbKey') || '';
let debtActiveProjectLabel = localStorage.getItem('demoPropertyDebtDbLabel') || '';
let debtLoadedYearScope_ = '';
let debtKnownYears_ = [];
let debtFeeCatalogMemo_ = null;
let debtFetchWatchdog_ = 0;
let debtOverview_ = null;
let debtChartFeeCol = null;
let debtChartFeePie = null;
let debtChartMonths = null;
let debtChartFeeLine = null;
let debtChartTop = null;
let debtChartAging = null;
let debtChartRate = null;

const DEBT_CHART_COLORS = ['#4f46e5', '#0ea5e9', '#f59e0b', '#10b981', '#e11d48', '#3d6cb5', '#14b8a6', '#f97316'];
const DEBT_METRIC_COLORS = { rec: '#6366f1', col: '#10b981', rem: '#f43f5e' };

function formatDebtMoney(n) {
  if (n == null || n === '') return 'chưa có';
  return formatR(Number(n) || 0);
}

/** Unique apt key: merge "01-1.01.31" + "1.01.31" into one căn */
function debtCanonicalAptKey(code, name) {
  code = String(code || '').trim();
  name = String(name || '').trim();
  if (name && /^\d+\.\d+(\.\d+)?$/.test(name)) return name.toLowerCase();
  if (code) {
    const m = code.match(/(\d+\.\d+(?:\.\d+)?)\s*$/);
    if (m) return m[1].toLowerCase();
    return code.toLowerCase();
  }
  return name.toLowerCase();
}

function debtSortPeriods(arr) {
  return arr.slice().sort(function (a, b) {
    const ta = debtPeriodSortKey(a);
    const tb = debtPeriodSortKey(b);
    return ta - tb;
  });
}

function debtPeriodSortKey(raw) {
  const s = String(raw || '').trim();
  // YYYY-MM-DD or YYYY-MM
  let m = s.match(/^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?/);
  if (m) return Number(m[1]) * 100 + Number(m[2]);
  // MM/YYYY
  m = s.match(/^(\d{1,2})\s*[\/\-]\s*(\d{4})$/);
  if (m) return Number(m[2]) * 100 + Number(m[1]);
  // YYYY/MM
  m = s.match(/^(\d{4})\s*[\/\-]\s*(\d{1,2})/);
  if (m) return Number(m[1]) * 100 + Number(m[2]);
  return 0;
}

function formatDebtMonthLabel(raw) {
  const s = String(raw || '').trim();
  let m = s.match(/^(\d{4})-(\d{1,2})/);
  if (m) return String(m[2]).padStart(2, '0') + '/' + m[1];
  m = s.match(/^(\d{1,2})\s*[\/\-]\s*(\d{4})$/);
  if (m) return String(m[1]).padStart(2, '0') + '/' + m[2];
  return s;
}

/** 12 tháng trong năm chính của dữ liệu (dùng cho bucket / tóm tắt) */
function debtCalendarYearMonths(monthsAsc) {
  const list = monthsAsc || [];
  let year = new Date().getFullYear();
  let sample = '';
  if (list.length) {
    const mid = list[Math.floor(list.length / 2)] || list[list.length - 1];
    sample = String(mid);
    const ym = sample.match(/^(\d{4})/);
    const my = sample.match(/(\d{4})$/);
    if (ym) year = Number(ym[1]);
    else if (my) year = Number(my[1]);
  }
  const byKey = {};
  list.forEach(function (m) { byKey[debtPeriodSortKey(m)] = m; });
  const out = [];
  for (let mo = 1; mo <= 12; mo++) {
    const key = year * 100 + mo;
    if (byKey[key]) out.push(byKey[key]);
    else if (/^\d{4}-\d{1,2}/.test(sample)) {
      out.push(year + '-' + String(mo).padStart(2, '0') + '-01');
    } else {
      out.push(String(mo).padStart(2, '0') + '/' + year);
    }
  }
  return out;
}

/** Toàn bộ tháng trên timeline (mọi năm) — đủ để kéo ngang xem tháng trước */
function debtAptMonthColumns(apt, fallbackMonths) {
  // Ưu tiên full timeline dữ liệu đang lọc (monthsAsc) để cuộn xem lịch sử
  if (fallbackMonths && fallbackMonths.length) {
    return debtSortPeriods(fallbackMonths.slice());
  }
  const set = {};
  const feeMap = (apt && apt.feeMonthRem) || {};
  Object.keys(feeMap).forEach(function (g) {
    Object.keys(feeMap[g] || {}).forEach(function (m) {
      if ((Number(feeMap[g][m]) || 0) > 0) set[m] = 1;
    });
  });
  Object.keys((apt && apt.months) || {}).forEach(function (m) {
    if ((Number(apt.months[m]) || 0) > 0) set[m] = 1;
  });
  return debtSortPeriods(Object.keys(set));
}

function debtScrollMatrixToEnd(root) {
  requestAnimationFrame(function () {
    (root || document).querySelectorAll('.debt-long-matrix-wrap').forEach(function (wrap) {
      try { wrap.scrollLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth); } catch (e) {}
    });
  });
}

function parseFeesJson(raw) {
  if (!raw) return {};
  if (typeof raw === 'object') return raw;
  try { return JSON.parse(raw); } catch (e) { return {}; }
}

function feesOfRow(r) {
  if (!r) return {};
  if (r._fees) return r._fees;
  r._fees = parseFeesJson(r.FeesJson);
  return r._fees;
}

function hydrateDebtRows_(res) {
  const raw = (res && res.rows) || [];
  if (res && res.packed && raw.length && Array.isArray(raw[0])) {
    const cols = res.cols || ['ApartmentCode', 'ApartmentName', 'FeeMonth', 'Receivable', 'Collected', 'RemainingDebt', 'FeesJson'];
    return raw.map(function (a) {
      const o = {};
      for (let i = 0; i < cols.length; i++) o[cols[i]] = a[i];
      if (o.FeesJson && typeof o.FeesJson === 'object') o._fees = o.FeesJson;
      return o;
    });
  }
  raw.forEach(function (r) {
    if (r && r.FeesJson && typeof r.FeesJson === 'object') r._fees = r.FeesJson;
  });
  return raw;
}

function debtHeatColor(pct) {
  if (pct <= 0) return '#f4f6fb';
  const stops = ['#e7eef8', '#d3e0f1', '#c5d2e4', '#8aa4c8', '#3d6cb5', '#0a62f5'];
  return stops[Math.min(stops.length - 1, Math.floor(pct * stops.length))];
}

function debtPeriodYear(raw) {
  const k = debtPeriodSortKey(raw);
  return k ? Math.floor(k / 100) : 0;
}

function getDebtFilterState() {
  return {
    year: document.getElementById('debt-year-filter')?.value || '',
    month: document.getElementById('debt-month-filter')?.value || '',
    fee: document.getElementById('debt-fee-filter')?.value || '',
    onlyDebt: !!(document.getElementById('debt-only-debt')?.checked),
    hideZero: !!(document.getElementById('debt-hide-zero')?.checked),
    search: (document.getElementById('debt-global-search')?.value || '').toLowerCase().trim()
  };
}

function onDebtFilterChange() {
  try {
    var month = (document.getElementById('debt-month-filter') || {}).value || '';
    parent.postMessage({ type: 'ap:debt-month', project: window.__hubProject || '', month: month, fee: (document.getElementById('debt-fee-filter') || {}).value || '' }, window.location.origin);
  } catch (e) {}
  renderDebtDashboard();
  if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
  if (typeof refreshDebtLockButton === 'function') refreshDebtLockButton();
  var feeNow = (document.getElementById('debt-fee-filter') || {}).value || '';
  if ((month || feeNow) && debtOverview_ && !Array.isArray(debtOverview_.aptList)) ensureDebtUnits_();
}

function resetDebtFilters() {
  const y = document.getElementById('debt-year-filter');
  const m = document.getElementById('debt-month-filter');
  const f = document.getElementById('debt-fee-filter');
  const s = document.getElementById('debt-global-search');
  const d = document.getElementById('debt-only-debt');
  const z = document.getElementById('debt-hide-zero');
  if (y) y.value = '';
  if (m) m.value = '';
  if (f) f.value = '';
  if (s) s.value = '';
  if (d) d.checked = false;
  if (z) z.checked = true;
  updateDebtMonthDropdown();
  renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
}

function setDebtFeeFilter(group) {
  const f = document.getElementById('debt-fee-filter');
  if (!f) return;
  f.value = group || '';
  renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
}

function updateDebtFeeDropdown() {
  const sel = document.getElementById('debt-fee-filter');
  if (!sel) return;
  const current = sel.value;
  sel.innerHTML = '<option value="">' + t('debt_all_fees') + '</option>' +
    debtFeeCatalog().map(function (c) {
      return '<option value="' + c.group + '">' + debtFeeLab(c.label) + '</option>';
    }).join('');
  if (debtFeeCatalog().some(function (c) { return c.group === current; })) sel.value = current;
}

/** Đồng bộ state từ dropdown đang chọn (tránh Refresh vẫn dùng DB cũ). */
function syncDebtActiveDbFromUi() {
  if (window.parent !== window && window.__hubProject) {
    var keys = {sunrise:"hub-debt-sunrise-00000001",lakeview:"hub-debt-lakeview-0000001",central:"hub-debt-central-plaza-00001",harbor:"hub-debt-harbor-haiphong-001",maplecourt:"hub-debt-maplecourt-0000001",greenhome:"hub-debt-greenhome-000001"};
    var key = keys[window.__hubProject] || "";
    var select = document.getElementById("debt-project-filter");
    if (select) select.value = key;
    debtActiveDbKey = key;
    var project = (debtDbProjects || []).find(function(item) { return item.id === key; });
    debtActiveProjectLabel = project ? (project.label || project.name || "") : "";
    return key;
  }
  const sel = document.getElementById('debt-project-filter');
  if (!sel) return debtActiveDbKey;
  const v = String(sel.value || '').trim();
  debtActiveDbKey = v;
  let label = '';
  const hit = (debtDbProjects || []).find(function (p) { return p.id === v; });
  if (hit && hit.label) {
    label = hit.label;
  } else if (sel.selectedIndex >= 0 && sel.options[sel.selectedIndex]) {
    label = String(sel.options[sel.selectedIndex].text || '').trim();
    if (label === t('debt_db_ph') || label === 'Chọn Database…' || label.indexOf('Chưa có') === 0 || label.indexOf('No Database') === 0) label = '';
  }
  debtActiveProjectLabel = label;
  try {
    localStorage.setItem('demoPropertyDebtDbKey', debtActiveDbKey);
    localStorage.setItem('demoPropertyDebtDbLabel', debtActiveProjectLabel);
  } catch (e) { /* ignore */ }
  return debtActiveDbKey;
}

let debtFetchSeq = 0;
let debtUnitsEpoch_ = 0;
let debtUnitsLoading_ = false;

function requestedDebtYear_() {
  const sel = document.getElementById('debt-year-filter');
  if (sel && String(sel.value || '').trim() !== '') return String(sel.value).trim();
  if (debtLoadedYearScope_ === 'all') return '';
  return String(new Date().getFullYear());
}

function applyDebtFetchResult_(res, reqKey, forceToast) {
  debtUnitsEpoch_ += 1;
  debtUnitsLoading_ = false;
  debtFeeCatalogMemo_ = null;
  debtAnalyticsCache = null;
  if (res && res.overview) {
    debtOverview_ = res;
    debtRowsData = [];
  } else {
    debtOverview_ = null;
    debtRowsData = hydrateDebtRows_(res);
  }
  debtActiveDbKey = reqKey;
  const hit = (debtDbProjects || []).find(function (p) { return p.id === reqKey; });
  if (hit && hit.label) {
    debtActiveProjectLabel = hit.label;
  } else if (res.meta && res.meta.name) {
    debtActiveProjectLabel = res.meta.name;
  }
  const years = (res.meta && res.meta.years) || [];
  debtKnownYears_ = years.slice();
  debtLoadedYearScope_ = res.meta && res.meta.year != null ? String(res.meta.year) : '';
  try {
    localStorage.setItem('demoPropertyDebtDbKey', debtActiveDbKey);
    localStorage.setItem('demoPropertyDebtDbLabel', debtActiveProjectLabel);
  } catch (e) { /* ignore */ }
  const sel = document.getElementById('debt-project-filter');
  if (sel && reqKey) sel.value = reqKey;
  updateDebtYearDropdown(debtLoadedYearScope_ === 'all' ? '' : debtLoadedYearScope_);
  updateDebtMonthDropdown();
  if (forceToast) setLoadingProgress(92, 'Đang dựng báo cáo…', debtActiveProjectLabel || '');
  renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
  if (debtActiveView === 'units') ensureDebtUnits_();
  if (forceToast) {
    hideLoading();
    const nApts = (debtOverview_ && debtOverview_.aptCount) || (debtAnalyticsCache && debtAnalyticsCache.aptCount) || 0;
    const y = debtLoadedYearScope_ === 'all' ? 'mọi năm' : ('năm ' + debtLoadedYearScope_);
    const via = res && res.cached ? ' (cache)' : '';
    showToast('Đã tải chart · ' + nApts + ' căn · ' + y + via + ' · ' + (debtActiveProjectLabel || 'Database'), 'success');
  }
}

function fetchDebtData(forceToast) {
  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    if (forceToast) showToast('Chỉ chạy trên Web App Apps Script', 'error');
    return;
  }
  syncDebtActiveDbFromUi();
  if (!debtActiveDbKey) {
    debtRowsData = [];
    debtOverview_ = null;
    debtFeeCatalogMemo_ = null;
    renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    if (forceToast) showToast('Chọn Database trước', 'error');
    return;
  }
  const reqKey = debtActiveDbKey;
  const reqLabel = debtActiveProjectLabel || 'Drive';
  const year = requestedDebtYear_();
  var debtLoadingLine = document.getElementById('debt-hero-subtitle');
  if (debtLoadingLine && !debtOverview_) debtLoadingLine.textContent = 'Đang tải công nợ…';
  const seq = ++debtFetchSeq;
  if (debtFetchWatchdog_) {
    clearTimeout(debtFetchWatchdog_);
    debtFetchWatchdog_ = 0;
  }
  if (forceToast) {
    showLoading('Đang tải công nợ…', reqLabel + (year ? (' · ' + year) : ' · mọi năm'));
    setLoadingProgress(18, 'Đang đọc database dự án…', reqLabel);
    debtFetchWatchdog_ = setTimeout(function () {
      if (seq !== debtFetchSeq) return;
      hideLoading();
      showToast('Tải công nợ quá lâu hoặc file quá nặng. Thử chọn 1 năm cụ thể, rồi Refresh.', 'error');
    }, 55000);
  }
  const opts = {
    dbKey: reqKey,
    user: currentUser || '',
    overview: true,
    year: year ? year : 'all'
  };
  const finish = function () {
    if (debtFetchWatchdog_) {
      clearTimeout(debtFetchWatchdog_);
      debtFetchWatchdog_ = 0;
    }
  };
  google.script.run
    .withSuccessHandler(function (res) {
      if (seq !== debtFetchSeq) return;
      finish();
      if (!res || !res.success) {
        if (forceToast) hideLoading();
        if (forceToast) showToast((res && res.error) || 'Không tải được công nợ', 'error');
        return;
      }
      try {
        applyDebtFetchResult_(res, reqKey, forceToast);
      } catch (eRender) {
        if (forceToast) hideLoading();
        showToast('Lỗi dựng báo cáo công nợ: ' + (eRender && eRender.message ? eRender.message : eRender), 'error');
      }
    })
    .withFailureHandler(function (err) {
      if (seq !== debtFetchSeq) return;
      finish();
      if (forceToast) hideLoading();
      showToast('Lỗi server công nợ: ' + (err && err.message ? err.message : err), 'error');
    })
    .getDebtData(opts);
}

function renderDebtDbProjectDropdown() {
  const sel = document.getElementById('debt-project-filter');
  if (!sel) return;
  const list = debtDbProjects || [];
  const lock = currentRole === 'Debt Viewer';
  sel.disabled = lock;
  sel.title = lock ? 'Chỉ xem công nợ dự án được gán' : '';
  if (!list.length) {
    sel.innerHTML = '<option value="">' + (currentLang==='en' ? '— No Database in folder —' : '— Chưa có Database trong folder —') + '</option>';
    return;
  }
  sel.innerHTML = (lock ? '' : ('<option value="">' + t('debt_db_ph') + '</option>')) + list.map(function (p) {
    const label = canonicalProjectLabel(p.label || p.name || p.fileName);
    return '<option value="' + esc(p.id) + '">' + esc(label) + '</option>';
  }).join('');
  if (lock && list.length === 1) sel.value = list[0].id;
  else if (debtActiveDbKey) sel.value = debtActiveDbKey;
}

function refreshDebtDbProjectsAndLoad() {
  if (typeof google === 'undefined' || !google.script || !google.script.run) return;
  google.script.run
    .withSuccessHandler(function (res) {
      if (res && res.success) window.__hubDebtProjectsReady = true;
      if (!res || !res.success) {
        debtDbProjects = [];
        renderDebtDbProjectDropdown();
        showToast((res && res.error) || 'Không đọc được folder database', 'error');
        return;
      }
      debtDbProjects = res.projects || [];
      renderDebtDbProjectDropdown();
      populateProjectFilter();
      // Migrate legacy spreadsheetId::sheetName nếu còn trong bộ nhớ
      if (debtActiveDbKey && debtActiveDbKey.indexOf('::') >= 0) {
        debtActiveDbKey = debtActiveDbKey.split('::')[0];
        localStorage.setItem('demoPropertyDebtDbKey', debtActiveDbKey);
      }
      syncDebtActiveDbFromUi();
      if (debtActiveDbKey && debtDbProjects.some(function (p) { return p.id === debtActiveDbKey; })) {
        const hit = debtDbProjects.find(function (p) { return p.id === debtActiveDbKey; });
        if (hit) {
          debtActiveProjectLabel = hit.label;
          localStorage.setItem('demoPropertyDebtDbLabel', debtActiveProjectLabel);
        }
        if (activeTab === 'tab-debt') fetchDebtData(false);
      } else if (debtDbProjects.length === 1) {
        debtActiveDbKey = debtDbProjects[0].id;
        debtActiveProjectLabel = debtDbProjects[0].label;
        localStorage.setItem('demoPropertyDebtDbKey', debtActiveDbKey);
        localStorage.setItem('demoPropertyDebtDbLabel', debtActiveProjectLabel);
        const sel = document.getElementById('debt-project-filter');
        if (sel) sel.value = debtActiveDbKey;
        if (activeTab === 'tab-debt') fetchDebtData(false);
      } else {
        debtRowsData = [];
        renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
      }
    })
    .withFailureHandler(function (err) {
      const source = (projectCatalog || []).filter(function (p) {
        return isRealDebtSpreadsheetId(p.spreadsheetId || p.id);
      });
      if (currentRole === 'Debt Viewer') {
        const allow = {};
        (userPmsProjectIds || []).forEach(function (id) { allow[String(id).replace(/\D/g, '')] = true; });
        debtDbProjects = source.filter(function (p) {
          return allow[String(p.pmsProjectId || '').replace(/\D/g, '')];
        });
      } else {
        debtDbProjects = source.slice();
      }
      renderDebtDbProjectDropdown();
      populateProjectFilter();
      showToast('Lỗi database: ' + (err && err.message ? err.message : err), 'error');
    })
    .listDebtDbProjects(currentUser || '');
}

function onDebtDbProjectChange() {
  syncDebtActiveDbFromUi();
  if (!linkingProjects) {
    const hit = (debtDbProjects || []).find(function (p) { return p.id === debtActiveDbKey; });
    const header = document.getElementById('project-filter');
    if (header) {
      linkingProjects = true;
      const label = hit ? canonicalProjectLabel(hit.label || hit.name || hit.fileName) : '';
      const opt = label ? [...header.options].find(function (o) {
        return normProject(o.value).toLowerCase() === normProject(label).toLowerCase();
      }) : null;
      header.value = opt ? opt.value : '';
      currentProjectFilter = header.value;
      linkingProjects = false;
    }
  }
  if (!debtActiveDbKey) {
    debtFetchSeq++; // hủy request đang bay
    if (debtFetchWatchdog_) {
      clearTimeout(debtFetchWatchdog_);
      debtFetchWatchdog_ = 0;
    }
    hideLoading();
    debtRowsData = [];
    debtOverview_ = null;
    debtFeeCatalogMemo_ = null;
    renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    return;
  }
  refreshDebtFromDb(true);
}

function refreshDebtFromDb(forceToast) {
  syncDebtActiveDbFromUi();
  if (!debtActiveDbKey) {
    refreshDebtDbProjectsAndLoad();
    if (forceToast) showToast('Chọn Database trước khi refresh', 'error');
    return;
  }
  fetchDebtData(forceToast !== false);
}

/** Legacy aliases — giữ tương thích nếu còn chỗ gọi cũ */
function refreshDebtSourcesAndLoad() { refreshDebtDbProjectsAndLoad(); }
function onDebtSourceChange() { onDebtDbProjectChange(); }

function closeDebtImportModal() {
  document.getElementById('debt-import-modal')?.classList.add('hidden');
}

function debtClientCurrentFeeMonth() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return mm + '/' + d.getFullYear();
}

function debtRecordMatchesCurrentMonth(r) {
  const cur = debtClientCurrentFeeMonth();
  const raw = String((r && r.FeeMonth) || '').trim();
  if (typeof importNormalizePeriod === 'function') {
    return importNormalizePeriod(raw) === importNormalizePeriod(cur);
  }
  const m = raw.match(/(\d{1,2})[\/\-](\d{4})/);
  if (m) return (('0' + m[1]).slice(-2) + '/' + m[2]) === cur;
  return raw === cur;
}

async function importDebtAsOfExcel(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  if (!currentUser) {
    showToast('Vui lòng đăng nhập trước khi import', 'error');
    return;
  }
  if (typeof google === 'undefined' || !google.script || !google.script.run) {
    showToast('Chỉ chạy được trên Web App Apps Script', 'error');
    return;
  }
  if (typeof parseDebtAsOfAoa !== 'function') {
    showToast('Thiếu parser công nợ — F5 lại trang', 'error');
    return;
  }
  if (!debtActiveDbKey) {
    showToast('Chọn Database trước khi cập nhật tháng hiện tại', 'error');
    return;
  }

  const curMonth = debtClientCurrentFeeMonth();
  const DEBT_CHUNK_RECORDS = 900;
  showLoading('Đang đọc file Excel…', file.name + ' · chỉ tháng ' + curMonth);
  try {
    await ensureXLSX();
    const buf = await new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onprogress = function (ev) {
        if (!ev.lengthComputable) return;
        setLoadingProgress(Math.round((ev.loaded / ev.total) * 12), 'Đang đọc file…',
          Math.round((ev.loaded / ev.total) * 100) + '%');
      };
      reader.onload = function (ev) { resolve(ev.target.result); };
      reader.onerror = function () { reject(new Error('Không đọc được file')); };
      reader.readAsArrayBuffer(file);
    });

    setLoadingProgress(14, 'Đang giải nén Excel…', 'SheetJS');
    await yieldToUi();
    const aoa = readExcelAoaFromBuffer(buf);
    if (!aoa || !aoa.length) throw new Error('File Excel trống');

    setLoadingProgress(28, 'Đang chuẩn hóa + lọc tháng ' + curMonth + '…', aoa.length + ' dòng thô');
    await yieldToUi();
    const parsed = parseDebtAsOfAoa(aoa, {});
    if (parsed.errors && parsed.errors.length && !(parsed.mapped && parsed.mapped.length)) {
      throw new Error(parsed.errors.join('; '));
    }
    const allRecords = parsed.mapped || [];
    const records = allRecords.filter(debtRecordMatchesCurrentMonth);
    if (!records.length) {
      throw new Error('Không có dòng tháng ' + curMonth + ' trong file (có ' + allRecords.length + ' dòng tháng khác)');
    }

    const chunks = [];
    for (let i = 0; i < records.length; i += DEBT_CHUNK_RECORDS) {
      chunks.push(records.slice(i, i + DEBT_CHUNK_RECORDS));
    }

    let totalInserted = 0;
    for (let i = 0; i < chunks.length; i++) {
      const pct = 32 + Math.round(((i + 1) / chunks.length) * 60);
      setLoadingProgress(pct, 'Đang ghi vào database «' + (debtActiveProjectLabel || '') + '»…',
        'Phần ' + (i + 1) + '/' + chunks.length + ' · ' + chunks[i].length + ' dòng');
      const res = await runGas('importDebtToDb', chunks[i], currentUser, {
        dbKey: debtActiveDbKey,
        currentDayOnly: true,
        chunkIndex: i,
        chunkTotal: chunks.length
      });
      if (!res || !res.success) {
        throw new Error((res && res.error) || ('Lỗi ghi phần ' + (i + 1)));
      }
      totalInserted += Number(res.inserted) || 0;
    }

    setLoadingProgress(96, 'Đang tải báo cáo…', totalInserted + ' dòng · ' + curMonth);
    hideLoading();
    showToast('Đã cập nhật tháng ' + curMonth + ': ' + totalInserted + ' dòng → DB', 'success');
    fetchDebtData(true);
  } catch (err) {
    hideLoading();
    showToast('Lỗi cập nhật: ' + (err && err.message ? err.message : err), 'error');
  }
}

function closePmsDebtPullModal() {
  const el = document.getElementById('modal-pms-debt-pull');
  if (el) el.classList.add('hidden');
}

async function openPmsDebtPullModal() {
  if (debtViewerOnly || currentRole === 'Debt Viewer') {
    return showToast('Debt Viewer không được Pull PMS', 'error');
  }
  if (!currentUser) {
    showToast('Vui lòng đăng nhập', 'error');
    return;
  }
  const role = String(currentRole || '');
  if (role !== 'Monitor' && role !== 'Admin') {
    showToast('Chỉ Monitor/Admin được cấu hình Pull PMS', 'error');
    return;
  }
  const modal = document.getElementById('modal-pms-debt-pull');
  if (!modal) return;
  modal.classList.remove('hidden');
  const lab = document.getElementById('pms-pull-db-label');
  if (lab) {
    lab.textContent = debtActiveProjectLabel
      ? ('DB đang chọn: ' + debtActiveProjectLabel)
      : 'Gán mỗi Google Sheet với PMS Project ID';
  }
  try {
    await reloadPmsDebtPullMapping();
    scheduleFeatherIcons();
  } catch (e) {
    showToast('Không tải được trạng thái PMS: ' + (e && e.message ? e.message : e), 'error');
  }
}

function renderPmsDebtPullMappingRows_(projects) {
  const body = document.getElementById('pms-pull-map-body');
  if (!body) return;
  const list = projects || [];
  if (!list.length) {
    body.innerHTML = '<tr><td colspan="4" class="px-3 py-4 text-center text-slate-400">Folder database trống — thêm Google Sheet vào folder Drive</td></tr>';
    return;
  }
  body.innerHTML = list.map(function (p, i) {
    const sid = esc(p.spreadsheetId || '');
    const last = p.lastError
      ? ('<span class="text-rose-600" title="' + esc(p.lastError) + '">Lỗi</span>')
      : (p.lastSuccessAt
        ? '<span class="text-emerald-700">' + esc(String(p.lastSuccessAt).slice(0, 19)) + '</span>'
        : '<span class="text-slate-300">—</span>');
    return '<tr class="border-t border-slate-100" data-ss="' + sid + '">' +
      '<td class="px-2 py-1.5"><input type="checkbox" class="pms-map-on rounded border-slate-300 text-teal-700" ' +
      (p.enabled ? 'checked' : '') + '></td>' +
      '<td class="px-2 py-1.5"><div class="font-semibold text-slate-800">' + esc(p.label || sid) + '</div>' +
      '<div class="text-[9px] font-mono text-slate-400 truncate max-w-[240px]">' + sid + '</div></td>' +
      '<td class="px-2 py-1.5"><input type="text" class="pms-map-pid w-full px-2 py-1 border border-slate-200 rounded font-mono text-[11px]" ' +
      'placeholder="vd 364" value="' + esc(p.pmsProjectId || '') + '"></td>' +
      '<td class="px-2 py-1.5 text-[10px]">' + last + '</td></tr>';
  }).join('');
}

function collectPmsDebtPullMappingRows_() {
  const body = document.getElementById('pms-pull-map-body');
  if (!body) return [];
  const rows = [];
  Array.prototype.forEach.call(body.querySelectorAll('tr[data-ss]'), function (tr) {
    const sid = tr.getAttribute('data-ss') || '';
    if (!sid) return;
    const on = !!(tr.querySelector('.pms-map-on') || {}).checked;
    const pid = String(((tr.querySelector('.pms-map-pid') || {}).value) || '').trim();
    const labelEl = tr.querySelector('.font-semibold');
    rows.push({
      spreadsheetId: sid,
      label: labelEl ? labelEl.textContent : sid,
      name: labelEl ? labelEl.textContent : sid,
      enabled: on,
      pmsProjectId: pid,
      dateMode: 'full',
      dateFrom: '202301',
      asOf: 'today',
      filtersJson: JSON.stringify({
        viewMode: 'splitByService',
        monthSelectedType: 'incurredCreatedFor'
      })
    });
  });
  return rows;
}

async function reloadPmsDebtPullMapping() {
  const st = await runGas('listDebtPullSetup', currentUser);
  if (!st || !st.success) throw new Error((st && st.error) || 'Không tải mapping');
  const hints = document.getElementById('pms-pull-hints');
  const steps = (st.setupHints && st.setupHints.steps) || [];
  if (hints) {
    hints.innerHTML = steps.map(function (s) {
      return '<li>' + String(s).replace(/</g, '&lt;') + '</li>';
    }).join('');
  }
  const emailInp = document.getElementById('pms-pull-email');
  if (emailInp && st.email) emailInp.value = st.email;
  const autoInp = document.getElementById('pms-pull-auto');
  if (autoInp) {
    // keep previous if already open; else default from any enabled+trigger later via getPmsDebtPullStatus
  }
  const hourSel = document.getElementById('pms-pull-hour');
  if (hourSel && st.pullHour != null) hourSel.value = String(st.pullHour);
  try {
    const one = await runGas('getPmsDebtPullStatus', { destSpreadsheetId: debtActiveDbKey || ((st.projects || [])[0] || {}).spreadsheetId || '' });
    if (autoInp) autoInp.checked = !!(one && one.triggerInstalled);
    if (hourSel && one && one.pullHour != null) hourSel.value = String(one.pullHour);
    if (one && one.exportUrl) {
      const urlInp = document.getElementById('pms-pull-export-url');
      if (urlInp) urlInp.value = one.exportUrl;
    }
  } catch (eSt) { /* ignore */ }

  renderPmsDebtPullMappingRows_(st.projects || []);
  const hasCreds = !!st.hasCredentials;
  const enabledN = (st.projects || []).filter(function (p) { return p.enabled && p.pmsProjectId; }).length;
  const triggerOn = !!st.triggerInstalled;
  const badges = document.getElementById('pms-pull-badges');
  if (badges) {
    function pill(ok, okText, badText) {
      return '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ' +
        (ok ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200') +
        '">' + (ok ? okText : badText) + '</span>';
    }
    badges.innerHTML =
      pill(hasCreds, 'Đã lưu tài khoản', 'Chưa lưu tài khoản') +
      pill(enabledN > 0, enabledN + ' dự án đã chọn', 'Chưa chọn dự án') +
      pill(triggerOn, 'Đã cài lịch chạy', 'Chưa cài lịch chạy') +
      '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">' +
      '01/2023→' + esc(st.currentFeeMonth || debtClientCurrentFeeMonth()) + '</span>' +
      '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200">Tách dịch vụ</span>' +
      (triggerOn ? '<span class="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">Auto ~' +
      esc(st.pullHourLabel || '02:00') + '</span>' : '');
  }
  const status = document.getElementById('pms-pull-status');
  if (status) {
    status.textContent = !hasCreds
      ? 'Chưa có tài khoản PMS trên Apps Script này. Nhập Email + Mật khẩu PMS, chọn Tự chạy hàng ngày rồi Lưu setup.'
      : !triggerOn
        ? 'Đã lưu tài khoản nhưng chưa cài lịch chạy. Chọn Tự chạy hàng ngày rồi Lưu setup.'
        : 'Tự chạy hàng ngày đã được cài. Có thể Test và Pull tất cả để kiểm tra ngay.';
  }
  return st;
}

async function savePmsDebtPullSecrets() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  const email = (document.getElementById('pms-pull-email') || {}).value || '';
  const password = (document.getElementById('pms-pull-password') || {}).value || '';
  const autoOn = !!(document.getElementById('pms-pull-auto') || {}).checked;
  const pullHour = Number(((document.getElementById('pms-pull-hour') || {}).value) || 2);
  const cookie = (document.getElementById('pms-pull-cookie') || {}).value || '';
  const exportUrl = (document.getElementById('pms-pull-export-url') || {}).value || '';
  const mapRows = collectPmsDebtPullMappingRows_();
  try {
    showLoading('Đang lưu setup PMS…', 'Credentials + mapping + giờ ~' + String(pullHour).padStart(2, '0') + ':00');
    if (String(email).trim() && String(password)) {
      const first = mapRows.find(function (r) { return r.enabled && r.pmsProjectId; }) || mapRows[0] || {};
      const c = await runGas('savePmsDebtCredentials', String(email).trim(), String(password), currentUser, {
        destSpreadsheetId: first.spreadsheetId || debtActiveDbKey || '',
        name: first.label || debtActiveProjectLabel || '',
        pmsProjectId: first.pmsProjectId || '364',
        dateMode: 'full',
        enabled: autoOn
      });
      if (!c || !c.success) throw new Error((c && c.error) || 'Lưu tài khoản thất bại');
    }
    if (String(cookie).trim()) {
      const ck = await runGas('savePmsDebtCookie', String(cookie).trim(), currentUser, {});
      if (!ck || !ck.success) throw new Error((ck && ck.error) || 'Lưu cookie thất bại');
    }
    if (String(exportUrl).trim()) {
      const u = await runGas('savePmsDebtExportUrl', String(exportUrl).trim(), currentUser, {
        destSpreadsheetId: debtActiveDbKey || (mapRows[0] && mapRows[0].spreadsheetId) || '',
        name: debtActiveProjectLabel || '',
        dateMode: 'full'
      });
      if (!u || !u.success) throw new Error((u && u.error) || 'Lưu URL thất bại');
    }
    const bulk = await runGas('saveDebtPullConfigsBulk', mapRows, currentUser, {
      autoEnabled: autoOn,
      pullHour: pullHour
    });
    if (!bulk || !bulk.success) throw new Error((bulk && bulk.error) || 'Lưu mapping thất bại');
    hideLoading();
    showToast(bulk.message || 'Đã lưu setup PMS', 'success');
    const pwEl = document.getElementById('pms-pull-password');
    if (pwEl) pwEl.value = '';
    const cookieEl = document.getElementById('pms-pull-cookie');
    if (cookieEl) cookieEl.value = '';
    await reloadPmsDebtPullMapping();
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

async function testPmsDebtPullConnection() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  const email = (document.getElementById('pms-pull-email') || {}).value || '';
  const password = (document.getElementById('pms-pull-password') || {}).value || '';
  const mapRows = collectPmsDebtPullMappingRows_();
  const hit = mapRows.find(function (r) { return r.enabled && r.pmsProjectId; }) ||
    mapRows.find(function (r) { return r.pmsProjectId; }) ||
    mapRows[0] || {};
  const projectId = hit.pmsProjectId || '364';
  try {
    showLoading('Đang test kết nối PMS…', 'login + API · project ' + projectId);
    if (String(email).trim() && String(password)) {
      const c = await runGas('savePmsDebtCredentials', String(email).trim(), String(password), currentUser, {
        destSpreadsheetId: hit.spreadsheetId || debtActiveDbKey || '',
        pmsProjectId: projectId,
        dateMode: 'full'
      });
      if (!c || !c.success) throw new Error((c && c.error) || 'Lưu tài khoản thất bại');
    }
    const res = await runGas('testPmsDebtPull', currentUser, {
      destSpreadsheetId: hit.spreadsheetId || debtActiveDbKey || '',
      pmsProjectId: projectId
    });
    hideLoading();
    const status = document.getElementById('pms-pull-status');
    if (status) {
      status.textContent = (res && res.success ? 'OK · ' : 'FAIL · ') +
        ((res && (res.message || res.error)) || '');
    }
    if (res && res.success) showToast(res.message || 'Test OK', 'success');
    else showToast((res && res.error) || 'Test thất bại', 'error');
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

async function runPmsDebtPull() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  if (!debtActiveDbKey) return showToast('Chọn Database trên tab Công nợ trước (Pull 1 DB)', 'error');
  const mapRows = collectPmsDebtPullMappingRows_();
  const hit = mapRows.find(function (r) { return r.spreadsheetId === debtActiveDbKey; }) || {};
  const projectId = hit.pmsProjectId || ((document.getElementById('pms-pull-project-id') || {}).value) || '364';
  try {
    showLoading('Đang pull công nợ từ PMS…', debtActiveProjectLabel || debtActiveDbKey);
    const res = await runGas('pullDebtFromPms', {
      destSpreadsheetId: debtActiveDbKey,
      pmsProjectId: String(projectId).trim() || '364',
      name: debtActiveProjectLabel || '',
      dateMode: 'full',
      dateFrom: '202301',
      asOf: 'today',
      filtersJson: JSON.stringify({ viewMode: 'splitByService', monthSelectedType: 'incurredCreatedFor' })
    }, currentUser);
    hideLoading();
    const status = document.getElementById('pms-pull-status');
    if (status) status.textContent = (res && (res.message || res.error)) || '';
    if (res && res.success) {
      showToast(res.message || ('Đã pull ' + (res.inserted || 0) + ' dòng'), 'success');
      fetchDebtData(true);
      await reloadPmsDebtPullMapping();
    } else {
      showToast((res && res.error) || 'Pull thất bại', 'error');
    }
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

async function runPmsDebtPullAll() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  const mapRows = collectPmsDebtPullMappingRows_();
  const enabled = mapRows.filter(function (r) { return r.enabled && r.pmsProjectId; });
  if (!enabled.length) {
    return showToast('Bật ít nhất 1 dự án và nhập Project ID, rồi Lưu setup', 'error');
  }
  try {
    // Persist mapping first so server uses latest Project IDs
    showLoading('Đang lưu mapping…', enabled.length + ' dự án');
    const bulk = await runGas('saveDebtPullConfigsBulk', mapRows, currentUser, {});
    if (!bulk || !bulk.success) throw new Error((bulk && bulk.error) || 'Lưu mapping thất bại');
    showLoading('Đang pull tất cả dự án từ PMS…', 'Tách dịch vụ · tháng hiện tại');
    const res = await runGas('pullDebtFromPmsAll', currentUser, {
      spreadsheetIds: enabled.map(function (r) { return r.spreadsheetId; })
    });
    hideLoading();
    const status = document.getElementById('pms-pull-status');
    let detail = (res && res.message) || '';
    if (res && res.results && res.results.length) {
      detail += ' · ' + res.results.map(function (r) {
        return (r.name || r.spreadsheetId) + ':' + (r.success ? (r.inserted + ' dòng') : ('ERR ' + (r.error || '')));
      }).join('; ');
    }
    if (status) status.textContent = detail;
    if (res && res.success) {
      showToast(res.message || 'Pull tất cả xong', 'success');
      fetchDebtData(true);
      await reloadPmsDebtPullMapping();
    } else {
      showToast((res && res.error) || detail || 'Pull thất bại', 'error');
    }
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

function updateDebtYearDropdown(preferYear) {
  const sel = document.getElementById('debt-year-filter');
  if (!sel) return;
  const current = preferYear != null ? String(preferYear) : String(sel.value || '');
  const fromRows = (debtRowsData || []).map(function (r) { return debtPeriodYear(r.FeeMonth); }).filter(Boolean);
  const years = Array.from(new Set((debtKnownYears_ || []).concat(fromRows)));
  if (/^[0-9]{4}$/.test(current) && years.map(String).indexOf(current) < 0) years.push(Number(current));
  years.sort(function (a, b) { return b - a; });
  sel.innerHTML = '<option value="">' + t('debt_all_years') + '</option>' +
    years.map(function (y) { return '<option value="' + y + '">' + y + '</option>'; }).join('');
  if (current && current !== 'all' && years.map(String).indexOf(String(current)) >= 0) sel.value = current;
  else if (current === '' || current === 'all') sel.value = '';
}

function onDebtYearChange() {
  const m = document.getElementById('debt-month-filter');
  const y = document.getElementById('debt-year-filter')?.value || '';
  if (m && m.value && y && String(debtPeriodYear(m.value)) !== String(y)) m.value = '';
  const loaded = String(debtLoadedYearScope_ || '');
  if (loaded === 'all' || (y && loaded === String(y))) {
    updateDebtMonthDropdown();
    renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    return;
  }
  if (!y) showToast('Đang tải mọi năm — file lớn có thể mất thêm vài giây', 'info');
  fetchDebtData(true);
}

function updateDebtMonthDropdown() {
  const sel = document.getElementById('debt-month-filter');
  if (!sel) return;
  const current = sel.value;
  const year = document.getElementById('debt-year-filter')?.value || '';
  const fromOverview = (debtOverview_ && debtOverview_.monthsAsc) || [];
  const fromRows = (debtRowsData || []).map(function (r) { return String(r.FeeMonth || ''); }).filter(Boolean);
  const months = debtSortPeriods(Array.from(new Set(fromOverview.concat(fromRows)))).filter(function (m) {
    return !year || String(debtPeriodYear(m)) === String(year);
  });
  sel.innerHTML = '<option value="">' + t('debt_all_months') + '</option>' +
    months.map(function (m) {
      return '<option value="' + m + '">' + formatDebtMonthLabel(m) + '</option>';
    }).join('');
  if (months.indexOf(current) >= 0) sel.value = current;
  updateDebtFeeDropdown();
  if (typeof refreshDebtLockButton === 'function') refreshDebtLockButton();
}

function filterDebtRows(month) {
  const year = document.getElementById('debt-year-filter')?.value || '';
  let rows = (debtRowsData || []).slice();
  if (year) rows = rows.filter(function (r) { return String(debtPeriodYear(r.FeeMonth)) === String(year); });
  if (month) rows = rows.filter(function (r) { return String(r.FeeMonth) === String(month); });
  return rows;
}

function projectDebtRowsByFee(rows, feeGroup) {
  if (!feeGroup) return rows;
  return rows.map(function (r) {
    const fees = feesOfRow(r);
    const f = fees[feeGroup];
    if (!f) {
      return Object.assign({}, r, { Receivable: 0, Collected: 0, RemainingDebt: 0, FeesJson: {}, _fees: {} });
    }
    const only = {};
    only[feeGroup] = f;
    return Object.assign({}, r, {
      Receivable: Number(f.receivable) || 0,
      Collected: Number(f.collected) || 0,
      RemainingDebt: Number(f.remaining) || 0,
      FeesJson: only,
      _fees: only
    });
  });
}

/** Catalog nhóm phí theo database đang mở (không hardcode Thu Duc). */
function debtFeeCatalog() {
  if (debtFeeCatalogMemo_) return debtFeeCatalogMemo_;
  if (debtOverview_ && Array.isArray(debtOverview_.feeList) && debtOverview_.feeList.length) {
    debtFeeCatalogMemo_ = debtOverview_.feeList.map(function (f) {
      return { group: f.group, label: f.label || f.group };
    });
    return debtFeeCatalogMemo_;
  }
  const map = {};
  const preferred = ['dien', 'nuoc', 'quan_ly', 'rac', 'xe', 'xe_oto', 'xe_odo'];
  (debtRowsData || []).forEach(function (r) {
    const fees = feesOfRow(r);
    Object.keys(fees).forEach(function (g) {
      const f = fees[g] || {};
      if (!map[g]) {
        map[g] = { group: g, label: f.label || g };
      } else if (f.label && (!map[g].label || map[g].label === g)) {
        map[g].label = f.label;
      }
    });
  });
  debtFeeCatalogMemo_ = Object.keys(map).map(function (g) { return map[g]; }).sort(function (a, b) {
    const ia = preferred.indexOf(a.group);
    const ib = preferred.indexOf(b.group);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return String(a.label || '').localeCompare(String(b.label || ''), 'vi');
  });
  return debtFeeCatalogMemo_;
}

function ensureDebtFeeSlot(feeMap, group, label) {
  if (!feeMap[group]) {
    feeMap[group] = {
      group: group,
      label: label || group,
      receivable: 0,
      collected: 0,
      remaining: 0,
      partsOld: 0,
      partsNew: 0
    };
  } else if (label && (!feeMap[group].label || feeMap[group].label === group)) {
    feeMap[group].label = label;
  }
  return feeMap[group];
}

function sliceDebtOverview_(ov, month, feeGroup) {
  let aptList = (ov.aptList || []).slice();
  let monthMap = ov.monthMap || {};
  let feeList = (ov.feeList || []).slice();
  let heat = ov.heat || {};
  let receivable = ov.receivable == null || ov.receivable === '' ? null : Number(ov.receivable);
  let collected = ov.collected == null || ov.collected === '' ? null : Number(ov.collected);
  let remaining = ov.remaining == null || ov.remaining === '' ? null : Number(ov.remaining);
  let monthsAsc = (ov.monthsAsc || []).slice();
  if (month) {
    const slot = monthMap[month] || { rec: 0, col: 0, rem: 0 };
    receivable = slot.rec == null || slot.rec === '' ? null : Number(slot.rec);
    collected = slot.col == null || slot.col === '' ? null : Number(slot.col);
    remaining = slot.rem == null || slot.rem === '' ? null : Number(slot.rem);
    const only = {};
    only[month] = slot;
    monthMap = only;
    monthsAsc = monthsAsc.filter(function (m) { return String(m) === String(month); });
    const h = {};
    h[month] = heat[month] || {};
    heat = h;
    aptList = aptList.map(function (a) {
      const rem = Number((a.months || {})[month]) || 0;
      return Object.assign({}, a, { remaining: rem });
    });
  }
  if (feeGroup) {
    const f = feeList.filter(function (x) { return x.group === feeGroup; })[0];
    if (f) {
      receivable = f.receivable == null || f.receivable === '' ? null : Number(f.receivable);
      collected = f.collected == null || f.collected === '' ? null : Number(f.collected);
      remaining = f.remaining == null || f.remaining === '' ? null : Number(f.remaining);
      feeList = [f];
    }
    aptList = aptList.map(function (a) {
      const rem = Number((a.feeRem || {})[feeGroup]) || 0;
      return Object.assign({}, a, { remaining: rem });
    });
  }
  aptList = aptList.slice().sort(function (a, b) { return (b.remaining || 0) - (a.remaining || 0); });
  const debtors = aptList.length && aptList.every(function (a) { return a.remaining == null; }) ? null : aptList.filter(function (a) { return a.remaining != null && Number(a.remaining) > 0; }).length;
  const insights = computeDebtDepthInsights(aptList, monthsAsc, monthMap);
  return {
    month: month || '',
    feeGroup: feeGroup || '',
    rows: [],
    receivable: receivable,
    collected: collected,
    remaining: remaining,
    rate: receivable != null && collected != null && receivable > 0 ? collected / receivable : (receivable == null || collected == null ? null : 0),
    feeList: feeList,
    feeMap: {},
    monthMap: monthMap,
    monthsAsc: monthsAsc,
    heat: heat,
    aptList: aptList,
    aptCount: (ov.aptList || []).length,
    debtors: debtors,
    rowCount: Number(ov.rowCount) || 0,
    topDebts: aptList.filter(function (a) { return a.remaining > 0; }).slice(0, 20),
    aging: insights.aging,
    hotApts: insights.hotApts,
    hotWindow: insights.hotWindow,
    monthRates: insights.monthRates,
    longDebt: insights.longDebt,
    watchlist: insights.watchlist
  };
}

function sliceDebtKpi_(ov, month, feeGroup) {
  var monthMap = ov.monthMap || {};
  var feeList = (ov.feeList || []).slice();
  var heat = ov.heat || {};
  var monthsAsc = (ov.monthsAsc || []).slice();
  var receivable = ov.receivable == null || ov.receivable === '' ? null : Number(ov.receivable);
  var collected = ov.collected == null || ov.collected === '' ? null : Number(ov.collected);
  var remaining = ov.remaining == null || ov.remaining === '' ? null : Number(ov.remaining);
  if (month) {
    var slot = monthMap[month] || {};
    receivable = slot.rec == null || slot.rec === '' ? null : Number(slot.rec);
    collected = slot.col == null || slot.col === '' ? null : Number(slot.col);
    remaining = slot.rem == null || slot.rem === '' ? null : Number(slot.rem);
    var only = {};
    only[month] = slot;
    monthMap = only;
    monthsAsc = monthsAsc.filter(function (item) { return String(item) === String(month); });
    var monthHeat = {};
    monthHeat[month] = heat[month] || {};
    heat = monthHeat;
  }
  if (feeGroup) {
    var fee = feeList.filter(function (item) { return item.group === feeGroup; })[0];
    if (fee) {
      receivable = fee.receivable == null || fee.receivable === '' ? null : Number(fee.receivable);
      collected = fee.collected == null || fee.collected === '' ? null : Number(fee.collected);
      remaining = fee.remaining == null || fee.remaining === '' ? null : Number(fee.remaining);
      feeList = [fee];
    }
  }
  var monthRates = monthsAsc.map(function (item) {
    var slot = monthMap[item] || { rec: 0, col: 0, rem: 0 };
    var pct = slot.rec > 0 ? Math.round((slot.col / slot.rec) * 1000) / 10 : 0;
    return { month: item, label: formatDebtMonthLabel(item), rate: pct, rec: slot.rec, col: slot.col, rem: slot.rem };
  });
  return {
    month: month || '',
    feeGroup: feeGroup || '',
    rows: [],
    receivable: receivable,
    collected: collected,
    remaining: remaining,
    rate: receivable != null && collected != null && receivable > 0 ? collected / receivable : (receivable == null || collected == null ? null : 0),
    feeList: feeList,
    feeMap: {},
    monthMap: monthMap,
    monthsAsc: monthsAsc,
    heat: heat,
    aptList: [],
    aptCount: Number(ov.aptCount) || 0,
    debtors: ov.debtors == null ? null : Number(ov.debtors),
    rowCount: Number(ov.rowCount) || 0,
    topDebts: [],
    aging: ov.aging || [],
    hotApts: [],
    hotWindow: (ov.monthsAsc || []).slice(-3),
    monthRates: monthRates,
    longDebt: { tiers: [], buckets: [], totalCount: 0, totalRemaining: 0, sumTier1: 0, reconciled: true, yearMonths: monthsAsc },
    watchlist: []
  };
}
function ensureDebtUnits_() {
  if (!debtOverview_ || Array.isArray(debtOverview_.aptList) || debtUnitsLoading_) return;
  if (typeof google === 'undefined' || !google.script || !google.script.run) return;
  debtUnitsLoading_ = true;
  var epoch = debtUnitsEpoch_;
  var year = requestedDebtYear_() || 'all';
  var key = debtActiveDbKey;
  var body = document.getElementById('debt-long-body');
  if (body) body.innerHTML = '<div class="debt-insight-empty">Đang tải danh sách căn…</div>';
  google.script.run
    .withSuccessHandler(function (res) {
      if (epoch !== debtUnitsEpoch_) return;
      debtUnitsLoading_ = false;
      if (!debtOverview_ || !res || !res.success) {
        if (res && res.error) showToast(res.error, 'error');
        return;
      }
      debtOverview_.aptList = res.units || [];
      debtAnalyticsCache = null;
      renderDebtDashboard();
      if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    })
    .withFailureHandler(function () {
      if (epoch !== debtUnitsEpoch_) return;
      debtUnitsLoading_ = false;
      showToast('Không tải được danh sách căn', 'error');
    })
    .getDebtUnits({ dbKey: key, year: year });
}
function ensureDebtUnitDetail_(unitCode) {
  if (!debtOverview_ || !Array.isArray(debtOverview_.aptList)) return;
  var apt = debtOverview_.aptList.find(function (item) {
    return item.aptKey === unitCode || item.ApartmentCode === unitCode;
  });
  if (!apt || apt.feeMonthRem || apt.detailLoaded) return;
  apt.detailLoaded = true;
  var year = requestedDebtYear_() || 'all';
  google.script.run
    .withSuccessHandler(function (res) {
      if (!res || !res.success || !apt) return;
      apt.feeMonthRem = res.feeMonthRem || {};
      apt.feeRem = res.feeRem || {};
      apt.owedFees = res.owedFees || [];
      debtAnalyticsCache = null;
      renderDebtDashboard();
      if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip();
    })
    .withFailureHandler(function () {})
    .getDebtUnit({ dbKey: debtActiveDbKey, year: year, unit: unitCode });
}
function computeDebtAnalytics(month, feeGroup) {
  if (debtOverview_ && Array.isArray(debtOverview_.aptList)) {
    return sliceDebtOverview_(debtOverview_, month, feeGroup);
  }
  if (debtOverview_ && debtOverview_.kpi) {
    return sliceDebtKpi_(debtOverview_, month, feeGroup);
  }
  let rows = filterDebtRows(month);
  rows = projectDebtRowsByFee(rows, feeGroup || '');
  let receivable = 0, collected = 0, remaining = 0;
  const feeMap = {};
  // Chỉ seed từ dữ liệu thực — không ép 6 nhóm Thu Duc lên dự án khác
  const monthMap = {};
  const heat = {}; // month -> group -> remaining
  const aptAgg = {};

  rows.forEach(function (r) {
    const rec = Number(r.Receivable) || 0;
    const col = Number(r.Collected) || 0;
    const rem = Number(r.RemainingDebt) || 0;
    receivable += rec;
    collected += col;
    remaining += rem;
    const fm = (typeof importNormalizePeriod === 'function')
      ? importNormalizePeriod(r.FeeMonth)
      : String(r.FeeMonth || '').trim();
    if (!monthMap[fm]) monthMap[fm] = { rec: 0, col: 0, rem: 0, n: 0 };
    monthMap[fm].rec += rec;
    monthMap[fm].col += col;
    monthMap[fm].rem += rem;
    monthMap[fm].n++;

    const rawCode = String(r.ApartmentCode || '').trim();
    const rawName = String(r.ApartmentName || '').trim();
    const key = debtCanonicalAptKey(rawCode, rawName);
    if (!key) return;
    if (!aptAgg[key]) {
      aptAgg[key] = {
        aptKey: key,
        ApartmentCode: rawCode || rawName || key,
        ApartmentName: rawName || rawCode || key,
        receivable: 0, collected: 0, remaining: 0,
        months: {},
        feeRem: {},
        feeTotals: {},
        feeMonthRem: {},
        lines: []
      };
    }
    const a = aptAgg[key];
    if (rawCode && rawCode.length >= String(a.ApartmentCode).length) a.ApartmentCode = rawCode;
    if (rawName) a.ApartmentName = rawName;
    a.receivable += rec;
    a.collected += col;
    a.remaining += rem;
    a.months[fm] = (a.months[fm] || 0) + rem;
    a.lines.push(r);

    const fees = feesOfRow(r);
    Object.keys(fees).forEach(function (g) {
      const f = fees[g] || {};
      ensureDebtFeeSlot(feeMap, g, f.label || g);
      feeMap[g].receivable += Number(f.receivable) || 0;
      feeMap[g].collected += Number(f.collected) || 0;
      feeMap[g].remaining += Number(f.remaining) || 0;
      (f.parts || []).forEach(function (p) {
        if (p.tone === 'old') feeMap[g].partsOld += Number(p.remaining) || 0;
        if (p.tone === 'new') feeMap[g].partsNew += Number(p.remaining) || 0;
      });
      a.feeRem[g] = (a.feeRem[g] || 0) + (Number(f.remaining) || 0);
      if (!a.feeMonthRem[g]) a.feeMonthRem[g] = {};
      a.feeMonthRem[g][fm] = (a.feeMonthRem[g][fm] || 0) + (Number(f.remaining) || 0);
      if (!a.feeTotals[g]) {
        a.feeTotals[g] = {
          group: g,
          label: f.label || g,
          receivable: 0, collected: 0, remaining: 0,
          parts: {}
        };
      }
      const ft = a.feeTotals[g];
      if (f.label) ft.label = f.label;
      ft.receivable += Number(f.receivable) || 0;
      ft.collected += Number(f.collected) || 0;
      ft.remaining += Number(f.remaining) || 0;
      (f.parts || []).forEach(function (p) {
        const pk = p.key || (p.label + '_' + (p.tone || 'main'));
        if (!ft.parts[pk]) {
          ft.parts[pk] = {
            key: pk, label: p.label, tone: p.tone || 'main',
            receivable: 0, collected: 0, remaining: 0
          };
        }
        ft.parts[pk].receivable += Number(p.receivable) || 0;
        ft.parts[pk].collected += Number(p.collected) || 0;
        ft.parts[pk].remaining += Number(p.remaining) || 0;
      });
      if (!heat[fm]) heat[fm] = {};
      heat[fm][g] = (heat[fm][g] || 0) + (Number(f.remaining) || 0);
    });
  });

  // Heatmap: đủ trục tháng × nhóm phí có trong data (kể cả 0)
  Object.keys(monthMap).forEach(function (fm) {
    if (!heat[fm]) heat[fm] = {};
    Object.keys(feeMap).forEach(function (g) {
      if (heat[fm][g] == null) heat[fm][g] = 0;
    });
  });

  const catalogOrder = {};
  debtFeeCatalog().forEach(function (c, i) { catalogOrder[c.group] = i; });
  Object.keys(feeMap).forEach(function (g, i) {
    if (catalogOrder[g] == null) catalogOrder[g] = 100 + i;
  });
  const feeList = Object.keys(feeMap).map(function (k) { return feeMap[k]; })
    .sort(function (a, b) {
      const va = b.remaining - a.remaining || b.receivable - a.receivable;
      if (va !== 0) return va;
      const oa = catalogOrder[a.group];
      const ob = catalogOrder[b.group];
      if (oa != null || ob != null) return (oa != null ? oa : 99) - (ob != null ? ob : 99);
      return String(a.label).localeCompare(String(b.label));
    });
  const aptList = Object.keys(aptAgg).map(function (k) {
    const a = aptAgg[k];
    a.rate = a.receivable > 0 ? a.collected / a.receivable : 0;
    let topFee = '', topV = 0;
    Object.keys(a.feeRem).forEach(function (g) {
      if (a.feeRem[g] > topV) { topV = a.feeRem[g]; topFee = (feeMap[g] && feeMap[g].label) || g; }
    });
    a.topFee = topFee;
    a.monthLabel = Object.keys(a.months).sort().join(', ');
    a.feeList = Object.keys(a.feeTotals).map(function (g) {
      const ft = a.feeTotals[g];
      ft.partsList = Object.keys(ft.parts).map(function (pk) { return ft.parts[pk]; })
        .sort(function (x, y) { return (y.remaining || 0) - (x.remaining || 0); });
      return ft;
    }).sort(function (x, y) { return (y.remaining || 0) - (x.remaining || 0); });
    a.owedFees = a.feeList.filter(function (f) { return (Number(f.remaining) || 0) > 0; });
    a.owedFeeCount = a.owedFees.length;
    a.collectPct = Math.round((a.rate || 0) * 100);
    a.remainPct = a.receivable > 0 ? Math.round((a.remaining / a.receivable) * 100) : 0;
    return a;
  }).sort(function (a, b) { return b.remaining - a.remaining; });

  // Unique căn: 1 căn nợ nhiều loại phí = 1
  const debtors = aptList.length && aptList.every(function (a) { return a.remaining == null; }) ? null : aptList.filter(function (a) { return a.remaining != null && Number(a.remaining) > 0; }).length;
  const rate = receivable > 0 ? collected / receivable : 0;
  const monthsAsc = debtSortPeriods(Object.keys(monthMap));
  const insights = computeDebtDepthInsights(aptList, monthsAsc, monthMap);

  return {
    month: month || '',
    feeGroup: feeGroup || '',
    rows: rows,
    receivable: receivable,
    collected: collected,
    remaining: remaining,
    rate: rate,
    feeList: feeList,
    feeMap: feeMap,
    monthMap: monthMap,
    monthsAsc: monthsAsc,
    heat: heat,
    aptList: aptList,
    aptCount: aptList.length,
    debtors: debtors,
    rowCount: rows.length,
    topDebts: aptList.filter(function (a) { return a.remaining > 0; }).slice(0, 20),
    aging: insights.aging,
    hotApts: insights.hotApts,
    hotWindow: insights.hotWindow,
    monthRates: insights.monthRates,
    longDebt: insights.longDebt,
    watchlist: insights.watchlist
  };
}

/** Aging (1 / 2–3 / ≥4 tháng), căn nóng, % thu theo tháng */
function computeDebtDepthInsights(aptList, monthsAsc, monthMap) {
  const agingBuckets = {
    m1: { key: 'm1', label: '1–3 tháng', count: 0, remaining: 0 },
    m2_3: { key: 'm2_3', label: '4–6 tháng', count: 0, remaining: 0 },
    m4: { key: 'm4', label: 'trên 6 tháng', count: 0, remaining: 0 }
  };
  const window = (monthsAsc || []).slice(-3);
  const hot = [];

  (aptList || []).forEach(function (a) {
    const debtMonths = Object.keys(a.months || {}).filter(function (m) {
      return (Number(a.months[m]) || 0) > 0;
    });
    if (debtMonths.length) {
    a.debtMonthCount = debtMonths.length;
    const sortedKeys = debtSortPeriods(debtMonths);
    if (sortedKeys.length) {
      const first = debtPeriodSortKey(sortedKeys[0]);
      const last = debtPeriodSortKey(sortedKeys[sortedKeys.length - 1]);
      const fy = Math.floor(first / 100), fm = first % 100;
      const ly = Math.floor(last / 100), lm = last % 100;
      a.debtAgeSpan = (ly - fy) * 12 + (lm - fm) + 1;
      a.debtOldestMonth = sortedKeys[0];
      a.debtNewestMonth = sortedKeys[sortedKeys.length - 1];
    } else {
      a.debtAgeSpan = 0;
      a.debtOldestMonth = '';
      a.debtNewestMonth = '';
    }
    } else if (a.debtMonthCount == null || a.debtMonthCount === '') {
      a.debtMonthCount = 0;
      a.debtAgeSpan = 0;
      a.debtOldestMonth = '';
      a.debtNewestMonth = '';
    } else {
      a.debtAgeSpan = Number(a.debtAgeSpan) || 0;
    }
    if ((Number(a.remaining) || 0) > 0 && a.debtAgeSpan >= 1) {
      let b = agingBuckets.m4;
      if (a.debtAgeSpan <= 3) b = agingBuckets.m1;
      else if (a.debtAgeSpan <= 6) b = agingBuckets.m2_3;
      b.count += 1;
      b.remaining += Number(a.remaining) || 0;
      a.agingBucket = b.key;
    } else {
      a.agingBucket = '';
    }

    if (window.length >= 2) {
      const vals = (!debtMonths.length && a.hotSeries && a.hotSeries.length >= 2)
        ? a.hotSeries.map(function (n) { return Number(n) || 0; })
        : window.map(function (m) { return Number((a.months || {})[m]) || 0; });
      let rising = true;
      for (let i = 1; i < vals.length; i++) {
        if (!(vals[i] > vals[i - 1])) { rising = false; break; }
      }
      if (rising && vals[vals.length - 1] > 0) {
        a.hotStreak = vals.length;
        a.hotDelta = vals[vals.length - 1] - vals[0];
        a.hotSeries = vals;
        hot.push(a);
      } else {
        a.hotStreak = 0;
        a.hotDelta = 0;
      }
    }
  });

  hot.sort(function (x, y) {
    return (y.hotDelta || 0) - (x.hotDelta || 0) || (y.remaining || 0) - (x.remaining || 0);
  });

  const monthRates = (monthsAsc || []).map(function (m) {
    const slot = (monthMap && monthMap[m]) || { rec: 0, col: 0, rem: 0 };
    const pct = slot.rec > 0 ? Math.round((slot.col / slot.rec) * 1000) / 10 : 0;
    return { month: m, label: formatDebtMonthLabel(m), rate: pct, rec: slot.rec, col: slot.col, rem: slot.rem };
  });

  return {
    aging: [agingBuckets.m1, agingBuckets.m2_3, agingBuckets.m4],
    hotApts: hot.slice(0, 25),
    hotWindow: window,
    monthRates: monthRates,
    longDebt: buildDebtLongBuckets(aptList, monthsAsc),
    watchlist: buildDebtWatchlist(aptList, hot)
  };
}

/** Ưu tiên đôn: giao căn nóng ∩ nợ kéo dài, hoặc nợ dài + còn nợ cao */
function buildDebtWatchlist(aptList, hotApts) {
  const hotKeys = {};
  (hotApts || []).forEach(function (h) { hotKeys[h.aptKey || h.ApartmentCode] = true; });
  const list = (aptList || []).filter(function (a) {
    if ((Number(a.remaining) || 0) <= 0) return false;
    const n = Number(a.debtMonthCount) || 0;
    const key = a.aptKey || a.ApartmentCode;
    const long = n >= 7;
    const hot = !!hotKeys[key];
    if (!long && !hot) return false;
    a.watchReason = (long && hot) ? 'Nóng + kéo dài' : (long ? 'Nợ kéo dài' : 'Căn nóng');
    a.watchScore = (Number(a.remaining) || 0) + n * 1e6 + (hot ? 5e7 : 0) + (n >= 13 ? 1e8 : 0);
    return true;
  }).sort(function (x, y) { return (y.watchScore || 0) - (x.watchScore || 0); });
  return list.slice(0, 30);
}

/** So sánh năm đang lọc vs năm trước (cùng filter tháng/phí nếu có) */
function computeDebtYoY(currentA, feeGroup) {
  const year = document.getElementById('debt-year-filter')?.value || '';
  if (!year || !currentA) return null;
  const y = Number(year);
  if (!y) return null;
  const prevYear = String(y - 1);
  const monthFilter = document.getElementById('debt-month-filter')?.value || '';
  if (!monthFilter && !feeGroup && debtOverview_ && debtOverview_.yoy) {
    const prev = debtOverview_.yoy;
    const delta = function (cur, p) {
      if (cur == null || p == null || cur === '' || p === '') return { abs: null, pct: null };
      const d = (Number(cur) || 0) - (Number(p) || 0);
      const pct = p ? Math.round(d / Math.abs(p) * 1000) / 10 : null;
      return { abs: d, pct: pct };
    };
    return {
      year: prevYear,
      receivable: prev.receivable,
      collected: prev.collected,
      remaining: prev.remaining,
      rate: prev.rate,
      monthMap: {},
      dRec: delta(currentA.receivable, prev.receivable),
      dCol: delta(currentA.collected, prev.collected),
      dRem: delta(currentA.remaining, prev.remaining),
      dRate: currentA.rate == null ? null : delta(Math.round(currentA.rate * 100), Math.round((prev.rate || 0) * 100))
    };
  }
  let rows = (debtRowsData || []).filter(function (r) {
    return String(debtPeriodYear(r.FeeMonth)) === prevYear;
  });
  if (monthFilter) {
    const mm = String(debtPeriodSortKey(monthFilter) % 100);
    rows = rows.filter(function (r) {
      return String(debtPeriodSortKey(r.FeeMonth) % 100) === mm;
    });
  }
  rows = projectDebtRowsByFee(rows, feeGroup || '');
  let receivable = 0, collected = 0, remaining = 0;
  const monthMap = {};
  rows.forEach(function (r) {
    receivable += Number(r.Receivable) || 0;
    collected += Number(r.Collected) || 0;
    remaining += Number(r.RemainingDebt) || 0;
    const fm = (typeof importNormalizePeriod === 'function')
      ? importNormalizePeriod(r.FeeMonth)
      : String(r.FeeMonth || '').trim();
    if (!monthMap[fm]) monthMap[fm] = { rec: 0, col: 0, rem: 0 };
    monthMap[fm].rec += Number(r.Receivable) || 0;
    monthMap[fm].col += Number(r.Collected) || 0;
    monthMap[fm].rem += Number(r.RemainingDebt) || 0;
  });
  const rate = receivable > 0 ? collected / receivable : 0;
  const delta = function (cur, prev) {
    if (cur == null || cur === '') return { abs: null, pct: null };
    const d = (Number(cur) || 0) - (Number(prev) || 0);
    const pct = prev ? Math.round(d / Math.abs(prev) * 1000) / 10 : null;
    return { abs: d, pct: pct };
  };
  return {
    year: prevYear,
    receivable: receivable,
    collected: collected,
    remaining: remaining,
    rate: rate,
    monthMap: monthMap,
    dRec: delta(currentA.receivable, receivable),
    dCol: delta(currentA.collected, collected),
    dRem: delta(currentA.remaining, remaining),
    dRate: currentA.rate == null ? null : delta(Math.round(currentA.rate * 100), Math.round(rate * 100))
  };
}

/** Nợ tồn kéo dài — 3 tầng loại trừ nhau; tổng tầng con = tổng tầng cha = tổng còn nợ */
function buildDebtLongBuckets(aptList, monthsAsc) {
  const yearMonths = debtCalendarYearMonths(monthsAsc);
  const debtors = (aptList || []).filter(function (a) {
    return (Number(a.remaining) || 0) > 0 && (Number(a.debtMonthCount) || 0) >= 1;
  });
  let maxN = 1;
  debtors.forEach(function (a) {
    maxN = Math.max(maxN, Number(a.debtMonthCount) || 1);
  });

  const t1Defs = [
    { key: 'lt12', label: 'Dưới 1 năm', hint: '1–12 tháng', min: 1, max: 12 },
    { key: 'y13_24', label: '1–2 năm', hint: '13–24 tháng', min: 13, max: 24 },
    { key: 'gt24', label: 'Trên 2 năm', hint: '> 24 tháng', min: 25, max: Math.max(25, maxN) }
  ];

  function makeNode(def, sourceApts) {
    const filtered = (sourceApts || []).filter(function (a) {
      const n = Number(a.debtMonthCount) || 0;
      return n >= def.min && n <= def.max;
    });
    let rem = 0;
    filtered.forEach(function (a) { rem += Number(a.remaining) || 0; });
    filtered.sort(function (x, y) {
      return (y.debtMonthCount || 0) - (x.debtMonthCount || 0) ||
        (y.remaining || 0) - (x.remaining || 0);
    });
    return {
      key: def.key,
      label: def.label,
      hint: def.hint || '',
      min: def.min,
      max: def.max,
      count: filtered.length,
      remaining: rem,
      apts: filtered
    };
  }

  function bandDefs(min, max) {
    const out = [];
    let start = min;
    while (start <= max) {
      const end = Math.min(start + 2, max); // 1–3, 4–6, …
      out.push({
        key: 'b' + start + '_' + end,
        label: start === end ? (start + ' tháng') : (start + '–' + end + ' tháng'), // translated via debtLongLab
        hint: '',
        min: start,
        max: end
      });
      start = end + 1;
    }
    return out;
  }

  const tiers = t1Defs.map(function (d) {
    const t1 = makeNode(d, debtors);
    t1.bands = bandDefs(d.min, d.max).map(function (bd) {
      const band = makeNode({
        key: d.key + '_' + bd.key,
        label: bd.label,
        hint: bd.hint,
        min: bd.min,
        max: bd.max
      }, t1.apts);
      band.months = [];
      for (let m = bd.min; m <= bd.max; m++) {
        band.months.push(makeNode({
          key: d.key + '_m' + m,
          label: m + ' tháng',
          hint: '',
          min: m,
          max: m
        }, band.apts));
      }
      const sumM = band.months.reduce(function (s, x) { return s + x.remaining; }, 0);
      band.sumChildren = sumM;
      band.reconciled = Math.abs(sumM - band.remaining) < 0.5;
      return band;
    });
    const sumB = t1.bands.reduce(function (s, x) { return s + x.remaining; }, 0);
    t1.sumChildren = sumB;
    t1.reconciled = Math.abs(sumB - t1.remaining) < 0.5;
    return t1;
  });

  const totalRemaining = debtors.reduce(function (s, a) { return s + (Number(a.remaining) || 0); }, 0);
  const sumT1 = tiers.reduce(function (s, t) { return s + t.remaining; }, 0);

  // gán longBucket = L1 key (tương thích cũ)
  debtors.forEach(function (a) {
    const n = Number(a.debtMonthCount) || 0;
    if (n <= 12) a.longBucket = 'lt12';
    else if (n <= 24) a.longBucket = 'y13_24';
    else a.longBucket = 'gt24';
  });

  return {
    tiers: tiers,
    buckets: tiers,
    yearMonths: yearMonths,
    totalCount: debtors.length,
    totalRemaining: totalRemaining,
    sumTier1: sumT1,
    reconciled: Math.abs(totalRemaining - sumT1) < 0.5
  };
}

function debtLongFindNode_(longDebt, l1, l2, l3) {
  const tiers = (longDebt && longDebt.tiers) || [];
  const t1 = tiers.find(function (t) { return t.key === l1; }) || tiers[0] || null;
  if (!t1) return { node: null, tier: null, band: null, month: null, monthsList: [] };
  let band = null;
  if (l2 && l2 !== 'all') {
    band = (t1.bands || []).find(function (b) { return b.key === l2; }) || null;
  }
  let monthsList = [];
  if (band) monthsList = band.months || [];
  else {
    (t1.bands || []).forEach(function (b) {
      (b.months || []).forEach(function (m) { monthsList.push(m); });
    });
  }
  let month = null;
  if (l3 && l3 !== 'all') {
    month = monthsList.find(function (m) { return m.key === l3; }) || null;
  }
  const node = month || band || t1;
  return { node: node, tier: t1, band: band, month: month, monthsList: monthsList };
}

function renderDebtFeeProgress(a) {
  const el = document.getElementById('debt-fee-progress');
  if (!el) return;
  if (!a.feeList.length) {
    el.innerHTML = '<div class="text-[11px] text-slate-400 py-6 text-center">' + t('debt_no_fee_groups') + '</div>';
    return;
  }
  el.innerHTML = a.feeList.map(function (f) {
    const pct = f.receivable > 0 ? Math.round(f.collected / f.receivable * 100) : 0;
    const split = (f.partsOld || f.partsNew)
      ? ('<div class="text-[10px] mt-0.5"><span class="text-emerald-600">' + t('debt_parts_new') + ' ' + formatShort(f.partsNew || 0) +
        '</span> · <span class="text-rose-600">' + t('debt_parts_old') + ' ' + formatShort(f.partsOld || 0) + '</span></div>')
      : '';
    return '<div class="debt-fee-row"><div><div class="font-semibold text-slate-700">' + esc(debtFeeLab(f.label)) + '</div>' +
      '<div class="debt-bar"><i style="width:' + Math.min(100, pct) + '%"></i></div>' + split + '</div>' +
      '<div class="text-right tabular-nums font-bold text-rose-600">' + formatShort(f.remaining) + '</div>' +
      '<div class="text-right tabular-nums text-slate-500">' + pct + '%</div></div>';
  }).join('');
}

function renderDebtBreakBars(containerId, totalId, total, field, feeList, emptyHint, hideZero) {
  const el = document.getElementById(containerId);
  const totEl = document.getElementById(totalId);
  if (totEl) totEl.textContent = formatDebtMoney(total);
  if (!el) return;
  let blankFees = 0;
  let list = (feeList || []).map(function (f) {
    const raw = f[field];
    const known = !(raw == null || raw === '');
    if (!known) blankFees += 1;
    return { label: f.label, value: known ? Number(raw) : null, group: f.group, known: known };
  }).filter(function (x) { return x.known; }).slice().sort(function (x, y) {
    if (y.value !== x.value) return y.value - x.value;
    return String(x.label).localeCompare(String(y.label));
  });
  if (hideZero) list = list.filter(function (x) { return x.value > 0; });

  const blankNote = blankFees ? ' Những phí còn lại chưa có số.' : '';
  if (!list.length) {
    el.innerHTML = '<div class="debt-break-empty">' + (emptyHint || t('debt_no_data_short')) + blankNote + '</div>';
    return;
  }
  el.innerHTML = list.map(function (x, i) {
    const share = total > 0 ? x.value / total : 0;
    const pct = Math.round(share * 1000) / 10;
    const w = Math.max(0, Math.min(100, share * 100));
    const zeroCls = x.value <= 0 ? ' is-zero' : '';
    return '<div class="debt-break-row' + zeroCls + '" onclick="setDebtFeeFilter(' + JSON.stringify(x.group) + ')" title="' + t('debt_filter_by') + ' ' + esc(debtFeeLab(x.label)) + '">' +
      '<div class="top"><div class="left"><span class="rank">' + (i + 1) + '</span>' +
      '<div class="name">' + esc(debtFeeLab(x.label)) + '</div></div>' +
      '<div class="meta"><b>' + (x.value == null ? 'chưa có' : formatShort(x.value)) + '</b><span class="pct">' + pct + '%</span></div></div>' +
      '<div class="debt-break-track"><i style="width:' + w + '%"></i></div></div>';
  }).join('') + (blankNote ? '<div class="debt-break-empty">' + blankNote + '</div>' : '');
}

function renderDebtTotalBreakdown(a, hideZero) {
  renderDebtBreakBars('debt-break-receivable', 'debt-break-rec-total', a.receivable, 'receivable', a.feeList, t('debt_empty_rec'), hideZero);
  renderDebtBreakBars('debt-break-collected', 'debt-break-col-total', a.collected, 'collected', a.feeList, t('debt_empty_col'), hideZero);
  renderDebtBreakBars('debt-break-remaining', 'debt-break-rem-total', a.remaining, 'remaining', a.feeList, t('debt_empty_rem'), hideZero);
}

function renderDebtAgingCards(a) {
  const el = document.getElementById('debt-aging-cards');
  if (!el) return;
  const buckets = a.aging || [];
  const totalRem = buckets.reduce(function (s, b) { return s + (Number(b.remaining) || 0); }, 0);
  const totalCnt = buckets.reduce(function (s, b) { return s + (Number(b.count) || 0); }, 0);
  if (!totalCnt) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_aging_empty') + '</div>';
    return;
  }
  const tones = { m1: 'tone-ok', m2_3: 'tone-warn', m4: 'tone-crit' };
  el.innerHTML = buckets.map(function (b) {
    const share = totalRem > 0 ? Math.round((b.remaining / totalRem) * 1000) / 10 : 0;
    return '<div class="debt-aging-card ' + (tones[b.key] || '') + '">' +
      '<div class="lab">' + esc(debtAgingLab(b)) + '</div>' +
      '<div class="val">' + formatShort(b.remaining) + '</div>' +
      '<div class="sub">' + b.count + ' ' + t('debt_units_word') + ' · ' + share + '%</div>' +
      '<div class="track"><i style="width:' + Math.min(100, share) + '%"></i></div></div>';
  }).join('');
}

function renderDebtHotList(a) {
  const el = document.getElementById('debt-hot-list');
  const sub = document.getElementById('debt-hot-sub');
  if (!el) return;
  const win = a.hotWindow || [];
  if (sub) {
    sub.textContent = win.length >= 2
      ? (t('debt_hot_window') + ' ' + win.map(formatDebtMonthLabel).join(' → '))
      : t('debt_hot_need');
  }
  const list = a.hotApts || [];
  if (win.length < 2) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_hot_filter_hint') + '</div>';
    return;
  }
  if (!list.length) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_hot_empty') + '</div>';
    return;
  }
  el.innerHTML = list.slice(0, 12).map(function (x, i) {
    const series = (x.hotSeries || []).map(formatShort).join(' → ');
    return '<button type="button" class="debt-hot-row" data-apt-key="' + esc(x.aptKey || x.ApartmentCode) + '" onclick="openDebtDrawer(this.dataset.aptKey)">' +
      '<span class="rk">' + (i + 1) + '</span>' +
      '<span class="meta"><b>' + esc(x.ApartmentCode) + '</b><em>' + esc(x.ApartmentName) + '</em>' +
      '<small>' + series + '</small></span>' +
      '<span class="delta">+' + formatShort(x.hotDelta || 0) + '</span></button>';
  }).join('');
}

function setDebtLongTier1(key) {
  debtLongL1 = key || 'lt12';
  debtLongL2 = 'all';
  debtLongL3 = 'all';
  debtLongTab = debtLongL1;
  renderDebtLongDebtTable();
}

function setDebtLongTier2(key) {
  debtLongL2 = key || 'all';
  debtLongL3 = 'all';
  debtLongTab = debtLongL2 === 'all' ? debtLongL1 : debtLongL2;
  renderDebtLongDebtTable();
}

function setDebtLongTier3(key) {
  debtLongL3 = key || 'all';
  debtLongTab = debtLongL3 === 'all'
    ? (debtLongL2 === 'all' ? debtLongL1 : debtLongL2)
    : debtLongL3;
  renderDebtLongDebtTable();
}

/** @deprecated — map tab cũ sang L1 */
function setDebtLongTab(key) {
  const k = String(key || '');
  if (k === 'gt12' || k === 'gt6' || k === 'gt4' || k === 'gt2') {
    setDebtLongTier1('lt12');
    return;
  }
  if (k === 'all') {
    if (debtLongL3 && debtLongL3 !== 'all') setDebtLongTier3('all');
    else if (debtLongL2 && debtLongL2 !== 'all') setDebtLongTier2('all');
    else setDebtLongTier1(debtLongL1);
    return;
  }
  if (k.indexOf('_m') > 0) {
    debtLongL1 = k.split('_m')[0];
    debtLongL3 = k;
    const m = Number(k.split('_m')[1]) || 0;
    const t1 = ((debtAnalyticsCache && debtAnalyticsCache.longDebt && debtAnalyticsCache.longDebt.tiers) || [])
      .find(function (t) { return t.key === debtLongL1; });
    const band = ((t1 && t1.bands) || []).find(function (b) { return m >= b.min && m <= b.max; });
    debtLongL2 = band ? band.key : 'all';
    debtLongTab = k;
    renderDebtLongDebtTable();
    return;
  }
  if (k.indexOf('_b') > 0) {
    debtLongL1 = k.split('_b')[0];
    debtLongL2 = k;
    debtLongL3 = 'all';
    debtLongTab = k;
    renderDebtLongDebtTable();
    return;
  }
  setDebtLongTier1(k);
}

function toggleDebtLongExpand(bucket, aptKey) {
  const id = String(bucket) + '|' + String(aptKey);
  if (debtExpandedLong[id]) delete debtExpandedLong[id];
  else debtExpandedLong[id] = true;
  renderDebtLongDebtTable();
  if (debtExpandedLong[id]) ensureDebtUnitDetail_(aptKey);
}

function debtLongPillHtml_(b, on, tier) {
  const L = debtLongLab(b);
  const range = L.hint ? ('<span class="debt-long-tab-range">' + esc(L.hint) + '</span>') : '';
  return '<button type="button" class="debt-long-tab' + (on ? ' on' : '') +
    '" data-debt-long-tier="' + tier + '" data-debt-long-key="' + esc(String(b.key)) + '">' +
    '<span class="debt-long-tab-top"><span class="debt-long-tab-lab">' + esc(L.label) + '</span>' + range + '</span>' +
    '<span class="debt-long-tab-meta">' + (b.count || 0) + ' ' + t('debt_units_word') + ' · ' + formatShort(b.remaining || 0) + '</span></button>';
}

function debtLongBindTabs_(tabsEl) {
  if (!tabsEl || tabsEl._debtLongBound) return;
  tabsEl._debtLongBound = true;
  tabsEl.addEventListener('click', function (e) {
    const btn = e.target && e.target.closest ? e.target.closest('[data-debt-long-tier]') : null;
    if (!btn || !tabsEl.contains(btn)) return;
    e.preventDefault();
    e.stopPropagation();
    const tier = btn.getAttribute('data-debt-long-tier');
    const key = btn.getAttribute('data-debt-long-key') || '';
    if (tier === '1') setDebtLongTier1(key);
    else if (tier === '2') setDebtLongTier2(key);
    else if (tier === '3') setDebtLongTier3(key);
  });
}

function renderDebtLongDebtTable() {
  const tabsEl = document.getElementById('debt-long-tabs');
  const bodyEl = document.getElementById('debt-long-body');
  const countEl = document.getElementById('debt-long-count');
  if (!bodyEl) return;
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const longDebt = a.longDebt || buildDebtLongBuckets(a.aptList || [], a.monthsAsc || []);
  const tiers = longDebt.tiers || longDebt.buckets || [];
  const yearMonths = longDebt.yearMonths || debtCalendarYearMonths(a.monthsAsc || []);
  const allMonths = a.monthsAsc || yearMonths;

  if (debtLongL1 === 'gt12' || debtLongL1 === 'y12_24' || debtLongTab === 'gt12' || debtLongTab === 'gt6' || debtLongTab === 'gt4' || debtLongTab === 'gt2') {
    if (debtLongL1 === 'y12_24') debtLongL1 = 'y13_24';
    else if (debtLongL1 === 'gt12') debtLongL1 = 'lt12';
    else debtLongL1 = 'lt12';
    debtLongL2 = 'all';
    debtLongL3 = 'all';
  }
  if (!debtLongL2) debtLongL2 = 'all';
  if (!debtLongL3) debtLongL3 = 'all';
  if (!tiers.some(function (t) { return t.key === debtLongL1; })) {
    const first = tiers.find(function (t) { return t.count > 0; }) || tiers[0];
    debtLongL1 = first ? first.key : 'lt12';
    debtLongL2 = 'all';
    debtLongL3 = 'all';
  }

  let found = debtLongFindNode_(longDebt, debtLongL1, debtLongL2, debtLongL3);
  const t1 = found.tier;
  if (debtLongL2 !== 'all' && !found.band) { debtLongL2 = 'all'; debtLongL3 = 'all'; found = debtLongFindNode_(longDebt, debtLongL1, debtLongL2, debtLongL3); }
  if (debtLongL3 !== 'all' && !found.month) { debtLongL3 = 'all'; found = debtLongFindNode_(longDebt, debtLongL1, debtLongL2, debtLongL3); }
  const band = found.band;
  const monthNode = found.month;
  const monthsList = found.monthsList || [];
  const active = found.node;

  if (tabsEl) {
    let html = '';
    const totRem = Number(longDebt.totalRemaining) || 0;
    const sum1 = Number(longDebt.sumTier1) || 0;
    const ok1 = !!(longDebt.reconciled);
    html += '<div class="debt-long-reconcile ' + (ok1 ? 'ok' : 'bad') + '">' +
      '<span>' + t('debt_total_remaining') + ' <b>' + formatDebtMoney(totRem) + '</b></span>' +
      '<span class="sep">·</span><span>' + t('debt_sum_tier') + ' 1 <b>' + formatDebtMoney(sum1) + '</b></span>' +
      '<span class="sep">·</span><span class="badge">' + (ok1 ? t('debt_matched') : (t('debt_gap_amt') + ' ' + formatDebtMoney(Math.abs(totRem - sum1)))) + '</span>' +
      '<span class="sep">·</span><span>' + (longDebt.totalCount || 0) + ' ' + t('debt_units_word') + '</span></div>';

    html += '<div class="debt-long-tier-block"><div class="debt-long-tier-row"><span class="debt-long-tier-label">' + t('debt_tier1') + '</span><div class="debt-long-tabs">';
    html += tiers.map(function (b) {
      return debtLongPillHtml_(b, debtLongL1 === b.key, '1');
    }).join('');
    html += '</div></div></div>';

    if (t1) {
      const bands = t1.bands || [];
      const sumB = Number(t1.sumChildren) || bands.reduce(function (s, x) { return s + x.remaining; }, 0);
      html += '<div class="debt-long-tier-block"><div class="debt-long-tier-row"><span class="debt-long-tier-label">' + t('debt_tier2') + '</span><div class="debt-long-tabs">';
      html += debtLongPillHtml_({
        key: 'all',
        label: t('debt_all'),
        hint: t1.hint || t1.label,
        count: t1.count,
        remaining: t1.remaining
      }, debtLongL2 === 'all', '2');
      html += bands.map(function (b) {
        return debtLongPillHtml_(b, debtLongL2 === b.key, '2');
      }).join('');
      html += '</div></div>';
      html += '<div class="debt-long-reconcile sub ' + (Math.abs(sumB - t1.remaining) < 0.5 ? 'ok' : 'bad') + '">' +
        t('debt_sum_tier') + ' 2 = ' + formatDebtMoney(sumB) + ' / ' + formatDebtMoney(t1.remaining) + '</div></div>';

      const parentForL3 = band || t1;
      const sumM = monthsList.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0);
      html += '<div class="debt-long-tier-block"><div class="debt-long-tier-row"><span class="debt-long-tier-label">' + t('debt_tier3') + '</span><div class="debt-long-tabs">';
      html += debtLongPillHtml_({
        key: 'all',
        label: t('debt_all'),
        hint: parentForL3.hint || parentForL3.label,
        count: parentForL3.count,
        remaining: parentForL3.remaining
      }, debtLongL3 === 'all', '3');
      html += monthsList.map(function (b) {
        return debtLongPillHtml_(b, debtLongL3 === b.key, '3');
      }).join('');
      html += '</div></div>';
      html += '<div class="debt-long-reconcile sub ' + (Math.abs(sumM - parentForL3.remaining) < 0.5 ? 'ok' : 'bad') + '">' +
        t('debt_sum_tier') + ' 3 = ' + formatDebtMoney(sumM) + ' / ' + formatDebtMoney(parentForL3.remaining) + '</div></div>';
    }

    tabsEl.innerHTML = html;
    debtLongBindTabs_(tabsEl);
  }

  if (!active) {
    bodyEl.innerHTML = '<div class="debt-insight-empty">' + t('debt_long_empty') + '</div>';
    renderDebtLongFeeSide([]);
    if (countEl) countEl.textContent = '';
    return;
  }
  debtLongTab = active.key;

  let list = (active.apts || []).slice();
  if (filters.search) {
    list = list.filter(function (x) {
      return String(x.ApartmentCode).toLowerCase().indexOf(filters.search) >= 0 ||
        String(x.ApartmentName).toLowerCase().indexOf(filters.search) >= 0;
    });
  }
  renderDebtLongFeeSide(list);
  const path = [
    t1 && (debtLongLab(t1).label || t1.label),
    debtLongL2 === 'all' ? t('debt_all') : (band && (debtLongLab(band).label || band.label)),
    debtLongL3 === 'all' ? t('debt_all') : (monthNode && (debtLongLab(monthNode).label || monthNode.label))
  ].filter(Boolean).join(' › ');
  debtLongExportCache.apts = list;
  debtLongExportCache.path = path;
  debtLongExportCache.meta = {
    l1: debtLongL1, l2: debtLongL2, l3: debtLongL3,
    label: (active && active.label) || '',
    hint: (active && active.hint) || '',
    count: list.length,
    remaining: (active && active.remaining) || list.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0)
  };
  if (countEl) countEl.textContent = list.length + ' ' + t('debt_units_dot') + ' ' + path;

  if (!list.length) {
    bodyEl.innerHTML = '<div class="debt-insight-empty">' + t('debt_long_empty_group') +
      (filters.month ? t('debt_long_month_filter_hint') : '') + '</div>';
    return;
  }

  let html = '<table class="w-full text-left text-xs border-collapse min-w-[960px] debt-apt-table debt-long-table">' +
    '<thead class="debt-apt-thead sticky top-0 z-10"><tr>' +
    '<th class="px-2 py-2">' + t('debt_col_stt') + '</th><th class="px-3 py-2">' + t('debt_col_apt_name') + '</th><th class="px-3 py-2">' + t('debt_col_apt_code') + '</th>' +
    '<th class="px-3 py-2 text-right">' + t('debt_months_owed') + '</th><th class="px-3 py-2 text-right">' + t('debt_receivable') + '</th>' +
    '<th class="px-3 py-2 text-right">' + t('debt_collected') + '</th><th class="px-3 py-2 text-right">' + t('debt_left') + '</th>' +
    '<th class="px-3 py-2 text-right">' + t('debt_col_fee_cats') + '</th></tr></thead><tbody>';

  list.slice(0, 400).forEach(function (apt, i) {
    const key = apt.aptKey || apt.ApartmentCode;
    const expId = active.key + '|' + key;
    const open = !!debtExpandedLong[expId];
    const keyAttr = JSON.stringify(String(key));
    const bucketAttr = JSON.stringify(String(active.key));
    html += '<tr class="debt-apt-row' + (open ? ' is-open' : '') + '"' +
      " onclick='toggleDebtLongExpand(" + bucketAttr + "," + keyAttr + ")'>" +
      '<td class="px-2 py-2 text-slate-400"><span class="debt-exp">' + (open ? '▼' : '▶') + '</span> ' + (i + 1) + '</td>' +
      '<td class="px-3 py-2">' + esc(apt.ApartmentName) + '</td>' +
      '<td class="px-3 py-2 font-mono font-bold text-[11px] text-violet-800">' + esc(apt.ApartmentCode) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums font-bold text-amber-700">' + (apt.debtMonthCount || 0) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums">' + formatDebtMoney(apt.receivable) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums text-emerald-600">' + formatDebtMoney(apt.collected) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums font-bold text-rose-600">' + formatDebtMoney(apt.remaining) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums font-bold text-violet-700">' + (apt.owedFeeCount || 0) + '</td></tr>';
    if (open) {
      const monthCols = debtAptMonthColumns(apt, allMonths);
      html += '<tr class="debt-long-detail"><td colspan="8" class="px-2 py-3">' +
        renderDebtFeeMonthMatrix(apt, monthCols) + '</td></tr>';
    }
  });
  html += '</tbody></table>';
  bodyEl.innerHTML = html;
  debtScrollMatrixToEnd(bodyEl);
}

function renderDebtFeeMonthMatrix(apt, yearMonths) {
  const months = yearMonths || [];
  const feeMap = apt.feeMonthRem || {};
  const feeGroups = Object.keys(feeMap).filter(function (g) {
    return months.some(function (m) { return (Number(feeMap[g][m]) || 0) > 0; }) ||
      (Number((apt.feeRem || {})[g]) || 0) > 0;
  }).sort(function (ga, gb) {
    return (Number((apt.feeRem || {})[gb]) || 0) - (Number((apt.feeRem || {})[ga]) || 0);
  });
  if (!feeGroups.length) {
    return '<div class="debt-long-empty">' + t('debt_matrix_empty') + '</div>';
  }
  const labelOf = function (g) {
    const ft = (apt.feeTotals || {})[g];
    return (ft && ft.label) || g;
  };
  let html = '<div class="debt-long-matrix-wrap debt-scroll"><table class="debt-long-matrix"><thead><tr><th>' + t('debt_fee_type') + '</th>';
  months.forEach(function (m) {
    html += '<th>' + esc(formatDebtMonthLabel(m)) + '</th>';
  });
  html += '<th class="tot">' + t('debt_total_remaining') + '</th></tr></thead><tbody>';
  if (months.length > 6) {
    html = '<div class="debt-matrix-hint">' + t('debt_scroll_months').replace('{n}', String(months.length)) + '</div>' + html;
  }
  feeGroups.forEach(function (g) {
    let rowTot = 0;
    html += '<tr><th>' + esc(debtFeeLab(labelOf(g))) + '</th>';
    months.forEach(function (m) {
      const v = Number((feeMap[g] && feeMap[g][m]) || 0);
      rowTot += v;
      html += '<td class="' + (v > 0 ? 'has' : '') + '">' + (v ? formatDebtMoney(v) : '—') + '</td>';
    });
    html += '<td class="tot">' + (rowTot ? formatDebtMoney(rowTot) : '—') + '</td></tr>';
  });
  html += '<tr class="foot"><th>' + t('debt_month_total') + '</th>';
  let grand = 0;
  months.forEach(function (m) {
    let col = 0;
    feeGroups.forEach(function (g) { col += Number((feeMap[g] && feeMap[g][m]) || 0); });
    grand += col;
    html += '<td class="' + (col > 0 ? 'has' : '') + '">' + (col ? formatDebtMoney(col) : '—') + '</td>';
  });
  html += '<td class="tot">' + (grand ? formatDebtMoney(grand) : '—') + '</td></tr>';
  html += '</tbody></table></div>';
  return html;
}

var debtLongExportCache = { apts: [], feeRows: [], path: '', meta: {}, total: 0 };

function debtAggregateFeeRows_(apts) {
  const map = {};
  (apts || []).forEach(function (apt) {
    let fees = (apt.owedFees && apt.owedFees.length) ? apt.owedFees : (apt.feeList || []);
    if (!fees.length && apt.feeRem) {
      fees = Object.keys(apt.feeRem).map(function (g) {
        const ft = (apt.feeTotals && apt.feeTotals[g]) || {};
        return { group: g, label: ft.label || g, remaining: Number(apt.feeRem[g]) || 0 };
      });
    }
    fees.forEach(function (f) {
      const rem = Number(f.remaining) || 0;
      if (rem <= 0) return;
      if (!map[f.group]) map[f.group] = { group: f.group, label: f.label || f.group, remaining: 0, count: 0 };
      map[f.group].remaining += rem;
      map[f.group].count += 1;
      if (f.label) map[f.group].label = f.label;
    });
  });
  return Object.keys(map).map(function (k) { return map[k]; })
    .sort(function (a, b) { return b.remaining - a.remaining; });
}

function renderDebtLongFeeSide(apts) {
  const el = document.getElementById('debt-long-fee-side');
  if (!el) return;
  const rows = debtAggregateFeeRows_(apts);
  const total = rows.reduce(function (s, x) { return s + x.remaining; }, 0);
  debtLongExportCache.feeRows = rows;
  debtLongExportCache.total = total;
  if (!rows.length) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_fee_mix_empty') + '</div>';
    return;
  }
  el.innerHTML = '<table class="debt-long-fee-table"><thead><tr>' +
    '<th>' + t('debt_fee_component') + '</th><th class="num">' + t('debt_remaining_short') + '</th><th class="num">' + t('debt_units_count') + '</th><th class="num">' + t('debt_share') + '</th></tr></thead><tbody>' +
    rows.map(function (x) {
      const pct = total ? Math.round(x.remaining / total * 1000) / 10 : 0;
      return '<tr><td><b>' + esc(debtFeeLab(x.label)) + '</b></td><td class="num">' + formatDebtMoney(x.remaining) +
        '</td><td class="num">' + x.count + '</td><td class="num">' + pct + '%</td></tr>';
    }).join('') +
    '<tr class="foot"><td>' + t('debt_group_total') + '</td><td class="num">' + formatDebtMoney(total) +
    '</td><td class="num">' + (apts || []).length + '</td><td class="num">100%</td></tr></tbody></table>';
}

function debtHeatValue(heat, month, group) {
  if (!heat || !heat[month] || !Object.prototype.hasOwnProperty.call(heat[month], group)) return null;
  var raw = heat[month][group];
  return raw == null || raw === '' ? null : Number(raw);
}
function renderDebtHeatmapMatrix(a) {
  const el = document.getElementById('debt-heatmap');
  if (!el) return;
  const months = a.monthsAsc || debtSortPeriods(Object.keys(a.heat || {}));
  const groups = (a.feeList || []).map(function (f) { return f.group; });
  if (!months.length || !groups.length) {
    el.innerHTML = '<div class="text-[11px] text-slate-400 py-8 text-center">' + t('debt_heat_empty') + '</div>';
    return;
  }
  let max = 0;
  months.forEach(function (m) {
    groups.forEach(function (g) { var hv = debtHeatValue(a.heat, m, g); if (hv != null) max = Math.max(max, hv); });
  });
  let html = '<table class="debt-heat-matrix"><thead><tr><th>' + t('debt_month') + '</th>';
  groups.forEach(function (g) {
    const lab = debtFeeLab((a.feeMap[g] && a.feeMap[g].label) || g);
    html += '<th title="' + esc(lab) + '">' + esc(String(lab).replace(/^Phí\s+/i, '')) + '</th>';
  });
  html += '</tr></thead><tbody>';
  months.forEach(function (m) {
    html += '<tr><th>' + esc(formatDebtMonthLabel(m)) + '</th>';
    groups.forEach(function (g) {
      const v = debtHeatValue(a.heat, m, g);
      const bg = v == null ? 'transparent' : debtHeatColor(max ? v / max : 0);
      const flab = debtFeeLab((a.feeMap[g] && a.feeMap[g].label) || g);
      html += '<td style="background:' + bg + '" title="' + esc(formatDebtMonthLabel(m) + ' · ' + flab + ': ' + formatDebtMoney(v)) + '">' +
        (v == null ? 'chưa có' : formatShort(v)) + '</td>';
    });
    html += '</tr>';
  });
  html += '</tbody></table>';
  el.innerHTML = html;
}

function renderDebtAptTable() {
  const tbody = document.getElementById('debt-apt-tbody');
  if (!tbody) return;
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const search = filters.search;
  const sort = document.getElementById('debt-apt-sort')?.value || 'rem';
  let list = (a.aptList || []).slice();
  if (filters.onlyDebt) list = list.filter(function (x) { return x.remaining > 0; });
  if (search) {
    list = list.filter(function (x) {
      return String(x.ApartmentCode).toLowerCase().indexOf(search) >= 0 ||
        String(x.ApartmentName).toLowerCase().indexOf(search) >= 0 ||
        String(x.aptKey || '').toLowerCase().indexOf(search) >= 0;
    });
  }
  if (sort === 'rate') list.sort(function (x, y) { return x.rate - y.rate || y.remaining - x.remaining; });
  else if (sort === 'code') list.sort(function (x, y) { return String(x.ApartmentCode).localeCompare(String(y.ApartmentCode)); });
  else list.sort(function (x, y) { return y.remaining - x.remaining; });

  const countEl = document.getElementById('debt-apt-count');
  if (countEl) countEl.textContent = list.length + ' ' + t('debt_apt_unique_suffix');

  if (!list.length) {
    tbody.innerHTML = emptyStateHtml({
      colspan: 9, icon: 'inbox',
      title: search ? 'Không thấy căn này trong năm đang xem.' : t('debt_no_data'),
      hint: search ? 'Thử mã căn khác, hoặc bỏ bớt bộ lọc.' : 'Chưa có dòng công nợ cho bộ lọc này.'
    });
    scheduleFeatherIcons();
    return;
  }

  let html = '';
  list.slice(0, 800).forEach(function (apt, i) {
    const key = apt.aptKey || apt.ApartmentCode;
    const open = !!debtExpandedApts[key];
    const collectPct = apt.collectPct != null ? apt.collectPct : Math.round((apt.rate || 0) * 100);
    const remainPct = apt.remainPct != null ? apt.remainPct
      : (apt.receivable > 0 ? Math.round(apt.remaining / apt.receivable * 100) : 0);
    let feeKids = (apt.owedFees && apt.owedFees.length)
      ? apt.owedFees.slice()
      : (apt.feeList || []).filter(function (f) { return (Number(f.remaining) || 0) > 0; });
    if (filters.fee) feeKids = feeKids.filter(function (f) { return f.group === filters.fee; });
    const owedCount = apt.owedFeeCount != null ? apt.owedFeeCount : feeKids.length;
    const keyAttr = JSON.stringify(String(key));
    html += '<tr class="debt-apt-row' + (open ? ' is-open' : '') + '" data-apt-key="' + esc(key) + '"' +
      " onclick='toggleDebtAptExpand(" + keyAttr + ")'>" +
      '<td class="px-2 py-2 text-slate-400"><span class="debt-exp">' + (open ? '▼' : '▶') + '</span> ' + (i + 1) + '</td>' +
      '<td class="px-3 py-2 text-slate-700">' + esc(apt.ApartmentName) + '</td>' +
      '<td class="px-3 py-2 font-mono font-bold text-[11px] text-violet-800">' + esc(apt.ApartmentCode) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums">' + formatDebtMoney(apt.receivable) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums text-emerald-600">' + formatDebtMoney(apt.collected) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums text-emerald-700 font-semibold">' + collectPct + '%</td>' +
      '<td class="px-3 py-2 text-right tabular-nums font-bold text-rose-600">' + formatDebtMoney(apt.remaining) + '</td>' +
      '<td class="px-3 py-2 text-right tabular-nums text-rose-500">' + remainPct + '%</td>' +
      '<td class="px-3 py-2 text-right tabular-nums font-bold text-violet-700">' + owedCount + '</td></tr>';

    if (open) {
      if (!feeKids.length) {
        html += '<tr class="debt-child-row"><td></td><td colspan="8" class="px-3 py-2 text-[11px] text-slate-400">' + t('debt_no_owed_fees') + '</td></tr>';
      } else {
        feeKids.forEach(function (f) {
          const fp = f.receivable ? Math.round(f.collected / f.receivable * 100) : 0;
          const fr = f.receivable ? Math.round(f.remaining / f.receivable * 100) : 0;
          html += '<tr class="debt-child-row debt-child-fee">' +
            '<td></td>' +
            '<td colspan="2" class="px-3 py-2 font-semibold text-slate-700">↳ ' + esc(debtFeeLab(f.label)) + '</td>' +
            '<td class="px-3 py-2 text-right tabular-nums">' + formatDebtMoney(f.receivable) + '</td>' +
            '<td class="px-3 py-2 text-right tabular-nums text-emerald-600">' + formatDebtMoney(f.collected) + '</td>' +
            '<td class="px-3 py-2 text-right tabular-nums">' + fp + '%</td>' +
            '<td class="px-3 py-2 text-right tabular-nums font-bold text-rose-600">' + formatDebtMoney(f.remaining) + '</td>' +
            '<td class="px-3 py-2 text-right tabular-nums">' + fr + '%</td>' +
            '<td></td></tr>';
        });
      }
    }
  });
  tbody.innerHTML = html;
}

function toggleDebtAptExpand(key) {
  if (debtExpandedApts[key]) delete debtExpandedApts[key];
  else debtExpandedApts[key] = true;
  renderDebtAptTable();
}

function openDebtDrawer(codeOrKey) {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const apt = (a.aptList || []).find(function (x) {
    return x.aptKey === codeOrKey || x.ApartmentCode === codeOrKey;
  });
  if (!apt) return;
  debtSelectedApt = apt;
  const months = debtSortPeriods(Object.keys(apt.months || {}));
  debtDrawerMonth = months[0] || '';
  const drawer = document.getElementById('debt-drawer');
  if (drawer) drawer.classList.remove('hidden');
  document.getElementById('debt-drawer-title').textContent = apt.ApartmentCode + ' · ' + apt.ApartmentName;
  document.getElementById('debt-drawer-sub').textContent = t('debt_drawer_sub')
    .replace('{n}', String(months.length))
    .replace('{amt}', formatDebtMoney(apt.remaining));
  document.getElementById('debt-drawer-kpis').innerHTML =
    '<div class="debt-mini-kpi"><div class="lab">' + t('debt_receivable') + '</div><div class="val">' + formatShort(apt.receivable) + '</div></div>' +
    '<div class="debt-mini-kpi"><div class="lab">' + t('debt_collected') + '</div><div class="val text-emerald-700">' + formatShort(apt.collected) + '</div></div>' +
    '<div class="debt-mini-kpi"><div class="lab">' + t('debt_remaining_short') + '</div><div class="val text-rose-600">' + formatShort(apt.remaining) + '</div></div>';
  document.getElementById('debt-drawer-months').innerHTML = months.map(function (m) {
    return '<button type="button" class="debt-month-chip' + (m === debtDrawerMonth ? ' on' : '') +
      '" data-month="' + esc(m) + '" onclick="setDebtDrawerMonth(this.dataset.month)">' + esc(formatDebtMonthLabel(m)) +
      '<span>' + formatShort(apt.months[m] || 0) + '</span></button>';
  }).join('') || '<span class="text-slate-400 text-xs">—</span>';
  renderDebtDrawerFees();
  scheduleFeatherIcons();
}

function setDebtDrawerMonth(m) {
  debtDrawerMonth = m;
  const wrap = document.getElementById('debt-drawer-months');
  if (wrap) {
    Array.prototype.forEach.call(wrap.querySelectorAll('.debt-month-chip'), function (btn) {
      btn.classList.toggle('on', btn.getAttribute('data-month') === String(m));
    });
  }
  renderDebtDrawerFees();
}

function renderDebtDrawerFees() {
  const el = document.getElementById('debt-drawer-fees');
  if (!el || !debtSelectedApt) return;
  const lines = (debtSelectedApt.lines || []).filter(function (r) {
    return !debtDrawerMonth || String(r.FeeMonth) === String(debtDrawerMonth);
  });
  if (!lines.length) {
    const feeKids = (debtSelectedApt.owedFees && debtSelectedApt.owedFees.length)
      ? debtSelectedApt.owedFees
      : (debtSelectedApt.feeList || []).filter(function (f) { return (Number(f.remaining) || 0) > 0; });
    if (!feeKids.length) {
      el.innerHTML = '<div class="text-slate-400 text-xs py-4">' + t('debt_no_month_data') + '</div>';
      return;
    }
    let htmlOv = '<table class="w-full text-[11px] mb-2"><thead><tr>' +
      '<th class="text-left py-1">' + t('debt_group_variant') + '</th><th class="text-right">' + t('debt_remain_word') + '</th></tr></thead><tbody>';
    feeKids.forEach(function (f) {
      htmlOv += '<tr class="debt-fee-group"><td class="font-bold py-1.5">' + esc(debtFeeLab(f.label || f.group)) +
        '</td><td class="text-right tabular-nums text-rose-600">' + formatDebtMoney(f.remaining) + '</td></tr>';
    });
    htmlOv += '</tbody></table>';
    el.innerHTML = htmlOv;
    return;
  }
  let html = '';
  lines.forEach(function (r) {
    const fees = feesOfRow(r);
    const groups = Object.keys(fees).map(function (g) { return fees[g]; })
      .sort(function (a, b) { return (b.remaining || 0) - (a.remaining || 0); });
    html += '<div class="debt-fee-block"><div class="debt-fee-block-h">' + t('debt_month_prefix') + ' ' + esc(formatDebtMonthLabel(r.FeeMonth)) +
      ' · ' + t('debt_receivable') + ' ' + formatDebtMoney(r.Receivable) + ' · ' + t('debt_collected') + ' ' + formatDebtMoney(r.Collected) +
      ' · ' + t('debt_remain_word') + ' <b class="text-rose-600">' + formatDebtMoney(r.RemainingDebt) + '</b></div>';
    if (!groups.length) {
      html += '<div class="text-slate-400 text-xs py-2">' + t('debt_no_fee_split') + '</div>';
    } else {
      html += '<table class="w-full text-[11px] mb-2"><thead><tr>' +
        '<th class="text-left py-1">' + t('debt_group_variant') + '</th><th class="text-right">' + t('debt_receivable') + '</th><th class="text-right">' + t('debt_collected') + '</th><th class="text-right">' + t('debt_remain_word') + '</th></tr></thead><tbody>';
      groups.forEach(function (f) {
        html += '<tr class="debt-fee-group"><td class="font-bold py-1.5">' + esc(debtFeeLab(f.label)) +
          ' <span class="text-slate-400 font-normal">' + t('debt_bundled') + '</span></td>' +
          '<td class="text-right tabular-nums">' + formatDebtMoney(f.receivable) + '</td>' +
          '<td class="text-right tabular-nums text-emerald-600">' + formatDebtMoney(f.collected) + '</td>' +
          '<td class="text-right tabular-nums font-bold text-rose-600">' + formatDebtMoney(f.remaining) + '</td></tr>';
        (f.parts || []).forEach(function (p) {
          const toneCls = p.tone === 'old' ? 'tone-old' : (p.tone === 'new' ? 'tone-new' : 'tone-main');
          html += '<tr class="debt-fee-part ' + toneCls + '"><td class="pl-4 py-1">' + esc(debtFeeLab(p.label)) + '</td>' +
            '<td class="text-right tabular-nums">' + formatDebtMoney(p.receivable) + '</td>' +
            '<td class="text-right tabular-nums">' + formatDebtMoney(p.collected) + '</td>' +
            '<td class="text-right tabular-nums font-semibold">' + formatDebtMoney(p.remaining) + '</td></tr>';
        });
      });
      html += '</tbody></table>';
    }
    html += '</div>';
  });
  el.innerHTML = html;
}

function closeDebtDrawer() {
  const drawer = document.getElementById('debt-drawer');
  if (drawer) drawer.classList.add('hidden');
  debtSelectedApt = null;
}

function fmtDelta(d, isMoney) {
  if (!d) return '—';
  const sign = d.abs > 0 ? '+' : '';
  const main = isMoney ? (sign + formatShort(d.abs)) : (sign + d.abs + ' điểm %');
  const pct = d.pct == null ? '' : (' (' + sign + d.pct + '%)');
  const cls = d.abs > 0 ? 'up' : (d.abs < 0 ? 'down' : '');
  return '<span class="debt-delta ' + cls + '">' + main + pct + '</span>';
}

function renderDebtYoYStrip(a) {
  const el = document.getElementById('debt-yoy-strip');
  if (!el) return;
  const yoy = a.yoy;
  if (!yoy) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  el.classList.remove('hidden');
  if (!(Number(yoy.receivable) || Number(yoy.collected) || Number(yoy.remaining))) {
    el.innerHTML = '<div class="debt-yoy-head">' + t('debt_compare_vs') + ' ' + esc(yoy.year) + '</div>' +
      '<p class="debt-yoy-empty">Chưa có số liệu năm ' + esc(yoy.year) + ' để so sánh.</p>';
    return;
  }
  el.innerHTML =
    '<div class="debt-yoy-head">' + t('debt_compare_vs') + ' ' + esc(yoy.year) + '</div>' +
    '<div class="debt-yoy-grid">' +
    '<div class="debt-yoy-card"><span>' + t('debt_receivable') + '</span><b>' + hubMoney(a.receivable) + '</b>' + fmtDelta(yoy.dRec, true, 'neutral') + '</div>' +
    '<div class="debt-yoy-card"><span>' + t('debt_collected') + '</span><b>' + hubMoney(a.collected) + '</b>' + fmtDelta(yoy.dCol, true, 'good-up') + '</div>' +
    '<div class="debt-yoy-card"><span>' + t('debt_remaining_short') + '</span><b>' + hubMoney(a.remaining) + '</b>' + fmtDelta(yoy.dRem, true, 'bad-up') + '</div>' +
    '<div class="debt-yoy-card"><span>' + t('debt_pct_collected') + '</span><b>' + (a.rate == null ? 'chưa có' : Math.round(a.rate * 100) + '%') + '</b>' + fmtDelta(yoy.dRate, false, 'good-up') + '</div>' +
    '</div>';
}

function renderDebtWatchlist(a) {
  const el = document.getElementById('debt-watchlist');
  const countEl = document.getElementById('debt-watch-count');
  if (!el) return;
  const list = a.watchlist || [];
  if (countEl) countEl.textContent = list.length + ' ' + t('debt_apt_priority_suffix');
  if (!list.length) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_watch_empty') + '</div>';
    return;
  }
  el.innerHTML = '<table class="w-full text-left text-xs border-collapse debt-apt-table"><thead class="debt-apt-thead"><tr>' +
    '<th class="px-2 py-2">' + t('debt_col_stt') + '</th><th class="px-3 py-2">' + t('debt_apt_code_short') + '</th><th class="px-3 py-2">' + t('debt_apt_name_short') + '</th>' +
    '<th class="px-3 py-2">' + t('debt_reason') + '</th><th class="px-3 py-2 text-right">' + t('debt_months_owed') + '</th>' +
    '<th class="px-3 py-2 text-right">' + t('debt_age') + '</th><th class="px-3 py-2 text-right">' + t('debt_left') + '</th></tr></thead><tbody>' +
    list.map(function (x, i) {
      return '<tr class="debt-apt-row" data-apt-key="' + esc(x.aptKey || x.ApartmentCode) + '" onclick="openDebtDrawer(this.dataset.aptKey)">' +
        '<td class="px-2 py-2">' + (i + 1) + '</td>' +
        '<td class="px-3 py-2 font-mono font-bold text-violet-800">' + esc(x.ApartmentCode) + '</td>' +
        '<td class="px-3 py-2">' + esc(x.ApartmentName) + '</td>' +
        '<td class="px-3 py-2"><span class="debt-watch-tag">' + esc(debtReasonLab(x.watchReason || '')) + '</span></td>' +
        '<td class="px-3 py-2 text-right font-bold text-amber-700">' + (x.debtMonthCount || 0) + '</td>' +
        '<td class="px-3 py-2 text-right text-slate-600">' + (x.debtAgeSpan || 0) + '</td>' +
        '<td class="px-3 py-2 text-right font-bold text-rose-600">' + formatDebtMoney(x.remaining) + '</td></tr>';
    }).join('') + '</tbody></table>';
}

function renderDebtPrintSummary(a, filters) {
  const el = document.getElementById('debt-print-summary');
  if (!el) return;
  const aging = a.aging || [];
  const top = (a.topDebts || []).slice(0, 10);
  const feeRem = (a.feeList || []).filter(function (f) { return f.remaining > 0; }).slice(0, 6);
  const longFound = debtLongFindNode_(a.longDebt || {}, debtLongL1, debtLongL2, debtLongL3);
  const longActive = longFound.node;
  const yoy = a.yoy;
  el.innerHTML =
    '<div class="debt-print-title">Báo cáo công nợ — tóm tắt điều hành</div>' +
    '<div class="debt-print-meta">' +
    (filters.year ? ('Năm ' + filters.year) : 'Tất cả năm') + ' · ' +
    (filters.month ? formatDebtMonthLabel(filters.month) : 'Tất cả tháng') + ' · ' +
    new Date().toLocaleString('vi-VN') + '</div>' +
    '<div class="debt-print-kpis">' +
    '<div><span data-ex=\"receivable\">Phải thu</span><b>' + formatShort(a.receivable) + '</b></div>' +
    '<div><span data-ex=\"collected\">Đã thu</span><b>' + formatShort(a.collected) + '</b></div>' +
    '<div><span>Còn nợ</span><b>' + formatShort(a.remaining) + '</b></div>' +
    '<div><span>% đã thu</span><b>' + Math.round((a.rate || 0) * 100) + '%</b></div>' +
    '<div><span data-ex=\"debtors\">Căn còn nợ</span><b>' + a.debtors + ' / ' + a.aptCount + '</b></div>' +
    (yoy && yoy.dRem && yoy.dRem.abs != null ? ('<div><span>Δ còn nợ YoY</span><b>' + (yoy.dRem.abs >= 0 ? '+' : '') + formatShort(yoy.dRem.abs) + '</b></div>') : '') +
    '</div>' +
    '<div class="debt-print-grid">' +
    '<div><h4>Aging</h4><ul>' + aging.map(function (b) {
      return '<li>' + esc(b.label) + ': ' + b.count + ' căn · ' + formatShort(b.remaining) + '</li>';
    }).join('') + '</ul></div>' +
    '<div><h4>Cơ cấu còn nợ</h4><ul>' + feeRem.map(function (f) {
      return '<li>' + esc(debtFeeLab(f.label)) + ': ' + formatShort(f.remaining) + '</li>';
    }).join('') + '</ul></div>' +
    '<div><h4>Top 10 căn</h4><ul>' + top.map(function (x) {
      return '<li>' + esc(x.ApartmentCode) + ' · ' + formatShort(x.remaining) + '</li>';
    }).join('') + '</ul></div>' +
    '<div><h4>Nợ kéo dài' + (longActive ? (' — ' + esc(longActive.label)) : '') + '</h4><ul>' +
    (longActive ? ('<li>' + longActive.count + ' căn · ' + formatShort(longActive.remaining) + '</li>') : '<li>—</li>') +
    '</ul></div></div>';
}

function debtTimeZoom(n) {
  if (n <= 14) return { bottom: 36, dataZoom: [] };
  const start = Math.max(0, Math.round(100 - (14 / n) * 100));
  return {
    bottom: 64,
    dataZoom: [
      { type: 'inside', start: start, end: 100 },
      { type: 'slider', height: 16, bottom: 6, start: start, end: 100 }
    ]
  };
}

function cloneDebtZoom(zoom) {
  try { return JSON.parse(JSON.stringify(zoom || [])); }
  catch (e) { return []; }
}

var DEBT_EXPAND_CHARTS = [
  ['chart-debt-aging', 'aging'],
  ['chart-debt-fee-col', 'fee-col'],
  ['chart-debt-fee-pie', 'pie'],
  ['chart-debt-months', 'months'],
  ['chart-debt-rate', 'rate'],
  ['chart-debt-fee-line', 'fee-line'],
  ['chart-debt-top', 'top']
];

function mountDebtExpandButtons() {
  DEBT_EXPAND_CHARTS.forEach(function (row) {
    const chart = document.getElementById(row[0]);
    if (!chart) return;
    const panel = chart.closest ? chart.closest('.debt-panel') : null;
    if (!panel) return;
    const head = panel.querySelector('.debt-panel-head') || panel;
    let btn = head.querySelector('.debt-expand-btn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'debt-expand-btn';
      head.appendChild(btn);
    }
    btn.textContent = t('debt_expand');
    btn.onclick = function (ev) {
      if (ev) { ev.preventDefault(); ev.stopPropagation(); }
      openDebtChartExpand(row[1]);
    };
  });
}

let debtActiveView = 'overview';
function resizeDebtCharts() {
  [debtChartFeeCol, debtChartFeePie, debtChartMonths, debtChartFeeLine, debtChartTop, debtChartAging, debtChartRate].forEach(function (c) {
    try { c && c.resize(); } catch (e) {}
  });
}
function switchDebtView(id) {
  debtActiveView = id || 'overview';
  ['overview', 'rate', 'time', 'units'].forEach(function (k) {
    const el = document.getElementById('debt-view-' + k);
    if (el) el.classList.toggle('hidden', k !== debtActiveView);
  });
  document.querySelectorAll('.debt-subtab').forEach(function (btn) {
    btn.classList.toggle('on', btn.getAttribute('data-view') === debtActiveView);
  });
  requestAnimationFrame(resizeDebtCharts);
  setTimeout(resizeDebtCharts, 80);
  if (debtActiveView === 'units') ensureDebtUnits_();
}

function formatDebtSheetMoney_(n) {
  if (n == null || n === '') return 'chưa có';
  const v = Math.round(Number(n));
  if (!isFinite(v)) return 'chưa có';
  if (!v) return '0';
  return new Intl.NumberFormat('en-US').format(v);
}

function formatDebtRatePct_(rate) {
  if (rate == null || !isFinite(rate)) return 'chưa có';
  return (Math.round(Number(rate) * 10) / 10).toFixed(1) + '%';
}

function debtRateTone_(rate) {
  if (rate == null || !isFinite(rate)) return '';
  if (rate >= 95) return 'hi';
  if (rate >= 80) return 'mid';
  return 'lo';
}

function debtRateTh_(vi, en) {
  if (currentLang === 'en') return '<div class="debt-rate-th">' + (en || vi) + '</div>';
  return '<div class="debt-rate-th">' + vi + '<span>' + en + '</span></div>';
}

function debtRateMoneyTd_(n, extra) {
  const text = formatDebtSheetMoney_(n);
  return '<td class="' + (text === 'chưa có' ? 'dash is-unknown ' : '') + (extra || '') + '">' + text + '</td>';
}

function debtRatePctTd_(rate, extra) {
  const tone = debtRateTone_(rate);
  const cls = 'rate' + (tone ? (' ' + tone) : '') + (extra ? (' ' + extra) : '');
  return '<td class="' + cls + '">' + formatDebtRatePct_(rate) + '</td>';
}

function buildDebtMonthRateRows_(feeGroup) {
  const ov = debtOverview_;
  let months = [];
  let monthMap = {};
  if (ov && ov.monthMap) {
    if (feeGroup && ov.feeMonthMap && ov.feeMonthMap[feeGroup] && Object.keys(ov.feeMonthMap[feeGroup]).length) {
      monthMap = ov.feeMonthMap[feeGroup];
      months = debtSortPeriods(Object.keys(monthMap));
    } else {
      monthMap = ov.monthMap;
      months = (ov.monthsAsc && ov.monthsAsc.length)
        ? ov.monthsAsc.slice()
        : debtSortPeriods(Object.keys(monthMap));
    }
  } else {
    const a = computeDebtAnalytics('', feeGroup || '');
    months = a.monthsAsc || [];
    monthMap = a.monthMap || {};
  }
  let cumRec = 0, cumCol = 0, cumRem = 0, colKnown = true;
  const rows = [];
  months.forEach(function (m) {
    if (!m) return;
    const s = monthMap[m] || {};
    const rec = s.rec == null || s.rec === '' ? null : Number(s.rec);
    const col = s.col == null || s.col === '' ? null : Number(s.col);
    const rem = s.rem == null || s.rem === '' ? null : Number(s.rem);
    const priorRec = cumRec;
    const priorCol = cumCol;
    const priorRem = cumRem;
    const hasPrior = priorRec || priorCol || priorRem;
    if (rec != null) cumRec += rec;
    if (col == null) colKnown = false; else cumCol += col;
    if (rem != null) cumRem += rem;
    rows.push({
      month: m,
      rec: rec,
      col: col,
      rem: rem,
      rate: rec > 0 && col != null ? Math.round((col / rec) * 1000) / 10 : null,
      priorRec: priorRec,
      priorCol: priorCol,
      priorRem: priorRem,
      priorRate: hasPrior && priorRec > 0 ? Math.round((priorCol / priorRec) * 1000) / 10 : (hasPrior ? 0 : null),
      hasPrior: !!hasPrior,
      cumRec: cumRec,
      cumCol: cumCol,
      cumRem: cumRem,
      cumRate: colKnown && cumRec > 0 ? Math.round((cumCol / cumRec) * 1000) / 10 : null
    });
  });
  return rows;
}

function renderDebtMonthRateTable() {
  const el = document.getElementById('debt-month-rate-table');
  if (!el) return;
  const filters = getDebtFilterState();
  const rows = buildDebtMonthRateRows_(filters.fee);
  if (!rows.length) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_rate_empty') + '</div>';
    return;
  }
  const last = rows[rows.length - 1];
  const totRate = last.cumRec > 0 ? last.cumRate : null;
  const selMonth = String(filters.month || '');
  let html = '<div class="debt-rate-sheet-wrap"><table class="debt-rate-sheet"><thead>';
  html += '<tr class="grp">' +
    '<th class="idx" rowspan="2">#</th>' +
    '<th class="lab" rowspan="2">' + debtRateTh_(t('debt_month'), 'Month') + '</th>' +
    '<th colspan="4">' + debtRateTh_(t('debt_rate_grp_now'), 'This month') + '</th>' +
    '<th colspan="4">' + debtRateTh_(t('debt_rate_grp_prior'), 'Prior cumulative') + '</th>' +
    '<th colspan="3">' + debtRateTh_(t('debt_rate_grp_cum'), 'Cumulative to date') + '</th>' +
    '</tr><tr class="sub">';
  const sub = [
    [t('debt_rate_col_rec'), 'Receivable', 'g-now'],
    [t('debt_rate_col_col'), 'Collected', 'g-now'],
    [t('debt_rate_col_rate'), 'Collection rate', 'g-now'],
    [t('debt_rate_col_rem'), 'Outstanding', 'g-now'],
    [t('debt_rate_col_rec'), 'Receivable', 'g-prior'],
    [t('debt_rate_col_col'), 'Collected', 'g-prior'],
    [t('debt_rate_col_rate'), 'Collection rate', 'g-prior'],
    [t('debt_rate_col_rem'), 'Outstanding', 'g-prior'],
    [t('debt_rate_col_rec'), 'Receivable', 'g-cum'],
    [t('debt_rate_col_col'), 'Collected', 'g-cum'],
    [t('debt_rate_col_rate'), 'Collection rate', 'g-cum']
  ];
  sub.forEach(function (c) {
    html += '<th class="' + c[2] + '">' + debtRateTh_(c[0], c[1]) + '</th>';
  });
  html += '</tr></thead><tbody>';
  rows.forEach(function (r, i) {
    const mAttr = JSON.stringify(String(r.month));
    const on = selMonth && String(r.month) === selMonth ? ' on' : '';
    html += '<tr class="debt-row-click' + on + '" title="' + t('debt_view_debtors_month') + '" onclick=\'openDebtMonthAptDrill(' + mAttr + ')\'>' +
      '<td class="idx">' + (i + 1) + '</td>' +
      '<td class="lab">' + esc(formatDebtMonthLabel(r.month)) + '</td>' +
      debtRateMoneyTd_(r.rec, 'g-now') +
      debtRateMoneyTd_(r.col, 'g-now') +
      debtRatePctTd_(r.rate, 'g-now') +
      debtRateMoneyTd_(r.rem, 'g-now') +
      (r.hasPrior ? debtRateMoneyTd_(r.priorRec, 'g-prior') : '<td class="dash g-prior is-unknown">chưa có</td>') +
      (r.hasPrior ? debtRateMoneyTd_(r.priorCol, 'g-prior') : '<td class="dash g-prior is-unknown">chưa có</td>') +
      (r.hasPrior ? debtRatePctTd_(r.priorRate, 'g-prior') : '<td class="dash g-prior is-unknown">chưa có</td>') +
      (r.hasPrior ? debtRateMoneyTd_(r.priorRem, 'g-prior') : '<td class="dash g-prior is-unknown">chưa có</td>') +
      debtRateMoneyTd_(r.cumRec, 'g-cum') +
      debtRateMoneyTd_(r.cumCol, 'g-cum') +
      debtRatePctTd_(r.cumRate, 'g-cum') +
      '</tr>';
  });
  html += '<tr class="foot"><td class="idx"></td><td class="lab">' +
    debtRateTh_(t('debt_rate_total'), 'Total') + '</td>' +
    debtRateMoneyTd_(last.cumRec) +
    debtRateMoneyTd_(last.cumCol) +
    debtRatePctTd_(totRate) +
    debtRateMoneyTd_(last.cumRem) +
    '<td class="dash is-unknown">chưa có</td><td class="dash is-unknown">chưa có</td><td class="dash is-unknown">chưa có</td><td class="dash is-unknown">chưa có</td>' +
    debtRateMoneyTd_(last.cumRec) +
    debtRateMoneyTd_(last.cumCol) +
    debtRatePctTd_(totRate) +
    '</tr></tbody></table></div>' +
    '<div class="debt-table-hint" style="margin-top:8px">' + t('debt_rate_note') + '</div>';
  el.innerHTML = html;
}

function renderDebtFeeTrendTable(a) {
  const el = document.getElementById('debt-fee-trend-table');
  if (!el) return;
  const filters = getDebtFilterState();
  const fees = filters.hideZero
    ? (a.feeList || []).filter(function (f) { return f.receivable || f.collected || f.remaining; })
    : (a.feeList || []);
  const months = a.monthsAsc || [];
  if (!fees.length || !months.length) {
    el.innerHTML = '<div class="debt-insight-empty">' + t('debt_fee_trend_empty') + '</div>';
    return;
  }
  const totals = {};
  fees.forEach(function (f) { totals[f.group] = 0; });
  let html = '<div class="debt-table-hint">' + t('debt_click_month') + '</div>';
  html += '<div class="debt-scroll debt-fee-trend-wrap"><table class="debt-fee-trend"><thead><tr><th>' + t('debt_month') + '</th>';
  fees.forEach(function (f) { html += '<th>' + esc(debtFeeLab(f.label)) + '</th>'; });
  html += '<th>' + t('debt_total_remaining') + '</th></tr></thead><tbody>';
  months.forEach(function (m) {
    let rowSum = 0;
    const mAttr = JSON.stringify(String(m));
    html += '<tr class="debt-row-click" title="' + t('debt_view_debtors_month') + '" onclick=\'openDebtMonthAptDrill(' + mAttr + ')\'><th>' +
      esc(formatDebtMonthLabel(m)) + '</th>';
    var rowKnown = true;
    fees.forEach(function (f) {
      const v = debtHeatValue(a.heat, m, f.group);
      if (v == null) rowKnown = false;
      else { totals[f.group] += v; rowSum += v; }
      html += '<td class="' + (v ? 'has' : '') + '">' + (v == null ? 'chưa có' : formatShort(v)) + '</td>';
    });
    html += '<td class="' + (rowKnown && rowSum ? 'has' : '') + '">' + (rowKnown ? formatDebtMoney(rowSum) : 'chưa có') + '</td></tr>';
  });
  html += '<tr class="foot"><th>' + t('debt_all') + '</th>';
  let grand = 0;
  fees.forEach(function (f) {
    grand += totals[f.group];
    html += '<td>' + formatDebtMoney(totals[f.group]) + '</td>';
  });
  html += '<td>' + formatDebtMoney(grand) + '</td></tr></tbody></table></div>';
  el.innerHTML = html;
}

function openDebtMonthAptDrill(monthKey) {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const modal = document.getElementById('debt-chart-modal');
  const title = document.getElementById('debt-chart-modal-title');
  const body = document.getElementById('debt-chart-modal-body');
  if (!modal || !body) return;
  const mk = String(monthKey || '');
  const list = (a.aptList || []).filter(function (apt) {
    return (Number((apt.months || {})[mk]) || 0) > 0;
  }).sort(function (x, y) {
    return (Number((y.months || {})[mk]) || 0) - (Number((x.months || {})[mk]) || 0);
  });
  if (title) title.textContent = t('debt_debtors_month_title') + ' ' + formatDebtMonthLabel(mk);
  if (!list.length) {
    body.innerHTML = '<div class="debt-insight-empty">' + t('debt_no_debtors_month') + '</div>';
    modal.classList.remove('hidden');
    return;
  }
  let html = '<div class="debt-table-hint mb-2">' + t('debt_drill_hint').replace('{n}', String(list.length)) + '</div>';
  html += '<div class="debt-scroll" style="max-height:min(70vh,560px)"><table class="debt-expand-table"><thead><tr>' +
    '<th>' + t('debt_col_stt') + '</th><th>' + t('debt_apt_code_short') + '</th><th>' + t('debt_apt_name_short') + '</th><th class="num">' + t('debt_month_debt') + '</th>' +
    '<th class="num">' + t('debt_total_remaining') + '</th><th class="num">' + t('debt_months_owed') + '</th><th class="num">' + t('debt_col_fee_cats') + '</th></tr></thead><tbody>';
  list.slice(0, 300).forEach(function (apt, i) {
    const key = apt.aptKey || apt.ApartmentCode;
    const keyAttr = JSON.stringify(String(key));
    html += '<tr class="debt-row-click" onclick=\'closeDebtChartExpand();openDebtDrawer(' + keyAttr + ')\'>' +
      '<td>' + (i + 1) + '</td>' +
      '<td class="mono">' + esc(apt.ApartmentCode) + '</td>' +
      '<td>' + esc(apt.ApartmentName) + '</td>' +
      '<td class="num has">' + formatDebtMoney((apt.months || {})[mk] || 0) + '</td>' +
      '<td class="num has">' + formatDebtMoney(apt.remaining) + '</td>' +
      '<td class="num">' + (apt.debtMonthCount || 0) + '</td>' +
      '<td class="num">' + (apt.owedFeeCount || 0) + '</td></tr>';
  });
  html += '</tbody></table></div>';
  body.innerHTML = html;
  modal.classList.remove('hidden');
}

function safeDebtSetOption(chart, el, option) {
  if (!chart) return;
  try {
    if (el) {
      el.style.height = '280px';
      el.style.minHeight = '280px';
      el.style.width = '100%';
    }
    if (option && option.dataZoom) option.dataZoom = cloneDebtZoom(option.dataZoom);
    chart.resize();
    chart.setOption(option, true);
    chart.resize();
  } catch (err) {
    if (el) {
      el.innerHTML = '<div style="padding:16px;color:#9f1239;font-size:12px;font-weight:700">' + t('debt_no_chart') + '</div>';
    }
  }
}

function closeDebtChartExpand() {
  const el = document.getElementById('debt-chart-modal');
  if (el) el.classList.add('hidden');
}

function openDebtChartExpand(kind) {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const modal = document.getElementById('debt-chart-modal');
  const title = document.getElementById('debt-chart-modal-title');
  const body = document.getElementById('debt-chart-modal-body');
  if (!modal || !body) return;
  if (!debtAnalyticsCache) debtAnalyticsCache = a;
  const feeSource = filters.hideZero
    ? (a.feeList || []).filter(function (f) { return f.receivable || f.collected || f.remaining; })
    : (a.feeList || []);
  const mkeys = a.monthsAsc || [];
  let html = '';
  let heading = t('debt_chart_detail');
  if (kind === 'fees' || kind === 'fee-col' || kind === 'pie') {
    heading = kind === 'pie' ? t('debt_fee_pie') : t('debt_fee_alloc');
    html = '<table class="debt-expand-table"><thead><tr><th>' + t('debt_fee_group') + '</th><th class="num">' + t('debt_receivable') + '</th><th class="num">' + t('debt_collected') + '</th><th class="num">' + t('debt_remaining_short') + '</th><th class="num">' + t('debt_pct_collected') + '</th></tr></thead><tbody>' +
      feeSource.map(function (f) {
        const pct = f.receivable ? Math.round(f.collected / f.receivable * 100) : 0;
        return '<tr><td>' + esc(debtFeeLab(f.label)) + '</td><td class="num">' + formatDebtMoney(f.receivable) +
          '</td><td class="num">' + formatDebtMoney(f.collected) + '</td><td class="num">' + formatDebtMoney(f.remaining) +
          '</td><td class="num">' + pct + '%</td></tr>';
      }).join('') + '</tbody></table>';
  } else if (kind === 'months' || kind === 'rate') {
    heading = kind === 'rate' ? t('debt_rate_months') : t('debt_trend_months');
    html = '<div class="debt-table-hint mb-2">' + t('debt_click_month_short') + '</div>';
    html += '<div class="debt-scroll" style="max-height:min(70vh,560px)"><table class="debt-expand-table"><thead><tr><th>' + t('debt_month') + '</th><th class="num">' + t('debt_receivable') + '</th><th class="num">' + t('debt_collected') + '</th><th class="num">' + t('debt_remaining_short') + '</th><th class="num">' + t('debt_pct_collected') + '</th></tr></thead><tbody>' +
      mkeys.map(function (k) {
        const s = (a.monthMap && a.monthMap[k]) || { rec: 0, col: 0, rem: 0 };
        const pct = s.rec ? Math.round(s.col / s.rec * 1000) / 10 : 0;
        const mAttr = JSON.stringify(String(k));
        return '<tr class="debt-row-click" title="' + t('debt_view_debtors_month') + '" onclick=\'openDebtMonthAptDrill(' + mAttr + ')\'><td>' +
          esc(formatDebtMonthLabel(k)) + '</td><td class="num">' + formatDebtMoney(s.rec) +
          '</td><td class="num">' + formatDebtMoney(s.col) + '</td><td class="num' + (s.rem ? ' has' : '') + '">' + formatDebtMoney(s.rem) +
          '</td><td class="num">' + pct + '%</td></tr>';
      }).join('') + '</tbody></table></div>';
  } else if (kind === 'line' || kind === 'fee-line') {
    heading = t('debt_fee_line');
    html = '<div class="debt-table-hint mb-2">' + t('debt_click_month_short') + '</div>';
    html += '<div class="debt-scroll" style="max-height:min(70vh,560px)"><table class="debt-expand-table"><thead><tr><th>' + t('debt_month') + '</th>' +
      feeSource.map(function (f) { return '<th class="num">' + esc(debtFeeLab(f.label)) + '</th>'; }).join('') +
      '</tr></thead><tbody>' +
      mkeys.map(function (k) {
        const mAttr = JSON.stringify(String(k));
        return '<tr class="debt-row-click" onclick=\'openDebtMonthAptDrill(' + mAttr + ')\'><td>' + esc(formatDebtMonthLabel(k)) + '</td>' +
          feeSource.map(function (f) {
            const v = (a.heat && a.heat[k] && a.heat[k][f.group]) || 0;
            return '<td class="num' + (v ? ' has' : '') + '">' + (v ? formatDebtMoney(v) : '—') + '</td>';
          }).join('') + '</tr>';
      }).join('') + '</tbody></table></div>';
  } else if (kind === 'top') {
    heading = t('debt_top_apts');
    const top = (a.topDebts || []).slice(0, 40);
    html = '<table class="debt-expand-table"><thead><tr><th>' + t('debt_col_stt') + '</th><th>' + t('debt_apt_code_short') + '</th><th>' + t('debt_apt_name_short') + '</th><th class="num">' + t('debt_remaining_short') + '</th><th class="num">' + t('debt_months_owed') + '</th></tr></thead><tbody>' +
      top.map(function (x, i) {
        return '<tr><td>' + (i + 1) + '</td><td>' + esc(x.ApartmentCode) + '</td><td>' + esc(x.ApartmentName) +
          '</td><td class="num">' + formatDebtMoney(x.remaining) + '</td><td class="num">' + (x.debtMonthCount || 0) + '</td></tr>';
      }).join('') + '</tbody></table>';
  } else if (kind === 'aging') {
    heading = t('debt_aging');
    html = '<table class="debt-expand-table"><thead><tr><th>' + t('debt_group') + '</th><th class="num">' + t('debt_units_count') + '</th><th class="num">' + t('debt_remaining_short') + '</th></tr></thead><tbody>' +
      (a.aging || []).map(function (b) {
        return '<tr><td>' + esc(b.label) + '</td><td class="num">' + b.count + '</td><td class="num">' + formatDebtMoney(b.remaining) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  if (title) title.textContent = heading;
  body.innerHTML = html || '<div class="debt-insight-empty">' + t('debt_no_data_short') + '</div>';
  modal.classList.remove('hidden');
}

function renderDebtDashboard() {
  const filters = getDebtFilterState();
  const a = computeDebtAnalytics(filters.month, filters.fee);
  a.yoy = computeDebtYoY(a, filters.fee);
  debtAnalyticsCache = a;
  const setTxt = function (id, v) { const el = document.getElementById(id); if (el) el.textContent = v; };
  const pct = a.rate == null ? null : Math.round(a.rate * 100);
  setTxt('debt-kpi-rate', pct == null ? 'chưa có' : pct + '%');
  const ring = document.getElementById('debt-progress-ring');
  if (ring) ring.style.setProperty('--pct', (pct || 0) + '%');
  const setDebtMoney = function (id, value) {
    var el = document.getElementById(id);
    if (!el) return;
    var missing = value == null || value === '';
    el.textContent = missing ? 'chưa có' : formatShort(Number(value));
    el.setAttribute('data-print', missing ? 'chưa có' : formatR(Number(value)));
    el.classList.add('hub-print-money');
  };
  setDebtMoney('debt-kpi-receivable', a.receivable);
  setDebtMoney('debt-kpi-actual', a.collected);
  setDebtMoney('debt-kpi-remaining', a.remaining);
  setTxt('debt-kpi-apts', String(a.aptCount));
  setTxt('debt-kpi-debtors', a.debtors == null ? 'chưa có' : String(a.debtors));
  var rateCaption = document.querySelector('#debt-progress-ring span');
  if (rateCaption) rateCaption.textContent = (debtOverview_ && debtOverview_.overdueOnly) ? 'Chỉ danh sách quá hạn. Chưa có tỷ lệ thu của cả năm.' : t('debt_rate_label');
  var prepaidLine = document.getElementById('debt-prepaid-line');
  if (prepaidLine) {
    var prepaidValue = debtOverview_ ? debtOverview_.prepaid : null;
    prepaidLine.textContent = 'Trả trước: ' + hubMoney(prepaidValue);
    prepaidLine.title = 'Không cộng vào còn phải thu.';
  }
  setTxt('debt-kpi-rows', String(a.rowCount));
  const debtTitle = document.querySelector('#tab-debt h2');
  if (debtTitle) debtTitle.textContent = 'Công nợ' + (filters.year ? (' năm ' + filters.year) : '');
  const feeLab = filters.fee
    ? ((debtFeeCatalog().find(function (c) { return c.group === filters.fee; }) || {}).label || filters.fee)
    : t('debt_all_fees_short');
  const src = (debtDbProjects || []).find(function (s) { return s.id === debtActiveDbKey; });
  setTxt('debt-hero-subtitle',
    (hubFace(src ? src.label : debtActiveProjectLabel) || t('debt_db_none')) +
    ' · ' + a.rowCount + ' dòng tháng phí' +
    (document.getElementById('debt-hide-zero') && document.getElementById('debt-hide-zero').checked ? ' · Phí không có số đang ẩn, không coi là phí bằng 0' : ''));

  renderDebtYoYStrip(a);
  renderDebtWatchlist(a);
  renderDebtPrintSummary(a, filters);
  renderDebtTotalBreakdown(a, filters.hideZero);
  renderDebtAgingCards(a);
  renderDebtHotList(a);
  renderDebtLongDebtTable();
  renderDebtFeeProgress(a);
  renderDebtHeatmapMatrix(a);
  renderDebtFeeTrendTable(a);
  renderDebtMonthRateTable();
  renderDebtAptTable();
  mountDebtExpandButtons();

  ensureEcharts().then(function () {
    const colEl = document.getElementById('chart-debt-fee-col');
    const pieEl = document.getElementById('chart-debt-fee-pie');
    const monEl = document.getElementById('chart-debt-months');
    const lineEl = document.getElementById('chart-debt-fee-line');
    const topEl = document.getElementById('chart-debt-top');
    const agingEl = document.getElementById('chart-debt-aging');
    const rateEl = document.getElementById('chart-debt-rate');
    [colEl, pieEl, monEl, lineEl, topEl, agingEl, rateEl].forEach(function (el) {
      if (!el) return;
      el.style.height = '280px';
      el.style.minHeight = '280px';
      el.style.width = '100%';
    });
    function bootChart(el, inst) {
      if (!el) return inst;
      if (inst) {
        try { if (inst.getHeight() < 40) { inst.dispose(); inst = null; } } catch (e) { inst = null; }
      }
      if (!inst) {
        try { inst = echarts.init(el); }
        catch (e) {
          try { echarts.dispose(el); inst = echarts.init(el); } catch (e2) { inst = null; }
        }
      }
      return inst;
    }
    debtChartFeeCol = bootChart(colEl, debtChartFeeCol);
    debtChartFeePie = bootChart(pieEl, debtChartFeePie);
    debtChartMonths = bootChart(monEl, debtChartMonths);
    debtChartFeeLine = bootChart(lineEl, debtChartFeeLine);
    debtChartTop = bootChart(topEl, debtChartTop);
    debtChartAging = bootChart(agingEl, debtChartAging);
    debtChartRate = bootChart(rateEl, debtChartRate);

    const feeSource = filters.hideZero
      ? a.feeList.filter(function (f) { return f.receivable > 0 || f.collected > 0 || f.remaining > 0; })
      : a.feeList;
    const mkeys = a.monthsAsc || debtSortPeriods(Object.keys(a.monthMap));
    const mlabels = mkeys.map(formatDebtMonthLabel);
    const timeZoom = debtTimeZoom(mlabels.length);
    const rateSeries = mkeys.map(function (k) {
      const slot = a.monthMap[k] || { rec: 0, col: 0 };
      return slot.rec > 0 && slot.col != null && slot.col !== '' ? Math.round((Number(slot.col) / Number(slot.rec)) * 1000) / 10 : null;
    });

    if (debtChartFeeCol) {
      const labels = feeSource.map(function (f) { return debtFeeLab(f.label); });
      debtChartFeeCol.setOption({
        color: [DEBT_METRIC_COLORS.rec, DEBT_METRIC_COLORS.col, DEBT_METRIC_COLORS.rem],
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { fontSize: 10 } },
        grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: labels, axisLabel: { fontSize: 10, interval: 0, rotate: labels.length > 4 ? 18 : 0 } },
        yAxis: { type: 'value', axisLabel: { formatter: function (v) { return formatShort(v); } } },
        series: [
          { name: t('debt_receivable'), type: 'bar', data: feeSource.map(function (f) { return f.receivable; }), itemStyle: { color: DEBT_METRIC_COLORS.rec }, barMaxWidth: 18 },
          { name: t('debt_collected'), type: 'bar', data: feeSource.map(function (f) { return f.collected; }), itemStyle: { color: DEBT_METRIC_COLORS.col }, barMaxWidth: 18 },
          { name: t('debt_remaining_short'), type: 'bar', data: feeSource.map(function (f) { return f.remaining; }), itemStyle: { color: DEBT_METRIC_COLORS.rem }, barMaxWidth: 18 }
        ]
      }, true);
      debtChartFeeCol.off('click');
      debtChartFeeCol.on('click', function (p) {
        const hit = feeSource[p.dataIndex];
        if (hit) setDebtFeeFilter(hit.group);
      });
    }
    if (debtChartFeePie) {
      const pieData = feeSource.filter(function (f) { return f.remaining > 0; }).map(function (f) {
        return { name: debtFeeLab(f.label), value: f.remaining, group: f.group };
      });
      debtChartFeePie.setOption({
        color: DEBT_CHART_COLORS,
        tooltip: { trigger: 'item', formatter: function (p) { return p.name + '<br/>' + formatDebtMoney(p.value) + ' (' + p.percent + '%)'; } },
        series: [{
          type: 'pie', radius: ['38%', '68%'],
          data: pieData,
          label: {
            fontSize: 10,
            formatter: function (p) { return p.name + '\n' + formatShort(p.value) + ' · ' + p.percent + '%'; }
          },
          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 }
        }]
      }, true);
      debtChartFeePie.off('click');
      debtChartFeePie.on('click', function (p) {
        if (p.data && p.data.group) setDebtFeeFilter(p.data.group);
      });
    }
    if (debtChartMonths) {
      try {
      debtChartMonths.setOption({
        color: [DEBT_METRIC_COLORS.rec, DEBT_METRIC_COLORS.col, DEBT_METRIC_COLORS.rem, '#f59e0b'],
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { fontSize: 10 } },
        grid: { left: 8, right: 48, top: 36, bottom: timeZoom.bottom, containLabel: true },
        dataZoom: cloneDebtZoom(timeZoom.dataZoom),
        xAxis: {
          type: 'category',
          data: mlabels,
          axisLabel: { fontSize: 10, interval: mlabels.length > 16 ? Math.ceil(mlabels.length / 12) : 0, rotate: mlabels.length > 6 ? 35 : 0 }
        },
        yAxis: [
          { type: 'value', name: t('debt_money_axis'), axisLabel: { formatter: function (v) { return formatShort(v); } } },
          { type: 'value', name: t('debt_rate_axis'), min: 0, max: 100, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } }
        ],
        series: [
          { name: t('debt_receivable'), type: 'bar', data: mkeys.map(function (k) { var s = a.monthMap[k] || {}; return s.rec == null || s.rec === '' ? null : Number(s.rec); }), itemStyle: { color: DEBT_METRIC_COLORS.rec }, barMaxWidth: 16 },
          { name: t('debt_collected'), type: 'bar', data: mkeys.map(function (k) { var s = a.monthMap[k] || {}; return s.col == null || s.col === '' ? null : Number(s.col); }), itemStyle: { color: DEBT_METRIC_COLORS.col }, barMaxWidth: 16 },
          { name: t('debt_remaining_short'), type: 'bar', data: mkeys.map(function (k) { var s = a.monthMap[k] || {}; return s.rem == null || s.rem === '' ? null : Number(s.rem); }), itemStyle: { color: DEBT_METRIC_COLORS.rem }, barMaxWidth: 16 },
          {
            name: t('debt_pct_collected'), type: 'line', yAxisIndex: 1, smooth: true, showSymbol: true, symbolSize: 7,
            data: rateSeries, itemStyle: { color: '#f59e0b' }, lineStyle: { width: 3 }
          }
        ]
      }, true);
      debtChartMonths.off('click');
      debtChartMonths.on('click', function (p) {
        const msel = document.getElementById('debt-month-filter');
        if (msel && mkeys[p.dataIndex]) { msel.value = mkeys[p.dataIndex]; renderDebtDashboard(); if (typeof hubPaintDebtStrip === 'function') hubPaintDebtStrip(); }
      });
      } catch (e) {}
    }
    if (debtChartRate) {
      debtChartRate.setOption({
        color: ['#f59e0b', DEBT_METRIC_COLORS.rem],
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { fontSize: 10 } },
        grid: { left: 8, right: 48, top: 36, bottom: timeZoom.bottom, containLabel: true },
        dataZoom: cloneDebtZoom(timeZoom.dataZoom),
        xAxis: {
          type: 'category', data: mlabels,
          axisLabel: { fontSize: 10, interval: mlabels.length > 16 ? Math.ceil(mlabels.length / 12) : 0, rotate: mlabels.length > 6 ? 35 : 0 }
        },
        yAxis: [
          { type: 'value', name: '%', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },
          { type: 'value', name: t('debt_remaining_short'), axisLabel: { formatter: function (v) { return formatShort(v); } }, splitLine: { show: false } }
        ],
        series: [
          {
            name: t('debt_pct_collected'), type: 'line', smooth: true, showSymbol: true, symbolSize: 8,
            data: rateSeries, areaStyle: { color: 'rgba(245,158,11,0.12)' }, lineStyle: { width: 3 }
          },
          {
            name: t('debt_remaining_short'), type: 'bar', yAxisIndex: 1, barMaxWidth: 14,
            data: mkeys.map(function (k) { var s = a.monthMap[k] || {}; return Number(s.rem) || 0; }),
            itemStyle: { color: 'rgba(244,63,94,0.45)', borderRadius: [4, 4, 0, 0] }
          }
        ]
      }, true);
    }
    if (debtChartAging) {
      const agingData = (a.aging || []).map(function (b) {
        return { name: b.label, value: b.remaining, count: b.count };
      }).filter(function (x) { return x.value > 0; });
      debtChartAging.setOption({
        color: ['#10b981', '#f59e0b', '#f43f5e'],
        tooltip: {
          trigger: 'item',
          formatter: function (p) {
            return p.name + '<br/>' + formatDebtMoney(p.value) + ' · ' + (p.data.count || 0) + ' ' + t('debt_units_word') + ' (' + p.percent + '%)';
          }
        },
        series: [{
          type: 'pie', radius: ['40%', '70%'], data: agingData,
          label: {
            fontSize: 10,
            formatter: function (p) { return p.name + '\n' + formatShort(p.value) + ' · ' + p.percent + '%'; }
          },
          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 }
        }]
      }, true);
    }
    if (debtChartFeeLine) {
      const lineFees = feeSource.filter(function (f) {
        return mkeys.some(function (m) { return ((a.heat[m] || {})[f.group] || 0) > 0; });
      });
      debtChartFeeLine.setOption({
        color: DEBT_CHART_COLORS,
        tooltip: { trigger: 'axis' },
        legend: { top: 0, type: 'scroll', textStyle: { fontSize: 10 } },
        grid: { left: 8, right: 12, top: 40, bottom: timeZoom.bottom, containLabel: true },
        dataZoom: cloneDebtZoom(timeZoom.dataZoom),
        xAxis: {
          type: 'category',
          data: mlabels,
          axisLabel: { fontSize: 10, interval: mlabels.length > 16 ? Math.ceil(mlabels.length / 12) : 0, rotate: mlabels.length > 6 ? 35 : 0 }
        },
        yAxis: { type: 'value', axisLabel: { formatter: function (v) { return formatShort(v); } } },
        series: lineFees.map(function (f) {
          return {
            name: debtFeeLab(f.label),
            type: 'line',
            smooth: true,
            showSymbol: true,
            symbolSize: 7,
            data: mkeys.map(function (m) { return (a.heat[m] && a.heat[m][f.group]) || 0; })
          };
        })
      }, true);
    }
    if (debtChartTop) {
      let top = a.topDebts.slice();
      if (filters.onlyDebt) top = top.filter(function (d) { return d.remaining > 0; });
      if (filters.search) {
        top = top.filter(function (d) {
          return String(d.ApartmentCode).toLowerCase().indexOf(filters.search) >= 0 ||
            String(d.ApartmentName).toLowerCase().indexOf(filters.search) >= 0;
        });
      }
      top = top.slice(0, 15).reverse();
      debtChartTop.setOption({
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        grid: { left: 8, right: 16, top: 8, bottom: 8, containLabel: true },
        xAxis: { type: 'value', axisLabel: { formatter: function (v) { return formatShort(v); } } },
        yAxis: { type: 'category', data: top.map(function (d) { return d.ApartmentCode; }), axisLabel: { fontSize: 10 } },
        series: [{ type: 'bar', data: top.map(function (d) { return d.remaining; }), itemStyle: { color: '#f43f5e', borderRadius: [0, 4, 4, 0] }, barMaxWidth: 14 }]
      }, true);
      debtChartTop.off('click');
      debtChartTop.on('click', function (p) {
        const hit = top[p.dataIndex];
        if (hit) openDebtDrawer(hit.aptKey || hit.ApartmentCode);
      });
    }
    requestAnimationFrame(function () {
      const views = document.querySelectorAll('.debt-view');
      const wasHidden = [];
      views.forEach(function (el) {
        if (el.classList.contains('hidden')) { wasHidden.push(el); el.classList.remove('hidden'); }
      });
      resizeDebtCharts();
      wasHidden.forEach(function (el) { el.classList.add('hidden'); });
      resizeDebtCharts();
    });
    if (window.hubPaintTheme) window.hubPaintTheme();
  }).catch(function () {});

  scheduleFeatherIcons();
}

function debtExcelStamp_() {
  const d = new Date();
  const p = function (n) { return (n < 10 ? '0' : '') + n; };
  return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());
}

function debtExcelFilterMetaRows_() {
  const filters = getDebtFilterState();
  const feeLabel = filters.fee
    ? ((debtFeeCatalog().find(function (c) { return c.group === filters.fee; }) || {}).label || filters.fee)
    : 'Tất cả';
  return [
    ['Bộ lọc năm', filters.year || 'Tất cả'],
    ['Bộ lọc tháng', filters.month || 'Tất cả'],
    ['Bộ lọc nhóm phí', feeLabel],
    ['Chỉ còn nợ', filters.onlyDebt ? 'Có' : 'Không'],
    ['Ẩn phí = 0', filters.hideZero ? 'Có' : 'Không'],
    ['Tìm kiếm', filters.search || '—'],
    ['Ngày xuất', new Date().toLocaleString('vi-VN')]
  ];
}

function debtExcelNewWb_(title) {
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'Demo Property — Công nợ';
  wb.created = new Date();
  wb.title = title || 'Báo cáo công nợ';
  return wb;
}

function debtExcelAddMetaSheet_(wb, title, extraRows) {
  const ws = wb.addWorksheet('Bộ lọc', { views: [{ state: 'frozen', ySplit: 1 }] });
  ws.getColumn(1).width = 28;
  ws.getColumn(2).width = 48;
  const r1 = ws.getRow(1);
  r1.getCell(1).value = title || 'Xuất dữ liệu công nợ';
  r1.getCell(1).style = EXCEL_STYLES.title;
  ws.mergeCells(1, 1, 1, 2);
  let row = 3;
  (debtExcelFilterMetaRows_().concat(extraRows || [])).forEach(function (pair) {
    const r = ws.getRow(row++);
    r.getCell(1).value = pair[0];
    r.getCell(1).font = { bold: true, size: 10, color: { argb: 'FF475569' } };
    r.getCell(2).value = pair[1];
    r.getCell(2).font = { size: 10 };
  });
  return ws;
}

function debtExcelStyleHeader_(row, colCount) {
  excelApplyRowStyle(row, EXCEL_STYLES.header, colCount);
  row.height = 22;
}

function debtExcelWriteHeaderRow_(ws, rowNum, headers) {
  const row = ws.getRow(rowNum);
  excelSetRowValues(row, headers);
  debtExcelStyleHeader_(row, headers.length);
  return row;
}

function debtExcelNumCell_(cell, v) {
  cell.value = Number(v) || 0;
  cell.numFmt = '#,##0';
  cell.alignment = { horizontal: 'right', vertical: 'middle' };
}

function debtExcelAddDetailSheet_(wb, name, headers, rows, numIdx) {
  const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
  debtExcelWriteHeaderRow_(ws, 1, headers);
  const nums = numIdx || {};
  rows.forEach(function (vals, i) {
    const row = ws.getRow(i + 2);
    vals.forEach(function (v, c) {
      const cell = row.getCell(c + 1);
      if (nums[c]) debtExcelNumCell_(cell, v);
      else {
        cell.value = v == null ? '' : v;
        cell.alignment = { vertical: 'middle', wrapText: c === 1 };
      }
      if (i % 2 === 1) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      cell.font = { size: 9 };
    });
  });
  headers.forEach(function (h, i) {
    ws.getColumn(i + 1).width = Math.min(36, Math.max(10, String(h).length + 4));
  });
  if (rows.length) {
    const tot = ws.getRow(rows.length + 2);
    tot.getCell(1).value = 'Tổng / số dòng: ' + rows.length;
    tot.getCell(1).font = { bold: true, size: 10 };
    excelApplyRowStyle(tot, EXCEL_STYLES.grand, headers.length);
  }
  return ws;
}

function debtExcelAddFeePivot_(wb, feeRows, sheetName) {
  const rows = (feeRows || []).map(function (x, i) {
    const tot = (feeRows || []).reduce(function (s, f) { return s + (Number(f.remaining) || 0); }, 0);
    const pct = tot ? Math.round(x.remaining / tot * 1000) / 10 : 0;
    return [i + 1, x.label || x.group, Number(x.remaining) || 0, Number(x.count) || 0, pct];
  });
  const ws = debtExcelAddDetailSheet_(wb, sheetName || 'Pivot_CoCauPhi',
    ['STT', 'Thành phần phí', 'Còn nợ', 'Số căn', 'Tỷ trọng %'],
    rows, { 2: true, 3: true, 4: true });
  return ws;
}

function debtExcelAddAptFeeMatrix_(wb, apts, sheetName) {
  const feeMap = {};
  (apts || []).forEach(function (apt) {
    const rem = apt.feeRem || {};
    Object.keys(rem).forEach(function (g) {
      if ((Number(rem[g]) || 0) <= 0) return;
      if (!feeMap[g]) {
        const ft = (apt.feeTotals && apt.feeTotals[g]) || {};
        feeMap[g] = ft.label || g;
      }
    });
    (apt.owedFees || []).forEach(function (f) {
      if ((Number(f.remaining) || 0) > 0) feeMap[f.group] = f.label || f.group;
    });
  });
  const groups = Object.keys(feeMap).sort(function (a, b) {
    let sa = 0, sb = 0;
    (apts || []).forEach(function (apt) {
      sa += Number((apt.feeRem && apt.feeRem[a]) || 0);
      sb += Number((apt.feeRem && apt.feeRem[b]) || 0);
    });
    return sb - sa;
  });
  const headers = ['STT', 'Mã căn', 'Tên căn', 'Số tháng nợ', 'Tổng còn nợ'].concat(groups.map(function (g) { return feeMap[g]; }));
  const rows = (apts || []).map(function (apt, i) {
    const base = [
      i + 1,
      apt.ApartmentCode || '',
      apt.ApartmentName || '',
      Number(apt.debtMonthCount) || 0,
      Number(apt.remaining) || 0
    ];
    groups.forEach(function (g) {
      base.push(Number((apt.feeRem && apt.feeRem[g]) || 0));
    });
    return base;
  });
  const numIdx = { 3: true, 4: true };
  groups.forEach(function (_, i) { numIdx[5 + i] = true; });
  return debtExcelAddDetailSheet_(wb, sheetName || 'Pivot_Can_x_Phi', headers, rows, numIdx);
}

function debtExcelAddMonthHist_(wb, apts) {
  const hist = {};
  (apts || []).forEach(function (apt) {
    const m = Number(apt.debtMonthCount) || 0;
    if (!hist[m]) hist[m] = { months: m, count: 0, remaining: 0 };
    hist[m].count += 1;
    hist[m].remaining += Number(apt.remaining) || 0;
  });
  const keys = Object.keys(hist).map(Number).sort(function (a, b) { return a - b; });
  const rows = keys.map(function (k, i) {
    return [i + 1, hist[k].months, hist[k].count, hist[k].remaining];
  });
  return debtExcelAddDetailSheet_(wb, 'Pivot_ThangNo',
    ['STT', 'Số tháng nợ', 'Số căn', 'Tổng còn nợ'], rows, { 1: true, 2: true, 3: true });
}

/** Format tháng kiểu 1.2026 (đúng mẫu Excel user). */
function debtExcelMonthDotLabel_(raw) {
  const lab = formatDebtMonthLabel(raw);
  const m = String(lab).match(/^(\d{1,2})\/(\d{4})$/);
  if (m) return String(Number(m[1])) + '.' + m[2];
  const m2 = String(raw || '').match(/^(\d{4})-(\d{1,2})/);
  if (m2) return String(Number(m2[2])) + '.' + m2[1];
  return lab;
}

/**
 * Sheet đúng mẫu user:
 *   | Mã căn | Loại phí (tím/trắng) | Tổng | 1.2026 | 2.2026 | … |
 *   mỗi căn: từng dòng phí + dòng «Tổng còn nợ», cách 1 dòng trống.
 */
function debtExcelAddHierarchicalLongDetail_(wb, apts, fallbackMonths) {
  const ws = wb.addWorksheet('Theo_Thang', {
    views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }]
  });

  const purpleFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B21B6' } };
  const purpleFont = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };
  const totRowFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } };
  const headerFont = { bold: true, size: 11, color: { argb: 'FF0F172A' } };

  const monthSet = {};
  (apts || []).forEach(function (apt) {
    debtAptMonthColumns(apt, fallbackMonths || []).forEach(function (m) { monthSet[m] = 1; });
  });
  let months = debtSortPeriods(Object.keys(monthSet));
  if (!months.length && fallbackMonths && fallbackMonths.length) {
    months = debtSortPeriods(fallbackMonths.slice());
  }

  const prefer = ['quan_ly', 'dien', 'nuoc', 'rac', 'xe', 'xe_oto'];
  const catalog = (typeof debtFeeCatalog === 'function' ? debtFeeCatalog() : []);
  const labelByGroup = {};
  catalog.forEach(function (c) { labelByGroup[c.group] = c.label; });

  function aptFeeGroups(apt) {
    const feeMap = apt.feeMonthRem || {};
    const set = {};
    Object.keys(feeMap).forEach(function (g) {
      if (Object.keys(feeMap[g] || {}).some(function (m) { return (Number(feeMap[g][m]) || 0) > 0; })) set[g] = 1;
    });
    Object.keys(apt.feeRem || {}).forEach(function (g) {
      if ((Number(apt.feeRem[g]) || 0) > 0) set[g] = 1;
    });
    Object.keys(apt.feeTotals || {}).forEach(function (g) {
      if ((Number(apt.feeTotals[g].remaining) || 0) > 0) set[g] = 1;
      if (apt.feeTotals[g].label) labelByGroup[g] = apt.feeTotals[g].label;
    });
    ['quan_ly', 'dien', 'nuoc'].forEach(function (g) { set[g] = 1; });
    const list = Object.keys(set);
    list.sort(function (a, b) {
      const ia = prefer.indexOf(a); const ib = prefer.indexOf(b);
      const pa = ia < 0 ? 999 : ia; const pb = ib < 0 ? 999 : ib;
      if (pa !== pb) return pa - pb;
      return String(labelByGroup[a] || a).localeCompare(String(labelByGroup[b] || b), 'vi');
    });
    return list;
  }

  function feeMonthVal(apt, g, m) {
    return Number((apt.feeMonthRem && apt.feeMonthRem[g] && apt.feeMonthRem[g][m]) || 0);
  }

  function feeRowTotal(apt, g) {
    let t = 0;
    months.forEach(function (m) { t += feeMonthVal(apt, g, m); });
    if (t > 0) return t;
    return Number((apt.feeRem && apt.feeRem[g]) ||
      (apt.feeTotals && apt.feeTotals[g] && apt.feeTotals[g].remaining) || 0);
  }

  const head = ws.getRow(1);
  head.getCell(1).value = '';
  head.getCell(2).value = '';
  head.getCell(3).value = 'Tổng';
  head.getCell(3).font = headerFont;
  head.getCell(3).alignment = { horizontal: 'center' };
  months.forEach(function (m, mi) {
    const cell = head.getCell(4 + mi);
    cell.value = debtExcelMonthDotLabel_(m);
    cell.font = headerFont;
    cell.alignment = { horizontal: 'center' };
  });
  head.height = 18;

  let r = 2;
  (apts || []).forEach(function (apt) {
    const code = String(apt.ApartmentCode || apt.code || apt.ApartmentName || apt.name || '').trim();
    const groups = aptFeeGroups(apt);
    const monthColSums = months.map(function () { return 0; });
    let grand = 0;

    groups.forEach(function (g) {
      const row = ws.getRow(r++);
      row.getCell(1).value = code;
      row.getCell(1).font = { size: 11 };

      const lab = labelByGroup[g] || (apt.feeTotals && apt.feeTotals[g] && apt.feeTotals[g].label) || g;
      const labCell = row.getCell(2);
      labCell.value = lab;
      labCell.fill = purpleFill;
      labCell.font = purpleFont;
      labCell.alignment = { vertical: 'middle' };

      let rowTot = 0;
      months.forEach(function (m, mi) {
        const v = feeMonthVal(apt, g, m);
        rowTot += v;
        monthColSums[mi] += v;
        const cell = row.getCell(4 + mi);
        if (v) debtExcelNumCell_(cell, v);
        else cell.value = null;
      });
      const fallbackTot = feeRowTotal(apt, g);
      if (!rowTot && fallbackTot) rowTot = fallbackTot;
      grand += rowTot;
      if (rowTot) debtExcelNumCell_(row.getCell(3), rowTot);
      else row.getCell(3).value = null;
    });

    const totRow = ws.getRow(r++);
    totRow.getCell(1).value = code;
    totRow.getCell(1).font = { size: 11, bold: true };
    const totLab = totRow.getCell(2);
    totLab.value = 'Tổng còn nợ';
    totLab.fill = totRowFill;
    totLab.font = purpleFont;
    const rem = Number(apt.remaining != null ? apt.remaining : apt.rem) || grand;
    debtExcelNumCell_(totRow.getCell(3), rem);
    totRow.getCell(3).font = { bold: true, size: 11 };
    months.forEach(function (m, mi) {
      const v = monthColSums[mi];
      if (v) {
        debtExcelNumCell_(totRow.getCell(4 + mi), v);
        totRow.getCell(4 + mi).font = { bold: true, size: 10 };
      }
    });

    r++;
  });

  ws.getColumn(1).width = 14;
  ws.getColumn(2).width = 16;
  ws.getColumn(3).width = 14;
  for (let c = 0; c < months.length; c++) ws.getColumn(4 + c).width = 11;
  return ws;
}


/** Sheet dạng dài (căn × phí × tháng) — dễ tạo Pivot Table trong Excel. */
function debtExcelAddLongFlatDetail_(wb, apts, fallbackMonths) {
  const rows = [];
  (apts || []).forEach(function (apt) {
    const months = debtAptMonthColumns(apt, fallbackMonths || []);
    const feeMap = apt.feeMonthRem || {};
    const code = apt.ApartmentCode || apt.code || '';
    const name = apt.ApartmentName || apt.name || '';
    Object.keys(feeMap).forEach(function (g) {
      const ft = (apt.feeTotals || {})[g] || {};
      const label = ft.label || g;
      months.forEach(function (m) {
        const v = Number((feeMap[g] && feeMap[g][m]) || 0);
        if (v <= 0) return;
        rows.push([
          code, name, Number(apt.debtMonthCount) || 0, label, formatDebtMonthLabel(m), m, v,
          Number(apt.remaining != null ? apt.remaining : apt.rem) || 0
        ]);
      });
    });
  });
  return debtExcelAddDetailSheet_(wb, 'ChiTiet_DangDai',
    ['Mã căn', 'Tên căn', 'Số tháng nợ', 'Loại phí', 'Tháng (nhãn)', 'Tháng (key)', 'Còn nợ tháng', 'Tổng còn nợ căn'],
    rows, { 2: true, 6: true, 7: true });
}

function debtGetFilteredApts_() {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const sort = (document.getElementById('debt-apt-sort') && document.getElementById('debt-apt-sort').value) || 'rem';
  let list = (a.aptList || []).slice();
  if (filters.onlyDebt) list = list.filter(function (x) { return (x.remaining || 0) > 0; });
  if (filters.search) {
    list = list.filter(function (x) {
      return String(x.ApartmentCode).toLowerCase().indexOf(filters.search) >= 0 ||
        String(x.ApartmentName).toLowerCase().indexOf(filters.search) >= 0 ||
        String(x.aptKey || '').toLowerCase().indexOf(filters.search) >= 0;
    });
  }
  if (sort === 'rate') list.sort(function (x, y) { return x.rate - y.rate || y.remaining - x.remaining; });
  else if (sort === 'code') list.sort(function (x, y) { return String(x.ApartmentCode).localeCompare(String(y.ApartmentCode)); });
  else list.sort(function (x, y) { return y.remaining - x.remaining; });
  return { list: list, a: a, filters: filters, sort: sort };
}

async function downloadDebtTableExcel(kind) {
  try { await ensureExcelJS(); }
  catch (e) { showToast('Không tải được thư viện Excel', 'error'); return; }
  showToast('Đang tạo file Excel…', 'info');
  try {
    if (kind === 'long') await debtDlLong_();
    else if (kind === 'longFee') await debtDlLongFee_();
    else if (kind === 'apts') await debtDlApts_();
    else if (kind === 'watch') await debtDlWatch_();
    else if (kind === 'feeTrend' || kind === 'heatmap') await debtDlFeeTrend_(kind);
    else if (kind === 'aging') await debtDlAging_();
    else if (kind === 'monthRate') await debtDlMonthRate_();
    else { showToast('Loại bảng không hỗ trợ', 'error'); return; }
    showToast('Đã tải Excel theo bộ lọc hiện tại', 'success');
  } catch (err) {
    console.error(err);
    showToast('Lỗi xuất Excel: ' + (err && err.message ? err.message : err), 'error');
  }
}

async function debtDlLong_() {
  const cache = debtLongExportCache || {};
  const apts = cache.apts || [];
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const fallbackMonths = (a && a.monthsAsc) || [];
  const title = 'Nợ tồn kéo dài — ' + (cache.path || '');
  const wb = debtExcelNewWb_(title);
  // Sheet chính duy nhất: chia cột theo tháng như bảng mở rộng trên web
  debtExcelAddHierarchicalLongDetail_(wb, apts, fallbackMonths);
  // Meta ngắn ở sheet thứ 2
  debtExcelAddMetaSheet_(wb, title, [
    ['Lớp đang chọn', cache.path || '—'],
    ['Lớp 1 / 2 / 3', [cache.meta && cache.meta.l1, cache.meta && cache.meta.l2, cache.meta && cache.meta.l3].join(' / ')],
    ['Số căn', apts.length],
    ['Tổng còn nợ nhóm', Number(cache.meta && cache.meta.remaining) || apts.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0)],
    ['Ghi chú', 'Sheet Theo_Thang: moi can / Loai phi x Thang (cot theo thang)']
  ]);
  await excelDownloadWorkbook(wb, 'NoTonKeoDai_TheoThang_' + debtExcelStamp_() + '.xlsx');
}

async function debtDlLongFee_() {
  const cache = debtLongExportCache || {};
  const apts = cache.apts || [];
  const feeRows = cache.feeRows && cache.feeRows.length ? cache.feeRows : debtAggregateFeeRows_(apts);
  const title = 'Cơ cấu phí — ' + (cache.path || 'Nợ tồn kéo dài');
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [
    ['Lớp đang chọn', cache.path || '—'],
    ['Số căn', apts.length]
  ]);
  debtExcelAddFeePivot_(wb, feeRows, 'Pivot_CoCauPhi');
  debtExcelAddAptFeeMatrix_(wb, apts, 'Pivot_Can_x_Phi');
  await excelDownloadWorkbook(wb, 'CoCauPhi_NoTon_' + debtExcelStamp_() + '.xlsx');
}

async function debtDlApts_() {
  const got = debtGetFilteredApts_();
  const list = got.list;
  const title = 'Danh sách căn hộ';
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [
    ['Sắp xếp', got.sort],
    ['Số căn', list.length]
  ]);
  debtExcelAddDetailSheet_(wb, 'DanhSachCan',
    ['STT', 'Tên căn hộ', 'Mã căn hộ', 'Phải thu', 'Đã thu', '% thu', 'Còn lại', '% nợ', 'Danh mục nợ phí', 'Số tháng nợ'],
    list.map(function (apt, i) {
      const collectPct = apt.collectPct != null ? apt.collectPct : Math.round((apt.rate || 0) * 100);
      const remainPct = apt.remainPct != null ? apt.remainPct
        : (apt.receivable > 0 ? Math.round(apt.remaining / apt.receivable * 100) : 0);
      return [i + 1, apt.ApartmentName || '', apt.ApartmentCode || '',
        Number(apt.receivable) || 0, Number(apt.collected) || 0, collectPct,
        Number(apt.remaining) || 0, remainPct, Number(apt.owedFeeCount) || 0, Number(apt.debtMonthCount) || 0];
    }),
    { 3: true, 4: true, 5: true, 6: true, 7: true, 8: true, 9: true });
  debtExcelAddFeePivot_(wb, debtAggregateFeeRows_(list), 'Pivot_CoCauPhi');
  debtExcelAddAptFeeMatrix_(wb, list.slice(0, 1500), 'Pivot_Can_x_Phi');
  await excelDownloadWorkbook(wb, 'DanhSachCan_' + debtExcelStamp_() + '.xlsx');
}

async function debtDlWatch_() {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  let list = (a.watchlist || a.priority || []).slice();
  if (!list.length) {
    list = (a.aptList || []).filter(function (x) { return (x.remaining || 0) > 0; })
      .sort(function (x, y) { return (y.remaining || 0) - (x.remaining || 0); })
      .slice(0, 50);
  }
  if (filters.search) {
    list = list.filter(function (x) {
      return String(x.ApartmentCode).toLowerCase().indexOf(filters.search) >= 0 ||
        String(x.ApartmentName).toLowerCase().indexOf(filters.search) >= 0;
    });
  }
  const title = 'Ưu tiên đôn thu';
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [['Số căn', list.length]]);
  debtExcelAddDetailSheet_(wb, 'UuTienDon',
    ['STT', 'Mã căn', 'Tên căn', 'Lý do', 'Số tháng nợ', 'Tuổi nợ', 'Còn nợ', 'Danh mục phí'],
    list.map(function (apt, i) {
      return [i + 1, apt.ApartmentCode || '', apt.ApartmentName || '',
        apt.watchReason || apt.reason || '',
        Number(apt.debtMonthCount) || 0, Number(apt.debtAgeSpan) || 0,
        Number(apt.remaining) || 0, Number(apt.owedFeeCount) || 0];
    }),
    { 4: true, 5: true, 6: true, 7: true });
  debtExcelAddFeePivot_(wb, debtAggregateFeeRows_(list), 'Pivot_CoCauPhi');
  debtExcelAddAptFeeMatrix_(wb, list, 'Pivot_Can_x_Phi');
  await excelDownloadWorkbook(wb, 'UuTienDonThu_' + debtExcelStamp_() + '.xlsx');
}

async function debtDlFeeTrend_(kind) {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const fees = filters.hideZero
    ? (a.feeList || []).filter(function (f) { return f.receivable || f.collected || f.remaining; })
    : (a.feeList || []);
  const months = a.monthsAsc || [];
  const title = kind === 'heatmap' ? 'Heatmap tháng × nhóm phí' : 'Diễn biến nợ theo nhóm phí';
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [
    ['Số tháng', months.length],
    ['Số nhóm phí', fees.length]
  ]);
  const headers = ['Tháng'].concat(fees.map(function (f) { return debtFeeLab(f.label || f.group); })).concat(['Tổng còn nợ']);
  const rows = months.map(function (m) {
    let sum = 0;
    const row = [formatDebtMonthLabel(m)];
    fees.forEach(function (f) {
      const v = (a.heat && a.heat[m] && a.heat[m][f.group]) || 0;
      sum += v;
      row.push(v);
    });
    row.push(sum);
    return row;
  });
  const numIdx = {};
  for (let i = 1; i < headers.length; i++) numIdx[i] = true;
  debtExcelAddDetailSheet_(wb, 'Pivot_Thang_x_Phi', headers, rows, numIdx);
  const feeTotRows = fees.map(function (f, i) {
    let tot = 0;
    months.forEach(function (m) { tot += (a.heat && a.heat[m] && a.heat[m][f.group]) || 0; });
    return [i + 1, debtFeeLab(f.label || f.group), tot, Number(f.remaining) || 0];
  });
  debtExcelAddDetailSheet_(wb, 'TongHop_Phi',
    ['STT', 'Nhóm phí', 'Σ còn nợ theo tháng', 'Còn nợ hiện tại'],
    feeTotRows, { 2: true, 3: true });
  await excelDownloadWorkbook(wb, (kind === 'heatmap' ? 'Heatmap_' : 'DienBienPhi_') + debtExcelStamp_() + '.xlsx');
}

async function debtDlAging_() {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  const aging = a.aging || [];
  const title = 'Aging nợ theo số tháng';
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [['Số nhóm aging', aging.length]]);
  debtExcelAddDetailSheet_(wb, 'Aging',
    ['STT', 'Nhóm', 'Số căn', 'Còn nợ', 'Tỷ trọng %'],
    aging.map(function (b, i) {
      const tot = aging.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0);
      const pct = tot ? Math.round((Number(b.remaining) || 0) / tot * 1000) / 10 : 0;
      return [i + 1, b.label || b.key || '', Number(b.count) || 0, Number(b.remaining) || 0, pct];
    }),
    { 2: true, 3: true, 4: true });
  const buckets = [
    { key: 'm1', label: '1 tháng', test: function (n) { return n === 1; } },
    { key: 'm2_3', label: '2–3 tháng', test: function (n) { return n >= 2 && n <= 3; } },
    { key: 'm4', label: '≥ 4 tháng', test: function (n) { return n >= 4; } }
  ];
  buckets.forEach(function (b) {
    const list = (a.aptList || []).filter(function (apt) {
      return (Number(apt.remaining) || 0) > 0 && b.test(Number(apt.debtMonthCount) || 0);
    }).sort(function (x, y) { return (y.remaining || 0) - (x.remaining || 0); });
    debtExcelAddDetailSheet_(wb, b.label.replace(/[^\wÀ-ỹ\-]+/g, '_').slice(0, 28),
      ['STT', 'Mã căn', 'Tên căn', 'Số tháng nợ', 'Còn nợ', 'Danh mục phí'],
      list.map(function (apt, i) {
        return [i + 1, apt.ApartmentCode || '', apt.ApartmentName || '',
          Number(apt.debtMonthCount) || 0, Number(apt.remaining) || 0, Number(apt.owedFeeCount) || 0];
      }),
      { 3: true, 4: true, 5: true });
  });
  await excelDownloadWorkbook(wb, 'AgingNo_' + debtExcelStamp_() + '.xlsx');
}

async function debtDlMonthRate_() {
  const filters = getDebtFilterState();
  const rows = buildDebtMonthRateRows_(filters.fee);
  const title = 'Tỷ lệ thu theo tháng';
  const wb = debtExcelNewWb_(title);
  debtExcelAddMetaSheet_(wb, title, [
    ['Số tháng', rows.length],
    ['Loại phí', filters.fee || 'Tất cả'],
    ['Ghi chú', 'Lũy kế tháng trước = tổng các tháng phí đứng trước dòng đó']
  ]);
  const dash = function (ok, v) { return ok ? v : '—'; };
  const pct = function (r) {
    if (r == null || !isFinite(r)) return '—';
    return (Math.round(Number(r) * 10) / 10).toFixed(1) + '%';
  };
  const body = rows.map(function (r, i) {
    return [
      i + 1,
      formatDebtMonthLabel(r.month),
      Number(r.rec) || 0,
      Number(r.col) || 0,
      pct(r.rate),
      Number(r.rem) || 0,
      dash(r.hasPrior, Number(r.priorRec) || 0),
      dash(r.hasPrior, Number(r.priorCol) || 0),
      dash(r.hasPrior, pct(r.priorRate)),
      dash(r.hasPrior, Number(r.priorRem) || 0),
      Number(r.cumRec) || 0,
      Number(r.cumCol) || 0,
      pct(r.cumRate)
    ];
  });
  if (rows.length) {
    const last = rows[rows.length - 1];
    body.push([
      '', 'Lũy kế / Total',
      Number(last.cumRec) || 0, Number(last.cumCol) || 0, pct(last.cumRate), Number(last.cumRem) || 0,
      '—', '—', '—', '—',
      Number(last.cumRec) || 0, Number(last.cumCol) || 0, pct(last.cumRate)
    ]);
  }
  debtExcelAddDetailSheet_(wb, 'TyLeThu',
    ['STT', 'Tháng',
      'Phải thu tháng', 'Đã thu tháng', 'Tỷ lệ thu tháng', 'Còn nợ tháng',
      'LK phải thu tháng trước', 'LK đã thu tháng trước', 'Tỷ lệ LK tháng trước', 'LK còn nợ tháng trước',
      'LK phải thu', 'LK đã thu', 'Tỷ lệ thu lũy kế'],
    body,
    { 2: true, 3: true, 5: true, 10: true, 11: true });
  await excelDownloadWorkbook(wb, 'TyLeThuTheoThang_' + debtExcelStamp_() + '.xlsx');
}

async function exportDebtExcelPack() {
  const filters = getDebtFilterState();
  const a = debtAnalyticsCache || computeDebtAnalytics(filters.month, filters.fee);
  if (!a.yoy) a.yoy = computeDebtYoY(a, filters.fee);
  const month = a.month || 'ALL';
  const feeLabel = filters.fee
    ? ((debtFeeCatalog().find(function (c) { return c.group === filters.fee; }) || {}).label || filters.fee)
    : 'Tất cả';
  try { await ensureXLSX(); } catch (e) { showToast('Không tải được thư viện Excel', 'error'); return; }
  let aptRows = (a.aptList || []).slice();
  if (filters.onlyDebt) aptRows = aptRows.filter(function (x) { return (x.remaining || 0) > 0; });
  if (filters.search) {
    aptRows = aptRows.filter(function (x) {
      return (String(x.ApartmentCode || '') + ' ' + String(x.ApartmentName || '')).toLowerCase().indexOf(filters.search) >= 0;
    });
  }
  const feeRows = filters.hideZero
    ? (a.feeList || []).filter(function (f) { return f.receivable || f.collected || f.remaining; })
    : (a.feeList || []);
  const kpi = [
    ['BÁO CÁO CÔNG NỢ THEO THỜI ĐIỂM'],
    ['Năm', filters.year || 'Tất cả'],
    ['Bộ lọc tháng', month],
    ['Bộ lọc nhóm phí', feeLabel],
    ['Chỉ còn nợ', filters.onlyDebt ? 'Có' : 'Không'],
    ['Ẩn phí = 0', filters.hideZero ? 'Có' : 'Không'],
    ['Tòa', debtActiveProjectLabel || ''],
    ['Nguồn', 'database Hub'],
    ['Xuất lúc', new Date().toLocaleString('vi-VN')],
    [],
    ['Chỉ số', 'Giá trị'],
    ['Phải thu', a.receivable],
    ['Đã thu', a.collected],
    ['Còn phải thu', a.remaining],
    ['Tiến độ %', Math.round((a.rate || 0) * 100)],
    ['Số căn', a.aptCount],
    ['Căn còn nợ', a.debtors]
  ];
  if (a.yoy) {
    kpi.push([], ['So sánh YoY vs ' + a.yoy.year, '']);
    kpi.push(['Δ Phải thu', a.yoy.dRec.abs]);
    kpi.push(['Δ Đã thu', a.yoy.dCol.abs]);
    kpi.push(['Δ Còn nợ', a.yoy.dRem.abs]);
    kpi.push(['Δ % thu (điểm %)', a.yoy.dRate.abs]);
  }
  const fees = [['Nhóm phí', 'Phải thu', 'Đã thu', 'Còn nợ', '% thu', 'Còn giá mới', 'Còn giá cũ/2026']].concat(
    feeRows.map(function (f) {
      return [f.label, f.receivable, f.collected, f.remaining,
        f.receivable ? Math.round(f.collected / f.receivable * 100) : 0, f.partsNew || 0, f.partsOld || 0];
    })
  );
  const apts = [['Mã CH', 'Tên CH', 'Số tháng nợ', 'Tuổi nợ (span)', 'Phải thu', 'Đã thu', 'Còn nợ', '%', 'Nhóm phí chính']].concat(
    aptRows.map(function (x) {
      return [x.ApartmentCode, x.ApartmentName, x.debtMonthCount || 0, x.debtAgeSpan || 0,
        x.receivable, x.collected, x.remaining, Math.round((x.rate || 0) * 100), x.topFee || ''];
    })
  );
  const aging = [['Nhóm aging', 'Số căn', 'Còn nợ']].concat(
    (a.aging || []).map(function (b) { return [b.label, b.count, b.remaining]; })
  );
  const longRows = [['Lớp 1', 'Mã CH', 'Tên CH', 'Số tháng nợ', 'Tuổi nợ', 'Còn nợ', 'Số loại phí']];
  ((a.longDebt && (a.longDebt.tiers || a.longDebt.buckets)) || []).forEach(function (b) {
    (b.apts || []).forEach(function (x) {
      longRows.push([b.label, x.ApartmentCode, x.ApartmentName, x.debtMonthCount || 0, x.debtAgeSpan || 0, x.remaining, x.owedFeeCount || 0]);
    });
  });
  const watch = [['STT', 'Mã CH', 'Tên CH', 'Lý do', 'Số tháng nợ', 'Tuổi nợ', 'Còn nợ']].concat(
    (a.watchlist || []).map(function (x, i) {
      return [i + 1, x.ApartmentCode, x.ApartmentName, x.watchReason || '', x.debtMonthCount || 0, x.debtAgeSpan || 0, x.remaining];
    })
  );
  const yoySheet = [['Chỉ số', 'Năm hiện tại', 'Năm trước', 'Δ tuyệt đối', 'Δ %']];
  if (a.yoy) {
    yoySheet.push(['Phải thu', a.receivable, a.yoy.receivable, a.yoy.dRec.abs, a.yoy.dRec.pct]);
    yoySheet.push(['Đã thu', a.collected, a.yoy.collected, a.yoy.dCol.abs, a.yoy.dCol.pct]);
    yoySheet.push(['Còn nợ', a.remaining, a.yoy.remaining, a.yoy.dRem.abs, a.yoy.dRem.pct]);
    yoySheet.push(['% thu', Math.round((a.rate || 0) * 100), Math.round((a.yoy.rate || 0) * 100), a.yoy.dRate.abs, a.yoy.dRate.pct]);
  } else {
    yoySheet.push(['(Chọn filter Năm để có YoY)', '', '', '', '']);
  }
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(kpi), 'TongQuan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(fees), 'NhomPhi');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(apts), 'TungCan');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aging), 'Aging');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(longRows), 'NoKeoDai');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(watch), 'UuTienDon');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(yoySheet), 'YoY');
  XLSX.writeFile(wb, [String(hubFace(debtActiveProjectLabel) || 'Cong_no').replace(/[\\/:*?"<>|]/g, '_'), String(filters.year || 'moi-nam'), 'Cong_no', new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')].join('_') + '.xlsx');
  showToast('Đã xuất Excel công nợ (đầy đủ)', 'success');
}

async function exportDebtReportHtml() {
  if (!(debtRowsData || []).length && debtActiveDbKey) {
    showLoading('Đang tải chi tiết để xuất HTML…');
    try {
      const res = await runGas('getDebtData', {
        dbKey: debtActiveDbKey,
        user: currentUser || '',
        wire: 'packed',
        year: requestedDebtYear_() ? requestedDebtYear_() : 'all'
      });
      if (!res || !res.success) {
        hideLoading();
        showToast((res && res.error) || 'Không tải được chi tiết công nợ', 'error');
        return;
      }
      debtRowsData = hydrateDebtRows_(res);
    } catch (eExp) {
      hideLoading();
      showToast(eExp && eExp.message ? eExp.message : String(eExp), 'error');
      return;
    }
    hideLoading();
  }
  const filters = getDebtFilterState();
  const months = debtSortPeriods(Array.from(new Set((debtRowsData || []).map(function (r) {
    return String(r.FeeMonth || '');
  }).filter(Boolean))));
  const catalog = debtFeeCatalog();
  const compactRows = (debtRowsData || []).map(function (r) {
    return {
      c: String(r.ApartmentCode || ''),
      n: String(r.ApartmentName || ''),
      m: String(r.FeeMonth || ''),
      r: Number(r.Receivable) || 0,
      o: Number(r.Collected) || 0,
      e: Number(r.RemainingDebt) || 0,
      f: typeof r.FeesJson === 'object' ? JSON.stringify(r.FeesJson || {}) : (r.FeesJson || '{}')
    };
  });
  const srcMeta = (debtDbProjects || []).find(function (s) { return s.id === debtActiveDbKey; });
  const payload = {
    rows: compactRows, catalog: catalog, months: months,
    exportedAt: new Date().toLocaleString('vi-VN'), user: currentUser || '',
    project: (function () {
      try { if (typeof syncDebtActiveDbFromUi === 'function') syncDebtActiveDbFromUi(); } catch (e) {}
      var sel = document.getElementById('debt-project-filter');
      var fromSel = sel && sel.selectedIndex >= 0 ? String(sel.options[sel.selectedIndex].text || '').trim() : '';
      var hit = (debtDbProjects || []).find(function (x) { return x.id === debtActiveDbKey; });
      var bad = !fromSel || fromSel.indexOf('Chọn Database') === 0 || fromSel.indexOf('Select Database') === 0 || fromSel.indexOf('Chưa có') === 0;
      return (hit && hit.label) || debtActiveProjectLabel || (!bad ? fromSel : '') || (srcMeta && srcMeta.label) || '';
    })(),
    sourceName: (function () {
      var hit = (debtDbProjects || []).find(function (x) { return x.id === debtActiveDbKey; });
      return (hit && hit.label) || debtActiveProjectLabel || (srcMeta && srcMeta.label) || '';
    })(),
    sourceId: debtActiveDbKey || '',
    init: { year: filters.year || '', month: filters.month || '', fee: filters.fee || '', onlyDebt: !!filters.onlyDebt, hideZero: filters.hideZero !== false, search: '' }
  };
  const css = ":root{--ink:#0f172a;--muted:#64748b;--line:#e2e8f0;--soft:#f8fafc;--v:#4f46e5}\n*{box-sizing:border-box}\nbody{margin:0;font:13px/1.45 Segoe UI,system-ui,sans-serif;background:#f1f5f9;color:var(--ink)}\n.wrap{max-width:1200px;margin:0 auto;padding:20px 16px 48px}\n.topbar{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:flex-start;margin-bottom:10px}\n.topbar h1{margin:0;font-size:22px;letter-spacing:-.02em;color:#0f172a}.topbar .project{margin:4px 0 0;font-size:14px;font-weight:700;color:#1e3a5f;letter-spacing:-.01em}.topbar .project:empty{display:none}\n.topbar .meta{font-size:11px;color:#64748b;margin-top:4px}\n.btn{border:0;border-radius:10px;padding:8px 12px;font-weight:800;cursor:pointer;background:#0f172a;color:#fff}\n.btn.ghost{background:#fff;color:#334155;border:1px solid #e2e8f0}\n.sticky-chrome{position:sticky;top:0;z-index:40;background:#f1f5f9;padding:8px 0 10px;margin:0 0 12px}.filters{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;background:rgba(255,255,255,.96);backdrop-filter:blur(8px);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:10px;box-shadow:0 1px 2px rgba(15,23,42,.04)}\n.fi{display:flex;flex-direction:column;gap:4px;min-width:130px}\n.fi.grow{flex:1;min-width:160px}\n.fi label{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:#64748b}\n.fi select,.fi input{border:1px solid #e2e8f0;border-radius:10px;padding:7px 10px;background:#fff;font-size:12px;color:#0f172a}\n.fi select:focus,.fi input:focus{outline:none;border-color:#818cf8;box-shadow:0 0 0 3px rgba(99,102,241,.18)}\n.checks{display:flex;gap:8px;flex-wrap:wrap;align-items:center}\n.checks label{display:inline-flex;gap:5px;align-items:center;font-size:11px;font-weight:700;color:#334155;background:var(--soft);border:1px solid var(--line);border-radius:999px;padding:6px 10px}\n.checks input{accent-color:#4f46e5}\n.hero{display:grid;grid-template-columns:140px 1fr;gap:16px;align-items:center;background:radial-gradient(520px 160px at 100% 0%,rgba(16,185,129,.22),transparent 55%),radial-gradient(420px 140px at 0% 100%,rgba(99,102,241,.28),transparent 50%),linear-gradient(135deg,#0f172a 0%,#1e293b 58%,#334155 100%);color:#fff;border-radius:18px;padding:18px;margin-bottom:12px;box-shadow:0 16px 36px -18px rgba(15,23,42,.55)}\n.ring{width:120px;height:120px;border-radius:50%;background:conic-gradient(#34d399 var(--pct,0%),rgba(255,255,255,.18) 0);display:grid;place-items:center;position:relative;margin:0 auto}\n.ring:after{content:\"\";position:absolute;inset:12px;border-radius:50%;background:#0f172a}\n.ring b{position:relative;z-index:1;font-size:26px;color:#fff}\n.ring small{position:relative;z-index:1;display:block;font-size:9px;color:#cbd5e1;text-transform:uppercase}\n.kpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}\n.kpi{background:rgba(255,255,255,.12);border:1px solid rgba(255,255,255,.16);border-radius:12px;padding:9px 11px}\n.kpi span{display:block;font-size:9px;font-weight:800;color:#cbd5e1;text-transform:uppercase}\n.kpi b{font-size:16px;color:#fff}\n.kpi.light{background:#f8fafc;border:1px solid #e2e8f0}\n.kpi.light span{color:#64748b}\n.kpi.light b{color:#0f172a}\n.subnav{display:flex;flex-wrap:wrap;gap:6px;padding:4px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;width:fit-content;margin-bottom:0;box-shadow:0 8px 20px -16px rgba(15,23,42,.45)}\n.subtab{border:0;background:transparent;color:#475569;border-radius:10px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer}\n.subtab:hover{background:#f1f5f9;color:#0f172a}\n.subtab.on{background:#0f172a;color:#fff}\n.view.hidden{display:none!important}\n.view{margin-bottom:8px}\n.grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:0 0 14px}\n.grid2{display:grid;grid-template-columns:1.15fr .85fr;gap:12px;margin:0 0 14px}\n.card{background:#fff;border:1px solid var(--line);border-radius:14px;padding:14px;box-shadow:0 1px 2px rgba(15,23,42,.04);margin-bottom:14px}\n.card h2{margin:0 0 10px;font-size:13px;color:#0f172a;display:flex;justify-content:space-between;align-items:center;gap:8px}\n.card h2 em{font-style:normal;font-size:10px;color:#64748b;font-weight:700}\n.chart{height:260px;width:100%}\n.break .bh{display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid #f1f5f9;padding-bottom:10px;margin-bottom:8px}\n.break .bh span{font-size:10px;font-weight:800;text-transform:uppercase;color:#475569;display:block}\n.break .bh b{font-size:18px;color:#0f172a}\n.br{margin:0 0 8px;padding:6px;border-radius:8px;cursor:pointer}\n.br:hover{background:#f8fafc}\n.br.zero{opacity:.4}\n.bt{display:flex;align-items:center;gap:6px;font-size:11px;margin-bottom:4px}\n.bt b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}\n.bt span{margin-left:auto;white-space:nowrap}\n.bt em{font-style:normal;margin-left:5px;padding:1px 6px;border-radius:999px;background:#eef2ff;font-size:10px;font-weight:800;color:#4338ca}\n.rk{width:18px;height:18px;border-radius:6px;display:inline-grid;place-items:center;font-size:9px;font-weight:800;background:#eef2ff;color:#4338ca}\n.btr{height:8px;background:#f1f5f9;border-radius:99px;overflow:hidden}\n.btr i{display:block;height:100%;background:linear-gradient(90deg,#4f46e5,#38bdf8)}\ntable{width:100%;border-collapse:collapse;font-size:11px}\nth,td{padding:8px;border-bottom:1px solid #f1f5f9;text-align:left}\nth{background:#0f172a;color:#e2e8f0;font-size:10px;text-transform:uppercase}\ntd.num,th.num{text-align:right;font-variant-numeric:tabular-nums}\ntr.apt{cursor:pointer}\ntr.apt:hover,tr.apt.open{background:#f8fafc}\ntr.child td{background:#fff;border-left:3px solid #c7d2fe}\n.c-col{color:#047857}.c-rem{color:#be123c}\n.ages{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}\n.age{border:1px solid #e2e8f0;border-radius:12px;padding:10px;background:#fff}\n.age .lab{font-size:10px;font-weight:800;text-transform:uppercase;color:#64748b}\n.age .val{font-size:16px;font-weight:800;margin-top:2px}\n.age .sub{font-size:10px;color:#64748b}\n.age.ok .lab{color:#047857}.age.warn .lab{color:#b45309}.age.crit .lab{color:#be123c}\n.hots{display:grid;gap:6px;max-height:280px;overflow:auto}\n.hot{display:grid;grid-template-columns:22px 1fr auto;gap:8px;align-items:center;border:1px solid #ffe4e6;background:#fff;border-radius:10px;padding:8px 10px;cursor:pointer;text-align:left;width:100%}\n.hot:hover{background:#fff1f2}\n.hot b{display:block;font-size:11px;color:#9f1239}\n.hot em{font-style:normal;font-size:10px;color:#64748b}\n.hot strong{color:#e11d48;font-size:11px}\n.hot .rk{background:#fff1f2;color:#e11d48}\n.empty{font-size:11px;color:#94a3b8;text-align:center;padding:24px 8px}\n.fee-trend{width:100%;border-collapse:separate;border-spacing:0;font-size:11px;min-width:720px}\n.fee-trend th,.fee-trend td{padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}\n.fee-trend thead th{position:sticky;top:0;background:#0f172a;color:#e2e8f0;font-size:10px;text-transform:uppercase;font-weight:700;z-index:1}\n.fee-trend th:first-child,.fee-trend td:first-child{text-align:left}\n.fee-trend tbody th{color:#334155;font-weight:700;background:#fff}\n.fee-trend td.has{color:#be123c;font-weight:700;background:#fff1f2}\n.fee-trend tr.foot th,.fee-trend tr.foot td{background:#f8fafc;font-weight:800;color:#0f172a}\n.drawer{position:fixed;inset:0;background:rgba(15,23,42,.4);display:none;justify-content:flex-end;z-index:40}\n.drawer.on{display:flex}\n.panel{width:min(480px,100%);background:#fff;padding:16px;overflow:auto}\n.fee-card{border:1px solid #e2e8f0;border-radius:12px;padding:10px;margin-top:8px;background:#fff}\n.fee-t{font-weight:800;color:#0f172a;margin-bottom:4px}\n.fee-m{font-size:11px;color:#64748b}\n.long-fee-panel{border:2px solid #f59e0b;border-radius:14px;background:#fffbeb;padding:12px;margin:0 0 12px}\n.long-fee-title{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:#92400e;margin-bottom:8px}\n.long-fee-table{width:100%;border-collapse:collapse;font-size:11px;background:#fff;border:1px solid #fde68a;border-radius:12px;overflow:hidden}\n.long-fee-table th,.long-fee-table td{padding:8px 10px;border-bottom:1px solid #fef3c7;text-align:left}\n.long-fee-table th{background:#fffbeb;color:#92400e;font-size:10px;text-transform:uppercase}\n.long-fee-table td.num,.long-fee-table th.num{text-align:right;font-variant-numeric:tabular-nums}\n.long-fee-table tr.foot td{font-weight:800;background:#fef3c7;color:#92400e}\n@media print{.filters,.topbar .btn,.drawer,.subnav{display:none!important}.view.hidden{display:block!important}}\n.ltabs{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px}\n.ltab{border:1px solid #fde68a;background:#fffbeb;color:#92400e;border-radius:999px;padding:7px 12px;font-size:11px;font-weight:800;cursor:pointer;display:inline-flex;gap:8px;align-items:center}\n.ltab span{font-size:10px;font-weight:700;color:#b45309;background:#fff;border-radius:999px;padding:2px 7px}\n.ltab.on{background:#b45309;border-color:#b45309;color:#fff}\n.ltab.on span{background:rgba(255,255,255,.18);color:#fef3c7}\n.long-detail td{background:#fffbeb;padding:10px}\n.mx-wrap{overflow:auto;max-width:100%;max-height:360px;border:1px solid #fde68a;border-radius:12px;background:#fff;scrollbar-width:auto;scrollbar-color:#64748b #e2e8f0}\n.mx{width:100%;border-collapse:separate;border-spacing:0;font-size:10px;min-width:860px}\n.mx th,.mx td{padding:7px 8px;border-bottom:1px solid #fef3c7;border-right:1px solid #fef3c7;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}\n.mx thead th{background:#fffbeb;color:#92400e;font-size:9px;text-transform:uppercase;text-align:center}\n.mx tbody th{text-align:left;background:#fffbeb;color:#78350f;font-weight:700}\n.mx td.has{color:#be123c;font-weight:700;background:#fff1f2}\n.mx .tot,.mx tr.foot th,.mx tr.foot td{background:#fef3c7;font-weight:800;color:#92400e}\n@media(max-width:900px){.hero,.grid2,.grid3,.kpis,.ages{grid-template-columns:1fr}.subnav{top:auto}}.card h2 .exp{margin-left:auto;flex:0 0 auto}.exp{display:inline-flex;align-items:center;border:1px solid #0f172a;background:#0f172a;color:#fff;border-radius:999px;padding:4px 10px;font-size:11px;font-weight:800;cursor:pointer;white-space:nowrap}.exp.light{background:#fff;color:#0f172a;border-color:#e2e8f0}.xmodal{position:fixed;inset:0;z-index:50;background:rgba(15,23,42,.45);display:none;align-items:center;justify-content:center;padding:24px}.xmodal.on{display:flex}.xpanel{width:min(1100px,96vw);max-height:88vh;background:#fff;border-radius:16px;padding:16px 18px;display:flex;flex-direction:column;box-shadow:0 24px 60px rgba(15,23,42,.28)}.xhead{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px}.xhead h3{margin:0;font-size:14px;color:#0f172a}#x-body{overflow:auto;max-height:calc(88vh - 72px)}.xt{width:100%;border-collapse:collapse;font-size:12px;min-width:640px}.xt th,.xt td{padding:8px 10px;border-bottom:1px solid #f1f5f9;white-space:nowrap;text-align:left}.xt th{background:#0f172a;color:#e2e8f0;position:sticky;top:0;font-size:10px;text-transform:uppercase}.xt .num{text-align:right;font-variant-numeric:tabular-nums}.xt td.has{color:#be123c;font-weight:700}.yoy{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:12px 14px;margin-bottom:12px}.yoy.hidden{display:none!important}.yoy-h{font-size:11px;font-weight:800;color:#334155;text-transform:uppercase;margin-bottom:8px}.yoy-g{display:grid;grid-template-columns:repeat(4,1fr);gap:8px}.yoy-g>div{background:#f8fafc;border-radius:12px;padding:10px 12px}.yoy-g span{display:block;font-size:10px;font-weight:700;color:#64748b;text-transform:uppercase}.yoy-g b{display:block;font-size:16px;margin-top:2px}.delta{display:inline-block;margin-top:4px;font-size:11px;font-weight:800}.delta.up{color:#be123c}.delta.down{color:#047857}.tag{display:inline-block;padding:2px 8px;border-radius:999px;background:#ffedd5;color:#c2410c;font-size:10px;font-weight:800}.heat{width:100%;border-collapse:separate;border-spacing:3px;font-size:10px;min-width:480px}.heat th,.heat td{padding:7px 8px;text-align:center;border-radius:8px}.heat thead th,.heat tbody th{background:#f8fafc;color:#334155}.heat td.has{background:#fff1f2;color:#be123c;font-weight:700}@media(max-width:900px){.yoy-g{grid-template-columns:1fr 1fr}}@media print{.xmodal,.exp{display:none!important}}\n\n.debt-scroll{overflow:auto;scrollbar-width:thin;scrollbar-color:#94a3b8 transparent}\n.debt-scroll::-webkit-scrollbar{width:4px;height:4px}\n.debt-scroll::-webkit-scrollbar-thumb{background:#94a3b8;border-radius:999px}\n.debt-scroll::-webkit-scrollbar-track{background:transparent}\n.hint{font-size:10px;color:#64748b;margin:0 0 8px;font-weight:600}\n.row-click{cursor:pointer}\n.row-click:hover{background:#f1f5f9!important}\n.fee-trend-wrap{max-height:420px;border:1px solid #e2e8f0;border-radius:12px;background:#fff}\n.mx-wrap{overflow:auto;max-width:100%;max-height:320px;border:1px solid #e2e8f0;border-radius:12px;background:#fff;scrollbar-width:thin;scrollbar-color:#94a3b8 transparent}\n.mx-wrap::-webkit-scrollbar{width:4px;height:4px}\n.mx-wrap::-webkit-scrollbar-thumb{background:#94a3b8;border-radius:999px}\n.mx{width:max-content;min-width:100%;border-collapse:separate;border-spacing:0;font-size:10px}\n.mx th,.mx td{padding:7px 8px;border-bottom:1px solid #e2e8f0;border-right:1px solid #f1f5f9;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}\n.mx thead th{background:#0f172a;color:#e2e8f0;font-size:9px;text-transform:uppercase;text-align:center;position:sticky;top:0;z-index:2}\n.mx tbody th{text-align:left;background:#f8fafc;color:#334155;font-weight:700;position:sticky;left:0;z-index:1}\n.mx thead th:first-child{position:sticky;left:0;z-index:3;text-align:left}\n.mx td.has{color:#be123c;font-weight:700;background:#fff1f2}\n.mx .tot,.mx thead th.tot{background:#f1f5f9;font-weight:800;color:#0f172a;position:sticky;right:0}\n.mx thead th.tot{background:#1e293b;color:#e2e8f0;z-index:3}\n.mx tr.foot th,.mx tr.foot td{background:#f8fafc;font-weight:800}\n.fee-trend thead th{background:#0f172a;color:#e2e8f0}\n.xt thead th{background:#0f172a;color:#e2e8f0}\n.fee-trend th:first-child,.fee-trend td:first-child{position:sticky;left:0;background:#fff;z-index:2}\n.fee-trend thead th:first-child{background:#0f172a;z-index:3}\n.card{box-shadow:0 1px 2px rgba(15,23,42,.04),0 10px 28px -14px rgba(15,23,42,.16)!important}.ltabs{gap:8px}.ltab{flex-direction:column;align-items:flex-start;gap:5px;min-width:112px;border-radius:12px;box-shadow:0 1px 2px rgba(146,64,14,.06);background:#fff}.ltab .ltop{display:flex;flex-wrap:wrap;gap:6px;align-items:baseline}.ltab .ltop b{font-size:12px;font-weight:800}.ltab .ltop i{font-style:normal;font-size:10px;font-weight:700;color:#b45309;background:#fffbeb;border:1px solid #fde68a;border-radius:999px;padding:1px 7px}.ltab .lmeta{font-size:10px;font-weight:700;color:#92400e}.ltab.on{background:linear-gradient(180deg,#b45309,#92400e);box-shadow:0 8px 18px -10px rgba(146,64,14,.65)}.ltab.on .ltop i{background:rgba(255,255,255,.16);border-color:rgba(255,255,255,.22);color:#fef3c7}.ltab.on .lmeta{color:#fde68a}.long-fee-panel{box-shadow:0 6px 18px -12px rgba(146,64,14,.35)}.dl-btn{display:inline-flex;align-items:center;gap:4px;border:1px solid #e2e8f0;background:#fff;color:#334155;border-radius:999px;padding:4px 10px;font-size:10px;font-weight:800;cursor:pointer;margin-left:8px}.dl-btn:hover{border-color:#c7d2fe;background:#eef2ff;color:#3730a3}.long-fee-title{display:flex;align-items:center;justify-content:space-between;gap:8px}.lang-sw{display:inline-flex;align-items:center;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:2px;cursor:pointer}.lang-sw span{padding:6px 10px;font-size:10px;font-weight:800;color:#94a3b8;border-radius:8px}.lang-sw span.on{background:#0f172a;color:#fff}.topbar-actions{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.mx-wrap::-webkit-scrollbar{width:10px;height:10px}.mx-wrap::-webkit-scrollbar-track{background:#e2e8f0;border-radius:8px}.mx-wrap::-webkit-scrollbar-thumb{background:#64748b;border-radius:8px;border:2px solid #e2e8f0}.mx th,.mx td{min-width:72px}.mx tbody th,.mx thead th:first-child{min-width:140px}";
  const clientJs = "(function () {\n  var EX_LANG = localStorage.getItem('demoPropertyLang') || 'vi';\n  var EX_I18N = {\n    vi: { title:'Công nợ theo thời điểm', print:'In / PDF', year:'Năm', feeMonth:'Tháng phí', feeType:'Loại phí', search:'Tìm căn', searchPh:'Mã / tên căn hộ', onlyDebt:'Chỉ còn nợ', hideZero:'Ẩn phí = 0', overview:'Tổng quan', time:'Theo thời gian', units:'Căn hộ & đôn thu', receivable:'Phải thu', collected:'Đã thu', remaining:'Còn nợ', remainingShort:'Còn lại', rate:'Đã thu / Phải thu', ratePct:'% đã thu', apts:'Số căn', debtors:'Căn còn nợ', rows:'Dòng dữ liệu', trend:'Xu hướng công nợ theo tháng', rateTitle:'Tỷ lệ thu theo tháng', expand:'Mở rộng', refresh:'Refresh', allYears:'Tất cả năm', allMonths:'Tất cả tháng', allFees:'Tất cả loại phí', bil:'tỷ', mil:'tr', thou:'k', aging:'Tuổi nợ', hot:'Căn nóng — nợ tăng liên tục', feeAlloc:'Phân bổ theo nhóm phí', feePie:'Phân bổ nợ theo danh mục', feeLine:'Diễn biến nợ theo nhóm phí', feeTrendTable:'Bảng diễn biến nợ theo nhóm phí', heatmap:'Heatmap tháng × nhóm phí', topApts:'Top căn còn nợ', long:'Nợ tồn kéo dài', watch:'Ưu tiên đôn thu', aptList:'Danh sách căn hộ', longFee:'Cơ cấu phí trong nhóm', totalRec:'Tổng phải thu', totalCol:'Tổng đã thu', totalRem:'Tổng còn lại', exported:'Xuất', monthWord:'Tháng', unitsWord:'căn', all:'Tất cả',feeComponent:'Thành phần phí',share:'Tỷ trọng',groupTotal:'Tổng nhóm',colStt:'STT',aptName:'Tên căn hộ',aptCode:'Mã căn hộ',aptCodeShort:'Mã căn',aptNameShort:'Tên căn',monthsOwed:'Số tháng nợ',feeCats:'Danh mục nợ phí',feeCatsShort:'Danh mục phí',monthDebt:'Nợ tháng này',totalDebt:'Tổng còn nợ',reason:'Lý do',feeGroup:'Nhóm phí',group:'Nhóm',monthTotal:'Tổng tháng',total:'Tổng',emptyFeeMix:'Không có thành phần phí trong nhóm này',excelBtn:'↓ Excel',aging1:'1 tháng',aging2_3:'2–3 tháng',aging4:'≥ 4 tháng',longUnder1:'Dưới 1 năm',long1to2:'1–2 năm',longOver2:'Trên 2 năm',longHint1:'1–12 tháng',longHint2:'13–24 tháng',longHint3:'> 24 tháng',emptyDebtors:'Chưa có căn còn nợ',hotWindow:'Cửa sổ',hotNeedMonths:'Cần ≥ 2 tháng',unitsWordShort:'căn',yoyCompare:'So sánh vs năm',tier1:'LỚP 1',tier2:'LỚP 2',tier3:'LỚP 3',clickMonth:'Click một tháng để xem danh sách căn còn nợ',noHeat:'Chưa có heatmap',noFeeTrend:'Chưa có diễn biến nợ theo nhóm phí',scrollHint:'Kéo ngang để xem đủ',remainWord:'Còn',feeRec:'Phải thu',feeCol:'Đã thu',projectLabel:'Dự án',dbLabel:'Database' },\n    en: { title:'Receivables as of date', print:'Print / PDF', year:'Year', feeMonth:'Fee month', feeType:'Fee type', search:'Search unit', searchPh:'Unit code / name', onlyDebt:'Outstanding only', hideZero:'Hide fee = 0', overview:'Overview', time:'By time', units:'Units & collection', receivable:'Receivable', collected:'Collected', remaining:'Outstanding', remainingShort:'Remaining', rate:'Collected / Receivable', ratePct:'% collected', apts:'Units', debtors:'Units in debt', rows:'Data rows', trend:'Receivables trend by month', rateTitle:'Collection rate by month', expand:'Expand', refresh:'Refresh', allYears:'All years', allMonths:'All months', allFees:'All fee types', bil:'B', mil:'M', thou:'k', aging:'Aging by months overdue', hot:'Hot units — rising debt', feeAlloc:'Allocation by fee group', feePie:'Debt by category', feeLine:'Debt trend by fee group', feeTrendTable:'Fee-group debt trend table', heatmap:'Heatmap month × fee group', topApts:'Top units outstanding', long:'Long-outstanding debt', watch:'Collection priority', aptList:'Unit list', longFee:'Fee mix in group', totalRec:'Total receivable', totalCol:'Total collected', totalRem:'Total remaining', exported:'Exported', monthWord:'Month', unitsWord:'units', all:'All',feeComponent:'Fee component',share:'Share',groupTotal:'Group total',colStt:'#',aptName:'Unit name',aptCode:'Unit code',aptCodeShort:'Unit code',aptNameShort:'Unit name',monthsOwed:'Months overdue',feeCats:'Fee categories',feeCatsShort:'Fee categories',monthDebt:'This month debt',totalDebt:'Total outstanding',reason:'Reason',feeGroup:'Fee group',group:'Group',monthTotal:'Month total',total:'Total',emptyFeeMix:'No fee components in this group',excelBtn:'↓ Excel',aging1:'1 month',aging2_3:'2–3 months',aging4:'≥ 4 months',longUnder1:'Under 1 year',long1to2:'1–2 years',longOver2:'Over 2 years',longHint1:'1–12 months',longHint2:'13–24 months',longHint3:'> 24 months',emptyDebtors:'No units in debt',hotWindow:'Window',hotNeedMonths:'Need ≥ 2 months',unitsWordShort:'units',yoyCompare:'Compare vs year',tier1:'LEVEL 1',tier2:'LEVEL 2',tier3:'LEVEL 3',clickMonth:'Click a month to see units still owing',noHeat:'No heatmap yet',noFeeTrend:'No fee-group debt trend yet',scrollHint:'Scroll horizontally for full view',remainWord:'Left',feeRec:'Receivable',feeCol:'Collected',projectLabel:'Project',dbLabel:'Database' }\n  };\n  function projectName(){ return (D && (D.project || D.sourceName || '')) || ''; }\n  function exT(k){ var d=EX_I18N[EX_LANG]||EX_I18N.vi; return (d&&d[k])||(EX_I18N.vi&&EX_I18N.vi[k])||k; }\n  function feeLab(label){\n    if(!label) return '';\n    if(EX_LANG!=='en') return String(label);\n    var m={\"Phí điện\":\"Electricity fee\",\"Phí điện theo giá cũ\":\"Electricity fee (old rate)\",\"Phí nước\":\"Water fee\",\"Phí nước 2026\":\"Water fee 2026\",\"Phí quản lý\":\"Management fee\",\"Phí Quản Lý Căn Hộ\":\"Apartment management fee\",\"Phí thu gom rác sinh hoạt\":\"Domestic waste collection fee\",\"Phí thu gom rác\":\"Waste collection fee\",\"Phí xe\":\"Vehicle / parking fee\",\"Gửi xe\":\"Parking fee\",\"Phí xe ô tô theo quý\":\"Quarterly car parking fee\",\"Quản Lý Ô Đậu Xe\":\"Car parking management\",\"Phí Quản Lý Vệ sinh Ô đậu Xe Hơi\":\"Car parking sanitation fee\",\"TỔNG\":\"TOTAL\",\"Tổng cộng\":\"Grand total\",\"Còn phải thu\":\"Outstanding\",\"Tháng thông báo phí\":\"Fee notice month\"};\n    if(m[label]) return m[label];\n    var s=String(label);\n    var keys=Object.keys(m).sort(function(a,b){return b.length-a.length;});\n    for(var i=0;i<keys.length;i++){\n      var k=keys[i];\n      if(k.length>=4 && s.indexOf(k)===0) return m[k]+s.slice(k.length);\n    }\n    return s;\n  }\n  function agingLab(b){\n    if(!b) return '';\n    var map={m1:'aging1',m2_3:'aging2_3',m4:'aging4'};\n    return map[b.key]?exT(map[b.key]):(b.label||'');\n  }\n  function longLab(b){\n    if(!b) return { label:'', hint:'' };\n    var map={under1y:'longUnder1',lt12:'longUnder1',y13_24:'long1to2',gt24:'longOver2'};\n    var hintMap={under1y:'longHint1',lt12:'longHint1',y13_24:'longHint2',gt24:'longHint3'};\n    var label = map[b.key]?exT(map[b.key]):(b.label||'');\n    var hint = b.hint?(hintMap[b.key]?exT(hintMap[b.key]):b.hint):'';\n    if(EX_LANG==='en' && !map[b.key]){\n      label = String(label).replace(/(\\d+)\\s*tháng/g,'$1 mo').replace(/tháng/g,'mo');\n      hint = String(hint).replace(/tháng/g,'mo');\n    }\n    return { label: label, hint: hint };\n  }\n  function reasonLab(r){\n    if(!r) return '';\n    if(EX_LANG!=='en') return r;\n    var m={'Nóng + kéo dài':'Hot + long-standing','Nợ kéo dài':'Long-standing debt','Căn nóng':'Hot unit'};\n    return m[r]||r;\n  }\n  function toggleExLang(){ EX_LANG = EX_LANG==='vi'?'en':'vi'; localStorage.setItem('demoPropertyLang', EX_LANG); applyExLang(); if (typeof fillSelects==='function') fillSelects(); if (typeof applyF==='function') applyF(); }\n  window.toggleExLang = toggleExLang;\n  function applyExLang(){ var d=EX_I18N[EX_LANG]||EX_I18N.vi; var t=document.getElementById('ex-title'); if(t) t.textContent=d.title; var p=document.getElementById('ex-print'); if(p) p.textContent=d.print; document.querySelectorAll('[data-ex]').forEach(function(el){ var k=el.getAttribute('data-ex'); if(d[k]) el.textContent=d[k]; }); document.querySelectorAll('[data-ex-ph]').forEach(function(el){ var k=el.getAttribute('data-ex-ph'); if(d[k]) el.placeholder=d[k]; }); var vi=document.getElementById('ex-vi'), en=document.getElementById('ex-en'); if(vi&&en){ vi.classList.toggle('on', EX_LANG==='vi'); en.classList.toggle('on', EX_LANG==='en'); } document.documentElement.lang = EX_LANG==='en'?'en':'vi'; }\n  var D = window.__D, charts = {}, state = Object.assign({}, D.init), expanded = {}, expandedLong = {}, longL1 = 'lt12', longL2 = 'all', longL3 = 'all', longTab = 'lt12';\n  var activeView = 'overview';\n  var COLORS = ['#4f46e5', '#0ea5e9', '#f59e0b', '#10b981', '#e11d48', '#3d6cb5', '#14b8a6', '#f97316'];\n  var METRIC = { rec: '#6366f1', col: '#10b981', rem: '#f43f5e' };\n\n  var longExport = { apts: [], feeRows: [], path: '', meta: {}, total: 0 };\n  function stamp() {\n    var d = new Date(), p = function (n) { return (n < 10 ? '0' : '') + n; };\n    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '_' + p(d.getHours()) + p(d.getMinutes());\n  }\n  function ensureX() {\n    return new Promise(function (resolve, reject) {\n      if (window.ExcelJS) return resolve();\n      var s = document.createElement('script');\n      s.src = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';\n      s.onload = function () { resolve(); };\n      s.onerror = function () { reject(new Error('ExcelJS load fail')); };\n      document.head.appendChild(s);\n    });\n  }\n  function aggFees(apts) {\n    var map = {};\n    (apts || []).forEach(function (apt) {\n      var fees = (apt.owedFees && apt.owedFees.length) ? apt.owedFees : (apt.feeList || []);\n      if (!fees.length && apt.feeRem) {\n        fees = Object.keys(apt.feeRem).map(function (g) {\n          var ft = (apt.feeTotals && apt.feeTotals[g]) || {};\n          return { group: g, label: ft.label || g, remaining: Number(apt.feeRem[g]) || 0 };\n        });\n      }\n      fees.forEach(function (f) {\n        var rem = Number(f.remaining) || 0;\n        if (rem <= 0) return;\n        if (!map[f.group]) map[f.group] = { group: f.group, label: f.label || f.group, remaining: 0, count: 0 };\n        map[f.group].remaining += rem;\n        map[f.group].count += 1;\n        if (f.label) map[f.group].label = f.label;\n      });\n    });\n    return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return b.remaining - a.remaining; });\n  }\n  function hdr(row, n) {\n    for (var c = 1; c <= n; c++) {\n      var cell = row.getCell(c);\n      cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };\n      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B21B6' } };\n      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };\n    }\n    row.height = 22;\n  }\n  function num(cell, v) {\n    cell.value = Number(v) || 0;\n    cell.numFmt = '#,##0';\n    cell.alignment = { horizontal: 'right' };\n  }\n  function addSheet(wb, name, headers, rows, numIdx) {\n    var ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });\n    var h = ws.getRow(1);\n    headers.forEach(function (v, i) { h.getCell(i + 1).value = v; });\n    hdr(h, headers.length);\n    (rows || []).forEach(function (vals, i) {\n      var r = ws.getRow(i + 2);\n      vals.forEach(function (v, c) {\n        var cell = r.getCell(c + 1);\n        if (numIdx && numIdx[c]) num(cell, v);\n        else cell.value = v == null ? '' : v;\n        cell.font = { size: 9 };\n        if (i % 2) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };\n      });\n    });\n    headers.forEach(function (x, i) { ws.getColumn(i + 1).width = Math.min(36, Math.max(10, String(x).length + 4)); });\n    return ws;\n  }\n  function addMeta(wb, title, extra) {\n    var ws = wb.addWorksheet('Bộ lọc');\n    ws.getColumn(1).width = 28; ws.getColumn(2).width = 48;\n    ws.getCell(1, 1).value = title;\n    ws.getCell(1, 1).font = { bold: true, size: 14 };\n    var f = state;\n    var pairs = [\n      ['Năm', f.year || 'Tất cả'], ['Tháng', f.month || 'Tất cả'], ['Loại phí', f.fee || 'Tất cả'],\n      ['Chỉ còn nợ', f.onlyDebt ? 'Có' : 'Không'], ['Ẩn phí=0', f.hideZero ? 'Có' : 'Không'],\n      ['Tìm kiếm', f.search || '—'], ['Ngày xuất', new Date().toLocaleString('vi-VN')]\n    ].concat(extra || []);\n    pairs.forEach(function (p, i) {\n      ws.getCell(3 + i, 1).value = p[0];\n      ws.getCell(3 + i, 1).font = { bold: true, size: 10 };\n      ws.getCell(3 + i, 2).value = p[1];\n    });\n  }\n  function addFeePivot(wb, feeRows, name) {\n    var tot = (feeRows || []).reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0);\n    addSheet(wb, name || 'Pivot_CoCauPhi',\n      [exT('colStt'), exT('feeComponent'), exT('remaining'), exT('apts'), exT('share') + ' %'],\n      (feeRows || []).map(function (x, i) {\n        return [i + 1, feeLab(x.label || x.group), Number(x.remaining) || 0, Number(x.count) || 0, tot ? Math.round(x.remaining / tot * 1000) / 10 : 0];\n      }), { 2: 1, 3: 1, 4: 1 });\n  }\n  function addMatrix(wb, apts, name) {\n    var feeMap = {};\n    (apts || []).forEach(function (apt) {\n      Object.keys(apt.feeRem || apt.feeTotals || {}).forEach(function (g) {\n        var v = apt.feeRem ? (Number(apt.feeRem[g]) || 0) : (Number((apt.feeTotals[g] && apt.feeTotals[g].remaining) || 0));\n        if (v <= 0) return;\n        var ft = (apt.feeTotals && apt.feeTotals[g]) || {};\n        feeMap[g] = ft.label || g;\n      });\n      (apt.owedFees || []).forEach(function (f) {\n        if ((Number(f.remaining) || 0) > 0) feeMap[f.group] = f.label || f.group;\n      });\n    });\n    var groups = Object.keys(feeMap);\n    var headers = [exT('colStt'), exT('aptCodeShort'), exT('aptNameShort'), exT('monthsOwed'), exT('totalDebt')].concat(groups.map(function (g) { return feeLab(feeMap[g]); }));\n    var numIdx = { 3: 1, 4: 1 };\n    groups.forEach(function (_, i) { numIdx[5 + i] = 1; });\n    addSheet(wb, name || 'Pivot_Can_x_Phi', headers, (apts || []).map(function (apt, i) {\n      var remTot = Number(apt.rem != null ? apt.rem : apt.remaining) || 0;\n      var row = [i + 1, apt.code || apt.ApartmentCode || '', apt.name || apt.ApartmentName || '', Number(apt.debtMonthCount) || 0, remTot];\n      groups.forEach(function (g) {\n        var v = 0;\n        if (apt.feeRem && apt.feeRem[g] != null) v = Number(apt.feeRem[g]) || 0;\n        else if (apt.feeTotals && apt.feeTotals[g]) v = Number(apt.feeTotals[g].remaining) || 0;\n        row.push(v);\n      });\n      return row;\n    }), numIdx);\n  }\n  \n  \n  \n  function monthDot(raw) {\n    var lab = monthLab(raw);\n    var m = String(lab).match(/^(\\d{1,2})\\/(\\d{4})$/);\n    if (m) return String(Number(m[1])) + '.' + m[2];\n    return lab;\n  }\n  function addHier(wb, apts, fallbackMonths) {\n    var ws = wb.addWorksheet('Theo_Thang', { views: [{ state: 'frozen', ySplit: 1, xSplit: 2 }] });\n    var purpleFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B21B6' } };\n    var purpleFont = { bold: true, size: 11, color: { argb: 'FFFFFFFF' } };\n    var totRowFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } };\n    var headerFont = { bold: true, size: 11, color: { argb: 'FF0F172A' } };\n    var monthSet = {};\n    (apts || []).forEach(function (apt) {\n      aptMonthCols(apt, fallbackMonths || []).forEach(function (m) { monthSet[m] = 1; });\n    });\n    var months = sortMonths(Object.keys(monthSet));\n    if (!months.length && fallbackMonths && fallbackMonths.length) months = sortMonths(fallbackMonths.slice());\n    var prefer = ['quan_ly', 'dien', 'nuoc', 'rac', 'xe', 'xe_oto'];\n    var labelByGroup = {};\n    (D.catalog || []).forEach(function (c) { labelByGroup[c.group] = c.label; });\n    function aptFeeGroups(apt) {\n      var feeMap = apt.feeMonthRem || {};\n      var set = {};\n      Object.keys(feeMap).forEach(function (g) {\n        if (Object.keys(feeMap[g] || {}).some(function (m) { return (Number(feeMap[g][m]) || 0) > 0; })) set[g] = 1;\n      });\n      Object.keys(apt.feeTotals || {}).forEach(function (g) {\n        if ((Number(apt.feeTotals[g].remaining) || 0) > 0) set[g] = 1;\n        if (apt.feeTotals[g].label) labelByGroup[g] = apt.feeTotals[g].label;\n      });\n      Object.keys(apt.feeRem || {}).forEach(function (g) {\n        if ((Number(apt.feeRem[g]) || 0) > 0) set[g] = 1;\n      });\n      ['quan_ly', 'dien', 'nuoc'].forEach(function (g) { set[g] = 1; });\n      return Object.keys(set).sort(function (a, b) {\n        var ia = prefer.indexOf(a), ib = prefer.indexOf(b);\n        var pa = ia < 0 ? 999 : ia, pb = ib < 0 ? 999 : ib;\n        if (pa !== pb) return pa - pb;\n        return String(labelByGroup[a] || a).localeCompare(String(labelByGroup[b] || b), 'vi');\n      });\n    }\n    function feeMonthVal(apt, g, m) {\n      return Number((apt.feeMonthRem && apt.feeMonthRem[g] && apt.feeMonthRem[g][m]) || 0);\n    }\n    function feeRowTotal(apt, g) {\n      var t = 0;\n      months.forEach(function (m) { t += feeMonthVal(apt, g, m); });\n      if (t > 0) return t;\n      return Number((apt.feeRem && apt.feeRem[g]) ||\n        (apt.feeTotals && apt.feeTotals[g] && apt.feeTotals[g].remaining) || 0);\n    }\n    var head = ws.getRow(1);\n    head.getCell(1).value = '';\n    head.getCell(2).value = '';\n    head.getCell(3).value = 'Tổng';\n    head.getCell(3).font = headerFont;\n    head.getCell(3).alignment = { horizontal: 'center' };\n    months.forEach(function (m, mi) {\n      var cell = head.getCell(4 + mi);\n      cell.value = monthDot(m);\n      cell.font = headerFont;\n      cell.alignment = { horizontal: 'center' };\n    });\n    head.height = 18;\n    var r = 2;\n    (apts || []).forEach(function (apt) {\n      var code = String(apt.code || apt.ApartmentCode || apt.name || apt.ApartmentName || '').trim();\n      var groups = aptFeeGroups(apt);\n      var monthColSums = months.map(function () { return 0; });\n      var grand = 0;\n      groups.forEach(function (g) {\n        var row = ws.getRow(r++);\n        row.getCell(1).value = code;\n        row.getCell(1).font = { size: 11 };\n        var labCell = row.getCell(2);\n        labCell.value = labelByGroup[g] || g;\n        labCell.fill = purpleFill;\n        labCell.font = purpleFont;\n        labCell.alignment = { vertical: 'middle' };\n        var rowTot = 0;\n        months.forEach(function (m, mi) {\n          var v = feeMonthVal(apt, g, m);\n          rowTot += v;\n          monthColSums[mi] += v;\n          if (v) num(row.getCell(4 + mi), v);\n        });\n        var fallbackTot = feeRowTotal(apt, g);\n        if (!rowTot && fallbackTot) rowTot = fallbackTot;\n        grand += rowTot;\n        if (rowTot) num(row.getCell(3), rowTot);\n      });\n      var totRow = ws.getRow(r++);\n      totRow.getCell(1).value = code;\n      totRow.getCell(1).font = { size: 11, bold: true };\n      var totLab = totRow.getCell(2);\n      totLab.value = 'Tổng còn nợ';\n      totLab.fill = totRowFill;\n      totLab.font = purpleFont;\n      num(totRow.getCell(3), Number(apt.rem != null ? apt.rem : apt.remaining) || grand);\n      totRow.getCell(3).font = { bold: true, size: 11 };\n      months.forEach(function (m, mi) {\n        if (monthColSums[mi]) {\n          num(totRow.getCell(4 + mi), monthColSums[mi]);\n          totRow.getCell(4 + mi).font = { bold: true, size: 10 };\n        }\n      });\n      r++;\n    });\n    ws.getColumn(1).width = 14;\n    ws.getColumn(2).width = 16;\n    ws.getColumn(3).width = 14;\n    for (var c = 0; c < months.length; c++) ws.getColumn(4 + c).width = 11;\n  }\n\n  function addFlat(wb, apts, fallbackMonths) {\n    var rows = [];\n    (apts || []).forEach(function (apt) {\n      var months = aptMonths(apt, fallbackMonths);\n      var feeMap = apt.feeMonthRem || {};\n      var code = apt.code || apt.ApartmentCode || '';\n      var name = apt.name || apt.ApartmentName || '';\n      Object.keys(feeMap).forEach(function (g) {\n        var lab = (apt.feeTotals && apt.feeTotals[g] && apt.feeTotals[g].label) || g;\n        months.forEach(function (m) {\n          var v = Number((feeMap[g] && feeMap[g][m]) || 0);\n          if (v <= 0) return;\n          rows.push([code, name, Number(apt.debtMonthCount) || 0, lab, monthLab(m), m, v,\n            Number(apt.rem != null ? apt.rem : apt.remaining) || 0]);\n        });\n      });\n    });\n    addSheet(wb, 'ChiTiet_DangDai',\n      ['Mã căn', 'Tên căn', 'Số tháng nợ', 'Loại phí', 'Tháng (nhãn)', 'Tháng (key)', 'Còn nợ tháng', 'Tổng còn nợ căn'],\n      rows, { 2: 1, 6: 1, 7: 1 });\n  }\n\n  function dlBlob(wb, filename) {\n    return wb.xlsx.writeBuffer().then(function (buf) {\n      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });\n      var url = URL.createObjectURL(blob);\n      var a = document.createElement('a');\n      a.href = url; a.download = filename;\n      document.body.appendChild(a); a.click(); a.remove();\n      URL.revokeObjectURL(url);\n    });\n  }\n  window.dlTable = function (kind) {\n    ensureX().then(function () {\n      var a = analyze();\n      var f = state;\n      var wb = new ExcelJS.Workbook();\n      wb.creator = 'Demo Property — Công nợ HTML';\n      if (kind === 'long' || kind === 'longFee') {\n        var apts = (longExport.apts || []).slice();\n        if (!apts.length) {\n          var found0 = longFind(a.longDebt || {}, longL1, longL2, longL3);\n          apts = ((found0.node && found0.node.apts) || []).slice();\n        }\n        var fees = longExport.feeRows && longExport.feeRows.length ? longExport.feeRows : aggFees(apts);\n        var title = (kind === 'longFee' ? 'Cơ cấu phí — ' : 'Nợ tồn kéo dài — ') + (longExport.path || '');\n        if (kind === 'long') {\n          addHier(wb, apts, (a.monthsAsc || []));\n          addMeta(wb, title, [['Lớp chọn', longExport.path || '—'], ['Số căn', apts.length],\n            ['Ghi chú', 'Sheet Theo_Thang: Ma can | Loai phi | Tong | 1.2026 | 2.2026 ...']]);\n          return dlBlob(wb, 'NoTonKeoDai_TheoThang_' + stamp() + '.xlsx');\n        }\n        addMeta(wb, title, [['Lớp chọn', longExport.path || '—'], ['Số căn', apts.length]]);\n        addFeePivot(wb, fees);\n        addMatrix(wb, apts);\n        return dlBlob(wb, 'CoCauPhi_' + stamp() + '.xlsx');\n      }\n      if (kind === 'apts') {\n        var list = (a.aptList || []).slice();\n        if (f.onlyDebt) list = list.filter(function (x) { return ((x.rem != null ? x.rem : x.remaining) || 0) > 0; });\n        if (f.search) {\n          var q = String(f.search).toLowerCase();\n          list = list.filter(function (x) {\n            return String(x.code || x.ApartmentCode || \"\").toLowerCase().indexOf(q) >= 0 || String(x.name || x.ApartmentName || \"\").toLowerCase().indexOf(q) >= 0;\n          });\n        }\n        list.sort(function (x, y) { return ((y.rem != null ? y.rem : y.remaining) || 0) - ((x.rem != null ? x.rem : x.remaining) || 0); });\n        addMeta(wb, 'Danh sách căn hộ', [['Số căn', list.length]]);\n        addSheet(wb, 'DanhSachCan',\n          ['STT', 'Tên căn', 'Mã căn', 'Phải thu', 'Đã thu', 'Còn lại', 'Số tháng nợ', 'Danh mục phí'],\n          list.map(function (apt, i) {\n            return [i + 1, apt.name || apt.ApartmentName || '', apt.code || apt.ApartmentCode || '', Number(apt.rec != null ? apt.rec : apt.receivable) || 0,\n              Number(apt.col != null ? apt.col : apt.collected) || 0, Number(apt.rem != null ? apt.rem : apt.remaining) || 0, Number(apt.debtMonthCount) || 0, Number(apt.owedFeeCount) || 0];\n          }), { 3: 1, 4: 1, 5: 1, 6: 1, 7: 1 });\n        addFeePivot(wb, aggFees(list));\n        addMatrix(wb, list.slice(0, 1500));\n        return dlBlob(wb, 'DanhSachCan_' + stamp() + '.xlsx');\n      }\n      if (kind === 'watch') {\n        var w = ((lastA && lastA.watchlist) || a.watchlist || []).slice();\n        if (!w.length) {\n          var hot = {};\n          ((a.hotApts || []).forEach(function (x) { hot[x.key] = true; }));\n          w = (a.aptList || []).filter(function (x) {\n            var rem = Number(x.rem != null ? x.rem : x.remaining) || 0;\n            if (rem <= 0) return false;\n            var isLong = (x.debtMonthCount || 0) >= 7;\n            var isHot = !!hot[x.key];\n            if (!isLong && !isHot) return false;\n            x.watchReason = (isLong && isHot) ? 'Nóng + kéo dài' : (isLong ? 'Nợ kéo dài' : 'Căn nóng');\n            return true;\n          }).slice(0, 30);\n        }\n        addMeta(wb, 'Ưu tiên đôn thu', [['Số căn', w.length]]);\n        addSheet(wb, 'UuTienDon',\n          ['STT', 'Mã căn', 'Tên căn', 'Lý do', 'Số tháng nợ', 'Tuổi nợ', 'Còn nợ'],\n          w.map(function (apt, i) {\n            return [i + 1, apt.code || apt.ApartmentCode || '', apt.name || apt.ApartmentName || '', reasonLab(apt.watchReason || ''),\n              Number(apt.debtMonthCount) || 0, Number(apt.debtAgeSpan) || 0, Number(apt.rem != null ? apt.rem : apt.remaining) || 0];\n          }), { 4: 1, 5: 1, 6: 1 });\n        addFeePivot(wb, aggFees(w));\n        addMatrix(wb, w);\n        return dlBlob(wb, 'UuTienDonThu_' + stamp() + '.xlsx');\n      }\n      if (kind === 'feeTrend' || kind === 'heatmap') {\n        var fees2 = f.hideZero ? (a.feeList || []).filter(function (x) { return x.receivable || x.collected || x.remaining; }) : (a.feeList || []);\n        var months = a.monthsAsc || [];\n        addMeta(wb, kind === 'heatmap' ? 'Heatmap' : 'Diễn biến phí', [['Số tháng', months.length], ['Số phí', fees2.length]]);\n        var headers = ['Tháng'].concat(fees2.map(function (x) { return feeLab(x.label || x.group); })).concat(['Tổng']);\n        var numIdx = {};\n        for (var i = 1; i < headers.length; i++) numIdx[i] = 1;\n        addSheet(wb, 'Pivot_Thang_x_Phi', headers, months.map(function (m) {\n          var sum = 0, row = [monthLab(m)];\n          fees2.forEach(function (ff) {\n            var v = (a.heat && a.heat[m] && a.heat[m][ff.group]) || 0;\n            sum += v; row.push(v);\n          });\n          row.push(sum); return row;\n        }), numIdx);\n        return dlBlob(wb, (kind === 'heatmap' ? 'Heatmap_' : 'DienBienPhi_') + stamp() + '.xlsx');\n      }\n      if (kind === 'aging') {\n        var aging = a.aging || [];\n        addMeta(wb, 'Aging', [['Số nhóm', aging.length]]);\n        var totA = aging.reduce(function (s, x) { return s + (Number(x.remaining) || 0); }, 0);\n        addSheet(wb, 'Aging', ['STT', 'Nhóm', 'Số căn', 'Còn nợ', 'Tỷ trọng %'],\n          aging.map(function (b, i) {\n            return [i + 1, b.label || '', Number(b.count) || 0, Number(b.remaining) || 0, totA ? Math.round(b.remaining / totA * 1000) / 10 : 0];\n          }), { 2: 1, 3: 1, 4: 1 });\n        return dlBlob(wb, 'AgingNo_' + stamp() + '.xlsx');\n      }\n    }).catch(function (e) { alert('Không xuất được Excel: ' + (e && e.message ? e.message : e)); });\n  };\n\n\n  function money(n) { return (Number(n) || 0).toLocaleString('vi-VN'); }\n  function short(n) {\n    n = Number(n) || 0;\n    var a = Math.abs(n);\n    if (a >= 1e9) return (n / 1e9).toFixed(1).replace(/\\.0$/, '') + ' ' + exT('bil');\n    if (a >= 1e6) return (n / 1e6).toFixed(1).replace(/\\.0$/, '') + ' ' + exT('mil');\n    if (a >= 1e3) return (n / 1e3).toFixed(0) + 'k';\n    return String(Math.round(n));\n  }\n  function parseF(s) { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }\n  function esc(s) {\n    s = String(s == null ? '' : s);\n    return s.replace(/&/g, '&amp;').replace(/<\/g, '&lt;').replace(/>/g, '&gt;').replace(/\"/g, '&quot;');\n  }\n  function periodKey(raw) {\n    var s = String(raw || '').trim(), m;\n    m = s.match(/^(\\d{4})-(\\d{1,2})/);\n    if (m) return Number(m[1]) * 100 + Number(m[2]);\n    m = s.match(/^(\\d{1,2})\\s*[\\/\\-]\\s*(\\d{4})$/);\n    if (m) return Number(m[2]) * 100 + Number(m[1]);\n    return 0;\n  }\n  function monthLab(raw) {\n    var s = String(raw || '').trim(), m;\n    m = s.match(/^(\\d{4})-(\\d{1,2})/);\n    if (m) return String(m[2]).padStart(2, '0') + '/' + m[1];\n    m = s.match(/^(\\d{1,2})\\s*[\\/\\-]\\s*(\\d{4})$/);\n    if (m) return String(m[1]).padStart(2, '0') + '/' + m[2];\n    return s;\n  }\n  function sortMonths(arr) {\n    return arr.slice().sort(function (a, b) { return periodKey(a) - periodKey(b); });\n  }\n  function aptMonthCols(apt, fallback) {\n    // Full filtered timeline so user can scroll left to older months\n    if (fallback && fallback.length) return sortMonths(fallback.slice());\n    var set = {}, feeMap = (apt && apt.feeMonthRem) || {}, list;\n    Object.keys(feeMap).forEach(function (g) {\n      Object.keys(feeMap[g] || {}).forEach(function (m) {\n        if ((Number(feeMap[g][m]) || 0) > 0) set[m] = 1;\n      });\n    });\n    Object.keys((apt && apt.months) || {}).forEach(function (m) {\n      if ((Number(apt.months[m]) || 0) > 0) set[m] = 1;\n    });\n    return sortMonths(Object.keys(set));\n  }\n  function scrollMxEnd(root) {\n    requestAnimationFrame(function () {\n      Array.prototype.forEach.call((root || document).querySelectorAll('.mx-wrap'), function (wrap) {\n        try { wrap.scrollLeft = Math.max(0, wrap.scrollWidth - wrap.clientWidth); } catch (e) {}\n      });\n    });\n  }\n  function yearMonths(monthsAsc) {\n    var list = monthsAsc || [], year = new Date().getFullYear(), sample = '', byKey = {}, mo, key, out = [];\n    if (list.length) {\n      sample = String(list[Math.floor(list.length / 2)] || list[list.length - 1]);\n      var ym = sample.match(/^(\\d{4})/);\n      var my = sample.match(/(\\d{4})$/);\n      if (ym) year = Number(ym[1]); else if (my) year = Number(my[1]);\n    }\n    list.forEach(function (m) { byKey[periodKey(m)] = m; });\n    for (mo = 1; mo <= 12; mo++) {\n      key = year * 100 + mo;\n      if (byKey[key]) out.push(byKey[key]);\n      else if (/^\\d{4}-\\d{1,2}/.test(sample)) out.push(year + '-' + String(mo).padStart(2, '0') + '-01');\n      else out.push(String(mo).padStart(2, '0') + '/' + year);\n    }\n    return out;\n  }\n  function aptKey(code, name) {\n    code = String(code || '').trim();\n    name = String(name || '').trim();\n    if (name && /^\\d+\\.\\d+(\\.\\d+)?$/.test(name)) return name.toLowerCase();\n    if (code) {\n      var m = code.match(/(\\d+\\.\\d+(?:\\.\\d+)?)\\s*$/);\n      if (m) return m[1].toLowerCase();\n      return code.toLowerCase();\n    }\n    return name.toLowerCase();\n  }\n\n  function fillSelects() {\n    var y = document.getElementById('f-year'), m = document.getElementById('f-month'), f = document.getElementById('f-fee');\n    var years = {};\n    (D.months || []).forEach(function (x) {\n      var s = String(x || ''), ym = s.match(/^(\\d{4})/), my = s.match(/(\\d{4})$/);\n      var yr = ym ? ym[1] : (my ? my[1] : '');\n      if (yr) years[yr] = true;\n    });\n    var ylist = Object.keys(years).sort().reverse();\n    if (y) {\n      y.innerHTML = '<option value=\"\">' + exT('allYears') + '<\/option>' + ylist.map(function (yr) {\n        return '<option value=\"' + esc(yr) + '\">' + esc(yr) + '<\/option>';\n      }).join('');\n      y.value = state.year || '';\n    }\n    m.innerHTML = '<option value=\"\">' + exT('allMonths') + '<\/option>' + D.months.map(function (x) {\n      return '<option value=\"' + esc(x) + '\">' + esc(monthLab(x)) + '<\/option>';\n    }).join('');\n    f.innerHTML = '<option value=\"\">' + exT('allFees') + '<\/option>' + D.catalog.map(function (c) {\n      return '<option value=\"' + esc(c.group) + '\">' + esc(feeLab(c.label)) + '<\/option>';\n    }).join('');\n    m.value = state.month || '';\n    f.value = state.fee || '';\n    document.getElementById('f-debt').checked = !!state.onlyDebt;\n    document.getElementById('f-zero').checked = state.hideZero !== false;\n    document.getElementById('f-q').value = state.search || '';\n  }\n  function readF() {\n    state = {\n      year: (document.getElementById('f-year') && document.getElementById('f-year').value) || '',\n      month: document.getElementById('f-month').value,\n      fee: document.getElementById('f-fee').value,\n      onlyDebt: document.getElementById('f-debt').checked,\n      hideZero: document.getElementById('f-zero').checked,\n      search: (document.getElementById('f-q').value || '').toLowerCase().trim()\n    };\n  }\n  window.resetF = function () {\n    state = { year: '', month: '', fee: '', onlyDebt: false, hideZero: true, search: '' };\n    expanded = {};\n    expandedLong = {};\n    fillSelects();\n    applyF();\n  };\n  function resizeCharts() {\n    Object.keys(charts).forEach(function (k) { try { charts[k].resize(); } catch (e) {} });\n  }\n  window.switchView = function (id) {\n    activeView = id || 'overview';\n    ['overview', 'time', 'units'].forEach(function (k) {\n      var el = document.getElementById('view-' + k);\n      if (el) el.classList.toggle('hidden', k !== activeView);\n    });\n    Array.prototype.forEach.call(document.querySelectorAll('.subtab'), function (btn) {\n      btn.classList.toggle('on', btn.getAttribute('data-view') === activeView);\n    });\n    requestAnimationFrame(resizeCharts);\n    setTimeout(resizeCharts, 80);\n  };\n  window.setFee = function (g) { document.getElementById('f-fee').value = g || ''; applyF(); };\n  window.setMonth = function (m) { document.getElementById('f-month').value = m || ''; applyF(); };\n  window.closeD = function () { document.getElementById('drawer').classList.remove('on'); };\n  window.toggleApt = function (key) {\n    key = String(key || '');\n    if (expanded[key]) delete expanded[key]; else expanded[key] = true;\n    applyF();\n  };\n\n  function project(rows, fee) {\n    if (!fee) return rows;\n    return rows.map(function (r) {\n      var fees = parseF(r.f), x = fees[fee];\n      if (!x) return { c: r.c, n: r.n, m: r.m, r: 0, o: 0, e: 0, f: '{}' };\n      var o = {}; o[fee] = x;\n      return { c: r.c, n: r.n, m: r.m, r: Number(x.receivable) || 0, o: Number(x.collected) || 0, e: Number(x.remaining) || 0, f: JSON.stringify(o) };\n    });\n  }\n\n  function depthInsights(aptList, monthsAsc) {\n    var aging = {\n      m1: { key: 'm1', label: '1 tháng', count: 0, remaining: 0 },\n      m2_3: { key: 'm2_3', label: '2–3 tháng', count: 0, remaining: 0 },\n      m4: { key: 'm4', label: '≥ 4 tháng', count: 0, remaining: 0 }\n    };\n    var windowM = (monthsAsc || []).slice(-3);\n    var hot = [];\n    aptList.forEach(function (x) {\n      var debtMonths = Object.keys(x.months || {}).filter(function (m) { return (Number(x.months[m]) || 0) > 0; });\n      x.debtMonthCount = debtMonths.length;\n      if (x.rem > 0 && x.debtMonthCount >= 1) {\n        var b = aging.m4;\n        if (x.debtMonthCount === 1) b = aging.m1;\n        else if (x.debtMonthCount <= 3) b = aging.m2_3;\n        b.count++; b.remaining += x.rem;\n      }\n      if (windowM.length >= 2) {\n        var vals = windowM.map(function (m) { return Number(x.months[m]) || 0; });\n        var rising = true, i;\n        for (i = 1; i < vals.length; i++) if (!(vals[i] > vals[i - 1])) { rising = false; break; }\n        if (rising && vals[vals.length - 1] > 0) {\n          x.hotDelta = vals[vals.length - 1] - vals[0];\n          x.hotSeries = vals;\n          hot.push(x);\n        }\n      }\n    });\n    hot.sort(function (a, b) { return (b.hotDelta || 0) - (a.hotDelta || 0) || b.rem - a.rem; });\n    var maxN = 1;\n    aptList.forEach(function (x) {\n      if (x.rem > 0) maxN = Math.max(maxN, Number(x.debtMonthCount) || 1);\n    });\n    function makeNode(def, source) {\n      var filtered = (source || []).filter(function (x) {\n        var n = Number(x.debtMonthCount) || 0;\n        return x.rem > 0 && n >= def.min && n <= def.max;\n      });\n      var rem = 0;\n      filtered.forEach(function (x) { rem += x.rem; });\n      filtered.sort(function (a, b) {\n        return (b.debtMonthCount || 0) - (a.debtMonthCount || 0) || b.rem - a.rem;\n      });\n      return { key: def.key, label: def.label, hint: def.hint || '', min: def.min, max: def.max, count: filtered.length, remaining: rem, apts: filtered };\n    }\n    function bandDefs(min, max) {\n      var out = [], start = min;\n      while (start <= max) {\n        var end = Math.min(start + 2, max);\n        out.push({\n          key: 'b' + start + '_' + end,\n          label: start === end ? (start + ' tháng') : (start + '–' + end + ' tháng'),\n          min: start, max: end\n        });\n        start = end + 1;\n      }\n      return out;\n    }\n    var t1Defs = [\n      { key: 'lt12', label: 'Dưới 1 năm', hint: '1–12 tháng', min: 1, max: 12 },\n      { key: 'y13_24', label: '1–2 năm', hint: '13–24 tháng', min: 13, max: 24 },\n      { key: 'gt24', label: 'Trên 2 năm', hint: '> 24 tháng', min: 25, max: Math.max(25, maxN) }\n    ];\n    var debtors = aptList.filter(function (x) { return x.rem > 0 && (Number(x.debtMonthCount) || 0) >= 1; });\n    var tiers = t1Defs.map(function (d) {\n      var t1 = makeNode(d, debtors);\n      t1.bands = bandDefs(d.min, d.max).map(function (bd) {\n        var band = makeNode({\n          key: d.key + '_' + bd.key, label: bd.label, min: bd.min, max: bd.max\n        }, t1.apts);\n        band.months = [];\n        for (var m = bd.min; m <= bd.max; m++) {\n          band.months.push(makeNode({\n            key: d.key + '_m' + m, label: m + ' tháng', min: m, max: m\n          }, band.apts));\n        }\n        return band;\n      });\n      return t1;\n    });\n    var totalRemaining = debtors.reduce(function (s, x) { return s + x.rem; }, 0);\n    var sumTier1 = tiers.reduce(function (s, t) { return s + t.remaining; }, 0);\n    return {\n      aging: [aging.m1, aging.m2_3, aging.m4],\n      hotApts: hot.slice(0, 20),\n      hotWindow: windowM,\n      longDebt: {\n        tiers: tiers,\n        buckets: tiers,\n        yearMonths: yearMonths(monthsAsc),\n        totalCount: debtors.length,\n        totalRemaining: totalRemaining,\n        sumTier1: sumTier1,\n        reconciled: Math.abs(totalRemaining - sumTier1) < 0.5\n      }\n    };\n  }\n\n  function analyze() {\n    var rows = D.rows.filter(function (r) {\n      if (state.year) {\n        var s = String(r.m || ''), ok = s.indexOf(state.year) >= 0;\n        if (!ok) return false;\n      }\n      return !state.month || r.m === state.month;\n    });\n    rows = project(rows, state.fee);\n    var feeMap = {}, monthMap = {}, heat = {}, apt = {}, i, r, fees, g, f, key;\n    D.catalog.forEach(function (c) {\n      feeMap[c.group] = { group: c.group, label: c.label, receivable: 0, collected: 0, remaining: 0 };\n    });\n    for (i = 0; i < rows.length; i++) {\n      r = rows[i];\n      if (!monthMap[r.m]) monthMap[r.m] = { rec: 0, col: 0, rem: 0 };\n      monthMap[r.m].rec += r.r; monthMap[r.m].col += r.o; monthMap[r.m].rem += r.e;\n      key = aptKey(r.c, r.n); if (!key) continue;\n      if (!apt[key]) apt[key] = { key: key, code: r.c || r.n || key, name: r.n || r.c || key, rec: 0, col: 0, rem: 0, feeTotals: {}, months: {}, feeMonthRem: {} };\n      if (r.c && String(r.c).length >= String(apt[key].code).length) apt[key].code = r.c;\n      if (r.n) apt[key].name = r.n;\n      apt[key].rec += r.r; apt[key].col += r.o; apt[key].rem += r.e;\n      apt[key].months[r.m] = (apt[key].months[r.m] || 0) + r.e;\n      fees = parseF(r.f);\n      for (g in fees) {\n        f = fees[g];\n        if (!feeMap[g]) feeMap[g] = { group: g, label: (f && f.label) || g, receivable: 0, collected: 0, remaining: 0 };\n        feeMap[g].receivable += Number(f.receivable) || 0;\n        feeMap[g].collected += Number(f.collected) || 0;\n        feeMap[g].remaining += Number(f.remaining) || 0;\n        if (!heat[r.m]) heat[r.m] = {};\n        heat[r.m][g] = (heat[r.m][g] || 0) + (Number(f.remaining) || 0);\n        if (!apt[key].feeMonthRem[g]) apt[key].feeMonthRem[g] = {};\n        apt[key].feeMonthRem[g][r.m] = (apt[key].feeMonthRem[g][r.m] || 0) + (Number(f.remaining) || 0);\n        if (!apt[key].feeTotals[g]) apt[key].feeTotals[g] = { group: g, label: (f && f.label) || g, receivable: 0, collected: 0, remaining: 0 };\n        var ft = apt[key].feeTotals[g];\n        if (f.label) ft.label = f.label;\n        ft.receivable += Number(f.receivable) || 0;\n        ft.collected += Number(f.collected) || 0;\n        ft.remaining += Number(f.remaining) || 0;\n      }\n    }\n    var feeList = Object.keys(feeMap).map(function (k) { return feeMap[k]; })\n      .sort(function (a, b) { return b.remaining - a.remaining || b.receivable - a.receivable; });\n    var monthsAsc = sortMonths(Object.keys(monthMap));\n    var aptList = Object.keys(apt).map(function (k) {\n      var x = apt[k];\n      x.rate = x.rec ? x.col / x.rec : 0;\n      x.collectPct = Math.round(x.rate * 100);\n      x.remainPct = x.rec ? Math.round(x.rem / x.rec * 100) : 0;\n      x.feeList = Object.keys(x.feeTotals).map(function (g) { return x.feeTotals[g]; })\n        .sort(function (a, b) { return b.remaining - a.remaining; });\n      x.owedFees = x.feeList.filter(function (f) { return (Number(f.remaining) || 0) > 0; });\n      x.owedFeeCount = x.owedFees.length;\n      return x;\n    }).sort(function (a, b) { return b.rem - a.rem; });\n    var rec = 0, col = 0, rem = 0;\n    rows.forEach(function (x) { rec += x.r; col += x.o; rem += x.e; });\n    var depth = depthInsights(aptList, monthsAsc);\n    return {\n      feeList: feeList, aptList: aptList, monthMap: monthMap, heat: heat, monthsAsc: monthsAsc,\n      receivable: rec, collected: col, remaining: rem,\n      rate: rec ? col / rec : 0, aptCount: aptList.length,\n      debtors: aptList.filter(function (x) { return x.rem > 0; }).length, rowCount: rows.length,\n      aging: depth.aging, hotApts: depth.hotApts, hotWindow: depth.hotWindow, longDebt: depth.longDebt\n    };\n  }\n\n  function breakHtml(title, total, field, list, hideZero) {\n    var arr = list.map(function (f) { return { label: f.label, group: f.group, value: Number(f[field]) || 0 }; })\n      .sort(function (a, b) { return b.value - a.value; });\n    if (hideZero) arr = arr.filter(function (x) { return x.value > 0; });\n    return '<div class=\"card break\"><div class=\"bh\"><div><span>' + title + '<\/span><\/div><b>' + money(total) + '<\/b><\/div>' +\n      arr.map(function (x, i) {\n        var p = total ? Math.round(x.value / total * 1000) / 10 : 0;\n        return '<div class=\"br' + (x.value <= 0 ? ' zero' : '') + '\" data-fee=\"' + esc(x.group) + '\">' +\n          '<div class=\"bt\"><span class=\"rk\">' + (i + 1) + '<\/span><b>' + esc(feeLab(x.label)) + '<\/b>' +\n          '<span><strong>' + money(x.value) + '<\/strong><em>' + p + '%<\/em><\/span><\/div>' +\n          '<div class=\"btr\"><i style=\"width:' + Math.min(100, p) + '%\"><\/i><\/div><\/div>';\n      }).join('') + '<\/div>';\n  }\n\n  function ensure(id) {\n    if (!charts[id]) {\n      var el = document.getElementById(id);\n      if (el && window.echarts) charts[id] = echarts.init(el);\n    }\n    return charts[id];\n  }\n\n  function renderAgingHot(A) {\n    var cards = document.getElementById('aging-cards');\n    var hotEl = document.getElementById('hot-list');\n    var hotSub = document.getElementById('hot-sub');\n    var buckets = A.aging || [];\n    var totalRem = buckets.reduce(function (s, b) { return s + (b.remaining || 0); }, 0);\n    var tones = { m1: 'ok', m2_3: 'warn', m4: 'crit' };\n    if (cards) {\n      if (!buckets.some(function (b) { return b.count; })) {\n        cards.innerHTML = '<div class=\"empty\">' + exT('emptyDebtors') + '<\/div>';\n      } else {\n        cards.innerHTML = buckets.map(function (b) {\n          var share = totalRem ? Math.round(b.remaining / totalRem * 1000) / 10 : 0;\n          return '<div class=\"age ' + (tones[b.key] || '') + '\"><div class=\"lab\">' + esc(agingLab(b)) + '<\/div>' +\n            '<div class=\"val\">' + short(b.remaining) + '<\/div><div class=\"sub\">' + b.count + ' ' + exT('unitsWordShort') + ' · ' + share + '%<\/div><\/div>';\n        }).join('');\n      }\n    }\n    if (hotSub) {\n      hotSub.textContent = (A.hotWindow || []).length >= 2\n        ? (exT('hotWindow') + ' ' + A.hotWindow.map(monthLab).join(' → '))\n        : exT('hotNeedMonths');\n    }\n    if (hotEl) {\n      if ((A.hotWindow || []).length < 2) {\n        hotEl.innerHTML = '<div class=\"empty\">Bỏ lọc tháng để phát hiện căn nóng<\/div>';\n      } else if (!(A.hotApts || []).length) {\n        hotEl.innerHTML = '<div class=\"empty\">Không có căn nợ tăng liên tục<\/div>';\n      } else {\n        hotEl.innerHTML = A.hotApts.slice(0, 12).map(function (x, i) {\n          return '<button class=\"hot\" data-key=\"' + esc(x.key) + '\"><span class=\"rk\">' + (i + 1) + '<\/span>' +\n            '<span><b>' + esc(x.code) + '<\/b><em>' + esc(x.name) + '<\/em><\/span>' +\n            '<strong>+' + short(x.hotDelta || 0) + '<\/strong><\/button>';\n        }).join('');\n        Array.prototype.forEach.call(hotEl.querySelectorAll('.hot[data-key]'), function (btn) {\n          btn.onclick = function () { openD(btn.getAttribute('data-key')); };\n        });\n      }\n    }\n  }\n\n  window.setLongTier1 = function (k) { longL1 = k || 'lt12'; longL2 = 'all'; longL3 = 'all'; longTab = longL1; renderLong(); };\n  window.setLongTier2 = function (k) { longL2 = k || 'all'; longL3 = 'all'; longTab = longL2 === 'all' ? longL1 : longL2; renderLong(); };\n  window.setLongTier3 = function (k) { longL3 = k || 'all'; longTab = longL3 === 'all' ? (longL2 === 'all' ? longL1 : longL2) : longL3; renderLong(); };\n  window.setLongTab = function (k) {\n    k = String(k || '');\n    if (k === 'gt12' || k === 'gt6' || k === 'gt4' || k === 'gt2') { setLongTier1('lt12'); return; }\n    setLongTier1(k);\n  };\n  window.toggleLong = function (bucket, key) {\n    var id = String(bucket) + '|' + String(key);\n    if (expandedLong[id]) delete expandedLong[id]; else expandedLong[id] = true;\n    renderLong();\n  };\n  function longFind(longDebt, l1, l2, l3) {\n    var tiers = (longDebt && longDebt.tiers) || [];\n    var t1 = tiers.find(function (t) { return t.key === l1; }) || tiers[0] || null;\n    if (!t1) return { node: null, tier: null, band: null, month: null, monthsList: [] };\n    var band = null;\n    if (l2 && l2 !== 'all') band = (t1.bands || []).find(function (b) { return b.key === l2; }) || null;\n    var monthsList = [];\n    if (band) monthsList = band.months || [];\n    else (t1.bands || []).forEach(function (b) { (b.months || []).forEach(function (m) { monthsList.push(m); }); });\n    var month = null;\n    if (l3 && l3 !== 'all') month = monthsList.find(function (m) { return m.key === l3; }) || null;\n    return { node: month || band || t1, tier: t1, band: band, month: month, monthsList: monthsList };\n  }\n  function longPill(b, on, tier) {\n    var L = longLab(b);\n    return '<button type=\"button\" class=\"ltab' + (on ? ' on' : '') + '\" data-tier=\"' + tier + '\" data-k=\"' + esc(String(b.key)) + '\">' +\n      '<span class=\"ltop\"><b>' + esc(L.label) + '<\/b>' +\n      (L.hint ? '<i>' + esc(L.hint) + '<\/i>' : '') + '<\/span>' +\n      '<span class=\"lmeta\">' + (b.count || 0) + ' ' + exT('unitsWordShort') + ' · ' + short(b.remaining || 0) + '<\/span><\/button>';\n  }\n\n\n  function matrixHtml(apt, months) {\n    var feeMap = apt.feeMonthRem || {};\n    var groups = Object.keys(feeMap).filter(function (g) {\n      return months.some(function (m) { return (Number(feeMap[g][m]) || 0) > 0; }) ||\n        ((apt.feeTotals[g] && apt.feeTotals[g].remaining) || 0) > 0;\n    }).sort(function (a, b) {\n      return ((apt.feeTotals[b] && apt.feeTotals[b].remaining) || 0) - ((apt.feeTotals[a] && apt.feeTotals[a].remaining) || 0);\n    });\n    if (!groups.length) return '<div class=\"empty\">Không có chi tiết phí × tháng<\/div>';\n    var html = (months.length > 6 ? '<div class=\"hint\">' + exT('scrollHint') + ' · ' + months.length + '<\/div>' : '') + '<div class=\"mx-wrap debt-scroll\"><table class=\"mx\"><thead><tr><th>' + exT('feeType') + '<\/th>';\n    months.forEach(function (m) { html += '<th>' + esc(monthLab(m)) + '<\/th>'; });\n    html += '<th class=\"tot\">' + exT('total') + '<\/th><\/tr><\/thead><tbody>';\n    if (months.length > 12) html = '<div class=\"hint\">Kéo ngang để xem đủ ' + months.length + ' tháng (mọi năm)<\/div>' + html;\n    groups.forEach(function (g) {\n      var rowTot = 0, label = (apt.feeTotals[g] && apt.feeTotals[g].label) || g;\n      html += '<tr><th>' + esc(label) + '<\/th>';\n      months.forEach(function (m) {\n        var v = Number((feeMap[g] && feeMap[g][m]) || 0); rowTot += v;\n        html += '<td class=\"' + (v > 0 ? 'has' : '') + '\">' + (v ? money(v) : '—') + '<\/td>';\n      });\n      html += '<td class=\"tot\">' + (rowTot ? money(rowTot) : '—') + '<\/td><\/tr>';\n    });\n    html += '<tr class=\"foot\"><th>' + exT('monthTotal') + '<\/th>';\n    var grand = 0;\n    months.forEach(function (m) {\n      var col = 0; groups.forEach(function (g) { col += Number((feeMap[g] && feeMap[g][m]) || 0); });\n      grand += col;\n      html += '<td class=\"' + (col > 0 ? 'has' : '') + '\">' + (col ? money(col) : '—') + '<\/td>';\n    });\n    html += '<td class=\"tot\">' + (grand ? money(grand) : '—') + '<\/td><\/tr><\/tbody><\/table><\/div>';\n    return html;\n  }\n\n  function renderFeeSide(list) {\n    var el = document.getElementById('long-fee-side');\n    if (!el) return;\n    var map = {}, rows, total;\n    (list || []).forEach(function (apt) {\n      (apt.owedFees || apt.feeList || []).forEach(function (f) {\n        var rem = Number(f.remaining) || 0; if (rem <= 0) return;\n        if (!map[f.group]) map[f.group] = { label: f.label || f.group, remaining: 0, count: 0 };\n        map[f.group].remaining += rem; map[f.group].count += 1;\n        if (f.label) map[f.group].label = f.label;\n      });\n    });\n    rows = Object.keys(map).map(function (k) { return { group: k, label: map[k].label, remaining: map[k].remaining, count: map[k].count }; }).sort(function (a, b) { return b.remaining - a.remaining; });\n    total = rows.reduce(function (s, x) { return s + x.remaining; }, 0);\n    longExport.feeRows = rows; longExport.total = total;\n    if (!rows.length) { el.innerHTML = '<div class=\"empty\">' + exT('emptyFeeMix') + '<\/div>'; return; }\n    el.innerHTML = '<table class=\"long-fee-table\"><thead><tr><th>' + exT('feeComponent') + '<\/th><th class=\"num\">' + exT('remaining') + '<\/th><th class=\"num\">' + exT('apts') + '<\/th><th class=\"num\">' + exT('share') + '<\/th><\/tr><\/thead><tbody>' +\n      rows.map(function (x) {\n        var pct = total ? Math.round(x.remaining / total * 1000) / 10 : 0;\n        return '<tr><td><b>' + esc(feeLab(x.label)) + '<\/b><\/td><td class=\"num\">' + money(x.remaining) + '<\/td><td class=\"num\">' + x.count + '<\/td><td class=\"num\">' + pct + '%<\/td><\/tr>';\n      }).join('') +\n      '<tr class=\"foot\"><td>' + exT('groupTotal') + '<\/td><td class=\"num\">' + money(total) + '<\/td><td class=\"num\">' + (list || []).length + '<\/td><td class=\"num\">100%<\/td><\/tr><\/tbody><\/table>';\n  }\n\n  function renderLong() {\n    var A = analyze();\n    var tabs = document.getElementById('long-tabs');\n    var body = document.getElementById('long-body');\n    var count = document.getElementById('long-count');\n    if (!body) return;\n    var longDebt = A.longDebt || { tiers: [], buckets: [], yearMonths: yearMonths(A.monthsAsc) };\n    var tiers = longDebt.tiers || longDebt.buckets || [];\n    var allMonths = A.monthsAsc || longDebt.yearMonths || [];\n    if (!longL2) longL2 = 'all';\n    if (!longL3) longL3 = 'all';\n    if (!tiers.some(function (t) { return t.key === longL1; })) {\n      var first = tiers.find(function (t) { return t.count > 0; }) || tiers[0];\n      longL1 = first ? first.key : 'lt12'; longL2 = 'all'; longL3 = 'all';\n    }\n    var found = longFind(longDebt, longL1, longL2, longL3);\n    if (longL2 !== 'all' && !found.band) { longL2 = 'all'; longL3 = 'all'; found = longFind(longDebt, longL1, longL2, longL3); }\n    if (longL3 !== 'all' && !found.month) { longL3 = 'all'; found = longFind(longDebt, longL1, longL2, longL3); }\n    var t1 = found.tier, band = found.band, monthNode = found.month, monthsList = found.monthsList || [], active = found.node;\n    if (tabs) {\n      var html = '';\n      var totRem = Number(longDebt.totalRemaining) || 0;\n      var sum1 = Number(longDebt.sumTier1) || 0;\n      html += '<div class=\"hint\" style=\"width:100%;margin:0 0 6px\">Tổng còn nợ: <b>' + money(totRem) + '<\/b> · Σ lớp 1: <b>' + money(sum1) + '<\/b>' +\n        (Math.abs(totRem - sum1) < 0.5 ? ' · khớp' : '') + ' · ' + (longDebt.totalCount || 0) + ' căn<\/div>';\n      html += '<div style=\"display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;width:100%;margin-bottom:6px\"><span style=\"font-size:10px;font-weight:800;color:#92400e;margin-top:8px;width:48px\">' + exT('tier1') + '<\/span><div class=\"ltabs\" style=\"margin:0;flex:1\">';\n      html += tiers.map(function (b) { return longPill(b, longL1 === b.key, '1'); }).join('');\n      html += '<\/div><\/div>';\n      if (t1) {\n        html += '<div style=\"display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;width:100%;margin-bottom:6px\"><span style=\"font-size:10px;font-weight:800;color:#92400e;margin-top:8px;width:48px\">' + exT('tier2') + '<\/span><div class=\"ltabs\" style=\"margin:0;flex:1\">';\n        html += longPill({ key: 'all', label: 'Tất cả', hint: t1.hint || t1.label, count: t1.count, remaining: t1.remaining }, longL2 === 'all', '2');\n        html += (t1.bands || []).map(function (b) { return longPill(b, longL2 === b.key, '2'); }).join('');\n        html += '<\/div><\/div>';\n        var parentL3 = band || t1;\n        html += '<div style=\"display:flex;flex-wrap:wrap;gap:8px;align-items:flex-start;width:100%;margin-bottom:6px\"><span style=\"font-size:10px;font-weight:800;color:#92400e;margin-top:8px;width:48px\">' + exT('tier3') + '<\/span><div class=\"ltabs\" style=\"margin:0;flex:1\">';\n        html += longPill({ key: 'all', label: 'Tất cả', hint: parentL3.hint || parentL3.label, count: parentL3.count, remaining: parentL3.remaining }, longL3 === 'all', '3');\n        html += monthsList.map(function (b) { return longPill(b, longL3 === b.key, '3'); }).join('');\n        html += '<\/div><\/div>';\n      }\n      tabs.innerHTML = html;\n      Array.prototype.forEach.call(tabs.querySelectorAll('button[data-tier]'), function (btn) {\n        btn.onclick = function () {\n          var tier = btn.getAttribute('data-tier');\n          var k = btn.getAttribute('data-k') || '';\n          if (tier === '1') setLongTier1(k);\n          else if (tier === '2') setLongTier2(k);\n          else if (tier === '3') setLongTier3(k);\n        };\n      });\n    }\n    if (!active) { body.innerHTML = '<div class=\"empty\">Chưa có nợ tồn<\/div>'; renderFeeSide([]); if (count) count.textContent = ''; return; }\n    longTab = active.key;\n    var list = (active.apts || []).slice();\n    if (state.search) list = list.filter(function (x) { return (x.code + ' ' + x.name).toLowerCase().indexOf(state.search) >= 0; });\n    renderFeeSide(list);\n    var path = [t1 && t1.label, longL2 === 'all' ? 'Tất cả' : (band && band.label), longL3 === 'all' ? 'Tất cả' : (monthNode && monthNode.label)].filter(Boolean).join(' › ');\n    longExport.apts = (list || []).map(function (x) {\n      var feeRem = {};\n      Object.keys(x.feeTotals || {}).forEach(function (g) { feeRem[g] = Number(x.feeTotals[g].remaining) || 0; });\n      return {\n        code: x.code, name: x.name, key: x.key,\n        ApartmentCode: x.code, ApartmentName: x.name,\n        receivable: x.rec, collected: x.col, remaining: x.rem,\n        rec: x.rec, col: x.col, rem: x.rem,\n        debtMonthCount: x.debtMonthCount, owedFeeCount: x.owedFeeCount,\n        feeTotals: x.feeTotals || {}, feeRem: feeRem, feeMonthRem: x.feeMonthRem || {},\n        months: x.months || {}, owedFees: x.owedFees || x.feeList || []\n      };\n    });\n    longExport.path = path;\n    longExport.meta = { l1: longL1, l2: longL2, l3: longL3, count: list.length, remaining: active.remaining };\n    if (count) count.textContent = list.length + ' căn · ' + path;\n    if (!list.length) {\n      body.innerHTML = '<div class=\"empty\">Không có căn trong nhóm này' + (state.month ? ' — bỏ lọc tháng để xem' : '') + '<\/div>';\n      return;\n    }\n    var htmlT = '<table><thead><tr><th>' + exT('colStt') + '<\/th><th>' + exT('aptName') + '<\/th><th>' + exT('aptCode') + '<\/th><th class=\"num\">' + exT('monthsOwed') + '<\/th><th class=\"num\">' + exT('receivable') + '<\/th><th class=\"num\">' + exT('collected') + '<\/th><th class=\"num\">' + exT('remainingShort') + '<\/th><th class=\"num\">' + exT('feeCats') + '<\/th><\/tr><\/thead><tbody>';\n    list.slice(0, 300).forEach(function (x, i) {\n      var id = active.key + '|' + x.key;\n      var open = !!expandedLong[id];\n      htmlT += '<tr class=\"apt' + (open ? ' open' : '') + '\" data-b=\"' + esc(active.key) + '\" data-key=\"' + esc(x.key) + '\">' +\n        '<td class=\"num\">' + (open ? '▼' : '▶') + ' ' + (i + 1) + '<\/td>' +\n        '<td>' + esc(x.name) + '<\/td><td><b>' + esc(x.code) + '<\/b><\/td>' +\n        '<td class=\"num\"><b>' + (x.debtMonthCount || 0) + '<\/b><\/td>' +\n        '<td class=\"num\">' + money(x.rec) + '<\/td><td class=\"num c-col\">' + money(x.col) + '<\/td>' +\n        '<td class=\"num c-rem\"><b>' + money(x.rem) + '<\/b><\/td><td class=\"num\"><b>' + x.owedFeeCount + '<\/b><\/td><\/tr>';\n      if (open) htmlT += '<tr class=\"long-detail\"><td colspan=\"8\">' + matrixHtml(x, aptMonthCols(x, allMonths)) + '<\/td><\/tr>';\n    });\n    htmlT += '<\/tbody><\/table>';\n    body.innerHTML = htmlT;\n    Array.prototype.forEach.call(body.querySelectorAll('tr.apt[data-key]'), function (el) {\n      el.onclick = function () { toggleLong(el.getAttribute('data-b'), el.getAttribute('data-key')); };\n    });\n    scrollMxEnd(body);\n  }\n\n\n  function openMonthApts(monthKey) {\n    var A = lastA || analyze();\n    var modal = document.getElementById('xmodal');\n    var title = document.getElementById('x-title');\n    var body = document.getElementById('x-body');\n    if (!modal || !body) return;\n    var mk = String(monthKey || '');\n    var list = (A.aptList || []).filter(function (apt) {\n      return (Number((apt.months || {})[mk]) || 0) > 0;\n    }).sort(function (a, b) {\n      return (Number((b.months || {})[mk]) || 0) - (Number((a.months || {})[mk]) || 0);\n    });\n    if (title) title.textContent = 'Căn còn nợ · ' + monthLab(mk);\n    if (!list.length) {\n      body.innerHTML = '<div class=\"empty\">Không có căn còn nợ tháng này<\/div>';\n      modal.classList.add('on');\n      return;\n    }\n    var html = '<div class=\"hint\">' + list.length + ' căn · click dòng để xem chi tiết phí × tháng<\/div>';\n    html += '<div class=\"debt-scroll\" style=\"max-height:70vh\"><table class=\"xt\"><thead><tr><th>' + exT('colStt') + '<\/th><th>' + exT('aptCodeShort') + '<\/th><th>' + exT('aptNameShort') + '<\/th><th class=\"num\">' + exT('monthDebt') + '<\/th><th class=\"num\">' + exT('totalDebt') + '<\/th><th class=\"num\">' + exT('monthsOwed') + '<\/th><th class=\"num\">' + exT('feeCatsShort') + '<\/th><\/tr><\/thead><tbody>';\n    list.slice(0, 300).forEach(function (apt, i) {\n      html += '<tr class=\"row-click\" data-key=\"' + esc(apt.key) + '\"><td>' + (i + 1) + '<\/td><td><b>' + esc(apt.code) + '<\/b><\/td><td>' + esc(apt.name) +\n        '<\/td><td class=\"num has\">' + money((apt.months || {})[mk] || 0) + '<\/td><td class=\"num has\">' + money(apt.rem) +\n        '<\/td><td class=\"num\">' + (apt.debtMonthCount || 0) + '<\/td><td class=\"num\">' + (apt.owedFeeCount || 0) + '<\/td><\/tr>';\n    });\n    html += '<\/tbody><\/table><\/div>';\n    body.innerHTML = html;\n    Array.prototype.forEach.call(body.querySelectorAll('tr.row-click[data-key]'), function (el) {\n      el.onclick = function () {\n        var key = el.getAttribute('data-key');\n        var apt = (A.aptList || []).find(function (x) { return x.key === key; });\n        if (!apt) return;\n        if (title) title.textContent = apt.code + ' · ' + apt.name;\n        body.innerHTML = '<div class=\"hint\">Chi tiết phí × tháng của căn<\/div>' + matrixHtml(apt, aptMonthCols(apt, A.monthsAsc));\n        scrollMxEnd(body);\n      };\n    });\n    modal.classList.add('on');\n  }\n\n  function renderFeeTrend(A, feeSource) {\n    var el = document.getElementById('fee-trend');\n    if (!el) return;\n    var fees = feeSource || [];\n    var months = A.monthsAsc || [];\n    if (!fees.length || !months.length) {\n      el.innerHTML = '<div class=\"empty\">' + exT('noFeeTrend') + '<\/div>';\n      return;\n    }\n    var totals = {};\n    fees.forEach(function (f) { totals[f.group] = 0; });\n    var html = '<div class=\"hint\">' + exT('clickMonth') + '<\/div>';\n    html += '<div class=\"debt-scroll fee-trend-wrap\"><table class=\"fee-trend\"><thead><tr>' + exT('monthWord') + '<\/th>';\n    fees.forEach(function (f) { html += '<th>' + esc(feeLab(f.label)) + '<\/th>'; });\n    html += '' + exT('totalDebt') + '<\/th><\/tr><\/thead><tbody>';\n    months.forEach(function (m) {\n      var rowSum = 0;\n      html += '<tr class=\"row-click\" data-m=\"' + esc(m) + '\"><th>' + esc(monthLab(m)) + '<\/th>';\n      fees.forEach(function (f) {\n        var v = (A.heat && A.heat[m] && A.heat[m][f.group]) || 0;\n        totals[f.group] += v;\n        rowSum += v;\n        html += '<td class=\"' + (v ? 'has' : '') + '\">' + (v ? money(v) : '—') + '<\/td>';\n      });\n      html += '<td class=\"' + (rowSum ? 'has' : '') + '\">' + (rowSum ? money(rowSum) : '—') + '<\/td><\/tr>';\n    });\n    html += '<tr class=\"foot\">' + exT('total') + '<\/th>';\n    var grand = 0;\n    fees.forEach(function (f) {\n      grand += totals[f.group];\n      html += '<td>' + money(totals[f.group]) + '<\/td>';\n    });\n    html += '<td>' + money(grand) + '<\/td><\/tr><\/tbody><\/table><\/div>';\n    el.innerHTML = html;\n    Array.prototype.forEach.call(el.querySelectorAll('tr.row-click[data-m]'), function (row) {\n      row.onclick = function () { openMonthApts(row.getAttribute('data-m')); };\n    });\n  }\n\n  function renderCharts(A, feeSource) {\n    var mkeys = A.monthsAsc || sortMonths(Object.keys(A.monthMap));\n    var mlabels = mkeys.map(monthLab);\n    var rateSeries = mkeys.map(function (k) {\n      var slot = A.monthMap[k] || { rec: 0, col: 0 };\n      return slot.rec > 0 ? Math.round(slot.col / slot.rec * 1000) / 10 : 0;\n    });\n    var c1 = ensure('c-col'), c2 = ensure('c-pie'), c3 = ensure('c-mon'), c4 = ensure('c-line');\n    var c5 = ensure('c-top'), c6 = ensure('c-aging'), c7 = ensure('c-rate');\n\n    if (c1) {\n      c1.setOption({\n        color: [METRIC.rec, METRIC.col, METRIC.rem],\n        tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { fontSize: 10 } },\n        grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },\n        xAxis: { type: 'category', data: feeSource.map(function (f) { return feeLab(f.label); }), axisLabel: { fontSize: 10, interval: 0, rotate: feeSource.length > 4 ? 16 : 0 } },\n        yAxis: { type: 'value', axisLabel: { formatter: short } },\n        series: [\n          { name: exT('receivable'), type: 'bar', data: feeSource.map(function (f) { return f.receivable; }), barMaxWidth: 16 },\n          { name: exT('collected'), type: 'bar', data: feeSource.map(function (f) { return f.collected; }), barMaxWidth: 16 },\n          { name: exT('remaining'), type: 'bar', data: feeSource.map(function (f) { return f.remaining; }), barMaxWidth: 16 }\n        ]\n      }, true);\n      c1.off('click'); c1.on('click', function (p) { var hit = feeSource[p.dataIndex]; if (hit) setFee(hit.group); });\n    }\n    if (c2) {\n      var pieData = feeSource.filter(function (f) { return f.remaining > 0; }).map(function (f) {\n        return { name: feeLab(f.label), value: f.remaining, group: f.group };\n      });\n      c2.setOption({\n        color: COLORS, tooltip: { trigger: 'item' },\n        series: [{\n          type: 'pie', radius: ['36%', '68%'], data: pieData,\n          label: { fontSize: 10, formatter: function (p) { return p.name + '\\\n' + short(p.value) + ' · ' + p.percent + '%'; } },\n          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 }\n        }]\n      }, true);\n      c2.off('click'); c2.on('click', function (p) { if (p.data && p.data.group) setFee(p.data.group); });\n    }\n    if (c3) {\n      c3.setOption({\n        color: [METRIC.rec, METRIC.col, METRIC.rem, '#f59e0b'],\n        tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { fontSize: 10 } },\n        grid: { left: 8, right: 48, top: 36, bottom: 28, containLabel: true },\n        xAxis: { type: 'category', data: mlabels, axisLabel: { fontSize: 10, interval: 0, rotate: mlabels.length > 6 ? 35 : 0 } },\n        yAxis: [\n          { type: 'value', axisLabel: { formatter: short } },\n          { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } }\n        ],\n        series: [\n          { name: exT('receivable'), type: 'bar', data: mkeys.map(function (k) { return A.monthMap[k].rec; }), barMaxWidth: 14 },\n          { name: exT('collected'), type: 'bar', data: mkeys.map(function (k) { return A.monthMap[k].col; }), barMaxWidth: 14 },\n          { name: exT('remaining'), type: 'bar', data: mkeys.map(function (k) { return A.monthMap[k].rem; }), barMaxWidth: 14 },\n          { name: exT('ratePct'), type: 'line', yAxisIndex: 1, smooth: true, showSymbol: true, symbolSize: 7, data: rateSeries, itemStyle: { color: '#f59e0b' }, lineStyle: { width: 3 } }\n        ]\n      }, true);\n      c3.off('click'); c3.on('click', function (p) { if (mkeys[p.dataIndex]) setMonth(mkeys[p.dataIndex]); });\n    }\n    if (c7) {\n      c7.setOption({\n        color: ['#f59e0b', METRIC.rem],\n        tooltip: { trigger: 'axis' }, legend: { top: 0, textStyle: { fontSize: 10 } },\n        grid: { left: 8, right: 48, top: 36, bottom: 28, containLabel: true },\n        xAxis: { type: 'category', data: mlabels, axisLabel: { fontSize: 10, interval: 0, rotate: mlabels.length > 6 ? 35 : 0 } },\n        yAxis: [\n          { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' } },\n          { type: 'value', axisLabel: { formatter: short }, splitLine: { show: false } }\n        ],\n        series: [\n          { name: exT('ratePct'), type: 'line', smooth: true, showSymbol: true, symbolSize: 8, data: rateSeries, areaStyle: { color: 'rgba(245,158,11,0.12)' }, lineStyle: { width: 3 } },\n          { name: exT('remaining'), type: 'bar', yAxisIndex: 1, barMaxWidth: 14, data: mkeys.map(function (k) { return A.monthMap[k].rem; }), itemStyle: { color: 'rgba(244,63,94,0.45)' } }\n        ]\n      }, true);\n    }\n    if (c6) {\n      var agingData = (A.aging || []).map(function (b) {\n        return { name: b.label, value: b.remaining, count: b.count };\n      }).filter(function (x) { return x.value > 0; });\n      c6.setOption({\n        color: ['#10b981', '#f59e0b', '#f43f5e'],\n        tooltip: { trigger: 'item', formatter: function (p) { return p.name + '<br/>' + money(p.value) + ' · ' + (p.data.count || 0) + ' căn'; } },\n        series: [{\n          type: 'pie', radius: ['40%', '70%'], data: agingData,\n          label: { fontSize: 10, formatter: function (p) { return p.name + '\\\n' + short(p.value) + ' · ' + p.percent + '%'; } },\n          itemStyle: { borderRadius: 4, borderColor: '#fff', borderWidth: 2 }\n        }]\n      }, true);\n    }\n    if (c4) {\n      var lineFees = feeSource.filter(function (f) {\n        return mkeys.some(function (m) { return ((A.heat[m] || {})[f.group] || 0) > 0; });\n      });\n      c4.setOption({\n        color: COLORS, tooltip: { trigger: 'axis' },\n        legend: { top: 0, type: 'scroll', textStyle: { fontSize: 10 } },\n        grid: { left: 8, right: 12, top: 42, bottom: 28, containLabel: true },\n        xAxis: { type: 'category', data: mlabels, axisLabel: { fontSize: 10, interval: 0, rotate: mlabels.length > 6 ? 35 : 0 } },\n        yAxis: { type: 'value', axisLabel: { formatter: short } },\n        series: lineFees.map(function (f) {\n          return {\n            name: feeLab(f.label), type: 'line', smooth: true, showSymbol: true, symbolSize: 7,\n            data: mkeys.map(function (m) { return (A.heat[m] && A.heat[m][f.group]) || 0; })\n          };\n        })\n      }, true);\n    }\n    if (c5) {\n      var top = A.aptList.filter(function (x) { return !state.onlyDebt || x.rem > 0; });\n      if (state.search) top = top.filter(function (x) { return (x.code + ' ' + x.name).toLowerCase().indexOf(state.search) >= 0; });\n      top = top.slice(0, 12).reverse();\n      c5.setOption({\n        tooltip: { trigger: 'axis' },\n        grid: { left: 8, right: 12, top: 8, bottom: 8, containLabel: true },\n        xAxis: { type: 'value', axisLabel: { formatter: short } },\n        yAxis: { type: 'category', data: top.map(function (d) { return d.code; }), axisLabel: { fontSize: 10 } },\n        series: [{ type: 'bar', data: top.map(function (d) { return d.rem; }), itemStyle: { color: '#f43f5e', borderRadius: [0, 4, 4, 0] }, barMaxWidth: 14 }]\n      }, true);\n      c5.off('click'); c5.on('click', function (p) { var hit = top[p.dataIndex]; if (hit) openD(hit.key); });\n    }\n  }\n\n  window.openD = function (key) {\n    var A = analyze();\n    var apt = A.aptList.find(function (x) { return x.key === key || x.code === key; });\n    if (!apt) return;\n    var html = '<div style=\"display:flex;justify-content:space-between;align-items:flex-start\"><div>' +\n      '<div style=\"font-size:10px;color:#4f46e5;font-weight:800\">CHI TIẾT CĂN HỘ<\/div>' +\n      '<h3 style=\"margin:4px 0\">' + esc(apt.name) + '<\/h3><div style=\"font-size:11px;color:#64748b\">' + esc(apt.code) + '<\/div><\/div>' +\n      '<button class=\"btn ghost\" onclick=\"closeD()\">Đóng<\/button><\/div>';\n    html += '<div style=\"display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin:12px 0\">' +\n      '<div class=\"kpi light\"><span data-ex=\"receivable\">Phải thu<\/span><b>' + short(apt.rec) + '<\/b><\/div>' +\n      '<div class=\"kpi light\"><span data-ex=\"collected\">Đã thu<\/span><b>' + short(apt.col) + '<\/b><\/div>' +\n      '<div class=\"kpi light\"><span data-ex=\"remainingShort\">Còn lại<\/span><b>' + short(apt.rem) + '<\/b><\/div><\/div>';\n    (apt.owedFees || []).forEach(function (f) {\n      html += '<div class=\"fee-card\"><div class=\"fee-t\">' + esc(feeLab(f.label)) + '<\/div>' +\n        '<div class=\"fee-m\">' + exT('receivable') + ' ' + money(f.receivable) + ' · ' + exT('collected') + ' ' + money(f.collected) +\n        ' · ' + exT('remainWord') + ' <b>' + money(f.remaining) + '<\/b><\/div><\/div>';\n    });\n    document.getElementById('drawer-panel').innerHTML = html;\n    document.getElementById('drawer').classList.add('on');\n  };\n\n  var lastA = null, lastFees = [];\n  function deltaHtml(d, moneyMode) {\n    if (!d) return '';\n    var sign = d.abs > 0 ? '+' : '';\n    var main = moneyMode ? (sign + short(d.abs)) : (sign + d.abs);\n    var pct = d.pct == null ? '' : (' (' + sign + d.pct + '%)');\n    var cls = d.abs > 0 ? 'up' : (d.abs < 0 ? 'down' : '');\n    return '<span class=\"delta ' + cls + '\">' + main + pct + '<\/span>';\n  }\n  function computeYoy(A) {\n    if (!state.year) return null;\n    var prev = Number(state.year) - 1;\n    if (!prev) return null;\n    var mm = state.month ? (periodKey(state.month) % 100) : 0;\n    var rows = D.rows.filter(function (r) {\n      var k = periodKey(r.m);\n      if (Math.floor(k / 100) !== prev) return false;\n      if (mm && (k % 100) !== mm) return false;\n      return true;\n    });\n    rows = project(rows, state.fee);\n    var rec = 0, col = 0, rem = 0;\n    rows.forEach(function (r) { rec += r.r; col += r.o; rem += r.e; });\n    var rate = rec ? Math.round(col / rec * 100) : 0;\n    function delta(cur, prevV) {\n      var d = (Number(cur) || 0) - (Number(prevV) || 0);\n      return { abs: d, pct: prevV ? Math.round(d / Math.abs(prevV) * 1000) / 10 : null };\n    }\n    return {\n      year: prev,\n      dRec: delta(A.receivable, rec),\n      dCol: delta(A.collected, col),\n      dRem: delta(A.remaining, rem),\n      dRate: delta(Math.round((A.rate || 0) * 100), rate)\n    };\n  }\n  function renderYoy(A) {\n    var el = document.getElementById('yoy');\n    if (!el) return;\n    var yoy = computeYoy(A);\n    if (!yoy) { el.classList.add('hidden'); el.innerHTML = ''; return; }\n    el.classList.remove('hidden');\n    el.innerHTML = '<div class=\"yoy-h\">' + exT('yoyCompare') + ' ' + esc(yoy.year) + '<\/div><div class=\"yoy-g\">' +\n      '<div><span data-ex=\"receivable\">Phải thu<\/span><b>' + short(A.receivable) + '<\/b>' + deltaHtml(yoy.dRec, true) + '<\/div>' +\n      '<div><span data-ex=\"collected\">Đã thu<\/span><b>' + short(A.collected) + '<\/b>' + deltaHtml(yoy.dCol, true) + '<\/div>' +\n      '<div><span>Còn nợ<\/span><b>' + short(A.remaining) + '<\/b>' + deltaHtml(yoy.dRem, true) + '<\/div>' +\n      '<div><span>% đã thu<\/span><b>' + Math.round((A.rate || 0) * 100) + '%<\/b>' + deltaHtml(yoy.dRate, false) + '<\/div><\/div>';\n  }\n  function renderWatch(A) {\n    var el = document.getElementById('watch');\n    var count = document.getElementById('watch-count');\n    if (!el) return;\n    var hot = {};\n    (A.hotApts || []).forEach(function (x) { hot[x.key] = true; });\n    var list = (A.aptList || []).filter(function (x) {\n      if (x.rem <= 0) return false;\n      var isLong = (x.debtMonthCount || 0) >= 7;\n      var isHot = !!hot[x.key];\n      if (!isLong && !isHot) return false;\n      x.watchReason = (isLong && isHot) ? 'Nóng + kéo dài' : (isLong ? 'Nợ kéo dài' : 'Căn nóng');\n      x.watchScore = x.rem + (x.debtMonthCount || 0) * 1e6 + (isHot ? 5e7 : 0) + ((x.debtMonthCount || 0) >= 13 ? 1e8 : 0);\n      return true;\n    }).sort(function (a, b) { return b.watchScore - a.watchScore; }).slice(0, 30);\n    if (count) count.textContent = list.length + ' căn ưu tiên';\n    A.watchlist = list;\n    if (!list.length) { el.innerHTML = '<div class=\"empty\">Không có căn trong danh sách ưu tiên đôn<\/div>'; return; }\n    el.innerHTML = '<table><thead><tr><th>' + exT('colStt') + '<\/th><th>' + exT('aptCodeShort') + '<\/th><th>' + exT('aptNameShort') + '<\/th><th>' + exT('reason') + '<\/th><th class=\"num\">' + exT('monthsOwed') + '<\/th><th class=\"num\">' + exT('remainingShort') + '<\/th><\/tr><\/thead><tbody>' +\n      list.map(function (x, i) {\n        return '<tr class=\"apt\" data-key=\"' + esc(x.key) + '\"><td class=\"num\">' + (i + 1) + '<\/td><td><b>' + esc(x.code) + '<\/b><\/td><td>' + esc(x.name) +\n          '<\/td><td><span class=\"tag\">' + esc(reasonLab(x.watchReason)) + '<\/span><\/td><td class=\"num\">' + (x.debtMonthCount || 0) +\n          '<\/td><td class=\"num c-rem\"><b>' + money(x.rem) + '<\/b><\/td><\/tr>';\n      }).join('') + '<\/tbody><\/table>';\n    Array.prototype.forEach.call(el.querySelectorAll('tr.apt[data-key]'), function (tr) {\n      tr.onclick = function () { openD(tr.getAttribute('data-key')); };\n    });\n  }\n  function renderHeat(A, fees) {\n    var el = document.getElementById('heat');\n    if (!el) return;\n    var months = A.monthsAsc || [];\n    if (!months.length || !fees.length) { el.innerHTML = '<div class=\"empty\">' + exT('noHeat') + '<\/div>'; return; }\n    var html = '<table class=\"heat\"><thead><tr>' + exT('monthWord') + '<\/th>';\n    fees.forEach(function (f) { html += '<th>' + esc(feeLab(f.label)) + '<\/th>'; });\n    html += '<\/tr><\/thead><tbody>';\n    months.forEach(function (m) {\n      html += '<tr><th>' + esc(monthLab(m)) + '<\/th>';\n      fees.forEach(function (f) {\n        var v = (A.heat && A.heat[m] && A.heat[m][f.group]) || 0;\n        html += '<td class=\"' + (v ? 'has' : '') + '\">' + (v ? short(v) : '—') + '<\/td>';\n      });\n      html += '<\/tr>';\n    });\n    el.innerHTML = html + '<\/tbody><\/table>';\n  }\n  window.closeX = function () {\n    var el = document.getElementById('xmodal');\n    if (el) el.classList.remove('on');\n  };\n  window.openX = function (kind) {\n    var A = lastA;\n    var fees = lastFees || [];\n    var modal = document.getElementById('xmodal');\n    var title = document.getElementById('x-title');\n    var body = document.getElementById('x-body');\n    if (!modal || !body || !A) return;\n    var mkeys = A.monthsAsc || [];\n    var html = '', heading = 'Chi tiết';\n    if (kind === 'fee-col' || kind === 'pie') {\n      heading = kind === 'pie' ? t('debt_fee_pie') : t('debt_fee_alloc');\n      html = '<table class=\"xt\"><thead><tr><th>' + exT('feeGroup') + '<\/th><th class=\"num\">' + exT('receivable') + '<\/th><th class=\"num\">' + exT('collected') + '<\/th><th class=\"num\">' + exT('remaining') + '<\/th><th class=\"num\">' + exT('ratePct') + '<\/th><\/tr><\/thead><tbody>' +\n        fees.map(function (f) {\n          var pct = f.receivable ? Math.round(f.collected / f.receivable * 100) : 0;\n          return '<tr><td>' + esc(feeLab(f.label)) + '<\/td><td class=\"num\">' + money(f.receivable) + '<\/td><td class=\"num\">' + money(f.collected) +\n            '<\/td><td class=\"num\">' + money(f.remaining) + '<\/td><td class=\"num\">' + pct + '%<\/td><\/tr>';\n        }).join('') + '<\/tbody><\/table>';\n    } else if (kind === 'months' || kind === 'rate') {\n      heading = kind === 'rate' ? t('debt_rate_months') : t('debt_trend_months');\n      html = '<div class=\"hint\">' + exT('clickMonth') + '<\/div>';\n      html += '<div class=\"debt-scroll\" style=\"max-height:70vh\"><table class=\"xt\"><thead><tr><th>' + exT('monthWord') + '<\/th><th class=\"num\">' + exT('receivable') + '<\/th><th class=\"num\">' + exT('collected') + '<\/th><th class=\"num\">' + exT('remaining') + '<\/th><th class=\"num\">' + exT('ratePct') + '<\/th><\/tr><\/thead><tbody>' +\n        mkeys.map(function (k) {\n          var s = A.monthMap[k] || { rec: 0, col: 0, rem: 0 };\n          var pct = s.rec ? Math.round(s.col / s.rec * 1000) / 10 : 0;\n          return '<tr class=\"row-click\" data-m=\"' + esc(k) + '\"><td>' + esc(monthLab(k)) + '<\/td><td class=\"num\">' + money(s.rec) + '<\/td><td class=\"num\">' + money(s.col) +\n            '<\/td><td class=\"num' + (s.rem ? ' has' : '') + '\">' + money(s.rem) + '<\/td><td class=\"num\">' + pct + '%<\/td><\/tr>';\n        }).join('') + '<\/tbody><\/table><\/div>';\n    } else if (kind === 'fee-line') {\n      heading = t('debt_fee_line');\n      html = '<div class=\"hint\">' + exT('clickMonth') + '<\/div>';\n      html += '<div class=\"debt-scroll\" style=\"max-height:70vh\"><table class=\"xt\"><thead><tr>' + exT('monthWord') + '<\/th>' + fees.map(function (f) { return '<th class=\"num\">' + esc(feeLab(f.label)) + '<\/th>'; }).join('') +\n        '<\/tr><\/thead><tbody>' + mkeys.map(function (k) {\n          return '<tr class=\"row-click\" data-m=\"' + esc(k) + '\"><td>' + esc(monthLab(k)) + '<\/td>' + fees.map(function (f) {\n            var v = (A.heat && A.heat[k] && A.heat[k][f.group]) || 0;\n            return '<td class=\"num' + (v ? ' has' : '') + '\">' + (v ? money(v) : '—') + '<\/td>';\n          }).join('') + '<\/tr>';\n        }).join('') + '<\/tbody><\/table><\/div>';\n    } else if (kind === 'top') {\n      heading = t('debt_top_apts');\n      var top = (A.aptList || []).filter(function (x) { return x.rem > 0; }).slice(0, 40);\n      html = '<table class=\"xt\"><thead><tr><th>' + exT('colStt') + '<\/th><th>' + exT('aptCodeShort') + '<\/th><th>' + exT('aptNameShort') + '<\/th><th class=\"num\">' + exT('remaining') + '<\/th><th class=\"num\">' + exT('monthsOwed') + '<\/th><\/tr><\/thead><tbody>' +\n        top.map(function (x, i) {\n          return '<tr><td>' + (i + 1) + '<\/td><td>' + esc(x.code) + '<\/td><td>' + esc(x.name) + '<\/td><td class=\"num\">' + money(x.rem) +\n            '<\/td><td class=\"num\">' + (x.debtMonthCount || 0) + '<\/td><\/tr>';\n        }).join('') + '<\/tbody><\/table>';\n    } else if (kind === 'aging') {\n      heading = t('debt_aging');\n      html = '<table class=\"xt\"><thead><tr><th>' + exT('group') + '<\/th><th class=\"num\">' + exT('apts') + '<\/th><th class=\"num\">' + exT('remaining') + '<\/th><\/tr><\/thead><tbody>' +\n        (A.aging || []).map(function (b) {\n          return '<tr><td>' + esc(b.label) + '<\/td><td class=\"num\">' + b.count + '<\/td><td class=\"num\">' + money(b.remaining) + '<\/td><\/tr>';\n        }).join('') + '<\/tbody><\/table>';\n    }\n    if (title) title.textContent = heading;\n    body.innerHTML = html || '<div class=\"empty\">Không có dữ liệu<\/div>';\n    Array.prototype.forEach.call(body.querySelectorAll('tr.row-click[data-m]'), function (row) {\n      row.onclick = function () { openMonthApts(row.getAttribute('data-m')); };\n    });\n    modal.classList.add('on');\n  };\n\n  window.applyF = function () {\n    readF();\n    var A = analyze();\n    var pct = Math.round(A.rate * 100);\n    document.getElementById('ring').style.setProperty('--pct', pct + '%');\n    document.getElementById('kpi-rate').textContent = pct + '%';\n    document.getElementById('kpi-r').textContent = short(A.receivable);\n    document.getElementById('kpi-o').textContent = short(A.collected);\n    document.getElementById('kpi-e').textContent = short(A.remaining);\n    document.getElementById('kpi-n').textContent = A.aptCount;\n    document.getElementById('kpi-d').textContent = A.debtors;\n    document.getElementById('kpi-rows').textContent = A.rowCount;\n    var projEl = document.getElementById('ex-project');\n    var pname = projectName();\n    if (projEl) projEl.textContent = pname ? (exT('dbLabel') + ': ' + pname) : '';\n    if (pname && document.title.indexOf(pname) < 0) document.title = (document.getElementById('ex-title') && document.getElementById('ex-title').textContent || 'Báo cáo công nợ') + ' — ' + pname;\n    document.getElementById('meta').textContent = (pname ? pname + ' · ' : '') + exT('exported') + ' ' + D.exportedAt + (D.user ? ' · ' + D.user : '') +\n      (state.month ? ' · ' + exT('monthWord') + ' ' + monthLab(state.month) : '') +\n      (state.fee ? ' · ' + feeLab(((D.catalog.find(function (c) { return c.group === state.fee; }) || {}).label || state.fee)) : '');\n    var feeSource = state.hideZero\n      ? A.feeList.filter(function (f) { return f.receivable || f.collected || f.remaining; })\n      : A.feeList;\n    document.getElementById('breaks').innerHTML =\n      breakHtml(exT('totalRec'), A.receivable, 'receivable', A.feeList, state.hideZero) +\n      breakHtml(exT('totalCol'), A.collected, 'collected', A.feeList, state.hideZero) +\n      breakHtml(exT('totalRem'), A.remaining, 'remaining', A.feeList, state.hideZero);\n    Array.prototype.forEach.call(document.querySelectorAll('#breaks .br[data-fee]'), function (el) {\n      el.onclick = function () { setFee(el.getAttribute('data-fee')); };\n    });\n    renderAgingHot(A);\n    renderLong();\n    renderFeeTrend(A, feeSource);\n    renderYoy(A);\n    renderWatch(A);\n    renderHeat(A, feeSource);\n    lastA = A;\n    lastFees = feeSource;\n\n    var views = document.querySelectorAll('.view');\n    var wasHidden = [];\n    Array.prototype.forEach.call(views, function (el) {\n      if (el.classList.contains('hidden')) { wasHidden.push(el); el.classList.remove('hidden'); }\n    });\n    renderCharts(A, feeSource);\n    wasHidden.forEach(function (el) { el.classList.add('hidden'); });\n    resizeCharts();\n\n    var list = A.aptList.slice();\n    if (state.onlyDebt) list = list.filter(function (x) { return x.rem > 0; });\n    if (state.search) list = list.filter(function (x) {\n      return (x.code + ' ' + x.name).toLowerCase().indexOf(state.search) >= 0;\n    });\n    document.getElementById('apt-count').textContent = list.length + ' căn';\n    var rowsHtml = '';\n    list.slice(0, 400).forEach(function (x, i) {\n      var open = !!expanded[x.key];\n      var kids = (x.owedFees || []).slice();\n      if (state.fee) kids = kids.filter(function (f) { return f.group === state.fee; });\n      rowsHtml += '<tr class=\"apt' + (open ? ' open' : '') + '\" data-key=\"' + esc(x.key) + '\">' +\n        '<td class=\"num\">' + (open ? '▼' : '▶') + ' ' + (i + 1) + '<\/td>' +\n        '<td>' + esc(x.name) + '<\/td>' +\n        '<td><b>' + esc(x.code) + '<\/b><\/td>' +\n        '<td class=\"num\">' + money(x.rec) + '<\/td>' +\n        '<td class=\"num c-col\">' + money(x.col) + '<\/td>' +\n        '<td class=\"num c-col\">' + x.collectPct + '%<\/td>' +\n        '<td class=\"num c-rem\"><b>' + money(x.rem) + '<\/b><\/td>' +\n        '<td class=\"num c-rem\">' + x.remainPct + '%<\/td>' +\n        '<td class=\"num\"><b>' + x.owedFeeCount + '<\/b><\/td><\/tr>';\n      if (open) {\n        if (!kids.length) rowsHtml += '<tr class=\"child\"><td><\/td><td colspan=\"8\">Không còn loại phí nợ<\/td><\/tr>';\n        else kids.forEach(function (f) {\n          var cp = f.receivable ? Math.round(f.collected / f.receivable * 100) : 0;\n          var rp = f.receivable ? Math.round(f.remaining / f.receivable * 100) : 0;\n          rowsHtml += '<tr class=\"child fee\"><td><\/td><td colspan=\"2\">↳ ' + esc(feeLab(f.label)) + '<\/td>' +\n            '<td class=\"num\">' + money(f.receivable) + '<\/td><td class=\"num c-col\">' + money(f.collected) +\n            '<\/td><td class=\"num\">' + cp + '%<\/td><td class=\"num c-rem\"><b>' + money(f.remaining) +\n            '<\/b><\/td><td class=\"num\">' + rp + '%<\/td><td><\/td><\/tr>';\n        });\n      }\n    });\n    document.getElementById('apt-body').innerHTML = rowsHtml || '<tr><td colspan=\"9\">Không có dữ liệu<\/td><\/tr>';\n    Array.prototype.forEach.call(document.querySelectorAll('#apt-body tr.apt[data-key]'), function (el) {\n      el.onclick = function () { toggleApt(el.getAttribute('data-key')); };\n    });\n    resizeCharts();\n  };\n\n  applyExLang();\n  fillSelects();\n  switchView(activeView);\n  if (window.echarts) applyF();\n  else {\n    var t = setInterval(function () { if (window.echarts) { clearInterval(t); applyF(); } }, 80);\n  }\n  window.addEventListener('resize', resizeCharts);\n})();\n";
  const html = "<!DOCTYPE html><html lang=\"vi\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Báo cáo công nợ<\/title><style>" + css + "<\/style><\/head><body><div class=\"wrap\">\n<div class=\"sticky-chrome\">\n<div class=\"topbar\"><div><h1 id=\"ex-title\">Công nợ theo thời điểm<\/h1><div class=\"project\" id=\"ex-project\"><\/div><div class=\"meta\" id=\"meta\"><\/div><\/div>\n<div class=\"topbar-actions\"><div class=\"lang-sw\" onclick=\"toggleExLang()\" title=\"Language\"><span id=\"ex-vi\" class=\"on\">VIE<\/span><span id=\"ex-en\">ENG<\/span><\/div><button class=\"btn ghost\" onclick=\"resetF()\" data-ex=\"refresh\">Refresh<\/button> <button class=\"btn\" id=\"ex-print\" onclick=\"window.print()\">In / PDF<\/button><\/div><\/div>\n<div class=\"filters\">\n<div class=\"fi\"><label data-ex=\"year\">Năm<\/label><select id=\"f-year\" onchange=\"applyF()\"><\/select><\/div>\n<div class=\"fi\"><label data-ex=\"feeMonth\">Tháng phí<\/label><select id=\"f-month\" onchange=\"applyF()\"><\/select><\/div>\n<div class=\"fi\"><label data-ex=\"feeType\">Loại phí<\/label><select id=\"f-fee\" onchange=\"applyF()\"><\/select><\/div>\n<div class=\"fi grow\"><label data-ex=\"search\">Tìm căn<\/label><input id=\"f-q\" placeholder=\"Mã / tên căn hộ\" data-ex-ph=\"searchPh\" oninput=\"applyF()\"><\/div>\n<div class=\"checks\"><label><input type=\"checkbox\" id=\"f-debt\" onchange=\"applyF()\"> <span data-ex=\"onlyDebt\">Chỉ còn nợ<\/span><\/label>\n<label><input type=\"checkbox\" id=\"f-zero\" checked onchange=\"applyF()\"> <span data-ex=\"hideZero\">Ẩn phí = 0<\/span><\/label>\n<button type=\"button\" class=\"btn ghost\" style=\"padding:6px 10px\" onclick=\"resetF()\">Refresh<\/button><\/div><\/div>\n<div class=\"subnav\" role=\"tablist\">\n<button type=\"button\" class=\"subtab on\" data-view=\"overview\" onclick=\"switchView('overview')\" data-ex=\"overview\">Tổng quan<\/button>\n<button type=\"button\" class=\"subtab\" data-view=\"time\" onclick=\"switchView('time')\" data-ex=\"time\">Theo thời gian<\/button>\n<button type=\"button\" class=\"subtab\" data-view=\"units\" onclick=\"switchView('units')\" data-ex=\"units\">Căn hộ &amp; đôn thu<\/button>\n<\/div>\n<\/div>\n<div class=\"hero\"><div class=\"ring\" id=\"ring\" style=\"--pct:0%\"><div style=\"text-align:center;position:relative;z-index:1\"><b id=\"kpi-rate\">0%<\/b><small data-ex=\"rate\">Đã thu / Phải thu<\/small><\/div><\/div>\n<div class=\"kpis\">\n<div class=\"kpi\"><span data-ex=\"receivable\">Phải thu<\/span><b id=\"kpi-r\">0<\/b><\/div>\n<div class=\"kpi\"><span data-ex=\"collected\">Đã thu<\/span><b id=\"kpi-o\">0<\/b><\/div>\n<div class=\"kpi\"><span data-ex=\"remainingShort\">Còn lại<\/span><b id=\"kpi-e\">0<\/b><\/div>\n<div class=\"kpi\"><span data-ex=\"apts\">Số căn<\/span><b id=\"kpi-n\">0<\/b><\/div>\n<div class=\"kpi\"><span data-ex=\"debtors\">Căn còn nợ<\/span><b id=\"kpi-d\">0<\/b><\/div>\n<div class=\"kpi\"><span data-ex=\"rows\">Dòng dữ liệu<\/span><b id=\"kpi-rows\">0<\/b><\/div><\/div><\/div>\n<div id=\"yoy\" class=\"yoy hidden\"><\/div>\n<div id=\"view-overview\" class=\"view\">\n<div class=\"grid3\" id=\"breaks\"><\/div>\n<div class=\"grid2\"><div class=\"card\"><h2><span data-ex=\"aging\">Aging nợ theo số tháng<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('aging')\" data-ex=\"expand\">Mở rộng<\/button> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('aging')\">⬇ Excel<\/button><\/h2><div id=\"aging-cards\" class=\"ages\"><\/div><div id=\"c-aging\" class=\"chart\" style=\"height:220px\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"hot\">Căn nóng — nợ tăng liên tục<\/span> <em id=\"hot-sub\"><\/em><\/h2><div id=\"hot-list\" class=\"hots\"><\/div><\/div><\/div>\n<div class=\"grid2\"><div class=\"card\"><h2><span data-ex=\"feeAlloc\">Phân bổ theo nhóm phí<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('fee-col')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-col\" class=\"chart\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"feePie\">Phân bổ nợ theo danh mục<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('pie')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-pie\" class=\"chart\"><\/div><\/div><\/div>\n<\/div>\n<div id=\"view-time\" class=\"view hidden\">\n<div class=\"grid2\"><div class=\"card\"><h2><span data-ex=\"trend\">Xu hướng công nợ theo tháng<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('months')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-mon\" class=\"chart\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"rateTitle\">Tỷ lệ thu theo tháng<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('rate')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-rate\" class=\"chart\"><\/div><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"feeLine\">Diễn biến nợ theo nhóm phí<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('fee-line')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-line\" class=\"chart\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"feeTrendTable\">Bảng diễn biến nợ theo nhóm phí<\/span> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('feeTrend')\">⬇ Excel<\/button><\/h2><div id=\"fee-trend\" style=\"overflow:auto;max-height:420px\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"heatmap\">Heatmap tháng × nhóm phí<\/span> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('heatmap')\">⬇ Excel<\/button><\/h2><div id=\"heat\" style=\"overflow:auto\"><\/div><\/div>\n<\/div>\n<div id=\"view-units\" class=\"view hidden\">\n<div class=\"card\"><h2><span data-ex=\"topApts\">Top căn còn nợ<\/span> <button type=\"button\" class=\"exp\" onclick=\"openX('top')\" data-ex=\"expand\">Mở rộng<\/button><\/h2><div id=\"c-top\" class=\"chart\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"long\">Nợ tồn kéo dài<\/span> <em id=\"long-count\"><\/em> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('long')\">⬇ Excel<\/button><\/h2>\n<div id=\"long-tabs\" class=\"ltabs\"><\/div>\n<div class=\"long-fee-panel\"><div class=\"long-fee-title\"><span><span data-ex=\"longFee\">Cơ cấu phí trong nhóm<\/span><\/span><button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('longFee')\">⬇ Excel<\/button><\/div><div id=\"long-fee-side\"><\/div><\/div>\n<div id=\"long-body\" style=\"overflow:auto;max-height:480px\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"watch\">Ưu tiên đôn thu<\/span> <em id=\"watch-count\"><\/em> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('watch')\">⬇ Excel<\/button><\/h2><div id=\"watch\" style=\"overflow:auto;max-height:360px\"><\/div><\/div>\n<div class=\"card\"><h2><span data-ex=\"aptList\">Danh sách căn hộ<\/span> <em id=\"apt-count\"><\/em> <button type=\"button\" class=\"dl-btn\" onclick=\"dlTable('apts')\">⬇ Excel<\/button><\/h2>\n<div style=\"overflow:auto;max-height:440px\"><table><thead><tr>\n<th>STT<\/th><th>Tên căn hộ<\/th><th>Mã căn hộ<\/th><th class=\"num\">Phải thu<\/th><th class=\"num\">Đã thu<\/th><th class=\"num\">% đã thu<\/th><th class=\"num\">Còn lại<\/th><th class=\"num\">% còn lại<\/th><th class=\"num\">Danh mục nợ phí<\/th>\n<\/tr><\/thead><tbody id=\"apt-body\"><\/tbody><\/table><\/div><\/div>\n<\/div>\n<\/div><div class=\"xmodal\" id=\"xmodal\" onclick=\"if(event.target===this)closeX()\"><div class=\"xpanel\" onclick=\"event.stopPropagation()\"><div class=\"xhead\"><h3 id=\"x-title\">Chi tiết<\/h3><button type=\"button\" class=\"exp light\" onclick=\"closeX()\">Đóng<\/button><\/div><div id=\"x-body\"><\/div><\/div><\/div><div class=\"drawer\" id=\"drawer\" onclick=\"if(event.target===this)closeD()\"><div class=\"panel\" id=\"drawer-panel\"><\/div><\/div>\n<script src=\"https://cdnjs.cloudflare.com/ajax/libs/echarts/5.5.0/echarts.min.js\"><\/script>\n<script src=\"https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js\"><\/script>\n<script>window.__D=" + JSON.stringify(payload) + ";" + clientJs + "<\/script></body></html>\n";

  let chartSource,excelSource;
  try{[chartSource,excelSource]=await Promise.all([
    runGas('getVendorLibrary','echarts'),runGas('getVendorLibrary','ExcelJS')
  ]);}catch(error){showToast('Không tạo được báo cáo công nợ: '+error.message,'error');return;}
  const scriptTag=url=>'<script src="'+url+'"></'+'script>';
  const inlineScript=source=>'<script>'+source+'</'+'script>';
  const offlineHtml=html
    .replace(scriptTag('https://cdnjs.cloudflare.com/ajax/libs/echarts/5.5.0/echarts.min.js'),()=>inlineScript(chartSource))
    .replace(scriptTag('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js'),()=>inlineScript(excelSource));
  const blob = new Blob([offlineHtml], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const aLink = document.createElement('a');
  aLink.href = url;
  aLink.download = 'Cong_No_Report_' + new Date().toISOString().slice(0, 10) + '.html';
  aLink.click();
  URL.revokeObjectURL(url);
  const w = window.open('', '_blank');
  if (w) { w.document.write(html); w.document.close(); }
  showToast('Đã xuất báo cáo công nợ chuyên nghiệp', 'success');
}

