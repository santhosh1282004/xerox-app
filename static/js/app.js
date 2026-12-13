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
    categories: ['Xerox Services', 'Product Sales', 'Combo Services']
  },
  spending: {
    page: 1,
    perPage: 10,
    search: '',
    categories: ['Stationery Items', 'Paper', 'Photo Sheets', 'Spirals', 'Service Charges', 'Toner / Ink', 'EB Bill', 'Shop Rent'],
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
    streams: ['Xerox Services', 'Product Sales', 'Combo Services'],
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
  catalogCategories: ['Xerox Services', 'Product Sales'],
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
    search: ''
  }
};


// =========================================================================
// 1. PAGE NAVIGATION & HEADER CONTROL
// =========================================================================
function showPage(pageId) {
  state.activePage = pageId;
  const pages = ['income', 'spending', 'analysis', 'products', 'settings', 'recycle'];
  pages.forEach(p => {
    const pageEl = document.getElementById(`page-${p}`);
    const navEl = document.getElementById(`nav-${p}`);
    if (pageEl && navEl) {
      if (p === pageId) {
        pageEl.classList.remove('hidden');
        navEl.className = 'w-full flex items-center justify-between px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-semibold transition-all duration-150 bg-indigo-50 text-indigo-700 shadow-xs';
      } else {
        pageEl.classList.add('hidden');
        navEl.className = 'w-full flex items-center justify-between px-3.5 py-3 rounded-xl font-headline text-[13.5px] font-medium transition-all duration-150 text-slate-600 hover:text-slate-900 hover:bg-slate-50';
      }
    }
  });

  const headerTitle = document.getElementById('header-title');
  const headerSubtitle = document.getElementById('header-subtitle');
  const contextActions = document.getElementById('header-context-actions');

  if (pageId === 'income') {
    headerTitle.textContent = 'Income & Billing';
    headerSubtitle.textContent = 'Record transactions, manage customer payments, and generate bills.';
    contextActions.innerHTML = `
      <button onclick="openModal('modal-add-income')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-700 text-white font-headline text-[13px] font-semibold hover:bg-indigo-800 transition-all shadow-sm active:scale-[0.98]">
        <span class="material-symbols-outlined text-[18px]">add</span>
        <span>Add Income</span>
      </button>
      <button onclick="openModal('modal-create-bill')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98]">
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
      <button onclick="openModal('modal-add-spending')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 text-white font-headline text-[13px] font-semibold hover:bg-rose-700 transition-all shadow-sm active:scale-[0.98]">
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
      <button onclick="exportFiscalCSV()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98]">
        <span class="material-symbols-outlined text-[18px]">download</span>
        <span>Export Analytics</span>
      </button>
    `;
    loadAnalysisData();
  } else if (pageId === 'products') {
    headerTitle.textContent = 'Products Catalog';
    headerSubtitle.textContent = 'Manage product catalog, Product IDs, and service pricing for billing.';
    contextActions.innerHTML = '';
    loadProductsCatalog();
  } else if (pageId === 'settings') {
    headerTitle.textContent = 'Shop Settings & Preferences';
    headerSubtitle.textContent = 'Configure interface theme, font scaling, receipt branding, and billing defaults.';
    contextActions.innerHTML = '';
    loadSettingsPage();
  } else if (pageId === 'recycle') {
    headerTitle.textContent = 'Recycle Bin';
    headerSubtitle.textContent = 'Safely review and manage deleted income and spending records. All original data is preserved.';
    contextActions.innerHTML = `
      <button onclick="refreshRecycleBin()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 font-headline text-[13px] font-semibold hover:bg-indigo-100 transition-all active:scale-[0.98]">
        <span class="material-symbols-outlined text-[18px]">refresh</span>
        <span>Refresh Bin</span>
      </button>
    `;
    loadRecycleBinRecords();
    updateRecycleBadge();
  }
}


// =========================================================================
// 8. INITIALIZATION ON DOM READY
// =========================================================================
document.addEventListener('DOMContentLoaded', () => {
  syncAllAppearancePreferences();
  setupIncomeFilters();
  setupSpendingFilters();
  syncIncomeSortUI();
  syncSpendingSortUI();
  syncCatalogSortUI();
  loadShopSettings();
  loadTodaySummary();
  loadIncomeRecords();
  loadProductsForBilling();
  updateRecycleBadge();
});
