(function () {
  function paint(theme) {
    document.documentElement.dataset.theme = theme;
    // Chart canvases do not inherit CSS text colors. Refresh labels on theme change.
    var styles = getComputedStyle(document.documentElement);
    var text = styles.getPropertyValue('--mut').trim();
    var ink = styles.getPropertyValue('--tx').trim();
    var line = styles.getPropertyValue('--line').trim();
    var card = styles.getPropertyValue('--card').trim();
    if (window.echarts) document.querySelectorAll('[_echarts_instance_]').forEach(function (element) {
      var chart = window.echarts.getInstanceByDom(element);
      if (!chart || chart.isDisposed()) return;
      var current = chart.getOption();
      var next = {
        backgroundColor: 'transparent',
        textStyle: { color: text },
        legend: { textStyle: { color: text } },
        tooltip: { backgroundColor: card, borderColor: line, textStyle: { color: ink } }
      };
      ['xAxis', 'yAxis'].forEach(function (key) {
        if (current[key]) next[key] = current[key].map(function () { return { axisLabel: { color: text }, axisLine: { lineStyle: { color: line } }, splitLine: { lineStyle: { color: line } } }; });
      });
      if (current.series) next.series = current.series.map(function (item) {
        return item && item.type === 'pie' ? { itemStyle: { borderColor: card } } : {};
      });
      chart.setOption(next);
    });
    var Chart = window.Chart;
    if (!Chart || !Chart.instances) return;
    Object.values(Chart.instances).forEach(function (chart) {
      if (chart.options.plugins && chart.options.plugins.legend && chart.options.plugins.legend.labels) chart.options.plugins.legend.labels.color = text;
      Object.values(chart.options.scales || {}).forEach(function (scale) {
        if (scale.ticks) scale.ticks.color = text;
        if (scale.grid) scale.grid.color = line;
      });
      chart.update('none');
    });
  }
  function savedTheme() {
    var mode;
    try { mode = localStorage.getItem('ap-appearance-v2'); } catch (error) {}
    return mode === 'dark' || (mode === 'system' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }
  paint(savedTheme());
  window.hubPaintTheme = function () { paint(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'); };
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== window.parent || !event.data || event.data.type !== 'ap:theme') return;
    if (event.data.theme === 'light' || event.data.theme === 'dark') paint(event.data.theme);
  });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { paint(savedTheme()); });
  window.addEventListener('storage', function (event) { if (event.key === 'ap-appearance-v2') paint(savedTheme()); });
  document.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('[onclick]') : null;
    var action = button && button.getAttribute('onclick');
    var match = action && /(?:switchTab|setView)\(['"]([^'"]+)['"]\)/.exec(action);
    if (match && window.parent !== window) window.parent.postMessage({ type: 'ap:navigate', id: match[1] }, location.origin);
  });
  // Mark figures that have no data yet ("chưa có", "—") so CSS can show them quietly
  // instead of in large coloured digits that read like real numbers.
  var EMPTY = /^(chưa có|chưa có số liệu|chưa đủ dữ liệu|—|-|–|n\/a)$/i;
  function markEmpty(root) {
    var nodes = (root && root.querySelectorAll ? root : document).querySelectorAll('[id^="kpi-"], [id^="fp-"], [id^="dash-"], .tabular-nums, .debt-hero-kpi b, .debt-mini-kpi b');
    for (var i = 0; i < nodes.length; i++) {
      var node = nodes[i];
      if (node.children.length) continue;
      if (EMPTY.test((node.textContent || '').trim())) node.setAttribute('data-ap-empty', '');
      else node.removeAttribute('data-ap-empty');
    }
  }
  var pending = 0;
  function schedule() { if (pending) return; pending = requestAnimationFrame(function () { pending = 0; markEmpty(document); }); }
  function startEmptyWatch() {
    markEmpty(document);
    new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  }
  if (document.body) startEmptyWatch(); else document.addEventListener('DOMContentLoaded', startEmptyWatch);
})();
