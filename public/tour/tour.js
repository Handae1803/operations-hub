/*
 * Demo Property Spotlight Tour — hướng dẫn từng bước (coach marks), không phụ thuộc thư viện.
 * Dùng chung cho Hub (React) và các phân hệ nhúng cùng nguồn (/m3, /m4).
 *
 *   apTour.register("hub:home", [{ target: '[data-tour="x"]', title: "…", body: "…", hint: "…" }], { title: "…" })
 *   apTour.start("hub:home", { onEnd: function (result) {} })  // hoặc apTour.start([...steps])
 *   apTour.hasSeen(id) · apTour.reset(id?) · apTour.setUser(userId) · apTour.on("openTab", fn)
 *
 * Bước: { target?, title, body, hint?, placement?: top|bottom|left|right, before?: "tên:đối số", waitFor?: ms, optional?: true }
 *   - target: bộ chọn CSS; có thể liệt kê nhiều bộ chọn cách nhau bằng dấu phẩy theo thứ tự ưu tiên, lấy phần tử ĐANG HIỆN đầu tiên.
 *   - before: "click:<bộ chọn>" (bấm, chỉ dùng cho nút chuyển tab) và "open:<bộ chọn>" (mở <details>) là hook dựng sẵn; tên khác gọi hàm đăng ký bằng apTour.on(tên, fn) và phát sự kiện "aptour:before".
 *   - Không thấy target: bước optional bị bỏ qua; bước khác hiện ở giữa màn hình kèm ghi chú (missingNote nếu có, ví dụ khi thiếu quyền).
 * Văn bản gốc tiếng Việt; EN/KO tra trong /tour/i18n.json theo ngôn ngữ của bộ dịch chung (apI18n).
 */
(function (root) {
  "use strict";
  if (root.apTour && root.apTour.version) return;
  var VERSION = "18";
  var SIDES = ["bottom", "top", "right", "left"];
  var OPPOSITE = { bottom: "top", top: "bottom", left: "right", right: "left" };
  var LANG_INDEX = { en: 0, ko: 1 };

  /* ---------- Hàm thuần (kiểm thử được bằng node) ---------- */
  function seenKey(user) {
    var id = user === null || user === undefined ? "" : String(user).trim();
    id = id.replace(/[^A-Za-z0-9._@-]/g, "_").slice(0, 80);
    return "apTour:seen:" + (id || "guest");
  }
  function clamp(value, low, high) { return high < low ? low : Math.min(Math.max(value, low), high); }
  /**
   * Vị trí thẻ so với vùng sáng. rect/card/view theo tọa độ khung nhìn.
   * Thử hướng ưu tiên, rồi hướng ngược lại, rồi các hướng còn lại; không hướng nào vừa thì đặt trong khung nhìn ở đáy.
   */
  function computePlacement(rect, card, view, preferred, options) {
    var gap = options && options.gap !== undefined ? options.gap : 14;
    var margin = options && options.margin !== undefined ? options.margin : 12;
    if (!rect) return { placement: "center", top: Math.round(Math.max(margin, (view.height - card.height) / 2)), left: Math.round(Math.max(margin, (view.width - card.width) / 2)), arrow: null };
    var space = {
      top: rect.top - gap - margin,
      bottom: view.height - (rect.top + rect.height) - gap - margin,
      left: rect.left - gap - margin,
      right: view.width - (rect.left + rect.width) - gap - margin
    };
    var fits = function (side) {
      return side === "top" || side === "bottom"
        ? space[side] >= card.height && view.width - 2 * margin >= card.width
        : space[side] >= card.width && view.height - 2 * margin >= card.height;
    };
    var order = [];
    if (SIDES.indexOf(preferred) >= 0) order.push(preferred, OPPOSITE[preferred]);
    for (var s = 0; s < SIDES.length; s++) if (order.indexOf(SIDES[s]) < 0) order.push(SIDES[s]);
    var side = null;
    for (var i = 0; i < order.length; i++) if (fits(order[i])) { side = order[i]; break; }
    var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2, top, left, arrow;
    if (!side) {
      left = clamp(cx - card.width / 2, margin, view.width - margin - card.width);
      return { placement: "inside", top: Math.round(Math.max(margin, view.height - margin - card.height)), left: Math.round(left), arrow: null };
    }
    if (side === "bottom" || side === "top") {
      top = side === "bottom" ? rect.top + rect.height + gap : rect.top - gap - card.height;
      left = clamp(cx - card.width / 2, margin, view.width - margin - card.width);
      arrow = clamp(cx - left, 18, card.width - 18);
    } else {
      left = side === "right" ? rect.left + rect.width + gap : rect.left - gap - card.width;
      top = clamp(cy - card.height / 2, margin, view.height - margin - card.height);
      arrow = clamp(cy - top, 18, card.height - 18);
    }
    return { placement: side, top: Math.round(top), left: Math.round(left), arrow: Math.round(arrow) };
  }
  /** Vùng sáng: khung phần tử nới thêm pad, cắt theo khung nhìn. */
  function spotlightRect(rect, view, pad) {
    var p = pad === undefined ? 6 : pad;
    var top = Math.max(0, rect.top - p), left = Math.max(0, rect.left - p);
    var bottom = Math.min(view.height, rect.top + rect.height + p), right = Math.min(view.width, rect.left + rect.width + p);
    return { top: top, left: left, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }
  /** Bottom sheet chuyển lên đầu màn hình khi vùng sáng nằm dưới chỗ thẻ chiếm và phía trên còn đủ chỗ. */
  function sheetOnTop(rect, cardHeight, viewHeight, inset) {
    if (!rect) return false;
    var sheetTop = viewHeight - (inset || 0) - cardHeight;
    if (rect.top + rect.height <= sheetTop - 8) return false;
    // Che vùng sáng: lên trên nếu vừa chỗ, hoặc khi vùng sáng nằm ở nửa dưới của khung (khung nhúng thấp).
    return rect.top >= cardHeight + 8 || rect.top + rect.height / 2 > (viewHeight - (inset || 0)) / 2;
  }
  function parseHook(value) {
    if (!value || typeof value !== "string") return null;
    var at = value.indexOf(":");
    return at < 0 ? { name: value.trim(), arg: "" } : { name: value.slice(0, at).trim(), arg: value.slice(at + 1).trim() };
  }
  function format(template, args) {
    return String(template).replace(/\{(\d)\}/g, function (_, n) { return args[Number(n)] === undefined ? "" : String(args[Number(n)]); });
  }
  function normalizeSteps(steps) {
    if (!Array.isArray(steps)) return [];
    return steps.filter(function (step) { return step && typeof step === "object" && typeof step.title === "string"; });
  }

  /* ---------- Trạng thái ---------- */
  var doc = root.document;
  var registry = {}, hooks = {}, state = null, dict = null, dictLoading = null, explicitUser = null, bottomInset = 0;

  function storage(kind) { try { return root[kind] || null; } catch (e) { return null; } }
  function currentUser() {
    if (explicitUser) return explicitUser;
    var session = storage("sessionStorage");
    try { var saved = session && session.getItem("apTour:user"); if (saved) return saved; } catch (e) {}
    return "";
  }
  function readSeen() {
    var local = storage("localStorage");
    try { var list = JSON.parse((local && local.getItem(seenKey(currentUser()))) || "[]"); return Array.isArray(list) ? list.filter(function (x) { return typeof x === "string"; }) : []; } catch (e) { return []; }
  }
  function writeSeen(list) {
    var local = storage("localStorage");
    try { if (local) local.setItem(seenKey(currentUser()), JSON.stringify(list.slice(-200))); } catch (e) {}
  }
  function markSeen(id) { if (!id) return; var list = readSeen(); if (list.indexOf(id) < 0) { list.push(id); writeSeen(list); } }

  /* ---------- Ngôn ngữ ---------- */
  function currentLang() {
    var api = root.apI18n;
    if (api && (api.lang === "en" || api.lang === "ko" || api.lang === "vi")) return api.lang;
    var match = doc && doc.cookie ? doc.cookie.match(/(?:^|; )ap_lang=(vi|en|ko)/) : null;
    return match ? match[1] : "vi";
  }
  function loadDict() {
    if (dict) return Promise.resolve(true);
    if (dictLoading) return dictLoading;
    if (typeof root.fetch !== "function") return Promise.resolve(false);
    var timer = null;
    dictLoading = Promise.race([
      root.fetch("/tour/i18n.json?v=" + VERSION, { credentials: "same-origin" }).then(function (r) { if (r.ok === false) throw new Error("http"); return r.json(); }),
      new Promise(function (_, reject) { timer = root.setTimeout(function () { reject(new Error("timeout")); }, 5000); })
    ]).then(function (data) {
      if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("invalid");
      dict = data; return true;
    }).catch(function () { return false; }).then(function (ok) { if (timer) root.clearTimeout(timer); dictLoading = null; return ok; });
    return dictLoading;
  }
  function t(text) {
    var lang = currentLang();
    if (lang === "vi" || !dict || !text) return text;
    var hit = dict[String(text).replace(/\s+/g, " ").trim()];
    return (hit && hit[LANG_INDEX[lang]]) || text;
  }

  /* ---------- DOM ---------- */
  function visible(el) {
    if (!el || !el.getClientRects || !el.getClientRects().length) return false;
    var r = el.getBoundingClientRect();
    if (r.width < 1 && r.height < 1) return false;
    var view = el.ownerDocument && el.ownerDocument.defaultView || root;
    var style = view.getComputedStyle ? view.getComputedStyle(el) : null;
    return !style || (style.visibility !== "hidden" && style.display !== "none");
  }
  /**
   * "frame:<bộ chọn>" tìm trong khung nhúng cùng nguồn của trang (Hub: #noi-dung iframe), để một tour chạy ở Hub
   * vừa chỉ thanh chức năng của Hub vừa chỉ nội dung trong khung. Trang không có khung nhúng thì tìm ngay trong trang.
   */
  function frameElement() {
    var frame = doc.querySelector("#noi-dung iframe");
    try { return frame && frame.contentDocument && frame.contentDocument.body ? frame : null; } catch (e) { return null; }
  }
  /** Khung phần tử theo tọa độ của trang chạy tour (cộng vị trí khung nhúng nếu phần tử nằm trong khung). */
  function rectOf(node) {
    var r = node.getBoundingClientRect(), top = r.top, left = r.left;
    if (node.ownerDocument !== doc) {
      var frame = frameElement();
      if (frame && frame.contentDocument === node.ownerDocument) { var f = frame.getBoundingClientRect(); top += f.top + frame.clientTop; left += f.left + frame.clientLeft; }
    }
    return { top: top, left: left, width: r.width, height: r.height, bottom: top + r.height };
  }
  /** Tách danh sách bộ chọn theo dấu phẩy cấp ngoài cùng (bỏ qua dấu phẩy trong [], (), chuỗi). */
  function splitSelectors(selector) {
    var parts = [], depth = 0, quote = "", start = 0;
    for (var i = 0; i < selector.length; i++) {
      var ch = selector[i];
      if (quote) { if (ch === "\\") i++; else if (ch === quote) quote = ""; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if (ch === "[" || ch === "(") depth++;
      else if (ch === "]" || ch === ")") depth--;
      else if (ch === "," && depth === 0) { parts.push(selector.slice(start, i).trim()); start = i + 1; }
    }
    parts.push(selector.slice(start).trim());
    return parts.filter(Boolean);
  }
  /** Bộ chọn liệt kê theo thứ tự ưu tiên: lấy phần tử đang hiện đầu tiên của bộ chọn đầu tiên có kết quả. */
  function findTarget(selector) {
    if (!selector) return null;
    var groups = splitSelectors(selector);
    for (var g = 0; g < groups.length; g++) {
      var list, group = groups[g], scope = doc;
      if (group.indexOf("frame:") === 0) {
        group = group.slice(6).trim();
        var frame = frameElement();
        if (frame) scope = frame.contentDocument;
      }
      try { list = scope.querySelectorAll(group); } catch (e) { continue; }
      for (var i = 0; i < list.length; i++) if (visible(list[i])) return list[i];
    }
    return null;
  }
  function reducedMotion() { try { return root.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } }
  function sheetMode() { try { return root.matchMedia("(max-width: 640px)").matches; } catch (e) { return false; } }
  function el(tag, cls, attrs) {
    var node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (attrs) for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) node.setAttribute(k, attrs[k]);
    return node;
  }
  var uid = 0;
  function build() {
    uid++;
    var titleId = "ap-tour-title-" + uid, bodyId = "ap-tour-body-" + uid;
    var wrap = el("div", "ap-tour", { "data-no-translate": "" });
    var blockers = [0, 1, 2, 3].map(function () { var b = el("div", "ap-tour-block"); wrap.appendChild(b); return b; });
    var hole = el("div", "ap-tour-hole", { "aria-hidden": "true" });
    var card = el("div", "ap-tour-card", { role: "dialog", "aria-modal": "true", "aria-labelledby": titleId, "aria-describedby": bodyId, tabindex: "-1" });
    var arrow = el("div", "ap-tour-arrow", { "aria-hidden": "true" });
    var head = el("div", "ap-tour-head");
    var count = el("span", "ap-tour-count");
    var close = el("button", "ap-tour-close", { type: "button" });
    close.textContent = "×";
    head.appendChild(count); head.appendChild(close);
    var title = el("h2", "ap-tour-title", { id: titleId });
    var body = el("div", "ap-tour-body", { id: bodyId });
    var progress = el("div", "ap-tour-progress", { "aria-hidden": "true" });
    var bar = el("span");
    progress.appendChild(bar);
    var actions = el("div", "ap-tour-actions");
    var skip = el("button", "ap-tour-skip", { type: "button" });
    var back = el("button", "ap-tour-back", { type: "button" });
    var next = el("button", "ap-tour-next", { type: "button" });
    actions.appendChild(skip); actions.appendChild(back); actions.appendChild(next);
    [arrow, head, title, body, progress, actions].forEach(function (n) { card.appendChild(n); });
    var live = el("div", "ap-tour-live", { "aria-live": "polite", role: "status" });
    wrap.appendChild(hole); wrap.appendChild(card); wrap.appendChild(live);
    close.addEventListener("click", function () { end(false); });
    skip.addEventListener("click", function () { end(false); });
    back.addEventListener("click", function () { go(-1); });
    next.addEventListener("click", function () { go(1); });
    doc.body.appendChild(wrap);
    return { wrap: wrap, blockers: blockers, hole: hole, card: card, arrow: arrow, count: count, close: close, title: title, body: body, bar: bar, skip: skip, back: back, next: next, live: live };
  }

  function renderText(step, missing) {
    var ui = state.ui, total = state.steps.length, index = state.index;
    ui.count.textContent = format(t("Bước {0}/{1}"), [index + 1, total]);
    ui.close.setAttribute("aria-label", t("Đóng hướng dẫn"));
    ui.close.setAttribute("title", t("Đóng hướng dẫn (Esc)"));
    ui.title.textContent = t(step.title);
    ui.body.textContent = "";
    var p = el("p"); p.textContent = t(step.body || ""); if (step.body) ui.body.appendChild(p);
    if (step.hint) { var hint = el("p", "ap-tour-try"); var b = el("b"); b.textContent = t("Thử ngay:") + " "; hint.appendChild(b); hint.appendChild(doc.createTextNode(t(step.hint))); ui.body.appendChild(hint); }
    if (missing) { var note = el("p", "ap-tour-note"); note.textContent = t(step.missingNote || "Phần này chưa hiện trên màn hình của bạn (do quyền, dữ liệu hoặc cỡ màn hình). Bạn vẫn có thể đọc hướng dẫn rồi bấm Tiếp."); ui.body.appendChild(note); }
    ui.bar.style.width = Math.round(((index + 1) / total) * 100) + "%";
    ui.skip.textContent = t("Bỏ qua");
    ui.back.textContent = t("Quay lại");
    ui.back.disabled = index === 0;
    ui.next.textContent = index === total - 1 ? t("Hoàn tất") : t("Tiếp");
    ui.live.textContent = format(t("Bước {0}/{1}"), [index + 1, total]) + ": " + t(step.title);
  }

  function layout() {
    if (!state || !state.ui) return;
    var ui = state.ui, view = { width: root.innerWidth, height: root.innerHeight };
    var target = state.target && state.target.isConnected && visible(state.target) ? state.target : null;
    var sheet = sheetMode();
    ui.card.classList.toggle("is-sheet", sheet);
    ui.wrap.classList.toggle("no-target", !target);
    var rect = null;
    if (target) {
      var r = rectOf(target);
      rect = spotlightRect({ top: r.top, left: r.left, width: r.width, height: r.height }, view, 6);
      ui.hole.style.cssText = "top:" + rect.top + "px;left:" + rect.left + "px;width:" + rect.width + "px;height:" + rect.height + "px";
      var b = ui.blockers;
      b[0].style.cssText = "top:0;left:0;right:0;height:" + rect.top + "px";
      b[1].style.cssText = "top:" + (rect.top + rect.height) + "px;left:0;right:0;bottom:0";
      b[2].style.cssText = "top:" + rect.top + "px;left:0;width:" + rect.left + "px;height:" + rect.height + "px";
      b[3].style.cssText = "top:" + rect.top + "px;left:" + (rect.left + rect.width) + "px;right:0;height:" + rect.height + "px";
    } else {
      ui.hole.style.cssText = "";
      ui.blockers[0].style.cssText = "inset:0";
      for (var i = 1; i < 4; i++) ui.blockers[i].style.cssText = "display:none";
    }
    if (sheet) {
      ui.card.style.top = ""; ui.card.style.left = "";
      // Thanh dưới của trang chủ có thể che đáy khung nhúng; vùng sáng cố định (ngăn kéo) bị thẻ che thì đưa thẻ lên trên.
      ui.card.style.maxHeight = "";
      var cardHeight = ui.card.offsetHeight;
      var top = sheetOnTop(rect, cardHeight, view.height, bottomInset);
      ui.card.classList.toggle("is-sheet-top", top);
      ui.card.style.bottom = top ? "" : bottomInset + "px";
      // Khung thấp: thu chiều cao thẻ cho khỏi che vùng sáng, phần chữ cuộn bên trong.
      var free = !rect ? 0 : top ? rect.top - 8 : view.height - bottomInset - (rect.top + rect.height) - 8;
      ui.card.style.maxHeight = rect && free < cardHeight ? Math.max(150, free) + "px" : "";
      ui.card.setAttribute("data-placement", "sheet");
      return;
    }
    var size = { width: ui.card.offsetWidth, height: ui.card.offsetHeight };
    var pos = computePlacement(rect, size, view, state.steps[state.index].placement, { gap: 14, margin: 12 });
    ui.card.style.top = pos.top + "px";
    ui.card.style.left = pos.left + "px";
    ui.card.setAttribute("data-placement", pos.placement);
    if (pos.arrow === null) ui.arrow.style.cssText = "display:none";
    else ui.arrow.style.cssText = pos.placement === "top" || pos.placement === "bottom" ? "left:" + pos.arrow + "px" : "top:" + pos.arrow + "px";
  }
  function scheduleLayout() {
    if (!state || state.frame) return;
    state.frame = root.requestAnimationFrame(function () { if (state) { state.frame = 0; layout(); } });
  }
  function bringIntoView(target) {
    var sheet = sheetMode(), html = doc.documentElement;
    var reserved = sheet && state.ui ? Math.min(state.ui.card.offsetHeight || 0, root.innerHeight * 0.55) + bottomInset : 0;
    var r = rectOf(target), bottomLimit = root.innerHeight - reserved;
    if (r.top >= 8 && r.bottom <= bottomLimit - 8) return;
    state.scrollPadding = state.scrollPadding === undefined ? html.style.scrollPaddingBottom : state.scrollPadding;
    html.style.scrollPaddingBottom = reserved ? reserved + 16 + "px" : state.scrollPadding;
    try { target.scrollIntoView({ block: r.height > bottomLimit - 16 ? "start" : "center", inline: "nearest", behavior: reducedMotion() ? "auto" : "smooth" }); }
    catch (e) { target.scrollIntoView(); }
  }

  function runHook(step) {
    var hook = parseHook(step.before);
    if (!hook) return Promise.resolve();
    try {
      if (hook.name === "click" || hook.name === "open") {
        var node = null;
        try { node = doc.querySelector(hook.arg); } catch (e) { node = null; }
        if (node && hook.name === "open") { if ("open" in node) node.open = true; }
        else if (node && typeof node.click === "function") node.click();
      } else {
        if (typeof root.CustomEvent === "function") root.dispatchEvent(new root.CustomEvent("aptour:before", { detail: { name: hook.name, arg: hook.arg, step: step } }));
        if (typeof hooks[hook.name] === "function") return Promise.resolve(hooks[hook.name](hook.arg, step)).catch(function () {});
      }
    } catch (e) {}
    return Promise.resolve();
  }
  function waitForTarget(step) {
    var limit = typeof step.waitFor === "number" ? Math.max(0, Math.min(step.waitFor, 8000)) : step.before ? 1500 : 250;
    var started = Date.now();
    return new Promise(function (resolve) {
      (function poll() {
        var found = step.target ? findTarget(step.target) : null;
        if (found || !step.target || Date.now() - started >= limit) { resolve(found); return; }
        root.setTimeout(poll, 80);
      })();
    });
  }

  function show(index, direction) {
    if (!state) return;
    var token = ++state.token;
    var step = state.steps[index];
    if (!step) { end(true); return; }
    state.ui.wrap.classList.add("is-busy");
    runHook(step).then(function () { return waitForTarget(step); }).then(function (target) {
      if (!state || token !== state.token) return;
      state.ui.wrap.classList.remove("is-busy");
      if (step.target && !target && step.optional && !step.missingNote) {
        var nextIndex = index + (direction < 0 ? -1 : 1);
        if (nextIndex < 0) nextIndex = index + 1;
        if (nextIndex >= state.steps.length) { if (direction < 0) return; end(true); return; }
        show(nextIndex, direction);
        return;
      }
      state.index = index;
      state.target = target;
      renderText(step, !!(step.target && !target));
      layout();
      if (target) bringIntoView(target);
      layout();
      try { state.ui.card.focus({ preventScroll: true }); } catch (e) { state.ui.card.focus(); }
    });
  }
  function go(delta) {
    if (!state) return;
    var next = state.index + delta;
    if (next < 0) return;
    if (next >= state.steps.length) { end(true); return; }
    show(next, delta);
  }

  function onKey(event) {
    if (!state) return;
    var inCard = state.ui.card.contains(event.target);
    var typing = !inCard && event.target && event.target.closest && event.target.closest("input,textarea,select,[contenteditable='true']");
    if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); end(false); return; }
    if (typing) return;
    if (event.key === "ArrowRight" || event.key === "PageDown") { event.preventDefault(); go(1); }
    else if (event.key === "ArrowLeft" || event.key === "PageUp") { event.preventDefault(); go(-1); }
    else if (event.key === "Tab" && inCard) {
      var nodes = Array.prototype.filter.call(state.ui.card.querySelectorAll("button:not([disabled])"), visible);
      if (!nodes.length) return;
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (event.shiftKey && (doc.activeElement === first || doc.activeElement === state.ui.card)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && doc.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  }
  function onLangChange() {
    if (!state) return;
    var refresh = function () { if (state && state.steps[state.index]) { renderText(state.steps[state.index], !!(state.steps[state.index].target && !state.target)); layout(); } };
    if (currentLang() === "vi") refresh(); else loadDict().then(refresh);
  }
  function onMessage(event) { if (event.origin === root.location.origin && event.data && event.data.type === "ap:lang") root.setTimeout(onLangChange, 0); }

  function end(completed) {
    if (!state) return;
    var finished = state;
    state = null;
    if (finished.frame) root.cancelAnimationFrame(finished.frame);
    root.clearInterval(finished.watch);
    root.removeEventListener("resize", scheduleLayout);
    root.removeEventListener("scroll", scheduleLayout, true);
    doc.removeEventListener("keydown", onKey, true);
    root.removeEventListener("message", onMessage);
    if (finished.langObserver) finished.langObserver.disconnect();
    if (finished.scrollPadding !== undefined) doc.documentElement.style.scrollPaddingBottom = finished.scrollPadding;
    if (finished.ui && finished.ui.wrap.parentNode) finished.ui.wrap.parentNode.removeChild(finished.ui.wrap);
    doc.documentElement.classList.remove("ap-tour-open");
    if (finished.id) markSeen(finished.id);
    var restore = finished.returnFocus;
    if (restore && restore.isConnected && typeof restore.focus === "function") { try { restore.focus({ preventScroll: true }); } catch (e) {} }
    var result = { id: finished.id, completed: !!completed, step: finished.index, total: finished.steps.length };
    if (typeof finished.onEnd === "function") { try { finished.onEnd(result); } catch (e) {} }
    if (typeof root.CustomEvent === "function") root.dispatchEvent(new root.CustomEvent("aptour:end", { detail: result }));
  }

  function start(source, options) {
    var opts = options || {};
    var id = typeof source === "string" ? source : opts.id || "";
    var entry = typeof source === "string" ? registry[source] : null;
    var steps = normalizeSteps(entry ? entry.steps : source);
    if (!steps.length || !doc || !doc.body) return false;
    if (state) end(false);
    state = { id: id, steps: steps, index: 0, token: 0, target: null, onEnd: opts.onEnd, returnFocus: doc.activeElement, frame: 0 };
    var begin = function () {
      if (!state || state.steps !== steps) return;
      state.ui = build();
      doc.documentElement.classList.add("ap-tour-open");
      root.addEventListener("resize", scheduleLayout);
      root.addEventListener("scroll", scheduleLayout, true);
      doc.addEventListener("keydown", onKey, true);
      root.addEventListener("message", onMessage);
      if (typeof root.MutationObserver === "function") { state.langObserver = new root.MutationObserver(onLangChange); state.langObserver.observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] }); }
      state.watch = root.setInterval(scheduleLayout, 400);
      show(Math.max(0, Math.min(opts.startAt || 0, steps.length - 1)), 1);
    };
    if (currentLang() === "vi") begin(); else loadDict().then(begin);
    return true;
  }

  root.apTour = {
    version: VERSION,
    start: start,
    end: function () { end(false); },
    next: function () { go(1); },
    back: function () { go(-1); },
    register: function (id, steps, meta) {
      if (!id) return;
      var list = Array.isArray(steps) ? steps : steps && Array.isArray(steps.steps) ? steps.steps : [];
      registry[id] = { steps: normalizeSteps(list), title: (meta && meta.title) || (steps && steps.title) || "" };
    },
    get: function (id) { var entry = registry[id]; return entry ? { id: id, title: entry.title, steps: entry.steps.slice() } : null; },
    list: function () { return Object.keys(registry); },
    hasSeen: function (id) { return readSeen().indexOf(id) >= 0; },
    markSeen: markSeen,
    reset: function (id) { if (id) writeSeen(readSeen().filter(function (x) { return x !== id; })); else { var local = storage("localStorage"); try { if (local) local.removeItem(seenKey(currentUser())); } catch (e) {} } },
    setUser: function (user) {
      explicitUser = user ? String(user) : null;
      var session = storage("sessionStorage");
      try { if (session) { if (explicitUser) session.setItem("apTour:user", explicitUser); else session.removeItem("apTour:user"); } } catch (e) {}
    },
    /** Số px ở đáy khung bị trang chứa che (thanh điều hướng điện thoại của Hub). */
    setBottomInset: function (px) { bottomInset = Math.max(0, Math.min(Number(px) || 0, 200)); if (state) scheduleLayout(); },
    on: function (name, fn) { if (name && typeof fn === "function") hooks[name] = fn; },
    get active() { return state ? { id: state.id, index: state.index, total: state.steps.length } : null; },
    _test: { seenKey: seenKey, computePlacement: computePlacement, spotlightRect: spotlightRect, parseHook: parseHook, sheetOnTop: sheetOnTop, splitSelectors: splitSelectors, format: format, normalizeSteps: normalizeSteps }
  };
})(window);
