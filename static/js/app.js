/**
 * Bill Pay - Lightweight Vanilla JavaScript Client
 * Zero heavy frameworks. Optimized for low-spec hardware (Intel 3rd Gen, 8GB RAM).
 */

const state = {
  activePage: 'income',
  income: {
    page: 1,
    perPage: 10,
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
  },
  spending: {
    page: 1,
    perPage: 10,
    search: '',
    categories: [],
    minAmt: '',
    maxAmt: '',
    startDate: '',
    endDate: '',
    paymentMethods: [],
    sortBy: 'time',
    sortOrder: 'desc'
  },
  analysis: {
    preset: 'custom',
    startDate: '',
    endDate: '',
    trajectoryMode: 'weekly',
    activeChartMetrics: ['profit', 'spend', 'revenue'],
    spendingChartMode: 'pie',
    spendingBarOffset: 0,
    rawTrajectory: null,
    rawSpendingBreakdown: null,
    streams: [],
    velocityPeriod: 'daily',
    rawVelocity: null,
    spoolYear: String(new Date().getFullYear()),
    spoolFilterDay: '',
    spoolSearch: '',
    spoolPage: 1,
    spoolPerPage: 10,
    spoolData: null
  },
  catalogSort: 'default',
  catalogSearch: '',
  catalogCategories: [],
  catalogStatus: 'all',
  catalogMinPrice: '',
  catalogMaxPrice: '',
  catalogPage: 1,
  catalogPerPage: 10,
  productsTypesTab: 'products',
  customers: {
    page: 1,
    perPage: 10,
    search: '',
    minVisits: '',
    maxVisits: '',
    minSpent: '',
    maxSpent: '',
    sortBy: 'spent',
    sortOrder: 'desc'
  },
  master: {
    incomeTypes: [],
    expenseTypes: []
  },
  settings: null,
  products: [],
  editingBillItemIndex: null,
  billItems: [],
  currentPreviewBill: null,
  currentPreviewImageB64: null,
  recycle: {
    category: 'income',
    page: 1,
    perPage: 10,
    search: '',
    startDate: '',
    endDate: '',
    minAmt: '',
    maxAmt: '',
    paymentMethods: [],
    paymentStatus: '',
    categories: [],
    sortBy: 'deleted_at',
    sortOrder: 'desc'
  }
};


// =========================================================================
// 1. PAGE NAVIGATION & HEADER CONTROL
// =========================================================================
function showPage(pageId) {
  state.activePage = pageId;
  const pages = ['income', 'spending', 'analysis', 'products', 'customers', 'master', 'settings', 'admin', 'recycle'];
  pages.forEach(p => {
    const pageEl = document.getElementById(`page-${p}`);
    if (pageEl) {
      pageEl.classList.toggle('hidden', p !== pageId);
    }

    const navEl = document.getElementById(`nav-${p}`);
    if (!navEl) return;

    if (p === 'admin') {
      navEl.className = p === pageId
        ? 'w-full p-3 bg-indigo-50 rounded-xl flex items-center gap-3 border border-indigo-200 text-left transition-all cursor-pointer group shadow-xs'
        : 'w-full p-3 bg-slate-50 hover:bg-slate-100 rounded-xl flex items-center gap-3 border border-slate-100 hover:border-slate-300 text-left transition-all cursor-pointer group';
    } else if (p === 'settings') {
      navEl.className = p === pageId
        ? 'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-[13px] font-semibold transition-all duration-150 bg-indigo-50 text-indigo-700 shadow-xs'
        : 'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-headline text-[13px] font-medium transition-all duration-150 text-slate-600 hover:text-slate-900 hover:bg-slate-50';
    } else if (p === 'recycle') {
      navEl.className = p === pageId
        ? 'w-full flex items-center justify-between px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-semibold transition-all duration-150 bg-indigo-50 text-indigo-700 shadow-xs'
        : 'w-full flex items-center justify-between px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-medium transition-all duration-150 text-slate-600 hover:text-slate-900 hover:bg-slate-50';
    } else {
      navEl.className = p === pageId
        ? 'w-full flex items-center gap-3 px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-semibold transition-all duration-150 bg-indigo-50 text-indigo-700 shadow-xs'
        : 'w-full flex items-center gap-3 px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-medium transition-all duration-150 text-slate-600 hover:text-slate-900 hover:bg-slate-50';
    }
  });

  const headerSettingsBtn = document.getElementById('header-settings-btn');
  if (headerSettingsBtn) {
    headerSettingsBtn.className = pageId === 'settings'
      ? 'w-8 h-8 rounded-lg flex items-center justify-center bg-indigo-50 text-indigo-700 transition-all shadow-2xs'
      : 'w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 hover:text-indigo-600 hover:bg-white transition-all';
  }

  const headerTitle = document.getElementById('header-title');
  const headerSubtitle = document.getElementById('header-subtitle');
  const headerIcon = document.getElementById('header-page-icon');
  const contextActions = document.getElementById('header-context-actions');
  const pageIcons = {
    income: 'receipt_long',
    spending: 'account_balance_wallet',
    analysis: 'bar_chart',
    products: 'inventory_2',
    customers: 'group',
    settings: 'settings',
    admin: 'tune',
    recycle: 'delete_sweep',
  };
  if (headerIcon && pageIcons[pageId]) headerIcon.textContent = pageIcons[pageId];

function _headerBtn(label, icon, variant, onclick) {
  return `<button type="button" onclick="${onclick}" class="bp-btn bp-btn-${variant}"><span class="material-symbols-outlined text-[18px]">${icon}</span><span>${label}</span></button>`;
}

  if (pageId === 'income') {
    headerTitle.textContent = 'Income & Bills';
    headerSubtitle.textContent = 'Add income, track payments, and make bills.';
    contextActions.innerHTML =
      _headerBtn('Add Income', 'add', 'primary', "openModal('modal-add-income')") +
      _headerBtn('Generate Bill', 'receipt', 'soft', "openModal('modal-create-bill')");
    loadTodaySummary();
    loadIncomeRecords();
  } else if (pageId === 'spending') {
    headerTitle.textContent = 'Expenses';
    headerSubtitle.textContent = 'Track daily shop costs and spending.';
    contextActions.innerHTML = _headerBtn('Add Expense', 'add', 'primary', "openModal('modal-add-spending')");
    loadSpendingSummary();
    loadSpendingRecords();
  } else if (pageId === 'analysis') {
    headerTitle.textContent = 'Reports';
    headerSubtitle.textContent = 'View profit, income, spend, and yearly activity.';
    contextActions.innerHTML = _headerBtn('Export Excel', 'download', 'soft', 'exportAnalysisExcel()');
    loadAnalysisData();
  } else if (pageId === 'products') {
    headerTitle.textContent = 'Products & Types';
    headerSubtitle.textContent = 'Manage products, auto IDs, active status, and income or expense types in one place.';
    contextActions.innerHTML = '';
    switchProductsTypesTab(state.productsTypesTab || 'products');
    loadMasterTypes();
    loadProductsCatalog();
  } else if (pageId === 'customers') {
    headerTitle.textContent = 'Customers';
    headerSubtitle.textContent = 'Directory of shop customers, visit frequency, total spending, and purchase history.';
    contextActions.innerHTML =
      _headerBtn('Export', 'download', 'soft', 'exportCustomersCsv()') +
      _headerBtn('Add Customer', 'person_add', 'primary', 'openAddCustomerModal()');
    setupCustomerFilters();
    loadCustomers();
  } else if (pageId === 'master') {
    // Legacy route redirects cleanly to Tab 2 of Products & Types
    state.productsTypesTab = 'types';
    showPage('products');
    return;
  } else if (pageId === 'settings') {
    headerTitle.textContent = 'App Settings';
    headerSubtitle.textContent = 'Change font, text size, theme, color, contrast, and language.';
    contextActions.innerHTML = '';
    syncAllAppearancePreferences();
  } else if (pageId === 'admin') {
    headerTitle.textContent = 'My Shop Settings';
    headerSubtitle.textContent = 'Manage your shop details, logo, bill prefix, and Google backup.';
    contextActions.innerHTML = '';
    loadSettingsPage();
  } else if (pageId === 'recycle') {
    headerTitle.textContent = 'Recycle Bin';
    headerSubtitle.textContent = 'Deleted records are automatically removed forever after 30 days.';
    contextActions.innerHTML = _headerBtn('Refresh Bin', 'refresh', 'soft', 'refreshRecycleBin()');
    if (typeof syncRecycleCategoryCheckboxes === 'function') syncRecycleCategoryCheckboxes();
    loadRecycleBinRecords();
    updateRecycleBadge();
  }

  if (typeof translateDOMSubtree === 'function') {
    const lang = (typeof window.safeStorageGet === 'function' ? window.safeStorageGet('app_language', 'en') : 'en') || 'en';
    if (lang !== 'en') setTimeout(() => translateDOMSubtree(document.body, lang), 40);
  }
}


// =========================================================================
// 8. INITIALIZATION ON DOM READY (readyState-safe + isolated guards)
// =========================================================================
function _safeStartupCall(name, fn) {
  try {
    const out = fn();
    if (out && typeof out.catch === 'function') {
      out.catch(err => console.error(`Startup async error in ${name}:`, err));
    }
  } catch (err) {
    console.error(`Startup error in ${name}:`, err);
  }
}

function _initBillPayApp() {
  if (window.__billPayInitialized) return;
  window.__billPayInitialized = true;
  _safeStartupCall('syncAllAppearancePreferences', syncAllAppearancePreferences);
  if (!window.__DB_UI_SETTINGS__ || Object.keys(window.__DB_UI_SETTINGS__).length === 0) {
    _safeStartupCall('loadUiSettingsFromServer', loadUiSettingsFromServer);
  }
  _safeStartupCall('setupIncomeFilters', setupIncomeFilters);
  _safeStartupCall('setupSpendingFilters', setupSpendingFilters);
  _safeStartupCall('syncIncomeSortUI', syncIncomeSortUI);
  _safeStartupCall('syncSpendingSortUI', syncSpendingSortUI);
  _safeStartupCall('syncCatalogSortUI', syncCatalogSortUI);
  _safeStartupCall('loadMasterTypes', loadMasterTypes);
  _safeStartupCall('loadShopSettings', loadShopSettings);
  _safeStartupCall('loadTodaySummary', loadTodaySummary);
  _safeStartupCall('loadIncomeRecords', loadIncomeRecords);
  _safeStartupCall('loadProductsForBilling', loadProductsForBilling);
  _safeStartupCall('updateRecycleBadge', updateRecycleBadge);
  _safeStartupCall('initUpdateChecker', initUpdateChecker);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', _initBillPayApp);
} else {
  _initBillPayApp();
}
