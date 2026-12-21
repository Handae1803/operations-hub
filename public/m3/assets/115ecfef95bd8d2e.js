
// Explicit code-to-line mapping, editable separately for each project.
const OPS_DEFAULT_CODES = {
  8:['RM.*'],9:['RO4.O'],10:['RO1','RO11','RO12','RO16','RO17','RO18','RO19','RO20'],
  13:['EMH1'],14:['EMH2','EMH3','EMH4','EMH5','EMH6','EMH7','EMH8','EMH9'],
  15:['EMA1','EMA2','EMA3','EMA4','EMA5','EMA6','EMA7','EMA8','EMA9','EMA10','EMA12','EMA14','EMA15','EMA16','EMA17'],
  16:['EMA11','EMB1','EMB2','EMB3','EMB4'],17:['ESI1','ESI2','ESI4'],18:['ESC2'],19:['ESC1','ESC3','ESC4','ESC5','ESC6','ESC7','ESC8'],
  21:['EEW.C','EEW.AA','EEW.T','EEW.O','EEW.M','EEW.R','EEW.S','EEW.P'],
  22:['EEE.C','EEE.AA','EEE.T','EEE.O','EEE.M','EEE.R','EEE.S','EEE.P','EEE.F1','EEE.F2','EE#'],23:['EED.*'],
  25:['ESS1','ESS2','ESS3'],26:['ESS4','ESS5','ESS6','ESS7','ESS8'],27:['ESM8','ESM9'],28:['ESS18','ESS19'],
  29:['ESS9','ESS10','ESS11'],30:['ESS12','ESS13','ESS14'],31:['ESS15','ESS16','ESS17'],32:['ESS23','ESS24','ESM4','ESM6'],
  33:['ESM2','ESM10','ESM11','ESM13','ESM16'],34:['ESM3'],35:['ESM5'],36:['ESM12'],37:['ESM17'],38:['ERCS1'],40:['EMO1','EMO2'],41:['QHT']
};
function opsEffectiveMapping(saved) {
  const mapping=JSON.parse(JSON.stringify(saved||OPS_DEFAULT_CODES));
  [[22,'EE#'],[32,'ESS24'],[38,'ERCS1']].forEach(([target,code])=>{
    const assigned=Object.values(mapping).some(patterns=>Array.isArray(patterns)&&patterns.some(p=>opsCodeMatches(code,p)));
    if(!assigned){if(!Array.isArray(mapping[target]))mapping[target]=[];mapping[target].push(code);}
  });
  return mapping;
}
const OPS_SOURCE_ROWS = {8:13,9:14,10:15,13:19,14:20,15:21,16:22,17:23,18:24,19:25,21:27,22:28,23:29,25:31,26:32,27:33,28:34,29:35,30:36,31:37,32:38,33:39,34:40,35:41,36:42,37:43,38:44,40:46,41:47};
function opsColumn(n) { let s=''; for (;n;n=Math.floor((n-1)/26)) s=String.fromCharCode(65+(n-1)%26)+s; return s; }
function opsAddress(a) { const m=/^([A-Z]+)(\d+)$/.exec(a); return {r:+m[2],c:Array.from(m[1]).reduce((n,x)=>n*26+x.charCodeAt(0)-64,0)}; }
function opsMonth(raw) {
  const s=String(raw || '').trim(); let m;
  if ((m=/^(20\d{2})[-/]?(0[1-9]|1[0-2])(?:\D|$)/.exec(s))) return {year:+m[1],month:+m[2]};
  if ((m=/^(\d{1,2})[/-](20\d{2})$/.exec(s))) return {year:+m[2],month:+m[1]};
  return null;
}
function opsCodeMatches(code, pattern) { code=String(code||'').toUpperCase(); pattern=String(pattern||'').trim().toUpperCase(); return pattern.endsWith('*') ? code.startsWith(pattern.slice(0,-1)) : code===pattern; }
function opsFinite(v) { return v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v)); }
function opsFeeKey(v) { return String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/Đ/g,'D').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); }
function opsDefaultRevenueRow(label) {
  const x=opsFeeKey(label);
  if(/quan ly|management|van hanh/.test(x))return 8;
  if(/dien|khai thac|mat bang|thue|xe|parking|common/.test(x))return 9;
  return 10;
}
function opsYtdCount() {
  const y = Number(currentFiscalYear);
  const stamp = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit' }).format(new Date());
  const cy = Number(stamp.slice(0, 4));
  const cm = Number(stamp.slice(5, 7));
  if (!Number.isInteger(cm)) return 12;
  if (y < cy) return 12;
  if (y > cy) return 1;
  return Math.min(12, Math.max(1, cm));
}
function opsPeriod(config) {
  const mode=String(config.periodMode||'ytd');
  const start=mode==='year'||mode==='ytd'?1:mode==='quarter'?1+3*(Number(config.quarter||1)-1):Number(config.startMonth||1);
  const count=mode==='year'?12:mode==='quarter'?3:mode==='ytd'?opsYtdCount():8;
  if(!Number.isInteger(start)||start<1||start+count-1>12||
     (mode==='quarter'&&![1,4,7,10].includes(start))||
     !['eight','quarter','year','ytd'].includes(mode))throw Error('Invalid report period');
  return {mode,start,count,end:start+count-1};
}
function opsSetPeriod(mode) {
  const cfg = opsReadConfig();
  cfg.periodMode = mode;
  if (mode === 'quarter') {
    const month = opsYtdCount();
    cfg.quarter = month <= 3 ? 1 : month <= 6 ? 2 : month <= 9 ? 3 : 4;
  }
  opsSaveConfig(cfg);
  opsRenderShell();
}
function opsPaintMappingBoard() {
  const summary = document.getElementById('ops-map-summary');
  const table = document.getElementById('ops-map-table');
  if (!summary || !table) return;
  const mapping = opsEffectiveMapping(opsReadConfig().mapping);
  const source = OPERATIONS_TEMPLATE.sheets.find(function (s) { return s.name === 'BC_ThuChi'; });
  const lineName = function (r) { return String((source.cells['B' + r] || {}).v || '').split(String.fromCharCode(10))[0]; };
  const seen = {};
  const rows = [];
  (plansData || []).forEach(function (p) {
    if (p.Status !== 'Approved') return;
    if (currentProjectFilter && !sameProjectName(p.Project, currentProjectFilter)) return;
    if (String(normalizeFiscalYear(p.FiscalYear)) !== String(currentFiscalYear)) return;
    const code = String(p.Code || '').trim();
    if (!code || seen[code]) return;
    seen[code] = true;
    const hits = Object.keys(mapping).filter(function (r) { return (mapping[r] || []).some(function (pat) { return opsCodeMatches(code, pat); }); });
    rows.push({ code: code, line: hits.map(function (r) { return r + '. ' + lineName(r); }).join('; ') });
  });
  rows.sort(function (a, b) { return a.code.localeCompare(b.code, 'vi'); });
  const missing = rows.filter(function (r) { return !r.line; }).length;
  summary.textContent = rows.length ? ('Mã nội bộ: ' + rows.length + ' mã, ' + missing + ' chưa gắn. Bấm để xem.') : 'Mã nội bộ: chưa có mã đã duyệt của năm này.';
  table.innerHTML = rows.length ? '<table class="ops-map-table"><thead><tr><th>Mã</th><th>Dòng báo cáo</th><th>Gắn</th></tr></thead><tbody>' + rows.map(function (r) { return '<tr><td>' + esc(r.code) + '</td><td>' + esc(r.line || 'chưa gắn') + '</td><td>' + (r.line ? 'đã gắn' : 'chưa gắn') + '</td></tr>'; }).join('') + '</tbody></table>' : '';
}
function opsAdaptPeriodSheets(model,count) {
  if(count===8)return;
  const delta=count-8,byName=Object.fromEntries(model.map(s=>[s.name,s]));
  const b=byName.BC_ThuChi,original=b.cells,shifted={};
  Object.entries(original).forEach(([a,v])=>{
    const p=opsAddress(a);
    if(p.c>=5&&p.c<=12&&p.c>4+count)return;
    const c=p.c>=13?p.c+delta:p.c;
    shifted[opsColumn(c)+p.r]=v;
  });
  if(count>8)for(let c=13;c<=4+count;c++)for(let r=1;r<=b.rows;r++){
    const sample=original['L'+r];if(sample)shifted[opsColumn(c)+r]={...sample,v:null};
  }
  b.cells=shifted;b.cols+=delta;
  const widths={};Object.entries(b.widths).forEach(([col,width])=>{const c=opsAddress(col+'1').c;if(c>=5&&c<=12&&c>4+count)return;widths[opsColumn(c>=13?c+delta:c)]=width;});
  if(count>8)for(let c=13;c<=4+count;c++)widths[opsColumn(c)]=b.widths.L;
  b.widths=widths;
  b.merges=b.merges.map(range=>{
    const [aa,bb]=range.split(':'),a=opsAddress(aa),z=opsAddress(bb);
    const map=(p,edge)=>opsColumn(p.c>=13?p.c+delta:(p.c>=5&&p.c<=12&&edge==='end'&&p.c===12?4+count:p.c))+p.r;
    return map(a,'start')+':'+map(z,'end');
  });
  [['CongNo',7,15],['QuyCamKetHoanTra',8,16]].forEach(([name,first,after])=>{
    const sh=byName[name],old=sh.cells,next={};
    Object.entries(old).forEach(([a,v])=>{const p=opsAddress(a);if(p.r>=first&&p.r<after&&p.r>=first+count)return;next[opsColumn(p.c)+(p.r>=after?p.r+delta:p.r)]=v;});
    if(count>8)for(let r=first+8;r<first+count;r++)for(let c=1;c<=sh.cols;c++){
      const sample=old[opsColumn(c)+(after-1)];if(sample)next[opsColumn(c)+r]={...sample,v:null};
    }
    sh.cells=next;sh.rows+=delta;
    sh.merges=sh.merges.map(range=>range.replace(/([A-Z]+)(\d+)/g,(_,c,r)=>c+(+r>=after?+r+delta:r)));
    const heights={};Object.entries(sh.heights).forEach(([r,h])=>{if(+r>=first&&+r<after&&+r>=first+count)return;heights[+r>=after?+r+delta:r]=h;});
    if(count>8)for(let r=first+8;r<first+count;r++)heights[r]=sh.heights[after-1]||20;
    sh.heights=heights;sh.hiddenRows=sh.hiddenRows.map(r=>r>=after?r+delta:r).filter(r=>r<first||r>=first+count);
  });
}
function opsBuildModel(template, data, config) {
  const model=JSON.parse(JSON.stringify(template.sheets));
  const p=opsPeriod(config),start=p.start,end=p.end,count=p.count,delta=count-8;
  opsAdaptPeriodSheets(model,count);
  const sheets=Object.fromEntries(model.map(s=>[s.name,s]));
  const issues=[];
  const project=data.project, year=+data.year;
  const bcTotal=opsColumn(5+count),bcAvg=opsColumn(6+count),bcBudget=opsColumn(7+count),bcDiff=opsColumn(8+count),bcRate=opsColumn(9+count),bcNotes=opsColumn(10+count);
  const debtTotal=7+count,fundTotal=8+count,dr=r=>r>=15?r+delta:r,fr=r=>r>=16?r+delta:r;
  const fmtMonth=m=>String(m).padStart(2,'0')+'/'+year;
  const lastDay=new Date(Date.UTC(year,end,0)).getUTCDate();
  const period=fmtMonth(start)+' – '+fmtMonth(end);
  // Keep layout, never keep sample numbers, formula caches, residents or factual assertions.
  model.forEach(s=>Object.values(s.cells).forEach(c=>{
    if (typeof c.v==='string') c.v=c.v.replace(/\{PROJECT_UPPER\}/g,project.toUpperCase()).replace(/\{PROJECT\}/g,project).replace(/\{YEAR\}/g,String(year)).replace(/01\/01 ĐẾN 31\/08\/\d{4}/g,'01/'+String(start).padStart(2,'0')+'/'+year+' ĐẾN '+String(lastDay).padStart(2,'0')+'/'+String(end).padStart(2,'0')+'/'+year).replace(/1 JANUARY TO 31 AUGUST \d{4}/g,'1 '+['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'][start-1]+' TO '+lastDay+' '+['JANUARY','FEBRUARY','MARCH','APRIL','MAY','JUNE','JULY','AUGUST','SEPTEMBER','OCTOBER','NOVEMBER','DECEMBER'][end-1]+' '+year);
    if (typeof c.v==='string' && c.v.startsWith('=')) c.v=null;
  }));
  function put(sh,a,v,f) { const s=sheets[sh],p=opsAddress(a),inherited=sh==='Nguon_CongNo'?s.cells[opsColumn(p.c)+'6']:null,base=s.cells[a] || {s:inherited?inherited.s:0,fmt:inherited?inherited.fmt:'#,##0'}; s.cells[a]=Object.assign(base, {v:v===undefined?null:v,f:f||(v==null && /0/.test(base.fmt)?'NA()':null)}); s.rows=Math.max(s.rows,p.r); }
  function get(sh,a) { return (sheets[sh].cells[a] || {}).v; }
  function calc(sh,a,refs,fn,formula) { const vs=refs.map(x=>{const p=x.split('!');return get(p.length>1?p[0]:sh,p[p.length-1]);}); put(sh,a,vs.every(opsFinite)?fn(vs.map(Number)):null,formula); }
  function sum(sh,a,refs) { calc(sh,a,refs,v=>v.reduce((x,y)=>x+y,0),refs.join('+')); }
  function link(sh,a,other,b) { put(sh,a,get(other,b),other+'!'+b); }
  function ratio(sh,a,num,den) { const n=get(sh,num),d=get(sh,den);put(sh,a,opsFinite(n)&&opsFinite(d)&&+d!==0?+n/+d:null,'IF('+den+'=0,"",'+num+'/'+den+')'); }
  const b='BC_ThuChi',d='CongNo',f='QuyCamKetHoanTra',t='TongHop',src='Nguon_SH2026',ds='Nguon_CongNo';
  // Source sheet is a fresh projection; it is never the original historical ledger.
  Object.keys(sheets[src].cells).forEach(a=>{if(opsAddress(a).r>=11)put(src,a,null);});
  Object.keys(sheets[ds].cells).forEach(a=>{if(opsAddress(a).r>=3)put(ds,a,null);});
  put(src,'A3','Nguồn: doanh thu ghi nhận từ PMS, ngân sách, chi tiêu đã duyệt và công nợ của '+project+'. Số liệu chưa VAT.\nSource: PMS recorded revenue, approved budget, approved expenditure and receivables for '+project+'. Excluding VAT.');
  put(ds,'A3','Công nợ theo kỳ phí, tại lần cập nhật dữ liệu hiện hành.\nReceivables by billing period, at the current source snapshot.');
  ['Căn hộ / Unit','Khối / Block','Còn phải thu / Outstanding','Trả trước / Prepayment','Ghi chú / Notes'].forEach((v,i)=>put(ds,opsColumn(i+1)+'5',v));
  const scoped=r=>String(r.Project||'').trim().toLowerCase()===project.toLowerCase() && +r.FiscalYear===year;
  const plans=(data.plans||[]).filter(r=>scoped(r)&&r.Status==='Approved');
  const actuals=(data.actuals||[]).filter(r=>scoped(r)&&r.Status==='Approved');
  if (!plans.length) issues.push({code:'NO_BUDGET'});
  if (!actuals.length) issues.push({code:'NO_ACTUALS'}); if (data.debtScope === 'overdue-only') issues.push({code:'OVERDUE_ONLY'});
  const mapping=opsEffectiveMapping(config.mapping);
  const hasEnergyReserve=plans.concat(actuals).some(r=>String(r.Code||'').toUpperCase()==='EE#');
  if(hasEnergyReserve)put(b,'B22','Điện công cộng và dự phòng phát sinh năng lượng\nPublic electricity and energy contingency');
  const hasGymService=plans.concat(actuals).some(r=>String(r.Code||'').toUpperCase()==='ESS24');
  if(hasGymService)put(b,'B32','Dịch vụ hồ bơi và nhân sự vận hành phòng Gym\nSwimming pool services and outsourced gym operations');
  const rowFor=code=>Object.keys(mapping).filter(r=>mapping[r].some(p=>opsCodeMatches(code,p)));
  const unmapped=new Set(),duplicates=new Set();
  plans.concat(actuals).forEach(r=>{const rows=rowFor(r.Code);if(!rows.length)unmapped.add(r.Code);if(rows.length>1)duplicates.add(r.Code);});
  if(unmapped.size)issues.push({code:'UNMAPPED',detail:Array.from(unmapped).join(', ')});
  if(duplicates.size)issues.push({code:'DUPLICATE_MAPPING',detail:Array.from(duplicates).join(', ')});
  const monthBudget=(p,m)=>{
    const monthValues=Array.from({length:12},(_,i)=>Number(p['T'+(i+1)])||0);
    if(String(p.BudgetType||'').toLowerCase()==='annually' && monthValues.every(v=>v===0)) {
      const annual=Number(p.AnnualTotal)||Number(p.TotalBudget)||0;
      const base=Math.trunc(annual/12);return m===12?annual-base*11:base;
    }
    return Number(p['T'+m])||0;
  };
  const actualMonth=a=>{if(+a.Month>=1 && +a.Month<=12)return +a.Month;const p=opsMonth(a.Date);return p?p.month:0;};
  actuals.filter(a=>!actualMonth(a)).forEach(a=>issues.push({code:'INVALID_MONTH',detail:a.ActualID||a.Code}));
  Object.keys(OPS_SOURCE_ROWS).forEach(r=>{
    const patterns=mapping[r]||[],sr=OPS_SOURCE_ROWS[r];
    const ps=plans.filter(p=>patterns.some(x=>opsCodeMatches(p.Code,x)));
    const acts=actuals.filter(a=>patterns.some(x=>opsCodeMatches(a.Code,x)));
    const budget=plans.length?Array.from({length:count},(_,i)=>ps.reduce((n,p)=>n+monthBudget(p,start+i),0)).reduce((a,b)=>a+b,0):null;
    put(b,bcBudget+r,budget);put(b,'D'+r,budget===null?null:budget/count,bcBudget+r+'/'+count);put(b,'C'+r,budget===null?null:budget/count,'D'+r);
    put(src,'D'+sr,String(get(b,'B'+r)||'').split('\n')[0]);put(src,'E'+sr,String(get(b,'B'+r)||'').split('\n').slice(1).join(' '));
    put(src,'F'+sr,budget===null?null:budget/count);put(src,'H'+sr,budget===null?null:budget/count);
    put(src,'C'+sr,patterns.join(', '));
    for(let i=0;i<count;i++) {
      const month=start+i,col=opsColumn(5+i);
      const amount=actuals.length?acts.filter(a=>actualMonth(a)===month).reduce((n,a)=>n+Number(a.Amount||0),0):null;
      put(src,opsColumn(8+month)+sr,amount);link(b,col+r,src,opsColumn(8+month)+sr);
    }
  });
  // Section A is revenue recorded by PMS for each billing period, classified into three lines.
  // Section B remains approved budget and expenditure; no revenue is inferred from plans.
  const monthly=Array.from({length:count},()=>({rec:0,col:0,rem:0,count:0,colKnown:true,remKnown:true,revenue:{8:0,9:0,10:0}})), apartments={};
  const revenueGroups={8:new Set(),9:new Set(),10:new Set()};
  let missingSplit=false,prepay=0;
  (data.debt||[]).forEach(r=>{
    const p=opsMonth(r.FeeMonth);if(!p || p.year!==year || p.month<start || p.month>end)return;
    let fees={};try{fees=typeof r.FeesJson==='object'?r.FeesJson:JSON.parse(r.FeesJson||'{}');}catch(e){}
    const entries=Object.entries(fees);
    if(!entries.length){missingSplit=true;return;}
    const x=monthly[p.month-start];x.count++;let rowRemaining=0;
    entries.forEach(([key,fee])=>{
      if(!fee||!opsFinite(fee.receivable)){missingSplit=true;return;}
      const label=String(fee.label||fee.group||key), normalized=opsFeeKey(key);
      const assignment=(config.feeMapping||{})[normalized];
      const row=assignment===undefined?opsDefaultRevenueRow(label):Number(assignment);
      if([8,9,10].includes(row)){x.revenue[row]+=+fee.receivable;revenueGroups[row].add(label);}
      x.rec+=+fee.receivable;
      if(opsFinite(fee.collected))x.col+=+fee.collected; else x.colKnown=false;
      if(opsFinite(fee.remaining)){x.rem+=Math.max(0,+fee.remaining);prepay+=Math.max(0,-fee.remaining);rowRemaining+=Math.max(0,+fee.remaining);} else x.remKnown=false;
    });
    const key=String(r.ApartmentCode||r.ApartmentName||'').trim();if(!key)return;
    if(!apartments[key])apartments[key]={unit:key,block:String(r.Block||''),rem:0};apartments[key].rem+=Math.max(0,rowRemaining);
  });
  if(missingSplit)issues.push({code:'MISSING_FEE_DETAIL'});
  const debtors=Object.values(apartments).filter(a=>a.rem>0).sort((a,b)=>b.rem-a.rem||a.unit.localeCompare(b.unit));
  const debtComplete=monthly.every(x=>x.count>0&&x.remKnown)&&!missingSplit;
  for(let i=0;i<count;i++){
    const x=monthly[i],col=opsColumn(5+i),month=start+i,known=x.count>0&&!missingSplit;
    if(!known)issues.push({code:'MISSING_DEBT_MONTH',detail:fmtMonth(month)}); if(known&&!x.colKnown)issues.push({code:'MISSING_COLLECTED',detail:fmtMonth(month)});
    // User confirmed all source amounts exclude VAT. No tax uplift or deduction.
    [8,9,10].forEach((r)=>{
      const sourceRow={8:13,9:14,10:15}[r];
      put(src,opsColumn(8+month)+sourceRow,known?x.revenue[r]:null);
      link(b,col+r,src,opsColumn(8+month)+sourceRow);
    });
    put(src,opsColumn(8+month)+'53',known?x.rec:null);put(src,opsColumn(8+month)+'54',known&&x.colKnown?x.col:null);
    link(b,col+'47',src,opsColumn(8+month)+'53');link(b,col+'48',src,opsColumn(8+month)+'54');
    ratio(b,col+'49',col+'48',col+'47');put(b,col+'50',known&&x.remKnown?x.rem:null);
    // Supplier liabilities and cash advances cannot be inferred from expense requests.
    [51,52,53,54].forEach(r=>put(b,col+r,null));
    put(b,col+'6','T'+fmtMonth(month)+'\n'+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][month-1]);
    put(src,opsColumn(8+month)+'10',month);
    put(d,'A'+(7+i),fmtMonth(month));put(f,'A'+(8+i),fmtMonth(month));
  }
  const groups={7:[8,9,10],12:[13,14,15,16,17,18,19],20:[21,22,23],24:[25,26,27,28,29,30,31,32,33,34,35,36,37,38],39:[40,41],11:[12,20,24,39]};
  // Dependency order matters: group 11 consumes the previously calculated groups.
  const calcCols=['C','D',...Array.from({length:count},(_,i)=>opsColumn(5+i)),bcBudget];
  [7,12,20,24,39,11].forEach(r=>calcCols.forEach(col=>sum(b,col+r,groups[r].map(n=>col+n))));
  calcCols.forEach(col=>{
    calc(b,col+'42',[col+'7',col+'11'],v=>v[0]-v[1],col+'7-'+col+'11');
    link(b,col+'43',b,col+'13');sum(b,col+'44',[col+'42',col+'43']);
  });
  for(let r=7;r<=44;r++){
    sum(b,bcTotal+r,Array.from({length:count},(_,i)=>opsColumn(5+i)+r));
    calc(b,bcAvg+r,[bcTotal+r],v=>v[0]/count,bcTotal+r+'/'+count);
    calc(b,bcDiff+r,[bcTotal+r,bcBudget+r],v=>v[0]-v[1],bcTotal+r+'-'+bcBudget+r);ratio(b,bcRate+r,bcTotal+r,bcBudget+r);
    put(b,bcNotes+r,null);
  }
  [8,9,10].forEach(r=>put(b,bcNotes+r,'PMS: '+(Array.from(revenueGroups[r]).join(', ')||'—')));
  if(hasEnergyReserve)put(b,bcNotes+'22','EE#: dự phòng phát sinh năng lượng / energy contingency');
  [47,48,50].forEach(r=>sum(b,bcTotal+r,Array.from({length:count},(_,i)=>opsColumn(5+i)+r)));ratio(b,bcTotal+'49',bcTotal+'48',bcTotal+'47');
  [51,52,53,54].forEach(r=>put(b,bcTotal+r,null));
  const bySourceGroup={12:7,17:11,18:12,26:20,30:24,45:39,48:42,49:7,50:11,51:42};
  Object.keys(bySourceGroup).forEach(sr=>{
    const r=bySourceGroup[sr];put(src,'D'+sr,get(b,'B'+r));link(src,'F'+sr,b,'C'+r);link(src,'H'+sr,b,'D'+r);
    for(let i=0;i<count;i++)link(src,opsColumn(8+start+i)+sr,b,opsColumn(5+i)+r);
  });
  Object.keys(OPS_SOURCE_ROWS).forEach(r=>{const sr=OPS_SOURCE_ROWS[r];link(src,'U'+sr,b,bcTotal+r);link(src,'V'+sr,b,bcAvg+r);});
  for(let i=0;i<count;i++){
    const r=7+i,col=opsColumn(5+i);link(d,'B'+r,b,col+'47');link(d,'C'+r,b,col+'48');ratio(d,'D'+r,'C'+r,'B'+r);link(d,'E'+r,b,col+'50');
    const bs=Array.from({length:i+1},(_,j)=>get(d,'B'+(7+j))),cs=Array.from({length:i+1},(_,j)=>get(d,'C'+(7+j)));
    put(d,'F'+r,bs.concat(cs).every(opsFinite)&&bs.reduce((a,b)=>a+b,0)!==0?cs.reduce((a,b)=>a+b,0)/bs.reduce((a,b)=>a+b,0):null,'IF(SUM(B7:B'+r+')=0,"",SUM(C7:C'+r+')/SUM(B7:B'+r+'))');
  }
  ['B','C','E'].forEach(col=>sum(d,col+debtTotal,Array.from({length:count},(_,i)=>col+(7+i))));ratio(d,'D'+debtTotal,'C'+debtTotal,'B'+debtTotal);link(d,'F'+debtTotal,d,'D'+debtTotal);
  const bands=[[0,1000000],[1000000,5000000],[5000000,10000000],[10000000,20000000],[20000000,Infinity]];
  bands.forEach((band,i)=>{const r=dr(19+i),rows=debtors.filter(a=>a.rem>=band[0]&&a.rem<band[1]);put(d,'B'+r,debtComplete?rows.length:null);put(d,'C'+r,debtComplete?rows.reduce((n,a)=>n+a.rem,0):null);});
  sum(d,'B'+dr(24),[19,20,21,22,23].map(r=>'B'+dr(r)));sum(d,'C'+dr(24),[19,20,21,22,23].map(r=>'C'+dr(r)));for(let r=19;r<=24;r++)ratio(d,'D'+dr(r),'C'+dr(r),'C'+dr(24));
  // Block identifiers are sourced; never carry Maple Court blocks into another project.
  const blocks=Array.from(new Set(debtors.map(a=>a.block).filter(Boolean)));
  [25,26].forEach((old,i)=>{const r=dr(old);put(d,'A'+r,blocks[i]?'Khối / Block '+blocks[i]:'Khối / Block —');const rows=debtors.filter(a=>a.block===blocks[i]);put(d,'B'+r,blocks[i]&&debtComplete?rows.length:null);put(d,'C'+r,blocks[i]&&debtComplete?rows.reduce((n,a)=>n+a.rem,0):null);});
  put(d,'C'+dr(27),debtComplete?prepay:null);
  const large=debtors.filter(a=>a.rem>=10000000);
  for(let i=0;i<16;i++) {const r=dr(31+i),a=large[i];put(d,'A'+r,a?i+1:null);put(d,'B'+r,a?a.unit:null);put(d,'C'+r,a?a.rem:null);if(a)ratio(d,'D'+r,'C'+r,'C'+dr(24));}
  put(d,'C'+dr(47),debtComplete?large.reduce((n,a)=>n+a.rem,0):null);ratio(d,'D'+dr(47),'C'+dr(47),'C'+dr(24));
  // All units are retained in the source, even when the fixed 16-row summary is full.
  if(large.length>16)put(d,'B'+dr(47),'Tổng '+large.length+' căn; chi tiết tại Nguon_CongNo\nAll '+large.length+' units; see Nguon_CongNo');
  debtors.forEach((a,i)=>{put(ds,'A'+(6+i),a.unit);put(ds,'B'+(6+i),a.block);put(ds,'C'+(6+i),a.rem);});
  // The app has budgets and approved spending, not an accrual ledger. Name these precisely.
  put(f,'B7','Ngân sách quỹ chưa VAT\nFund budget excl. VAT');put(f,'C7','Ngân sách phân bổ\nAllocated budget');
  put(f,'G7','Chi đã duyệt chưa VAT\nApproved expenditure excl. VAT');put(f,'H7','Chi đã thực hiện, chờ hạch toán\nSpent, booking pending');
  put(f,'I7','Ngân sách còn lại\nRemaining budget');
  for(let i=0;i<count;i++){
    const r=8+i,month=start+i,ps=plans.filter(p=>opsCodeMatches(p.Code,'QHT')),as=actuals.filter(a=>opsCodeMatches(a.Code,'QHT')&&actualMonth(a)===month);
    put(f,'B'+r,plans.length?ps.reduce((n,p)=>n+monthBudget(p,month),0):null);link(f,'C'+r,f,'B'+r);link(f,'D'+r,d,'D'+(7+i));
    put(f,'E'+r,null);put(f,'F'+r,null);put(f,'G'+r,actuals.length?as.reduce((n,a)=>n+Number(a.Amount||0),0):null);put(f,'H'+r,null);
    const vals=Array.from({length:i+1},(_,j)=>[get(f,'C'+(8+j)),get(f,'G'+(8+j))]).flat();
    put(f,'I'+r,vals.every(opsFinite)?vals.reduce((n,v,j)=>n+(j%2?-v:v),0):null,'SUM(C8:C'+r+')-SUM(G8:G'+r+')');
  }
  ['B','C','G'].forEach(col=>sum(f,col+fundTotal,Array.from({length:count},(_,i)=>col+(8+i))));link(f,'D'+fundTotal,d,'D'+debtTotal);link(f,'I'+fundTotal,f,'I'+(fundTotal-1));
  ['C5','E5','G5','E'+fundTotal,'F'+fundTotal,'H'+fundTotal,'I'+fr(19)].forEach(a=>put(f,a,null));
  put(f,'A4','Đơn vị tính: VND, chưa VAT. Ngân sách và chi đã duyệt của quỹ hoàn trả.\nUnit: VND, excl. VAT. Reimbursement-fund budget and approved expenditure.');
  put(f,'A'+fr(18),'Chưa có dữ liệu kế toán về trích quỹ, thanh toán và chi chờ hạch toán. Không suy ra các khoản này từ trạng thái duyệt.\nAccruals, payments and spent-but-unbooked amounts are unavailable. Approval status is not payment evidence.');
  put(f,'A'+fr(19),'Số dư sổ kế toán\nLedger balance');put(f,'A'+fr(20),'Cơ chế điều chỉnh PL3 chỉ áp dụng khi có điều khoản riêng của dự án.\nApp. 3 adjustment requires the project-specific contractual terms.');
  const summaryLinks={7:bcTotal+'7',8:bcTotal+'11',9:bcTotal+'42',14:bcBudget+'42',15:bcDiff+'7',25:bcTotal+'43',30:bcTotal+'47',31:bcTotal+'48',32:bcTotal+'49',33:bcTotal+'50'};
  Object.keys(summaryLinks).forEach(r=>link(t,'C'+r,b,summaryLinks[r]));
  calc(t,'C10',['C9'],v=>v[0]/count,'C9/'+count);sum(t,'C11',[b+'!'+bcTotal+'40',b+'!'+bcTotal+'41']);
  calc(t,'C16',[b+'!'+bcDiff+'14'],v=>-v[0],'-'+b+'!'+bcDiff+'14');calc(t,'C17',[b+'!'+bcDiff+'12',b+'!'+bcDiff+'14'],v=>-(v[0]-v[1]),'-('+b+'!'+bcDiff+'12-'+b+'!'+bcDiff+'14)');
  [18,19,20].forEach((r,i)=>calc(t,'C'+r,[b+'!'+bcDiff+[20,24,39][i]],v=>-v[0],'-'+b+'!'+bcDiff+[20,24,39][i]));sum(t,'C21',['C14','C15','C16','C17','C18','C19','C20']);
  calc(t,'C24',['C9'],v=>Math.max(0,-v[0]),'MAX(0,-C9)');calc(t,'C26',['C24','C25'],v=>Math.max(0,v[0]-v[1]),'MAX(0,C24-C25)');link(t,'C27',t,'C24');link(t,'C34',d,'B'+dr(24));
  link(t,'C40',f,'C'+fundTotal);link(t,'C41',f,'G'+fundTotal);link(t,'C42',f,'I'+fundTotal);put(t,'C43',null);
  [8,11,14,25,33,36,41,43].forEach(r=>put(t,'D'+r,null));
  put(t,'B9','Kết quả quỹ vận hành: lãi (+) / lỗ (−)\nOperating result: surplus (+) / deficit (−)');put(t,'B10','Kết quả bình quân mỗi tháng\nAverage monthly result');
  put(t,'B11','Chi đã duyệt: thù lao BQT và quỹ hoàn trả\nApproved expenditure: BOC remuneration and reimbursement fund');
  put(t,'B25','Chi phí quản lý Demo Property trong kỳ\nDemo Property management expenses in the period');
  put(t,'A13','2. PHÂN TÍCH CHÊNH LỆCH SO VỚI NGÂN SÁCH (chưa VAT)\n2. VARIANCE AGAINST BUDGET (excl. VAT)');
  put(t,'B14','Chênh lệch thu – chi ngân sách đã duyệt trong kỳ\nApproved budget income – expense gap for the period');
  put(t,'B15','Chênh lệch doanh thu thực tế – ngân sách\nActual revenue minus budget');
  put(t,'B16','Ảnh hưởng chênh lệch chi phí lương\nEffect of payroll variance');
  put(t,'B19','Ảnh hưởng chênh lệch dịch vụ thuê ngoài\nEffect of outsourced-service variance');
  put(t,'B20','Ảnh hưởng chênh lệch thù lao BQT và quỹ hoàn trả\nEffect of BOC remuneration and reimbursement-fund variance');
  put(t,'B43','Chênh lệch trích quỹ theo cơ chế hợp đồng (chưa có nguồn)\nAccrual variance under contractual terms (source unavailable)');
  [35,36,37,43].forEach(r=>put(t,'C'+r,null,'NA()'));
  put(t,'B26','Thâm hụt vượt chi phí quản lý Demo Property\nDeficit exceeding Demo Property management expenses');
  put(t,'B27','Tổng thâm hụt vận hành\nTotal operating deficit');
  put(t,'B40','Ngân sách quỹ hoàn trả trong kỳ\nReimbursement-fund budget for the period');put(t,'B41','Chi quỹ hoàn trả đã duyệt\nApproved reimbursement-fund expenditure');put(t,'B42','Ngân sách quỹ còn lại\nRemaining fund budget');
  put(t,'A23','3. PHÂN TÍCH THÂM HỤT\n3. DEFICIT ANALYSIS');
  put(t,'A29','4. CÔNG NỢ THEO KỲ PHÍ (chưa VAT)\n4. RECEIVABLES BY BILLING PERIOD (excl. VAT)');
  put(t,'A39','5. NGÂN SÁCH QUỸ HOÀN TRẢ (chưa VAT)\n5. REIMBURSEMENT-FUND BUDGET (excl. VAT)');
  put(t,'A46','Ngân sách, chi tiêu và công nợ đều chưa VAT. Ô “—” là dữ liệu chưa có, không phải số 0.\nBudget, expenditure and receivables exclude VAT. “—” means unavailable, not zero.');
  put(t,'A47','Công nợ theo kỳ phí '+period+' tại lần cập nhật nguồn hiện hành; không phải lịch sử dòng tiền từng tháng.\nReceivables for billing periods '+period+' at the current source snapshot; not historical monthly cash flows.');
  put(b,'C6','NS bình quân/tháng\nAverage monthly budget');put(b,'D6','NS/tháng chưa VAT\nMonthly budget excl. VAT');
  put(b,'B9','Phí khai thác và tiện ích chung từ PMS\nCommon-area service fees billed by PMS');
  put(b,'B10','Phí dịch vụ và khoản thu khác từ PMS\nOther service fees billed by PMS');
  put(src,'D14',get(b,'B9'));put(src,'D15',get(b,'B10'));
  put(src,'F10','NGÂN SÁCH BÌNH QUÂN / AVERAGE BUDGET');put(src,'H10','NGÂN SÁCH CHƯA VAT / BUDGET EXCL. VAT');put(src,'G10','');
  put(b,'A4','Đơn vị tính: VND, chưa VAT. Mục A: doanh thu ghi nhận từ PMS; mục B: ngân sách và chi đã duyệt.\nUnit: VND, excl. VAT. Section A: revenue recorded by PMS; section B: approved budget and expenditure.');
  put(b,'B46','CÔNG NỢ THEO KỲ PHÍ (chưa VAT)\nRECEIVABLES BY BILLING PERIOD (excl. VAT)');
  put(b,'B48','Đã thu của kỳ phí tại lần cập nhật nguồn\nCollected for the billing period at source snapshot');
  put(b,'B50','Còn phải thu của kỳ phí\nOutstanding for the billing period');
  put(b,'B51','Phải trả nhà cung cấp (chưa có nguồn)\nSupplier payables (source unavailable)');put(b,'B52','VAT phải nộp (ngoài phạm vi)\nVAT payable (outside scope)');
  put(b,bcNotes+'51','Chi đã duyệt không đồng nghĩa với phải trả hoặc đã thanh toán.\nApproved expenditure is not proof of payables or payments.');
  put(d,'A3','CÔNG NỢ THEO KỲ PHÍ '+period+' — '+project+'\nRECEIVABLES BY BILLING PERIOD '+period+' — '+project);
  put(d,'A4','Đơn vị tính: VND, chưa VAT. Số liệu tại lần cập nhật nguồn hiện hành.\nUnit: VND, excl. VAT. Figures at the current source snapshot.');put(d,'E6','Còn phải thu của kỳ phí\nOutstanding for billing period');
  put(t,'B33','Công nợ các kỳ phí trong báo cáo\nOutstanding for billing periods in this report');
  put(t,'A3','BÁO CÁO TÓM TẮT VẬN HÀNH TÀI CHÍNH '+project.toUpperCase()+' — '+period+'\nFINANCIAL OPERATIONS SUMMARY — '+project.toUpperCase()+' — '+period);
  put(b,'A3','BÁO CÁO THU CHI QUỸ VẬN HÀNH '+project.toUpperCase()+' — '+period+'\nOPERATING FUND INCOME & EXPENSE REPORT — '+project.toUpperCase()+' — '+period);
  put(f,'A3','THEO DÕI QUỸ HOÀN TRẢ — '+period+'\nREIMBURSEMENT FUND TRACKING — '+period);
  // Dates/notes must never retain the original project's fixed conclusions.
  model.forEach(s=>Object.values(s.cells).forEach(c=>{if(typeof c.v==='string')c.v=c.v.replace(/31\/08\//g,String(lastDay)+'/'+String(end).padStart(2,'0')+'/');}));
  issues.push({code:'NO_LEDGER'});
  return {sheets:model,issues:issues,project:project,year:year,startMonth:start,periodMode:p.mode,monthCount:count,loadedAt:data.loadedAt,canExport:duplicates.size===0&&unmapped.size===0};
}
