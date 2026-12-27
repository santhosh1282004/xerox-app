/** Recycle Bin Recovery, Inspection, and Permanent Purge Controllers. */

// =========================================================================
// 9. RECYCLE BIN CLIENT LOGIC
// =========================================================================



async function updateRecycleBadge() {
  try {
    const res = await fetch('/api/recycle-bin/summary');
    if (!res.ok) return;
    const data = await res.json();
    updateRecycleBadgeCounts(data.total_count || 0);

    const incEl = document.getElementById('recycle-count-income');
    if (incEl) incEl.textContent = data.income_count || 0;

    const expEl = document.getElementById('recycle-count-spending');
    if (expEl) expEl.textContent = data.spending_count || 0;
  } catch (err) {
    console.error("Error updating recycle bin badge:", err);
  }
}

function updateRecycleBadgeCounts(total) {
  const badge = document.getElementById('nav-recycle-badge');
  if (!badge) return;
  if (total > 0) {
    badge.textContent = total;
    badge.classList.remove('hidden');
  } else {
    badge.textContent = '0';
    badge.classList.add('hidden');
  }
}

function switchRecycleCategory(cat) {
  if (cat !== 'income' && cat !== 'expense') cat = 'income';
  state.recycle.category = cat;
  state.recycle.page = 1;

  const incomeTab = document.getElementById('recycle-tab-income');
  const spendingTab = document.getElementById('recycle-tab-spending');
  const incomeDot = document.getElementById('recycle-income-active-dot');
  const spendingDot = document.getElementById('recycle-spending-active-dot');
  const catBadge = document.getElementById('recycle-category-badge');
  const emptyLabel = document.getElementById('recycle-empty-label');
  const restoreAllLabel = document.getElementById('recycle-restore-all-label');

  if (cat === 'income') {
    if (incomeTab) {
      incomeTab.className = "cursor-pointer bg-white p-5 rounded-2xl border-2 border-emerald-600 shadow-sm transition-all hover:shadow-md flex items-center justify-between ring-2 ring-emerald-50";
    }
    if (spendingTab) {
      spendingTab.className = "cursor-pointer bg-white p-5 rounded-2xl border-2 border-slate-200 shadow-sm transition-all hover:border-slate-300 hover:shadow-md flex items-center justify-between";
    }
    if (incomeDot) incomeDot.classList.remove('hidden');
    if (spendingDot) spendingDot.classList.add('hidden');
    if (catBadge) {
      catBadge.textContent = "Income Billing Trash";
      catBadge.className = "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-100 text-emerald-800";
    }
    if (emptyLabel) emptyLabel.textContent = "Income Billing";
    if (restoreAllLabel) restoreAllLabel.textContent = "Income Billing";
  } else {
    if (incomeTab) {
      incomeTab.className = "cursor-pointer bg-white p-5 rounded-2xl border-2 border-slate-200 shadow-sm transition-all hover:border-slate-300 hover:shadow-md flex items-center justify-between";
    }
    if (spendingTab) {
      spendingTab.className = "cursor-pointer bg-white p-5 rounded-2xl border-2 border-rose-600 shadow-sm transition-all hover:shadow-md flex items-center justify-between ring-2 ring-rose-50";
    }
    if (incomeDot) incomeDot.classList.add('hidden');
    if (spendingDot) spendingDot.classList.remove('hidden');
    if (catBadge) {
      catBadge.textContent = "Spending Details Trash";
      catBadge.className = "px-2.5 py-1 rounded-lg text-[11px] font-bold bg-rose-100 text-rose-800";
    }
    if (emptyLabel) emptyLabel.textContent = "Spending Details";
    if (restoreAllLabel) restoreAllLabel.textContent = "Spending Details";
  }

  // Toggle status filter visibility & refresh category list for the active trash tab
  const statusWrap = document.getElementById('recycle-status-filter-wrap');
  if (statusWrap) statusWrap.classList.toggle('hidden', cat !== 'income');
  state.recycle.categories = [];
  state.recycle.paymentStatus = '';
  const allRecStatusRadio = document.querySelector('input[name="filter-rec-status"][value=""]');
  if (allRecStatusRadio) allRecStatusRadio.checked = true;
  syncRecycleCategoryCheckboxes();
  updateRecycleFilterTriggerLabels();

  loadRecycleBinRecords();
}

function syncRecycleCategoryCheckboxes() {
  const listEl = document.getElementById('recycle-cat-filter-list');
  if (!listEl || typeof state === 'undefined' || !state.master) return;
  const isExpense = state.recycle.category === 'expense';
  const source = isExpense ? (state.master.expenseTypes || []) : (state.master.incomeTypes || []);
  const prevSelected = new Set(state.recycle.categories || []);
  const useAll = prevSelected.size === 0;
  listEl.innerHTML = source.map(t => {
    const checked = useAll || prevSelected.has(t.name) ? 'checked' : '';
    return `
      <label class="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
        <input type="checkbox" value="${escapeHtml(t.name)}" ${checked} class="recycle-cat-cb rounded focus:ring-0" style="accent-color: ${t.color_hex};">
        <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${t.color_hex};"></span>
        <span class="truncate">${escapeHtml(t.name)}</span>
      </label>
    `;
  }).join('');
}

function setRecycleDatePreset(preset) {
  const startEl = document.getElementById('filter-rec-start-date');
  const endEl = document.getElementById('filter-rec-end-date');
  if (preset === 'all') {
    if (startEl) startEl.value = '';
    if (endEl) endEl.value = '';
    return;
  }
  const range = computeDatePresetRange(preset);
  if (startEl) startEl.value = range.start;
  if (endEl) endEl.value = range.end;
}

function selectAllRecyclePaymentModes(checked) {
  document.querySelectorAll('.recycle-pay-cb').forEach(cb => { cb.checked = Boolean(checked); });
}

function setRecycleStatusFilter(val) {
  state.recycle.paymentStatus = val || '';
  const radio = document.querySelector(`input[name="filter-rec-status"][value="${val || ''}"]`);
  if (radio) radio.checked = true;
  updateRecycleFilterTriggerLabels();
}

function updateRecycleFilterTriggerLabels() {
  const timeLbl = document.getElementById('recycle-time-btn-label');
  if (timeLbl) {
    if (state.recycle.startDate && state.recycle.endDate) timeLbl.textContent = `${state.recycle.startDate} → ${state.recycle.endDate}`;
    else if (state.recycle.startDate) timeLbl.textContent = `From ${state.recycle.startDate}`;
    else if (state.recycle.endDate) timeLbl.textContent = `Until ${state.recycle.endDate}`;
    else timeLbl.textContent = 'Deleted Date';
  }
  const amtLbl = document.getElementById('recycle-amt-btn-label');
  if (amtLbl) {
    if (state.recycle.minAmt && state.recycle.maxAmt) amtLbl.textContent = `₹${state.recycle.minAmt} - ₹${state.recycle.maxAmt}`;
    else if (state.recycle.minAmt) amtLbl.textContent = `≥ ₹${state.recycle.minAmt}`;
    else if (state.recycle.maxAmt) amtLbl.textContent = `≤ ₹${state.recycle.maxAmt}`;
    else amtLbl.textContent = 'Amount';
  }
  const payLbl = document.getElementById('recycle-pay-btn-label');
  if (payLbl) {
    const allPay = document.querySelectorAll('.recycle-pay-cb').length || 4;
    const len = (state.recycle.paymentMethods || []).length;
    payLbl.textContent = (len === 0 || len === allPay) ? 'Payment' : `Payment (${len})`;
  }
  const statusLbl = document.getElementById('recycle-status-btn-label');
  if (statusLbl) {
    const st = state.recycle.paymentStatus;
    statusLbl.textContent = !st ? 'Status' : (st === 'Not Paid' ? 'Unpaid' : st);
  }
  const catLbl = document.getElementById('recycle-cat-btn-label');
  if (catLbl) {
    const len = (state.recycle.categories || []).length;
    catLbl.textContent = len === 0 ? 'Categories' : `Categories (${len})`;
  }
}

async function loadRecycleBinRecords() {
  const tableBody = document.getElementById('recycle-table-body');
  const emptyState = document.getElementById('recycle-empty-state');
  const paginationEl = document.getElementById('recycle-pagination');
  const countLabel = document.getElementById('recycle-table-count-label');
  const headRow = document.getElementById('recycle-table-head-row');

  // Configure sortable table headers for the active tab
  if (headRow) {
    const _sortIcon = (col) => {
      const activeBy = state.recycle.sortBy || 'deleted_at';
      const activeOrd = state.recycle.sortOrder || 'desc';
      if (col === activeBy) {
        return `<span class="material-symbols-outlined text-[14px] text-indigo-600">${activeOrd === 'desc' ? 'arrow_downward' : 'arrow_upward'}</span>`;
      }
      return `<span class="material-symbols-outlined text-[14px] text-slate-300">unfold_more</span>`;
    };
    const codeLabel = state.recycle.category === 'income' ? 'Tx Code' : 'Expense Code';
    headRow.innerHTML = `
      <th class="py-3 px-4 whitespace-nowrap cursor-pointer hover:text-indigo-600 transition-colors select-none" onclick="toggleRecycleSort('deletion_id')" title="Click to sort by Deleted ID">
        <div class="inline-flex items-center gap-0.5"><span>Deleted ID</span>${_sortIcon('deletion_id')}</div>
      </th>
      <th class="py-3 px-4 whitespace-nowrap cursor-pointer hover:text-indigo-600 transition-colors select-none" onclick="toggleRecycleSort('deleted_at')" title="Click to sort by Deleted At">
        <div class="inline-flex items-center gap-0.5"><span>Deleted At</span>${_sortIcon('deleted_at')}</div>
      </th>
      <th class="py-3 px-4 whitespace-nowrap cursor-pointer hover:text-indigo-600 transition-colors select-none" onclick="toggleRecycleSort('code')" title="Click to sort by ${codeLabel}">
        <div class="inline-flex items-center gap-0.5"><span>${codeLabel}</span>${_sortIcon('code')}</div>
      </th>
      <th class="py-3 px-4 whitespace-nowrap">Category</th>
      <th class="py-3 px-4 text-right whitespace-nowrap cursor-pointer hover:text-indigo-600 transition-colors select-none" onclick="toggleRecycleSort('amount')" title="Click to sort by Amount">
        <div class="inline-flex items-center justify-end gap-0.5 w-full"><span>Amount (₹)</span>${_sortIcon('amount')}</div>
      </th>
      <th class="py-3 px-4 whitespace-nowrap cursor-pointer hover:text-indigo-600 transition-colors select-none" onclick="toggleRecycleSort('auto_delete')" title="Click to sort by Auto-Delete date">
        <div class="inline-flex items-center gap-0.5"><span>Auto-Delete</span>${_sortIcon('auto_delete')}</div>
      </th>
      <th class="py-3 px-4 text-right whitespace-nowrap">Actions</th>
    `;
  }

  try {
    const allPayCbs = document.querySelectorAll('.recycle-pay-cb').length || 4;
    const payMethods = state.recycle.paymentMethods || [];
    const params = new URLSearchParams({
      type: state.recycle.category,
      search: state.recycle.search || '',
      start_date: state.recycle.startDate || '',
      end_date: state.recycle.endDate || '',
      min_amt: state.recycle.minAmt || '',
      max_amt: state.recycle.maxAmt || '',
      payment_methods: (payMethods.length > 0 && payMethods.length < allPayCbs) ? payMethods.join(',') : '',
      categories: (state.recycle.categories || []).join(','),
      payment_status: state.recycle.category === 'income' ? (state.recycle.paymentStatus || '') : '',
      sort_by: state.recycle.sortBy || 'deleted_at',
      sort_order: state.recycle.sortOrder || 'desc',
      page: state.recycle.page,
      per_page: state.recycle.perPage
    });

    const res = await fetch(`/api/recycle-bin?${params.toString()}`);
    if (!res.ok) throw new Error("Failed to load recycle records");
    const data = await res.json();

    // Sync tab counters
    if (data.counts) {
      const incEl = document.getElementById('recycle-count-income');
      if (incEl) incEl.textContent = data.counts.income || 0;
      const expEl = document.getElementById('recycle-count-spending');
      if (expEl) expEl.textContent = data.counts.spending || 0;
      updateRecycleBadgeCounts(data.counts.total || 0);
    }

    if (countLabel) {
      countLabel.textContent = `Showing ${data.total_records} deleted record${data.total_records === 1 ? '' : 's'} (Page ${data.page} of ${data.total_pages})`;
    }

    if (!data.items || data.items.length === 0) {
      if (tableBody) tableBody.innerHTML = '';
      if (emptyState) emptyState.classList.remove('hidden');
      if (paginationEl) paginationEl.innerHTML = '';
      return;
    }

    if (emptyState) emptyState.classList.add('hidden');

    if (tableBody) {
      tableBody.innerHTML = data.items.map(item => {
        const daysLeft = (typeof item.days_left === 'number') ? item.days_left : 30;
        const daysCls = daysLeft <= 1
          ? 'bg-rose-50 text-rose-700 border-rose-200'
          : (daysLeft <= 7 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-100 text-slate-600 border-slate-200');
        const daysText = daysLeft === 0 ? 'Today' : `${daysLeft}d left`;

        return `
          <tr class="hover:bg-slate-50/80 transition-colors">
            <td class="py-2.5 px-4 whitespace-nowrap">
              <span class="inline-flex items-center font-mono font-semibold text-amber-800 bg-amber-100/80 border border-amber-200 px-2 py-0.5 rounded-md text-[10.5px] whitespace-nowrap">${escapeHtml(item.deletion_id)}</span>
            </td>
            <td class="py-2.5 px-4 whitespace-nowrap">
              <span class="font-mono text-slate-600 text-[11px]">${escapeHtml(item.deleted_at)}</span>
            </td>
            <td class="py-2.5 px-4 font-mono font-semibold text-slate-800 whitespace-nowrap">
              ${escapeHtml(item.record_identifier)}
            </td>
            <td class="py-2.5 px-4 whitespace-nowrap">
              <span class="inline-flex px-2 py-0.5 rounded-full text-[10.5px] font-semibold bg-slate-100 text-slate-700">
                ${escapeHtml(item.category || '-')}
              </span>
            </td>
            <td class="py-2.5 px-4 text-right font-headline font-bold text-slate-900 whitespace-nowrap tabular-nums">
              ₹${Number(item.amount).toFixed(2)}
            </td>
            <td class="py-2.5 px-4 whitespace-nowrap">
              <span title="Auto-deletes on ${escapeHtml(item.auto_delete_at || '')}" class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10.5px] font-mono font-bold border ${daysCls}">
                <span>${escapeHtml(item.auto_delete_at || '-')}</span>
                <span class="opacity-75">(${daysText})</span>
              </span>
            </td>
            <td class="py-2.5 px-4 text-right whitespace-nowrap">
              <div class="inline-flex items-center gap-1">
                <button onclick="openRecycleDetails(${item.id})" class="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors" title="View Preserved Original Data">
                  <span class="material-symbols-outlined text-[17px]">visibility</span>
                </button>
                <button onclick="restoreDeletedRecord(${item.id}, '${escapeHtml(item.record_identifier)}', '${escapeHtml(item.deletion_id)}')" class="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors" title="Restore to Active Records">
                  <span class="material-symbols-outlined text-[17px]">restore</span>
                </button>
                <button onclick="permanentDeleteRecycleRecord(${item.id}, '${escapeHtml(item.record_identifier)}', '${escapeHtml(item.deletion_id)}')" class="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Delete Permanently">
                  <span class="material-symbols-outlined text-[17px]">delete_forever</span>
                </button>
              </div>
            </td>
          </tr>
        `;
      }).join('');
    }

    renderRecyclePagination(data.total_records, data.page, data.total_pages);
  } catch (err) {
    console.error("Error loading recycle bin records:", err);
    if (tableBody) tableBody.innerHTML = `<tr><td colspan="7" class="p-6 text-center text-rose-500">Error loading deleted records.</td></tr>`;
  }
}

function renderRecyclePagination(total, page, totalPages) {
  renderLedgerPagination('recycle-pagination', {
    total,
    page,
    totalPages,
    perPage: state.recycle.perPage,
    onPageFnName: 'changeRecyclePage',
    onPerPageFnName: 'changeRecyclePerPage',
    label: 'deleted entries',
    hideWhenEmpty: true,
  });
}

function changeRecyclePerPage(val) {
  const n = parseInt(val, 10);
  state.recycle.perPage = [10, 25, 50, 100, 200].includes(n) ? n : 10;
  state.recycle.page = 1;
  loadRecycleBinRecords();
}

function changeRecyclePage(newPage) {
  if (newPage < 1) return;
  state.recycle.page = newPage;
  loadRecycleBinRecords();
}

function handleRecycleSearchKeyup(e) {
  if (e.key === 'Enter') {
    applyRecycleFilters();
  }
}

function applyRecycleFilters() {
  const input = document.getElementById('recycle-search-input');
  state.recycle.search = input ? input.value.trim() : '';
  state.recycle.startDate = (document.getElementById('filter-rec-start-date')?.value || '').trim();
  state.recycle.endDate = (document.getElementById('filter-rec-end-date')?.value || '').trim();
  state.recycle.minAmt = (document.getElementById('filter-rec-min-amt')?.value || '').trim();
  state.recycle.maxAmt = (document.getElementById('filter-rec-max-amt')?.value || '').trim();

  const payCbs = Array.from(document.querySelectorAll('.recycle-pay-cb'));
  const checkedPay = payCbs.filter(cb => cb.checked).map(cb => cb.value);
  state.recycle.paymentMethods = checkedPay.length > 0 ? checkedPay : [];

  const catCbs = Array.from(document.querySelectorAll('#recycle-cat-filter-list input.recycle-cat-cb'));
  const checkedCats = catCbs.filter(cb => cb.checked).map(cb => cb.value);
  state.recycle.categories = (catCbs.length === 0 || checkedCats.length === catCbs.length) ? [] : checkedCats;

  const statusRadio = document.querySelector('input[name="filter-rec-status"]:checked');
  state.recycle.paymentStatus = statusRadio ? statusRadio.value : '';

  document.querySelectorAll('[id^="popover-recycle-"]').forEach(p => p.classList.add('hidden'));
  state.recycle.page = 1;
  updateRecycleFilterTriggerLabels();
  loadRecycleBinRecords();
}

function applyRecycleSearch() {
  applyRecycleFilters();
}

function toggleRecycleSort(col) {
  if (state.recycle.sortBy === col) {
    state.recycle.sortOrder = state.recycle.sortOrder === 'desc' ? 'asc' : 'desc';
  } else {
    state.recycle.sortBy = col;
    state.recycle.sortOrder = col === 'code' ? 'asc' : 'desc';
  }
  state.recycle.page = 1;
  loadRecycleBinRecords();
}

function resetRecycleFilters() {
  state.recycle.search = '';
  state.recycle.startDate = '';
  state.recycle.endDate = '';
  state.recycle.minAmt = '';
  state.recycle.maxAmt = '';
  state.recycle.paymentMethods = ['Cash', 'UPI', 'Card', 'Bank IMPS'];
  state.recycle.paymentStatus = '';
  state.recycle.categories = [];
  state.recycle.sortBy = 'deleted_at';
  state.recycle.sortOrder = 'desc';
  state.recycle.page = 1;
  state.recycle.perPage = 10;

  const input = document.getElementById('recycle-search-input');
  if (input) input.value = '';
  ['filter-rec-start-date', 'filter-rec-end-date', 'filter-rec-min-amt', 'filter-rec-max-amt'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });

  selectAllRecyclePaymentModes(true);
  const allRadio = document.querySelector('input[name="filter-rec-status"][value=""]');
  if (allRadio) allRadio.checked = true;
  document.querySelectorAll('#recycle-cat-filter-list input.recycle-cat-cb').forEach(cb => { cb.checked = true; });
  document.querySelectorAll('[id^="popover-recycle-"]').forEach(p => p.classList.add('hidden'));

  updateRecycleFilterTriggerLabels();
  loadRecycleBinRecords();
  showToast('Recycle Bin filters reset');
}

function resetRecycleSearch() {
  resetRecycleFilters();
}

async function openRecycleDetails(id) {
  try {
    const recType = state.recycle.category || 'income';
    const res = await fetch(`/api/recycle-bin/${id}?type=${encodeURIComponent(recType)}`);
    if (!res.ok) throw new Error("Could not fetch deleted record details");
    const item = await res.json();

    const isInc = item.record_type === 'income';
    const rd = item.record_data || {};
    const daysLeft = (typeof item.days_left === 'number') ? item.days_left : 30;
    const expiresAt = item.auto_delete_at || '-';

    const iconRing = document.getElementById('recycle-modal-icon-ring');
    const iconEl = document.getElementById('recycle-modal-icon');
    if (iconRing) {
      iconRing.className = isInc
        ? 'w-11 h-11 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0'
        : 'w-11 h-11 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0';
    }
    if (iconEl) iconEl.textContent = isInc ? 'receipt_long' : 'account_balance_wallet';

    const subtitleEl = document.getElementById('recycle-modal-subtitle');
    if (subtitleEl) subtitleEl.textContent = `${item.deletion_id} • ${item.record_identifier}`;

    const daysBadge = document.getElementById('recycle-detail-days-badge');
    if (daysBadge) {
      const cls = daysLeft <= 1
        ? 'bg-rose-50 text-rose-700 border-rose-200'
        : (daysLeft <= 7 ? 'bg-amber-50 text-amber-800 border-amber-200' : 'bg-slate-100 text-slate-700 border-slate-200');
      const txt = daysLeft === 0 ? 'Deletes today' : `Deletes in ${daysLeft}d`;
      daysBadge.className = `px-2.5 py-1 rounded-full text-[11px] font-headline font-bold border inline-flex items-center gap-1 ${cls}`;
      daysBadge.innerHTML = `<span class="material-symbols-outlined text-[14px]">timer</span><span>${txt}</span>`;
    }

    const delIdEl = document.getElementById('recycle-detail-del-id');
    if (delIdEl) delIdEl.textContent = item.deletion_id || '-';

    const delAtEl = document.getElementById('recycle-detail-deleted-at');
    if (delAtEl) delAtEl.textContent = item.deleted_at || '-';

    const expAtEl = document.getElementById('recycle-detail-expires-at');
    if (expAtEl) expAtEl.textContent = `${expiresAt} (${daysLeft === 0 ? 'Today' : daysLeft + 'd left'})`;

    const typeEl = document.getElementById('recycle-detail-type');
    if (typeEl) {
      typeEl.textContent = isInc ? 'Income Billing' : 'Spending Details';
      typeEl.className = isInc
        ? 'px-2 py-0.5 rounded-full font-bold text-[10px] bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase'
        : 'px-2 py-0.5 rounded-full font-bold text-[10px] bg-rose-100 text-rose-800 border border-rose-200 uppercase';
    }

    const identLabelEl = document.getElementById('recycle-detail-ident-label');
    if (identLabelEl) identLabelEl.textContent = isInc ? 'Tx Number' : 'Expense Code';
    const identEl = document.getElementById('recycle-detail-ident');
    if (identEl) identEl.textContent = item.record_identifier || '-';

    const origIdEl = document.getElementById('recycle-detail-orig-id');
    if (origIdEl) origIdEl.textContent = item.original_id ? `#${item.original_id}` : '-';

    const dateEl = document.getElementById('recycle-detail-date');
    if (dateEl) dateEl.textContent = item.original_date || '-';

    const amtEl = document.getElementById('recycle-detail-amount');
    if (amtEl) amtEl.textContent = `₹${Number(item.amount || 0).toFixed(2)}`;

    const partyLabelEl = document.getElementById('recycle-detail-party-label');
    if (partyLabelEl) partyLabelEl.textContent = isInc ? 'Customer Name' : 'Payee / Vendor';
    const partyEl = document.getElementById('recycle-detail-party');
    if (partyEl) partyEl.textContent = item.customer_or_payee || (isInc ? 'Walk-in Customer' : 'Counter Payee');

    const phoneWrap = document.getElementById('recycle-detail-phone-wrap');
    const phoneEl = document.getElementById('recycle-detail-phone');
    if (phoneWrap) phoneWrap.classList.toggle('hidden', !isInc);
    if (phoneEl) phoneEl.textContent = (rd.customer_phone || item.customer_phone || '').trim() || '-';

    const catEl = document.getElementById('recycle-detail-category');
    if (catEl) catEl.textContent = item.category || '-';

    const pmText = item.payment_method || 'Cash';
    const pmEl = document.getElementById('recycle-detail-paymethod');
    if (pmEl) pmEl.textContent = pmText;
    const pmPill = document.getElementById('recycle-detail-paymethod-pill');
    if (pmPill) pmPill.textContent = pmText;

    const discWrap = document.getElementById('recycle-detail-discount-wrap');
    const discEl = document.getElementById('recycle-detail-discount');
    if (discWrap) discWrap.classList.toggle('hidden', !isInc);
    if (discEl) discEl.textContent = `₹${Number(rd.discount ?? item.discount ?? 0).toFixed(2)}`;

    const statusVal = rd.payment_status || item.payment_status || 'Paid';
    const statusWrap = document.getElementById('recycle-detail-status-wrap');
    const statusEl = document.getElementById('recycle-detail-status');
    const statusPill = document.getElementById('recycle-detail-status-pill');
    if (statusWrap) statusWrap.classList.toggle('hidden', !isInc);
    if (statusEl) statusEl.textContent = statusVal;
    if (statusPill) {
      if (!isInc) {
        statusPill.className = 'hidden px-2.5 py-1 rounded-lg text-[11px] font-headline font-bold';
      } else {
        statusPill.textContent = statusVal;
        statusPill.className = statusVal === 'Paid'
          ? 'px-2.5 py-1 rounded-lg text-[11px] font-headline font-bold bg-emerald-50 border border-emerald-200 text-emerald-700'
          : (statusVal === 'Cancelled'
            ? 'px-2.5 py-1 rounded-lg text-[11px] font-headline font-bold bg-rose-50 border border-rose-200 text-rose-700'
            : 'px-2.5 py-1 rounded-lg text-[11px] font-headline font-bold bg-amber-50 border border-amber-200 text-amber-700');
      }
    }

    const descEl = document.getElementById('recycle-detail-desc');
    if (descEl) descEl.textContent = item.description || 'No description recorded';

    // Handle bill line items & bill totals if available
    const billItemsContainer = document.getElementById('recycle-bill-items-container');
    const billNumberBadge = document.getElementById('recycle-bill-number-badge');
    const billItemsList = document.getElementById('recycle-bill-items-list');
    const billTotalsBar = document.getElementById('recycle-bill-totals-bar');

    const billDetails = rd.bill_details || null;
    if (billDetails && billDetails.items && billDetails.items.length > 0) {
      if (billNumberBadge) billNumberBadge.textContent = billDetails.bill_number || '';
      if (billItemsList) {
        billItemsList.innerHTML = billDetails.items.map(bit => `
          <tr class="hover:bg-slate-50">
            <td class="p-2.5 text-slate-500">${escapeHtml(bit.product_code || '-')}</td>
            <td class="p-2.5 font-body text-slate-800">${escapeHtml(bit.item_name || 'Service')}</td>
            <td class="p-2.5 text-center">${bit.quantity}</td>
            <td class="p-2.5 text-right">₹${Number(bit.rate).toFixed(2)}</td>
            <td class="p-2.5 text-right font-bold text-slate-900">₹${Number(bit.line_total).toFixed(2)}</td>
          </tr>
        `).join('');
      }
      if (billTotalsBar) {
        billTotalsBar.innerHTML = `
          <span class="text-slate-500">Subtotal: <strong class="text-slate-800">₹${Number(billDetails.subtotal || 0).toFixed(2)}</strong></span>
          <span class="text-slate-500">Discount: <strong class="text-emerald-700">-₹${Number(billDetails.discount || 0).toFixed(2)}</strong></span>
          <span class="text-slate-500">Extra: <strong class="text-slate-800">₹${Number(billDetails.extra_charges || 0).toFixed(2)}</strong></span>
          <span class="text-slate-900 font-bold">Total: ₹${Number(billDetails.total || 0).toFixed(2)}</span>
        `;
      }
      if (billItemsContainer) billItemsContainer.classList.remove('hidden');
    } else {
      if (billItemsContainer) billItemsContainer.classList.add('hidden');
    }

    // Handle notes (always show cleanly on Spending, show when present on Income)
    const notesContainer = document.getElementById('recycle-notes-container');
    const notesEl = document.getElementById('recycle-detail-notes');
    const notesText = (rd.notes || item.notes || '').trim();
    if (!isInc || notesText) {
      if (notesEl) notesEl.textContent = notesText || 'No notes recorded';
      if (notesContainer) notesContainer.classList.remove('hidden');
    } else {
      if (notesContainer) notesContainer.classList.add('hidden');
    }

    // Attach button actions
    const restoreBtn = document.getElementById('recycle-modal-restore-btn');
    if (restoreBtn) {
      restoreBtn.onclick = () => restoreDeletedRecord(item.id, item.record_identifier, item.deletion_id, true);
    }

    const deleteBtn = document.getElementById('recycle-modal-delete-btn');
    if (deleteBtn) {
      deleteBtn.onclick = () => permanentDeleteRecycleRecord(item.id, item.record_identifier, item.deletion_id, true);
    }

    openModal('modal-recycle-details');
  } catch (err) {
    showToast("Error opening deleted record details", "error");
  }
}

async function restoreDeletedRecord(id, code, delId, fromModal = false) {
  const ok = await showConfirmModal({
    title: 'Restore Record?',
    badge: `#${code}`,
    sub: delId,
    message: 'Put this record back in your active ledger list.',
    confirmLabel: 'Restore',
    confirmIcon: 'restore_from_trash',
    tone: 'green',
  });
  if (!ok) return;

  try {
    const recType = state.recycle.category || 'income';
    const res = await fetch(`/api/recycle-bin/${id}/restore?type=${encodeURIComponent(recType)}`, { method: 'POST' });
    if (!res.ok) throw new Error("Failed to restore record");
    const data = await res.json();
    showToast(data.message || `Record ${code} successfully restored.`);

    if (fromModal) closeModal('modal-recycle-details');

    loadRecycleBinRecords();
    updateRecycleBadge();

    // Refresh active data screens
    loadTodaySummary();
    loadIncomeRecords();
    loadSpendingSummary();
    loadSpendingRecords();
  } catch (err) {
    showToast("Error restoring record", "error");
  }
}

async function permanentDeleteRecycleRecord(id, code, delId, fromModal = false) {
  const ok = await showConfirmModal({
    title: 'Delete Forever?',
    badge: delId,
    sub: code,
    message: 'Remove this record from Recycle Bin for good.',
    warning: 'This cannot be undone.',
    confirmLabel: 'Delete Forever',
    confirmIcon: 'delete_forever',
    tone: 'red',
  });
  if (!ok) return;

  try {
    const recType = state.recycle.category || 'income';
    const res = await fetch(`/api/recycle-bin/${id}?type=${encodeURIComponent(recType)}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Failed to permanently delete record");
    const data = await res.json();
    showToast(data.message || `Record ${code} permanently deleted.`);

    if (fromModal) closeModal('modal-recycle-details');

    loadRecycleBinRecords();
    updateRecycleBadge();
  } catch (err) {
    showToast("Error permanently deleting record", "error");
  }
}

async function confirmRestoreAllRecycleBin() {
  const isIncome = state.recycle.category === 'income';
  const catLabel = isIncome ? 'Income Billing' : 'Spending Details';
  const countEl = document.getElementById(isIncome ? 'recycle-count-income' : 'recycle-count-spending');
  const countVal = parseInt((countEl && countEl.textContent) || '0', 10) || 0;
  if (countVal === 0) {
    showToast(`No deleted records to restore in ${catLabel}.`, 'info');
    return;
  }

  const ok = await showConfirmModal({
    title: 'Restore All Records?',
    badge: `${countVal} ${catLabel}`,
    message: `Put all ${countVal} deleted record${countVal === 1 ? '' : 's'} back into your active ${catLabel} list.`,
    confirmLabel: 'Restore All',
    confirmIcon: 'restore_from_trash',
    tone: 'green',
  });
  if (!ok) return;

  try {
    const res = await fetch(`/api/recycle-bin/restore-all?type=${encodeURIComponent(state.recycle.category)}`, { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to restore all records');
    showToast(data.message || `All records restored to ${catLabel}.`);

    state.recycle.page = 1;
    loadRecycleBinRecords();
    updateRecycleBadge();

    loadTodaySummary();
    loadIncomeRecords();
    loadSpendingSummary();
    loadSpendingRecords();
  } catch (err) {
    showToast(err.message || 'Error restoring all records', 'error');
  }
}

async function confirmEmptyRecycleBin() {
  const catLabel = state.recycle.category === 'income' ? 'Income Billing' : 'Spending Details';
  const ok = await showConfirmModal({
    title: 'Empty Recycle Bin?',
    badge: catLabel,
    message: `Remove all deleted records in ${catLabel} for good.`,
    warning: 'This cannot be undone.',
    confirmLabel: 'Empty Bin',
    confirmIcon: 'delete_forever',
    tone: 'red',
  });
  if (!ok) return;

  try {
    const res = await fetch(`/api/recycle-bin/empty?type=${state.recycle.category}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Failed to empty Recycle Bin");
    const data = await res.json();
    showToast(data.message || `Recycle Bin emptied for ${catLabel}.`);

    loadRecycleBinRecords();
    updateRecycleBadge();
  } catch (err) {
    showToast("Error emptying Recycle Bin", "error");
  }
}

function refreshRecycleBin() {
  loadRecycleBinRecords();
  updateRecycleBadge();
  showToast("Recycle Bin refreshed.");
}
