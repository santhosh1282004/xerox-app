/**
 * Sri Sakthi Xerox - Lightweight Vanilla JavaScript Client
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
    paymentMethods: ['Cash', 'UPI', 'Card'],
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
    paymentMethods: ['Cash', 'UPI', 'Card'],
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
    spoolYear: '2026',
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
    paymentMethods: ['Cash', 'UPI', 'Card', 'Bank IMPS'],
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

  if (pageId === 'income') {
    headerTitle.textContent = 'Income & Billing';
    headerSubtitle.textContent = 'Record transactions, manage customer payments, and generate bills.';
    contextActions.innerHTML = `
      <button onclick="openModal('modal-add-income')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 text-white font-headline text-[13px] font-semibold hover:bg-indigo-800 transition-all shadow-sm active:scale-[0.98] whitespace-nowrap">
        <span class="material-symbols-outlined text-[18px]">add</span>
        <span>Add Income</span>
      </button>
      <button onclick="openModal('modal-create-bill')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98] whitespace-nowrap">
        <span class="material-symbols-outlined text-[18px]">receipt</span>
        <span>Generate Bill</span>
      </button>
    `;
    loadTodaySummary();
    loadIncomeRecords();
  } else if (pageId === 'spending') {
    headerTitle.textContent = 'Spending Details';
    headerSubtitle.textContent = 'Track shop expenses and monitor operating costs.';
    contextActions.innerHTML = `
      <button onclick="openModal('modal-add-spending')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 text-white font-headline text-[13px] font-semibold hover:bg-indigo-800 transition-all shadow-sm active:scale-[0.98]">
        <span class="material-symbols-outlined text-[18px]">add</span>
        <span>Add Spending</span>
      </button>
    `;
    loadSpendingSummary();
    loadSpendingRecords();
  } else if (pageId === 'analysis') {
    headerTitle.textContent = 'Income Analysis';
    headerSubtitle.textContent = 'Comprehensive revenue, expense velocity, and spool telemetry.';
    contextActions.innerHTML = `
      <button onclick="exportAnalysisExcel()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98] whitespace-nowrap">
        <span class="material-symbols-outlined text-[18px]">download</span>
        <span>Export Analytics</span>
      </button>
    `;
    loadAnalysisData();
  } else if (pageId === 'products') {
    headerTitle.textContent = 'Products & Types';
    headerSubtitle.textContent = 'Manage products, auto IDs, active status, and income or expense types in one place.';
    contextActions.innerHTML = '';
    switchProductsTypesTab(state.productsTypesTab || 'products');
    loadMasterTypes();
    loadProductsCatalog();
    loadNextProductCode();
  } else if (pageId === 'customers') {
    headerTitle.textContent = 'Customers';
    headerSubtitle.textContent = 'Directory of shop customers, visit frequency, total spending, and purchase history.';
    contextActions.innerHTML = `
      <button onclick="exportCustomersCsv()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98] whitespace-nowrap">
        <span class="material-symbols-outlined text-[18px]">download</span>
        <span>Export</span>
      </button>
      <button onclick="openAddCustomerModal()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 text-white font-headline text-[13px] font-semibold hover:bg-indigo-800 transition-all shadow-sm active:scale-[0.98] whitespace-nowrap">
        <span class="material-symbols-outlined text-[18px]">person_add</span>
        <span>Add Customer</span>
      </button>
    `;
    setupCustomerFilters();
    loadCustomers();
  } else if (pageId === 'master') {
    // Legacy route redirects cleanly to Tab 2 of Products & Types
    state.productsTypesTab = 'types';
    showPage('products');
    return;
  } else if (pageId === 'settings') {
    headerTitle.textContent = 'UI Settings & Preferences';
    headerSubtitle.textContent = 'Configure text controls, interface theme (Light / Dark), accent color, contrast, and language.';
    contextActions.innerHTML = '';
    syncAllAppearancePreferences();
  } else if (pageId === 'admin') {
    headerTitle.textContent = (state.settings && state.settings.terminal_id) || 'Admin Terminal #04';
    headerSubtitle.textContent = 'Configure shop details, receipt branding, terminal details, and email credentials (.env).';
    contextActions.innerHTML = '';
    loadSettingsPage();
  } else if (pageId === 'recycle') {
    headerTitle.textContent = 'Recycle Bin';
    headerSubtitle.textContent = 'Deleted records are automatically removed forever after 30 days.';
    contextActions.innerHTML = `
      <button onclick="refreshRecycleBin()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98]">
        <span class="material-symbols-outlined text-[18px]">refresh</span>
        <span>Refresh Bin</span>
      </button>
    `;
    if (typeof syncRecycleCategoryCheckboxes === 'function') syncRecycleCategoryCheckboxes();
    loadRecycleBinRecords();
    updateRecycleBadge();
  }

  if (typeof translateDOMSubtree === 'function') {
    const lang = localStorage.getItem('app_language') || 'en';
    if (lang !== 'en') setTimeout(() => translateDOMSubtree(document.body, lang), 40);
  }
}


// =========================================================================
// 8. INITIALIZATION ON DOM READY
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  syncAllAppearancePreferences();
  loadUiSettingsFromServer();
  setupIncomeFilters();
  setupSpendingFilters();
  syncIncomeSortUI();
  syncSpendingSortUI();
  syncCatalogSortUI();
  loadMasterTypes();
  loadShopSettings();
  loadTodaySummary();
  loadIncomeRecords();
  loadProductsForBilling();
  updateRecycleBadge();
});
