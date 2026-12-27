/** Customers Directory, Add/Edit Profile Modal, History Drawer & CSV Export. */

// =========================================================================
// CUSTOMERS MODULE
// =========================================================================

let _custRowsCache = [];
let _activeHistoryData = null;
let _custHistoryFilter = 'all';
let _custSearchTimer = null;

function _custInitials(name) {
  const parts = String(name || 'C').trim().split(/\s+/).filter(Boolean);
  return (parts.slice(0, 2).map(w => w[0]).join('') || 'CU').toUpperCase();
}

function _custInr(val) {
  const n = Number(val || 0);
  return `₹${n.toLocaleString('en-IN', { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`;
}

function setupCustomerFilters() {
  syncCustomerSortUI();
  updateCustomerFilterLabels();
}

function updateCustomerFilterLabels() {
  const vLbl = document.getElementById('cust-visits-btn-label');
  if (vLbl) {
    const mn = state.customers.minVisits;
    const mx = state.customers.maxVisits;
    if (mn !== '' && mx !== '') vLbl.textContent = `Visits: ${mn} - ${mx}`;
    else if (mn !== '') vLbl.textContent = `Visits ≥ ${mn}`;
    else if (mx !== '') vLbl.textContent = `Visits ≤ ${mx}`;
    else vLbl.textContent = 'Visits';
  }
  const sLbl = document.getElementById('cust-spent-btn-label');
  if (sLbl) {
    const mn = state.customers.minSpent;
    const mx = state.customers.maxSpent;
    if (mn !== '' && mx !== '') sLbl.textContent = `₹${mn} - ₹${mx}`;
    else if (mn !== '') sLbl.textContent = `≥ ₹${mn}`;
    else if (mx !== '') sLbl.textContent = `≤ ₹${mx}`;
    else sLbl.textContent = 'Total Spent';
  }
}

function applyCustomerFilters() {
  const searchEl = document.getElementById('cust-search-input');
  const minV = document.getElementById('filter-cust-min-visits');
  const maxV = document.getElementById('filter-cust-max-visits');
  const minS = document.getElementById('filter-cust-min-spent');
  const maxS = document.getElementById('filter-cust-max-spent');

  state.customers.search = searchEl ? searchEl.value.trim() : '';
  state.customers.minVisits = minV ? minV.value.trim() : '';
  state.customers.maxVisits = maxV ? maxV.value.trim() : '';
  state.customers.minSpent = minS ? minS.value.trim() : '';
  state.customers.maxSpent = maxS ? maxS.value.trim() : '';
  state.customers.page = 1;

  ['popover-cust-visits', 'popover-cust-spent'].forEach(pid => {
    const el = document.getElementById(pid);
    if (el) el.classList.add('hidden');
  });

  updateCustomerFilterLabels();
  loadCustomers();
}

function resetCustomerFilters() {
  state.customers.search = '';
  state.customers.minVisits = '';
  state.customers.maxVisits = '';
  state.customers.minSpent = '';
  state.customers.maxSpent = '';
  state.customers.sortBy = 'spent';
  state.customers.sortOrder = 'desc';
  state.customers.page = 1;

  ['cust-search-input', 'filter-cust-min-visits', 'filter-cust-max-visits', 'filter-cust-min-spent', 'filter-cust-max-spent'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  updateCustomerFilterLabels();
  syncCustomerSortUI();
  loadCustomers();
}

function toggleCustomerSort(col) {
  if (state.customers.sortBy === col) {
    state.customers.sortOrder = state.customers.sortOrder === 'desc' ? 'asc' : 'desc';
  } else {
    state.customers.sortBy = col;
    state.customers.sortOrder = col === 'id' ? 'asc' : 'desc';
  }
  state.customers.page = 1;
  syncCustomerSortUI();
  loadCustomers();
}

function syncCustomerSortUI() {
  const by = state.customers.sortBy || 'spent';
  const order = state.customers.sortOrder || 'desc';
  ['id', 'visits', 'spent', 'recent'].forEach(col => {
    const el = document.getElementById(`col-sort-cust-${col}`);
    if (!el) return;
    if (col === by) {
      el.textContent = order === 'desc' ? 'arrow_downward' : 'arrow_upward';
      el.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else {
      el.textContent = 'unfold_more';
      el.className = 'material-symbols-outlined text-[15px] text-slate-300';
    }
  });
}

async function loadCustomers() {
  const tbody = document.getElementById('cust-table-body');
  const emptyEl = document.getElementById('cust-empty-state');
  const pagEl = document.getElementById('customers-pagination');

  try {
    const params = new URLSearchParams({
      search: state.customers.search || '',
      min_visits: state.customers.minVisits || '',
      max_visits: state.customers.maxVisits || '',
      min_spent: state.customers.minSpent || '',
      max_spent: state.customers.maxSpent || '',
      sort_by: state.customers.sortBy || 'spent',
      sort_order: state.customers.sortOrder || 'desc',
      page: state.customers.page || 1,
      per_page: state.customers.perPage || 10,
    });
    const res = await fetch(`/api/customers?${params.toString()}`);
    if (!res.ok) throw new Error('Failed to load customers');
    const data = await res.json();

    _custRowsCache = data.items || [];
    const s = data.summary || {};

    const kTotal = document.getElementById('cust-kpi-total');
    const kSpent = document.getElementById('cust-kpi-spent');
    const kRepeat = document.getElementById('cust-kpi-repeat');
    const kRepeatPct = document.getElementById('cust-kpi-repeat-pct');
    const kDue = document.getElementById('cust-kpi-due');
    const kDueCnt = document.getElementById('cust-kpi-due-sub');

    const totalCust = Number(s.total_customers || 0);
    const repeatCust = Number(s.repeat_visitors || 0);
    const pct = totalCust > 0 ? Math.round((repeatCust / totalCust) * 100) : 0;

    if (kTotal) kTotal.textContent = totalCust.toLocaleString('en-IN');
    if (kSpent) kSpent.textContent = _custInr(s.total_spent || 0);
    if (kRepeat) kRepeat.textContent = repeatCust.toLocaleString('en-IN');
    if (kRepeatPct) kRepeatPct.textContent = `${pct}% visited 2+ times`;
    if (kDue) kDue.textContent = _custInr(s.total_due || 0);
    if (kDueCnt) {
      const cnt = Number(s.unpaid_customers || 0);
      kDueCnt.textContent = `Across ${cnt} customer${cnt === 1 ? '' : 's'}`;
    }

    if (!_custRowsCache.length) {
      if (tbody) tbody.innerHTML = '';
      if (emptyEl) emptyEl.classList.remove('hidden');
      if (pagEl) pagEl.innerHTML = '';
      return;
    }
    if (emptyEl) emptyEl.classList.add('hidden');

    if (tbody) {
      tbody.innerHTML = _custRowsCache.map(c => {
        const vipBadge = c.is_vip
          ? `<span class="px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[9.5px] font-bold">VIP</span>`
          : '';
        const dueLine = c.due_amount > 0
          ? `<div class="text-[10.5px] font-mono font-semibold text-rose-600 mt-0.5">${_custInr(c.due_amount)} due</div>`
          : '';
        const visitsCls = c.visits >= 2
          ? 'bg-blue-50 text-blue-700 border border-blue-100'
          : 'bg-slate-100 text-slate-600 border border-slate-200';

        return `
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-2.5 px-3 whitespace-nowrap">
              <span class="inline-flex items-center px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-100/60 font-mono font-bold text-[11px]">#${c.id}</span>
            </td>
            <td class="py-2.5 px-3 whitespace-nowrap">
              <div class="flex items-center gap-2">
                <div class="w-8 h-8 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100/60 font-headline font-bold text-[11px] flex items-center justify-center shrink-0">${escapeHtml(_custInitials(c.name))}</div>
                <div class="flex items-center gap-1.5">
                  <span class="font-semibold text-slate-900">${escapeHtml(c.name)}</span>
                  ${vipBadge}
                </div>
              </div>
            </td>
            <td class="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">${escapeHtml(c.phone || '—')}</td>
            <td class="py-2.5 px-3 text-slate-500 whitespace-nowrap max-w-[170px] truncate" title="${escapeHtml(c.email || '')}">${escapeHtml(c.email || '—')}</td>
            <td class="py-2.5 px-3 text-center whitespace-nowrap">
              <span class="inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${visitsCls}">${c.visits} ${c.visits === 1 ? 'visit' : 'visits'}</span>
            </td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap tabular-nums">
              <div class="font-headline font-bold text-slate-900">${_custInr(c.total_spent)}</div>
              ${dueLine}
            </td>
            <td class="py-2.5 px-3 font-mono text-slate-500 text-[11px] whitespace-nowrap">${escapeHtml(c.last_visit || '—')}</td>
            <td class="py-2.5 px-3 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1.5">
                <button type="button" onclick="openCustomerHistory(${c.id})"
                  class="h-8 px-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-headline text-[11.5px] font-semibold inline-flex items-center gap-1 shadow-xs transition-colors">
                  <span class="material-symbols-outlined text-[15px]">history</span>
                  <span>History</span>
                </button>
                <button type="button" onclick="openEditCustomerModal(${c.id})" title="Edit Customer"
                  class="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg border border-slate-200 transition-colors">
                  <span class="material-symbols-outlined text-[16px]">edit</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    renderLedgerPagination('customers-pagination', {
      total: data.total_records || 0,
      page: data.page || 1,
      totalPages: data.total_pages || 1,
      perPage: state.customers.perPage || 10,
      onPageFnName: 'changeCustomerPage',
      onPerPageFnName: 'changeCustomerPerPage',
      label: 'customers',
      hideWhenEmpty: true,
    });
  } catch (err) {
    console.error('Error loading customers:', err);
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" class="p-6 text-center text-rose-500">Error loading customers.</td></tr>';
  }
}

function changeCustomerPage(p) {
  if (p < 1) return;
  state.customers.page = p;
  loadCustomers();
}

function changeCustomerPerPage(val) {
  const n = parseInt(val, 10);
  state.customers.perPage = [10, 25, 50, 100, 200].includes(n) ? n : 10;
  state.customers.page = 1;
  loadCustomers();
}

async function openAddCustomerModal() {
  document.getElementById('cust-form-id').value = '';
  document.getElementById('cust-form-title').textContent = 'Add Customer';
  document.getElementById('cust-form-name').value = '';
  document.getElementById('cust-form-phone').value = '';
  document.getElementById('cust-form-email').value = '';
  document.getElementById('cust-form-id-display').value = 'Auto';

  openModal('modal-customer-form');
  try {
    const res = await fetch('/api/customers/next-id');
    if (res.ok) {
      const data = await res.json();
      document.getElementById('cust-form-id-display').value = `#${data.next_id}`;
    }
  } catch (e) {
    // Keep Auto label
  }
}

function openEditCustomerModal(customerId) {
  let c = _custRowsCache.find(r => r.id === customerId);
  if (!c && _activeHistoryData && _activeHistoryData.customer.id === customerId) {
    c = _activeHistoryData.customer;
  }
  if (!c) return;

  document.getElementById('cust-form-id').value = String(c.id);
  document.getElementById('cust-form-title').textContent = 'Edit Customer';
  document.getElementById('cust-form-id-display').value = `#${c.id}`;
  document.getElementById('cust-form-name').value = c.name || '';
  document.getElementById('cust-form-phone').value = c.phone || '';
  document.getElementById('cust-form-email').value = c.email || '';
  openModal('modal-customer-form');
}

function openEditActiveHistoryCustomer() {
  if (_activeHistoryData && _activeHistoryData.customer) {
    openEditCustomerModal(_activeHistoryData.customer.id);
  }
}

async function submitCustomerForm(ev) {
  ev.preventDefault();
  const idVal = document.getElementById('cust-form-id').value.trim();
  const payload = {
    name: document.getElementById('cust-form-name').value.trim(),
    phone: document.getElementById('cust-form-phone').value.trim(),
    email: document.getElementById('cust-form-email').value.trim(),
  };

  if (!payload.name && !payload.phone && !payload.email) {
    showToast('Enter at least one: Name, Phone Number, or Email ID', 'error');
    return;
  }

  const url = idVal ? `/api/customers/${idVal}` : '/api/customers';
  const method = idVal ? 'PUT' : 'POST';
  const btn = document.getElementById('cust-form-submit');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Could not save customer', 'error');
      return;
    }
    closeModal('modal-customer-form');
    showToast(data.message || 'Customer saved');
    await loadCustomers();

    // Keep History drawer synced if open for this customer
    const histModal = document.getElementById('modal-customer-history');
    if (histModal && !histModal.classList.contains('hidden') && _activeHistoryData && String(_activeHistoryData.customer.id) === idVal) {
      await openCustomerHistory(Number(idVal));
    }
  } catch (err) {
    showToast('Error saving customer', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function openCustomerHistory(customerId) {
  const listEl = document.getElementById('cust-hist-list');
  if (listEl) listEl.innerHTML = '<div class="p-8 text-center text-[12px] text-slate-400">Loading history...</div>';
  _custHistoryFilter = 'all';
  openModal('modal-customer-history');

  try {
    const res = await fetch(`/api/customers/${customerId}/history`);
    if (!res.ok) throw new Error('Failed to load history');
    const data = await res.json();
    _activeHistoryData = data;

    const c = data.customer || {};
    const s = data.summary || {};

    document.getElementById('cust-hist-avatar').textContent = _custInitials(c.name);
    document.getElementById('cust-hist-id').textContent = `#${c.id}`;
    document.getElementById('cust-hist-name').textContent = c.name || 'Customer';
    document.getElementById('cust-hist-phone').textContent = c.phone || '—';
    document.getElementById('cust-hist-email').textContent = c.email || 'No email';
    document.getElementById('cust-hist-vip').classList.toggle('hidden', !c.is_vip);

    document.getElementById('cust-hist-visits').textContent = s.visits || 0;
    document.getElementById('cust-hist-spent').textContent = _custInr(s.total_spent || 0);
    document.getElementById('cust-hist-paid').textContent = _custInr(s.paid_amount || 0);
    document.getElementById('cust-hist-due').textContent = _custInr(s.due_amount || 0);

    renderCustomerHistoryList();
  } catch (err) {
    console.error('Error loading customer history:', err);
    if (listEl) listEl.innerHTML = '<div class="p-8 text-center text-[12px] text-rose-500">Failed to load customer history.</div>';
  }
}

function setCustomerHistoryFilter(filter) {
  _custHistoryFilter = filter;
  renderCustomerHistoryList();
}

function renderCustomerHistoryList() {
  ['all', 'income', 'bill'].forEach(t => {
    const btn = document.getElementById(`cust-htab-${t}`);
    if (!btn) return;
    btn.className = t === _custHistoryFilter
      ? 'px-3 py-1 rounded-lg font-semibold bg-indigo-700 text-white transition-all'
      : 'px-3 py-1 rounded-lg font-medium text-slate-600 hover:text-slate-900 transition-all';
  });

  const listEl = document.getElementById('cust-hist-list');
  const countEl = document.getElementById('cust-hist-total-label');
  if (!_activeHistoryData || !listEl) return;

  const custId = _activeHistoryData.customer.id;
  const rows = (_activeHistoryData.history || []).filter(h => _custHistoryFilter === 'all' || h.kind === _custHistoryFilter);
  if (countEl) countEl.textContent = `${rows.length} ${rows.length === 1 ? 'record' : 'records'}`;

  if (!rows.length) {
    listEl.innerHTML = '<div class="p-10 text-center text-[12px] text-slate-400">No purchase records in this view.</div>';
    return;
  }

  listEl.innerHTML = rows.map(h => {
    const isPaid = String(h.payment_status || '').toUpperCase() === 'PAID';
    const statusCls = isPaid
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
      : 'bg-amber-50 text-amber-700 border-amber-200';
    const statusLabel = isPaid ? 'Paid' : 'Not Paid';
    const markPaidBtn = !isPaid
      ? `<button type="button" onclick="markCustomerEntryPaid(${custId}, ${h.income_id})" class="h-7 px-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-headline font-semibold transition-colors">Mark Paid</button>`
      : '';

    if (h.kind === 'income') {
      return `
        <div class="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5 text-[12px]">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-bold">Income</span>
              <span class="font-mono font-bold text-slate-900">${escapeHtml(h.tx_number)}</span>
              <span class="text-[11px] font-mono text-slate-500">${escapeHtml(h.date)}${h.time ? ' • ' + escapeHtml(h.time.slice(0, 5)) : ''}</span>
            </div>
            <span class="px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${statusCls}">${statusLabel}</span>
          </div>
          <div class="flex flex-wrap items-end justify-between gap-3 pt-1">
            <div class="space-y-0.5">
              <div class="font-semibold text-slate-900">${escapeHtml(h.category)}</div>
              ${h.description ? `<div class="text-slate-500">${escapeHtml(h.description)}</div>` : ''}
              <div class="text-[11px] text-slate-500">Payment: <strong class="text-slate-800">${escapeHtml(h.payment_method)}</strong></div>
            </div>
            <div class="text-right space-y-1.5">
              <div class="text-[18px] font-headline font-extrabold text-emerald-600 tabular-nums">${_custInr(h.amount)}</div>
              ${markPaidBtn}
            </div>
          </div>
        </div>
      `;
    }

    const itemRows = (h.items || []).map(it => `
      <tr>
        <td class="py-2 px-3.5 font-medium text-slate-800">${escapeHtml(it.item_name)}</td>
        <td class="py-2 px-3 text-center font-mono text-slate-600">${it.quantity}</td>
        <td class="py-2 px-3 text-right font-mono text-slate-600 tabular-nums">${_custInr(it.rate)}</td>
        <td class="py-2 px-3.5 text-right font-semibold text-slate-900 tabular-nums">${_custInr(it.line_total)}</td>
      </tr>
    `).join('') || '<tr><td colspan="4" class="py-3 px-4 text-center text-slate-400">No item rows recorded</td></tr>';

    const metaParts = [];
    if (h.subtotal > 0 && (h.discount > 0 || h.extra_charges > 0)) metaParts.push(`Subtotal ${_custInr(h.subtotal)}`);
    if (h.discount > 0) metaParts.push(`Disc -${_custInr(h.discount)}`);
    if (h.extra_charges > 0) metaParts.push(`Extra +${_custInr(h.extra_charges)}`);

    return `
      <div class="rounded-xl border border-blue-200 bg-white overflow-hidden text-[12px] shadow-2xs">
        <div class="p-4 bg-blue-50/60 border-b border-blue-100 space-y-1.5">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10.5px] font-bold">Bill</span>
              <span class="font-mono font-bold text-slate-900">${escapeHtml(h.bill_number)}</span>
              <span class="font-mono text-[11px] text-slate-500">(${escapeHtml(h.tx_number)})</span>
              <span class="text-[11px] font-mono text-slate-500">${escapeHtml(h.date)}${h.time ? ' • ' + escapeHtml(h.time.slice(0, 5)) : ''}</span>
            </div>
            <span class="px-2 py-0.5 rounded-full border text-[10.5px] font-bold ${statusCls}">${statusLabel}</span>
          </div>
          <div class="text-[11px] text-slate-500">Payment: <strong class="text-slate-800">${escapeHtml(h.payment_method)}</strong></div>
        </div>

        <div class="overflow-x-auto">
          <table class="w-full text-left text-[11.5px]">
            <thead class="bg-slate-50 text-[10px] uppercase font-headline font-bold text-slate-500 border-b border-slate-100">
              <tr>
                <th class="py-2 px-3.5">Product / Service</th>
                <th class="py-2 px-3 text-center">Qty</th>
                <th class="py-2 px-3 text-right">Rate</th>
                <th class="py-2 px-3.5 text-right">Total</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              ${itemRows}
            </tbody>
          </table>
        </div>

        <div class="px-4 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 flex-wrap">
            <button type="button" onclick="viewBillFromCustomerHistory('${escapeHtml(h.bill_number)}')"
              class="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-headline font-semibold inline-flex items-center gap-1 transition-colors">
              <span class="material-symbols-outlined text-[14px]">visibility</span>
              <span>View Bill</span>
            </button>
            <button type="button" onclick="viewBillFromCustomerHistory('${escapeHtml(h.bill_number)}')"
              class="h-7 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[11px] font-headline font-semibold inline-flex items-center gap-1 transition-colors">
              <span class="material-symbols-outlined text-[14px]">picture_as_pdf</span>
              <span>PDF / Mail</span>
            </button>
            ${markPaidBtn}
          </div>
          <div class="text-right tabular-nums">
            ${metaParts.length ? `<div class="text-[10.5px] font-mono text-slate-500">${metaParts.join(' • ')}</div>` : ''}
            <div class="text-[15px] font-headline font-extrabold text-blue-700">Total: ${_custInr(h.amount)}</div>
          </div>
        </div>
      </div>
    `;
  }).join('');
}

function viewBillFromCustomerHistory(billNumber) {
  if (typeof viewPrintBill === 'function') {
    viewPrintBill(billNumber, false);
  }
}

async function markCustomerEntryPaid(customerId, incomeId) {
  try {
    const res = await fetch(`/api/customers/${customerId}/history/${incomeId}/mark-paid`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Could not update status', 'error');
      return;
    }
    showToast('Marked as Paid');
    await openCustomerHistory(customerId);
    await loadCustomers();
  } catch (err) {
    showToast('Error updating payment status', 'error');
  }
}

function exportCustomersCsv() {
  const params = new URLSearchParams({
    search: state.customers.search || '',
    min_visits: state.customers.minVisits || '',
    max_visits: state.customers.maxVisits || '',
    min_spent: state.customers.minSpent || '',
    max_spent: state.customers.maxSpent || '',
    sort_by: state.customers.sortBy || 'spent',
    sort_order: state.customers.sortOrder || 'desc',
  });
  window.location.href = `/api/customers/export/csv?${params.toString()}`;
  showToast('Downloading customers directory CSV...');
}
