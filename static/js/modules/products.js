/** Products & Types Controller: Auto Numeric IDs, Active/Hidden Status, 2-Tab Hub, Sorting & Filtering. */

let _editProductIsActive = true;

function switchProductsTypesTab(tab) {
  const activeTab = tab === 'types' ? 'types' : 'products';
  state.productsTypesTab = activeTab;

  const panelProd = document.getElementById('pt-tab-panel-products');
  const panelTypes = document.getElementById('pt-tab-panel-types');
  const btnProd = document.getElementById('pt-tab-btn-products');
  const btnTypes = document.getElementById('pt-tab-btn-types');

  if (panelProd) panelProd.classList.toggle('hidden', activeTab !== 'products');
  if (panelTypes) panelTypes.classList.toggle('hidden', activeTab !== 'types');

  if (btnProd) {
    btnProd.setAttribute('aria-selected', activeTab === 'products' ? 'true' : 'false');
    btnProd.className = activeTab === 'products'
      ? 'pt-tab-btn pt-tab-active px-4 py-2 rounded-xl text-[13px] font-headline font-bold flex items-center gap-2 transition-all cursor-pointer'
      : 'pt-tab-btn px-4 py-2 rounded-xl text-[13px] font-headline font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-2 transition-all cursor-pointer';
  }
  if (btnTypes) {
    btnTypes.setAttribute('aria-selected', activeTab === 'types' ? 'true' : 'false');
    btnTypes.className = activeTab === 'types'
      ? 'pt-tab-btn pt-tab-active px-4 py-2 rounded-xl text-[13px] font-headline font-bold flex items-center gap-2 transition-all cursor-pointer'
      : 'pt-tab-btn px-4 py-2 rounded-xl text-[13px] font-headline font-semibold text-slate-600 hover:text-slate-900 flex items-center gap-2 transition-all cursor-pointer';
  }
}

function updateProductsAndTypesKpis() {
  const prods = state.products || [];
  const incTypes = (state.master && state.master.incomeTypes) || [];
  const expTypes = (state.master && state.master.expenseTypes) || [];

  const pActive = prods.filter(p => p.is_active !== false).length;
  const pHidden = prods.length - pActive;
  const iActive = incTypes.filter(t => t.is_active).length;
  const iHidden = incTypes.length - iActive;
  const eActive = expTypes.filter(t => t.is_active).length;
  const eHidden = expTypes.length - eActive;

  const pVal = document.getElementById('kpi-products-total-val');
  const pSub = document.getElementById('kpi-products-sub');
  const iVal = document.getElementById('kpi-income-types-val');
  const iSub = document.getElementById('kpi-income-types-sub');
  const eVal = document.getElementById('kpi-expense-types-val');
  const eSub = document.getElementById('kpi-expense-types-sub');
  const tProdBadge = document.getElementById('pt-tab-products-badge');
  const tTypesBadge = document.getElementById('pt-tab-types-badge');

  if (pVal) pVal.textContent = String(prods.length);
  if (pSub) pSub.textContent = `• ${pActive} active • ${pHidden} hidden`;
  if (iVal) iVal.textContent = String(incTypes.length);
  if (iSub) iSub.textContent = `• ${iActive} active • ${iHidden} hidden`;
  if (eVal) eVal.textContent = String(expTypes.length);
  if (eSub) eSub.textContent = `• ${eActive} active • ${eHidden} hidden`;
  if (tProdBadge) tProdBadge.textContent = String(prods.length);
  if (tTypesBadge) tTypesBadge.textContent = String(incTypes.length + expTypes.length);
}

async function loadNextProductCode() {
  try {
    const res = await fetch('/api/products/next-id');
    if (!res.ok) return;
    const data = await res.json();
    const codeInput = document.getElementById('new-prod-code');
    if (codeInput && data.next_product_code) {
      codeInput.value = String(data.next_product_code);
    }
  } catch (err) {
    console.error('Could not fetch next product ID:', err);
  }
}

async function loadProductsCatalog() {
  try {
    if (typeof initCustomSelects === 'function') {
      const sel = document.getElementById('catalog-status-select');
      if (sel && sel.parentElement) initCustomSelects(sel.parentElement);
    }
    const res = await fetch('/api/products');
    if (res.ok) {
      state.products = await res.json();
      renderCatalogTable();
      renderProductsDropdown();
      updateProductsAndTypesKpis();
      loadNextProductCode();
    }
  } catch (err) {
    console.error("Failed to load catalog:", err);
  }
}

function setCatalogStatusFilter(status) {
  const val = ['all', 'active', 'hidden'].includes(status) ? status : 'all';
  state.catalogStatus = val;
  state.catalogPage = 1;
  const sel = document.getElementById('catalog-status-select');
  if (sel && sel.value !== val) {
    sel.value = val;
    if (typeof refreshCustomSelect === 'function') refreshCustomSelect(sel);
  }
  renderCatalogTable();
}

function updateCatalogPriceLabel() {
  const lbl = document.getElementById('catalog-price-btn-label');
  if (!lbl) return;
  const mn = state.catalogMinPrice;
  const mx = state.catalogMaxPrice;
  if (mn !== '' && mx !== '') lbl.textContent = `₹${mn} - ₹${mx}`;
  else if (mn !== '') lbl.textContent = `≥ ₹${mn}`;
  else if (mx !== '') lbl.textContent = `≤ ₹${mx}`;
  else lbl.textContent = 'Price';
}

function renderCatalogTable(filterText = null) {
  const tbody = document.getElementById('catalog-table-body');
  if (!tbody) return;

  const query = (filterText !== null ? filterText : (state.catalogSearch || '')).trim().toLowerCase();
  const allowedCats = state.catalogCategories || [];
  const statusFilter = state.catalogStatus || 'all';
  const minP = state.catalogMinPrice !== '' && state.catalogMinPrice !== undefined ? parseFloat(state.catalogMinPrice) : null;
  const maxP = state.catalogMaxPrice !== '' && state.catalogMaxPrice !== undefined ? parseFloat(state.catalogMaxPrice) : null;

  let items = (state.products || []).filter(p => {
    const isActive = p.is_active !== false;
    const price = Number(p.price || 0);
    const matchesQuery = !query ||
      String(p.product_code || '').toLowerCase().includes(query) ||
      String(p.name || '').toLowerCase().includes(query) ||
      String(p.category || '').toLowerCase().includes(query);
    const matchesCat = allowedCats.length === 0 || allowedCats.includes(p.category);
    const matchesStatus = statusFilter === 'all' || (statusFilter === 'active' ? isActive : !isActive);
    const matchesMin = minP === null || isNaN(minP) || price >= minP;
    const matchesMax = maxP === null || isNaN(maxP) || price <= maxP;
    return matchesQuery && matchesCat && matchesStatus && matchesMin && matchesMax;
  });

  // Apply Catalog Sorting
  const _prodCodeCmp = (a, b) => {
    const sa = String(a.product_code || '').trim();
    const sb = String(b.product_code || '').trim();
    const na = /^\d+$/.test(sa) ? Number(sa) : null;
    const nb = /^\d+$/.test(sb) ? Number(sb) : null;
    if (na !== null && nb !== null) return na - nb;
    if (na !== null) return -1;
    if (nb !== null) return 1;
    return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
  };
  const sort = state.catalogSort || 'default';
  if (sort === 'id_asc') {
    items.sort(_prodCodeCmp);
  } else if (sort === 'id_desc') {
    items.sort((a, b) => _prodCodeCmp(b, a));
  } else if (sort === 'price_asc') {
    items.sort((a, b) => a.price - b.price);
  } else if (sort === 'price_desc') {
    items.sort((a, b) => b.price - a.price);
  } else if (sort === 'name_asc') {
    items.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sort === 'name_desc') {
    items.sort((a, b) => b.name.localeCompare(a.name));
  }

  if (items.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="py-8 text-center text-slate-400 font-body text-[12px]">
          No products found matching the selected filters.
        </td>
      </tr>
    `;
    renderLedgerPagination('catalog-pagination', {
      total: 0,
      page: 1,
      totalPages: 1,
      perPage: state.catalogPerPage || 10,
      onPageFnName: 'changeCatalogPage',
      onPerPageFnName: 'changeCatalogPerPage',
      label: 'products',
    });
    return;
  }

  const perPage = Math.max(1, Number(state.catalogPerPage) || 10);
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / perPage));
  const safePage = Math.min(Math.max(1, Number(state.catalogPage) || 1), totalPages);
  state.catalogPage = safePage;
  const pageItems = items.slice((safePage - 1) * perPage, safePage * perPage);

  tbody.innerHTML = pageItems.map(p => {
    const isActive = p.is_active !== false;
    const catBadge = buildTypeBadgeHtml('income', p.category, p.income_type_color);
    return `
      <tr class="hover:bg-slate-50/70 transition-colors ${isActive ? '' : 'opacity-65'}">
        <td class="py-3 px-4 font-mono font-bold text-indigo-700 whitespace-nowrap">
          <span class="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-100">${escapeHtml(p.product_code)}</span>
        </td>
        <td class="py-3 px-4 font-medium text-slate-900">${escapeHtml(p.name)}</td>
        <td class="py-3 px-4">
          ${catBadge}
        </td>
        <td class="py-3 px-4 text-right font-headline font-bold text-slate-900 whitespace-nowrap tabular-nums">
          ₹${Number(p.price).toFixed(2)}
        </td>
        <td class="py-3 px-4">
          <button type="button" onclick="toggleProductActive(${Number(p.id)}, ${isActive ? 'false' : 'true'})"
            class="px-2.5 py-0.5 rounded-full text-[10px] font-bold border transition-colors ${isActive ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-slate-100 text-slate-500 border-slate-200'}">
            ${isActive ? 'Active' : 'Hidden'}
          </button>
        </td>
        <td class="py-3 px-4 text-right whitespace-nowrap">
          <div class="inline-flex items-center gap-1">
            <button type="button" onclick="openEditProduct(${Number(p.id)})" title="Edit product" class="p-1.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors">
              <span class="material-symbols-outlined text-[18px]">edit</span>
            </button>
            <button type="button" onclick="deleteProductItem(${Number(p.id)})" title="Delete product" class="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
              <span class="material-symbols-outlined text-[18px]">delete</span>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  renderLedgerPagination('catalog-pagination', {
    total,
    page: safePage,
    totalPages,
    perPage,
    onPageFnName: 'changeCatalogPage',
    onPerPageFnName: 'changeCatalogPerPage',
    label: 'products',
  });
}

function changeCatalogPage(newPage) {
  if (newPage < 1) return;
  state.catalogPage = newPage;
  renderCatalogTable();
}

function changeCatalogPerPage(val) {
  const n = parseInt(val, 10);
  state.catalogPerPage = [10, 25, 50, 100, 200].includes(n) ? n : 10;
  state.catalogPage = 1;
  renderCatalogTable();
}

async function toggleProductActive(id, nextActive) {
  try {
    const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ is_active: Boolean(nextActive) }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to update product status');
    const updatedName = (data.product && data.product.name) || 'Product';
    showToast(`${updatedName} set to ${nextActive ? 'Active' : 'Hidden'}`);
    await loadProductsCatalog();
  } catch (err) {
    showToast(err.message || 'Error updating status', 'error');
  }
}

function toggleCatalogIdSort() {
  const current = state.catalogSort;
  const next = (current === 'id_asc') ? 'id_desc' : 'id_asc';
  state.catalogSort = next;
  syncCatalogSortUI();
  renderCatalogTable();
  const label = next === 'id_asc' ? 'Product ID: Low to High' : 'Product ID: High to Low';
  showToast(`Sorted by ${label}`);
}

function toggleCatalogPriceSort() {
  const current = state.catalogSort;
  const next = (current === 'price_asc') ? 'price_desc' : 'price_asc';
  state.catalogSort = next;
  syncCatalogSortUI();
  renderCatalogTable();
  const label = next === 'price_asc' ? 'Price: Lowest to Highest' : 'Price: Highest to Lowest';
  showToast(`Sorted by ${label}`);
}

function toggleCatalogNameSort() {
  const current = state.catalogSort;
  const next = (current === 'name_asc') ? 'name_desc' : 'name_asc';
  state.catalogSort = next;
  syncCatalogSortUI();
  renderCatalogTable();
  const label = next === 'name_asc' ? 'Name: A to Z' : 'Name: Z to A';
  showToast(`Sorted by ${label}`);
}

function applyCatalogFilters() {
  const searchInput = document.getElementById('catalog-search');
  state.catalogSearch = searchInput ? searchInput.value.trim() : '';
  const minEl = document.getElementById('filter-catalog-min-price');
  const maxEl = document.getElementById('filter-catalog-max-price');
  state.catalogMinPrice = minEl ? minEl.value.trim() : '';
  state.catalogMaxPrice = maxEl ? maxEl.value.trim() : '';
  state.catalogPage = 1;

  const catCbs = Array.from(document.querySelectorAll('#catalog-cat-filter-list input.catalog-cat-cb'));
  const checked = catCbs.filter(cb => cb.checked).map(cb => cb.value);
  state.catalogCategories = (checked.length === catCbs.length) ? [] : checked;

  const pop = document.getElementById('popover-catalog-cat');
  if (pop && !pop.classList.contains('hidden')) pop.classList.add('hidden');
  const pricePop = document.getElementById('popover-catalog-price');
  if (pricePop && !pricePop.classList.contains('hidden')) pricePop.classList.add('hidden');

  const catBtnLabel = document.getElementById('catalog-cat-btn-label');
  if (catBtnLabel) {
    if (catCbs.length === 0 || checked.length === catCbs.length) catBtnLabel.textContent = 'Categories: All';
    else catBtnLabel.textContent = `Categories (${checked.length})`;
  }
  updateCatalogPriceLabel();

  syncCatalogSortUI();
  renderCatalogTable();
  showToast("Catalog filters applied");
}

function resetCatalogFilters() {
  state.catalogSearch = '';
  state.catalogSort = 'default';
  state.catalogCategories = [];
  state.catalogMinPrice = '';
  state.catalogMaxPrice = '';
  state.catalogPage = 1;

  const searchInput = document.getElementById('catalog-search');
  if (searchInput) searchInput.value = '';
  const minEl = document.getElementById('filter-catalog-min-price');
  if (minEl) minEl.value = '';
  const maxEl = document.getElementById('filter-catalog-max-price');
  if (maxEl) maxEl.value = '';

  document.querySelectorAll('#catalog-cat-filter-list input.catalog-cat-cb').forEach(cb => {
    cb.checked = true;
  });

  const catBtnLabel = document.getElementById('catalog-cat-btn-label');
  if (catBtnLabel) catBtnLabel.textContent = 'Categories: All';
  updateCatalogPriceLabel();

  setCatalogStatusFilter('all');
  syncCatalogSortUI();
  renderCatalogTable();
  showToast("Catalog filters reset");
}

function syncCatalogSortUI() {
  const s = state.catalogSort || 'default';

  const colId = document.getElementById('col-sort-cat-id');
  const colPrice = document.getElementById('col-sort-cat-price');
  const colName = document.getElementById('col-sort-cat-name');

  if (colId) {
    if (s === 'id_asc') {
      colId.textContent = 'arrow_upward';
      colId.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else if (s === 'id_desc') {
      colId.textContent = 'arrow_downward';
      colId.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else {
      colId.textContent = 'unfold_more';
      colId.className = 'material-symbols-outlined text-[15px] text-slate-300';
    }
  }

  if (colPrice) {
    if (s === 'price_asc') {
      colPrice.textContent = 'arrow_upward';
      colPrice.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else if (s === 'price_desc') {
      colPrice.textContent = 'arrow_downward';
      colPrice.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else {
      colPrice.textContent = 'unfold_more';
      colPrice.className = 'material-symbols-outlined text-[15px] text-slate-300';
    }
  }

  if (colName) {
    if (s === 'name_asc') {
      colName.textContent = 'arrow_upward';
      colName.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else if (s === 'name_desc') {
      colName.textContent = 'arrow_downward';
      colName.className = 'material-symbols-outlined text-[15px] text-indigo-600';
    } else {
      colName.textContent = 'unfold_more';
      colName.className = 'material-symbols-outlined text-[15px] text-slate-300';
    }
  }
}

async function handleNewProductSubmit(e) {
  e.preventDefault();
  const nameInput = document.getElementById('new-prod-name');
  const priceInput = document.getElementById('new-prod-price');
  const catInput = document.getElementById('new-prod-category');

  const name = nameInput.value.trim();
  const price = parseFloat(priceInput.value) || 0;
  const category = catInput.value;

  if (!name) {
    showToast("Product Name is required", "error");
    return;
  }

  try {
    // Omit product_code so backend safely assigns the next sequential number (1, 2, 3, 4...)
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, price, category, is_active: true })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to add product", "error");
      return;
    }

    showToast(`Product #${data.product_code} — ${data.name} added!`);
    nameInput.value = '';
    priceInput.value = '';
    await loadProductsCatalog();
  } catch (err) {
    showToast("Network error while adding product", "error");
  }
}

async function deleteProductItem(id) {
  const prod = (state.products || []).find(item => Number(item.id) === Number(id));
  const code = prod ? prod.product_code : String(id);
  const name = prod ? prod.name : '';
  const ok = await showConfirmModal({
    title: 'Delete Product?',
    badge: code,
    sub: name,
    message: 'Remove this item from your catalog. Past bills keep their saved name and price.',
    warning: 'This cannot be undone.',
    confirmLabel: 'Delete Product',
    confirmIcon: 'delete',
    tone: 'red',
  });
  if (!ok) return;
  try {
    const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Delete failed");
    showToast(`Deleted product ${code}`);
    await loadProductsCatalog();
  } catch (err) {
    showToast("Error deleting product", "error");
  }
}

function _renderEditProductActiveBtn() {
  const btn = document.getElementById('edit-prod-active-btn');
  const dot = document.getElementById('edit-prod-active-dot');
  const label = document.getElementById('edit-prod-active-label');
  if (!btn || !dot || !label) return;
  if (_editProductIsActive) {
    btn.className = 'w-full h-9 px-3 rounded-xl border text-[12px] font-headline font-semibold flex items-center justify-center gap-1.5 transition-colors bg-emerald-50 text-emerald-700 border-emerald-200';
    dot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    label.textContent = 'Active (Visible on Billing)';
  } else {
    btn.className = 'w-full h-9 px-3 rounded-xl border text-[12px] font-headline font-semibold flex items-center justify-center gap-1.5 transition-colors bg-slate-100 text-slate-500 border-slate-200';
    dot.className = 'w-2 h-2 rounded-full bg-slate-400';
    label.textContent = 'Hidden (Not on Billing)';
  }
}

function toggleEditProductActiveDraft() {
  _editProductIsActive = !_editProductIsActive;
  _renderEditProductActiveBtn();
}

async function openEditProduct(id) {
  try {
    let p = (state.products || []).find(item => Number(item.id) === Number(id));
    if (!p) {
      const res = await fetch(`/api/products/${id}`);
      if (res.ok) p = await res.json();
    }
    if (!p) throw new Error("Product not found");

    document.getElementById('edit-prod-id').value = p.id;
    document.getElementById('edit-prod-code').value = p.product_code;
    document.getElementById('edit-prod-name').value = p.name;
    document.getElementById('edit-prod-category').value = p.category || 'Xerox Services';
    document.getElementById('edit-prod-price').value = p.price;
    _editProductIsActive = p.is_active !== false;
    _renderEditProductActiveBtn();

    openModal('modal-edit-product');
  } catch (err) {
    showToast("Error opening product for edit", "error");
  }
}

async function handleEditProductSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('edit-prod-id').value;
  const product_code = document.getElementById('edit-prod-code').value.trim();
  const name = document.getElementById('edit-prod-name').value.trim();
  const price = parseFloat(document.getElementById('edit-prod-price').value) || 0;
  const category = document.getElementById('edit-prod-category').value;

  if (!product_code || !name) {
    showToast("Product ID and Product Name are required", "error");
    return;
  }

  try {
    const res = await fetch(`/api/products/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_code, name, price, category, is_active: _editProductIsActive })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to update product", "error");
      return;
    }

    showToast(`Product [${product_code}] updated!`);
    closeModal('modal-edit-product');
    await loadProductsCatalog();
  } catch (err) {
    showToast("Network error while updating product", "error");
  }
}
