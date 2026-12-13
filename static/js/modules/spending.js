/** Spending Summary, Expense Ledger CRUD, and Spending Filter Controllers. */

// =========================================================================
// 5. SPENDING DETAILS LOGIC
// =========================================================================
async function loadSpendingSummary() {
  try {
    const res = await fetch('/api/summary/spending');
    if (!res.ok) return;
    const data = await res.json();

    const todaySpendEl = document.getElementById('spending-today-val');
    if (todaySpendEl) todaySpendEl.textContent = `₹${data.today_spend.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    const todayDescEl = document.getElementById('spending-today-desc');
    if (todayDescEl) todayDescEl.textContent = data.today_desc;

    const monthSpendEl = document.getElementById('spending-month-val');
    if (monthSpendEl) monthSpendEl.textContent = `₹${data.this_month_spend.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    const monthPctEl = document.getElementById('spending-month-pct');
    if (monthPctEl) {
      const color = data.is_spend_reduction ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-rose-50 text-rose-700 border-rose-200';
      monthPctEl.className = `px-2 py-0.5 rounded-full text-[10px] font-bold border ${color}`;
      monthPctEl.textContent = `${data.pct_vs_last_month > 0 ? '+' : ''}${data.pct_vs_last_month}%`;
    }

    const txCountEl = document.getElementById('spending-tx-count');
    if (txCountEl) txCountEl.textContent = data.month_transactions_count;
  } catch (err) {
    console.error("Failed to load spending summary", err);
  }
}

async function loadSpendingRecords() {
  const tbody = document.getElementById('spending-table-body');
  if (!tbody) return;

  const params = new URLSearchParams({
    page: state.spending.page,
    per_page: state.spending.perPage,
    search: state.spending.search,
    start_date: state.spending.startDate,
    end_date: state.spending.endDate,
    min_amt: state.spending.minAmt,
    max_amt: state.spending.maxAmt,
    sort_by: state.spending.sortBy || 'time',
    sort_order: state.spending.sortOrder || 'desc',
    payment_methods: (state.spending.paymentMethods && state.spending.paymentMethods.length > 0) ? state.spending.paymentMethods.join(',') : '',
    categories: (state.spending.categories && state.spending.categories.length > 0) ? state.spending.categories.join(',') : ''
  });

  try {
    const res = await fetch(`/api/expenses?${params.toString()}`);
    if (!res.ok) throw new Error("Network error");
    const data = await res.json();

    if (data.items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="py-8 text-center text-slate-400 font-body">
            No expense records found.
          </td>
        </tr>
      `;
      renderSpendingPagination(0, 1, 1);
      return;
    }

    tbody.innerHTML = data.items.map(item => {
      let badgeColor = 'bg-slate-100 text-slate-700 border border-slate-200/60';
      switch (item.category) {
        case 'Stationery Items': badgeColor = 'bg-indigo-50 text-indigo-700 border border-indigo-200/60'; break;
        case 'Paper': badgeColor = 'bg-amber-50 text-amber-800 border border-amber-200/60'; break;
        case 'Photo Sheets': badgeColor = 'bg-emerald-50 text-emerald-700 border border-emerald-200/60'; break;
        case 'Spirals': badgeColor = 'bg-sky-50 text-sky-700 border border-sky-200/60'; break;
        case 'Service Charges': badgeColor = 'bg-blue-50 text-blue-700 border border-blue-200/60'; break;
        case 'Toner / Ink': badgeColor = 'bg-rose-50 text-rose-700 border border-rose-200/60'; break;
        case 'EB Bill': badgeColor = 'bg-purple-50 text-purple-700 border border-purple-200/60'; break;
        case 'Shop Rent': badgeColor = 'bg-slate-100 text-slate-800 border border-slate-300/60'; break;
      }

      return `
        <tr class="hover:bg-slate-50/60 transition-colors">
          <td class="py-3.5 px-4 font-mono text-slate-500 font-medium">#${item.exp_number}</td>
          <td class="py-3.5 px-4 text-slate-900">${formatDateTime(item.expense_date)}</td>
          <td class="py-3.5 px-4 text-right font-headline font-bold text-rose-600">₹${item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="py-3.5 px-4">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${badgeColor}">${item.category}</span>
            <div class="text-[11px] text-slate-500 truncate max-w-[220px] mt-0.5" title="${item.description || item.payee || ''}">${item.description ? item.description : (item.payee ? '<span class="text-slate-400">Payee:</span> ' + item.payee : '-')}</div>
          </td>
          <td class="py-3.5 px-4">
            <span class="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-700">${item.payment_method}</span>
          </td>
          <td class="py-3.5 px-4 text-right">
            <div class="inline-flex items-center gap-1">
              <button onclick="openEditExpense(${item.id})" title="Edit Expense" class="p-1 text-slate-400 hover:text-indigo-700 rounded"><span class="material-symbols-outlined text-[18px]">edit</span></button>
              <button onclick="confirmDeleteExpense(${item.id}, '${item.exp_number}')" title="Delete" class="p-1 text-slate-400 hover:text-red-600 rounded"><span class="material-symbols-outlined text-[18px]">delete</span></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    renderSpendingPagination(data.total_records, data.page, data.total_pages);
  } catch (err) {
    console.error("Failed to load expenses:", err);
    tbody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-red-500 font-medium">Failed to load expenses.</td></tr>`;
  }
}

function renderSpendingPagination(total, page, totalPages) {
  renderLedgerPagination('spending-pagination', {
    total,
    page,
    totalPages,
    perPage: state.spending.perPage,
    onPageFnName: 'changeSpendingPage',
  });
}

function changeSpendingPage(newPage) {
  if (newPage < 1) return;
  state.spending.page = newPage;
  loadSpendingRecords();
}

async function handleSpendingSubmit(e) {
  e.preventDefault();
  const data = {
    expense_date: document.getElementById('exp-date').value,
    category: document.getElementById('exp-cat').value,
    description: document.getElementById('exp-desc').value,
    amount: parseFloat(document.getElementById('exp-amount').value) || 0,
    payment_method: document.getElementById('exp-pay-method').value,
    payee: document.getElementById('exp-payee').value
  };

  try {
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error("Failed to save expense");
    const result = await res.json();

    showToast(`Expense #${result.exp_number} recorded.`);
    closeModal('modal-add-spending');
    loadSpendingSummary();
    loadSpendingRecords();
  } catch (err) {
    showToast("Error recording expense", "error");
  }
}

async function confirmDeleteExpense(id, expCode) {
  if (!confirm(`Are you sure you want to move expense record ${expCode} to the Recycle Bin? All original details will be safely preserved.`)) return;

  try {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Failed to move expense to Recycle Bin");
    const data = await res.json();
    showToast(data.message || `Expense ${expCode} moved to Recycle Bin.`);
    loadSpendingSummary();
    loadSpendingRecords();
    updateRecycleBadge();
  } catch (err) {
    showToast("Error moving expense to Recycle Bin", "error");
  }
}

async function openEditExpense(id) {
  try {
    const res = await fetch(`/api/expenses/${id}`);
    if (!res.ok) throw new Error("Could not fetch expense details");
    const item = await res.json();

    document.getElementById('edit-exp-id').value = item.id;
    const badge = document.getElementById('edit-exp-badge');
    if (badge) badge.textContent = `#${item.exp_number}`;

    document.getElementById('edit-exp-date').value = toDatetimeLocal(item.expense_date);
    document.getElementById('edit-exp-cat').value = item.category;
    document.getElementById('edit-exp-desc').value = item.description || '';
    document.getElementById('edit-exp-amount').value = item.amount;
    document.getElementById('edit-exp-pay-method').value = item.payment_method;
    document.getElementById('edit-exp-payee').value = item.payee || '';

    openModal('modal-edit-expense');
  } catch (err) {
    showToast("Error loading expense details", "error");
  }
}

async function handleEditExpenseSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('edit-exp-id').value;
  const data = {
    expense_date: document.getElementById('edit-exp-date').value,
    category: document.getElementById('edit-exp-cat').value,
    description: document.getElementById('edit-exp-desc').value.trim(),
    amount: parseFloat(document.getElementById('edit-exp-amount').value) || 0,
    payment_method: document.getElementById('edit-exp-pay-method').value,
    payee: document.getElementById('edit-exp-payee').value.trim()
  };

  try {
    const res = await fetch(`/api/expenses/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Failed to update expense");

    showToast(`Expense #${result.exp_number} updated!`);
    closeModal('modal-edit-expense');
    loadSpendingSummary();
    loadSpendingRecords();
  } catch (err) {
    showToast(err.message || "Error updating expense", "error");
  }
}

// Spending Filtering & Staging Helpers
function setupSpendingFilters() {
  bindEnterSearch('spending-search', applySpendingFilters);
}

// Preset helper: sets dates in input fields without fetching
function setSpendingDatePreset(preset) {
  const { start, end } = computeDatePresetRange(preset);
  setInputPairValues('filter-exp-start-date', 'filter-exp-end-date', start, end, updateSpendingFilterTriggerLabels);
}

function clearSpendingTimeInputs() {
  setInputPairValues('filter-exp-start-date', 'filter-exp-end-date', '', '', updateSpendingFilterTriggerLabels);
}

function applySpendingTimeFilter() {
  applySpendingFilters();
}

function clearSpendingTimeFilter() {
  clearSpendingTimeInputs();
  applySpendingFilters();
}

// Amount presets helper: sets min/max in input fields without fetching
function setSpendingAmountRange(min, max) {
  setInputPairValues('filter-exp-min-amt', 'filter-exp-max-amt', min, max, updateSpendingFilterTriggerLabels);
}

function clearSpendingAmountInputs() {
  setInputPairValues('filter-exp-min-amt', 'filter-exp-max-amt', '', '', updateSpendingFilterTriggerLabels);
}

function applySpendingAmountFilter() {
  applySpendingFilters();
}

function clearSpendingAmountFilter() {
  clearSpendingAmountInputs();
  applySpendingFilters();
}

// Payment method helpers (Cash, UPI, Card)
function selectAllSpendingPaymentModes(all) {
  ['filter-exp-pm-cash', 'filter-exp-pm-upi', 'filter-exp-pm-card'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.checked = !!all;
  });
}

function applySpendingCategoryFilter() {
  applySpendingFilters();
}

function toggleSpendingSort(by) {
  toggleLedgerSort({
    sliceState: state.spending,
    by,
    syncFn: syncSpendingSortUI,
    loadFn: loadSpendingRecords,
  });
}

function syncSpendingSortUI() {
  syncSortColumnIcons(
    { time: 'col-sort-spend-time', amount: 'col-sort-spend-amt' },
    state.spending.sortBy || 'time',
    state.spending.sortOrder || 'desc'
  );
}

// Master Apply for Spending
function applySpendingFilters() {
  // 1. Search
  const searchInput = document.getElementById('spending-search');
  state.spending.search = searchInput ? searchInput.value.trim() : '';

  // 2. Dates
  const startEl = document.getElementById('filter-exp-start-date');
  const endEl = document.getElementById('filter-exp-end-date');
  state.spending.startDate = startEl ? startEl.value : '';
  state.spending.endDate = endEl ? endEl.value : '';

  // 3. Amounts
  const minEl = document.getElementById('filter-exp-min-amt');
  const maxEl = document.getElementById('filter-exp-max-amt');
  state.spending.minAmt = minEl ? minEl.value : '';
  state.spending.maxAmt = maxEl ? maxEl.value : '';

  // 4. Payment Modes (Cash, UPI, Card)
  const payModes = [];
  ['Cash', 'UPI', 'Card'].forEach(pm => {
    const el = document.getElementById(`filter-exp-pm-${pm.toLowerCase()}`);
    if (el && el.checked) payModes.push(pm);
  });
  state.spending.paymentMethods = payModes.length > 0 ? payModes : ['Cash', 'UPI', 'Card'];

  // 5. Categories
  const checkboxes = document.querySelectorAll('#popover-spend-cat input[type="checkbox"]');
  const selected = [];
  checkboxes.forEach(cb => {
    if (cb.checked) selected.push(cb.value);
  });
  state.spending.categories = selected.length > 0 ? selected : ['Stationery Items', 'Paper', 'Photo Sheets', 'Spirals', 'Service Charges', 'Toner / Ink', 'EB Bill', 'Shop Rent'];

  // Close open popovers
  ['popover-spend-time', 'popover-spend-amt', 'popover-spend-pay', 'popover-spend-cat'].forEach(id => {
    const p = document.getElementById(id);
    if (p && !p.classList.contains('hidden')) p.classList.add('hidden');
  });

  // Update button badge labels
  updateSpendingFilterTriggerLabels();

  state.spending.page = 1;
  syncSpendingSortUI();
  loadSpendingRecords();
  showToast("Spending filters applied");
}

function updateSpendingFilterTriggerLabels() {
  const timeLabel = document.getElementById('spending-time-btn-label');
  if (timeLabel) {
    const sEl = document.getElementById('filter-exp-start-date');
    const eEl = document.getElementById('filter-exp-end-date');
    const s = sEl ? sEl.value : '';
    const e = eEl ? eEl.value : '';
    if (s && e && s === e) timeLabel.textContent = 'Time: Today';
    else if (s && e) timeLabel.textContent = `Time: ${s} to ${e}`;
    else if (s) timeLabel.textContent = `Time: From ${s}`;
    else if (e) timeLabel.textContent = `Time: Up to ${e}`;
    else timeLabel.textContent = 'Time Period';
  }

  const amtLabel = document.getElementById('spending-amt-btn-label');
  if (amtLabel) {
    const minEl = document.getElementById('filter-exp-min-amt');
    const maxEl = document.getElementById('filter-exp-max-amt');
    const min = minEl ? minEl.value : '';
    const max = maxEl ? maxEl.value : '';
    if (min && max) amtLabel.textContent = `₹${min} - ₹${max}`;
    else if (min) amtLabel.textContent = `≥ ₹${min}`;
    else if (max) amtLabel.textContent = `≤ ₹${max}`;
    else amtLabel.textContent = 'Amount Range';
  }

  const payLabel = document.getElementById('spending-pay-btn-label');
  if (payLabel) {
    const pms = [];
    ['Cash', 'UPI', 'Card'].forEach(pm => {
      const el = document.getElementById(`filter-exp-pm-${pm.toLowerCase()}`);
      if (el && el.checked) pms.push(pm);
    });
    if (pms.length === 3) payLabel.textContent = 'Payment: All';
    else if (pms.length === 0) payLabel.textContent = 'Payment: None';
    else payLabel.textContent = `Payment: ${pms.join(', ')}`;
  }

  const catLabel = document.getElementById('spending-cat-btn-label');
  if (catLabel) {
    const cbs = document.querySelectorAll('#popover-spend-cat input[type="checkbox"]');
    const checked = Array.from(cbs).filter(c => c.checked);
    if (checked.length === cbs.length) catLabel.textContent = 'Categories: All';
    else if (checked.length === 0) catLabel.textContent = 'Categories: None';
    else if (checked.length === 1) catLabel.textContent = `Category: ${checked[0].value}`;
    else catLabel.textContent = `Categories: ${checked.length}/${cbs.length}`;
  }
}

function resetSpendingFilters() {
  state.spending = {
    page: 1,
    perPage: 10,
    search: '',
    categories: ['Stationery Items', 'Paper', 'Photo Sheets', 'Spirals', 'Service Charges', 'Toner / Ink', 'EB Bill', 'Shop Rent'],
    minAmt: '',
    maxAmt: '',
    startDate: '',
    endDate: '',
    paymentMethods: ['Cash', 'UPI', 'Card'],
    sortBy: 'time',
    sortOrder: 'desc'
  };

  const searchInput = document.getElementById('spending-search');
  if (searchInput) searchInput.value = '';
  const startEl = document.getElementById('filter-exp-start-date');
  if (startEl) startEl.value = '';
  const endEl = document.getElementById('filter-exp-end-date');
  if (endEl) endEl.value = '';
  const minEl = document.getElementById('filter-exp-min-amt');
  if (minEl) minEl.value = '';
  const maxEl = document.getElementById('filter-exp-max-amt');
  if (maxEl) maxEl.value = '';

  selectAllSpendingPaymentModes(true);

  const checkboxes = document.querySelectorAll('#popover-spend-cat input[type="checkbox"]');
  checkboxes.forEach(cb => { cb.checked = true; });

  updateSpendingFilterTriggerLabels();
  syncSpendingSortUI();
  loadSpendingRecords();
  showToast("Spending filters reset");
}
