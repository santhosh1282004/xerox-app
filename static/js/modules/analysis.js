/** Income Analysis Dashboard, Spool Activity Heatmap, and CSV Fiscal Export. */

// =========================================================================
// 6. INCOME ANALYSIS & REPORTING ENGINE
// =========================================================================
function getAnalysisDefaultDates() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-${d}`
  };
}

function initAnalysisDateInputs() {
  const startEl = document.getElementById('analysis-start-date');
  const endEl = document.getElementById('analysis-end-date');
  if (!startEl || !endEl) return;
  const def = getAnalysisDefaultDates();
  if (!startEl.value) startEl.value = state.analysis.startDate || def.start;
  if (!endEl.value) endEl.value = state.analysis.endDate || def.end;
  state.analysis.startDate = startEl.value;
  state.analysis.endDate = endEl.value;
}

async function loadAnalysisData() {
  initAnalysisDateInputs();
  const startEl = document.getElementById('analysis-start-date');
  const endEl = document.getElementById('analysis-end-date');
  const start = (startEl && startEl.value) ? startEl.value : state.analysis.startDate;
  const end = (endEl && endEl.value) ? endEl.value : state.analysis.endDate;

  const params = new URLSearchParams({
    preset: (start || end) ? 'custom' : 'month',
    start_date: start || '',
    end_date: end || '',
    trajectory_mode: state.analysis.trajectoryMode,
    streams: state.analysis.streams.join(',')
  });

  try {
    const res = await fetch(`/api/analysis?${params.toString()}`);
    if (!res.ok) throw new Error("Failed to load analysis");
    const data = await res.json();

    // 1. Update Top 4 KPI Cards (compact Cr/L when large + exact full value below)
    const setAnalysisMoneyKpi = (mainEl, exactEl, rawVal) => {
      if (!mainEl) return;
      const val = Math.round(Number(rawVal || 0));
      const abs = Math.abs(val);
      const sign = val < 0 ? '-' : '';
      const exactText = `${sign}₹${abs.toLocaleString('en-IN')}`;
      mainEl.title = exactText;

      if (abs >= 1e7) {
        mainEl.textContent = `${sign}₹${(abs / 1e7).toFixed(2)} Cr`;
        if (exactEl) {
          exactEl.textContent = exactText;
          exactEl.classList.remove('hidden');
        }
      } else if (abs >= 1e5) {
        mainEl.textContent = `${sign}₹${(abs / 1e5).toFixed(2)} L`;
        if (exactEl) {
          exactEl.textContent = exactText;
          exactEl.classList.remove('hidden');
        }
      } else {
        mainEl.textContent = exactText;
        if (exactEl) {
          exactEl.textContent = '';
          exactEl.classList.add('hidden');
        }
      }
    };

    const profitEl = document.getElementById('kpi-profit');
    const profitExactEl = document.getElementById('kpi-profit-exact');
    const profitPctEl = document.getElementById('kpi-profit-pct');
    const profitIconBox = document.getElementById('kpi-profit-icon-box');
    const profitIcon = document.getElementById('kpi-profit-icon');
    const profitVal = Math.round(data.kpis.total_profit);
    if (profitEl) {
      setAnalysisMoneyKpi(profitEl, profitExactEl, profitVal);
      if (profitVal < 0) {
        profitEl.classList.remove('text-slate-900', 'text-emerald-600');
        profitEl.classList.add('text-rose-600');
      } else {
        profitEl.classList.remove('text-rose-600');
        profitEl.classList.add('text-slate-900');
      }
    }
    if (profitIconBox && profitIcon) {
      const isProfitLoss = profitVal < 0;
      profitIconBox.className = isProfitLoss
        ? 'w-9 h-9 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100 group-hover:scale-105 transition-transform shrink-0'
        : 'w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center border border-emerald-100/60 group-hover:scale-105 transition-transform shrink-0';
      profitIcon.textContent = isProfitLoss ? 'trending_down' : 'trending_up';
    }
    if (profitPctEl) {
      const pctVal = data.kpis.profit_pct;
      profitPctEl.textContent = `${pctVal > 0 ? '+' : ''}${pctVal}%`;
      if (profitVal < 0 || pctVal < 0) {
        profitPctEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200';
      } else {
        profitPctEl.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200';
      }
    }

    const spendEl = document.getElementById('kpi-spend');
    const spendExactEl = document.getElementById('kpi-spend-exact');
    const spendPctEl = document.getElementById('kpi-spend-pct');
    setAnalysisMoneyKpi(spendEl, spendExactEl, data.kpis.total_spend);
    if (spendPctEl) spendPctEl.textContent = `${data.kpis.spend_pct > 0 ? '+' : ''}${data.kpis.spend_pct}%`;

    const revEl = document.getElementById('kpi-rev');
    const revExactEl = document.getElementById('kpi-rev-exact');
    const revPctEl = document.getElementById('kpi-rev-pct');
    setAnalysisMoneyKpi(revEl, revExactEl, data.kpis.total_revenue);
    if (revPctEl) revPctEl.textContent = `${data.kpis.rev_pct > 0 ? '+' : ''}${data.kpis.rev_pct}%`;

    const custEl = document.getElementById('kpi-customers');
    if (custEl) custEl.textContent = data.kpis.total_people.toLocaleString('en-IN');

    // Update active period badge in toolbar
    const periodTextEl = document.getElementById('analysis-period-text');
    if (periodTextEl && data.period) {
      if (data.period.start && data.period.end) {
        periodTextEl.textContent = `${data.period.start} to ${data.period.end}`;
      } else {
        periodTextEl.textContent = 'Current Period';
      }
    }

    // Sync trajectory dropdown & store latest analysis payload for live theme switching
    state.analysis.lastData = data;
    state.analysis.rawTrajectory = data.trajectory;
    const trajModeSelect = document.getElementById('trajectory-mode-select');
    if (trajModeSelect) trajModeSelect.value = state.analysis.trajectoryMode;

    // Update selectable metric pill badges with totals
    updateChartMetricPillsUI(data.trajectory.totals || data.kpis);

    // 2. Render Trajectory Multi-Line Spline Chart (SVG)
    renderTrajectoryChart(data.trajectory);

    // 3. Render Stream Yield Donut Chart (SVG)
    renderDonutChart(data.stream_yield, data.kpis.total_revenue, data.kpis.total_people);

    // 4. Render Spending Breakdown Charts (Pie Chart & Bar Chart)
    renderSpendingCharts(data.spending_breakdown, data.spending_summary, data.kpis.total_spend);

    // 5. Update Operational Velocity Cards
    updateVelocityUI(data.velocity);

    // 6. Spool Activity Telemetry & Annual Heatmap
    if (data.spool_activity) {
      updateSpoolActivityUI(data.spool_activity);
    } else {
      loadSpoolActivity(state.analysis.spoolYear || String(new Date().getFullYear()));
    }

  } catch (err) {
    console.error("Failed to load analysis:", err);
  }
}

function _syncVelocityButtons(period) {
  ['daily', 'weekly', 'monthly'].forEach(p => {
    const btn = document.getElementById(`vel-period-${p}`);
    if (!btn) return;
    btn.className = p === period
      ? 'vel-period-btn vel-period-active px-3 py-1 rounded-lg transition-all cursor-pointer'
      : 'vel-period-btn px-3 py-1 rounded-lg transition-all text-slate-600 hover:text-slate-900 font-medium cursor-pointer';
  });
}

// --- Operational Velocity Period Controls (Daily, Weekly, Monthly) ---
function setVelocityPeriod(period) {
  if (!['daily', 'weekly', 'monthly'].includes(period)) return;
  state.analysis.velocityPeriod = period;
  _syncVelocityButtons(period);

  if (state.analysis.rawVelocity) {
    updateVelocityUI(state.analysis.rawVelocity);
  }
}
window.setVelocityPeriod = setVelocityPeriod;

function updateVelocityUI(velocityData) {
  if (!velocityData) return;
  state.analysis.rawVelocity = velocityData;
  const period = state.analysis.velocityPeriod || 'daily';

  _syncVelocityButtons(period);

  // Extract metrics for the selected period
  const currentMetrics = (velocityData[period]) ? velocityData[period] : velocityData;
  const unitLabel = period === 'daily' ? 'day' : (period === 'weekly' ? 'week' : 'month');

  // 1. Avg Customers
  const custEl = document.getElementById('vel-avg-cust');
  if (custEl) {
    custEl.innerHTML = `${currentMetrics.avg_customers} <span class="text-[11px] font-normal text-slate-500">/ ${unitLabel}</span>`;
  }

  // 2. Avg Revenue
  const revEl = document.getElementById('vel-avg-rev');
  if (revEl) {
    revEl.innerHTML = `₹${Math.round(currentMetrics.avg_revenue).toLocaleString('en-IN')} <span class="text-[11px] font-normal text-slate-500">/ ${unitLabel}</span>`;
  }

  // 3. Avg Spending
  const spendEl = document.getElementById('vel-avg-spend');
  if (spendEl) {
    spendEl.innerHTML = `₹${Math.round(currentMetrics.avg_spending).toLocaleString('en-IN')} <span class="text-[11px] font-normal text-slate-500">/ ${unitLabel}</span>`;
  }
  const spendBurnEl = document.getElementById('vel-sub-spend-text');
  if (spendBurnEl) {
    spendBurnEl.textContent = `${period.charAt(0).toUpperCase() + period.slice(1)} burn rate`;
  }

  // 4. Avg Profit (with accurate negative formatting)
  const avgProfitVal = Math.round(currentMetrics.avg_profit);
  const formattedAvgProfit = avgProfitVal < 0 
    ? `-₹${Math.abs(avgProfitVal).toLocaleString('en-IN')}` 
    : `₹${avgProfitVal.toLocaleString('en-IN')}`;
  const velAvgProfEl = document.getElementById('vel-avg-profit');
  if (velAvgProfEl) {
    velAvgProfEl.className = `text-[20px] font-headline font-extrabold mt-1 ${avgProfitVal < 0 ? 'text-rose-600' : 'text-emerald-600'}`;
    velAvgProfEl.innerHTML = `${formattedAvgProfit} <span class="text-[11px] font-normal text-slate-500">/ ${unitLabel}</span>`;
  }
  const marginEl = document.getElementById('vel-margin-pct');
  if (marginEl) {
    const isNeg = avgProfitVal < 0;
    marginEl.className = `text-[10px] font-mono mt-1 flex items-center gap-0.5 ${isNeg ? 'text-rose-600' : 'text-emerald-600'}`;
    marginEl.innerHTML = `<span class="material-symbols-outlined text-[12px]">${isNeg ? 'arrow_downward' : 'arrow_upward'}</span> ${currentMetrics.profit_margin_pct}% margin`;
  }
  const velProfitIconBox = document.getElementById('vel-profit-icon-box');
  const velProfitIcon = document.getElementById('vel-profit-icon');
  if (velProfitIconBox && velProfitIcon) {
    const isNeg = avgProfitVal < 0;
    velProfitIconBox.className = isNeg
      ? 'w-8 h-8 rounded-lg bg-rose-50 text-rose-600 border border-rose-100 flex items-center justify-center shrink-0'
      : 'w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100/60 flex items-center justify-center shrink-0';
    velProfitIcon.textContent = isNeg ? 'trending_down' : 'trending_up';
  }

  // 5. Avg Spend / Cust
  const custSpendEl = document.getElementById('vel-avg-cust-spend');
  if (custSpendEl) {
    custSpendEl.innerHTML = `₹${(currentMetrics.avg_spend_per_customer || 0).toFixed(2)} <span class="text-[11px] font-normal text-slate-500">/ visit</span>`;
  }
}
window.updateVelocityUI = updateVelocityUI;



function applyAnalysisFilters() {
  const startEl = document.getElementById('analysis-start-date');
  const endEl = document.getElementById('analysis-end-date');
  const start = startEl ? startEl.value : '';
  const end = endEl ? endEl.value : '';

  if (start && end && start > end) {
    showToast("Starting date cannot be later than ending date", "error");
    return;
  }

  state.analysis.startDate = start;
  state.analysis.endDate = end;
  state.analysis.preset = (start || end) ? 'custom' : 'month';

  // Empty array includes every income type dynamically from income_types master table
  state.analysis.streams = [];

  loadAnalysisData();
  showToast("Analysis filters applied");
}

function resetAnalysisFilters() {
  const def = getAnalysisDefaultDates();
  state.analysis.startDate = def.start;
  state.analysis.endDate = def.end;
  state.analysis.preset = 'custom';
  state.analysis.streams = [];

  const s = document.getElementById('analysis-start-date');
  const e = document.getElementById('analysis-end-date');
  if (s) s.value = def.start;
  if (e) e.value = def.end;

  // Empty array includes every income type dynamically from income_types master table
  state.analysis.streams = [];

  loadAnalysisData();
  showToast("Analysis filters reset");
}


function formatSpoolDate(dateStr) {
  if (!dateStr || !dateStr.includes('-')) return dateStr || '—';
  const parts = dateStr.split('-');
  const y = parts[0];
  const m = parseInt(parts[1], 10) - 1;
  const d = parseInt(parts[2], 10);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[m] || ''} ${d}, ${y}`;
}

function updateSpoolActivityUI(data) {
  if (!data) return;
  state.analysis.spoolData = data;
  state.analysis.spoolYear = String(data.year);

  // 1. Populate Year dropdown options
  const selectEl = document.getElementById('spool-year-select');
  if (selectEl && data.available_years) {
    selectEl.innerHTML = data.available_years.map(y => `
      <option value="${y}" class="bg-white text-slate-800" ${String(y) === String(data.year) ? 'selected' : ''}>${y}</option>
    `).join('');
  }

  // 2. Update KPI Stat Cards
  const totalJobsEl = document.getElementById('spool-stat-total-jobs');
  if (totalJobsEl) totalJobsEl.textContent = data.summary.total_jobs.toLocaleString('en-IN');

  const activeDaysEl = document.getElementById('spool-stat-active-days');
  if (activeDaysEl) activeDaysEl.textContent = `${data.summary.active_days} days`;

  const peakDayEl = document.getElementById('spool-stat-peak-day');
  if (peakDayEl) {
    peakDayEl.textContent = data.summary.peak_day !== 'N/A' ? formatSpoolDate(data.summary.peak_day) : '—';
  }
  const peakCountEl = document.getElementById('spool-stat-peak-count');
  if (peakCountEl) {
    peakCountEl.textContent = `${data.summary.peak_day_count} jobs peak day`;
  }

  const busiestMonthEl = document.getElementById('spool-stat-busiest-month');
  if (busiestMonthEl) {
    busiestMonthEl.textContent = data.summary.busiest_month;
  }

  // 3. Render Calendar Heatmap for Selected Year
  renderHeatmap(data.heatmap_data, data.year);
}

async function loadSpoolActivity(year) {
  const targetYear = year || state.analysis.spoolYear || String(new Date().getFullYear());
  state.analysis.spoolYear = String(targetYear);

  try {
    const res = await fetch(`/api/spool/activity?year=${targetYear}`);
    if (!res.ok) throw new Error("Failed to load spool activity");
    const data = await res.json();
    updateSpoolActivityUI(data);
  } catch (err) {
    console.error("Spool activity error:", err);
  }
}

function onSpoolYearChange(newYear) {
  if (!newYear) return;
  state.analysis.spoolYear = String(newYear);
  loadSpoolActivity(newYear);
  showToast(`Switched Spool Activity to ${newYear}`);
}

function renderHeatmap(heatmapData, targetYear) {
  const container = document.getElementById('analysis-heatmap-grid');
  if (!container) return;
  container.innerHTML = '';

  const monthsContainer = document.getElementById('analysis-heatmap-months');
  if (monthsContainer) monthsContainer.innerHTML = '';

  // Theme-aware GitHub-style emerald heatmap palette (neutral dark charcoal empty cells in Dark Mode)
  const isDark = document.documentElement.classList.contains('dark');
  const greenColors = isDark
    ? ['#222222', '#14532d', '#166534', '#22c55e', '#4ade80']
    : ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'];
  const yr = parseInt(targetYear || state.analysis.spoolYear || String(new Date().getFullYear()), 10);

  // Find start Sunday (day 0) on or before Jan 1 of targetYear
  const jan1 = new Date(yr, 0, 1);
  const startDay = new Date(yr, 0, 1 - jan1.getDay());

  // End on or after Dec 31 (up to Saturday)
  const dec31 = new Date(yr, 11, 31);
  const endDay = new Date(yr, 11, 31 + (6 - dec31.getDay()));
  const totalWeeks = Math.max(52, Math.min(54, Math.round((endDay - startDay) / (7 * 24 * 60 * 60 * 1000))));

  const monthShorts = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastLabeledMonth = -1;

  // Batch all DOM nodes into DocumentFragments to avoid repeated layout/MutationObserver churn
  const monthsFrag = monthsContainer ? document.createDocumentFragment() : null;
  const gridFrag = document.createDocumentFragment();

  // Build calendar week columns for target year
  for (let w = 0; w < totalWeeks; w++) {
    // 1. Column for the month label (exact same column width flex-1 so months align with weeks)
    if (monthsFrag) {
      const monthCol = document.createElement('div');
      monthCol.className = 'flex-1 min-w-[11px] h-5 relative shrink-0';

      let monthToLabel = -1;
      for (let d = 0; d < 7; d++) {
        const curDate = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + (w * 7) + d);
        if (curDate.getFullYear() === yr) {
          const m = curDate.getMonth();
          if (m !== lastLabeledMonth) {
            monthToLabel = m;
            lastLabeledMonth = m;
            break;
          }
        }
      }

      if (monthToLabel !== -1) {
        const labelSpan = document.createElement('span');
        labelSpan.className = 'absolute left-0 top-0 text-[10px] sm:text-[11px] font-mono font-medium text-slate-500 pointer-events-none select-none whitespace-nowrap';
        labelSpan.textContent = monthShorts[monthToLabel];
        monthCol.appendChild(labelSpan);
      }
      monthsFrag.appendChild(monthCol);
    }

    // 2. Column for the activity cells
    const col = document.createElement('div');
    col.className = 'flex-1 min-w-[11px] flex flex-col gap-1 sm:gap-1.5 shrink-0';

    for (let d = 0; d < 7; d++) {
      const curDate = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + (w * 7) + d);

      const y = curDate.getFullYear();
      const m = curDate.getMonth();
      const dateNum = curDate.getDate();

      if (y !== yr) {
        // Outside target calendar year: invisible placeholder cell
        const spacer = document.createElement('div');
        spacer.className = 'w-full aspect-square opacity-0 pointer-events-none';
        col.appendChild(spacer);
        continue;
      }

      const mm = String(m + 1).padStart(2, '0');
      const dd = String(dateNum).padStart(2, '0');
      const dateStr = `${y}-${mm}-${dd}`;

      const entry = heatmapData ? heatmapData[dateStr] : null;
      const jobsCount = (typeof entry === 'object' && entry !== null) ? (entry.count || 0) : (entry || 0);
      const amount = (typeof entry === 'object' && entry !== null) ? (entry.amount || 0) : 0;

      let colorIdx = 0;
      if (jobsCount > 15) colorIdx = 4;
      else if (jobsCount > 8) colorIdx = 3;
      else if (jobsCount > 3) colorIdx = 2;
      else if (jobsCount > 0) colorIdx = 1;

      const zeroBorderClass = colorIdx === 0
        ? (isDark ? 'border border-neutral-800' : 'border border-slate-200/70')
        : '';
      const cell = document.createElement('div');
      cell.className = `w-full aspect-square rounded-[2px] sm:rounded-[3px] ${zeroBorderClass} transition-transform duration-150 hover:scale-125 cursor-pointer relative hover:z-10 shadow-2xs`;
      cell.style.backgroundColor = greenColors[colorIdx];
      cell.title = `${dateStr}: ${jobsCount} ${jobsCount === 1 ? 'activity' : 'activities'} recorded${
        amount > 0 ? ' (₹' + amount.toLocaleString('en-IN') + ')' : ''
      }`;

      col.appendChild(cell);
    }

    gridFrag.appendChild(col);
  }

  if (monthsContainer && monthsFrag) monthsContainer.appendChild(monthsFrag);
  container.appendChild(gridFrag);
}

function exportFiscalCSV() {
  window.location.href = '/api/export/csv';
  showToast("Downloading complete fiscal telemetry CSV...");
}

function exportAnalysisExcel() {
  initAnalysisDateInputs();
  const startEl = document.getElementById('analysis-start-date');
  const endEl = document.getElementById('analysis-end-date');
  const start = (startEl && startEl.value) ? startEl.value : (state.analysis.startDate || '');
  const end = (endEl && endEl.value) ? endEl.value : (state.analysis.endDate || '');
  const mode = state.analysis.trajectoryMode || 'weekly';

  if (start && end && start > end) {
    showToast("Starting date cannot be later than ending date", "error");
    return;
  }

  const params = new URLSearchParams({
    preset: (start || end) ? 'custom' : 'month',
    start_date: start,
    end_date: end,
    trajectory_mode: mode,
    streams: (state.analysis.streams || []).join(',')
  });
  window.location.href = `/api/export/excel?${params.toString()}`;
  showToast("Downloading Income Analysis Excel workbook...");
}
window.exportAnalysisExcel = exportAnalysisExcel;
