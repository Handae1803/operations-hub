/*
 * Hướng dẫn từng bước cho Giao việc (bảng việc mới, components/TaskBoard.tsx). Tour chạy ở Hub.
 * "tasks:assign" dựng một form giao việc mẫu, không bấm được (inert), giống demo Tạo ngân sách:
 * chữ được gõ dần, không gọi API nào và không lưu gì. Thoát tour là gỡ form mẫu.
 * Khung cũ /m4/app.html vẫn nạp tệp này: bỏ qua khi chạy trong khung.
 */
(function () {
  var tour = window.apTour;
  if (!tour) return;
  if (window.parent && window.parent !== window) return;

  var WORKER = "Nguyễn Văn An";
  var HELPER = "Trần Thị Bình";
  var CHECKER = "Lê Minh Châu";
  var demo = null;

  function reduced() { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); }
  function pad(n) { return (n < 10 ? "0" : "") + n; }
  function dueText(days) {
    var d = new Date(Date.now() + days * 86400000);
    return pad(d.getDate()) + "/" + pad(d.getMonth() + 1) + "/" + d.getFullYear();
  }
  function esc(text) { return String(text).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function markup() {
    return '' +
      '<div class="tb-modal wide">' +
        '<div class="tb-modal-head"><h2>Giao việc</h2><span class="tb-demo-badge">Demo · không lưu</span></div>' +
        '<div class="tb-form" data-demo="form">' +
          '<div class="tb-templates" data-demo="tpl"><span class="tb-tpl-label">Mẫu</span>' +
            '<span class="tb-tpl"><button type="button">#Quản lý dự án</button></span>' +
            '<span class="tb-tpl" data-demo="tpl-budget"><button type="button">#Tạo ngân sách</button></span>' +
            '<span class="tb-tpl"><button type="button">#Báo cáo tháng</button></span>' +
            '<span class="tb-tpl"><button type="button">#Kiểm tra định kỳ</button></span>' +
          '</div>' +
          '<label>Tên việc<input data-demo="title" placeholder="Ví dụ: Kiểm tra máy bơm tầng hầm B2"></label>' +
          '<label>Mô tả<textarea class="tb-desc-input" rows="3" data-demo="desc" placeholder="Yêu cầu, kết quả cần có…"></textarea></label>' +
          '<div class="tb-form-row" data-demo="due">' +
            '<label>Hạn hoàn thành<input data-demo="deadline" placeholder="dd/mm/yyyy"></label>' +
            '<label>Ưu tiên<input data-demo="priority" value="🟡 Trung bình"></label>' +
          '</div>' +
          '<fieldset data-demo="people"><legend>Người làm</legend><div class="tb-picker"><div class="tb-picked" data-demo="picked"><span class="tb-muted">Chưa chọn ai.</span></div>' +
            '<div class="tb-picker-list">' +
              row(WORKER, "Vận hành") + row(HELPER, "Vận hành") + row(CHECKER, "Quản lý") +
            '</div></div></fieldset>' +
          '<fieldset class="tb-chain-box" data-demo="chain"><legend>Duyệt kết quả</legend>' +
            '<div class="tb-form-row">' +
              '<label>Báo cáo cho<input data-demo="reporter" value="Bạn"></label>' +
              '<div class="tb-sup"><label class="tb-check"><input type="checkbox" data-demo="sup-check">Có người kiểm tra</label><input data-demo="sup" hidden></div>' +
            '</div>' +
            '<p class="tb-chain" data-demo="chain-line"></p>' +
          '</fieldset>' +
          '<div class="tb-save-tpl"><label class="tb-check"><input type="checkbox">Lưu làm mẫu</label></div>' +
          '<div data-demo="submit"><div class="tb-actions end"><button type="button" class="tb-secondary">Hủy</button><button type="button" class="tb-primary">Giao việc</button></div>' +
            '<p class="tb-notice" data-demo="status" hidden></p></div>' +
        '</div>' +
        '<div class="tb-detail-body" data-demo="detail" hidden>' +
          '<span class="tb-card-tag">#Tạo ngân sách</span>' +
          '<h2 class="tb-detail-title">Lập ngân sách năm 2027</h2>' +
          '<div class="tb-tags"><span class="tb-status s-review">Chờ duyệt</span><span class="tb-prio p-hi">🔴 Cao</span><span class="tb-muted">Giao bởi Bạn</span></div>' +
          '<section class="tb-review" data-demo="review">' +
            '<strong>Đã báo xong. Xác nhận?</strong>' +
            '<input value="Số liệu khớp kế hoạch." aria-label="Nhận xét">' +
            '<div class="tb-actions" data-demo="review-buttons"><button type="button" class="tb-primary">✓ Xác nhận</button><button type="button" class="tb-secondary">↩ Trả lại</button></div>' +
            '<div class="tb-ask" data-demo="ask" hidden><p>Thông báo cho cấp trên <b>Bạn</b>?<small> Có: Bạn xác nhận tiếp. Không: xong luôn.</small></p>' +
              '<div class="tb-actions"><button type="button" class="tb-primary">Có, báo Bạn</button><button type="button" class="tb-secondary">Không, chỉ xác nhận</button></div></div>' +
          '</section>' +
          '<ul class="tb-people">' + person(WORKER, "Chính", 100) + person(HELPER, "Phối hợp", 100) + person(CHECKER, "Người kiểm tra") + person("Bạn", "Người báo cáo") + '</ul>' +
        '</div>' +
      '</div>';
  }
  function row(name, team) {
    return '<div class="tb-picker-row" data-name="' + esc(name) + '"><span class="tb-pick-name">' + esc(name) + ' <small>' + esc(team) + '</small></span>' +
      '<span class="tb-seg"><button type="button" data-role="lead">Chính</button><button type="button" data-role="support">Phối hợp</button><button type="button" data-role="watch">Theo dõi</button></span></div>';
  }
  function initials(name) { var p = name.split(" "); return ((p.length > 1 ? p[p.length - 2][0] : "") + p[p.length - 1][0]).toUpperCase(); }
  function person(name, role, progress) {
    return '<li><span class="tb-av' + (role === "Chính" ? " lead" : "") + '">' + esc(initials(name)) + '</span><span class="tb-person"><b>' + esc(name) + '</b> <small>' + esc(role) + '</small></span>' +
      (progress != null ? '<span class="tb-mini"><span class="tb-bar"><span style="width:' + progress + '%"></span></span>' + progress + '%</span>' : '') + '</li>';
  }

  function start() {
    var wrap = document.createElement("div");
    wrap.className = "tb-overlay tb-tour-demo";
    wrap.inert = true;
    wrap.setAttribute("aria-hidden", "true");
    wrap.innerHTML = markup();
    document.body.appendChild(wrap);
    demo = { wrap: wrap, timers: [] };
    return demo;
  }
  function end() {
    if (!demo) return;
    demo.timers.forEach(clearTimeout);
    demo.wrap.remove();
    demo = null;
  }
  function q(name) { return demo.wrap.querySelector('[data-demo="' + name + '"]'); }
  function later(ms, fn) { var own = demo; own.timers.push(setTimeout(function () { if (demo === own) fn(); }, ms)); }
  function type(input, value, delay) {
    if (reduced()) { input.value = value; return; }
    input.value = "";
    var step = Math.max(18, Math.min(45, 900 / value.length));
    for (var i = 1; i <= value.length; i++) (function (n) { later((delay || 150) + step * n, function () { input.value = value.slice(0, n); }); })(i);
  }

  var TITLE = "Lập ngân sách năm 2027";
  var DESC = "Lập ngân sách theo mẫu trên Hub, gửi người kiểm tra trước khi trình duyệt.";

  /** Đặt form mẫu về đúng trạng thái của bước; bước sau giữ kết quả các bước trước, không gõ lại. */
  function fill(step) {
    var tpl = q("tpl-budget");
    tpl.classList.toggle("on", step >= 2);
    q("title").value = step >= 2 ? TITLE : "";
    q("desc").value = step >= 2 ? DESC : "";
    q("deadline").value = step >= 2 ? dueText(7) : "";
    q("priority").value = step >= 2 ? "🔴 Cao" : "🟡 Trung bình";
    var picked = q("picked");
    var chosen = step >= 4 ? [[WORKER, "lead", "Chính"], [HELPER, "support", "Phối hợp"]] : [];
    picked.innerHTML = chosen.length ? chosen.map(function (c) { return '<span class="tb-chip ' + c[1] + '">' + esc(c[0]) + ' · ' + c[2] + '</span>'; }).join("") : '<span class="tb-muted">Chưa chọn ai.</span>';
    Array.prototype.forEach.call(demo.wrap.querySelectorAll(".tb-picker-row"), function (r) {
      var pick = chosen.filter(function (c) { return c[0] === r.getAttribute("data-name"); })[0];
      Array.prototype.forEach.call(r.querySelectorAll("[data-role]"), function (b) { b.classList.toggle("on", !!pick && pick[1] === b.getAttribute("data-role")); });
    });
    var sup = step >= 6;
    q("sup-check").checked = sup;
    q("sup").hidden = !sup;
    q("sup").value = sup ? CHECKER : "";
    q("chain-line").innerHTML = '<span>' + esc(step >= 4 ? WORKER : "Người làm") + '</span><b>→</b>' + (sup ? '<span>Kiểm tra: ' + esc(CHECKER) + '</span><b>→</b>' : '') + '<span>Báo cáo: Bạn</span>';
    q("status").hidden = true;
    q("form").hidden = step >= 8;
    q("detail").hidden = step < 8;
    q("ask").hidden = true;
    q("review-buttons").hidden = false;
  }

  tour.on("taskDemo", function (arg) {
    var step = Number(arg);
    if (step >= 9) { end(); return; }
    if (!demo) start();
    demo.timers.forEach(clearTimeout);
    demo.timers = [];
    fill(step);
    var modal = demo.wrap.querySelector(".tb-modal");
    if (step === 2) {
      type(q("title"), TITLE, 250);
      type(q("desc"), DESC, 1200);
    }
    if (step === 3) q("due").scrollIntoView({ block: "center" });
    if (step === 4) {
      q("people").scrollIntoView({ block: "center" });
      if (!reduced()) {
        var helper = demo.wrap.querySelector('[data-name="' + HELPER + '"] [data-role="support"]');
        var chip = q("picked").children[1];
        helper.classList.remove("on");
        if (chip) chip.style.visibility = "hidden";
        later(700, function () { helper.classList.add("on"); if (chip) chip.style.visibility = ""; });
      }
    }
    if (step === 5 || step === 6) q("chain").scrollIntoView({ block: "center" });
    if (step === 7) {
      q("submit").scrollIntoView({ block: "center" });
      var status = q("status");
      var show = function () { status.hidden = false; status.textContent = "Đã giao việc (mô phỏng) · " + WORKER + ", " + HELPER + ", " + CHECKER + " nhận thông báo trong hộp thư."; };
      if (reduced()) show(); else later(700, show);
    }
    if (step === 8) {
      modal.scrollTop = 0;
      var ask = function () { q("review-buttons").hidden = true; q("ask").hidden = false; };
      if (reduced()) ask(); else later(1100, ask);
    }
  });
  window.addEventListener("aptour:end", function (event) {
    if (event.detail && event.detail.id === "tasks:assign") end();
  });

  tour.register("tasks:assign", [
    { target: '[data-tour="tasks-create"]', missingNote: "Tài khoản chưa có quyền tạo việc (D2). Các bước sau vẫn minh họa form giao việc.", title: "Giao việc", body: "Bấm + Giao việc để mở form. Các bước sau dùng form mẫu, không lưu gì.", placement: "bottom" },
    { before: "taskDemo:2", waitFor: 1500, target: '.tb-tour-demo [data-demo="tpl"]', title: "Chọn mẫu việc", body: "Bấm một mẫu như #Tạo ngân sách: tên, mô tả, hạn và ưu tiên được điền sẵn. Không có mẫu hợp thì nhập tay.", placement: "bottom" },
    { before: "taskDemo:3", target: '.tb-tour-demo [data-demo="due"]', title: "Hạn và ưu tiên", body: "Mẫu Tạo ngân sách đặt hạn 7 ngày kể từ hôm nay và ưu tiên Cao. Sửa nếu cần.", placement: "bottom" },
    { before: "taskDemo:4", target: '.tb-tour-demo [data-demo="people"]', title: "Chọn người làm", body: "Bấm Chính cho người chịu trách nhiệm, Phối hợp cho người làm cùng, Theo dõi cho người chỉ xem.", placement: "top" },
    { before: "taskDemo:5", target: '.tb-tour-demo [data-demo="chain"]', title: "Báo cáo cho", body: "Người nhận kết quả cuối cùng. Mặc định là bạn; chọn người khác nếu việc báo cho cấp trên khác.", placement: "top" },
    { before: "taskDemo:6", target: '.tb-tour-demo [data-demo="chain"]', title: "Người kiểm tra", body: "Tick Có người kiểm tra rồi chọn tên. Người làm báo xong thì người kiểm tra xác nhận trước, sau đó mới tới người báo cáo.", placement: "top" },
    { before: "taskDemo:7", target: '.tb-tour-demo [data-demo="submit"]', title: "Giao việc", body: "Bấm Giao việc. Mọi người trong việc nhận thông báo ở hộp thư. Tick Lưu làm mẫu để lần sau chọn lại.", placement: "top" },
    { before: "taskDemo:8", target: '.tb-tour-demo [data-demo="review"]', title: "Xác nhận khi xong", body: "Người kiểm tra bấm Xác nhận, Hub hỏi có báo cấp trên không. Có: chuyển người báo cáo xác nhận. Không: việc xong luôn.", placement: "bottom" },
    { before: "taskDemo:9", target: ".ib-fab", optional: true, title: "Hộp thư", body: "Thông báo giao việc, chờ duyệt, trả lại và chat riêng đều ở đây. Bấm + Giao việc trong hộp thư để giao nhanh từ trang bất kỳ.", placement: "left" }
  ], { title: "Giao việc: từng bước" });

  tour.register("tasks:work", [
    { target: '[data-tour="tasks-stats"]', title: "Số việc", body: "Việc bạn đang làm, trễ hạn, hạn hôm nay và chờ bạn duyệt. Bấm một ô để mở nhóm đó.", placement: "bottom" },
    { target: '[data-tour="tasks-views"]', title: "Cách xem", body: "Việc của tôi, Kanban, Theo người, Theo hạn. Đội nhóm & báo cáo mở màn hình cũ.", placement: "bottom" },
    { target: '[data-tour="tasks-filters"]', title: "Tìm và lọc", body: "Tìm theo tên việc hoặc tên người, lọc theo người và ưu tiên.", hint: "Gõ một từ trong tên việc.", placement: "bottom" },
    { target: '[data-tour="tasks-list"]', title: "Danh sách việc", body: "Bấm một thẻ để mở chi tiết: tiến độ, trao đổi, việc con, nút Báo xong hoặc Xác nhận.", placement: "top" },
    { target: '[data-tour="tasks-create"]', missingNote: "Tài khoản chưa có quyền tạo việc (D2).", title: "Giao việc", body: "+ Giao việc cho một việc. Giao nhiều việc để nhập nhiều dòng hoặc dán từ Excel.", placement: "bottom" },
    { target: ".ib-fab", optional: true, title: "Hộp thư", body: "Thông báo và chat riêng với đồng nghiệp. Số đỏ là tin chưa đọc.", placement: "left" }
  ], { title: "Bảng việc" });
})();
