/*
 * Bộ dịch giao diện Demo Property: Tiếng Việt (gốc) → English / 한국어.
 * Dùng chung cho Hub và các phân hệ nhúng (Tài chính, Giao việc).
 * Tra từ điển /i18n/dict.json theo đúng câu tiếng Việt hiển thị; câu có biến dùng mẫu {0}, {1}.
 * Không dịch: ô nhập liệu, vùng soạn thảo, mã, phần tử có data-no-translate, dữ liệu người dùng không có trong từ điển.
 */
(function () {
  if (window.apI18n) return;
  var VERSION = "36";
  var LANG_INDEX = { en: 0, ko: 1 };
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  var SKIP = "script,style,textarea,code,pre,kbd,[data-no-translate],[contenteditable=\"true\"]";
  var dict = null, patterns = [], loading = null, lang = "vi", observer = null;
  var retryTimer = null, retryAttempt = 0;
  var original = new WeakMap(), written = new WeakMap(), attrOriginal = new WeakMap();

  function readLang() {
    var match = document.cookie.match(/(?:^|; )ap_lang=(vi|en|ko)/);
    if (match) return match[1];
    try { var saved = localStorage.getItem("apLang"); if (saved === "en" || saved === "ko" || saved === "vi") return saved; } catch (e) {}
    return "vi";
  }
  function escapeRe(text) { return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  function load() {
    if (dict) return Promise.resolve(true);
    if (loading) return loading;
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timeout = controller ? window.setTimeout(function () { controller.abort(); }, 8000) : null;
    loading = Promise.resolve().then(function () {
      return fetch("/i18n/dict.json?v=" + VERSION, { credentials: "same-origin", signal: controller ? controller.signal : undefined });
    }).then(function (r) {
      if (r.ok === false) throw new Error("Dictionary HTTP error");
      return r.json();
    }).then(function (data) {
      if (!data || Array.isArray(data) || typeof data !== "object" || !Array.isArray(data["Tài khoản"])) throw new Error("Invalid dictionary");
      var nextPatterns = [];
      Object.keys(data).forEach(function (key) {
        if (!Array.isArray(data[key]) || data[key].length !== 2 || data[key].some(function (text) { return typeof text !== "string" || !text.trim(); })) throw new Error("Invalid dictionary entry");
        if (key.indexOf("{0}") < 0) return;
        // "{0} việc", "{0} tỷ"…: chỉ khớp khi {0} là số, tránh dịch nhầm "Hội thoại công việc".
        var numeric = /^\{0\} \S+( ₫)?$/.test(key);
        var source = "^" + escapeRe(key).replace(/\\\{(\d)\\\}/g, numeric ? "([+-]?[\\d.,]+)" : "(.+?)") + "$";
        nextPatterns.push({ re: new RegExp(source), key: key });
      });
      nextPatterns.sort(function (a, b) { return b.key.length - a.key.length; });
      dict = data; patterns = nextPatterns;
      return true;
    }).catch(function () {
      // Không giữ một từ điển rỗng sau lỗi mạng: lần sau vẫn tải lại được.
      return false;
    }).then(function (ok) {
      if (timeout !== null) window.clearTimeout(timeout);
      loading = null;
      return ok;
    });
    return loading;
  }
  function translate(text) {
    if (lang === "vi" || !dict) return text;
    var core = text.replace(/\s+/g, " ").trim();
    if (!core) return text;
    if (!dict[core] && !/[À-ỹĐđ]/.test(core) && !/^[+-]?[\d.,]+\s/.test(core)) return text;
    var index = LANG_INDEX[lang], hit = dict[core], out = hit && hit[index];
    if (!out) {
      for (var i = 0; i < patterns.length; i++) {
        var m = core.match(patterns[i].re);
        if (!m) continue;
        var target = dict[patterns[i].key][index];
        if (!target) break;
        if (lang === "en") {
          var singular = { items: "item", rows: "row", projects: "project", groups: "group", codes: "code", units: "unit", requests: "request", records: "record", tasks: "task", people: "person", tickets: "ticket", points: "point", rounds: "round", days: "day", months: "month", years: "year", versions: "version", files: "file", photos: "photo" };
          for (var countIndex = 0; countIndex < m.length - 1; countIndex++) {
            if (m[countIndex + 1] !== "1") continue;
            target = target.replace(new RegExp("(\\{" + countIndex + "\\}\\s+)(" + Object.keys(singular).join("|") + ")\\b", "g"), function (_, prefix, word) { return prefix + singular[word]; });
          }
        }
        var money = /^\{0\} (?:tr|tỷ|triệu|nghìn)(?: ₫)?$/.test(patterns[i].key);
        out = target.replace(/\{(\d)\}/g, function (_, n) {
          var v = m[Number(n) + 1];
          if (v === undefined) return "";
          // Chỉ định dạng số của các đơn vị tiền đã nhận diện; không chạm mã căn,
          // ngày giờ, số tài khoản hoặc giá trị trong ô nhập liệu.
          if (money && n === "0" && /^[+-]?[\d.,]+$/.test(v)) {
            var vietnameseNumber = /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(v);
            var plainDecimal = /^[+-]?\d+\.\d+$/.test(v);
            var value = vietnameseNumber ? Number(v.replace(/\./g, "").replace(",", ".")) : plainDecimal ? Number(v) : NaN;
            var decimals = (v.split(vietnameseNumber ? "," : ".")[1] || "").length;
            if (Number.isFinite(value) && decimals <= 6) return new Intl.NumberFormat(lang === "ko" ? "ko-KR" : "en-GB", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(value);
          }
          return translate(v);
        });
        break;
      }
    }
    if (!out) return text;
    var lead = text.match(/^\s*/)[0], tail = text.match(/\s*$/)[0];
    return lead + out + tail;
  }
  function skipped(node) {
    var el = node.nodeType === 1 ? node : node.parentElement;
    return !el || !!el.closest(SKIP);
  }
  function applyText(node) {
    if (skipped(node)) return;
    var current = node.nodeValue;
    var source = original.has(node) && written.get(node) === current ? original.get(node) : current;
    original.set(node, source);
    var next = translate(source);
    written.set(node, next);
    if (next !== current) node.nodeValue = next;
  }
  function applyAttrs(el) {
    if (skipped(el)) return;
    var store = attrOriginal.get(el) || {};
    for (var i = 0; i < ATTRS.length; i++) {
      var name = ATTRS[i], value = el.getAttribute(name);
      if (value === null) continue;
      var memo = store[name];
      var source = memo && memo.written === value ? memo.source : value;
      var next = translate(source);
      store[name] = { source: source, written: next };
      if (next !== value) el.setAttribute(name, next);
    }
    attrOriginal.set(el, store);
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { applyText(root); return; }
    if (root.nodeType !== 1 && root.nodeType !== 9 && root.nodeType !== 11) return;
    if (root.nodeType === 1) applyAttrs(root);
    var walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var node;
    while ((node = walker.nextNode())) { if (node.nodeType === 3) applyText(node); else applyAttrs(node); }
  }
  function observe() {
    if (observer || !document.body) return;
    observer = new MutationObserver(function (records) {
      if (lang === "vi") return;
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        if (r.type === "characterData") applyText(r.target);
        else if (r.type === "attributes") applyAttrs(r.target);
        else for (var j = 0; j < r.addedNodes.length; j++) walk(r.addedNodes[j]);
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    if (document.head) observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  }
  function done() { document.documentElement.classList.remove("i18n-pending"); }
  function clearRetry() {
    if (retryTimer !== null) window.clearTimeout(retryTimer);
    retryTimer = null;
  }
  function scheduleRetry() {
    if (lang === "vi" || dict || retryTimer !== null) return;
    var delay = Math.min(1000 * Math.pow(3, retryAttempt++), 30000);
    retryTimer = window.setTimeout(function () {
      retryTimer = null;
      if (lang === "vi" || dict) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) { scheduleRetry(); return; }
      applyLanguage();
    }, delay);
  }
  function applyLanguage() {
    var title = document.querySelector("head > title");
    if (lang === "vi") { walk(document.body); walk(title); done(); return Promise.resolve(true); }
    return load().then(function (ok) {
      if (ok) { clearRetry(); retryAttempt = 0; walk(document.body); walk(title); observe(); }
      else scheduleRetry();
      done();
      return ok;
    });
  }
  function setLang(next) {
    lang = next === "en" || next === "ko" ? next : "vi";
    document.documentElement.lang = lang;
    clearRetry(); retryAttempt = 0;
    return applyLanguage();
  }
  window.apI18n = { setLang: setLang, translate: function (text) { return translate(text); }, get lang() { return lang; } };

  // Hộp thoại gốc của trình duyệt không nằm trong DOM. Chỉ dịch lời nhắc;
  // giữ nguyên giá trị nhập mặc định và kết quả đồng ý/hủy.
  ["alert", "confirm", "prompt"].forEach(function (name) {
    var nativeDialog = window[name];
    if (typeof nativeDialog !== "function") return;
    window[name] = function () {
      var args = Array.prototype.slice.call(arguments);
      if (args.length) args[0] = translate(String(args[0]));
      return nativeDialog.apply(window, args);
    };
  });

  // Phân hệ Tài chính có bộ dịch riêng (setLanguage) thay chuỗi từng phần, dễ ra câu lẫn hai thứ tiếng.
  // Giữ phân hệ ở tiếng Việt gốc và để từ điển chung dịch nguyên câu.
  function nativeVietnamese() {
    if (typeof window.setLanguage !== "function") return;
    try { if (window.currentLang !== "vi" || localStorage.getItem("demoPropertyLang") !== "vi") window.setLanguage("vi"); } catch (e) {}
  }

  // Trong phân hệ nhúng: nhận lệnh đổi ngôn ngữ từ Hub.
  window.addEventListener("message", function (event) {
    if (event.origin !== location.origin || !event.data || event.data.type !== "ap:lang") return;
    setLang(event.data.lang);
  });
  window.addEventListener("online", function () {
    if (lang === "vi" || dict) return;
    clearRetry(); retryAttempt = 0;
    applyLanguage();
  });

  // Hub (React) tự gọi apI18n.setLang sau khi trang đã hydrate để tránh lệch nội dung; phân hệ nhúng thì tự khởi động.
  function start() { nativeVietnamese(); setLang(readLang()); }
  if (window.parent !== window) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start(); }
})();
