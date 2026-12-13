/** Products & Services Catalog CRUD, Sorting, and Filtering. */

// =========================================================================
// 7. SETTINGS & PRODUCTS CATALOG MANAGEMENT
// =========================================================================
async function loadProductsCatalog() {
  try {
    const res = await fetch('/api/products');
    if (res.ok) {
      state.products = await res.json();
      renderCatalogTable();
      renderProductsDropdown();
      const badge = document.getElementById('catalog-count-badge');
      if (badge) badge.textContent = `${state.products.length} Products & Services`;
    }
  } catch (err) {
    console.error("Failed to load catalog:", err);
  }
}

function renderCatalogTable(filterText = null) {
  const tbody = document.getElementById('catalog-table-body');
  if (!tbody) return;

  const query = (filterText !== null ? filterText : (state.catalogSearch || '')).trim().toLowerCase();
  const allowedCats = state.catalogCategories || ['Xerox Services', 'Product Sales'];

  let items = state.products.filter(p => {
    const matchesQuery = !query ||
      p.product_code.toLowerCase().includes(query) ||
      p.name.toLowerCase().includes(query) ||
      p.category.toLowerCase().includes(query);
    const matchesCat = allowedCats.includes(p.category);
    return matchesQuery && matchesCat;
  });

  // Apply Catalog Sorting
  const sort = state.catalogSort || 'default';
  if (sort === 'price_asc') {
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
        <td colspan="5" class="py-8 text-center text-slate-400 font-body text-[12px]">
          No products found matching the selected filters.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = items.map(p => {
    const catClass = p.category === 'Xerox Services' ? 'bg-indigo-50 text-indigo-700 border-indigo-100' :
                     (p.category === 'Product Sales' ? 'bg-emerald-50 text-emerald-700 border-emerald-100' : 'bg-amber-50 text-amber-700 border-amber-100');
    return `
      <tr class="hover:bg-slate-50/70 transition-colors">
        <td class="py-3 px-4 font-mono font-bold text-indigo-700">
          <span class="px-2 py-0.5 rounded bg-indigo-50 border border-indigo-100">${p.product_code}</span>
        </td>
        <td class="py-3 px-4 font-medium text-slate-900">${p.name}</td>
        <td class="py-3 px-4">
          <span class="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold border ${catClass}">${p.category}</span>
        </td>
        <td class="py-3 px-4 text-right font-headline font-bold text-slate-900">
          ₹${p.price.toFixed(2)}
        </td>
        <td class="py-3 px-4 text-right">
          <div class="inline-flex items-center gap-1">
            <button onclick="openEditProduct(${p.id})" title="Edit product" class="p-1.5 text-slate-400 hover:text-indigo-700 hover:bg-indigo-50 rounded-lg transition-colors">
              <span class="material-symbols-outlined text-[18px]">edit</span>
            </button>
            <button onclick="deleteProductItem(${p.id}, '${p.product_code}', '${p.name.replace(/'/g, "\\'")}')" title="Delete product" class="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors">
              <span class="material-symbols-outlined text-[18px]">delete</span>
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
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

  const cats = [];
  ['xerox', 'product'].forEach(key => {
    const cb = document.getElementById(`cat-filter-${key}`);
    if (cb && cb.checked) cats.push(cb.value);
  });
  state.catalogCategories = cats.length > 0 ? cats : ['Xerox Services', 'Product Sales'];

  const pop = document.getElementById('popover-catalog-cat');
  if (pop && !pop.classList.contains('hidden')) pop.classList.add('hidden');

  const catBtnLabel = document.getElementById('catalog-cat-btn-label');
  if (catBtnLabel) {
    if (state.catalogCategories.length === 2) catBtnLabel.textContent = 'Categories: All';
    else catBtnLabel.textContent = `Categories (${state.catalogCategories.length})`;
  }

  syncCatalogSortUI();
  renderCatalogTable();
  showToast("Catalog filters applied");
}

function resetCatalogFilters() {
  state.catalogSearch = '';
  state.catalogSort = 'default';
  state.catalogCategories = ['Xerox Services', 'Product Sales'];

  const searchInput = document.getElementById('catalog-search');
  if (searchInput) searchInput.value = '';

  ['xerox', 'product'].forEach(key => {
    const cb = document.getElementById(`cat-filter-${key}`);
    if (cb) cb.checked = true;
  });

  const catBtnLabel = document.getElementById('catalog-cat-btn-label');
  if (catBtnLabel) catBtnLabel.textContent = 'Categories: All';

  syncCatalogSortUI();
  renderCatalogTable();
  showToast("Catalog filters reset");
}

function syncCatalogSortUI() {
  const s = state.catalogSort || 'default';

  const colPrice = document.getElementById('col-sort-cat-price');
  const colName = document.getElementById('col-sort-cat-name');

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
  const codeInput = document.getElementById('new-prod-code');
  const nameInput = document.getElementById('new-prod-name');
  const priceInput = document.getElementById('new-prod-price');
  const catInput = document.getElementById('new-prod-category');

  const product_code = codeInput.value.trim().toUpperCase();
  const name = nameInput.value.trim();
  const price = parseFloat(priceInput.value) || 0;
  const category = catInput.value;

  if (!product_code || !name) {
    showToast("Product ID and Product Name are required", "error");
    return;
  }

  try {
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ product_code, name, price, category })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to add product", "error");
      return;
    }

    showToast(`Product [${product_code}] ${name} added!`);
    codeInput.value = '';
    nameInput.value = '';
    priceInput.value = '';
    loadProductsCatalog();
  } catch (err) {
    showToast("Network error while adding product", "error");
  }
}

async function deleteProductItem(id, code, name) {
  if (!confirm(`Are you sure you want to delete ${code} - ${name}?`)) return;
  try {
    const res = await fetch(`/api/products/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error("Delete failed");
    showToast(`Deleted product ${code}`);
    loadProductsCatalog();
  } catch (err) {
    showToast("Error deleting product", "error");
  }
}

async function openEditProduct(id) {
  try {
    let p = state.products.find(item => item.id === id);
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

    openModal('modal-edit-product');
  } catch (err) {
    showToast("Error opening product for edit", "error");
  }
}

async function handleEditProductSubmit(e) {
  e.preventDefault();
  const id = document.getElementById('edit-prod-id').value;
  const product_code = document.getElementById('edit-prod-code').value.trim().toUpperCase();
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
      body: JSON.stringify({ product_code, name, price, category })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to update product", "error");
      return;
    }

    showToast(`Product [${product_code}] updated!`);
    closeModal('modal-edit-product');
    loadProductsCatalog();
  } catch (err) {
    showToast("Network error while updating product", "error");
  }
}
