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
  } else if (id === 'modal-settings') {
    loadSettingsIntoModal();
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
    <span>${message}</span>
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

function renderLedgerPagination(containerId, { total, page, totalPages, perPage, onPageFnName }) {
  const container = document.getElementById(containerId);
  if (!container) return;

  const startEntry = total === 0 ? 0 : (page - 1) * perPage + 1;
  const endEntry = Math.min(page * perPage, total);

  let pageButtons = '';
  for (let i = 1; i <= Math.min(5, totalPages); i++) {
    if (i === page) {
      pageButtons += `<button class="px-3 py-1 rounded-lg bg-indigo-700 text-white font-semibold text-[12px]">${i}</button>`;
    } else {
      pageButtons += `<button onclick="${onPageFnName}(${i})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px]">${i}</button>`;
    }
  }

  container.innerHTML = `
    <span class="text-[12px] text-slate-500">Showing <strong class="text-slate-700">${startEntry} - ${endEntry}</strong> of <strong class="text-slate-700">${total}</strong> entries</span>
    <div class="flex items-center gap-1">
      <button onclick="${onPageFnName}(${page - 1})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] disabled:opacity-40" ${page <= 1 ? 'disabled' : ''}>Previous</button>
      ${pageButtons}
      <button onclick="${onPageFnName}(${page + 1})" class="px-3 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[12px] disabled:opacity-40" ${page >= totalPages ? 'disabled' : ''}>Next</button>
    </div>
  `;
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
  const label = by === 'time'
    ? (newOrder === 'desc' ? 'Newest to Oldest' : 'Oldest to Newest')
    : (newOrder === 'desc' ? 'Highest to Lowest' : 'Lowest to Highest');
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
