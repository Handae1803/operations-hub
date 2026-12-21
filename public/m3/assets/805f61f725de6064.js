// ==========================================
// AUDIT LOG
// ==========================================
let auditLogData = [];
function fetchAuditLog() {
  showLoading('Đang tải nhật ký...');
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        hideLoading();
        auditLogData = (res && res.data) || [];
        renderAuditLog();
      })
      .withFailureHandler(err => {
        hideLoading();
        showToast('Lỗi tải nhật ký: ' + (err && err.message ? err.message : err), 'error');
      })
      .getAuditLog(200);
  } else {
    hideLoading();
    auditLogData = [];
    renderAuditLog();
  }
}
function renderAuditLog() {
  const tbody = document.getElementById('audit-tbody');
  if (!tbody) return;
  if (!auditLogData.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-4 py-10 text-center text-slate-400 text-xs">Chưa có bản ghi nhật ký.</td></tr>';
    return;
  }
  tbody.innerHTML = auditLogData.map(r => {
    const ts = r.Timestamp ? new Date(r.Timestamp).toLocaleString('vi-VN') : '';
    return `<tr class="hover:bg-slate-50">
      <td class="px-3 py-2 text-slate-500 whitespace-nowrap">${ts}</td>
      <td class="px-3 py-2 font-medium">${esc(r.User || '')}</td>
      <td class="px-3 py-2">${esc(r.Entity || '')}</td>
      <td class="px-3 py-2"><span class="badge badge-approved">${esc(r.Action || '')}</span></td>
      <td class="px-3 py-2 text-slate-600 max-w-[280px] truncate" title="${esc(r.Detail||'')}">${esc(r.Detail || r.EntityId || '')}</td>
      <td class="px-3 py-2 text-center">${esc(String(r.FiscalYear || ''))}</td>
    </tr>`;
  }).join('');
  scheduleFeatherIcons();
}

