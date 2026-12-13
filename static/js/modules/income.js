/** Today Summary, Income Ledger CRUD, and Income Filter Controllers. */

// =========================================================================
// 3. TODAY'S SUMMARY METRICS & INCOME LOGIC
// =========================================================================
async function loadTodaySummary() {
  try {
    const res = await fetch('/api/summary/today');
    if (!res.ok) return;
    const data = await res.json();

    const todayIncEl = document.getElementById('today-income-val');
    if (todayIncEl) todayIncEl.textContent = `₹${data.today_income.toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;

    const pctEl = document.getElementById('today-income-pct');
    if (pctEl) {
      const arrow = data.is_increase ? 'arrow_upward' : 'arrow_downward';
      const color = data.is_increase ? 'text-emerald-600' : 'text-rose-600';
      pctEl.className = `text-[11px] font-mono ${color} font-semibold flex items-center gap-0.5 mt-0.5`;
      pctEl.innerHTML = `<span class="material-symbols-outlined text-[14px]">${arrow}</span> ${data.pct_vs_yesterday > 0 ? '+' : ''}${data.pct_vs_yesterday}% vs yesterday`;
    }

    const txCountEl = document.getElementById('today-tx-count');
    if (txCountEl) txCountEl.textContent = data.transactions_count;

    const pmSumEl = document.getElementById('today-pm-summary');
    if (pmSumEl) pmSumEl.textContent = data.payment_methods_summary;

    const billsCountEl = document.getElementById('today-bills-count');
    if (billsCountEl) billsCountEl.textContent = data.bills_count;

    const unpaidValEl = document.getElementById('unpaid-bills-val');
    if (unpaidValEl) {
      unpaidValEl.textContent = `₹${(data.unpaid_total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
    }

    const unpaidCountEl = document.getElementById('unpaid-bills-count');
    if (unpaidCountEl) {
      const count = data.unpaid_count || 0;
      const countText = count === 1 ? '1 unpaid bill' : `${count} unpaid bills`;
      const dotColor = count > 0 ? 'bg-amber-500' : 'bg-slate-400';
      unpaidCountEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${dotColor}"></span><span>${countText}</span>`;
    }
  } catch (err) {
    console.error("Failed to load today's summary:", err);
  }
}

async function loadIncomeRecords() {
  const tbody = document.getElementById('income-table-body');
  if (!tbody) return;

  const params = new URLSearchParams({
    page: state.income.page,
    per_page: state.income.perPage,
    search: state.income.search,
    start_date: state.income.startDate,
    end_date: state.income.endDate,
    min_amt: state.income.minAmt,
    max_amt: state.income.maxAmt,
    sort_by: state.income.sortBy || 'time',
    sort_order: state.income.sortOrder || 'desc',
    payment_methods: (state.income.paymentMethods && state.income.paymentMethods.length > 0) ? state.income.paymentMethods.join(',') : '',
    payment_status: state.income.paymentStatus || '',
    categories: (state.income.categories && state.income.categories.length > 0) ? state.income.categories.join(',') : ''
  });

  try {
    const res = await fetch(`/api/income?${params.toString()}`);
    if (!res.ok) throw new Error("Network error");
    const data = await res.json();

    // Automatically update Unpaid Bills counter card if present in response
    if (data.unpaid_total !== undefined) {
      const unpaidValEl = document.getElementById('unpaid-bills-val');
      if (unpaidValEl) {
        unpaidValEl.textContent = `₹${Number(data.unpaid_total).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
      }
      const unpaidCountEl = document.getElementById('unpaid-bills-count');
      if (unpaidCountEl) {
        const count = data.unpaid_count || 0;
        const countText = count === 1 ? '1 unpaid bill' : `${count} unpaid bills`;
        const dotColor = count > 0 ? 'bg-amber-500' : 'bg-slate-400';
        unpaidCountEl.innerHTML = `<span class="w-1.5 h-1.5 rounded-full ${dotColor}"></span><span>${countText}</span>`;
      }
    }

    if (data.items.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" class="py-8 text-center text-slate-400 font-body">
            No income transactions found for the current search/filters.
          </td>
        </tr>
      `;
      renderIncomePagination(0, 1, 1);
      return;
    }

    tbody.innerHTML = data.items.map(item => {
      const catClass = item.category === 'Xerox Services' ? 'bg-indigo-50 text-indigo-700' :
                       (item.category === 'Product Sales' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700');
      const payClass = item.payment_method === 'UPI' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                       (item.payment_method === 'Card' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-700');
      const isPaid = (item.payment_status || 'Paid') === 'Paid';
      const statusBadge = isPaid
        ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 select-none cursor-default"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Paid</span>`
        : `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 select-none cursor-default"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Not Paid</span>`;

      return `
        <tr class="hover:bg-slate-50/60 transition-colors">
          <td class="py-3.5 px-4 font-mono text-slate-500 font-medium">#${item.tx_number}</td>
          <td class="py-3.5 px-4 text-slate-900">${formatDateTime(item.created_at)}</td>
          <td class="py-3.5 px-4 font-mono font-semibold text-indigo-700">
            ${item.bill_number ? `<button onclick="viewPrintBill('${item.bill_id}')" class="hover:underline">${item.bill_number}</button>` : '<span class="text-slate-400 font-normal">—</span>'}
          </td>
          <td class="py-3.5 px-4">
            <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${catClass}">${item.category}</span>
            <div class="text-[11px] text-slate-500 truncate max-w-[200px] mt-0.5" title="${item.description}">${item.description}</div>
          </td>
          <td class="py-3.5 px-4 text-right font-headline font-bold text-slate-900">₹${item.amount.toLocaleString('en-IN', { minimumFractionDigits: 2 })}</td>
          <td class="py-3.5 px-4">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold ${payClass}">${item.payment_method}</span>
          </td>
          <td class="py-3.5 px-4">
            ${statusBadge}
          </td>
          <td class="py-3.5 px-4 text-right">
            <div class="inline-flex items-center gap-1">
              ${item.bill_id ? `<button onclick="viewPrintBill('${item.bill_id}', false)" title="Print Invoice" class="p-1 text-slate-400 hover:text-indigo-700 rounded"><span class="material-symbols-outlined text-[18px]">print</span></button>` : ''}
              <button onclick="openEditIncome(${item.id})" title="Edit Transaction" class="p-1 text-slate-400 hover:text-indigo-700 rounded"><span class="material-symbols-outlined text-[18px]">edit</span></button>
              <button onclick="confirmDeleteIncome(${item.id}, '${item.tx_number}')" title="Delete" class="p-1 text-slate-400 hover:text-red-600 rounded"><span class="material-symbols-outlined text-[18px]">delete</span></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    renderIncomePagination(data.total_records, data.page, data.total_pages);
  } catch (err) {
    console.error("Failed to load income records:", err);
    tbody.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-red-500 font-medium">Failed to load transactions. Check local server.</td></tr>`;
  }
}

function renderIncomePagination(total, page, totalPages) {
  renderLedgerPagination('income-pagination', {
    total,
    page,
    totalPages,
    perPage: state.income.perPage,
    onPageFnName: 'changeIncomePage',
  });
}

function changeIncomePage(newPage) {
  if (newPage < 1) return;
  state.income.page = newPage;
  loadIncomeRecords();
}

function calcIncomeFormTotal() {
  const rate = parseFloat(document.getElementById('inc-form-rate')?.value) || 0;
  const disc = parseFloat(document.getElementById('inc-form-disc')?.value) || 0;
  const total = Math.max(0, rate - disc);
  const display = document.getElementById('inc-form-total-display');
  if (display) display.textContent = `₹${total.toFixed(2)}`;
  return total;
}

function closeIncomeModal() {
  const modal = document.getElementById('modal-income-form');
  if (modal) modal.classList.add('hidden');
}

function toDatetimeLocal(str) {
  if (!str) return '';
  return str.replace(' ', 'T').substring(0, 16);
}

function openAddIncome() {
  const form = document.getElementById('income-shared-form');
  if (form) form.reset();

  document.getElementById('inc-form-id').value = '';

  const titleEl = document.getElementById('income-modal-title');
  if (titleEl) titleEl.textContent = 'New Income Entry';

  const iconEl = document.getElementById('income-modal-icon');
  if (iconEl) iconEl.textContent = 'add_circle';

  const badgeEl = document.getElementById('income-modal-tx-badge');
  if (badgeEl) {
    badgeEl.textContent = '';
    badgeEl.classList.add('hidden');
  }

  const submitLabel = document.getElementById('inc-form-submit-label');
  if (submitLabel) submitLabel.textContent = 'Save Income';

  // Set default datetime to now (local timezone)
  const now = new Date();
  now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  const dateInput = document.getElementById('inc-form-date');
  if (dateInput) dateInput.value = now.toISOString().slice(0, 16);

  // Defaults
  const rateEl = document.getElementById('inc-form-rate');
  if (rateEl) rateEl.value = '10';
  const discEl = document.getElementById('inc-form-disc');
  if (discEl) discEl.value = '0';
  const payEl = document.getElementById('inc-form-pay');
  if (payEl) payEl.value = 'Cash';
  const statusEl = document.getElementById('inc-form-status');
  if (statusEl) statusEl.value = 'Paid';
  const descEl = document.getElementById('inc-form-desc');
  if (descEl) descEl.value = '';
  const notesEl = document.getElementById('inc-form-notes');
  if (notesEl) notesEl.value = '';

  calcIncomeFormTotal();

  const modal = document.getElementById('modal-income-form');
  if (modal) modal.classList.remove('hidden');
}

async function openEditIncome(id) {
  try {
    const res = await fetch(`/api/income/${id}`);
    if (!res.ok) throw new Error("Could not fetch income transaction");
    const item = await res.json();

    const form = document.getElementById('income-shared-form');
    if (form) form.reset();

    document.getElementById('inc-form-id').value = item.id;

    const titleEl = document.getElementById('income-modal-title');
    if (titleEl) titleEl.textContent = 'Edit Income Entry';

    const iconEl = document.getElementById('income-modal-icon');
    if (iconEl) iconEl.textContent = 'edit_note';

    const badgeEl = document.getElementById('income-modal-tx-badge');
    if (badgeEl) {
      badgeEl.textContent = `${item.tx_number}${item.bill_number ? ' • Bill ' + item.bill_number : ''}`;
      badgeEl.classList.remove('hidden');
    }

    const submitLabel = document.getElementById('inc-form-submit-label');
    if (submitLabel) submitLabel.textContent = 'Update Income';

    const dateInput = document.getElementById('inc-form-date');
    if (dateInput) dateInput.value = toDatetimeLocal(item.created_at);

    const typeEl = document.getElementById('inc-form-type');
    if (typeEl) typeEl.value = item.category || 'Xerox Services';

    const descEl = document.getElementById('inc-form-desc');
    if (descEl) descEl.value = item.description || '';

    const rateEl = document.getElementById('inc-form-rate');
    const discountVal = typeof item.discount === 'number' ? item.discount : 0;
    const amountVal = typeof item.amount === 'number' ? item.amount : 0;
    if (rateEl) rateEl.value = (amountVal + discountVal).toFixed(2);

    const discEl = document.getElementById('inc-form-disc');
    if (discEl) discEl.value = discountVal.toFixed(2);

    const payEl = document.getElementById('inc-form-pay');
    if (payEl) payEl.value = item.payment_method || 'Cash';

    const statusEl = document.getElementById('inc-form-status');
    if (statusEl) statusEl.value = item.payment_status || 'Paid';

    const notesEl = document.getElementById('inc-form-notes');
    if (notesEl) notesEl.value = item.notes || '';

    calcIncomeFormTotal();

    const modal = document.getElementById('modal-income-form');
    if (modal) modal.classList.remove('hidden');
  } catch (err) {
    showToast("Error loading income details", "error");
  }
}

async function handleIncomeFormSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('inc-form-id').value;
  const isEdit = !!id;

  const category = document.getElementById('inc-form-type')?.value || 'Xerox Services';
  const description = document.getElementById('inc-form-desc')?.value.trim() || category;
  const discount = parseFloat(document.getElementById('inc-form-disc')?.value) || 0;
  const netAmount = calcIncomeFormTotal();
  const paymentMethod = document.getElementById('inc-form-pay')?.value || 'Cash';
  const paymentStatus = document.getElementById('inc-form-status')?.value || 'Paid';
  const notes = document.getElementById('inc-form-notes')?.value.trim() || '';
  const createdAt = document.getElementById('inc-form-date')?.value;

  const data = {
    created_at: createdAt,
    category: category,
    description: description,
    unit_rate: netAmount + discount,
    discount: discount,
    amount: netAmount,
    payment_method: paymentMethod,
    payment_status: paymentStatus,
    notes: notes
  };

  try {
    let res;
    if (isEdit) {
      res = await fetch(`/api/income/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    } else {
      res = await fetch('/api/income', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
    }

    const result = await res.json();
    if (!res.ok) throw new Error(result.error || `Failed to ${isEdit ? 'update' : 'save'} income`);

    showToast(isEdit
      ? `Income transaction ${result.tx_number} updated (${paymentStatus})!`
      : `Income ${result.tx_number} (₹${result.amount.toFixed(2)}) saved!`);

    closeIncomeModal();
    loadTodaySummary();
    loadIncomeRecords();
  } catch (err) {
    showToast(err.message || `Error ${isEdit ? 'updating' : 'saving'} income record`, "error");
  }
}

function saveAndGenerateBillFromIncomeForm() {
  const category = document.getElementById('inc-form-type')?.value || 'Xerox Services';
  const desc = document.getElementById('inc-form-desc')?.value.trim() || category;
  const rate = calcIncomeFormTotal();

  closeIncomeModal();

  const custNameEl = document.getElementById('bill-cust-name');
  if (custNameEl) custNameEl.value = 'Walk-in Customer';
  const custPhoneEl = document.getElementById('bill-cust-phone');
  if (custPhoneEl) custPhoneEl.value = '';

  state.billItems = [{ name: desc, qty: 1, rate: rate, total: rate }];
  openModal('modal-create-bill');
}

// Backward-compatibility aliases
const calcIncomeTotal = calcIncomeFormTotal;
const handleIncomeSubmit = handleIncomeFormSubmit;
const saveAndGenerateBill = saveAndGenerateBillFromIncomeForm;
const calcEditIncomeTotal = calcIncomeFormTotal;
const handleEditIncomeSubmit = handleIncomeFormSubmit;

async function confirmDeleteIncome(id, txCode) {
  if (!confirm(`Are you sure you want to move transaction ${txCode} to the Recycle Bin? All original details and bill line items will be preserved.`)) return;

  try {
    const res = await fetch(`/api/income/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Failed to move to Recycle Bin");
    const data = await res.json();
    showToast(data.message || `Transaction ${txCode} moved to Recycle Bin.`);
    loadTodaySummary();
    loadIncomeRecords();
    updateRecycleBadge();
  } catch (err) {
    showToast("Error moving transaction to Recycle Bin", "error");
  }
}

async function toggleIncomeStatus(id, newStatus) {
  try {
    const res = await fetch(`/api/income/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payment_status: newStatus })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Failed to update payment status");

    showToast(`Payment status set to ${newStatus}`);
    loadIncomeRecords();
    loadTodaySummary();
  } catch (err) {
    showToast("Error updating payment status", "error");
  }
}

// Income Filtering & Staging Helpers
function setupIncomeFilters() {
  bindEnterSearch('income-search', applyIncomeFilters);
}

// Preset helper: sets dates in input fields without fetching
function setIncomeDatePreset(preset) {
  const { start, end } = computeDatePresetRange(preset);
  setInputPairValues('filter-inc-start-date', 'filter-inc-end-date', start, end, updateIncomeFilterTriggerLabels);
}

function clearIncomeTimeInputs() {
  setInputPairValues('filter-inc-start-date', 'filter-inc-end-date', '', '', updateIncomeFilterTriggerLabels);
}

function applyIncomeTimeFilter() {
  applyIncomeFilters();
}

function clearIncomeTimeFilter() {
  clearIncomeTimeInputs();
  applyIncomeFilters();
}

// Amount presets helper: sets min/max in input fields without fetching
function setIncomeAmountRange(min, max) {
  setInputPairValues('filter-inc-min-amt', 'filter-inc-max-amt', min, max, updateIncomeFilterTriggerLabels);
}

function clearIncomeAmountInputs() {
  setInputPairValues('filter-inc-min-amt', 'filter-inc-max-amt', '', '', updateIncomeFilterTriggerLabels);
}

function applyIncomeAmountFilter() {
  applyIncomeFilters();
}

function clearIncomeAmountFilter() {
  clearIncomeAmountInputs();
  applyIncomeFilters();
}

// Payment method helpers (Cash, UPI, Card)
function selectAllIncomePaymentModes(all) {
  ['filter-inc-pm-cash', 'filter-inc-pm-upi', 'filter-inc-pm-card'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.checked = !!all;
  });
}

function applyIncomeTypeFilter() {
  applyIncomeFilters();
}

function toggleIncomeSort(by) {
  toggleLedgerSort({
    sliceState: state.income,
    by,
    syncFn: syncIncomeSortUI,
    loadFn: loadIncomeRecords,
  });
}

function syncIncomeSortUI() {
  syncSortColumnIcons(
    { time: 'col-sort-inc-time', amount: 'col-sort-inc-amt' },
    state.income.sortBy || 'time',
    state.income.sortOrder || 'desc'
  );
}

// Master Apply for Income
function applyIncomeFilters() {
  // 1. Search
  const searchInput = document.getElementById('income-search');
  state.income.search = searchInput ? searchInput.value.trim() : '';

  // 2. Dates
  const startEl = document.getElementById('filter-inc-start-date');
  const endEl = document.getElementById('filter-inc-end-date');
  state.income.startDate = startEl ? startEl.value : '';
  state.income.endDate = endEl ? endEl.value : '';

  // 3. Amounts
  const minEl = document.getElementById('filter-inc-min-amt');
  const maxEl = document.getElementById('filter-inc-max-amt');
  state.income.minAmt = minEl ? minEl.value : '';
  state.income.maxAmt = maxEl ? maxEl.value : '';

  // 4. Payment Modes (Cash, UPI, Card)
  const payModes = [];
  ['Cash', 'UPI', 'Card'].forEach(pm => {
    const el = document.getElementById(`filter-inc-pm-${pm.toLowerCase()}`);
    if (el && el.checked) payModes.push(pm);
  });
  state.income.paymentMethods = payModes.length > 0 ? payModes : ['Cash', 'UPI', 'Card'];

  // 4b. Payment Status (All, Paid, Not Paid)
  const statusRadio = document.querySelector('input[name="filter-inc-status"]:checked');
  state.income.paymentStatus = statusRadio ? statusRadio.value : '';

  // 5. Categories
  const catChecks = [
    { id: 'filter-inc-cat-xerox', val: 'Xerox Services' },
    { id: 'filter-inc-cat-prod', val: 'Product Sales' },
    { id: 'filter-inc-cat-combo', val: 'Combo Services' }
  ];
  const cats = [];
  catChecks.forEach(c => {
    const el = document.getElementById(c.id);
    if (el && el.checked) cats.push(c.val);
  });
  state.income.categories = cats.length > 0 ? cats : ['Xerox Services', 'Product Sales', 'Combo Services'];

  // Close open popovers
  ['popover-income-time', 'popover-income-amount', 'popover-income-pay', 'popover-income-status', 'popover-income-type'].forEach(id => {
    const p = document.getElementById(id);
    if (p && !p.classList.contains('hidden')) p.classList.add('hidden');
  });

  // Update button badge labels
  updateIncomeFilterTriggerLabels();

  state.income.page = 1;
  syncIncomeSortUI();
  loadIncomeRecords();
  showToast("Income filters applied");
}

function updateIncomeFilterTriggerLabels() {
  const timeLabel = document.getElementById('income-time-btn-label');
  if (timeLabel) {
    const sEl = document.getElementById('filter-inc-start-date');
    const eEl = document.getElementById('filter-inc-end-date');
    const s = sEl ? sEl.value : '';
    const e = eEl ? eEl.value : '';
    if (s && e && s === e) timeLabel.textContent = 'Time: Today';
    else if (s && e) timeLabel.textContent = `Time: ${s} to ${e}`;
    else if (s) timeLabel.textContent = `Time: From ${s}`;
    else if (e) timeLabel.textContent = `Time: Up to ${e}`;
    else timeLabel.textContent = 'Time Period';
  }

  const amtLabel = document.getElementById('income-amt-btn-label');
  if (amtLabel) {
    const minEl = document.getElementById('filter-inc-min-amt');
    const maxEl = document.getElementById('filter-inc-max-amt');
    const min = minEl ? minEl.value : '';
    const max = maxEl ? maxEl.value : '';
    if (min && max) amtLabel.textContent = `₹${min} - ₹${max}`;
    else if (min) amtLabel.textContent = `≥ ₹${min}`;
    else if (max) amtLabel.textContent = `≤ ₹${max}`;
    else amtLabel.textContent = 'Amount Range';
  }

  const payLabel = document.getElementById('income-pay-btn-label');
  if (payLabel) {
    const payModes = [];
    ['Cash', 'UPI', 'Card'].forEach(pm => {
      const el = document.getElementById(`filter-inc-pm-${pm.toLowerCase()}`);
      if (el && el.checked) payModes.push(pm);
    });
    if (payModes.length === 3) payLabel.textContent = 'Payment: All';
    else if (payModes.length === 0) payLabel.textContent = 'Payment: None';
    else payLabel.textContent = `Payment: ${payModes.join(', ')}`;
  }

  const statusLabel = document.getElementById('income-status-btn-label');
  const statusIcon = document.getElementById('income-status-icon');
  const statusBtn = document.getElementById('income-status-btn');
  if (statusLabel) {
    const statusVal = state.income.paymentStatus || '';
    if (statusVal === 'Paid') {
      statusLabel.textContent = 'Status: Paid';
      if (statusIcon) {
        statusIcon.className = 'material-symbols-outlined text-[16px] text-emerald-600';
        statusIcon.textContent = 'check_circle';
      }
      if (statusBtn) {
        statusBtn.classList.add('border-emerald-300', 'bg-emerald-50/50');
        statusBtn.classList.remove('border-amber-300', 'bg-amber-50/50');
      }
    } else if (statusVal === 'Not Paid' || statusVal === 'Unpaid') {
      statusLabel.textContent = 'Status: Unpaid';
      if (statusIcon) {
        statusIcon.className = 'material-symbols-outlined text-[16px] text-amber-600';
        statusIcon.textContent = 'pending_actions';
      }
      if (statusBtn) {
        statusBtn.classList.add('border-amber-300', 'bg-amber-50/50');
        statusBtn.classList.remove('border-emerald-300', 'bg-emerald-50/50');
      }
    } else {
      statusLabel.textContent = 'Status: All';
      if (statusIcon) {
        statusIcon.className = 'material-symbols-outlined text-[16px] text-slate-400';
        statusIcon.textContent = 'check_circle';
      }
      if (statusBtn) {
        statusBtn.classList.remove('border-emerald-300', 'bg-emerald-50/50', 'border-amber-300', 'bg-amber-50/50');
      }
    }
  }

  const catLabel = document.getElementById('income-cat-btn-label');
  if (catLabel) {
    const cats = [];
    ['filter-inc-cat-xerox', 'filter-inc-cat-prod', 'filter-inc-cat-combo'].forEach(id => {
      const el = document.getElementById(id);
      if (el && el.checked) cats.push(el.value);
    });
    if (cats.length === 3) catLabel.textContent = 'Categories';
    else if (cats.length === 0) catLabel.textContent = 'Categories: None';
    else catLabel.textContent = `Categories (${cats.length})`;
  }
}

function setIncomeStatusFilter(val) {
  const radio = document.querySelector(`input[name="filter-inc-status"][value="${val}"]`);
  if (radio) radio.checked = true;
  state.income.paymentStatus = val;
  state.income.page = 1;
  updateIncomeFilterTriggerLabels();
  loadIncomeRecords();
  const pop = document.getElementById('popover-income-status');
  if (pop && !pop.classList.contains('hidden')) pop.classList.add('hidden');
  if (val === 'Paid') showToast("Filtered by Paid records");
  else if (val === 'Not Paid') showToast("Filtered by Unpaid records");
  else showToast("Showing all payment statuses");
}

function filterUnpaidBillsToggle() {
  if (state.income.paymentStatus === 'Not Paid') {
    setIncomeStatusFilter('');
  } else {
    setIncomeStatusFilter('Not Paid');
  }
}

function resetIncomeFilters() {
  state.income = {
    page: 1,
    perPage: 10,
    search: '',
    startDate: '',
    endDate: '',
    minAmt: '',
    maxAmt: '',
    sortBy: 'time',
    sortOrder: 'desc',
    paymentMethods: ['Cash', 'UPI', 'Card'],
    paymentStatus: '',
    categories: ['Xerox Services', 'Product Sales', 'Combo Services']
  };

  const searchInput = document.getElementById('income-search');
  if (searchInput) searchInput.value = '';
  const startEl = document.getElementById('filter-inc-start-date');
  if (startEl) startEl.value = '';
  const endEl = document.getElementById('filter-inc-end-date');
  if (endEl) endEl.value = '';
  const minEl = document.getElementById('filter-inc-min-amt');
  if (minEl) minEl.value = '';
  const maxEl = document.getElementById('filter-inc-max-amt');
  if (maxEl) maxEl.value = '';

  selectAllIncomePaymentModes(true);

  const allStatusRadio = document.querySelector('input[name="filter-inc-status"][value=""]');
  if (allStatusRadio) allStatusRadio.checked = true;

  ['filter-inc-cat-xerox', 'filter-inc-cat-prod', 'filter-inc-cat-combo'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.checked = true;
  });

  updateIncomeFilterTriggerLabels();
  syncIncomeSortUI();
  loadIncomeRecords();
  showToast("Income filters reset to default");
}
