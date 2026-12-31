/** Shared UI helpers, modals, dropdowns, formatting, and toast notifications. */

// =========================================================================
// 2. MODAL & DROPDOWN CONTROLS
// =========================================================================
function toggleDropdown(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const isHidden = el.classList.contains('hidden');
  document.querySelectorAll('[id^="popover-"]').forEach(p => p.classList.add('hidden'));
  if (typeof closeCustomSelectMenu === 'function') closeCustomSelectMenu(false);
  if (isHidden) el.classList.remove('hidden');
}

document.addEventListener('click', function(e) {
  if (!e.target.closest('[id^="popover-"]') && !e.target.closest('button[onclick^="toggleDropdown"]')) {
    document.querySelectorAll('[id^="popover-"]').forEach(p => p.classList.add('hidden'));
  }
});

function openModal(id) {
  if (id === 'modal-add-income' || id === 'modal-income-form') {
    openAddIncome();
    return;
  }
  if (id === 'modal-edit-income') {
    const modal = document.getElementById('modal-income-form');
    if (modal) modal.classList.remove('hidden');
    return;
  }

  const modal = document.getElementById(id);
  if (!modal) return;
  modal.classList.remove('hidden');

  if (id === 'modal-add-spending') {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const dateInput = document.getElementById('exp-date');
    if (dateInput) dateInput.value = now.toISOString().slice(0, 16);
  } else if (id === 'modal-create-bill') {
    cancelEditBillItem();
    loadShopSettings();
    loadProductsForBilling();
    renderBillItemsTable();
    calculateBillTotals();
    fetchNextBillNumber();
  }
}

function closeModal(id) {
  if (typeof closeCustomSelectMenu === 'function') closeCustomSelectMenu(false);
  if (id === 'modal-add-income' || id === 'modal-edit-income' || id === 'modal-income-form') {
    closeIncomeModal();
    return;
  }
  const modal = document.getElementById(id);
  if (modal) modal.classList.add('hidden');
  if (id === 'modal-create-bill') {
    cancelEditBillItem();
  }
}

function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  const icon = type === 'success' ? 'check_circle' : (type === 'error' ? 'error' : 'info');
  toast.innerHTML = `
    <span class="material-symbols-outlined text-[20px] text-${type === 'success' ? 'emerald-600' : (type === 'error' ? 'red-600' : 'indigo-600')}">${icon}</span>
    <span>${escapeHtml(message)}</span>
  `;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(10px)';
    toast.style.transition = 'all 0.2s ease-in';
    setTimeout(() => toast.remove(), 250);
  }, 3200);
}


function formatDateTime(dtStr) {
  if (!dtStr) return '';
  try {
    const d = new Date(dtStr.replace(' ', 'T'));
    if (isNaN(d.getTime())) return dtStr;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const month = months[d.getMonth()];
    const day = String(d.getDate()).padStart(2, '0');
    let hours = d.getHours();
    const minutes = String(d.getMinutes()).padStart(2, '0');
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${month} ${day}, ${hours}:${minutes} ${ampm}`;
  } catch (e) {
    return dtStr;
  }
}

// =========================================================================
// SHARED REUSABLE INCOME FORM ACTIONS (ADD & EDIT)
// =========================================================================

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const VALID_PER_PAGE = [10, 25, 50, 100, 200];

function normalizePerPage(val, fallback = 10) {
  const n = parseInt(val, 10);
  return VALID_PER_PAGE.includes(n) ? n : fallback;
}

function getPaymentBadgeClass(method) {
  const pm = String(method || 'Cash').trim();
  if (pm === 'UPI') return 'bg-emerald-50 text-emerald-700 border border-emerald-200';
  if (pm === 'Card') return 'bg-blue-50 text-blue-700 border border-blue-200';
  if (pm === 'NetBanking' || pm === 'Bank IMPS') return 'bg-purple-50 text-purple-700 border border-purple-200';
  return 'bg-slate-100 text-slate-700 border border-slate-200';
}

function formatCompactInr(rawVal, { decimals = 2, minExactLen = 0, roundExact = false } = {}) {
  const num = Number(rawVal || 0);
  const val = roundExact ? Math.round(num) : num;
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  const exact = roundExact
    ? `${sign}₹${abs.toLocaleString('en-IN')}`
    : `${sign}₹${abs.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
  let display = exact;
  let compact = false;
  if (abs >= 1e7) {
    display = `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
    compact = true;
  } else if (abs >= 1e5 && (!minExactLen || exact.length > minExactLen)) {
    display = `${sign}₹${(abs / 1e5).toFixed(2)} L`;
    compact = true;
  }
  return { display, exact, compact };
}

function renderLedgerPagination(containerId, { total, page, totalPages, perPage, onPageFnName, onPerPageFnName = '', label = 'entries', hideWhenEmpty = false }) {
  const container = document.getElementById(containerId);
  if (!container) return;

  if (hideWhenEmpty && total === 0) {
    container.innerHTML = '';
    return;
  }

  const safePerPage = Math.max(1, Number(perPage) || 10);
  const safeTotalPages = Math.max(1, Number(totalPages) || 1);
  const safePage = Math.min(Math.max(1, Number(page) || 1), safeTotalPages);
  const startEntry = total === 0 ? 0 : (safePage - 1) * safePerPage + 1;
  const endEntry = Math.min(safePage * safePerPage, total);

  // Sliding 5-page window centered on current page
  let winStart = Math.max(1, safePage - 2);
  let winEnd = Math.min(safeTotalPages, winStart + 4);
  if (winEnd - winStart < 4) winStart = Math.max(1, winEnd - 4);

  let pageButtons = '';
  for (let i = winStart; i <= winEnd; i++) {
    if (i === safePage) {
      pageButtons += `<button type="button" class="px-3 py-1 rounded-lg bg-indigo-700 text-white font-semibold text-[12px]">${i}</button>`;
    } else {
      pageButtons += `<button type="button" onclick="${onPageFnName}(${i})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px]">${i}</button>`;
    }
  }

  const sizeOptions = [10, 25, 50, 100, 200];
  const sizePickerHtml = onPerPageFnName ? `
    <div class="inline-flex items-center gap-1.5 pl-3 ml-1 border-l border-slate-200">
      <span class="text-[12px] text-slate-500">Rows:</span>
      <select aria-label="Rows per page" onchange="${onPerPageFnName}(this.value)"
        class="h-8 px-2.5 text-[12px] font-headline font-semibold border border-slate-200 rounded-xl bg-white text-slate-700 focus:outline-none focus:border-indigo-600 cursor-pointer">
        ${sizeOptions.map(n => `<option value="${n}" ${safePerPage === n ? 'selected' : ''}>${n}</option>`).join('')}
      </select>
    </div>
  ` : '';

  container.innerHTML = `
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-[12px] text-slate-500">Showing <strong class="text-slate-700">${startEntry} - ${endEntry}</strong> of <strong class="text-slate-700">${total}</strong> ${escapeHtml(label)}</span>
      ${sizePickerHtml}
    </div>
    <div class="flex items-center gap-1">
      <button type="button" onclick="${onPageFnName}(${safePage - 1})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] disabled:opacity-40" ${safePage <= 1 ? 'disabled' : ''}>Previous</button>
      ${pageButtons}
      <button type="button" onclick="${onPageFnName}(${safePage + 1})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] disabled:opacity-40" ${safePage >= safeTotalPages ? 'disabled' : ''}>Next</button>
    </div>
  `;

  if (typeof initCustomSelects === 'function') {
    try {
      initCustomSelects(container);
    } catch (err) {
      console.error('Custom select init failed:', err);
    }
  }
}

function bindEnterSearch(inputId, applyFn) {
  const el = document.getElementById(inputId);
  if (!el) return;
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      applyFn();
    }
  });
}

function computeDatePresetRange(preset) {
  const today = new Date();
  const formatYMD = (d) => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  let start = '';
  let end = formatYMD(today);

  if (preset === 'today') {
    start = end;
  } else if (preset === '7days' || preset === 'week') {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7);
    start = formatYMD(d);
  } else if (preset === 'month') {
    const d = new Date(today.getFullYear(), today.getMonth(), 1);
    start = formatYMD(d);
  } else if (preset === 'all') {
    start = '';
    end = '';
  }
  return { start, end };
}

function setInputPairValues(idA, idB, valA, valB, onUpdated) {
  const elA = document.getElementById(idA);
  const elB = document.getElementById(idB);
  if (elA) elA.value = valA !== null && valA !== undefined ? valA : '';
  if (elB) elB.value = valB !== null && valB !== undefined ? valB : '';
  if (onUpdated) onUpdated();
}

function toggleLedgerSort({ sliceState, by, syncFn, loadFn }) {
  const newOrder = (sliceState.sortBy === by && sliceState.sortOrder === 'asc') ? 'desc' : (sliceState.sortBy === by ? 'asc' : 'desc');
  sliceState.sortBy = by;
  sliceState.sortOrder = newOrder;
  syncFn();
  sliceState.page = 1;
  loadFn();
  let label;
  if (by === 'time') {
    label = newOrder === 'desc' ? 'Newest to Oldest' : 'Oldest to Newest';
  } else if (by === 'id') {
    label = newOrder === 'desc' ? 'ID: High to Low' : 'ID: Low to High';
  } else if (by === 'bill') {
    label = newOrder === 'desc' ? 'Bill #: High to Low' : 'Bill #: Low to High';
  } else {
    label = newOrder === 'desc' ? 'Highest to Lowest' : 'Lowest to Highest';
  }
  showToast(`Sorted by ${label}`);
}

function syncSortColumnIcons(columnMap, activeBy, activeOrder) {
  Object.entries(columnMap).forEach(([key, elId]) => {
    const el = document.getElementById(elId);
    if (!el) return;
    if (activeBy === key) {
      el.textContent = activeOrder === 'desc' ? 'arrow_downward' : 'arrow_upward';
      el.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else {
      el.textContent = 'unfold_more';
      el.className = 'material-symbols-outlined text-[15px] text-slate-300';
    }
  });
}

let _confirmResolve = null;

function _closeConfirmModal(result) {
  const modal = document.getElementById('modal-confirm-action');
  if (modal) modal.classList.add('hidden');
  document.removeEventListener('keydown', _handleConfirmKeydown);
  const resolver = _confirmResolve;
  _confirmResolve = null;
  if (resolver) resolver(Boolean(result));
}

function _handleConfirmKeydown(e) {
  if (e.key === 'Escape') {
    e.preventDefault();
    _closeConfirmModal(false);
  }
}

function showConfirmModal({
  title = 'Confirm Action?',
  badge = '',
  sub = '',
  message = '',
  warning = '',
  confirmLabel = 'Confirm',
  confirmIcon = 'delete',
  tone = 'red',
} = {}) {
  if (_confirmResolve) _closeConfirmModal(false);
  if (typeof closeCustomSelectMenu === 'function') closeCustomSelectMenu(false);

  const modal = document.getElementById('modal-confirm-action');
  if (!modal) return Promise.resolve(false);

  const iconRing = document.getElementById('confirm-modal-icon-ring');
  const iconEl = document.getElementById('confirm-modal-icon');
  const titleEl = document.getElementById('confirm-modal-title');
  const metaEl = document.getElementById('confirm-modal-meta');
  const badgeEl = document.getElementById('confirm-modal-badge');
  const subEl = document.getElementById('confirm-modal-sub');
  const msgEl = document.getElementById('confirm-modal-message');
  const warnEl = document.getElementById('confirm-modal-warning');
  const warnTextEl = document.getElementById('confirm-modal-warning-text');
  const okBtn = document.getElementById('confirm-modal-ok-btn');
  const okIcon = document.getElementById('confirm-modal-ok-icon');
  const okLabel = document.getElementById('confirm-modal-ok-label');
  const cancelBtn = document.getElementById('confirm-modal-cancel-btn');
  const closeBtn = document.getElementById('confirm-modal-close-btn');

  titleEl.textContent = title;
  msgEl.textContent = message;
  iconEl.textContent = confirmIcon;
  okIcon.textContent = confirmIcon;
  okLabel.textContent = confirmLabel;

  const hasMeta = Boolean(badge || sub);
  metaEl.classList.toggle('hidden', !hasMeta);
  badgeEl.textContent = badge;
  badgeEl.classList.toggle('hidden', !badge);
  subEl.textContent = sub;
  subEl.classList.toggle('hidden', !sub);

  warnEl.classList.toggle('hidden', !warning);
  if (warning) warnTextEl.textContent = warning;

  if (tone === 'green') {
    iconRing.className = 'w-11 h-11 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0';
    okBtn.className = 'px-4 py-2 rounded-xl border border-emerald-600 bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-headline font-semibold transition-all flex items-center gap-1.5';
  } else {
    iconRing.className = 'w-11 h-11 rounded-full bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0';
    okBtn.className = 'px-4 py-2 rounded-xl border border-rose-600 bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-headline font-semibold transition-all flex items-center gap-1.5';
  }

  okBtn.onclick = () => _closeConfirmModal(true);
  cancelBtn.onclick = () => _closeConfirmModal(false);
  closeBtn.onclick = () => _closeConfirmModal(false);
  modal.onclick = (e) => {
    if (e.target === modal) _closeConfirmModal(false);
  };

  modal.classList.remove('hidden');
  document.addEventListener('keydown', _handleConfirmKeydown);
  setTimeout(() => (tone === 'green' ? okBtn : cancelBtn).focus(), 0);

  return new Promise((resolve) => {
    _confirmResolve = resolve;
  });
}
