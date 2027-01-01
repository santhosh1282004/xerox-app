/** Master Types Controller: Dynamic Income & Expense Types + Maximin Perceptual RGB Auto-Color Picker. */

const _masterColorCycleIdx = { income: 0, expense: 0 };

function _hexToRgb(hex) {
  const clean = String(hex || '#2563eb').replace('#', '').trim();
  const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return { r: 37, g: 99, b: 235 };
  const num = parseInt(full, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function _hslToHex(h, s, l) {
  const sat = s / 100;
  const lig = l / 100;
  const k = n => (n + h / 30) % 12;
  const a = sat * Math.min(lig, 1 - lig);
  const f = n => lig - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = x => Math.round(255 * x).toString(16).padStart(2, '0');
  return (`#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`).toUpperCase();
}

function _redmeanDist(hexA, hexB) {
  const a = _hexToRgb(hexA);
  const b = _hexToRgb(hexB);
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt((2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db);
}

function getRankedDistinctColors(usedHexList) {
  const used = (usedHexList || []).filter(Boolean);
  const candidates = [];
  for (let h = 0; h < 360; h += 10) {
    // Lower lightness slightly on yellow-green band for crisp legibility on both Light & Dark UI
    const light = (h >= 45 && h <= 155) ? 40 : 48;
    const hex = _hslToHex(h, 74, light);
    let minDist = Infinity;
    for (const u of used) {
      minDist = Math.min(minDist, _redmeanDist(hex, u));
    }
    candidates.push({ hex, minDist: used.length ? minDist : 999 });
  }
  candidates.sort((a, b) => b.minDist - a.minDist);
  return candidates;
}

function _updateMasterColorHint(kind, hex, isAuto) {
  const isExp = kind === 'expense';
  const dot = document.getElementById(isExp ? 'master-exp-color-dot' : 'master-inc-color-dot');
  const hint = document.getElementById(isExp ? 'master-exp-rgb-hint' : 'master-inc-rgb-hint');
  const rgb = _hexToRgb(hex);
  if (dot) dot.style.backgroundColor = hex;
  if (hint) {
    hint.textContent = isAuto
      ? `Next: ${hex.toUpperCase()} • rgb(${rgb.r}, ${rgb.g}, ${rgb.b}) (farthest unused)`
      : `Custom: ${hex.toUpperCase()} • rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
  }
}

function applyAutoSuggestedMasterColor(kind, resetCycle = false) {
  const isExp = kind === 'expense';
  const input = document.getElementById(isExp ? 'master-exp-color' : 'master-inc-color');
  const list = isExp ? (state.master.expenseTypes || []) : (state.master.incomeTypes || []);
  if (resetCycle) _masterColorCycleIdx[kind] = 0;

  // Greedy Maximin queue so each click on Refresh jumps to a noticeably different hue
  const simUsed = list.map(t => t.color_hex).filter(Boolean);
  const pool = [];
  for (let i = 0; i < 8; i++) {
    const ranked = getRankedDistinctColors(simUsed);
    if (!ranked.length) break;
    pool.push(ranked[0].hex);
    simUsed.push(ranked[0].hex);
  }
  const picked = pool[(_masterColorCycleIdx[kind] || 0) % pool.length] || '#2563EB';
  if (input) input.value = picked;
  _updateMasterColorHint(kind, picked, true);
  return picked;
}

function cycleSuggestedMasterColor(kind) {
  _masterColorCycleIdx[kind] = (_masterColorCycleIdx[kind] || 0) + 1;
  applyAutoSuggestedMasterColor(kind, false);
}

function onManualMasterColorPick(kind, hex) {
  _updateMasterColorHint(kind, hex, false);
}

function getMasterColor(kind, name) {
  const list = kind === 'expense' ? state.master.expenseTypes : state.master.incomeTypes;
  const hit = (list || []).find(t => t.name === name);
  return hit ? hit.color_hex : (kind === 'expense' ? '#6366F1' : '#4338CA');
}

function buildTypeBadgeHtml(kind, name, overrideColor) {
  const clean = (name || '').trim();
  if (!clean) return `<span class="text-slate-400 text-[11px]">—</span>`;
  const color = overrideColor || getMasterColor(kind, clean);
  return `<span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border" style="background-color: ${color}1A; color: ${color}; border-color: ${color}40;"><span class="w-1.5 h-1.5 rounded-full shrink-0" style="background-color: ${color};"></span>${escapeHtml(clean)}</span>`;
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
    applyAutoSuggestedMasterColor('income', true);
    applyAutoSuggestedMasterColor('expense', true);
    if (typeof updateProductsAndTypesKpis === 'function') updateProductsAndTypesKpis();
    if (typeof syncRecycleCategoryCheckboxes === 'function') syncRecycleCategoryCheckboxes();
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
    if (source.length === 0) {
      sel.innerHTML = `<option value="" disabled selected>No active ${kind === 'expense' ? 'expense' : 'income'} types</option>`;
      return;
    }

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
          <button type="button" onclick="editMasterType('${kind}', ${t.id})" title="Edit Type" class="p-1 text-slate-400 hover:text-indigo-700 rounded">
            <span class="material-symbols-outlined text-[17px]">edit</span>
          </button>
          <button type="button" onclick="deleteMasterType('${kind}', ${t.id})" title="Delete Type" class="p-1 text-slate-400 hover:text-rose-600 rounded">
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

let _editMasterIsActive = true;

function _findMasterType(kind, id) {
  const list = kind === 'expense' ? (state.master.expenseTypes || []) : (state.master.incomeTypes || []);
  return list.find(t => Number(t.id) === Number(id)) || null;
}

function _renderEditMasterActiveBtn() {
  const btn = document.getElementById('edit-master-active-btn');
  const dot = document.getElementById('edit-master-active-dot');
  const label = document.getElementById('edit-master-active-label');
  if (!btn || !dot || !label) return;
  if (_editMasterIsActive) {
    btn.className = 'w-full h-9 px-3 rounded-xl border text-[12px] font-headline font-semibold flex items-center justify-center gap-1.5 transition-colors bg-emerald-50 text-emerald-700 border-emerald-200';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    label.textContent = 'Active';
  } else {
    btn.className = 'w-full h-9 px-3 rounded-xl border text-[12px] font-headline font-semibold flex items-center justify-center gap-1.5 transition-colors bg-slate-100 text-slate-500 border-slate-200';
    dot.className = 'w-2 h-2 rounded-full bg-slate-400';
    label.textContent = 'Hidden';
  }
}

function toggleEditMasterActiveDraft() {
  _editMasterIsActive = !_editMasterIsActive;
  _renderEditMasterActiveBtn();
}

function updateMasterEditPreview() {
  const kind = document.getElementById('edit-master-kind')?.value || 'income';
  const name = (document.getElementById('edit-master-name')?.value || '').trim() || 'Type Name';
  const color = document.getElementById('edit-master-color')?.value || (kind === 'expense' ? '#D97706' : '#059669');
  const hexEl = document.getElementById('edit-master-color-hex');
  const prevEl = document.getElementById('edit-master-preview-wrap');
  if (hexEl) hexEl.textContent = color.toUpperCase();
  if (prevEl) prevEl.innerHTML = buildTypeBadgeHtml(kind, name, color);
}

function editMasterType(kind, id) {
  const item = _findMasterType(kind, id);
  if (!item) {
    showToast('Type not found. Refresh and try again.', 'error');
    return;
  }

  const isExp = kind === 'expense';
  document.getElementById('edit-master-kind').value = isExp ? 'expense' : 'income';
  document.getElementById('edit-master-id').value = String(item.id);
  document.getElementById('edit-master-name').value = item.name || '';
  document.getElementById('edit-master-color').value = item.color_hex || (isExp ? '#D97706' : '#059669');
  _editMasterIsActive = Boolean(item.is_active);
  _renderEditMasterActiveBtn();

  const titleEl = document.getElementById('edit-master-title');
  const idBadge = document.getElementById('edit-master-id-badge');
  const iconBox = document.getElementById('edit-master-icon-box');
  const iconEl = document.getElementById('edit-master-icon');
  const saveBtn = document.getElementById('edit-master-save-btn');

  if (titleEl) titleEl.textContent = isExp ? 'Edit Expense Type' : 'Edit Income Type';
  if (idBadge) idBadge.textContent = `ID #${item.id}`;
  if (iconEl) iconEl.textContent = isExp ? 'account_balance_wallet' : 'payments';
  if (iconBox) {
    iconBox.className = isExp
      ? 'w-9 h-9 rounded-xl bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0'
      : 'w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-600 flex items-center justify-center shrink-0';
  }
  if (saveBtn) {
    saveBtn.className = isExp
      ? 'px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-[12px] font-headline font-semibold shadow-sm flex items-center gap-1.5 transition-all'
      : 'px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-headline font-semibold shadow-sm flex items-center gap-1.5 transition-all';
  }

  updateMasterEditPreview();
  openModal('modal-edit-master-type');
  setTimeout(() => document.getElementById('edit-master-name')?.focus(), 50);
}

async function handleEditMasterTypeSubmit(e) {
  e.preventDefault();
  const kind = document.getElementById('edit-master-kind')?.value || 'income';
  const id = document.getElementById('edit-master-id')?.value;
  const trimmed = (document.getElementById('edit-master-name')?.value || '').trim();
  const color_hex = document.getElementById('edit-master-color')?.value || (kind === 'expense' ? '#D97706' : '#059669');
  if (!trimmed || !id) return;

  const url = kind === 'expense' ? `/api/master/expense-types/${id}` : `/api/master/income-types/${id}`;
  try {
    const res = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: trimmed, color_hex, is_active: _editMasterIsActive }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update type');
    closeModal('modal-edit-master-type');
    showToast(`Updated ${data.name}`);
    await loadMasterTypes();
  } catch (err) {
    showToast(err.message || 'Error updating type', 'error');
  }
}

async function deleteMasterType(kind, id) {
  const item = _findMasterType(kind, id);
  const name = item ? item.name : `#${id}`;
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

