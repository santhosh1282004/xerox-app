/** Today Summary, Income Ledger CRUD, and Income Filter Controllers. */

// =========================================================================
// 3. TODAY'S SUMMARY METRICS & INCOME LOGIC
// =========================================================================
function _setSmartMoneyKpi(el, rawVal) {
  if (!el) return;
  const val = Number(rawVal || 0);
  const fullText = `₹${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  el.title = fullText;
  const abs = Math.abs(val);
  let display = fullText;
  if (abs >= 1e7) {
    display = `${val < 0 ? '-' : ''}₹${(abs / 1e7).toFixed(2)} Cr`;
  } else if (abs >= 1e5 && fullText.length > 13) {
    display = `${val < 0 ? '-' : ''}₹${(abs / 1e5).toFixed(2)} L`;
  }
  el.textContent = display;
  if (display.length > 12) {
    el.style.setProperty('font-size', '20px', 'important');
  } else if (display.length > 10) {
    el.style.setProperty('font-size', '23px', 'important');
  } else {
    el.style.removeProperty('font-size');
  }
}

async function loadTodaySummary() {
  try {
    const res = await fetch('/api/summary/today');
    if (!res.ok) return;
    const data = await res.json();

    _setSmartMoneyKpi(document.getElementById('today-income-val'), data.today_income);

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

    _setSmartMoneyKpi(document.getElementById('unpaid-bills-val'), data.unpaid_total || 0);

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
      _setSmartMoneyKpi(document.getElementById('unpaid-bills-val'), data.unpaid_total);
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
      const catBadge = buildTypeBadgeHtml('income', item.income_type_name || item.category, item.income_type_color);
      const payClass = item.payment_method === 'UPI' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' :
                       (item.payment_method === 'Card' ? 'bg-blue-50 text-blue-700 border border-blue-200' : 'bg-slate-100 text-slate-700');
      const rawStatus = String(item.payment_status || 'Paid').trim().toUpperCase();
      const isCancelled = rawStatus === 'CANCELLED';
      const isPaid = rawStatus === 'PAID';
      const statusBadge = isCancelled
        ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200 select-none cursor-default"><span class="w-1.5 h-1.5 rounded-full bg-rose-500"></span>Cancelled</span>`
        : (isPaid
          ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 select-none cursor-default"><span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>Paid</span>`
          : `<span class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200 select-none cursor-default"><span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span>Not Paid</span>`);
      const fullAmtStr = `₹${Number(item.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      return `
        <tr class="hover:bg-slate-50/60 transition-colors ${isCancelled ? 'opacity-65' : ''}">
          <td class="py-3.5 px-4 font-mono text-slate-500 font-medium whitespace-nowrap">#${escapeHtml(item.tx_number)}</td>
          <td class="py-3.5 px-4 text-slate-900 whitespace-nowrap">${formatDateTime(item.created_at)}</td>
          <td class="py-3.5 px-4 font-mono font-semibold text-indigo-700 whitespace-nowrap">
            ${item.bill_number ? `<button onclick="viewPrintBill('${escapeHtml(String(item.bill_id))}')" class="hover:underline inline-flex items-center gap-1 ${isCancelled ? 'line-through text-rose-600' : ''}">${escapeHtml(item.bill_number)}${!isCancelled ? '<span class="material-symbols-outlined text-[12px] text-slate-400" title="Locked bill">lock</span>' : ''}</button>` : '<span class="text-slate-400 font-normal">—</span>'}
          </td>
          <td class="py-3.5 px-4">
            ${catBadge}
            <div class="text-[11px] text-slate-500 truncate max-w-[200px] mt-0.5" title="${escapeHtml(item.description)}">${escapeHtml(item.description)}</div>
          </td>
          <td class="py-3.5 px-4 text-right font-headline font-bold ${isCancelled ? 'line-through text-slate-400' : 'text-slate-900'} whitespace-nowrap tabular-nums" title="${fullAmtStr}">${fullAmtStr}</td>
          <td class="py-3.5 px-4 whitespace-nowrap">
            <span class="inline-flex items-center px-2.5 py-0.5 rounded text-[11px] font-semibold ${payClass}">${escapeHtml(item.payment_method)}</span>
          </td>
          <td class="py-3.5 px-4 whitespace-nowrap">
            ${statusBadge}
          </td>
          <td class="py-3.5 px-4 text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1">
              ${item.bill_id ? `<button onclick="viewPrintBill('${escapeHtml(String(item.bill_id))}', false)" title="Print / View Invoice" class="p-1 text-slate-400 hover:text-indigo-700 rounded"><span class="material-symbols-outlined text-[18px]">print</span></button>` : ''}
              ${!isCancelled ? `<button onclick="openEditIncome(${Number(item.id)})" title="${item.bill_id ? 'Update Payment / Cancel Bill' : 'Edit Transaction'}" class="p-1 text-slate-400 hover:text-indigo-700 rounded"><span class="material-symbols-outlined text-[18px]">edit</span></button>` : ''}
              <button onclick="confirmDeleteIncome(${Number(item.id)}, ${JSON.stringify(String(item.tx_number || '')).replace(/"/g, '&quot;')})" title="Delete" class="p-1 text-slate-400 hover:text-red-600 rounded"><span class="material-symbols-outlined text-[18px]">delete</span></button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    renderIncomePagination(data.total_records, data.page, data.total_pages);
  } catch (err) {
    console.error("Failed to load income records:", err);
    const detail = err && err.message ? ` (${escapeHtml(err.message)})` : '';
    tbody.innerHTML = `<tr><td colspan="8" class="py-6 text-center text-red-500 font-medium">Failed to load transactions${detail}.</td></tr>`;
  }
}

function renderIncomePagination(total, page, totalPages) {
  renderLedgerPagination('income-pagination', {
    total,
    page,
    totalPages,
    perPage: state.income.perPage,
    onPageFnName: 'changeIncomePage',
    onPerPageFnName: 'changeIncomePerPage',
  });
}

function changeIncomePage(newPage) {
  if (newPage < 1) return;
  state.income.page = newPage;
  loadIncomeRecords();
}

function changeIncomePerPage(val) {
  const n = parseInt(val, 10);
  state.income.perPage = [10, 25, 50, 100, 200].includes(n) ? n : 10;
  state.income.page = 1;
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

function _setIncomeFieldsLocked(locked, billNumber = '') {
  ['inc-form-date', 'inc-form-type', 'inc-form-desc', 'inc-form-cust-name', 'inc-form-cust-phone', 'inc-form-cust-email', 'inc-form-rate', 'inc-form-disc'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.disabled = !!locked;
    el.classList.toggle('opacity-60', !!locked);
    el.classList.toggle('cursor-not-allowed', !!locked);
    if (typeof refreshCustomSelect === 'function' && el.tagName === 'SELECT') {
      refreshCustomSelect(el);
    }
  });
  const banner = document.getElementById('inc-bill-lock-banner');
  const textEl = document.getElementById('inc-bill-lock-text');
  if (banner) banner.classList.toggle('hidden', !locked);
  if (textEl && billNumber) {
    textEl.textContent = `Bill ${billNumber} is locked. Only Payment Method & Status can be updated. Need to change items? Cancel & Re-bill.`;
  }
}

function closeIncomeModal() {
  const modal = document.getElementById('modal-income-form');
  if (modal) modal.classList.add('hidden');
  _setIncomeFieldsLocked(false);
}

function toDatetimeLocal(str) {
  if (!str) return '';
  return str.replace(' ', 'T').substring(0, 16);
}

function openAddIncome() {
  const form = document.getElementById('income-shared-form');
  if (form) form.reset();

  document.getElementById('inc-form-id').value = '';
  const billIdEl = document.getElementById('inc-form-bill-id');
  if (billIdEl) billIdEl.value = '';
  _setIncomeFieldsLocked(false);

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
  const cnEl = document.getElementById('inc-form-cust-name');
  if (cnEl) cnEl.value = '';
  const cpEl = document.getElementById('inc-form-cust-phone');
  if (cpEl) cpEl.value = '';
  const ceEl = document.getElementById('inc-form-cust-email');
  if (ceEl) ceEl.value = '';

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
    const billIdEl = document.getElementById('inc-form-bill-id');
    if (billIdEl) billIdEl.value = item.bill_id || '';
    const isBilled = !!item.bill_id;

    const titleEl = document.getElementById('income-modal-title');
    if (titleEl) titleEl.textContent = isBilled ? 'Update Bill Payment' : 'Edit Income Entry';

    const iconEl = document.getElementById('income-modal-icon');
    if (iconEl) iconEl.textContent = isBilled ? 'lock' : 'edit_note';

    const badgeEl = document.getElementById('income-modal-tx-badge');
    if (badgeEl) {
      badgeEl.textContent = `${item.tx_number}${item.bill_number ? ' • Bill ' + item.bill_number : ''}`;
      badgeEl.classList.remove('hidden');
    }

    const submitLabel = document.getElementById('inc-form-submit-label');
    if (submitLabel) submitLabel.textContent = isBilled ? 'Update Payment' : 'Update Income';

    const dateInput = document.getElementById('inc-form-date');
    if (dateInput) dateInput.value = toDatetimeLocal(item.created_at);

    const typeEl = document.getElementById('inc-form-type');
    if (typeEl) {
      const targetName = item.income_type_name || item.category || 'Xerox Services';
      if (!Array.from(typeEl.options).some(o => o.value === targetName)) {
        const opt = document.createElement('option');
        opt.value = targetName;
        opt.textContent = targetName;
        typeEl.appendChild(opt);
      }
      typeEl.value = targetName;
    }

    const descEl = document.getElementById('inc-form-desc');
    if (descEl) descEl.value = item.description || '';

    const cnEl = document.getElementById('inc-form-cust-name');
    if (cnEl) cnEl.value = (item.customer_name && item.customer_name !== 'Walk-in Customer' && item.customer_name !== 'Counter Walk-in') ? item.customer_name : '';
    const cpEl = document.getElementById('inc-form-cust-phone');
    if (cpEl) cpEl.value = item.customer_phone || '';
    const ceEl = document.getElementById('inc-form-cust-email');
    if (ceEl) ceEl.value = item.customer_email || '';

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

    calcIncomeFormTotal();
    _setIncomeFieldsLocked(isBilled, item.bill_number || '');

    const modal = document.getElementById('modal-income-form');
    if (modal) modal.classList.remove('hidden');
  } catch (err) {
    showToast("Error loading income details", "error");
  }
}

async function cancelAndRebillFromIncomeModal() {
  const billId = document.getElementById('inc-form-bill-id')?.value;
  if (!billId) return;
  const badgeText = document.getElementById('income-modal-tx-badge')?.textContent || 'this bill';

  const ok = await showConfirmModal({
    title: 'Cancel & Re-bill?',
    badge: badgeText,
    message: 'This marks the old bill as CANCELLED and opens a new bill with the same items so you can fix it.',
    warning: 'Old bill stays locked as Cancelled in your records.',
    confirmLabel: 'Cancel & Re-bill',
    confirmIcon: 'restart_alt',
    tone: 'red',
  });
  if (!ok) return;

  try {
    const res = await fetch(`/api/bills/${billId}/cancel`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not cancel bill');

    showToast(data.message || 'Bill cancelled. Create the updated bill now.');
    closeIncomeModal();
    loadTodaySummary();
    loadIncomeRecords();

    const oldBill = data.bill || {};
    state.billItems = (oldBill.items || []).map(it => ({
      product_id: it.product_code || '',
      name: it.item_name || 'Item',
      qty: it.quantity || 1,
      rate: Number(it.rate || 0),
      total: Number(it.line_total || 0),
    }));
    openModal('modal-create-bill');
    const cn = document.getElementById('bill-cust-name');
    const cp = document.getElementById('bill-cust-phone');
    const ce = document.getElementById('bill-cust-email');
    const bd = document.getElementById('bill-discount');
    const be = document.getElementById('bill-extra');
    const bp = document.getElementById('bill-payment-method');
    if (cn) cn.value = oldBill.customer_name || '';
    if (cp) cp.value = oldBill.customer_phone || '';
    if (ce) ce.value = oldBill.customer_email || '';
    if (bd) bd.value = Number(oldBill.discount || 0);
    if (be) be.value = Number(oldBill.extra_charges || 0);
    if (bp && oldBill.payment_method) bp.value = oldBill.payment_method;
    renderBillItemsTable();
    calculateBillTotals();
    updateBillPreview();
  } catch (err) {
    showToast(err.message || 'Error cancelling bill', 'error');
  }
}

async function handleIncomeFormSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('inc-form-id').value;
  const isEdit = !!id;

  const typeSelect = document.getElementById('inc-form-type');
  const category = typeSelect?.value || 'Xerox Services';
  const selectedOpt = typeSelect?.options?.[typeSelect.selectedIndex];
  const incomeTypeId = selectedOpt?.getAttribute('data-type-id') ? parseInt(selectedOpt.getAttribute('data-type-id'), 10) : null;
  const description = document.getElementById('inc-form-desc')?.value.trim() || category;
  const discount = parseFloat(document.getElementById('inc-form-disc')?.value) || 0;
  const netAmount = calcIncomeFormTotal();
  const paymentMethod = document.getElementById('inc-form-pay')?.value || 'Cash';
  const paymentStatus = document.getElementById('inc-form-status')?.value || 'Paid';
  const createdAt = document.getElementById('inc-form-date')?.value;

  const data = {
    created_at: createdAt,
    income_type_id: incomeTypeId,
    income_type_name: category,
    category: category,
    description: description,
    customer_name: document.getElementById('inc-form-cust-name')?.value.trim() || '',
    customer_phone: document.getElementById('inc-form-cust-phone')?.value.trim() || '',
    customer_email: document.getElementById('inc-form-cust-email')?.value.trim() || '',
    discount: discount,
    amount: netAmount,
    payment_method: paymentMethod,
    payment_status: paymentStatus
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
  const ok = await showConfirmModal({
    title: 'Move to Recycle Bin?',
    badge: `#${txCode}`,
    message: 'This item moves to Recycle Bin. All details and bill items stay safe.',
    confirmLabel: 'Move to Bin',
    confirmIcon: 'delete',
    tone: 'red',
  });
  if (!ok) return;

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

// Payment method helpers (Cash, UPI, Card, Other)
const _INCOME_PM_IDS = [
  ['Cash', 'filter-inc-pm-cash'],
  ['UPI', 'filter-inc-pm-upi'],
  ['Card', 'filter-inc-pm-card'],
  ['Other', 'filter-inc-pm-other'],
];

function selectAllIncomePaymentModes(all) {
  _INCOME_PM_IDS.forEach(([, id]) => {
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
    { id: 'col-sort-inc-id', time: 'col-sort-inc-time', bill: 'col-sort-inc-bill', amount: 'col-sort-inc-amt' },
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

  // 4. Payment Modes (empty array = show all payment modes)
  const payModes = [];
  _INCOME_PM_IDS.forEach(([pm, id]) => {
    const el = document.getElementById(id);
    if (el && el.checked) payModes.push(pm);
  });
  state.income.paymentMethods = (payModes.length === 0 || payModes.length === _INCOME_PM_IDS.length) ? [] : payModes;

  // 4b. Payment Status (All, Paid, Not Paid)
  const statusRadio = document.querySelector('input[name="filter-inc-status"]:checked');
  state.income.paymentStatus = statusRadio ? statusRadio.value : '';

  // 5. Categories (dynamic from income_types master table)
  const catCbs = Array.from(document.querySelectorAll('#income-cat-filter-list input.income-cat-cb'));
  const checkedCats = catCbs.filter(cb => cb.checked).map(cb => cb.value);
  state.income.categories = (checkedCats.length === catCbs.length) ? [] : checkedCats;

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
    else timeLabel.textContent = 'Date';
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
    else amtLabel.textContent = 'Amount';
  }

  const payLabel = document.getElementById('income-pay-btn-label');
  if (payLabel) {
    const payModes = [];
    _INCOME_PM_IDS.forEach(([pm, id]) => {
      const el = document.getElementById(id);
      if (el && el.checked) payModes.push(pm);
    });
    if (payModes.length === _INCOME_PM_IDS.length || payModes.length === 0) payLabel.textContent = 'Payment';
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
      statusLabel.textContent = 'Status';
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
    const cbs = Array.from(document.querySelectorAll('#income-cat-filter-list input.income-cat-cb'));
    const checked = cbs.filter(c => c.checked);
    if (cbs.length === 0 || checked.length === cbs.length) catLabel.textContent = 'Type';
    else if (checked.length === 0) catLabel.textContent = 'Type: None';
    else catLabel.textContent = `Type (${checked.length})`;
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
  const keepPerPage = state.income.perPage || 10;
  state.income = {
    page: 1,
    perPage: keepPerPage,
    search: '',
    startDate: '',
    endDate: '',
    minAmt: '',
    maxAmt: '',
    sortBy: 'time',
    sortOrder: 'desc',
    paymentMethods: [],
    paymentStatus: '',
    categories: []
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

  document.querySelectorAll('#income-cat-filter-list input.income-cat-cb').forEach(el => {
    el.checked = true;
  });

  updateIncomeFilterTriggerLabels();
  syncIncomeSortUI();
  loadIncomeRecords();
  showToast("Income filters reset to default");
}
