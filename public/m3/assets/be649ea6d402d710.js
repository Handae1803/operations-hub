
const OPS_TEXT={
 vi:{title:'Báo cáo vận hành',choose:'Chọn một dự án ở thanh trên để xem báo cáo.',load:'Tải báo cáo',export:'Xuất Excel',period:'Kỳ 8 tháng bắt đầu',fee:'Nhóm phí quản lý',allFees:'Tất cả phí (chỉ dùng khi nguồn chỉ có phí quản lý)',settings:'Ánh xạ mã ngân sách theo dự án',mappingHint:'Mỗi dòng nhận các mã cách nhau bằng dấu phẩy; dấu * khớp tiền tố. Kiểm tra các mã gợi ý trước khi xuất. Cấu hình được lưu riêng theo dự án trên máy này.',save:'Áp dụng và lưu ánh xạ',loading:'Đang tải báo cáo…',ready:'Số liệu chưa VAT. Excel giữ song ngữ Việt–Anh và bố cục mẫu.',NO_BUDGET:'Chưa có ngân sách đã duyệt trong năm.',NO_ACTUALS:'Chưa có chi tiêu đã duyệt trong năm; chưa thể kết luận chi phí bằng 0.',UNMAPPED:'Mã chưa có dòng báo cáo (cần ánh xạ trước khi xuất): ',DUPLICATE_MAPPING:'Mã đang được tính vào nhiều dòng (cần sửa): ',INVALID_MONTH:'Chi tiêu thiếu tháng hợp lệ: ',MISSING_FEE_DETAIL:'Một số dòng công nợ thiếu chi tiết nhóm phí hoặc số liệu.',MISSING_DEBT_MONTH:'Chưa có dữ liệu công nợ kỳ phí: ',NO_LEDGER:'Nguồn hiện chưa có sổ phải trả, dòng tiền thanh toán, trích quỹ và chi chờ hạch toán. Những ô đó để “—”. Quỹ hoàn trả hiển thị ngân sách và chi đã duyệt. Công nợ phản ánh kỳ phí tại lần cập nhật nguồn hiện hành.',noData:'Chưa tải dữ liệu.',error:'Không tải được báo cáo: ',exportError:'Không xuất được báo cáo: ',loaded:'Lấy dữ liệu lúc',tabs:['Tổng hợp','Thu–chi','Công nợ','Quỹ hoàn trả','Nguồn thu–chi','Nguồn công nợ']},
 en:{title:'Operating report',choose:'Select one project in the top bar to view its report.',load:'Load report',export:'Export Vietnamese–English Excel',period:'Eight-month period starting',fee:'Management fee group',allFees:'All fees (only for a management-fee-only source)',settings:'Project budget-code mapping',mappingHint:'Enter comma-separated codes; * matches a prefix. Review suggested mappings before export. Settings are saved per project on this device.',save:'Apply and save mapping',loading:'Loading report…',ready:'Amounts exclude VAT. Excel preserves the bilingual Vietnamese–English template layout.',NO_BUDGET:'No approved budget for this year.',NO_ACTUALS:'No approved expenditure for this year; expenses cannot be assumed to be zero.',UNMAPPED:'Unmapped codes (map before exporting): ',DUPLICATE_MAPPING:'Codes counted on multiple lines (correct before exporting): ',INVALID_MONTH:'Expenditure with an invalid month: ',MISSING_FEE_DETAIL:'Some receivables lack fee-group detail or amounts.',MISSING_DEBT_MONTH:'Receivables unavailable for billing period: ',NO_LEDGER:'Supplier liabilities, payment cash flows, fund accruals and spent-but-unbooked amounts are unavailable and shown as “—”. The reimbursement fund shows budget and approved expenditure. Receivables reflect billing periods at the current source snapshot.',noData:'No data loaded.',error:'Could not load report: ',exportError:'Could not export report: ',loaded:'Data retrieved at',tabs:['Summary','Income & expenses','Receivables','Reimbursement fund','Financial source','Receivables source']},
 ko:{title:'운영 재무 보고서',choose:'상단에서 프로젝트 하나를 선택하세요.',load:'보고서 불러오기',export:'베트남어·영어 Excel 내보내기',period:'8개월 보고 기간 시작월',fee:'관리비 요금 그룹',allFees:'전체 요금 (관리비만 포함된 원본에 한함)',settings:'프로젝트별 예산 코드 연결',mappingHint:'코드는 쉼표로 구분합니다. *는 접두어 일치입니다. 내보내기 전에 제안된 연결을 확인하세요. 설정은 이 기기에 프로젝트별로 저장됩니다.',save:'연결 적용 및 저장',loading:'보고서를 불러오는 중…',ready:'금액은 부가세 별도입니다. Excel은 베트남어·영어 병기 및 원본 양식을 유지합니다.',NO_BUDGET:'해당 연도에 승인된 예산이 없습니다.',NO_ACTUALS:'해당 연도에 승인된 지출이 없어 비용을 0으로 간주할 수 없습니다.',UNMAPPED:'연결되지 않은 코드 (내보내기 전 연결 필요): ',DUPLICATE_MAPPING:'여러 행에 중복 연결된 코드 (수정 필요): ',INVALID_MONTH:'지출 월 정보가 올바르지 않습니다: ',MISSING_FEE_DETAIL:'일부 미수금의 요금 그룹 상세 또는 금액이 없습니다.',MISSING_DEBT_MONTH:'해당 부과월의 미수금 데이터가 없습니다: ',NO_LEDGER:'공급업체 미지급금, 지급 현금흐름, 기금 전입액 및 미기장 지출은 원본에 없어 “—”로 표시합니다. 반환 기금은 예산과 승인된 지출을 표시합니다. 미수금은 현재 원본 조회 시점의 부과월별 금액입니다.',noData:'불러온 데이터가 없습니다.',error:'보고서를 불러오지 못했습니다: ',exportError:'보고서를 내보내지 못했습니다: ',loaded:'데이터 조회 시각',tabs:['종합','수익·비용','미수금','반환 기금','재무 원본','미수금 원본']}
};
Object.assign(OPS_TEXT.vi,{MISSING_COLLECTED:'Chưa có số đã thu của kỳ phí: '});Object.assign(OPS_TEXT.en,{MISSING_COLLECTED:'Collected amount is unavailable for billing period: '});Object.assign(OPS_TEXT.ko,{MISSING_COLLECTED:'해당 부과월의 수납액이 없습니다: '});Object.assign(OPS_TEXT.vi,{OVERDUE_ONLY:'Nguồn năm này chỉ có danh sách quá hạn. Chưa có số phải thu và đã thu, nên không đưa vào doanh thu kỳ phí.'});Object.assign(OPS_TEXT.en,{OVERDUE_ONLY:'This year only has an overdue list. Receivable and collected are unavailable, so they are not treated as period revenue.'});Object.assign(OPS_TEXT.ko,{OVERDUE_ONLY:'이 연도는 연체 목록만 있습니다. 청구액과 수납액이 없어 기간 수익으로 계산하지 않습니다.'});Object.assign(OPS_TEXT.vi,{revenueMapping:'Ánh xạ nhóm phí PMS vào mục A',revenueHint:'Mục A lấy số phải thu theo kỳ phí. Kiểm tra nhóm phí thuộc quỹ vận hành; chọn “Loại khỏi mục A” nếu khoản thu thuộc quỹ khác.',revenue8:'A.1 Phí quản lý',revenue9:'A.2 Phí khai thác và tiện ích chung',revenue10:'A.3 Phí dịch vụ và khoản thu khác',revenueExclude:'Loại khỏi mục A'});
Object.assign(OPS_TEXT.en,{revenueMapping:'Map PMS fee groups to section A',revenueHint:'Section A uses billed receivables by fee period. Review which groups belong to the operating fund; exclude any other fund.',revenue8:'A.1 Management fees',revenue9:'A.2 Common-area services',revenue10:'A.3 Other service fees',revenueExclude:'Exclude from section A'});
Object.assign(OPS_TEXT.ko,{revenueMapping:'PMS 요금 항목을 A항목에 연결',revenueHint:'A항목은 부과월의 청구액을 사용합니다. 운영 기금에 해당하는 요금인지 확인하고 다른 기금은 제외하세요.',revenue8:'A.1 관리비',revenue9:'A.2 공용시설 이용료',revenue10:'A.3 기타 서비스 요금',revenueExclude:'A항목에서 제외'});
Object.assign(OPS_TEXT.vi,{mappingHint:'Mỗi dòng nhận các mã cách nhau bằng dấu phẩy; dấu * khớp tiền tố. Ánh xạ được đồng bộ theo tài khoản và dự án.',configSyncError:'Chưa đồng bộ được cấu hình báo cáo: '});
Object.assign(OPS_TEXT.en,{mappingHint:'Enter comma-separated codes; * matches a prefix. Mappings sync by account and project.',configSyncError:'Report settings could not sync: '});
Object.assign(OPS_TEXT.ko,{mappingHint:'코드는 쉼표로 구분하며 *는 접두어 일치입니다. 연결 설정은 계정과 프로젝트별로 동기화됩니다.',configSyncError:'보고서 설정을 동기화하지 못했습니다: '});
Object.assign(OPS_TEXT.vi,{period:'Kỳ báo cáo',periodEight:'8 tháng theo mẫu',periodQuarter:'Theo quý',periodYear:'Cả năm',periodToDate:'Đến tháng này',start:'Tháng bắt đầu',quarter:'Quý',ready:'Số liệu chưa VAT. Excel Việt–Anh; kỳ 8 tháng giữ bố cục mẫu, quý và năm điều chỉnh theo số tháng.',revenueHint:'Mục A là doanh thu ghi nhận từ PMS theo kỳ phí, chưa VAT. Chọn đúng nhóm phí của quỹ vận hành; khoản thu của quỹ khác thì loại khỏi mục A.',MISSING_DEBT_MONTH:'Chưa có doanh thu PMS của kỳ phí: '});
Object.assign(OPS_TEXT.en,{period:'Report period',periodEight:'Eight-month template',periodQuarter:'Quarter',periodYear:'Full year',start:'Starting month',quarter:'Quarter',ready:'Amounts exclude VAT. The Vietnamese–English Excel follows the template for eight months and adjusts for quarters and years.',revenueHint:'Section A is revenue recorded by PMS for each billing period, excluding VAT. Include only operating-fund fee groups.',MISSING_DEBT_MONTH:'PMS revenue unavailable for billing period: '});
Object.assign(OPS_TEXT.ko,{period:'보고 기간',periodEight:'원본 양식 8개월',periodQuarter:'분기',periodYear:'연간',start:'시작 월',quarter:'분기',ready:'금액은 부가세 별도입니다. 베트남어·영어 Excel은 8개월 양식을 유지하며 분기·연간은 기간에 맞게 조정됩니다.',revenueHint:'A항목은 PMS에 부과월별로 기록된 매출이며 부가세 별도입니다. 운영 기금의 요금 항목만 포함하세요.',MISSING_DEBT_MONTH:'해당 부과월의 PMS 매출 데이터가 없습니다: '});
Object.assign(OPS_TEXT.vi,{configConflict:'Cấu hình báo cáo đã được sửa trên thiết bị khác. Chọn bản muốn dùng:',useLatest:'Lấy bản mới',keepMine:'Giữ của tôi'});
Object.assign(OPS_TEXT.en,{configConflict:'Report settings changed on another device. Choose which version to use:',useLatest:'Use latest',keepMine:'Save my changes'});
Object.assign(OPS_TEXT.ko,{configConflict:'다른 기기에서 보고서 설정이 변경되었습니다. 사용할 버전을 선택하세요:',useLatest:'최신 설정 사용',keepMine:'내 변경 사항 저장'});
Object.assign(OPS_TEXT.vi,{prev:'Trước',next:'Sau',sourcePage:'Căn'});
Object.assign(OPS_TEXT.en,{prev:'Previous',next:'Next',sourcePage:'Units'});
Object.assign(OPS_TEXT.ko,{prev:'이전',next:'다음',sourcePage:'세대'});
Object.assign(OPS_TEXT.vi,{year:'Năm báo cáo',invalidYear:'Chọn năm từ 2000 đến 2099.'});
Object.assign(OPS_TEXT.en,{year:'Report year',invalidYear:'Choose a year from 2000 to 2099.'});
Object.assign(OPS_TEXT.ko,{year:'보고 연도',invalidYear:'2000년부터 2099년까지 선택하세요.'});
['vi','en','ko'].forEach(l=>{i18n[l].menu_operations=OPS_TEXT[l].title;i18n[l].nav_operations=OPS_TEXT[l].title;});
let operationsData=null,operationsModel=null,operationsPage=0,operationsGeneration=0,opsDebtPage=0,operationsLoading=false,operationsRequestYear=null,operationsRequestProject=null;
const opsConfigCache={},opsConfigRequested={},opsConfigRevision={},opsConfigVersion={},opsConfigConflict={};
function opsText(k){return (OPS_TEXT[currentLang]||OPS_TEXT.vi)[k]||k;}
function opsConfigKey(){return 'demoPropertyOps:v1:'+String(currentUser)+':'+String(currentProjectFilter);}
function opsReadConfigForKey(key){if(opsConfigCache[key])return opsConfigCache[key];try{return JSON.parse(localStorage.getItem(key)||'null')||{startMonth:1,mapping:OPS_DEFAULT_CODES,feeMapping:{}};}catch(e){return {startMonth:1,mapping:OPS_DEFAULT_CODES,feeMapping:{}};}}
function opsReadConfig(){return opsReadConfigForKey(opsConfigKey());}
function opsLocalConfig(cfg){const key=opsConfigKey();opsConfigCache[key]=cfg;opsConfigRevision[key]=(opsConfigRevision[key]||0)+1;try{localStorage.setItem(key,JSON.stringify(cfg));}catch(e){}}
function opsSaveConfig(cfg){
  const account=currentUser,project=currentProjectFilter,key=opsConfigKey();cfg=JSON.parse(JSON.stringify(cfg));opsLocalConfig(cfg);
  runGas('saveOperationsReportConfig',account,project,cfg,opsConfigVersion[key]||0).then(r=>{
    if(r&&r.code==='CONFIG_CONFLICT'){
      opsConfigConflict[key]={local:cfg,server:r.config,version:r.version,savedAt:r.savedAt||'',savedBy:r.savedBy||''};opsShowConfigConflict();return;
    }
    if(!r||!r.success)throw Error(r&&r.error||'Save failed');
    opsConfigVersion[key]=r.version;delete opsConfigConflict[key];opsShowConfigConflict();
  }).catch(e=>showToast(opsText('configSyncError')+e.message,'error'));
}
function opsConflictLine(conflict) {
  var when = conflict && conflict.savedAt ? new Date(conflict.savedAt) : null;
  var clock = 'chưa có giờ';
  if (when && !Number.isNaN(when.getTime())) {
    var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(when);
    var pick = function (type) { return (parts.find(function (part) { return part.type === type; }) || {}).value || ''; };
    clock = pick('hour') + ':' + pick('minute') + ' ' + pick('day') + '/' + pick('month') + '/' + pick('year');
  }
  var who = String(conflict && conflict.savedBy || '').trim() || 'chưa có tên';
  return 'Ánh xạ đã được sửa lúc ' + clock + ' bởi ' + who + '.';
}
function opsShowConfigConflict(){
  var host=document.getElementById('ops-config-status'),conflict=opsConfigConflict[opsConfigKey()];if(!host)return;
  host.innerHTML=conflict?'<div class="ops-warning">'+esc(opsConflictLine(conflict))+' <button type="button" onclick="opsResolveConfigConflict(true)">'+esc(opsText('keepMine'))+'</button> <button type="button" onclick="opsResolveConfigConflict(false)">'+esc(opsText('useLatest'))+'</button></div>':'';
}
function opsResolveConfigConflict(keepMine){
  const key=opsConfigKey(),conflict=opsConfigConflict[key];if(!conflict)return;
  opsConfigVersion[key]=conflict.version;delete opsConfigConflict[key];
  if(keepMine){opsSaveConfig(conflict.local);opsShowConfigConflict();}
  else{opsLocalConfig(conflict.server);opsRenderShell();}
}
async function opsLoadConfig(){
  const account=currentUser,project=currentProjectFilter,key=opsConfigKey();if(!account||!project||opsConfigRequested[key])return;
  opsConfigRequested[key]=true;const revision=opsConfigRevision[key]||0;
  try{
    const result=await runGas('getOperationsReportConfig',account,project);
    if(!result||!result.success)throw Error(result&&result.error||'Load failed');
    if(revision!==(opsConfigRevision[key]||0))return;
    opsConfigVersion[key]=result.version||0;
    if(result.found&&result.config){
      opsConfigCache[key]=result.config;try{localStorage.setItem(key,JSON.stringify(result.config));}catch(e){}
      if(key===opsConfigKey())opsRenderShell();
    }else{
      const local=opsReadConfigForKey(key);const saved=await runGas('saveOperationsReportConfig',account,project,local,0);
      if(!saved||!saved.success)throw Error(saved&&saved.error||'Save failed');
      opsConfigVersion[key]=saved.version;
    }
  }catch(e){opsConfigRequested[key]=false;showToast(opsText('configSyncError')+e.message,'error');}
}
function opsRenderShell(){
  const host=document.getElementById('operations-host');if(!host)return;
  if(operationsLoading&&(String(operationsRequestYear)!==String(currentFiscalYear)||operationsRequestProject!==currentProjectFilter)){operationsLoading=false;operationsGeneration++;}
  if(!currentProjectFilter){operationsData=null;operationsModel=null;opsDebtPage=0;operationsLoading=false;operationsGeneration++;host.innerHTML='<p class="p-8 text-slate-500">'+esc(opsText('choose'))+'</p>';return;}
  if(operationsData&&(operationsData.project!==currentProjectFilter||String(operationsData.year)!==String(currentFiscalYear))){operationsData=null;operationsModel=null;opsDebtPage=0;operationsLoading=false;operationsGeneration++;}
  const cfg=opsReadConfig();
  cfg.mapping=opsEffectiveMapping(cfg.mapping);
  const mode=cfg.periodMode||'ytd';
  const opsPeriodNow=opsPeriod(Object.assign({}, cfg, {periodMode: mode}));
  const opsPeriodText='Kỳ '+String(opsPeriodNow.start).padStart(2,'0')+'/'+currentFiscalYear+' – '+String(opsPeriodNow.end).padStart(2,'0')+'/'+currentFiscalYear;
  host.innerHTML='<div class="ops-toolbar"><div class="ops-period-buttons" role="group" aria-label="'+esc(opsText('period'))+'">'+[['ytd','periodToDate'],['quarter','periodQuarter'],['year','periodYear'],['eight','periodEight']].map(([v,k])=>'<button type="button" class="ops-period-btn'+(mode===v?' is-on':'')+'" onclick="opsSetPeriod(\''+v+'\')">'+esc(opsText(k))+'</button>').join('')+'</div><p id="ops-period-label">'+esc(opsPeriodText)+'</p><label class="ops-mode-keep" aria-hidden="true">'+esc(opsText('period'))+' <select id="ops-mode" onchange="opsChangePeriod()">'+[['ytd','periodToDate'],['eight','periodEight'],['quarter','periodQuarter'],['year','periodYear']].map(([v,k])=>'<option value="'+v+'"'+(mode===v?' selected':'')+'>'+esc(opsText(k))+'</option>').join('')+'</select></label><label>'+esc(opsText('year'))+' <input id="ops-year" type="number" min="2000" max="2099" step="1" value="'+esc(String(currentFiscalYear))+'" onchange="opsChangeYear()"></label><label id="ops-start-wrap"'+(mode==='eight'?'':' style="display:none"')+'>'+esc(opsText('start'))+' <select id="ops-start" onchange="opsChangePeriod()">'+[1,2,3,4,5].map(m=>'<option value="'+m+'"'+(+cfg.startMonth===m?' selected':'')+'>'+String(m).padStart(2,'0')+'/'+esc(String(currentFiscalYear))+'</option>').join('')+'</select></label><label id="ops-quarter-wrap"'+(mode==='quarter'?'':' style="display:none"')+'>'+esc(opsText('quarter'))+' <select id="ops-quarter" onchange="opsChangePeriod()">'+[1,2,3,4].map(q=>'<option value="'+q+'"'+(+(cfg.quarter||1)===q?' selected':'')+'>'+q+'</option>').join('')+'</select></label><button type="button" id="ops-load" onclick="loadOperationsReport()"'+(operationsLoading?' disabled aria-busy="true"':'')+'>'+esc(opsText(operationsLoading?'loading':'load'))+'</button><button type="button" class="ops-export" id="ops-export" onclick="exportOperationsReport()" disabled>'+esc(opsText('export'))+'</button></div><p class="text-xs text-slate-500 mb-3">'+esc(opsText('ready'))+'</p><div id="ops-config-status"></div><div id="ops-status" role="status"></div><details class="ops-settings"><summary id="ops-map-summary">'+esc(opsText('settings'))+'</summary><p class="mt-2 text-slate-500">'+esc(opsText('mappingHint'))+'</p><div id="ops-map-table"></div><div class="ops-mapping" id="ops-mapping"></div><h3 class="font-semibold text-slate-700 mt-3">'+esc(opsText('revenueMapping'))+'</h3><p class="mt-1 text-slate-500">'+esc(opsText('revenueHint'))+'</p><div class="ops-fee-mapping" id="ops-fee-mapping"></div><button type="button" onclick="opsSaveMapping()">'+esc(opsText('save'))+'</button></details><div class="ops-pages" id="ops-pages" role="tablist"></div><div class="ops-scroll" id="ops-preview"></div>';
  opsShowConfigConflict();
  const fees={};
  (operationsData&&operationsData.debt||[]).forEach(r=>{try{const f=typeof r.FeesJson==='object'?r.FeesJson:JSON.parse(r.FeesJson||'{}');Object.keys(f).forEach(k=>fees[opsFeeKey(k)]=(f[k]&&f[k].label)||k);}catch(e){}});
  document.getElementById('ops-fee-mapping').innerHTML=Object.keys(fees).sort().map(k=>{
    const row=(cfg.feeMapping||{})[k]===undefined?opsDefaultRevenueRow(fees[k]):Number(cfg.feeMapping[k]);
    return '<label>'+esc(fees[k])+'</label><select data-ops-fee="'+esc(k)+'">'+[[8,opsText('revenue8')],[9,opsText('revenue9')],[10,opsText('revenue10')],[0,opsText('revenueExclude')]].map(([v,l])=>'<option value="'+v+'"'+(row===v?' selected':'')+'>'+esc(l)+'</option>').join('')+'</select>';
  }).join('');
  const source=OPERATIONS_TEMPLATE.sheets.find(s=>s.name==='BC_ThuChi');
  document.getElementById('ops-mapping').innerHTML=Object.keys(OPS_SOURCE_ROWS).map(r=>'<label for="ops-map-'+r+'">'+r+'. '+esc(source.cells['B'+r].v)+'</label><input id="ops-map-'+r+'" data-ops-row="'+r+'" value="'+esc(((cfg.mapping||OPS_DEFAULT_CODES)[r]||[]).join(', '))+'">').join('');
  opsPaintMappingBoard();
  if(operationsData)opsRebuild();else document.getElementById('ops-preview').textContent=operationsLoading?opsText('loading'):opsText('noData');
  if(operationsLoading)document.getElementById('ops-status').textContent=opsText('loading');
  opsLoadConfig();
}
function renderOperationsReport(){
      var host=document.getElementById('operations-host');
      if(host&&!window.OPERATIONS_TEMPLATE)host.textContent='Đang tải mẫu báo cáo…';
      hubEnsureOperationsTemplate().then(function(){opsRenderShell();}).catch(function(error){if(host)host.textContent=error.message;});
    }
function opsChangeYear(){
  const input=document.getElementById('ops-year'),year=Number(input.value);
  if(!Number.isInteger(year)||year<2000||year>2099){input.value=String(currentFiscalYear);showToast(opsText('invalidYear'),'error');return;}
  if(String(year)===String(currentFiscalYear))return;
  operationsGeneration++;operationsLoading=false;operationsData=null;operationsModel=null;opsDebtPage=0;
  const globalYear=document.getElementById('fiscal-year-select');
  if(![...globalYear.options].some(option=>option.value===String(year))){const option=document.createElement('option');option.value=String(year);option.textContent=String(year);globalYear.appendChild(option);}
  globalYear.value=String(year);onFiscalYearChange();
}
function opsChangePeriod(){const cfg=opsReadConfig();cfg.periodMode=document.getElementById('ops-mode').value;cfg.startMonth=+document.getElementById('ops-start').value;cfg.quarter=+document.getElementById('ops-quarter').value;opsSaveConfig(cfg);opsRenderShell();}
function opsSaveMapping(){const cfg=opsReadConfig();cfg.mapping={};document.querySelectorAll('[data-ops-row]').forEach(el=>cfg.mapping[el.dataset.opsRow]=el.value.split(',').map(s=>s.trim()).filter(Boolean));cfg.feeMapping={};document.querySelectorAll('[data-ops-fee]').forEach(el=>cfg.feeMapping[el.dataset.opsFee]=Number(el.value));opsSaveConfig(cfg);opsRebuild();}
async function loadOperationsReport(){
  if(!currentProjectFilter||operationsLoading)return;
  const generation=++operationsGeneration,project=currentProjectFilter,year=currentFiscalYear;
  operationsLoading=true;operationsRequestYear=year;operationsRequestProject=project;
  const loadButton=document.getElementById('ops-load');
  loadButton.disabled=true;loadButton.setAttribute('aria-busy','true');loadButton.textContent=opsText('loading');
  document.getElementById('ops-status').textContent=opsText('loading');
  try{
    const result=await runGas('getOperationsReportData',project,year,currentUser);
    if(generation!==operationsGeneration||project!==currentProjectFilter||String(year)!==String(currentFiscalYear))return;
    if(!result||!result.success)throw Error(result&&result.error||'No response');
    operationsLoading=false;operationsData=result;operationsModel=null;opsDebtPage=0;opsRenderShell();
  }catch(e){if(generation===operationsGeneration){operationsLoading=false;const status=document.getElementById('ops-status');if(status)status.textContent=opsText('error')+e.message;}}
  finally{if(generation===operationsGeneration){operationsLoading=false;const button=document.getElementById('ops-load');if(button){button.disabled=false;button.removeAttribute('aria-busy');button.textContent=opsText('load');}}}
}
function opsRebuild(){
  if(!operationsData)return;
  operationsModel=opsBuildModel(OPERATIONS_TEMPLATE,operationsData,opsReadConfig());
  const warnings=operationsModel.issues.map(x=>opsText(x.code)+(x.detail||''));
  document.getElementById('ops-status').innerHTML='<div class="ops-warning">'+esc(warnings.join('\n'))+'</div><p class="text-xs text-slate-400">'+esc(opsText('loaded'))+': '+esc(new Date(operationsData.loadedAt).toLocaleString({vi:'vi-VN',en:'en-GB',ko:'ko-KR'}[currentLang]))+'</p>';
  document.getElementById('ops-export').disabled=!operationsModel.canExport;
  document.getElementById('ops-pages').innerHTML=operationsModel.sheets.map((s,i)=>'<button type="button" role="tab" aria-selected="'+(operationsPage===i)+'" onclick="opsSelectPage('+i+')">'+esc(opsText('tabs')[i])+'</button>').join('');
  opsRenderPage();
}
function opsSelectPage(i){operationsPage=i;opsRebuild();}
function opsMoveDebtPage(delta){opsDebtPage=Math.max(0,opsDebtPage+delta);opsRenderPage();}
function opsDisplay(c){
  if(c.v===null||c.v===undefined)return c.f?'—':'';
  if(typeof c.v==='number'){
    if((c.fmt||'').includes('%'))return (c.v*100).toLocaleString('en-US',{minimumFractionDigits:(c.fmt||'').includes('.0')?1:0,maximumFractionDigits:(c.fmt||'').includes('.0')?1:0})+'%';
    return c.v.toLocaleString('en-US',{maximumFractionDigits:0});
  }
  return String(c.v);
}
function opsRenderPage(){
  const s=operationsModel.sheets[operationsPage],skip=new Set(),merge={};
  s.merges.forEach(range=>{const [a,b]=range.split(':').map(opsAddress);merge[range.split(':')[0]]={rowspan:b.r-a.r+1,colspan:b.c-a.c+1};for(let r=a.r;r<=b.r;r++)for(let c=a.c;c<=b.c;c++)if(r!==a.r||c!==a.c)skip.add(opsColumn(c)+r);});
  const widths=Array.from({length:s.cols},(_,i)=>Math.max(52,Math.round((s.widths[opsColumn(i+1)]||14)*7.5)));
  const width=widths.reduce((a,b)=>a+b,0),first=1;
  let html='<table class="ops-paper" style="width:'+width+'px;min-width:'+width+'px" aria-label="'+esc(s.name)+'"><colgroup>';
  for(let c=1;c<=s.cols;c++)html+='<col style="width:'+widths[c-1]+'px">';html+='</colgroup><tbody>';
  const filledRows=new Set();Object.entries(s.cells).forEach(([a,v])=>{if(v.v!=null&&String(v.v).trim())filledRows.add(opsAddress(a).r);});
  let last=s.rows;while(last>first&&!filledRows.has(last))last--;
  const debtSource=operationsPage===5,sourceCount=Math.max(0,last-5),pageSize=100,pageCount=Math.max(1,Math.ceil(sourceCount/pageSize));
  if(debtSource)opsDebtPage=Math.min(opsDebtPage,pageCount-1);
  const sourceFirst=6+opsDebtPage*pageSize,sourceLast=Math.min(last,sourceFirst+pageSize-1);
  if(debtSource)html='<div class="ops-pager"><button type="button" onclick="opsMoveDebtPage(-1)"'+(opsDebtPage===0?' disabled':'')+'>'+esc(opsText('prev'))+'</button><span>'+esc(opsText('sourcePage'))+' '+(sourceCount?sourceFirst-5:0)+'–'+Math.max(0,sourceLast-5)+' / '+sourceCount+'</span><button type="button" onclick="opsMoveDebtPage(1)"'+(opsDebtPage>=pageCount-1?' disabled':'')+'>'+esc(opsText('next'))+'</button></div>'+html;
  const renderRows=debtSource?[1,2,3,4,5,...Array.from({length:Math.max(0,sourceLast-sourceFirst+1)},(_,i)=>sourceFirst+i)]:Array.from({length:last},(_,i)=>i+1);
  for(const r of renderRows){
    if(s.hiddenRows.includes(r))continue;
    const blank=!filledRows.has(r);
    html+='<tr class="'+(blank?'ops-spacer':'')+'"'+(s.heights[r]?' style="height:'+Math.round(s.heights[r]*4/3)+'px"':'')+'>';
    for(let c=1;c<=s.cols;c++){
      const a=opsColumn(c)+r;if(skip.has(a))continue;
      const cell=s.cells[a]||{v:null,s:0},m=merge[a]||{};
      let content=esc(opsDisplay(cell));
      if(r===1&&c===1&&operationsPage<4)content='<img alt="Demo Property" src="'+OPERATIONS_TEMPLATE.logos.company+'" style="max-width:100%;max-height:78px;margin:auto">';
      if(r===1&&operationsPage<4&&c+(m.colspan||1)-1===s.cols&&/^star\s*hill$/i.test(operationsModel.project))content='<img alt="Maple Court" src="'+OPERATIONS_TEMPLATE.logos.maplecourt+'" style="max-width:100%;max-height:78px;margin:auto">';
      html+='<td'+(m.rowspan?' rowspan="'+m.rowspan+'" colspan="'+m.colspan+'"':'')+' style="'+esc(OPERATIONS_TEMPLATE.styles[cell.s]||'')+'" class="'+(typeof cell.v==='number'?'ops-number':c===1&&!m.colspan?'ops-index':'')+'">'+content+'</td>';
    }html+='</tr>';
  }html+='</tbody></table>';document.getElementById('ops-preview').innerHTML=html;
}
async function opsCreateExport(model){
  await loadVendorLibrary('JSZip','JSZip');
  const zip=await JSZip.loadAsync(OPERATIONS_TEMPLATE.zip,{base64:true}),parser=new DOMParser(),serializer=new XMLSerializer();
  const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const adaptive=model.monthCount!==8;
  // The template's project logo belongs to Maple Court only.
  if(!/^star\s*hill$/i.test(model.project.trim())) {
    for(let i=1;i<=4;i++){
      const path='xl/drawings/drawing'+i+'.xml',drawing=parser.parseFromString(await zip.file(path).async('string'),'application/xml');
      Array.from(drawing.documentElement.children).forEach(anchor=>{
        const blip=anchor.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main','blip')[0];
        if(blip&&blip.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','embed')==='rId1')anchor.remove();
      });
      zip.file(path,serializer.serializeToString(drawing));
    }
  }
  for(let i=0;i<model.sheets.length;i++){
    const sh=model.sheets[i],path='xl/worksheets/sheet'+(i+1)+'.xml';
    const doc=parser.parseFromString(await zip.file(path).async('string'),'application/xml');
    if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid template XML');
    const sheetData=doc.getElementsByTagNameNS(ns,'sheetData')[0],rows={},cells={};
    if(adaptive){
      Array.from(sheetData.children).forEach(x=>x.remove());
      const cols=doc.getElementsByTagNameNS(ns,'cols')[0];
      if(cols){Array.from(cols.children).forEach(x=>x.remove());for(let c=1;c<=sh.cols;c++){
        const col=doc.createElementNS(ns,'col');col.setAttribute('min',c);col.setAttribute('max',c);
        col.setAttribute('width',sh.widths[opsColumn(c)]||14);col.setAttribute('customWidth','1');cols.appendChild(col);
      }}
      const merges=doc.getElementsByTagNameNS(ns,'mergeCells')[0];
      if(merges){Array.from(merges.children).forEach(x=>x.remove());sh.merges.forEach(ref=>{const merge=doc.createElementNS(ns,'mergeCell');merge.setAttribute('ref',ref);merges.appendChild(merge);});merges.setAttribute('count',sh.merges.length);}
    }
    Array.from(sheetData.children).forEach(row=>{rows[+row.getAttribute('r')]=row;Array.from(row.children).forEach(c=>cells[c.getAttribute('r')]=c);});
    Object.keys(sh.cells).sort((a,b)=>{const x=opsAddress(a),y=opsAddress(b);return x.r-y.r||x.c-y.c;}).forEach(address=>{
      let spec=sh.cells[address];const pos=opsAddress(address);let row=rows[pos.r],cell=cells[address];
      if(!row){row=doc.createElementNS(ns,'row');row.setAttribute('r',pos.r);if(adaptive&&sh.heights[pos.r]){row.setAttribute('ht',sh.heights[pos.r]);row.setAttribute('customHeight','1');}sheetData.appendChild(row);rows[pos.r]=row;}
      if(!cell){cell=doc.createElementNS(ns,'c');cell.setAttribute('r',address);cell.setAttribute('s',spec.s||0);row.appendChild(cell);cells[address]=cell;}
      Array.from(cell.children).forEach(child=>{if(['v','f','is'].includes(child.localName))cell.removeChild(child);});cell.removeAttribute('t');
      if(spec.v===null||spec.v===undefined){if(!spec.f)return;spec={...spec,v:'—',f:null};}
      if(typeof spec.v==='number'&&Number.isFinite(spec.v)){
        if(spec.f){const formula=doc.createElementNS(ns,'f');formula.textContent=spec.f;cell.appendChild(formula);}
        const v=doc.createElementNS(ns,'v');v.textContent=String(spec.v);cell.appendChild(v);
      }else{
        cell.setAttribute('t','inlineStr');const is=doc.createElementNS(ns,'is'),text=doc.createElementNS(ns,'t');text.setAttribute('xml:space','preserve');text.textContent=String(spec.v);is.appendChild(text);cell.appendChild(is);
      }
    });
    // OOXML requires increasing row/cell order, including appended resident rows.
    Array.from(sheetData.children).sort((a,b)=>+a.getAttribute('r')-+b.getAttribute('r')).forEach(r=>{sheetData.appendChild(r);Array.from(r.children).sort((a,b)=>opsAddress(a.getAttribute('r')).c-opsAddress(b.getAttribute('r')).c).forEach(c=>r.appendChild(c));});
    const dim=doc.getElementsByTagNameNS(ns,'dimension')[0];if(dim)dim.setAttribute('ref','A1:'+opsColumn(sh.cols)+sh.rows);
    zip.file(path,serializer.serializeToString(doc));
  }
  if(adaptive){
    const path='xl/workbook.xml',doc=parser.parseFromString(await zip.file(path).async('string'),'application/xml');
    Array.from(doc.getElementsByTagNameNS(ns,'definedName')).forEach(x=>{
      if(x.getAttribute('name')!=='_xlnm.Print_Area')return;
      const sheet=model.sheets[+x.getAttribute('localSheetId')];if(sheet)x.textContent=sheet.name+'!$A$1:$'+opsColumn(sheet.cols)+'$'+sheet.rows;
    });zip.file(path,serializer.serializeToString(doc));
  }
  return zip.generateAsync({type:'blob',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',compression:'DEFLATE'});
}
async function exportOperationsReport(){
  if(!operationsModel||!operationsModel.canExport)return;
  const snapshot=JSON.parse(JSON.stringify(operationsModel)),button=document.getElementById('ops-export');button.disabled=true;
  try{
    const blob=await opsCreateExport(snapshot),url=URL.createObjectURL(blob),a=document.createElement('a');
    const period=snapshot.periodMode==='year'?'Nam':snapshot.periodMode==='quarter'?'Quy'+Math.ceil(snapshot.startMonth/3):'T'+String(snapshot.startMonth).padStart(2,'0')+'-T'+String(snapshot.startMonth+7).padStart(2,'0');
    a.href=url;a.download=snapshot.project.replace(/[\\/:*?"<>|]/g,'_')+'_BC_Van_Hanh_'+period+'_'+snapshot.year+'.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){showToast(opsText('exportError')+e.message,'error');}
  finally{if(button.isConnected)button.disabled=!operationsModel||!operationsModel.canExport;}
}
