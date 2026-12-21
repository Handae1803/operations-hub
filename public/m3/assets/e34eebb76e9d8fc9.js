// ==========================================
// ADMIN USER MANAGEMENT
// ==========================================
let usersData = [];
function fetchUsers() {
  showLoading();
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run
      .withSuccessHandler(res => {
        usersData = Array.isArray(res) ? res : [];
        renderUsers();
        hideLoading();
      })
      .withFailureHandler(err => {
        hideLoading();
        showToast('Lỗi tải users: ' + (err && err.message ? err.message : err), 'error');
      })
      .getUsers();
  } else { hideLoading(); }
}
function renderUsers() {
  const tbody = document.getElementById('admin-users-tbody');
  if (!tbody) return;
  tbody.innerHTML = usersData.map(u => `
    <tr class="hover:bg-slate-50 transition-colors">
      <td class="px-4 py-2 font-medium text-slate-800">${esc(u.username)}</td>
      <td class="px-4 py-2">${esc(u.role)}${u.detail ? '<div class="text-[9px] font-mono text-violet-600 mt-0.5">' + esc(u.detail) + '</div>' : ''}</td>
      <td class="px-4 py-2 text-slate-500">${esc(u.email || '')}</td>
      <td class="px-4 py-2 text-[10px] text-violet-700">${esc(u.projects || '—')}</td>
      <td class="px-4 py-2 text-right">
        <button onclick="openUserModal('${esc(u.username)}')" class="text-violet-600 hover:text-violet-800 hover:bg-violet-50 p-1.5 rounded transition-colors"><i data-feather="edit-2" class="w-3.5 h-3.5"></i></button>
        <button onclick="deleteUser('${esc(u.username)}')" class="text-rose-600 hover:text-rose-800 hover:bg-rose-50 p-1.5 rounded transition-colors ml-1"><i data-feather="trash-2" class="w-3.5 h-3.5"></i></button>
      </td>
    </tr>
  `).join('');
  scheduleFeatherIcons();
}

// ——— Ghi nhớ mail công nợ (Excel-like) ———
let debtMailRows = [];
let debtMailProjects = [];

async function fetchDebtMailConfig() {
  if (!currentUser) return;
  try {
    const [opts, list] = await Promise.all([
      runGas('listDebtMailProjectOptions', currentUser),
      runGas('listDebtMailRecipients', currentUser)
    ]);
    debtMailProjects = (opts && opts.projects) || [];
    fillDebtMailProjectSelect_();
    if (!list || !list.success) {
      showToast((list && list.error) || 'Không tải được danh sách mail', 'error');
      return;
    }
    debtMailRows = list.rows || [];
    renderDebtMailTable();
  } catch (e) {
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

function fillDebtMailProjectSelect_() {
  const sel = document.getElementById('debt-mail-project');
  if (!sel) return;
  const prev = sel.value;
  const opts = debtMailProjects.length
    ? debtMailProjects
    : (typeof CLIENT_PROJECT_SEEDS !== 'undefined' ? CLIENT_PROJECT_SEEDS.slice() : []);
  sel.innerHTML = '<option value="">— Chọn dự án —</option>' + opts.map(function (p) {
    return '<option value="' + esc(p) + '">' + esc(p) + '</option>';
  }).join('');
  if (prev && opts.indexOf(prev) >= 0) sel.value = prev;
}

function renderDebtMailTable() {
  const tbody = document.getElementById('debt-mail-tbody');
  if (!tbody) return;
  if (!(debtMailRows || []).length) {
    tbody.innerHTML = '<tr><td colspan="6" class="px-3 py-8 text-center text-slate-400 text-[11px]">Chưa có dòng — điền phía trên rồi Save</td></tr>';
    return;
  }
  tbody.innerHTML = debtMailRows.map(function (r, i) {
    const titleCls = r.title === 'Admin'
      ? 'bg-violet-100 text-violet-800 border-violet-200'
      : 'bg-amber-100 text-amber-900 border-amber-200';
    return '<tr class="hover:bg-slate-50">' +
      '<td class="px-3 py-2 text-slate-400 tabular-nums">' + (i + 1) + '</td>' +
      '<td class="px-3 py-2 font-medium text-slate-800">' + esc(r.project) + '</td>' +
      '<td class="px-3 py-2"><span class="inline-block px-2 py-0.5 rounded border text-[10px] font-bold ' + titleCls + '">' + esc(r.title) + '</span></td>' +
      '<td class="px-3 py-2 text-slate-700">' + esc(r.email) + '</td>' +
      '<td class="px-3 py-2 text-[10px] text-slate-400">' + esc(r.updatedAt || '') + (r.updatedBy ? (' · ' + esc(r.updatedBy)) : '') + '</td>' +
      '<td class="px-3 py-2 text-right">' +
        '<button type="button" data-row="' + esc(String(r.row)) + '" onclick="deleteDebtMailRow(this.getAttribute(\'data-row\'))" class="text-rose-500 hover:text-rose-700 hover:bg-rose-50 px-2 py-1 rounded text-[11px] font-semibold">Xóa</button>' +
      '</td></tr>';
  }).join('');
}

async function saveDebtMailRow() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  const project = (document.getElementById('debt-mail-project') && document.getElementById('debt-mail-project').value || '').trim();
  const title = (document.getElementById('debt-mail-title') && document.getElementById('debt-mail-title').value || '').trim();
  const email = (document.getElementById('debt-mail-email') && document.getElementById('debt-mail-email').value || '').trim();
  if (!project) return showToast('Chọn dự án', 'error');
  if (!title) return showToast('Chọn title BM hoặc Admin', 'error');
  if (!email) return showToast('Nhập Gmail', 'error');
  try {
    showLoading('Đang lưu…');
    const res = await runGas('saveDebtMailRecipient', {
      project: project,
      title: title,
      email: email,
      enabled: true
    }, currentUser);
    hideLoading();
    if (!res || !res.success) throw new Error((res && res.error) || 'Lưu thất bại');
    showToast(res.action === 'updated' ? 'Đã cập nhật dòng' : 'Đã thêm dòng', 'success');
    const emailEl = document.getElementById('debt-mail-email');
    if (emailEl) {
      emailEl.value = '';
      emailEl.focus();
    }
    await fetchDebtMailConfig();
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

async function deleteDebtMailRow(row) {
  if (!currentUser) return;
  if (!confirm('Xóa dòng ghi nhớ mail này?')) return;
  try {
    showLoading('Đang xóa…');
    const res = await runGas('deleteDebtMailRecipient', { row: Number(row) || 0 }, currentUser);
    hideLoading();
    if (!res || !res.success) throw new Error((res && res.error) || 'Xóa thất bại');
    showToast('Đã xóa', 'success');
    await fetchDebtMailConfig();
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

const PERM_CODE_LABELS_ = {
  F1: 'F1 · Xem công nợ',
  F2: 'F2 · Pull PMS công nợ',
  F3: 'F3 · Import kế hoạch/chi tiêu',
  F4: 'F4 · Duyệt kế hoạch/chi tiêu',
  F5: 'F5 · Quản trị account',
  F6: 'F6 · Xem ngân sách/dashboard',
  F7: 'F7 · Xóa mềm / carry-over'
};
const ROLE_DEFAULT_CODES_UI_ = {
  Admin: ['F1','F2','F3','F4','F5','F6','F7'],
  Monitor: ['F1','F2','F3','F4','F6','F7'],
  'Project Manager': ['F1','F3','F4','F6'],
  'Head of Dept': ['F1','F6'],
  Viewer: ['F1','F6'],
  'Debt Viewer': ['F1','F3','F6']
};

function renderUserPermCodes_(selected) {
  const box = document.getElementById('user-perm-codes');
  if (!box) return;
  const on = {};
  String(selected || '').split(/[,;\s]+/).forEach(function (c) {
    const k = String(c || '').trim().toUpperCase();
    if (k) on[k] = true;
  });
  box.innerHTML = Object.keys(PERM_CODE_LABELS_).map(function (code) {
    return '<label class="flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">' +
      '<input type="checkbox" class="user-perm-code rounded border-slate-300 text-violet-600" data-code="' + code + '" ' +
      (on[code] ? 'checked' : '') + '>' +
      '<span>' + PERM_CODE_LABELS_[code] + '</span></label>';
  }).join('');
}

function collectUserPermCodes_() {
  const codes = [];
  document.querySelectorAll('.user-perm-code:checked').forEach(function (el) {
    codes.push(el.getAttribute('data-code'));
  });
  return codes.join(',');
}

function applyRoleDefaultCodes_() {
  const role = (document.getElementById('user-role') || {}).value || 'Viewer';
  renderUserPermCodes_((ROLE_DEFAULT_CODES_UI_[role] || []).join(','));
}

function openUserModal(username = '') {
  document.getElementById('modal-user').classList.remove('hidden');
  const u = usersData.find(x => x.username === username);
  document.getElementById('user-username').value = u ? u.username : '';
  document.getElementById('user-username').disabled = !!u;
  document.getElementById('user-password').value = '';
  document.getElementById('user-role').value = u ? u.role : 'Viewer';
  document.getElementById('user-email').value = u ? u.email : '';
  document.getElementById('user-projects').value = u ? (u.projects || '') : '';
  renderUserPermCodes_(u ? (u.detail || '') : (ROLE_DEFAULT_CODES_UI_['Viewer'] || []).join(','));
  const roleEl = document.getElementById('user-role');
  if (roleEl && !roleEl._boundPerm) {
    roleEl.addEventListener('change', function () {
      if (roleEl.value === 'Debt Viewer') renderUserPermCodes_('F1,F3,F6');
      else applyRoleDefaultCodes_();
    });
    roleEl._boundPerm = true;
  }
}
function closeUserModal() { document.getElementById('modal-user').classList.add('hidden'); }
function submitUser() {
  const payload = {
    username: document.getElementById('user-username').value.trim(),
    password: document.getElementById('user-password').value.trim(),
    role: document.getElementById('user-role').value,
    email: document.getElementById('user-email').value.trim(),
    projects: document.getElementById('user-projects').value.trim(),
    detail: collectUserPermCodes_()
  };
  if (!payload.username) return showToast('Vui lòng nhập tài khoản', 'error');
  if (payload.role === 'Debt Viewer' && !String(payload.projects || '').trim()) {
    return showToast('Debt Viewer bắt buộc nhập Project ID hoặc tên dự án', 'error');
  }
  closeUserModal(); showLoading();
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run.withSuccessHandler(res => {
      if (res.success) { showToast('Lưu user thành công!'); fetchUsers(); }
      else { hideLoading(); showToast('Lỗi: ' + res.error, 'error'); }
    }).saveUser(payload, currentUser);
  }
}

async function runVerifyDebtPermissions() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  try {
    showLoading('Đang kiểm tra phân quyền Debt Viewer…');
    const res = await runGas('verifyDebtPermissionSetup', currentUser);
    hideLoading();
    if (!res || !res.success) throw new Error((res && res.error) || 'Verify thất bại');
    const lines = (res.checks || []).map(function (c) {
      return (c.ok ? 'OK' : 'FAIL') + ' · ' + c.account + ' · ' + c.projectId +
        (c.ok ? '' : ' (' +
          [!c.exists && 'thiếu account', !c.roleOk && 'sai role', !c.scopeOk && 'sai phạm vi',
            !c.codeOk && 'sai mã F1', !c.mapOk && 'thiếu mapping DB', !c.gateOk && 'gate fail']
            .filter(Boolean).join(', ') + ')');
    });
    showToast(res.message || (res.ok ? 'OK' : 'Có lỗi'), res.ok ? 'success' : 'error');
    console.log('Debt permission checks', res);
    if (!res.ok) alert(lines.join('\n'));
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}

async function runSeedDebtViewerAccounts() {
  if (!currentUser) return showToast('Vui lòng đăng nhập', 'error');
  if (!confirm('Tạo/cập nhật 6 account Debt Viewer (Thu Duc, Lakeview, Maplecourt, Harbor, Central, Green Home)?\nPassword mặc định: Debt@123')) return;
  try {
    showLoading('Đang seed Debt Viewer…');
    const res = await runGas('seedDebtViewerAccountsForAdmin', currentUser);
    hideLoading();
    if (!res || !res.success) throw new Error((res && res.error) || 'Seed thất bại');
    showToast(res.message || 'Đã seed Debt Viewer', 'success');
    console.log('Debt Viewer seed', res);
    try { fetchUsers(); } catch (eF) { /* */ }
  } catch (e) {
    hideLoading();
    showToast(e && e.message ? e.message : String(e), 'error');
  }
}
function deleteUser(username) {
  if (username === currentUser) return showToast('Không thể xóa tài khoản đang đăng nhập', 'error');
  if (!confirm('Bạn có chắc muốn xóa tài khoản ' + username + '?')) return;
  showLoading();
  if (typeof google !== 'undefined' && google.script && google.script.run) {
    google.script.run.withSuccessHandler(res => { if(res.success){ showToast('Đã xóa user!'); fetchUsers(); } else { hideLoading(); showToast('Lỗi: '+res.error, 'error'); } }).deleteUser(username, currentUser);
  }
}
