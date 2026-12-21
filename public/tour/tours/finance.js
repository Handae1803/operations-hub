/*
 * Hướng dẫn từng bước cho phân hệ Tài chính (iframe /m3/app.html). Nạp SAU /tour/tour.js.
 * Mọi bước dùng mốc data-tour do scripts/m3-budget-review.js gắn.
 * Thanh tab Ngân sách / Chi tiêu nằm ở Hub (ngoài khung) nên tour bắt đầu từ nội dung của tab.
 * Demo ngân sách dùng bộ render của lưới với dữ liệu tạm, không gắn bộ xử lý của lưới nhập thật.
 */
(function () {
  var tour = window.apTour;
  if (!tour) return;
  tour.on("openTab", function (id) { if (typeof window.switchTab === "function" && /^tab-[a-z-]+$/.test(id)) window.switchTab(id); });
  var budgetDemo = null;
  var examples = [
    { code: "EMA2", mode: "month", field: "monthly", options: { monthly: 1500000, total: 13500000 } },
    { code: "EMA3", mode: "annual", field: "total", options: { total: 12000000 } },
    { code: "EMA4", mode: "pick", field: "total", options: { total: 6000000, picks: [false, false, true, false, false, false, false, false, true, false, false, false] } },
    { code: "EMA5", mode: "cycle", field: "per", options: { per: 2500000, step: 2, fromMonth: 2, toMonth: 8 } }
  ];
  function wording(vi, en, ko) {
    var lang = window.apI18n && window.apI18n.lang || document.documentElement.lang;
    return lang === "en" ? en : lang === "ko" ? ko : vi;
  }
  // The legacy renderer reads global state. Substitute the demo model only during synchronous rendering.
  function renderWithDemo(demo, render) {
    var grid = window.hubGrid;
    var sequence = window.hubGridSeq;
    var plans = plansData;
    var drafts = budgetDrafts;
    var funds = FUND_ORDER.slice();
    var tab = expenseFundTab;
    window.hubGrid = demo.model;
    plansData = [];
    budgetDrafts = [];
    try { return render(); }
    finally {
      window.hubGrid = grid;
      window.hubGridSeq = sequence;
      plansData = plans;
      budgetDrafts = drafts;
      FUND_ORDER.splice.apply(FUND_ORDER, [0, FUND_ORDER.length].concat(funds));
      expenseFundTab = tab;
    }
  }
  function startBudgetDemo() {
    if (typeof window.hubGridShellHtml !== "function" || typeof plansData === "undefined") return null;
    var original = document.getElementById("br-grid");
    var grid = window.hubGrid;
    if ((grid && grid.saving) || document.getElementById("br-dialog")) return null;
    var projects = window.hubGridProjects();
    var project = (grid && grid.project) || (typeof currentProjectFilter !== "undefined" && currentProjectFilter) || projects[0] || "";
    var year = Number((grid && grid.year) || (typeof currentFiscalYear !== "undefined" && currentFiscalYear)) || new Date().getFullYear();
    var wrap = document.createElement("div");
    var demo = { original: original, wrap: wrap, timers: [], year: year,
      footHeight: document.documentElement.style.getPropertyValue("--brg-foot-h"),
      model: { project: project, year: String(year), fund: "", rows: [], defaultMode: "month", defaultStep: 2, panel: true } };
    wrap.id = "br-grid";
    wrap.className = "br-grid brg-tour-demo";
    // Render real grid markup, but never attach its input handlers or leave actionable controls.
    wrap.inert = true;
    wrap.innerHTML = renderWithDemo(demo, function () { return window.hubGridShellHtml(projects); });
    wrap.querySelector("#brg-draft").removeAttribute("id");
    clearTimeout(window.hubGridTotals._t);
    if (original) original.replaceWith(wrap);
    else document.body.appendChild(wrap);
    budgetDemo = demo;
    document.documentElement.classList.add("br-grid-open");
    if (!original) window.hubGridFocus(true);
    return demo;
  }
  function endBudgetDemo() {
    if (!budgetDemo) return;
    var demo = budgetDemo;
    budgetDemo = null;
    demo.timers.forEach(clearTimeout);
    document.documentElement.style.setProperty("--brg-foot-h", demo.footHeight);
    if (demo.original) demo.wrap.replaceWith(demo.original);
    else {
      demo.wrap.remove();
      document.documentElement.classList.remove("br-grid-open");
      window.hubGridFocus(false);
    }
  }
  function after(demo, delay, callback) {
    demo.timers.push(setTimeout(function () { if (budgetDemo === demo) callback(); }, delay));
  }
  function typeExample(demo, input, value) {
    if (!input || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    input.value = "";
    for (var i = 1; i <= value.length; i++) {
      (function (count) { after(demo, 170 + 45 * count, function () { input.value = value.slice(0, count); }); })(i);
    }
  }
  function exampleRows(demo, step) {
    var all = window.hubGridPickableCodes();
    var preferred = examples.map(function (item) {
      return all.find(function (code) { return code.Code === item.code; });
    }).filter(Boolean);
    var pool = preferred.concat(all.filter(function (code) { return preferred.indexOf(code) < 0; }));
    var count = step === 5 ? 1 : Math.max(0, step - 5);
    return examples.slice(0, count).map(function (item, index) {
      var code = pool[index] && pool[index].Code;
      if (!code) return null;
      var opts = Object.assign({ mode: item.mode }, step > 5 ? item.options : {});
      var row = window.hubGridNewRow(code, opts);
      row.allocOpen = step === 7 && item.mode === "annual";
      if (step === 8 && item.mode === "pick") row.custom = true;
      return row;
    }).filter(Boolean);
  }
  tour.on("budgetDemo", function (arg) {
    var step = Number(arg);
    var demo = budgetDemo || startBudgetDemo();
    if (!demo) return;
    demo.timers.forEach(clearTimeout);
    demo.timers = [];
    var wrap = demo.wrap;
    var model = demo.model;
    var picker = wrap.querySelector("#brg-secpick");
    var banner = wrap.querySelector("#brg-banner");
    var panel = wrap.querySelector("#brg-panel");
    picker.hidden = true;
    wrap.classList.toggle("is-sheet-open", step === 10);
    model.year = String(demo.year + (step > 1 ? 1 : 0));
    model.fromMonth = step >= 6 ? 4 : 1;
    var fund = wrap.querySelector("#brg-fund");
    // Set the example fund only when it has enough usable codes for all four rows.
    renderWithDemo(demo, function () {
      model.fund = "";
      if (step >= 3) {
        var options = Array.from(fund.options).slice(1);
        var match = options.find(function (option) {
          model.fund = option.value;
          return window.hubGridPickableCodes().length >= examples.length;
        });
        model.fund = match ? match.value : "";
      }
      model.rows = exampleRows(demo, step);
      model.rows.forEach(window.hubGridValidate);
      window.hubGridRender();
    });
    wrap.querySelector("#brg-year").value = model.year;
    fund.value = model.fund;
    banner.hidden = false;
    banner.removeAttribute("data-tour");
    banner.textContent = wording("Demo trên lưới · Dữ liệu mẫu không được lưu", "Grid demo · Sample data is never saved", "예산 입력 데모 · 예시 데이터는 저장되지 않습니다");
    panel.classList.remove("brg-demo-arrive");

    if (step === 4) {
      banner.setAttribute("data-tour", "budget-demo-paste");
      var preview = document.createElement("code");
      preview.textContent = wording("Mã con", "Detail code", "세부 코드") + " · EMA3    " +
        wording("Tổng năm", "Annual total", "연간 합계") + " · " + window.hubFmtAmount(12000000) + " ₫";
      banner.appendChild(preview);
    }
    if (step === 5 && model.rows.length) {
      var code = model.rows[0].code;
      var search = wrap.querySelector("#brg-search");
      var selection = document.createElement("label");
      var check = document.createElement("input");
      check.type = "checkbox";
      selection.className = "brg-pick-item";
      var catalog = window.hubGridCodeRow(code);
      selection.append(check, document.createTextNode(code + " · " + window.hubCatName(catalog)));
      wrap.querySelector("#brg-pick").replaceChildren(selection);
      picker.hidden = false;
      window.hubGridPlaceSecPick(wrap.querySelector('[data-tour="budget-add-month"]'));
      typeExample(demo, search, code);
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        var added = wrap.querySelector('[data-section="month"] tr[data-r]');
        if (added) added.style.visibility = "hidden";
        after(demo, 650, function () {
          check.checked = true;
          if (added) added.style.visibility = "";
        });
      }
      else { search.value = code; check.checked = true; }
    }
    if (step >= 6 && step <= 9) {
      var item = examples[step - 6];
      var section = wrap.querySelector('[data-section="' + item.mode + '"]');
      var input = section.querySelector('input[data-c="' + item.field + '"]');
      if (input) typeExample(demo, input, input.value);
      section.classList.add("brg-demo-arrive");
    }
    if (step === 10) panel.classList.add("brg-demo-arrive");
    if (step === 11) {
      var total = model.rows.reduce(function (sum, row) { return sum + (row.total || 0); }, 0);
      banner.setAttribute("data-tour", "budget-demo-confirm");
      banner.classList.add("brg-demo-confirm");
      var save = wrap.querySelector('[data-tour="budget-save"]');
      save.classList.add("brg-demo-save");
      var summary = model.project + " · " + model.year + " · " + window.hubFmtAmount(total) + " ₫";
      function showStatus() {
        banner.textContent = wording(
          "Chờ duyệt (mô phỏng) · Dữ liệu mẫu không được lưu",
          "Pending approval (simulated) · Sample data was not saved",
          "승인 대기(시뮬레이션) · 예시 데이터는 저장되지 않았습니다"
        ) + " · " + summary;
      }
      var reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) showStatus();
      else {
        banner.textContent = wording("Bấm Lưu ngân sách (mô phỏng)", "Click Save budget (simulated)", "예산 저장 클릭(시뮬레이션)");
        after(demo, 700, function () {
          banner.textContent = wording("Xác nhận lưu", "Confirm save", "저장 확인") + " · " + summary;
        });
        after(demo, 2200, showStatus);
      }
    } else banner.classList.remove("brg-demo-confirm");
  });
  tour.on("openFirstSpend", function () {
    if (document.querySelector('[data-tour="spend-drawer"]')) return;
    var row = document.querySelector('#tab-actuals [data-tour="spend-row"]');
    if (row && typeof row.click === "function") row.click();
  });
  window.addEventListener("aptour:end", function (event) {
    var id = event.detail && event.detail.id;
    if (id === "finance:budget-create") endBudgetDemo();
    if (id === "finance:spend" && document.querySelector('[data-tour="spend-drawer"]') && typeof window.hubCloseDrawer === "function") window.hubCloseDrawer();
  });

  tour.register("finance:budget", [
    { before: "openTab:tab-plans", target: '[data-tour="budget-kpis"]', title: "Tab Ngân sách", body: "Danh mục ngân sách của dự án: mỗi dòng là một mã chi tiết với số theo năm, quý và tháng.", placement: "bottom" },
    { target: '[data-tour="budget-fund-tabs"]', waitFor: 1500, title: "Chọn nguồn quỹ", body: "Bấm Quỹ vận hành, Quỹ bảo trì hoặc nguồn khác để chỉ xem ngân sách chi phí của quỹ đó. Tab Doanh thu (xanh lá) hiện các mã dự thu.", placement: "bottom" },
    { target: '[data-tour="budget-period"]', title: "Chọn kỳ", body: "Chọn năm hoặc kỳ ngân sách cần xem. Số liệu bên dưới đổi theo kỳ đang chọn.", placement: "bottom" },
    { target: '[data-tour="budget-view"]', title: "Xem theo", body: "Đổi cách hiển thị số theo tháng, quý hoặc cả năm để đối chiếu với kế hoạch.", placement: "bottom" },
    { target: '[data-tour="budget-search-main"]', title: "Tìm mã ngân sách", body: "Tìm theo mã chi tiết, mã FAST hoặc tên hạng mục. Có thể gõ không dấu.", hint: "Gõ “dien” để tìm các mã tiền điện.", placement: "bottom" },
    { target: '[data-tour="budget-queue"]', optional: true, missingNote: "Chưa có dòng chờ duyệt, hoặc tài khoản của bạn không có quyền duyệt. Người duyệt sẽ thấy danh sách Chờ duyệt ở đây.", title: "Chờ duyệt", body: "Các dòng ngân sách mới hoặc vừa sửa nằm ở đây cho đến khi người có quyền duyệt.", placement: "bottom" },
    { target: '[data-tour="budget-tree"]', title: "Cây mã ngân sách", body: "Mã mẹ gom các mã con. Bấm một dòng để xem chi tiết từng tháng và lịch sử thay đổi.", placement: "top" },
    { target: '[data-tour="budget-create"]', title: "Tạo ngân sách", body: "Mở lưới nhập để thêm nhiều mã cùng lúc. Dòng mới ở trạng thái Chờ duyệt.", placement: "bottom" },
    { target: '[data-tour="budget-cashflow-export"]', title: "Tải mẫu dự thu / dự chi", body: "Tải mẫu Excel dự thu / dự chi. Cột ngân sách lấy từ ngân sách đã duyệt; ô vàng là số dự kiến. Sau khi điền, mở Dòng tiền và nạp file: các tháng trên file ghi đè số dự kiến cũ. Cột Lệch khác tab Chênh lệch.", placement: "bottom" }
  ], { title: "Ngân sách: tổng quan" });

  tour.register("finance:budget-create", [
    {
      before: "budgetDemo:1",
      waitFor: 2500,
      target: ".brg-tour-demo #brg-project",
      title: "Dự án hiện tại",
      body: "Ô Dự án hiển thị dự án hiện tại. Demo dùng tên dự án này để minh họa. Số liệu mẫu sẽ được bỏ khi bạn thoát hướng dẫn.",
      placement: "bottom"
    },
    {
      before: "budgetDemo:2",
      target: ".brg-tour-demo #brg-year",
      title: "Chọn năm tài chính",
      body: "Ô Năm TC xác định năm nhận ngân sách. Demo chọn năm kế tiếp để minh họa ngân sách cho kỳ mới.",
      placement: "bottom"
    },
    {
      before: "budgetDemo:3",
      target: ".brg-tour-demo #brg-fund",
      title: "Lọc mã theo quỹ",
      body: "Chọn Quỹ để lọc mã trước khi thêm dòng. Nếu chưa biết mã thuộc quỹ nào, chọn Tất cả quỹ rồi tìm theo mã hoặc tên.",
      placement: "bottom"
    },
    {
      before: "budgetDemo:4",
      target: '.brg-tour-demo [data-tour="budget-demo-paste"]',
      title: "Dán từ Excel",
      body: "Nếu đã có bảng Excel, sao chép cột Mã con cùng 1 cột tổng năm, 4 cột quý hoặc 12 cột tháng. Kiểm tra bản xem trước rồi thêm dòng hợp lệ. Bước tiếp theo minh họa cách nhập trực tiếp.",
      placement: "bottom"
    },
    {
      before: "budgetDemo:5",
      target: ".brg-tour-demo #brg-secpick",
      title: "Chọn nhóm rồi thêm mã",
      body: "Demo mở + Thêm mã ở nhóm Theo tháng rồi tích mã. Cạnh nút Xong chọn Chi phí hoặc Doanh thu để đổi danh sách. Mỗi dòng có tag vàng (chi phí) hoặc xanh lá (doanh thu)."
    },
    {
      before: "budgetDemo:6",
      target: '.brg-tour-demo [data-tour="budget-section-monthly"]',
      title: "Nhập theo tháng",
      body: "Chọn Từ tháng là T4 rồi nhập 1.500.000 đồng vào Số mỗi tháng. Lưới điền cùng số tiền cho T4–T12. Tổng 9 tháng là 13.500.000 đồng.",
      placement: "top"
    },
    {
      before: "budgetDemo:7",
      target: '.brg-tour-demo [data-tour="budget-section-yearly"]',
      title: "Nhập cả năm",
      body: "Nhập Tổng năm là 12.000.000 đồng. Lưới chia đều thành 1.000.000 đồng mỗi tháng. Demo mở Phân bổ tháng để bạn xem cả 12 ô có thể chỉnh.",
      placement: "top"
    },
    {
      before: "budgetDemo:8",
      target: '.brg-tour-demo [data-tour="budget-section-pick"]',
      title: "Nhập cho các tháng chọn",
      body: "Chọn T3 và T9 rồi nhập tổng 6.000.000 đồng. Mỗi tháng được phân bổ 3.000.000 đồng. Nếu hai tháng cần số tiền khác nhau, mở Nhập riêng từng tháng.",
      placement: "top"
    },
    {
      before: "budgetDemo:9",
      target: '.brg-tour-demo [data-tour="budget-section-cycle"]',
      title: "Nhập theo chu kỳ",
      body: "Chọn 2 tháng/lần, từ T2 đến T8, rồi nhập 2.500.000 đồng ở ô Mỗi kỳ. Lưới đánh dấu T2, T4, T6 và T8. Tổng bốn kỳ là 10.000.000 đồng.",
      placement: "top"
    },
    {
      before: "budgetDemo:10",
      target: '.brg-tour-demo [data-tour="budget-summary"]',
      title: "Kiểm tra trước khi lưu",
      body: "Bảng tổng cộng tiền của bốn dòng mẫu theo quỹ và quý. Đối chiếu với kế hoạch. Khi nhập thật, bảng tổng cũng chỉ ra các dòng lỗi hoặc chưa nhập số.",
      placement: "left"
    },
    {
      before: "budgetDemo:11",
      target: '.brg-tour-demo [data-tour="budget-demo-confirm"]',
      title: "Lưu và xác nhận",
      body: "Demo mô phỏng bấm Lưu và xác nhận sau khi kiểm tra dự án, năm và tổng tiền. Khi nhập thật, dòng lưu thành công chuyển sang Chờ duyệt. Bấm Hoàn tất để thoát demo.",
      placement: "top"
    }
  ], { title: "Tạo ngân sách" });

  tour.register("finance:spend", [
    { before: "openTab:tab-actuals", target: '[data-tour="spend-list"] h2', title: "Tab Chi tiêu", body: "Danh sách yêu cầu chi của dự án, trạng thái duyệt và số tiền đã chi.", placement: "bottom" },
    { target: '[data-tour="spend-create"]', title: "Tạo yêu cầu chi", body: "Chọn mã ngân sách, nhập số tiền và đính kèm chứng từ. Yêu cầu mới chờ người có quyền duyệt.", placement: "bottom" },
    { target: '[data-tour="spend-filters"]', title: "Lọc nhanh", body: "Bấm Chờ duyệt để xem yêu cầu cần xử lý, hoặc Đã duyệt, Trả lại để tra cứu.", placement: "bottom" },
    { target: '[data-tour="spend-search"]', title: "Tìm và chọn tháng", body: "Tìm theo nội dung, mã hoặc người lập; chọn tháng để thu hẹp danh sách.", placement: "bottom" },
    { target: '[data-tour="spend-row"]', optional: true, title: "Danh sách yêu cầu", body: "Mỗi dòng có số tiền, mã ngân sách và trạng thái. Bấm một dòng để mở chi tiết.", placement: "bottom" },
    { before: "openFirstSpend", waitFor: 1500, target: '[data-tour="spend-drawer"]', optional: true, title: "Chi tiết yêu cầu", body: "Xem chứng từ, ngân sách còn lại và lịch sử duyệt trước khi quyết định.", placement: "left" },
    { target: '[data-tour="spend-drawer"] [data-tour="spend-approve"], [data-tour="spend-approve"]', optional: true, missingNote: "Bạn không có quyền duyệt chi, hoặc yêu cầu đang mở không ở trạng thái Chờ duyệt. Người duyệt sẽ thấy nút Duyệt / Trả lại ở đây.", title: "Duyệt và trả lại", body: "Kiểm tra số tiền và ngân sách còn lại rồi bấm Duyệt; khoản đã duyệt được trừ vào ngân sách. Bấm Trả lại và ghi rõ lý do để người lập sửa rồi gửi lại.", placement: "top" }
  ], { title: "Chi tiêu: duyệt và trả lại" });
})();
