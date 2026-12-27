/** Master Types Controller: Dynamic Income Types & Expense Types synced across all forms, filters, and charts. */

function getMasterColor(kind, name) {
  const list = kind === 'expense' ? state.master.expenseTypes : state.master.incomeTypes;
  const hit = (list || []).find(t => t.name === name);
  return hit ? hit.color_hex : (kind === 'expense' ? '#6366F1' : '#4338CA');
}

function buildTypeBadgeHtml(kind, name, overrideColor) {
  const color = overrideColor || getMasterColor(kind, name);
  return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border" style="background-color: ${color}1A; color: ${color}; border-color: ${color}40;"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color: ${color};"></span>${escapeHtml(name)}</span>`;
}

async function loadMasterTypes() {
  try {
    const [incRes, expRes] = await Promise.all([
      fetch('/api/master/income-types'),
      fetch('/api/master/expense-types'),
    ]);
    if (incRes.ok) state.master.incomeTypes = await incRes.json();
    if (expRes.ok) state.master.expenseTypes = await expRes.json();

    syncMasterDropdownsAndFilters();
    renderMasterTables();
  } catch (err) {
    console.error("Failed to load master types:", err);
  }
}

function syncMasterDropdownsAndFilters() {
  const activeInc = (state.master.incomeTypes || []).filter(t => t.is_active);
  const activeExp = (state.master.expenseTypes || []).filter(t => t.is_active);

  // 1. Populate all <select data-master-select="income|expense"> elements
  document.querySelectorAll('select[data-master-select]').forEach(sel => {
    const kind = sel.getAttribute('data-master-select');
    const source = kind === 'expense' ? activeExp : activeInc;
    const prevVal = sel.value;
    if (source.length === 0) return;

    sel.innerHTML = source.map(t => `<option value="${escapeHtml(t.name)}" data-type-id="${t.id}" data-color="${escapeHtml(t.color_hex)}">${escapeHtml(t.name)}</option>`).join('');
    if (prevVal && source.some(t => t.name === prevVal)) {
      sel.value = prevVal;
    }
  });

  // 2. Populate Income page category filter checklist
  const incFilterList = document.getElementById('income-cat-filter-list');
  if (incFilterList) {
    const prevSelected = new Set(state.income.categories || []);
    const allInc = state.master.incomeTypes || [];
    const useAll = prevSelected.size === 0;
    incFilterList.innerHTML = allInc.map(t => {
      const checked = useAll || prevSelected.has(t.name) ? 'checked' : '';
      return `
        <label class="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
          <input type="checkbox" value="${escapeHtml(t.name)}" ${checked} class="income-cat-cb rounded focus:ring-0" style="accent-color: ${t.color_hex};">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${t.color_hex};"></span>
          <span class="truncate">${escapeHtml(t.name)}</span>
        </label>
      `;
    }).join('');
  }

  // 3. Populate Spending page category filter checklist
  const expFilterList = document.getElementById('spending-cat-filter-list');
  if (expFilterList) {
    const prevSelected = new Set(state.spending.categories || []);
    const allExp = state.master.expenseTypes || [];
    const useAll = prevSelected.size === 0;
    expFilterList.innerHTML = allExp.map(t => {
      const checked = useAll || prevSelected.has(t.name) ? 'checked' : '';
      return `
        <label class="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
          <input type="checkbox" value="${escapeHtml(t.name)}" ${checked} class="spending-cat-cb rounded focus:ring-0" style="accent-color: ${t.color_hex};">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${t.color_hex};"></span>
          <span class="truncate">${escapeHtml(t.name)}</span>
        </label>
      `;
    }).join('');
  }

  // 4. Populate Products Catalog filter checklist (from income_types)
  const catFilterList = document.getElementById('catalog-cat-filter-list');
  if (catFilterList) {
    const prevSelected = new Set(state.catalogCategories || []);
    const allInc = state.master.incomeTypes || [];
    const useAll = prevSelected.size === 0;
    catFilterList.innerHTML = allInc.map(t => {
      const checked = useAll || prevSelected.has(t.name) ? 'checked' : '';
      return `
        <label class="flex items-center gap-2 cursor-pointer p-1 rounded hover:bg-slate-50">
          <input type="checkbox" value="${escapeHtml(t.name)}" ${checked} class="catalog-cat-cb rounded focus:ring-0" style="accent-color: ${t.color_hex};">
          <span class="w-2 h-2 rounded-full shrink-0" style="background-color: ${t.color_hex};"></span>
          <span class="truncate">${escapeHtml(t.name)}</span>
        </label>
      `;
    }).join('');
  }
}

function _renderSingleMasterTable(kind, tbodyId, countId) {
  const tbody = document.getElementById(tbodyId);
  const countEl = document.getElementById(countId);
  const list = kind === 'expense' ? (state.master.expenseTypes || []) : (state.master.incomeTypes || []);
  if (countEl) countEl.textContent = String(list.length);
  if (!tbody) return;

  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="py-6 text-center text-slate-400">No types added yet.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.map(t => `
    <tr class="hover:bg-slate-50/60 transition-colors">
      <td class="py-2.5 px-4 font-mono text-slate-500">#${t.id}</td>
      <td class="py-2.5 px-4">${buildTypeBadgeHtml(kind, t.name, t.color_hex)}</td>
      <td class="py-2.5 px-4">
        <button type="button" onclick="toggleMasterTypeActive('${kind}', ${t.id}, ${t.is_active ? 'false' : 'true'})" class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${t.is_active ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}">
          ${t.is_active ? 'Active' : 'Hidden'}
        </button>
      </td>
      <td class="py-2.5 px-4 text-right">
        <div class="inline-flex items-center gap-1">
          <button type="button" onclick="editMasterType('${kind}', ${t.id}, '${escapeHtml(t.name).replace(/'/g, "\\'")}', '${t.color_hex}')" title="Rename Type" class="p-1 text-slate-400 hover:text-indigo-700 rounded">
            <span class="material-symbols-outlined text-[17px]">edit</span>
          </button>
          <button type="button" onclick="deleteMasterType('${kind}', ${t.id}, '${escapeHtml(t.name).replace(/'/g, "\\'")}')" title="Delete Type" class="p-1 text-slate-400 hover:text-rose-600 rounded">
            <span class="material-symbols-outlined text-[17px]">delete</span>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function renderMasterTables() {
  _renderSingleMasterTable('income', 'master-income-tbody', 'master-income-count');
  _renderSingleMasterTable('expense', 'master-expense-tbody', 'master-expense-count');
  const badge = document.getElementById('master-counts-badge');
  if (badge) {
    const incLen = (state.master.incomeTypes || []).length;
    const expLen = (state.master.expenseTypes || []).length;
    badge.textContent = `${incLen} Income • ${expLen} Expense`;
  }
}

async function handleMasterTypeSubmit(e, kind) {
  e.preventDefault();
  const isExp = kind === 'expense';
  const nameEl = document.getElementById(isExp ? 'master-exp-name' : 'master-inc-name');
  const colorEl = document.getElementById(isExp ? 'master-exp-color' : 'master-inc-color');
  const name = (nameEl?.value || '').trim();
  const color_hex = colorEl?.value || (isExp ? '#D97706' : '#4338CA');
  if (!name) return;

  const url = isExp ? '/api/master/expense-types' : '/api/master/income-types';
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color_hex, is_active: true }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add type');
    if (nameEl) nameEl.value = '';
    showToast(`Added ${isExp ? 'expense' : 'income'} type: ${data.name}`);
    await loadMasterTypes();
  } catch (err) {
    showToast(err.message || 'Error adding type', 'error');
  }
}

async function toggleMasterTypeActive(kind, id, nextActive) {
  const url = kind === 'expense' ? `/api/master/expense-types/${id}` : `/api/master/income-types/${id}`;
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: nextActive }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update status');
    showToast(`${data.name} set to ${data.is_active ? 'Active' : 'Hidden'}`);
    await loadMasterTypes();
  } catch (err) {
    showToast(err.message || 'Error updating type', 'error');
  }
}

async function editMasterType(kind, id, currentName, currentColor) {
  const newName = prompt(`Rename ${kind} type:`, currentName);
  if (newName === null) return;
  const trimmed = newName.trim();
  if (!trimmed) return;

  const url = kind === 'expense' ? `/api/master/expense-types/${id}` : `/api/master/income-types/${id}`;
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, color_hex: currentColor }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to rename type');
    showToast(`Renamed to ${data.name}`);
    await loadMasterTypes();
  } catch (err) {
    showToast(err.message || 'Error renaming type', 'error');
  }
}

async function deleteMasterType(kind, id, name) {
  const kindLabel = kind === 'expense' ? 'Expense Type' : 'Income Type';
  const ok = await showConfirmModal({
    title: `Delete ${kindLabel}?`,
    badge: name,
    message: 'Past records will keep their saved name text safely.',
    warning: 'This cannot be undone.',
    confirmLabel: 'Delete Type',
    confirmIcon: 'delete',
    tone: 'red',
  });
  if (!ok) return;
  const url = kind === 'expense' ? `/api/master/expense-types/${id}` : `/api/master/income-types/${id}`;
  try {
    const res = await fetch(url, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete type');
    showToast(data.message || `Deleted ${name}`);
    await loadMasterTypes();
  } catch (err) {
    showToast(err.message || 'Error deleting type', 'error');
  }
}

