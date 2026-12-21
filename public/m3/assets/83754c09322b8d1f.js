// ==========================================
// VARIANCE ANALYSIS
// ==========================================
function getVarianceItemsForView() {
  let ap = getAnalysisPlans();
  if (varianceL1Scope === 'revenue') ap = ap.filter(p => isRevenueL1(p.L1));
  else if (varianceL1Scope === 'expense') ap = ap.filter(p => isExpenseL1(p.L1));
  const fa = getFilteredActuals().filter(a => a.Status === 'Approved');
  let items = [];
  
  if (varianceGroupMode === 'fast') {
    const fastMap = Object.create(null);
    const spendMap = buildPlanSpendMap(fa);
    ap.filter(p=>p.TotalBudget>0).forEach(p => {
      const fc = p.FastCode || 'Chưa gán mã FAST';
      if(!fastMap[fc]) fastMap[fc] = { code: fc, fastCode: p.FastCode || '', name: p.FastCode ? (hubBrFastName(p.FastCode) || '') : 'Chưa gán mã FAST', l1: p.L1, budget: 0, prior: 0, spent: 0 };
      fastMap[fc].budget += Number(p.TotalBudget) || 0;
      fastMap[fc].prior += Number(p.PriorYearBudget) || 0;
      fastMap[fc].spent += getSpentForPlan(p, spendMap);
    });
    items = Object.values(fastMap).map(it => {
      it.variance = it.budget - it.spent;
      it.pct = it.budget ? (it.spent/it.budget*100) : 0;
      it.yoyPct = it.prior > 0 ? ((it.budget - it.prior)/it.prior*100) : 0;
      return it;
    });
  } else {
    const spendMap = buildPlanSpendMap(fa);
    items = ap.filter(p=>p.TotalBudget>0).map(p => {
      const spent = getSpentForPlan(p, spendMap);
      const variance = p.TotalBudget - spent;
      const pct = p.TotalBudget ? (spent/p.TotalBudget*100) : 0;
      const prior = Number(p.PriorYearBudget) || 0;
      const yoyPct = prior > 0 ? ((p.TotalBudget - prior) / prior) * 100 : 0;
      return {code:p.Code, project: normProject(p.Project), fastCode:p.FastCode, name:p.Name, allocation: getPlanAllocationLabel(p), l1:p.L1, status:p.Status, budget:p.TotalBudget, spent, variance, pct, prior, yoyPct};
    });
  }

  items.sort((a,b) => {
    const v = currentVarSort.dir === 'asc' ? 1 : -1;
    return a[currentVarSort.col] > b[currentVarSort.col] ? v : (a[currentVarSort.col] < b[currentVarSort.col] ? -v : 0);
  });

  return items;
}

function renderVariance() {
  const items = getVarianceItemsForView();
  const codeHeading = document.querySelector('#variance-table thead th:first-child');
  if (codeHeading) codeHeading.textContent = varianceGroupMode === 'fast' ? 'Mã kế toán' : 'Mã ngân sách';
  document.querySelectorAll('#variance-table thead th[data-sort]').forEach(th => {
    th.setAttribute('aria-sort', th.dataset.sort === currentVarSort.col ? (currentVarSort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  });

  const spendKnown = hubSpendKnown();
  const noApprovedYet = spendKnown && !getFilteredActuals().some(a => a.Status === 'Approved');
  const overCount = items.filter(i=>i.variance<0).length;
  const onTrack = items.filter(i=>i.variance>=0).length;
  const warnCount = items.filter(i => i.pct > 80 && i.pct <= 100).length;
  const netVar = items.reduce((s,i)=>s+i.variance,0);
  const overEl = document.getElementById('var-over-count');
  const onEl = document.getElementById('var-ontrack-count');
  const warnEl = document.getElementById('var-warn-count');
  const netEl = document.getElementById('var-net-amount');
  [overEl, onEl, warnEl, netEl].forEach(function (el) { if (el) el.classList.toggle('is-quiet-kpi', !spendKnown); });
  if (overEl) overEl.textContent = spendKnown ? String(overCount) : 'chưa có';
  if (onEl) onEl.textContent = spendKnown ? String(onTrack) : 'chưa có';
  if (warnEl) warnEl.textContent = spendKnown ? String(warnCount) : 'chưa có';
  netEl.textContent = spendKnown ? formatR(netVar) : 'chưa có';
  netEl.className = spendKnown ? ('text-2xl font-extrabold ' + (netVar < 0 ? 'text-rose-600' : 'text-emerald-600')) : 'text-2xl font-extrabold is-quiet-kpi';
  const unknown = document.getElementById('variance-unknown');
  if (unknown) {
    if (spendKnown && noApprovedYet) { unknown.hidden = false; unknown.textContent = 'Chưa có yêu cầu chi nào được duyệt trong năm ' + currentFiscalYear + '. Số vượt ngân sách đang là 0 vì chưa có chi.'; }
    else if (spendKnown) { unknown.hidden = true; unknown.textContent = ''; }
    else {
      const where = String(currentProjectFilter || '').trim() || 'các tòa đang mở';
      unknown.hidden = false;
      unknown.innerHTML = 'Chưa có chi được duyệt trong sổ Hub của ' + esc(where) + ', năm TC ' + esc(String(currentFiscalYear)) + '. Chênh lệch chưa tính được. <button type="button" onclick="switchTab(\'tab-actuals\')">Mở Chi tiêu</button>';
    }
  }

  const tbody = document.getElementById('variance-tbody');
  tbody.innerHTML = items.map(it => {
    const barColor = it.pct>100?'bg-red-500':it.pct>80?'bg-amber-400':'bg-emerald-400';
    const varClass = it.variance<0?'var-negative':'var-positive';
    const flag = it.pct>100?'<span class="text-red-500"><i data-feather="alert-triangle" class="w-3.5 h-3.5"></i></span>':it.pct>80?'<span class="text-amber-500"><i data-feather="alert-circle" class="w-3.5 h-3.5"></i></span>':'<span class="text-emerald-500"><i data-feather="check" class="w-3.5 h-3.5"></i></span>';
    const yoyColor = it.yoyPct > 0 ? 'text-rose-500' : it.yoyPct < 0 ? 'text-emerald-500' : 'text-slate-400';
    const yoyLabel = it.prior > 0 ? ((it.yoyPct > 0 ? '+' : '') + it.yoyPct.toFixed(1) + '%') : '—';
    return `<tr class="hover:bg-slate-50">
      <td class="px-3 py-1.5 font-mono font-bold text-[11px] ${it.code === 'Chưa gán mã FAST' ? 'text-rose-700' : ''}">${esc(it.code||'')}</td>
      <td class="px-3 py-1.5 text-[10px] text-violet-700">${esc(it.project !== 'N/A' ? it.project : '—')}</td>
      <td class="px-3 py-1.5 font-mono text-[10px] text-slate-500">${esc(it.fastCode||'—')}</td>
      <td class="px-3 py-1.5 text-slate-600 max-w-[200px] truncate" title="${esc((it.name||'') + (it.allocation ? ' · ' + it.allocation : ''))}">${esc(it.name||'')}${it.allocation ? ' <span class="text-[9px] text-slate-400">· '+esc(it.allocation)+'</span>' : ''}</td>
      <td class="px-3 py-1.5">${getL1Badge(it.l1)} ${it.status==='Pending'?'<span class="text-[9px] text-amber-600">chờ duyệt</span>':''}</td>
      <td class="px-3 py-1.5 text-right tabular-nums">${formatR(it.budget)}</td>
      <td class="px-3 py-1.5 text-right tabular-nums text-slate-400 bg-slate-50/30">${formatR(it.prior)}</td>
      <td class="px-3 py-1.5 text-right tabular-nums bg-slate-50/30 ${yoyColor}">${yoyLabel}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold">${spendKnown ? formatR(it.spent) : 'chưa có'}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold ${spendKnown ? varClass : ''}">${spendKnown ? formatR(it.variance) : 'chưa có'}</td>
      <td class="px-3 py-1.5 text-right tabular-nums font-bold ${spendKnown && it.pct>100?'text-red-600':''}">${spendKnown ? it.pct.toFixed(1) + '%' : 'chưa có'}</td>
      <td class="px-3 py-1.5">${spendKnown ? '<div class="progress-bar"><div class="progress-fill ' + barColor + '" style="width:' + Math.min(it.pct,100) + '%"></div></div>' : 'chưa có'}</td>
      <td class="px-3 py-1.5 text-center">${spendKnown ? flag : 'chưa có'}</td>
    </tr>`;
  }).join('');
  
  if (items.length === 0) {
    tbody.innerHTML = emptyStateHtml({
      colspan: 13,
      icon: 'pie-chart',
      title: 'Chưa có dữ liệu chênh lệch',
      hint: 'Cần ngân sách đã duyệt trong năm tài chính hiện tại. Thử đổi năm hoặc dự án, rồi tải lại dữ liệu.',
      showClearFilters: !!currentProjectFilter,
      showSync: true
    });
  }
  try { hubVarianceEnhance(items); } catch (hubError) { /* the table is already drawn */ }
  scheduleFeatherIcons();
}

// ==========================================
// CHARTS INIT
// ==========================================
function initCharts() {
  [chartBudgetActual, chartCashflow, chartPieL1, chartApproval].forEach(c => c?.dispose());
  const d1=document.getElementById('chart-budget-actual'), d2=document.getElementById('chart-cashflow'), d3=document.getElementById('chart-pie-l1'), d4=document.getElementById('chart-approval');
  if (!d1||!d2||typeof echarts==='undefined') return;

  chartBudgetActual = financeInitChart(d1);
  chartBudgetActual.setOption({
    tooltip:{trigger:'axis',axisPointer:{type:'shadow'},textStyle:{fontSize:11},valueFormatter:v=>formatR(v)},
    legend:{data:['Ngân sách','Thực chi'],bottom:0,textStyle:{fontSize:10}},
    grid:{left:'3%',right:'3%',bottom:'15%',top:'8%',containLabel:true},
    xAxis:{type:'category',data:[],axisLabel:{fontSize:11,rotate:28,interval:0,width:96,overflow:'truncate',color:'#5c6b82'}},
    yAxis:{type:'value',axisLabel:{formatter:v=>formatShort(v),fontSize:9},splitLine:{lineStyle:{color:'#f1f5f9'}}},
    animationDuration:200,
    series:[
      {name:'Ngân sách',type:'bar',itemStyle:{color:'#0a62f5',borderRadius:[6,6,0,0]},barMaxWidth:18,data:[]},
      {name:'Thực chi',type:'bar',itemStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'#c5d2e4'},{offset:1,color:'#0a62f5'}]),borderRadius:[4,4,0,0]},barMaxWidth:22,data:[]}
    ]
  });
  chartBudgetActual.off('click');
  chartBudgetActual.on('click', (params) => openChartDataModal('budget-actual', params?.name || ''));

  chartCashflow = financeInitChart(d2);
  chartCashflow.setOption({
    tooltip:{trigger:'axis',textStyle:{fontSize:11},valueFormatter:v=>formatR(v)},
    legend:{data:['Ngân sách', 'Chi tiêu'],bottom:0,textStyle:{fontSize:10}},
    grid:{left:'3%',right:'3%',bottom:'15%',top:'8%',containLabel:true},
    xAxis:{type:'category',data:[],axisLabel:{fontSize:9},boundaryGap:true},
    yAxis:{type:'value',axisLabel:{formatter:v=>formatShort(v),fontSize:9},splitLine:{lineStyle:{color:'#f1f5f9'}}},
    animationDuration:200,
    series:[
      {name:'Ngân sách',type:'bar',itemStyle:{color:'#9db7e8',borderRadius:[6,6,0,0]},barMaxWidth:16,data:[]},
      {name:'Chi tiêu',type:'line',smooth:true,symbol:'circle',symbolSize:7,lineStyle:{width:2.5},
        areaStyle:{color:new echarts.graphic.LinearGradient(0,0,0,1,[{offset:0,color:'rgba(10,98,245,0.28)'},{offset:1,color:'rgba(10,98,245,0.03)'}])},
        itemStyle:{color:'#3d6cb5'},data:[]}
    ]
  });
  chartCashflow.off('click');
  chartCashflow.on('click', (params) => openChartDataModal('cashflow', params?.name || ''));

  if (d3) {
    chartPieL1 = financeInitChart(d3);
    chartPieL1.setOption({
      tooltip:{trigger:'item',textStyle:{fontSize:11}},
      legend:{bottom:2,itemWidth:10,itemHeight:10,textStyle:{fontSize:12,color:'#0f1b33'}},series:[{type:'pie',radius:['52%','74%'],center:['50%','42%'],label:{show:false},
        itemStyle:{borderRadius:6,borderColor:'#fff',borderWidth:2},
        data:[{value:0,name:'Doanh thu',itemStyle:{color:'#10b981'}},{value:0,name:'Chi phí',itemStyle:{color:'#f43f5e'}}]}]
    });
    chartPieL1.off('click');
    chartPieL1.on('click', function(params) {
      const l1Map = {'Doanh thu': 'DOANH THU', 'Chi phí': 'CHI PHÍ'};
      const l1Name = l1Map[params.name] || params.name;
      if (params.event?.event?.shiftKey) openChartDataModal('pie-l1', params.name || '');
      else openDrilldownModal(l1Name);
    });
  }
  if (d4) {
    chartApproval = financeInitChart(d4);
    chartApproval.setOption({
      tooltip:{trigger:'item',textStyle:{fontSize:11}},
      legend:{bottom:2,itemWidth:10,itemHeight:10,textStyle:{fontSize:12,color:'#0f1b33'}},series:[{type:'pie',radius:['50%','72%'],center:['50%','42%'],label:{show:false},
        itemStyle:{borderRadius:5,borderColor:'#fff',borderWidth:2},
        data:[{value:0,name:'Đã duyệt',itemStyle:{color:'#10b981'}},{value:0,name:'Chờ duyệt',itemStyle:{color:'#f59e0b'}},{value:0,name:'Từ chối',itemStyle:{color:'#ef4444'}},{value:0,name:'Chưa cấu hình',itemStyle:{color:'#cbd5e1'}}]}]
    });
    chartApproval.off('click');
    chartApproval.on('click', (params) => openChartDataModal('approval', params?.name || ''));
  }
  updateDashboard();
}

// ==========================================
// EXCEL BUILDERS (browser — ExcelJS lazy-load)
// ==========================================
var EXCEL_STYLES = {
  title: { font: { bold: true, size: 14, color: { argb: 'FF1E293B' } }, alignment: { horizontal: 'left', vertical: 'middle' } },
  subtitle: { font: { size: 10, color: { argb: 'FF64748B' } } },
  header: {
    font: { bold: true, size: 10, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF5B21B6' } },
    alignment: { horizontal: 'center', vertical: 'middle', wrapText: true },
    border: { bottom: { style: 'thin', color: { argb: 'FF94A3B8' } } }
  },
  l1: {
    font: { bold: true, size: 10, color: { argb: 'FFFFFFFF' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF4C1D95' } }
  },
  l2: {
    font: { bold: true, italic: true, size: 9, color: { argb: 'FF475569' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }
  },
  subtotal: {
    font: { bold: true, size: 9, color: { argb: 'FF334155' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } }
  },
  group: {
    font: { bold: true, size: 9, color: { argb: 'FF4338CA' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } }
  },
  data: { font: { size: 9 }, alignment: { vertical: 'middle' } },
  dataAlt: { font: { size: 9 }, fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } } },
  num: { font: { size: 9 }, numFmt: '#,##0', alignment: { horizontal: 'right' } },
  grand: {
    font: { bold: true, size: 10, color: { argb: 'FF1E293B' } },
    fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFCBD5E1' } },
    numFmt: '#,##0'
  }
};

function excelApplyRowStyle(row, style, colCount) {
  for (let c = 1; c <= colCount; c++) {
    row.getCell(c).style = Object.assign({}, style);
  }
}

function excelSetRowValues(row, values) {
  values.forEach(function (v, i) { row.getCell(i + 1).value = v; });
}

function excelDownloadWorkbook(wb, filename) {
  return wb.xlsx.writeBuffer().then(function (buffer) {
    const blob = new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

function buildMonthlyExcelWorkbook(opts) {
  const wb = opts.workbook || new window.ExcelJS.Workbook();
  wb.creator = 'Demo Property — Quản lý Ngân sách';
  const ws = wb.addWorksheet(opts.sheetName || 'Chi tiết theo tháng', { views: [{ state: 'frozen', ySplit: 4, xSplit: 4 }] });
  const fy = opts.fy || '';
  const project = opts.projectFilter || 'Tất cả dự án';
  const modeLabel = opts.modeLabel || 'Ngân sách';
  const headers = ['Mã ngân sách', 'Hạng mục', 'Dự án', 'Kiểu phân bổ', 'Lũy kế',
    'Tháng 1', 'Tháng 2', 'Tháng 3', 'Quý I', 'Tháng 4', 'Tháng 5', 'Tháng 6', 'Quý II',
    'Tháng 7', 'Tháng 8', 'Tháng 9', 'Quý III', 'Tháng 10', 'Tháng 11', 'Tháng 12', 'Quý IV', 'Tổng năm'];
  const colCount = headers.length;
  ws.mergeCells(1, 1, 1, colCount);
  ws.getCell(1, 1).value = 'BÁO CÁO THEO THÁNG — ' + modeLabel.toUpperCase() + ' — Năm tài chính ' + fy;
  ws.getCell(1, 1).style = EXCEL_STYLES.title;
  ws.mergeCells(2, 1, 2, colCount);
  ws.getCell(2, 1).value = 'Dự án: ' + project + '  |  ' + (opts.definition || 'Chế độ xem: ' + modeLabel) + '  |  Ngày xuất: ' + new Date().toLocaleDateString('vi-VN');
  ws.getCell(2, 1).style = EXCEL_STYLES.subtitle;
  const hRow = ws.getRow(4);
  excelSetRowValues(hRow, headers);
  excelApplyRowStyle(hRow, EXCEL_STYLES.header, colCount);
  hRow.height = 22;
  let rowNum = 5;
  let lastL1 = '';
  (opts.sections || []).forEach(function (sec) {
    if (sec.l1 && sec.l1 !== lastL1) {
      lastL1 = sec.l1;
      const r = ws.getRow(rowNum++);
      ws.mergeCells(rowNum - 1, 1, rowNum - 1, colCount);
      r.getCell(1).value = sec.l1;
      excelApplyRowStyle(r, EXCEL_STYLES.l1, colCount);
    }
    if (sec.l2) {
      const r = ws.getRow(rowNum++);
      ws.mergeCells(rowNum - 1, 1, rowNum - 1, colCount);
      r.getCell(1).value = '  ' + sec.l2;
      excelApplyRowStyle(r, EXCEL_STYLES.l2, colCount);
    }
    (sec.rows || []).forEach(function (row, idx) {
      const r = ws.getRow(rowNum++);
      const style = row.isGroup ? EXCEL_STYLES.group : (idx % 2 ? EXCEL_STYLES.dataAlt : EXCEL_STYLES.data);
      excelSetRowValues(r, row.values);
      excelApplyRowStyle(r, style, colCount);
      for (let c = 5; c <= colCount; c++) r.getCell(c).style = Object.assign({}, style, EXCEL_STYLES.num);
    });
    if (sec.subtotal) {
      const r = ws.getRow(rowNum++);
      excelSetRowValues(r, sec.subtotal);
      excelApplyRowStyle(r, EXCEL_STYLES.subtotal, colCount);
      for (let c = 5; c <= colCount; c++) r.getCell(c).style = Object.assign({}, EXCEL_STYLES.subtotal, EXCEL_STYLES.num);
    }
  });
  if (opts.grandTotal) {
    const r = ws.getRow(rowNum++);
    excelSetRowValues(r, opts.grandTotal);
    excelApplyRowStyle(r, EXCEL_STYLES.grand, colCount);
    for (let c = 5; c <= colCount; c++) r.getCell(c).style = Object.assign({}, EXCEL_STYLES.grand, EXCEL_STYLES.num);
  }
  ws.columns = [
    { width: 12 }, { width: 36 }, { width: 18 }, { width: 16 }, { width: 14 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 12 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 12 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 12 },
    { width: 11 }, { width: 11 }, { width: 11 }, { width: 12 }, { width: 14 }
  ];
  return wb;
}

function buildVarianceExcelWorkbook(opts) {
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet('Phân tích chênh lệch', { views: [{ state: 'frozen', ySplit: 3 }] });
  const headers = ['Dự án', 'Mã ngân sách', 'Mã FAST', 'Hạng mục', 'Cách phân bổ', 'Phân loại', 'Trạng thái',
    'Ngân sách hiện tại', 'Ngân sách năm trước', 'Thay đổi so năm trước', 'Thực chi lũy kế', 'Còn lại (NS − chi)', 'Tỷ lệ sử dụng', 'Đánh giá'];
  const colCount = headers.length;
  ws.mergeCells(1, 1, 1, colCount);
  ws.getCell(1, 1).value = 'PHÂN TÍCH CHÊNH LỆCH NGÂN SÁCH — Năm tài chính ' + (opts.fy || '');
  ws.getCell(1, 1).style = EXCEL_STYLES.title;
  ws.mergeCells(2, 1, 2, colCount);
  ws.getCell(2, 1).value = 'Nguồn: sổ Hub' + (currentProjectFilter ? (' của ' + currentProjectFilter) : '') + ', năm tài chính ' + (opts.fy || '') + (budgetSpendKnown() ? '. Đã chi là phiếu đã duyệt.' : '. Sổ chi chưa có phiếu duyệt.') + (opts.subtitle ? ' · ' + opts.subtitle : '') + ' · Xuất ' + new Date().toLocaleDateString('vi-VN');
  ws.getCell(2, 1).style = EXCEL_STYLES.subtitle;
  const hRow = ws.getRow(3);
  excelSetRowValues(hRow, headers);
  excelApplyRowStyle(hRow, EXCEL_STYLES.header, colCount);
  let rowNum = 4;
  (opts.rows || []).forEach(function (row, idx) {
    const r = ws.getRow(rowNum++);
    excelSetRowValues(r, row.values);
    const base = idx % 2 ? EXCEL_STYLES.dataAlt : EXCEL_STYLES.data;
    excelApplyRowStyle(r, base, colCount);
    [8, 9, 11, 12].forEach(function (c) { r.getCell(c).style = Object.assign({}, base, EXCEL_STYLES.num); });
    const evalCell = r.getCell(14);
    const ev = String(row.values[13] || '');
    if (ev.indexOf('Vượt') !== -1) evalCell.font = { size: 9, bold: true, color: { argb: 'FFDC2626' } };
    else if (ev.indexOf('Cần theo dõi') !== -1) evalCell.font = { size: 9, bold: true, color: { argb: 'FFD97706' } };
    else if (ev === 'Trong ngưỡng') evalCell.font = { size: 9, color: { argb: 'FF059669' } };
  });
  ws.columns = [{ width: 16 }, { width: 14 }, { width: 12 }, { width: 32 }, { width: 18 }, { width: 16 }, { width: 14 },
    { width: 18 }, { width: 18 }, { width: 20 }, { width: 18 }, { width: 18 }, { width: 16 }, { width: 18 }];
  return wb;
}

function buildTableReportWorkbook(opts) {
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'Demo Property — Quản lý Ngân sách';
  (opts.sheets || []).forEach(function (sh) {
    const ws = wb.addWorksheet(sh.name || 'Báo cáo', { views: [{ state: 'frozen', ySplit: sh.headerRow || 3 }] });
    const colCount = (sh.headers || []).length;
    if (sh.title) {
      ws.mergeCells(1, 1, 1, colCount);
      ws.getCell(1, 1).value = sh.title;
      ws.getCell(1, 1).style = EXCEL_STYLES.title;
    }
    if (sh.subtitle) {
      ws.mergeCells(2, 1, 2, colCount);
      ws.getCell(2, 1).value = sh.subtitle;
      ws.getCell(2, 1).style = EXCEL_STYLES.subtitle;
    }
    const hRowNum = sh.headerRow || 3;
    const hRow = ws.getRow(hRowNum);
    excelSetRowValues(hRow, sh.headers || []);
    excelApplyRowStyle(hRow, EXCEL_STYLES.header, colCount);
    let rowNum = hRowNum + 1;
    (sh.rows || []).forEach(function (row, idx) {
      const r = ws.getRow(rowNum++);
      excelSetRowValues(r, row);
      const base = idx % 2 ? EXCEL_STYLES.dataAlt : EXCEL_STYLES.data;
      excelApplyRowStyle(r, base, colCount);
      (sh.numCols || []).forEach(function (c) {
        r.getCell(c).style = Object.assign({}, base, EXCEL_STYLES.num);
      });
    });
    if (sh.columnWidths) ws.columns = sh.columnWidths.map(function (w) { return { width: w }; });
  });
  return wb;
}

// ==========================================
// EXPORTS (Professional Excel)
// ==========================================

async function exportBudgetReport() {
  if (!window.__hubProposalRun) {
    window.__hubProposalKind = 'excel';
    return hubOpenProposalDialog();
  }
  await withExcelExport('Đang xuất tờ trình Excel ngân sách...', async () => {
  const d = collectBudgetReportData();
  const hubOpts = window.__hubProposalOpts || {};
  if (!d.detailRows.length && !d.codeCount) {
    showToast('Chưa có dữ liệu ngân sách để xuất Excel.', 'error');
    return;
  }
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'Demo Property — Quản lý Ngân sách';
  wb.created = new Date();

  const thin = { style: 'thin', color: { argb: 'FF000000' } };
  const borderAll = { top: thin, left: thin, bottom: thin, right: thin };
  const titleFont = { name: 'Times New Roman', bold: true, size: 14, color: { argb: 'FF000000' } };
  const subFont = { name: 'Times New Roman', size: 11, italic: true, color: { argb: 'FF000000' } };
  const headFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
  const headFont = { name: 'Times New Roman', bold: true, size: 10, color: { argb: 'FF000000' } };
  const parentFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFEFEF' } };
  const fundFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
  const altFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFAFAFA' } };
  const totFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE8E8E8' } };
  const goldFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF2CC' } };
  const numFmt = '#,##0';
  const bodyFont = { name: 'Times New Roman', size: 11, color: { argb: 'FF000000' } };

  function styleRange(ws, r, c1, c2, style) {
    for (let c = c1; c <= c2; c++) {
      const cell = ws.getCell(r, c);
      cell.font = Object.assign({}, cell.font || {}, style.font || {});
      if (style.fill) cell.fill = style.fill;
      if (style.alignment) cell.alignment = Object.assign({}, cell.alignment || {}, style.alignment);
      if (style.border) cell.border = style.border;
      if (style.numFmt) cell.numFmt = style.numFmt;
    }
  }
  function applyHeaderRow(ws, rowNum, headers) {
    headers.forEach(function (h, i) {
      const cell = ws.getCell(rowNum, i + 1);
      cell.value = h;
      cell.font = headFont;
      cell.fill = headFill;
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = borderAll;
    });
    ws.getRow(rowNum).height = 28;
  }
  function setCell(ws, r, c, value, opts) {
    opts = opts || {};
    const cell = ws.getCell(r, c);
    cell.value = value;
    cell.font = opts.font || bodyFont;
    cell.border = opts.border !== false ? borderAll : undefined;
    if (opts.fill) cell.fill = opts.fill;
    if (opts.align) cell.alignment = opts.align;
    if (opts.num) { cell.numFmt = numFmt; cell.alignment = Object.assign({ horizontal: 'right', vertical: 'middle' }, opts.align || {}); }
  }

  // Independent 12-column document grid keeps each table and signature aligned.
  const ws1 = wb.addWorksheet('Tờ trình', {
    views: [{ showGridLines: false }],
    pageSetup: { orientation: 'portrait', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.55, right: 0.55, top: 0.5, bottom: 0.5, header: 0.15, footer: 0.2 } },
    headerFooter: { oddFooter: '&LDemo Property | Ngân sách ' + d.fy + '&RTrang &P / &N' }
  });
  ws1.columns = Array.from({ length: 12 }, function () { return { width: 8 }; });
  function docCell(r, start, end, text, options) {
    options = options || {};
    if (end > start) ws1.mergeCells(r, start, r, end);
    const cell = ws1.getCell(r, start);
    cell.value = text;
    cell.font = { name: 'Times New Roman', size: options.size || 11, bold: !!options.bold,
      italic: !!options.italic, color: { argb: 'FF172B4D' } };
    cell.alignment = { horizontal: options.align || 'left', vertical: 'middle', wrapText: true };
    if (options.num) { cell.numFmt = '#,##0;[Red](#,##0);"—"'; cell.alignment.horizontal = 'right'; cell.alignment.wrapText = false; }
    if (options.fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: options.fill } };
    if (options.border) cell.border = borderAll;
    ws1.getRow(r).height = Math.max(ws1.getRow(r).height || 0, options.height || 23);
  }
  function section(r, text) { docCell(r, 1, 12, text, { bold: true, fill: 'FFE8EEF5', height: 27 }); }
  docCell(1, 1, 5, 'BAN QUẢN LÝ DỰ ÁN', { bold: true, align: 'center' });
  docCell(1, 6, 12, 'CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', { bold: true, size: 10, align: 'center' });
  docCell(2, 1, 5, String(d.project).toUpperCase(), { bold: true, align: 'center', height: 30 });
  docCell(2, 6, 12, 'Độc lập - Tự do - Hạnh phúc', { align: 'center', italic: true });
  docCell(3, 1, 5, 'Số: ' + (hubOpts.docNo || ('………/TT-NS-' + d.fy)), { align: 'center' });
  const docDate = (function () {
    if (hubOpts.date && /^\d{4}-\d{2}-\d{2}$/.test(String(hubOpts.date))) {
      const parts = String(hubOpts.date).split('-').map(Number);
      return new Date(parts[0], parts[1] - 1, parts[2]);
    }
    return d.exportedAt;
  })();
  docCell(3, 6, 12, (hubOpts.place || '………') + ', ngày ' + docDate.getDate() + ' tháng ' + (docDate.getMonth() + 1) + ' năm ' + docDate.getFullYear(), { align: 'center', italic: true });
  ws1.getRow(4).height = 10;
  docCell(5, 1, 12, 'TỜ TRÌNH', { bold: true, size: 18, align: 'center', height: 32 });
  const sideWord = d.side === 'revenue' ? 'doanh thu' : d.side === 'both' ? 'chi phí và doanh thu' : 'chi phí';
  docCell(6, 1, 12, 'Về việc xem xét, phê duyệt ngân sách ' + sideWord + ' năm tài chính ' + d.fy, { bold: true, size: 12, align: 'center', height: 27 });
  docCell(7, 1, 12, 'Dự án: ' + d.project, { align: 'center' });
  docCell(9, 1, 12, 'Kính gửi: ' + (hubOpts.toText || 'Ban Quản trị / Các cấp có thẩm quyền'), { bold: true });
  docCell(10, 1, 12, 'Nguồn: sổ Hub của ' + d.project + ', năm TC ' + d.fy + '. ' + (d.side === 'revenue' ? 'Tờ trình chỉ gồm doanh thu.' : budgetSpendKnown() ? 'Đã duyệt chi là phiếu chi đã duyệt.' : 'Sổ chi chưa có phiếu duyệt, nên ô chi ghi chưa có.') + ' Xuất ' + d.exportedAt.toLocaleDateString('vi-VN') + '. Đơn vị: đồng.', { height: 34 });
  section(12, 'I. TÓM TẮT NGÂN SÁCH');
  const utilPct = d.grandBudget ? Math.round(d.grandSpent / d.grandBudget * 100) : 0;
  const excelExpensePacks = d.packs.filter(function (p) { return p.side !== 'revenue'; });
  const excelRevenuePacks = d.packs.filter(function (p) { return p.side === 'revenue'; });
  const excelExpenseBudget = excelExpensePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const excelExpenseSpent = excelExpensePacks.reduce(function (s, p) { return s + (Number(p.spent) || 0); }, 0);
  const excelRevenueBudget = excelRevenuePacks.reduce(function (s, p) { return s + (Number(p.budget) || 0); }, 0);
  const excelUtil = excelExpenseBudget ? Math.round(excelExpenseSpent / excelExpenseBudget * 100) : 0;
  const summary = d.side === 'both'
    ? [
      ['Chỉ tiêu', 'Giá trị', 'Thông tin bổ sung'],
      ['Tổng ngân sách chi phí', excelExpenseBudget, 'Năm tài chính ' + d.fy],
      ['Tổng ngân sách doanh thu', excelRevenueBudget, 'Không gộp vào còn lại / % dùng chi'],
      ['Đã duyệt chi (quỹ chi phí)', reportSpentCell(excelExpenseSpent), budgetSpendKnown() ? ('Tỷ lệ dùng chi phí: ' + excelUtil + '%') : 'Chưa nhập chi tiêu'],
      ['Còn lại chi phí', reportRemainCell(excelExpenseBudget, excelExpenseSpent), budgetSpendKnown() ? 'NS chi phí trừ đã duyệt chi' : 'Chưa trừ được vì chưa có chi duyệt'],
      ['Số mã FAST / mã chi tiết', (typeof hubFastCount === 'function' ? hubFastCount(d) : d.parentCount) + ' / ' + d.codeCount, 'Đã duyệt / Chờ duyệt / Đã trả lại: ' + d.approvedCount + ' / ' + d.pendingFyCount + ' / ' + d.rejectedCount],
      ['Chờ duyệt trong năm tờ trình', d.pending.length + ' yêu cầu', 'Tổng: ' + formatDocMoney(d.pendingTotal) + ' đồng']
    ]
    : [
      ['Chỉ tiêu', 'Giá trị', 'Thông tin bổ sung'],
      ['Tổng ngân sách ' + sideWord, d.grandBudget, 'Năm tài chính ' + d.fy],
      [d.side === 'revenue' ? 'Đã thu ghi nhận' : 'Đã duyệt chi', reportSpentCell(d.grandSpent), d.side === 'revenue' ? 'Nếu có trên sổ' : (budgetSpendKnown() ? ('Tỷ lệ sử dụng: ' + utilPct + '%') : 'Chưa nhập chi tiêu')],
      ['Ngân sách còn lại', reportRemainCell(d.grandBudget, d.grandSpent), d.side === 'revenue' ? 'Ngân sách trừ đã thu (nếu có)' : (budgetSpendKnown() ? 'Ngân sách trừ đã duyệt chi' : 'Chưa trừ được vì chưa có chi duyệt')],
      ['Số mã FAST / mã chi tiết', (typeof hubFastCount === 'function' ? hubFastCount(d) : d.parentCount) + ' / ' + d.codeCount, 'Đã duyệt / Chờ duyệt / Đã trả lại: ' + d.approvedCount + ' / ' + d.pendingFyCount + ' / ' + d.rejectedCount],
      ['Chờ duyệt trong năm tờ trình', d.pending.length + ' yêu cầu', 'Tổng: ' + formatDocMoney(d.pendingTotal) + ' đồng']
    ];
  summary.forEach(function (row, i) {
    [[1,5],[6,8],[9,12]].forEach(function (span, j) {
      docCell(13 + i, span[0], span[1], row[j], { bold: i === 0 || i === 1, num: typeof row[j] === 'number',
        fill: i === 0 ? 'FFDCE6F1' : (i % 2 ? 'FFF5F8FB' : 'FFFFFFFF'), border: true, height: i >= 4 ? 34 : 27 });
    });
  });
  docCell(19, 1, 12, 'Bằng chữ: ' + docSoTien(d.grandBudget), { italic: true, height: 34 });
  const detailAnnual = d.detailRows.reduce(function (sum, row) { return sum + (Number(row.annual) || 0); }, 0);
  if (Math.round(detailAnnual) !== Math.round(d.grandBudget)) {
    docCell(20, 1, 12, 'Đối chiếu: tổng năm trên sheet Chi tiết mã là ' + formatDocMoney(detailAnnual) + ' đồng, tổng bìa là ' + formatDocMoney(d.grandBudget) + ' đồng. Bìa cộng cây quỹ đang trình; chi tiết gồm các dòng còn số trong phạm vi đã chọn.', { italic: true, height: 36 });
  }
  section(21, 'II. TỔNG HỢP THEO QUỸ');
  const spans = [[1,3],[4,6],[7,9],[10,12]];
  ['Quỹ', 'Ngân sách', 'Đã chi', 'Còn lại'].forEach(function (v, i) {
    docCell(22, spans[i][0], spans[i][1], v, { bold: true, align: 'center', fill: 'FFDCE6F1', border: true, height: 28 });
  });
  d.packs.forEach(function (pack, i) {
    [pack.displayName, pack.budget, reportSpentCell(pack.spent), reportRemainCell(pack.budget, pack.spent)].forEach(function (v, j) {
      docCell(23 + i, spans[j][0], spans[j][1], v, { num: j > 0 && typeof v === 'number', border: true, fill: i % 2 ? 'FFF5F8FB' : 'FFFFFFFF', height: 34 });
    });
  });
  const totR = 23 + d.packs.length;
  ['TỔNG CỘNG', d.grandBudget, reportSpentCell(d.grandSpent), reportRemainCell(d.grandBudget, d.grandSpent)].forEach(function (v, j) {
    docCell(totR, spans[j][0], spans[j][1], v, { bold: true, num: j > 0 && typeof v === 'number', border: true, fill: 'FFE8EEF5', height: 30 });
  });
  const signR = totR + 2;
  section(signR, 'III. ĐỀ XUẤT VÀ PHÊ DUYỆT');
  docCell(signR + 1, 1, 12, 'Kính đề nghị xem xét, phê duyệt ngân sách nêu trên và các phụ lục kèm theo. Giao Ban Quản lý theo dõi, kiểm soát chi tiêu theo ngân sách đã được duyệt.', { height: 38 });
  ['Người lập biểu', 'Kế toán trưởng', 'Trưởng ban quản lý', 'Đại diện BQT'].forEach(function (role, i) {
    const c = i * 3 + 1;
    docCell(signR + 3, c, c + 2, role.toUpperCase(), { bold: true, align: 'center', size: 10, height: 30 });
    docCell(signR + 4, c, c + 2, '(Ký, ghi rõ họ tên)', { italic: true, align: 'center', size: 10 });
    docCell(signR + 7, c, c + 2, '', { align: 'center' });
  });
  ws1.getRow(signR + 5).height = 30;
  ws1.getRow(signR + 6).height = 30;
  docCell(signR + 9, 1, 12, 'Nơi nhận: Như kính gửi; lưu BQL.  |  Phụ lục: Chi tiết mã, Theo mã mẹ' + (d.side === 'revenue' ? '' : ', Chi tiêu') + ', Chờ duyệt' + ((d.side === 'revenue' || d.side === 'both') ? ', Doanh thu' : '') + '.', { italic: true, size: 9, height: 26 });
  ws1.pageSetup.printArea = 'A1:L' + (signR + 9);
  // Keep the standard four-fund approval and signatures on one printed page.
  // Additional funds use a separate approval page rather than split signatures.
  ws1.pageSetup.fitToWidth = 1;
  ws1.pageSetup.fitToHeight = 0;
  if (d.packs.length > 3) ws1.getRow(signR - 1).addPageBreak();

  // ===== Sheet 2: Chi tiết mã =====
  const headers2 = [
    'STT', 'Năm TC', 'Dự án', 'Quỹ', 'Nhóm L2', 'Mã mẹ', 'Tên mã mẹ', 'Mã con', 'Tên mã con', 'Mã FAST',
    'Loại phân bổ', 'Chi tiết kỳ', 'Lũy kế mang sang',
    'T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12',
    'Tổng năm', 'Tổng NS', 'Trạng thái', 'Người yêu cầu', 'Người duyệt', 'Ghi chú / mô tả'
  ];
  const ws2 = wb.addWorksheet('Chi tiết mã', {
    views: [{ state: 'frozen', ySplit: 4, xSplit: 9 }],
    pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, paperSize: 9 }
  });
  ws2.mergeCells(1, 1, 1, headers2.length);
  ws2.getCell(1, 1).value = 'PHỤ LỤC CHI TIẾT NGÂN SÁCH THEO ' + (hubOpts && hubOpts.docNo !== undefined || window.__hubProposalOpts ? 'MÃ FAST' : 'MÃ MẸ — MÃ CON') + ' — Năm TC ' + d.fy;
  ws2.getCell(1, 1).font = { name: 'Times New Roman', bold: true, size: 13 };
  ws2.getCell(1, 1).alignment = { horizontal: 'center' };
  ws2.mergeCells(2, 1, 2, headers2.length);
  ws2.getCell(2, 1).value = 'Kèm theo Tờ trình — Dự án: ' + d.project + '  |  Loại phân bổ: Monthly / Specific / Annually / Quarterly  |  Đơn vị: đồng  |  Xuất: ' + d.exportedAt.toLocaleString('vi-VN');
  ws2.getCell(2, 1).font = subFont;
  ws2.getCell(2, 1).alignment = { horizontal: 'center' };
  headers2.forEach(function (h, i) {
    const cell = ws2.getCell(4, i + 1);
    cell.value = h;
    cell.font = headFont;
    cell.fill = headFill;
    cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    cell.border = borderAll;
  });
  ws2.getRow(1).height = 22;
  ws2.getRow(2).height = 18;
  ws2.getRow(4).height = 22;

  let r2 = 5;
  let stt = 0;
  let lastFund = '';
  let lastParent = '';
  d.detailRows.forEach(function (row, idx) {
    if (row.fund !== lastFund) {
      lastFund = row.fund;
      lastParent = '';
      ws2.mergeCells(r2, 1, r2, headers2.length);
      ws2.getCell(r2, 1).value = 'QUỸ: ' + fundDisplayName(row.fund);
      styleRange(ws2, r2, 1, headers2.length, {
        font: { name: 'Times New Roman', bold: true, size: 11, color: { argb: 'FF000000' } },
        fill: fundFill,
        alignment: { horizontal: 'left', vertical: 'middle' },
        border: borderAll
      });
      r2++;
    }
    const groupCode = window.__hubProposalOpts ? (row.fast || 'Chưa gán mã FAST') : row.parentCode;
    const groupName = window.__hubProposalOpts ? (row.fast && typeof hubBrFastName === 'function' ? hubBrFastName(row.fast) : '') : row.parentName;
    if (groupCode !== lastParent) {
      lastParent = groupCode;
      ws2.mergeCells(r2, 1, r2, headers2.length);
      ws2.getCell(r2, 1).value = (window.__hubProposalOpts ? 'Mã FAST ' : 'Mã mẹ ') + groupCode + (groupName ? ' — ' + groupName : '') +
        '  |  Nhóm: ' + (row.l2 || '—');
      styleRange(ws2, r2, 1, headers2.length, {
        font: { name: 'Times New Roman', bold: true, size: 10, color: { argb: 'FF000000' } },
        fill: parentFill,
        alignment: { horizontal: 'left', vertical: 'middle' },
        border: borderAll
      });
      r2++;
    }
    stt++;
    const values = [
      stt, Number(d.fy) || d.fy, row.project, fundDisplayName(row.fund), row.l2,
      row.parentCode, row.parentName, row.code, row.name, row.fast,
      row.type, row.typeDetail, row.carry
    ].concat(row.months.map(function (m) { return Number(m) || 0; })).concat([
      row.annual, row.total, row.status, row.requestedBy, row.approvedBy, row.notes
    ]);
    values.forEach(function (v, i) {
      const cell = ws2.getCell(r2, i + 1);
      cell.value = v;
      cell.border = borderAll;
      cell.font = { name: 'Times New Roman', size: 9 };
      cell.alignment = { vertical: 'middle', wrapText: i === 6 || i === 8 || i === 30 };
      if (idx % 2) cell.fill = altFill;
      if (i >= 12 && i <= 26 && typeof v === 'number') {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      }
    });
    r2++;
  });
  // grand total
  const monthTotals = new Array(12).fill(0);
  let annualTot = 0, totalTot = 0, carryTot = 0;
  d.detailRows.forEach(function (row) {
    row.months.forEach(function (m, i) { monthTotals[i] += Number(m) || 0; });
    annualTot += Number(row.annual) || 0;
    totalTot += Number(row.total) || 0;
    carryTot += Number(row.carry) || 0;
  });
  const totVals = ['', '', '', '', '', '', '', '', 'TỔNG CỘNG', '', '', '', carryTot]
    .concat(monthTotals).concat([annualTot, totalTot, '', '', '', '']);
  totVals.forEach(function (v, i) {
    const cell = ws2.getCell(r2, i + 1);
    cell.value = v;
    cell.border = borderAll;
    cell.font = { name: 'Times New Roman', bold: true, size: 10 };
    cell.fill = totFill;
    if (i >= 12 && i <= 26 && typeof v === 'number') {
      cell.numFmt = numFmt;
      cell.alignment = { horizontal: 'right' };
    }
  });
  ws2.columns = [
    { width: 5.5 }, { width: 8 }, { width: 14 }, { width: 18 }, { width: 18 },
    { width: 10 }, { width: 32 }, { width: 10 }, { width: 36 }, { width: 10 },
    { width: 12 }, { width: 14 }, { width: 12 },
    { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 },
    { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 },
    { width: 13 }, { width: 13 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 28 }
  ];

  // ===== Sheet 3: Theo mã mẹ =====
  const ws3 = wb.addWorksheet('Theo mã mẹ', { views: [{ state: 'frozen', ySplit: 3 }] });
  const h3 = ['STT', 'Quỹ', 'Nhóm L2', 'Mã mẹ', 'Tên mã mẹ', 'Số mã con', 'Danh sách mã con', 'Ngân sách', 'Đã chi', 'Còn lại', 'Ghi chú'];
  ws3.mergeCells(1, 1, 1, h3.length);
  ws3.getCell(1, 1).value = 'TỔNG HỢP THEO ' + (window.__hubProposalOpts ? 'MÃ FAST' : 'MÃ MẸ') + ' — Năm TC ' + d.fy + ' — ' + d.project;
  ws3.getCell(1, 1).font = titleFont;
  h3.forEach(function (h, i) {
    const cell = ws3.getCell(3, i + 1);
    cell.value = h;
    cell.font = headFont;
    cell.fill = headFill;
    cell.alignment = { horizontal: 'center', wrapText: true };
    cell.border = borderAll;
  });
  let r3 = 4;
  let st3 = 0;
  d.packs.forEach(function (pack) {
    pack.parentGroups.forEach(function (pg) {
      st3++;
      const kids = pg.children.map(function (c) { return c.code; }).join(', ');
      const vals = [st3, pack.displayName, pg.l2, pg.parentCode, pg.parentName, pg.children.length, kids, pg.budget, reportSpentCell(pg.spent), reportRemainCell(pg.budget, pg.spent), ''];
      vals.forEach(function (v, i) {
        const cell = ws3.getCell(r3, i + 1);
        cell.value = v;
        cell.border = borderAll;
        cell.font = { name: 'Times New Roman', size: 9 };
        if (st3 % 2 === 0) cell.fill = altFill;
        if (i >= 7 && i <= 9 && typeof v === 'number') { cell.numFmt = numFmt; cell.alignment = { horizontal: 'right' }; }
        if (i === 6) cell.alignment = { wrapText: true };
      });
      r3++;
    });
  });
  ws3.columns = [{ width: 6 }, { width: 20 }, { width: 22 }, { width: 10 }, { width: 34 }, { width: 10 }, { width: 42 }, { width: 15 }, { width: 15 }, { width: 15 }, { width: 22 }];

  // ===== Sheet 4: Chi tiêu (bỏ khi tờ trình chỉ doanh thu) =====
  let ws4 = null;
  if (d.side !== 'revenue') {
    const fa = getFyScopedActuals();
    ws4 = wb.addWorksheet('Chi tiêu', { views: [{ state: 'frozen', ySplit: 3 }] });
    const h4 = ['Năm TC', 'Dự án', 'Ngày', 'Mã mẹ', 'Mã con', 'Mã FAST', 'Số tiền', 'Người yêu cầu', 'Người duyệt', 'Trạng thái', 'Mô tả', 'Ghi chú'];
    ws4.mergeCells(1, 1, 1, h4.length);
    ws4.getCell(1, 1).value = 'DANH SÁCH CHI TIÊU — Năm TC ' + d.fy + ' — ' + d.project;
    ws4.getCell(1, 1).font = titleFont;
    h4.forEach(function (h, i) {
      const cell = ws4.getCell(3, i + 1);
      cell.value = h;
      cell.font = headFont;
      cell.fill = headFill;
      cell.alignment = { horizontal: 'center', wrapText: true };
      cell.border = borderAll;
    });
    fa.forEach(function (a, idx) {
      const r = 4 + idx;
      const vals = [
        a.FiscalYear || d.fy, normProject(a.Project), a.Date, parentCodeOf(a.Code), a.Code,
        (typeof hubPlanFast === 'function' ? hubPlanFast(typeof hubBrPlanForActual === 'function' ? (hubBrPlanForActual(a) || {}) : {}) : ''),
        Number(a.Amount) || 0, a.RequestedBy || '', a.ApprovedBy || '',
        a.Status === 'Approved' ? 'Đã duyệt' : (a.Status === 'Pending' ? 'Chờ duyệt' : a.Status),
        a.Description || '', a.Note || ''
      ];
      vals.forEach(function (v, i) {
        const cell = ws4.getCell(r, i + 1);
        cell.value = v;
        cell.border = borderAll;
        cell.font = { name: 'Times New Roman', size: 9 };
        if (idx % 2) cell.fill = altFill;
        if (i === 6) { cell.numFmt = numFmt; cell.alignment = { horizontal: 'right' }; }
      });
    });
    ws4.columns = [{ width: 9 }, { width: 16 }, { width: 12 }, { width: 10 }, { width: 11 }, { width: 14 }, { width: 15 }, { width: 16 }, { width: 16 }, { width: 12 }, { width: 32 }, { width: 24 }];
  }

  // ===== Sheet 5: Chờ duyệt =====
  const ws5 = wb.addWorksheet('Chờ duyệt', { views: [{ state: 'frozen', ySplit: 3 }] });
  const h5 = ['STT', 'Năm TC', 'Dự án', 'Mã mẹ', 'Mã con', 'Hạng mục', 'Loại phân bổ', 'Số tiền', 'Người yêu cầu', 'Ghi chú'];
  ws5.mergeCells(1, 1, 1, h5.length);
  ws5.getCell(1, 1).value = 'NGÂN SÁCH ĐANG CHỜ DUYỆT — Năm TC ' + d.fy + ' — ' + d.project;
  ws5.getCell(1, 1).font = titleFont;
  h5.forEach(function (h, i) {
    const cell = ws5.getCell(3, i + 1);
    cell.value = h;
    cell.font = headFont;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF92400E' } };
    cell.alignment = { horizontal: 'center', wrapText: true };
    cell.border = borderAll;
  });
  d.pending.forEach(function (p, idx) {
    const r = 4 + idx;
    const vals = [
      idx + 1, normalizeFiscalYear(p.FiscalYear) || '', normProject(p.Project), parentCodeOf(p.Code), p.Code || '',
      p.Name || '', getPlanAllocationLabel(p), getPlanAnnualAmount(p), p.RequestedBy || '', planNotesText(p)
    ];
    vals.forEach(function (v, i) {
      const cell = ws5.getCell(r, i + 1);
      cell.value = v;
      cell.border = borderAll;
      cell.font = { name: 'Times New Roman', size: 9 };
      cell.fill = goldFill;
      if (i === 7) { cell.numFmt = numFmt; cell.alignment = { horizontal: 'right' }; }
    });
  });
  const pendingSumRow = 4 + d.pending.length;
  ['', '', '', '', '', '', 'Tổng chờ duyệt', d.pendingTotal, '', ''].forEach(function (v, i) {
    const cell = ws5.getCell(pendingSumRow, i + 1);
    cell.value = v;
    cell.border = borderAll;
    cell.font = { name: 'Times New Roman', size: 10, bold: true };
    cell.fill = totFill;
    if (i === 7) { cell.numFmt = numFmt; cell.alignment = { horizontal: 'right' }; }
  });
  ws5.columns = [{ width: 6 }, { width: 9 }, { width: 16 }, { width: 10 }, { width: 11 }, { width: 34 }, { width: 16 }, { width: 15 }, { width: 16 }, { width: 32 }];

  [ws2, ws3, ws4, ws5].filter(Boolean).forEach(function (ws) {
    ws.views.forEach(function (view) { view.showGridLines = false; });
    ws.pageSetup = Object.assign({}, ws.pageSetup, {
      orientation: 'landscape', paperSize: ws === ws2 ? 8 : 9,
      fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      printTitlesRow: ws === ws2 ? '1:4' : '1:3',
      margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.4, header: 0.15, footer: 0.2 }
    });
    ws.headerFooter.oddFooter = '&L' + d.project + ' | ' + d.fy + '&RTrang &P / &N';
    ws.getRow(1).height = 22;
    if (ws.getRow(2)) ws.getRow(2).height = 18;
    const headerRow = ws === ws2 ? 4 : 3;
    ws.getRow(headerRow).height = 22;
    ws.getRow(headerRow).eachCell(function (cell) {
      if (ws !== ws5) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0F0F0' } };
      cell.font = { name: 'Times New Roman', size: 10, bold: true, color: { argb: ws === ws5 ? 'FFFFFFFF' : 'FF000000' } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
    });
    ws.eachRow(function (row, ri) {
      if (ri <= headerRow) return;
      let lines = 1;
      row.eachCell(function (cell, ci) {
        if (cell.isMerged && cell.master !== cell) return;
        const numeric = typeof cell.value === 'number';
        const colW = ws.getColumn(ci).width || 12;
        cell.alignment = Object.assign({}, cell.alignment, {
          vertical: 'middle',
          wrapText: !numeric,
          horizontal: numeric ? 'right' : (cell.alignment && cell.alignment.horizontal) || 'left'
        });
        if (!numeric && !cell.isMerged) {
          const text = String(cell.value || '');
          lines = Math.max(lines, Math.min(3, Math.ceil(text.length / Math.max(12, colW * 1.15))));
        }
      });
      row.height = lines <= 1 ? 18 : Math.min(36, 12 + lines * 12);
    });
  });

  // ===== Sheet Doanh thu (khi phạm vi có doanh thu) =====
  const revenueRows = (d.detailRows || []).filter(function (row) { return isRevenueL1(row.l1); });
  if ((d.side === 'revenue' || d.side === 'both') && revenueRows.length) {
    const wsRev = wb.addWorksheet('Doanh thu', { views: [{ state: 'frozen', ySplit: 4 }] });
    const hRev = ['STT', 'Năm TC', 'Dự án', 'Nhóm L2', 'Mã mẹ', 'Tên mã mẹ', 'Mã con', 'Hạng mục', 'Mã FAST', 'Loại', 'Chi tiết loại', 'Kết chuyển']
      .concat([1,2,3,4,5,6,7,8,9,10,11,12].map(function (m) { return 'T' + m; }))
      .concat(['Cả năm', 'Tổng', 'Trạng thái', 'Người lập', 'Người duyệt', 'Ghi chú']);
    wsRev.mergeCells(1, 1, 1, hRev.length);
    wsRev.getCell(1, 1).value = 'PHỤ LỤC DOANH THU — Năm TC ' + d.fy + ' — ' + d.project;
    wsRev.getCell(1, 1).font = titleFont;
    applyHeaderRow(wsRev, 4, hRev);
    let rRev = 5;
    revenueRows.forEach(function (row, idx) {
      const values = [
        idx + 1, Number(d.fy) || d.fy, row.project, row.l2,
        row.parentCode, row.parentName, row.code, row.name, row.fast,
        row.type, row.typeDetail, row.carry
      ].concat(row.months.map(function (m) { return Number(m) || 0; })).concat([
        row.annual, row.total, row.status, row.requestedBy, row.approvedBy, row.notes
      ]);
      values.forEach(function (v, i) {
        const cell = wsRev.getCell(rRev, i + 1);
        cell.value = v;
        cell.border = borderAll;
        cell.font = { name: 'Times New Roman', size: 9 };
        if (idx % 2) cell.fill = altFill;
        if (i >= 12 && i <= 26 && typeof v === 'number') {
          cell.numFmt = numFmt;
          cell.alignment = { horizontal: 'right', vertical: 'middle' };
        }
      });
      rRev++;
    });
    wsRev.columns = [
      { width: 5.5 }, { width: 8 }, { width: 14 }, { width: 18 },
      { width: 10 }, { width: 32 }, { width: 10 }, { width: 36 }, { width: 10 },
      { width: 12 }, { width: 14 }, { width: 12 },
      { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 },
      { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 }, { width: 12 },
      { width: 13 }, { width: 13 }, { width: 12 }, { width: 14 }, { width: 14 }, { width: 28 }
    ];
  }

  const projSlug = String(d.project).replace(/[^\wÀ-ỹ]+/gi, '').slice(0, 18) || 'ALL';
  await excelDownloadWorkbook(wb, 'ToTrinh_NganSach_' + d.fy + '_' + projSlug + '.xlsx');
  runGas('recordBudgetMinutes', currentUser, {
    docNo: hubOpts.docNo || '', project: d.project, year: d.fy,
    total: d.grandBudget, codes: d.codeCount, kind: 'to_trinh_excel', scope: hubOpts.scope || 'year'
  }).catch(function () {});
  showToast('Đã xuất Excel tờ trình ngân sách' + ((d.side === 'revenue' || d.side === 'both') ? ' (có sheet Doanh thu)' : ''), 'success');
  });
}

async function exportActualsReport() {
  const fa = getFilteredActuals();
  if (!fa.length) { showToast('Không có yêu cầu chi tiêu để xuất trong năm và dự án đã chọn.', 'error'); return; }
  await withExcelExport('Đang xuất yêu cầu chi tiêu...', async () => {
  const planMap = new Map();
  plansData.forEach(p => {
    if (!p.Code) return;
    const key = normProject(p.Project) + '|' + p.Code;
    if (!planMap.has(key)) planMap.set(key, p);
  });
  const rows = fa.map(a => {
    const key = normProject(a.Project) + '|' + a.Code;
    const p = planMap.get(key) || findPlanForActual(a, plansData) || {};
    const status = a.Status === 'Approved' ? 'Đã duyệt' : a.Status === 'Pending' ? 'Chờ duyệt' : a.Status === 'Rejected' ? 'Bị trả lại' : a.Status || '—';
    const overspendType = a.OverspendType === 'freeze_year' ? 'Đóng ngân sách tháng' : a.OverspendType === 'over_year' ? 'Vượt ngân sách năm' : a.OverspendType ? 'Giải trình khác' : '';
    return [
      a.FiscalYear || currentFiscalYear, normProject(a.Project), a.ActualID, a.Date, (p.ParentCode || hubParentCode(a.Code) || ''), a.Code,
      p.FastCode || '', p.Name || '', Number(a.Amount) || 0,
      overspendType, a.OverspendReason || '', a.Description || '',
      a.RequestedBy || '', a.ReviewedBy || a.ApprovedBy || '', status, a.Note || ''
    ];
  });
  const wb = buildTableReportWorkbook({
    sheets: [{
      name: 'Yêu cầu chi tiêu',
      title: 'DANH SÁCH YÊU CẦU CHI TIÊU — Năm tài chính ' + currentFiscalYear,
      subtitle: 'Dự án: ' + (currentProjectFilter || 'Tất cả dự án') + ' · ' + fa.length + ' yêu cầu · Ngày xuất: ' + new Date().toLocaleDateString('vi-VN'),
      headers: ['Năm TC', 'Dự án', 'Mã yêu cầu', 'Tháng NS', 'Mã mẹ', 'Mã NS', 'Mã FAST', 'Hạng mục', 'Số tiền', 'Loại giải trình', 'Lý do giải trình', 'Mô tả', 'Người tạo', 'Người duyệt', 'Trạng thái', 'Ghi chú'],
      rows: rows,
      numCols: [9],
      columnWidths: [10, 18, 16, 14, 10, 12, 14, 32, 18, 18, 36, 36, 18, 18, 14, 28]
    }]
  });
  await excelDownloadWorkbook(wb, 'Yeu_Cau_Chi_Tieu_' + currentFiscalYear + '.xlsx');
  showToast('Đã xuất báo cáo Excel', 'success');
  });
}

async function exportVarianceReport() {
  const items = getVarianceItemsForView();
  if (!items.length) { showToast('Không có dòng khớp bộ lọc để xuất.', 'error'); return; }
  await withExcelExport('Đang xuất phân tích chênh lệch...', async () => {
    const spendKnown = hubSpendKnown();
    const statusLabel = document.getElementById('variance-status-filter')?.selectedOptions?.[0]?.textContent || 'Đã duyệt';
    const rows = items.map(it => {
      let evalLabel = spendKnown ? 'Trong ngưỡng' : 'Chưa nhập chi tiêu';
      if (spendKnown && it.pct > 100) evalLabel = 'Vượt ngân sách';
      else if (spendKnown && it.pct > 80) evalLabel = 'Cần theo dõi';
      return {
        values: [
          it.project || currentProjectFilter || 'Nhiều dự án', varianceGroupMode === 'fast' ? '' : it.code, it.fastCode || '', it.name || '',
          it.allocation || (varianceGroupMode === 'fast' ? 'Tổng hợp' : ''), it.l1 || '',
          varianceGroupMode === 'fast' ? statusLabel : (it.status === 'Pending' ? 'Chờ duyệt' : 'Đã duyệt'),
          it.budget, it.prior, it.prior > 0 ? (it.yoyPct > 0 ? '+' : '') + it.yoyPct.toFixed(1) + '%' : '—',
          spendKnown ? it.spent : 'chưa có', spendKnown ? it.variance : 'chưa có', spendKnown ? it.pct.toFixed(1) + '%' : 'chưa có', evalLabel
        ]
      };
    });
    const scopeLabel = varianceL1Scope === 'revenue' ? 'Doanh thu' : varianceL1Scope === 'expense' ? 'Chi phí' : 'Tất cả';
    const wb = buildVarianceExcelWorkbook({
      fy: currentFiscalYear, rows: rows,
      subtitle: 'Trạng thái: ' + statusLabel + ' · Phân loại: ' + scopeLabel + ' · ' + (varianceGroupMode === 'fast' ? 'Theo mã kế toán' : 'Theo mã ngân sách')
    });
    await excelDownloadWorkbook(wb, 'Phan_Tich_Chenh_Lech_' + currentFiscalYear + '.xlsx');
    showToast('Đã xuất báo cáo Excel', 'success');
  });
}

async function exportMultiYearVariance() {
  showLoading('Đang xuất báo cáo đa FY...');
  try {
    await ensureExcelJS();
    const years = [];
    document.querySelectorAll('#fiscal-year-select option').forEach(o => years.push(Number(o.value)));
    const sheets = [];
    for (const fy of years.sort((a, b) => a - b)) {
      const plans = plansData.filter(p =>
        matchesDebtViewerProject(p.Project) &&
        (!currentProjectFilter || sameProjectName(p.Project, currentProjectFilter)) &&
        normalizeFiscalYear(p.FiscalYear) === fy &&
        p.Status === 'Approved' && (Number(p.TotalBudget) || 0) > 0
      );
      const acts = actualsData.filter(a => matchesDebtViewerProject(a.Project) && (!currentProjectFilter || sameProjectName(a.Project, currentProjectFilter)) && a.Status === 'Approved' && (
        normalizeFiscalYear(a.FiscalYear) === fy ||
        (!normalizeFiscalYear(a.FiscalYear) && String(a.Date || '').startsWith(String(fy)))
      ));
      const sm = buildPlanSpendMap(acts);
      const spendKnown = acts.length > 0;
      const rows = plans.map(p => {
        const spent = getSpentForPlan(p, sm);
        const v = (Number(p.TotalBudget) || 0) - spent;
        const pct = p.TotalBudget ? (spent / p.TotalBudget * 100) : 0;
        return [
          normProject(p.Project), p.Code, p.FastCode || '', p.Name || '', getPlanAllocationLabel(p),
          p.TotalBudget, spendKnown ? spent : 'chưa có', spendKnown ? v : 'chưa có', spendKnown ? Math.round(pct * 10) / 10 : 'chưa có'
        ];
      });
      sheets.push({
        name: 'FY' + fy,
        title: 'PHÂN TÍCH CHÊNH LỆCH — Năm TC ' + fy,
        subtitle: 'Nguồn: sổ Hub' + (currentProjectFilter ? (' của ' + currentProjectFilter) : '') + ', năm TC ' + fy + (acts.length ? '. Đã chi là phiếu đã duyệt.' : '. Sổ chi chưa có phiếu duyệt.') + ' Xuất ' + new Date().toLocaleDateString('vi-VN'),
        headers: ['Dự án', 'Mã NS', 'Mã FAST', 'Hạng mục', 'Kiểu phân bổ', 'Ngân sách', 'Thực chi', 'Chênh lệch', '% sử dụng'],
        rows: rows,
        numCols: [6, 7, 8],
        columnWidths: [16, 12, 12, 32, 14, 14, 14, 14, 10]
      });
    }
    const wb = buildTableReportWorkbook({ sheets });
    await excelDownloadWorkbook(wb, 'Phan_Tich_DaFY.xlsx');
    showToast('Đã xuất báo cáo đa FY', 'success');
  } catch (e) {
    showToast('Lỗi xuất đa FY: ' + e.message, 'error');
  } finally {
    hideLoading();
  }
}

async function exportFastReconciliation() {
  await withExcelExport('Đang xuất đối chiếu FAST...', async () => {
  const ap = getFyScopedPlans().filter(p => p.Status === 'Approved');
  const aa = getFyScopedActuals().filter(a => a.Status === 'Approved');
  const byFast = {};

  const resolveFast = (code) => {
    const cat = catalogData.find(c => (c.CatalogCode || c.Code) === code);
    const plan = ap.find(p => p.Code === code) || {};
    return (cat && cat.FastCode) || plan.FastCode || code || '(blank)';
  };

  ap.forEach(p => {
    const fast = resolveFast(p.Code);
    if (!byFast[fast]) byFast[fast] = { fast, names: new Set(), codes: new Set(), budget: 0, actual: 0 };
    byFast[fast].budget += Number(p.TotalBudget) || 0;
    byFast[fast].codes.add(p.Code);
    if (p.Name) byFast[fast].names.add(p.Name);
  });
  aa.forEach(a => {
    const fast = resolveFast(a.Code);
    if (!byFast[fast]) byFast[fast] = { fast, names: new Set(), codes: new Set(), budget: 0, actual: 0 };
    byFast[fast].actual += Number(a.Amount) || 0;
    byFast[fast].codes.add(a.Code);
  });

  const rows = Object.values(byFast).sort((a, b) => String(a.fast).localeCompare(String(b.fast)));
  const dataRows = rows.map(r => {
    const variance = r.budget - r.actual;
    const pct = r.budget ? (r.actual / r.budget * 100) : 0;
    return [
      r.fast,
      Array.from(r.codes).join(', '),
      Array.from(r.names).slice(0, 3).join('; '),
      r.budget,
      r.actual,
      variance,
      Math.round(pct * 10) / 10
    ];
  });
  const totalBudget = rows.reduce((s, r) => s + r.budget, 0);
  const totalActual = rows.reduce((s, r) => s + r.actual, 0);
  dataRows.push(['TỔNG', '', '', totalBudget, totalActual, totalBudget - totalActual, '']);

  const wb = buildTableReportWorkbook({
    sheets: [{
      name: 'Đối chiếu FAST',
      title: 'ĐỐI CHIẾU MÃ KẾ TOÁN — Năm TC ' + currentFiscalYear,
      subtitle: 'Báo cáo đối chiếu ngân sách duyệt và thực chi cho kế toán · ' + new Date().toLocaleDateString('vi-VN'),
      headers: ['Mã kế toán', 'Các mã NS', 'Hạng mục', 'Ngân sách duyệt', 'Thực chi lũy kế', 'Chênh lệch', '% sử dụng'],
      rows: dataRows,
      numCols: [4, 5, 6, 7],
      columnWidths: [14, 28, 36, 16, 16, 14, 10]
    }]
  });
  await excelDownloadWorkbook(wb, 'Doi_Chieu_FAST_' + currentFiscalYear + '.xlsx');
  showToast('Đã xuất đối chiếu FAST', 'success');
  });
}

async function exportDashboardPDF() {
  try {
    await ensureHtml2pdf();
    html2pdf().set({margin:0.4,filename:'Tong_Quan_Ngan_Sach.pdf',image:{type:'jpeg',quality:0.98},html2canvas:{scale:2},jsPDF:{unit:'in',format:'a4',orientation:'landscape'}}).from(document.getElementById('tab-dashboard')).save();
  } catch (e) {
    showToast('Không tải được thư viện PDF', 'error');
  }
}

