(function () {
  function size(value) { return value === 'compact' || value === 'large' ? value : 'normal'; }
  try { document.documentElement.dataset.textSize = size(localStorage.getItem('ap-text-size-v1')); } catch (_) {}
  window.addEventListener('message', function (event) {
    if (event.origin !== location.origin || event.source !== window.parent || !event.data || event.data.type !== 'ap:text-size') return;
    document.documentElement.dataset.textSize = size(event.data.size);
  });
  window.addEventListener('storage', function (event) {
    if (event.key === 'ap-text-size-v1') document.documentElement.dataset.textSize = size(event.newValue);
  });
})();
