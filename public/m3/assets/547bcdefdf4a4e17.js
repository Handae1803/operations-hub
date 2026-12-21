// ==========================================
// MONTHLY BUDGET DETAIL TAB (v2 - Professional)
// ==========================================
let monthlyViewMode = 'budget';


let monthlyTheadMonth = -1;
let monthlySearchTimer = null;

function debouncedRenderMonthly() {
  clearTimeout(monthlySearchTimer);
  monthlySearchTimer = setTimeout(renderMonthlyDetail, 180);
}

function initMonthlyTableDelegation() {
  const tbody = document.getElementById('monthly-tbody');
  if (!tbody || tbody._monthlyDelegated) return;
  tbody._monthlyDelegated = true;
  tbody.addEventListener('click', function (e) {
    const tr = e.target.closest('tr[data-group-parent]');
    if (tr) toggleMonthlyGroup(tr.getAttribute('data-group-parent'));
  });
}

function buildMonthlyTheadHtml(curMonth) {
  const mNames = ['T01','T02','T03','T04','T05','T06','T07','T08','T09','T10','T11','T12'];
  let hdr = '<tr class="month-unit"><th colspan="21">Đơn vị: đồng</th></tr><tr>';
  hdr += '<th class="px-2 py-2 min-w-[75px] sticky left-0 bg-violet-900 z-20 border-r border-violet-800 mt-frozen-head">Mã NS</th>';
  hdr += '<th class="px-2 py-2 min-w-[140px] sticky left-[75px] bg-violet-900 z-20 border-r border-violet-800 mt-frozen-head">Hạng mục</th>';
  hdr += '<th class="px-2 py-2 min-w-[140px] sticky left-[215px] bg-violet-900 z-20 border-r border-violet-800 mt-frozen-head">Dự án · Phân bổ</th>';
  hdr += '<th class="px-2 py-2 text-right min-w-[72px] bg-violet-800">Lũy kế</th>';
  for (let m = 1; m <= 12; m++) {
    const isCur = (m === curMonth);
    const cls = isCur ? 'mt-cur-month-head' : '';
    hdr += '<th class="px-1.5 py-2 text-right min-w-[72px] ' + cls + '">' + mNames[m - 1] + (isCur ? ' ●' : '') + '</th>';
    if (m % 3 === 0) hdr += '<th class="px-1.5 py-2 text-right min-w-[72px] mt-q-col-head font-extrabold">Q' + (m / 3) + '</th>';
  }
  hdr += '<th class="px-2 py-2 text-right min-w-[85px] bg-violet-700 font-extrabold">Tổng Năm</th></tr>';
  return hdr;
}

function setMonthlyView(mode) {
  monthlyViewMode = mode;
  document.querySelectorAll('.mv-pill').forEach(p => {
    p.classList.remove('mv-active','bg-white','text-slate-800','shadow-sm');
    p.classList.add('text-slate-400');
  });
  const active = document.getElementById('mv-' + mode);
  if (active) {
    active.classList.add('mv-active','bg-white','text-slate-800','shadow-sm');
    active.classList.remove('text-slate-400');
  }
  monthlyCache = null; // force recompute
  renderMonthlyDetail();
}

function buildMonthlyCache() {
  const sm = {};
  getSpendContext({ status: 'Approved' }).actuals.forEach(a => {
    const pk = actualMatchKey(a);
    if (!sm[pk]) sm[pk] = {};
    const m = getActualMonthNum(a);
    if (m >= 1 && m <= 12) sm[pk][m] = (sm[pk][m] || 0) + (Number(a.Amount) || 0);
  });
  monthlyCache = { spendMap: sm, ts: Date.now() };
  return sm;
}

function computeMonthlyPlanValues(p, sm, vm) {
  const spendKnown = hubSpendKnown();
  const cs = sm[planMatchKey(p)] || {};
  let cumul = vm === 'budget' || spendKnown ? 0 : null, monthVals = [], annualBud = 0, annualAct = spendKnown ? 0 : null;
  for (let m = 1; m <= 12; m++) {
    const bv = getPlanMonthBudget(p, m);
    const av = spendKnown ? (Number(cs[m]) || 0) : null;
    annualBud += bv;
    if (av != null) annualAct += av;
    let displayVal, cls = '';
    if (vm === 'budget') { displayVal = bv; cumul += bv; }
    else if (av == null) { displayVal = null; }
    else if (vm === 'actual') { displayVal = av; cumul += av; }
    else {
      displayVal = av; cumul += av;
      if (bv > 0 && av > bv) cls = ' mt-over';
      else if (bv > 0 && av > bv * 0.8) cls = ' mt-warn';
      else if (av > 0) cls = ' mt-ok';
    }
    monthVals.push({ val: displayVal, cls });
  }
  return { monthVals, cumul, annualBud, annualAct, annualDisplay: vm === 'budget' ? getPlanAnnualAmount(p) : annualAct };
}

function monthlyCellsFromValues(monthVals, cumul, annualDisplay, curMonth, l2months, grandMonths, skipAccum) {
  let cells = '<td class="px-1.5 py-1 text-right tabular-nums font-semibold mt-cumul-col text-violet-700">' + fmtC(cumul) + '</td>';
  for (let m = 0; m < 12; m++) {
    const mv = monthVals[m];
    const isCur = ((m + 1) === curMonth);
    const bgCls = isCur ? ' mt-cur-month' : '';
    if (!skipAccum) {
      if (mv.val == null) {
        if (l2months[m] === 0) l2months[m] = null;
        if (grandMonths[m] === 0) grandMonths[m] = null;
      } else {
        l2months[m] = (l2months[m] || 0) + mv.val;
        grandMonths[m] = (grandMonths[m] || 0) + mv.val;
      }
    }
    cells += '<td class="px-1.5 py-1 text-right tabular-nums' + mv.cls + bgCls + '">' + fmtC(mv.val) + '</td>';
    if ((m + 1) % 3 === 0) {
      const qi = m - 2;
      const qv = hubMonthSum([monthVals[qi].val, monthVals[qi + 1].val, monthVals[qi + 2].val]);
      cells += '<td class="px-1.5 py-1 text-right tabular-nums font-semibold mt-q-col text-slate-600">' + fmtC(qv) + '</td>';
    }
  }
  cells += '<td class="px-2 py-1 text-right tabular-nums font-bold mt-total-col text-slate-900">' + fmtC(annualDisplay) + '</td>';
  return cells;
}

function monthlyPlanRowHtml(p, sm, vm, curMonth, l2months, grandMonths, totals, opts) {
  opts = opts || {};
  const calc = computeMonthlyPlanValues(p, sm, vm);
  totals.budget += calc.annualBud;
  if (calc.annualAct != null) totals.spent += calc.annualAct;
  const isChild = !!opts.groupId;
  const expanded = isChild && monthlyExpandedGroups.has(opts.groupId);
  let rowCls = 'mt-row divide-x divide-slate-50';
  if (isChild) rowCls += ' mt-child-row' + (expanded ? '' : ' hidden');
  let cells = '<tr class="' + rowCls + '"' + (opts.groupId ? ' data-monthly-group="' + opts.groupId + '"' : '') + '>';

  if (isChild) {
    cells += '<td class="px-2 py-1.5 sticky left-0 bg-white mt-frozen border-r border-slate-100 pl-5"><span class="mt-tree-line">└</span></td>';
    cells += '<td class="px-2 py-1.5 sticky left-[75px] bg-white mt-frozen border-r border-slate-100"><div class="mt-child-label">' + esc(getPlanAllocationLabel(p)) + '</div></td>';
    cells += '<td class="px-2 py-1.5 text-[9px] min-w-[140px] sticky left-[215px] bg-white mt-frozen border-r border-slate-100"><span class="font-semibold text-violet-700">' + esc(normProject(p.Project) !== 'N/A' ? normProject(p.Project) : '—') + '</span></td>';
  } else {
    cells += '<td class="px-2 py-1.5 font-mono text-[10px] font-bold text-violet-800 whitespace-nowrap sticky left-0 bg-white mt-frozen border-r border-slate-100">' + esc(p.Code) + '</td>';
    cells += '<td class="px-2 py-1.5 text-[10px] text-slate-700 sticky left-[75px] bg-white mt-frozen border-r border-slate-100 max-w-[140px]" title="' + esc(p.Name || '') + '"><div class="leading-snug line-clamp-2">' + esc(p.Name || '') + '</div></td>';
    cells += '<td class="px-2 py-1.5 text-[9px] text-slate-600 min-w-[140px] sticky left-[215px] bg-white mt-frozen border-r border-slate-100" title="' + esc(getPlanDetailCaption(p)) + '"><span class="font-medium text-violet-700">' + esc(normProject(p.Project) !== 'N/A' ? normProject(p.Project) : '—') + '</span><span class="text-slate-300 mx-1">·</span><span class="text-slate-500">' + esc(getPlanAllocationLabel(p)) + '</span></td>';
  }
  cells += monthlyCellsFromValues(calc.monthVals, calc.cumul, calc.annualDisplay, curMonth, l2months, grandMonths, isChild);
  cells += '</tr>';
  return cells;
}

function monthlyGroupParentHtml(code, plans, sm, vm, curMonth, groupId, l2months, grandMonths) {
  const agg = { monthVals: [], cumul: null, annualDisplay: null };
  for (let m = 0; m < 12; m++) agg.monthVals.push({ val: null, cls: '' });
  plans.forEach(p => {
    const c = computeMonthlyPlanValues(p, sm, vm);
    if (c.cumul != null) agg.cumul = (agg.cumul || 0) + c.cumul;
    if (c.annualDisplay != null) agg.annualDisplay = (agg.annualDisplay || 0) + c.annualDisplay;
    for (let m = 0; m < 12; m++) {
      const value = c.monthVals[m].val;
      if (value != null) agg.monthVals[m].val = (agg.monthVals[m].val || 0) + value;
      if (c.monthVals[m].cls) agg.monthVals[m].cls = c.monthVals[m].cls;
    }
  });
  const name = plans[0].Name || code;
  const projects = [...new Set(plans.map(p => normProject(p.Project)).filter(x => x && x !== 'N/A'))];
  const expanded = monthlyExpandedGroups.has(groupId);
  let cells = '<tr class="mt-group-row cursor-pointer' + (expanded ? ' mt-group-expanded' : '') + '" data-group-parent="' + groupId + '">';
  cells += '<td class="px-2 py-2 sticky left-0 mt-frozen border-r border-violet-100"><div class="flex items-center gap-1.5">';
  cells += '<span class="mt-expand-btn">' + (expanded ? '▼' : '▶') + '</span>';
  cells += '<span class="mt-code-pill">' + esc(code) + '</span></div></td>';
  cells += '<td class="px-2 py-2 sticky left-[75px] mt-frozen border-r border-violet-100 max-w-[140px]"><div class="text-[10px] font-semibold text-slate-800 leading-snug">' + esc(name) + '</div>';
  cells += '<div class="mt-group-meta">' + plans.length + ' bản ghi</div></td>';
  cells += '<td class="px-2 py-2 sticky left-[215px] mt-frozen border-r border-violet-100"><span class="mt-group-badge">';
  cells += projects.length > 1 ? (projects.length + ' dự án') : (projects[0] || 'Nhiều cách phân bổ');
  cells += '</span></td>';
  cells += monthlyCellsFromValues(agg.monthVals, agg.cumul, agg.annualDisplay, curMonth, l2months, grandMonths);
  cells += '</tr>';
  return cells;
}

function getMonthlyPlansForView() {
  const l1f = document.getElementById('monthly-l1-filter')?.value || '';
  const sq = (document.getElementById('monthly-search')?.value || '').trim().toLowerCase();
  let plans = getFyScopedPlans().filter(p => p.Status === 'Approved' && (Number(p.TotalBudget) || 0) > 0);
  if (l1f) plans = plans.filter(p => (p.L1 || '').toUpperCase().includes(l1f));
  if (sq) plans = plans.filter(p =>
    (p.Code || '').toLowerCase().includes(sq) ||
    (p.Name || '').toLowerCase().includes(sq) ||
    (p.FastCode || '').toLowerCase().includes(sq) ||
    normProject(p.Project).toLowerCase().includes(sq)
  );
  return plans;
}

function renderMonthlyDetail() {
  const thead = document.getElementById('monthly-thead');
  const tbody = document.getElementById('monthly-tbody');
  const tfoot = document.getElementById('monthly-tfoot');
  if (!tbody) return;
  initMonthlyTableDelegation();

  const vm = monthlyViewMode;
  const l1f = document.getElementById('monthly-l1-filter')?.value || '';
  const sq = (document.getElementById('monthly-search')?.value || '').trim().toLowerCase();
  const curMonth = new Date().getMonth() + 1;

  const sm = monthlyCache ? monthlyCache.spendMap : buildMonthlyCache();

  const fp = getMonthlyPlansForView();

  if (thead && monthlyTheadMonth !== curMonth) {
    thead.innerHTML = buildMonthlyTheadHtml(curMonth);
    monthlyTheadMonth = curMonth;
  }

  if (!fp.length) {
    tbody.innerHTML = emptyStateHtml({
      colspan: 22,
      icon: 'calendar',
      title: (l1f || sq || currentProjectFilter)
        ? 'Không có dòng khớp bộ lọc'
        : ('Chưa có ngân sách năm tài chính ' + currentFiscalYear),
      hint: 'Thử xóa tìm kiếm hoặc bộ lọc, đổi năm tài chính, rồi tải lại dữ liệu.',
      showClearFilters: !!(l1f || sq || currentProjectFilter),
      showSync: !(l1f || sq)
    });
    if (tfoot) tfoot.innerHTML = '';
    const el0 = id => document.getElementById(id);
    if (el0('mk-total')) el0('mk-total').textContent = '—';
    if (el0('mk-spent')) el0('mk-spent').textContent = '—';
    if (el0('mk-remain')) el0('mk-remain').textContent = '—';
    if (el0('mk-pct')) el0('mk-pct').textContent = '—';
    scheduleFeatherIcons();
    return;
  }

  const groups = {};
  fp.forEach(p => {
    const l1 = p.L1 || 'KHÁC';
    const l2 = p.L2 || '';
    const k = l1 + '|' + l2;
    if (!groups[k]) groups[k] = { l1, l2, items: [] };
    groups[k].items.push(p);
  });

  const gKeys = Object.keys(groups).sort();
  const rowParts = [];
  let grandMonths = new Array(12).fill(0);
  const totals = { budget: 0, spent: 0 };
  let totalCount = 0;
  let lastL1 = '';
  const COLS = 22;

  gKeys.forEach(gk => {
    const g = groups[gk];
    if (g.l1 !== lastL1) {
      lastL1 = g.l1;
      rowParts.push('<tr class="mt-l1-row"><td colspan="' + COLS + '" class="px-2 py-1.5">' + esc(g.l1) + '</td></tr>');
    }
    if (g.l2) {
      rowParts.push('<tr class="mt-l2-row"><td colspan="' + COLS + '" class="px-2 py-1.5"><span class="mt-l2-label"><span class="mt-l2-dot"></span>' + esc(g.l2) + '</span></td></tr>');
    }

    const l2months = new Array(12).fill(0);
    const codeGroups = new Map();
    g.items.forEach(p => {
      const c = p.Code || '';
      if (!codeGroups.has(c)) codeGroups.set(c, []);
      codeGroups.get(c).push(p);
    });

    codeGroups.forEach((plans, code) => {
      if (plans.length > 1) {
        const groupId = 'mgrp-' + String(code).replace(/\W/g, '_');
        rowParts.push(monthlyGroupParentHtml(code, plans, sm, vm, curMonth, groupId, l2months, grandMonths));
        plans.forEach(p => {
          totalCount++;
          rowParts.push(monthlyPlanRowHtml(p, sm, vm, curMonth, l2months, grandMonths, totals, { groupId: groupId }));
        });
      } else {
        totalCount++;
        rowParts.push(monthlyPlanRowHtml(plans[0], sm, vm, curMonth, l2months, grandMonths, totals, null));
      }
    });

    if (g.items.length > 1) {
      let sc = '<tr class="mt-sub-row"><td class="px-2 py-1 sticky left-0 mt-frozen border-r border-violet-200" colspan="3"><span class="text-violet-800">Cộng:</span> ' + esc(g.l2 || g.l1) + ' <span class="font-normal text-violet-500">(' + g.items.length + ' bản ghi)</span></td>';
      const subCumul = hubMonthSum(l2months);
      sc += '<td class="px-1.5 py-0.5 text-right tabular-nums font-bold">' + fmtC(subCumul) + '</td>';
      for (let m = 0; m < 12; m++) {
        sc += '<td class="px-1.5 py-0.5 text-right tabular-nums">' + fmtC(l2months[m]) + '</td>';
        if ((m + 1) % 3 === 0) {
          const qi = m - 2;
          sc += '<td class="px-1.5 py-0.5 text-right tabular-nums font-bold mt-q-col">' + fmtC(hubMonthSum([l2months[qi], l2months[qi + 1], l2months[qi + 2]])) + '</td>';
        }
      }
      sc += '<td class="px-2 py-0.5 text-right tabular-nums font-bold">' + fmtC(hubMonthSum(l2months)) + '</td></tr>';
      rowParts.push(sc);
    }
  });

  tbody.innerHTML = rowParts.join('');

  if (fp.length > 0) {
    let fc = '<tr>';
    fc += '<td class="px-2 py-2 sticky left-0 bg-slate-100 mt-frozen border-r border-slate-200 font-extrabold" colspan="3">Tổng cộng (' + totalCount + ' bản ghi)</td>';
    fc += '<td class="px-1.5 py-2 text-right tabular-nums font-extrabold text-violet-700">' + fmtC(hubMonthSum(grandMonths)) + '</td>';
    for (let m = 0; m < 12; m++) {
      const isCur = ((m + 1) === curMonth);
      fc += '<td class="px-1.5 py-2 text-right tabular-nums font-bold' + (isCur ? ' mt-cur-month' : '') + '">' + fmtC(grandMonths[m]) + '</td>';
      if ((m + 1) % 3 === 0) {
        const qi = m - 2;
        fc += '<td class="px-1.5 py-2 text-right tabular-nums font-extrabold mt-q-col">' + fmtC(hubMonthSum([grandMonths[qi], grandMonths[qi + 1], grandMonths[qi + 2]])) + '</td>';
      }
    }
    fc += '<td class="px-2 py-2 text-right tabular-nums font-extrabold text-slate-900 mt-total-col">' + fmtC(hubMonthSum(grandMonths)) + '</td></tr>';
    if (tfoot) tfoot.innerHTML = fc;
  } else if (tfoot) {
    tfoot.innerHTML = '';
  }

  const el = id => document.getElementById(id);
  const spendKnown = hubSpendKnown();
  if (el('mk-total')) { el('mk-total').textContent = formatShort(totals.budget); el('mk-total').title = formatR(totals.budget); }
  if (el('mk-total-label')) el('mk-total-label').textContent = monthlyL1Scope === 'revenue' ? 'NS doanh thu' : monthlyL1Scope === 'all' ? 'Ngân sách' : 'NS chi phí';
  if (el('mk-spent')) el('mk-spent').textContent = spendKnown ? formatR(totals.spent) : 'chưa có';
  if (el('mk-remain')) el('mk-remain').textContent = spendKnown ? formatR(totals.budget - totals.spent) : 'chưa có';
  if (el('mk-pct')) {
    el('mk-pct').textContent = spendKnown ? (totals.budget ? Math.round(totals.spent / totals.budget * 100) + '%' : '0%') : 'chưa có';
    if (el('mk-pct').nextSibling) el('mk-pct').nextSibling.textContent = spendKnown ? ' đã sử dụng' : '';
  }
}

function fmtC(n) {
  if (n == null) return '<span class="mt-zero">chưa có</span>';
  if (!n || n === 0) return '<span class="mt-zero">\u2014</span>';
  const abs = Math.abs(n);
  const sign = n < 0 ? '-' : '';
  if (abs >= 1e9) return sign + (abs / 1e9).toFixed(1).replace(/\.0$/, '') + ' B';
  if (abs >= 1e6) return sign + (abs / 1e6).toFixed(1).replace(/\.0$/, '') + ' M';
  if (abs >= 1e3) return sign + Math.round(abs / 1e3) + ' K';
  return n.toLocaleString('vi-VN');
}



async function exportMonthlyExcel() {
  const plans = getMonthlyPlansForView();
  if (!plans.length) { showToast('Không có dòng khớp bộ lọc để xuất.', 'error'); return; }
  await withExcelExport('Đang xuất chi tiết tháng...', async () => {
    const vm = monthlyViewMode;
    const sm = monthlyCache ? monthlyCache.spendMap : buildMonthlyCache();
    const fp = plans;
    const spendKnown = hubSpendKnown();

    const groups = {};
    fp.forEach(p => {
      const k = (p.L1 || 'KHÁC') + '|' + (p.L2 || '');
      if (!groups[k]) groups[k] = { l1: p.L1 || 'KHÁC', l2: p.L2 || '', items: [] };
      groups[k].items.push(p);
    });

    function rowVals(p, mode) {
      const cs = sm[planMatchKey(p)] || {};
      let cumul = 0, mvals = [];
      for (let m = 1; m <= 12; m++) {
        const budget = getPlanMonthBudget(p, m);
        const actual = cs[m] || 0;
        const v = mode === 'budget' ? budget : mode === 'difference' ? actual - budget : actual;
        cumul += v;
        mvals.push(v);
      }
      const q1 = mvals[0] + mvals[1] + mvals[2];
      const q2 = mvals[3] + mvals[4] + mvals[5];
      const q3 = mvals[6] + mvals[7] + mvals[8];
      const q4 = mvals[9] + mvals[10] + mvals[11];
      if (mode !== 'budget' && !spendKnown) {
        return [p.Code, p.Name || '', normProject(p.Project), getPlanAllocationLabel(p), ...Array(18).fill('chưa có')];
      }
      return [
        p.Code, p.Name || '', normProject(p.Project), getPlanAllocationLabel(p), cumul,
        mvals[0], mvals[1], mvals[2], q1, mvals[3], mvals[4], mvals[5], q2,
        mvals[6], mvals[7], mvals[8], q3, mvals[9], mvals[10], mvals[11], q4,
        mvals.reduce((s, v) => s + v, 0)
      ];
    }

    function sectionsFor(mode) {
      const sections = [];
      const allRows = [];
      function totalValues(label, rows) {
        const values = ['', label, '', ''];
        for (let col = 4; col < 22; col++) {
          values.push(mode !== 'budget' && !spendKnown
            ? 'chưa có'
            : rows.reduce((sum, row) => sum + (Number(row.values[col]) || 0), 0));
        }
        return values;
      }
      Object.keys(groups).sort().forEach(gk => {
        const g = groups[gk];
        const rows = [];
        const codeMap = new Map();
        g.items.forEach(p => {
          if (!codeMap.has(p.Code)) codeMap.set(p.Code, []);
          codeMap.get(p.Code).push(p);
        });
        codeMap.forEach((codePlans) => {
          codePlans.forEach(p => rows.push({ values: rowVals(p, mode) }));
        });
        allRows.push(...rows);
        sections.push({
          l1: g.l1, l2: g.l2, rows: rows,
          subtotal: rows.length > 1 ? totalValues('Cộng: ' + (g.l2 || g.l1) + ' (' + rows.length + ' bản ghi)', rows) : null
        });
      });
      return { sections: sections, grandTotal: totalValues('Tổng cộng (' + allRows.length + ' bản ghi)', allRows) };
    }

    const modes = vm === 'compare'
      ? [{ id: 'budget', label: 'Ngân sách' }, { id: 'actual', label: 'Thực chi' }, { id: 'difference', label: 'Chênh lệch' }]
      : [{ id: vm, label: vm === 'budget' ? 'Ngân sách' : 'Thực chi' }];
    let wb = null;
    modes.forEach(mode => {
      const report = sectionsFor(mode.id);
      wb = buildMonthlyExcelWorkbook({
        workbook: wb,
        sheetName: mode.label,
        fy: currentFiscalYear,
        projectFilter: currentProjectFilter || 'Tất cả dự án',
        modeLabel: mode.label,
        definition: mode.id === 'difference' ? 'Chênh lệch = Thực chi − Ngân sách' : 'Chế độ xem: ' + mode.label,
        sections: report.sections,
        grandTotal: report.grandTotal
      });
    });
    await excelDownloadWorkbook(wb, (vm === 'compare' ? 'SoSanh_Thang_' : 'ChiTiet_Thang_') + currentFiscalYear + '.xlsx');
    showToast('Đã xuất báo cáo Excel', 'success');
  });
}

