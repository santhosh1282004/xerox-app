/** SVG Trajectory Spline Chart and Soft-Tangent Callout Donut Charts. */

// --- Selectable Metrics Chart System (Reference Style) ---
const CHART_METRIC_CONFIG = {
  profit: {
    key: 'profit',
    label: 'Total Profit',
    color: '#10B981', // Emerald
    borderClass: 'border-emerald-200',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-800',
    dotClass: 'bg-emerald-500',
    unit: 'currency',
    format: (v) => v < 0 ? `-₹${Math.abs(Math.round(v)).toLocaleString('en-IN')}` : `₹${Math.round(v).toLocaleString('en-IN')}`
  },
  spend: {
    key: 'spend',
    label: 'Total Spending',
    color: '#EF4444', // Red/Rose
    borderClass: 'border-rose-200',
    bgClass: 'bg-rose-50',
    textClass: 'text-rose-800',
    dotClass: 'bg-rose-500',
    unit: 'currency',
    format: (v) => `₹${Math.round(v).toLocaleString('en-IN')}`
  },
  revenue: {
    key: 'revenue',
    label: 'Total Revenue',
    color: '#3B82F6', // Blue
    borderClass: 'border-blue-200',
    bgClass: 'bg-blue-50',
    textClass: 'text-blue-800',
    dotClass: 'bg-blue-500',
    unit: 'currency',
    format: (v) => `₹${Math.round(v).toLocaleString('en-IN')}`
  },
  people: {
    key: 'people',
    label: 'Total People',
    color: '#8B5CF6', // Purple
    borderClass: 'border-purple-200',
    bgClass: 'bg-purple-50',
    textClass: 'text-purple-800',
    dotClass: 'bg-purple-500',
    unit: 'count',
    format: (v) => `${Math.round(v).toLocaleString('en-IN')} cust.`
  }
};

function onTrajectoryModeChange(mode) {
  state.analysis.trajectoryMode = mode;
  loadAnalysisData();
}

function setTrajectoryMode(btn, mode) {
  state.analysis.trajectoryMode = mode;
  const select = document.getElementById('trajectory-mode-select');
  if (select) select.value = mode;
  loadAnalysisData();
}

function toggleChartMetric(metric) {
  if (!CHART_METRIC_CONFIG[metric]) return;
  const list = state.analysis.activeChartMetrics;
  const idx = list.indexOf(metric);
  if (idx >= 0) {
    if (list.length === 1) {
      showToast("At least one metric must remain visible", "info");
      return;
    }
    list.splice(idx, 1);
  } else {
    list.push(metric);
  }
  updateChartMetricPillsUI();
  if (state.analysis.rawTrajectory) {
    renderTrajectoryChart(state.analysis.rawTrajectory);
  }
}

function updateChartMetricPillsUI(totals) {
  if (totals) {
    const setVal = (id, str) => {
      const el = document.getElementById(id);
      if (el) el.textContent = str;
    };
    if (totals.profit !== undefined) setVal('pill-val-profit', `(${CHART_METRIC_CONFIG.profit.format(totals.profit)})`);
    if (totals.spend !== undefined) setVal('pill-val-spend', `(${CHART_METRIC_CONFIG.spend.format(totals.spend)})`);
    if (totals.revenue !== undefined) setVal('pill-val-revenue', `(${CHART_METRIC_CONFIG.revenue.format(totals.revenue)})`);
    if (totals.people !== undefined) setVal('pill-val-people', `(${Math.round(totals.people)})`);
  }

  // Update visual state of all pills
  Object.keys(CHART_METRIC_CONFIG).forEach(m => {
    const pill = document.getElementById(`pill-metric-${m}`);
    if (!pill) return;
    const cfg = CHART_METRIC_CONFIG[m];
    const isActive = state.analysis.activeChartMetrics.includes(m);
    if (isActive) {
      pill.className = `chart-metric-pill transition-all flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer select-none shadow-2xs ${cfg.borderClass} ${cfg.bgClass} ${cfg.textClass}`;
    } else {
      pill.className = `chart-metric-pill transition-all flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-[11px] font-semibold cursor-pointer select-none border-slate-200 bg-slate-50 text-slate-400 hover:text-slate-600 hover:bg-slate-100 opacity-60`;
    }
  });
}

/**
 * Catmull-Rom to Cubic Bézier spline generator for buttery smooth curves
 */
function getSplinePath(pts) {
  if (!pts || pts.length === 0) return '';
  if (pts.length === 1) return `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  if (pts.length === 2) return `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)},${pts[1].y.toFixed(1)}`;

  let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = i > 0 ? pts[i - 1] : pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = i < pts.length - 2 ? pts[i + 2] : p2;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;

    d += ` C ${cp1x.toFixed(1)},${cp1y.toFixed(1)} ${cp2x.toFixed(1)},${cp2y.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`;
  }
  return d;
}

function getAreaPath(pts, yBase) {
  if (!pts || pts.length < 2) return '';
  const curve = getSplinePath(pts);
  const first = pts[0];
  const last = pts[pts.length - 1];
  return `${curve} L ${last.x.toFixed(1)},${yBase.toFixed(1)} L ${first.x.toFixed(1)},${yBase.toFixed(1)} Z`;
}

function renderTrajectoryChart(trajectory) {
  const container = document.getElementById('trajectory-svg-canvas');
  if (!container || !trajectory) return;

  const points = trajectory.points || [];
  const count = points.length;
  if (count === 0) {
    container.innerHTML = `<text x="480" y="125" text-anchor="middle" class="text-[12px] font-headline font-medium fill-slate-400">No trajectory records for selected dates</text>`;
    return;
  }

  // Active metrics
  let active = state.analysis.activeChartMetrics.filter(m => CHART_METRIC_CONFIG[m]);
  if (active.length === 0) active = ['profit', 'spend', 'revenue'];

  const currMetrics = active.filter(m => CHART_METRIC_CONFIG[m].unit === 'currency');
  const countMetrics = active.filter(m => CHART_METRIC_CONFIG[m].unit === 'count');
  const isDualAxis = (currMetrics.length > 0 && countMetrics.length > 0);

  const W = 960;
  const H = 250;
  const topPad = 26;
  const bottomPad = 195;
  const leftPad = 52;
  const rightPad = isDualAxis ? 52 : 36;
  const chartW = W - leftPad - rightPad;
  const chartH = bottomPad - topPad;

  const getX = (idx) => leftPad + (count === 1 ? chartW / 2 : (idx / (count - 1)) * chartW);

  // Currency Y Scale (supports negative values for profit)
  let minCurr = 0;
  let maxCurr = 1000;
  if (currMetrics.length > 0) {
    minCurr = Math.min(0, ...points.map(p => Math.min(...currMetrics.map(m => p[m] !== undefined ? p[m] : 0))));
    maxCurr = Math.max(1000, ...points.map(p => Math.max(...currMetrics.map(m => p[m] !== undefined ? p[m] : 0))));
    if (minCurr < 0) minCurr = minCurr * 1.15;
    maxCurr = maxCurr * 1.15;
  }
  const currRange = Math.max(1, maxCurr - minCurr);
  const getYCurrency = (val) => bottomPad - (((val - minCurr) / currRange) * chartH);
  const yZeroCurr = Math.round(getYCurrency(0));

  // Count Y Scale
  let maxCount = 10;
  if (countMetrics.length > 0) {
    maxCount = Math.max(5, ...points.map(p => Math.max(...countMetrics.map(m => p[m] !== undefined ? p[m] : 0)))) * 1.25;
  }
  const getYCount = (val) => bottomPad - ((val / maxCount) * chartH);

  // Map coordinate points for each active metric
  const metricCoords = {};
  active.forEach(m => {
    const isCurrency = CHART_METRIC_CONFIG[m].unit === 'currency';
    metricCoords[m] = points.map((p, idx) => ({
      x: getX(idx),
      y: isCurrency ? getYCurrency(p[m] || 0) : getYCount(p[m] || 0),
      val: p[m] || 0,
      label: p.label,
      bucket: p.bucket
    }));
  });

  // SVG Defs with linear gradients for active metrics (clean pastel fills on white)
  let defs = '';
  active.forEach(m => {
    const cfg = CHART_METRIC_CONFIG[m];
    defs += `
      <linearGradient id="chartGrad_${m}" x1="0" x2="0" y1="0" y2="1">
        <stop offset="0%" stop-color="${cfg.color}" stop-opacity="0.18"></stop>
        <stop offset="85%" stop-color="${cfg.color}" stop-opacity="0.03"></stop>
        <stop offset="100%" stop-color="${cfg.color}" stop-opacity="0.00"></stop>
      </linearGradient>
    `;
  });

  // Background Grid Lines and Y-Axis Labels
  let gridLinesSvg = '';
  if (currMetrics.length > 0) {
    const stepsCount = 4;
    for (let i = 0; i <= stepsCount; i++) {
      const frac = i / stepsCount;
      const val = minCurr + frac * currRange;
      const y = Math.round(bottomPad - frac * chartH);
      const isZero = Math.abs(val) < (currRange * 0.04);
      const isNegative = val < -0.1;
      const labelText = Math.abs(val) >= 1000
        ? `${val < 0 ? '-' : ''}₹${(Math.abs(val) / 1000).toFixed(1).replace('.0', '')}k`
        : `${val < 0 ? '-' : ''}₹${Math.round(Math.abs(val))}`;

      gridLinesSvg += `
        <line x1="${leftPad}" x2="${W - rightPad}" y1="${y}" y2="${y}"
              stroke="${isZero ? 'var(--chart-zero-line)' : 'var(--chart-grid)'}"
              stroke-width="${isZero ? '1.5' : '1'}"
              stroke-dasharray="${isZero ? '0' : '3 3'}"></line>
        <text x="${leftPad - 8}" y="${y + 3.5}" text-anchor="end" class="text-[10px] font-mono select-none" fill="${isZero ? 'var(--chart-axis-strong)' : isNegative ? '#ef4444' : 'var(--chart-axis-text)'}">${labelText}</text>
      `;

      // If dual axis, add count scale on right
      if (isDualAxis) {
        const countVal = Math.round(frac * maxCount);
        gridLinesSvg += `
          <text x="${W - rightPad + 8}" y="${y + 3.5}" text-anchor="start" class="text-[9.5px] font-mono select-none" fill="var(--chart-axis-text)">${countVal}</text>
        `;
      }
    }
  } else {
    // Only count metrics active
    const stepsCount = 4;
    for (let i = 0; i <= stepsCount; i++) {
      const frac = i / stepsCount;
      const val = Math.round(frac * maxCount);
      const y = Math.round(bottomPad - frac * chartH);
      gridLinesSvg += `
        <line x1="${leftPad}" x2="${W - rightPad}" y1="${y}" y2="${y}" stroke="${i === 0 ? 'var(--chart-zero-line)' : 'var(--chart-grid)'}" stroke-dasharray="${i === 0 ? '0' : '3 3'}" stroke-width="${i === 0 ? '1.5' : '1'}"></line>
        <text x="${leftPad - 8}" y="${y + 3.5}" text-anchor="end" class="text-[10px] font-mono select-none" fill="var(--chart-axis-text)">${val}</text>
      `;
    }
  }

  // X-Axis Date / Month Labels (Every single month from Jan to Dec clearly visible)
  let xLabelsSvg = '';
  const isMonthlyOrFew = count <= 14;
  const labelStep = isMonthlyOrFew ? 1 : (count > 31 ? Math.ceil(count / 14) : (count > 16 ? 2 : 1));

  points.forEach((p, idx) => {
    if (idx % labelStep === 0 || idx === count - 1) {
      const x = Math.round(getX(idx));
      
      let mainLabel = p.label;
      let subLabel = '';

      // Check for monthly format ("Jan 2026", "2026-01", etc.)
      const monthMatch = p.label.match(/^([A-Za-z]{3,9})\s+(\d{4})$/);
      if (monthMatch) {
        mainLabel = monthMatch[1].slice(0, 3); // Clean 3-letter month: Jan, Feb, Mar...
        subLabel = monthMatch[2]; // 2026
      } else if (p.label.startsWith('Wk ') && p.label.includes('(')) {
        const wkMatch = p.label.match(/^(Wk \d+)\s*\((.*?)\)$/);
        if (wkMatch) {
          mainLabel = wkMatch[1];
          subLabel = wkMatch[2];
        }
      }

      // Vertical tick mark & clean bold label
      xLabelsSvg += `
        <line x1="${x}" x2="${x}" y1="${bottomPad}" y2="${bottomPad + 4}" stroke="var(--chart-tick)" stroke-width="1.5"></line>
        <text x="${x}" y="${bottomPad + 18}" text-anchor="middle" class="text-[12px] font-headline font-bold select-none fill-slate-800 tracking-tight">${mainLabel}</text>
      `;

      if (subLabel) {
        xLabelsSvg += `
          <text x="${x}" y="${bottomPad + 31}" text-anchor="middle" class="text-[9.5px] font-mono font-medium select-none fill-slate-400">${subLabel}</text>
        `;
      }
    }
  });

  // Render Area Fills and Spline Paths for active metrics
  let areasSvg = '';
  let linesSvg = '';
  let dotsSvg = '';

  active.forEach(m => {
    const pts = metricCoords[m];
    const cfg = CHART_METRIC_CONFIG[m];
    const isCurrency = cfg.unit === 'currency';
    const yBase = isCurrency ? yZeroCurr : bottomPad;

    const areaPath = getAreaPath(pts, yBase);
    const splinePath = getSplinePath(pts);

    areasSvg += `<path d="${areaPath}" fill="url(#chartGrad_${m})" class="transition-opacity duration-300"></path>`;
    linesSvg += `<path d="${splinePath}" fill="none" stroke="${cfg.color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" class="transition-all duration-300"></path>`;

    // Dots on data points with theme-aware ring borders
    pts.forEach((pt, idx) => {
      dotsSvg += `
        <circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="4" fill="${cfg.color}" stroke="var(--chart-dot-stroke)" stroke-width="2.2"
                class="chart-data-dot cursor-pointer transition-transform hover:scale-150"
                data-metric="${m}" data-idx="${idx}">
          <title>${cfg.label} (${pt.label}): ${cfg.format(pt.val)}</title>
        </circle>
      `;
    });
  });

  container.innerHTML = `
    <defs>${defs}</defs>
    <g class="chart-grid">${gridLinesSvg}</g>
    <g class="chart-x-labels">${xLabelsSvg}</g>
    <g class="chart-areas">${areasSvg}</g>
    <g class="chart-lines">${linesSvg}</g>
    <g class="chart-dots">${dotsSvg}</g>
    <g id="chart-crosshair-group" class="pointer-events-none hidden">
      <line id="chart-crosshair-line" x1="0" x2="0" y1="${topPad}" y2="${bottomPad}" stroke="var(--chart-tick)" stroke-width="1.5" stroke-dasharray="3 3"></line>
    </g>
  `;

  // Update peak day info text
  const peakTextEl = document.getElementById('chart-peak-info');
  if (peakTextEl && trajectory.peak_day) {
    peakTextEl.innerHTML = `Peak: <strong class="text-slate-800">${trajectory.peak_day} (₹${Math.round(trajectory.peak_amount || 0).toLocaleString('en-IN')})</strong>`;
  }

  // Setup interactive crosshair & tooltip
  attachTrajectoryHoverEvents(points, metricCoords, active, leftPad, rightPad, W, chartW);
}

/**
 * Interactive crosshair and floating glassmorphic tooltip for the trajectory chart
 */
function attachTrajectoryHoverEvents(points, metricCoords, activeMetrics, leftPad, rightPad, totalW, chartW) {
  const wrap = document.getElementById('trajectory-canvas-wrap');
  const tooltip = document.getElementById('chart-hover-tooltip');
  const crosshairGroup = document.getElementById('chart-crosshair-group');
  const crosshairLine = document.getElementById('chart-crosshair-line');
  if (!wrap || !tooltip || points.length === 0) return;

  let lastHoverIdx = -1;

  wrap.onmousemove = (e) => {
    const rect = wrap.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const count = points.length;
    if (count <= 0) return;

    // Find nearest point index based on mouseX
    const relativeX = mouseX * (totalW / rect.width);
    let nearestIdx = Math.round(((relativeX - leftPad) / chartW) * (count - 1));
    nearestIdx = Math.max(0, Math.min(count - 1, nearestIdx));

    if (nearestIdx === lastHoverIdx) return;
    lastHoverIdx = nearestIdx;

    const p = points[nearestIdx];
    const ptX = leftPad + (count === 1 ? chartW / 2 : (nearestIdx / (count - 1)) * chartW);
    const pixelX = (ptX / totalW) * rect.width;

    // Show crosshair
    if (crosshairGroup && crosshairLine) {
      crosshairGroup.classList.remove('hidden');
      crosshairLine.setAttribute('x1', ptX.toFixed(1));
      crosshairLine.setAttribute('x2', ptX.toFixed(1));
    }

    // Build tooltip HTML
    let itemsHtml = '';
    activeMetrics.forEach(m => {
      const cfg = CHART_METRIC_CONFIG[m];
      const val = p[m] !== undefined ? p[m] : 0;
      const isNeg = (m === 'profit' && val < 0);
      itemsHtml += `
        <div class="flex items-center justify-between gap-3 text-[11px] py-0.5">
          <div class="flex items-center gap-1.5">
            <span class="w-2 h-2 rounded-full shrink-0" style="background:${cfg.color}"></span>
            <span class="text-slate-300 font-medium">${cfg.label}:</span>
          </div>
          <span class="font-mono font-bold ${isNeg ? 'text-rose-400' : 'text-white'}">${cfg.format(val)}</span>
        </div>
      `;
    });

    tooltip.innerHTML = `
      <div class="font-headline font-bold text-[11.5px] text-white border-b border-slate-700/80 pb-1 mb-1 flex items-center justify-between gap-2">
        <span>${p.label}</span>
        <span class="text-[9.5px] font-mono text-slate-400 font-normal">${p.bucket || ''}</span>
      </div>
      <div class="space-y-0.5">${itemsHtml}</div>
    `;

    // Position tooltip
    tooltip.classList.remove('hidden');
    const clampedPixelX = Math.max(90, Math.min(rect.width - 90, pixelX));
    tooltip.style.left = `${clampedPixelX}px`;
    tooltip.style.top = `60px`;
  };

  wrap.onmouseleave = () => {
    lastHoverIdx = -1;
    if (tooltip) tooltip.classList.add('hidden');
    if (crosshairGroup) crosshairGroup.classList.add('hidden');
  };
}

/**
 * Helper to generate SVG path for a donut arc segment (M ... A ... L ... A ... Z)
 */
function describeDonutArc(cx, cy, rIn, rOut, startAngle, endAngle) {
  // If full circle (360 degrees or near full)
  if (endAngle - startAngle >= 2 * Math.PI - 0.001) {
    return [
      `M ${cx} ${(cy - rOut).toFixed(2)}`,
      `A ${rOut} ${rOut} 0 1 0 ${cx} ${(cy + rOut).toFixed(2)}`,
      `A ${rOut} ${rOut} 0 1 0 ${cx} ${(cy - rOut).toFixed(2)}`,
      `M ${cx} ${(cy - rIn).toFixed(2)}`,
      `A ${rIn} ${rIn} 0 1 1 ${cx} ${(cy + rIn).toFixed(2)}`,
      `A ${rIn} ${rIn} 0 1 1 ${cx} ${(cy - rIn).toFixed(2)}`,
      'Z'
    ].join(' ');
  }

  const x1Out = cx + rOut * Math.cos(startAngle);
  const y1Out = cy + rOut * Math.sin(startAngle);
  const x2Out = cx + rOut * Math.cos(endAngle);
  const y2Out = cy + rOut * Math.sin(endAngle);

  const x1In = cx + rIn * Math.cos(endAngle);
  const y1In = cy + rIn * Math.sin(endAngle);
  const x2In = cx + rIn * Math.cos(startAngle);
  const y2In = cy + rIn * Math.sin(startAngle);

  const largeArc = (endAngle - startAngle) > Math.PI ? 1 : 0;

  return [
    `M ${x1Out.toFixed(2)} ${y1Out.toFixed(2)}`,
    `A ${rOut} ${rOut} 0 ${largeArc} 1 ${x2Out.toFixed(2)} ${y2Out.toFixed(2)}`,
    `L ${x1In.toFixed(2)} ${y1In.toFixed(2)}`,
    `A ${rIn} ${rIn} 0 ${largeArc} 0 ${x2In.toFixed(2)} ${y2In.toFixed(2)}`,
    'Z'
  ].join(' ');
}

/**
 * Format amounts cleanly for callout lines ($84K style: e.g. ₹84K, ₹25K, ₹17.3K)
 */
function formatCalloutAmount(val) {
  if (val == null || isNaN(val) || val === 0) return '₹0';
  const roundVal = Math.round(val);
  if (roundVal >= 10000000) return `₹${(roundVal / 10000000).toFixed(2).replace(/\\.00$/, '')}Cr`;
  if (roundVal >= 1000) return `₹${(roundVal / 1000).toFixed(1).replace(/\\.0$/, '')}K`;
  return `₹${roundVal.toLocaleString('en-IN')}`;
}

/**
 * Format total amount in the center dark badge ($183.6K style)
 */
function formatCalloutCenter(val) {
  if (val == null || isNaN(val) || val === 0) return '₹0';
  const roundVal = Math.round(val);
  if (roundVal >= 10000000) return `₹${(roundVal / 10000000).toFixed(1)}Cr`;
  if (roundVal >= 1000) return `₹${(roundVal / 1000).toFixed(1).replace(/\\.0$/, '')}K`;
  return `₹${roundVal.toLocaleString('en-IN')}`;
}

/**
 * Helper to compute an evenly spaced, anti-collision vertical text column
 */
function getCalloutColumnTargets(count, cy, minY = 50, maxY = 290) {
  if (count <= 0) return [];
  if (count === 1) return [cy];

  const availableH = maxY - minY;
  let idealStep;
  if (count === 2) idealStep = 76;
  else if (count === 3) idealStep = 68;
  else if (count === 4) idealStep = 58;
  else if (count === 5) idealStep = 48;
  else idealStep = Math.max(40, availableH / (count - 1));

  const totalSpan = (count - 1) * idealStep;
  let startY = cy - totalSpan / 2;
  if (startY < minY) startY = minY;
  else if (startY + totalSpan > maxY) startY = maxY - totalSpan;

  const targets = [];
  for (let i = 0; i < count; i++) {
    targets.push(Math.round(startY + i * idealStep));
  }
  return targets;
}

/**
 * Generates an SVG path for a soft tangent bezier leader line connecting a slice
 * outer contact point to a standardized horizontal shelf line under callout text.
 * - Leaves perpendicularly/radially outward from doughnut surface (outer clearance guaranteed).
 * - Softly curves into a horizontal tangent at the shelf line (C1 continuous smoothness).
 * - Zero sharp angles, zero doughnut surface intersections.
 */
function buildSoftTangentLeaderPath(attachX, attachY, midAngle, shelfX, targetY, endX, isRight) {
  const p0x = attachX;
  const p0y = attachY;
  const dist = Math.hypot(shelfX - p0x, targetY - p0y);

  // Radial outward projection from slice perimeter
  let k1 = Math.min(26, Math.max(14, dist * 0.28));
  if (isRight) {
    if (p0x + k1 * Math.cos(midAngle) >= shelfX - 4) {
      k1 = Math.max(8, (shelfX - 4 - p0x) / Math.max(0.1, Math.cos(midAngle)));
    }
  } else {
    if (p0x + k1 * Math.cos(midAngle) <= shelfX + 4) {
      k1 = Math.max(8, (shelfX + 4 - p0x) / Math.min(-0.1, Math.cos(midAngle)));
    }
  }

  const cp1x = p0x + k1 * Math.cos(midAngle);
  const cp1y = p0y + k1 * Math.sin(midAngle);

  // CP2 flattens horizontally into (shelfX, targetY)
  const k2 = Math.min(24, Math.max(12, dist * 0.3));
  const cp2x = isRight ? shelfX - k2 : shelfX + k2;
  const cp2y = targetY;

  return `M ${p0x.toFixed(1)} ${p0y.toFixed(1)} C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${shelfX} ${targetY} L ${endX} ${targetY}`;
}

function _calloutAmountColor(hex) {
  if (!document.documentElement.classList.contains('dark')) return hex;
  const darkLiftMap = {
    '#4338CA': '#818cf8',
    '#475569': '#a3a3a3',
    '#2563EB': '#60a5fa',
    '#DC2626': '#f87171',
    '#7C3AED': '#a78bfa',
    '#6366F1': '#818cf8',
  };
  return darkLiftMap[(hex || '').toUpperCase()] || hex;
}

/**
 * Renders an elegant Callout Donut Chart matching the reference design:
 * - Center dark badge using neutral obsidian/slate surface variables
 * - Donut ring with vibrant colored slices
 * - Exploded / popped-out primary slice with soft drop shadow
 * - Soft tangent bezier leader lines connecting slices to bold colored amounts and clean labels
 * - Evenly spaced, anti-collision left/right-aligned text columns
 */
function renderCalloutDonutSVG(svgEl, items, totalValue, centerTitle, filterId, emptyLabel) {
  if (!svgEl) return;

  const cx = 290;
  const cy = 170;
  const rIn = 66;
  const rOut = 112;

  const defs = `
    <defs>
      <filter id="${filterId}" x="-40%" y="-40%" width="180%" height="180%">
        <feDropShadow dx="3" dy="6" stdDeviation="5" flood-color="#000000" flood-opacity="0.34" />
      </filter>
    </defs>
  `;

  const activeItems = (items || []).filter(it => it.amount > 0);
  activeItems.sort((a, b) => b.amount - a.amount);

  if (activeItems.length === 0 || totalValue <= 0) {
    svgEl.innerHTML = defs + `
      <circle cx="${cx}" cy="${cy}" r="88" stroke="var(--chart-donut-empty)" stroke-width="36" fill="none" />
      <circle cx="${cx}" cy="${cy}" r="62" fill="var(--chart-center-bg)" stroke="var(--chart-center-border)" stroke-width="1.5" />
      <text x="${cx}" y="166" text-anchor="middle" fill="#ffffff" font-size="22px" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">₹0</text>
      <text x="${cx}" y="182" text-anchor="middle" fill="#a3a3a3" font-size="8.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif" letter-spacing="0.08em">${emptyLabel || 'NO DATA'}</text>
    `;
    return;
  }

  const sum = activeItems.reduce((acc, it) => acc + it.amount, 0) || totalValue || 1;

  if (activeItems.length === 1) {
    const it = activeItems[0];
    const pathD = describeDonutArc(cx, cy, rIn, rOut, 0, 2 * Math.PI);
    const amtStr = formatCalloutAmount(it.amount);
    const txtColor = _calloutAmountColor(it.color);
    const targetY = cy;
    const endX = 560;
    const shelfX = 430;
    const attachX = cx + rOut;
    const attachY = cy;
    const pathLeader = buildSoftTangentLeaderPath(attachX, attachY, 0, shelfX, targetY, endX, true);
    svgEl.innerHTML = defs + `
      <path d="${pathD}" fill="${it.color}" />
      <path d="${pathLeader}" stroke="${txtColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none" />
      <circle cx="${attachX}" cy="${attachY}" r="2.5" fill="${txtColor}" />
      <text x="${endX}" y="${targetY - 5}" text-anchor="end" fill="${txtColor}" font-size="14.5px" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">${amtStr}</text>
      <text x="${endX}" y="${targetY + 15}" text-anchor="end" fill="var(--chart-callout-label)" font-size="11.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif">${it.name} <tspan fill="var(--chart-callout-sub)" font-weight="500">(100%)</tspan></text>
      <circle cx="${cx}" cy="${cy}" r="62" fill="var(--chart-center-bg)" stroke="var(--chart-center-border)" stroke-width="1.5" />
      <text x="${cx}" y="166" text-anchor="middle" fill="#ffffff" font-size="22px" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">${formatCalloutCenter(totalValue)}</text>
      <text x="${cx}" y="182" text-anchor="middle" fill="#a3a3a3" font-size="8.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif" letter-spacing="0.08em">${centerTitle}</text>
    `;
    return;
  }

  // Balanced Left/Right Hemisphere Partitioning
  const hero = activeItems[0];
  const rightItems = [hero];
  let rSum = hero.amount;
  const leftItems = [];
  const maxRightCount = Math.ceil(activeItems.length / 2);

  if (hero.amount < sum * 0.5) {
    for (let i = 1; i < activeItems.length; i++) {
      const it = activeItems[i];
      if (rightItems.length < maxRightCount && (rSum + it.amount) <= sum * 0.52) {
        rightItems.push(it);
        rSum += it.amount;
      } else {
        leftItems.push(it);
      }
    }
  } else {
    for (let i = 1; i < activeItems.length; i++) {
      leftItems.push(activeItems[i]);
    }
  }

  // Right arc order: upper slices, hero in center, lower slices
  const nonHeroRight = rightItems.slice(1);
  const rightOrdered = [];
  const topHalfCount = Math.floor(nonHeroRight.length / 2);
  for (let i = 0; i < topHalfCount; i++) {
    rightOrdered.push(nonHeroRight[i]);
  }
  rightOrdered.push(hero);
  for (let i = topHalfCount; i < nonHeroRight.length; i++) {
    rightOrdered.push(nonHeroRight[i]);
  }

  // Left arc order: clockwise from bottom-left to top-left
  leftItems.sort((a, b) => b.amount - a.amount);
  const leftClockwise = [...leftItems];

  const fullClockwise = [...rightOrdered, ...leftClockwise];

  // Right arc centered around angle 0 (3 o'clock)
  const rightAngleSpan = (rSum / sum) * 2 * Math.PI;
  let curAngle = -rightAngleSpan / 2;

  const slices = fullClockwise.map((it) => {
    const sweep = (it.amount / sum) * 2 * Math.PI;
    const start = curAngle;
    const end = curAngle + sweep;
    const mid = (start + end) / 2;
    curAngle = end;

    const isLargest = (it === hero);
    const offset = isLargest ? 8 : 0;
    const rad = isLargest ? rOut + 6 : rOut;
    const dx = Math.cos(mid) * offset;
    const dy = Math.sin(mid) * offset;

    const pathD = describeDonutArc(cx + dx, cy + dy, rIn, rad, start, end);
    const attachX = (cx + dx) + rad * Math.cos(mid);
    const attachY = (cy + dy) + rad * Math.sin(mid);

    const isRight = rightOrdered.includes(it);

    return { ...it, start, end, mid, isLargest, pathD, attachX, attachY, isRight };
  });

  // Sort slices on each side strictly by attachY (top to bottom)
  const rightSlices = slices.filter(s => s.isRight).sort((a, b) => a.attachY - b.attachY);
  const leftSlices = slices.filter(s => !s.isRight).sort((a, b) => a.attachY - b.attachY);

  // Slices SVG (render non-largest first, then exploded largest on top)
  let slicesHtml = '';
  slices.filter(s => !s.isLargest).forEach(s => {
    slicesHtml += `
      <path d="${s.pathD}" fill="${s.color}" class="transition-all hover:opacity-90 cursor-pointer">
        <title>${s.name}: ₹${Math.round(s.amount).toLocaleString('en-IN')} (${Math.round((s.amount / sum) * 100)}%)</title>
      </path>
    `;
  });
  slices.filter(s => s.isLargest).forEach(s => {
    slicesHtml += `
      <path d="${s.pathD}" fill="${s.color}" filter="url(#${filterId})" class="transition-all hover:opacity-95 cursor-pointer">
        <title>${s.name} (Primary): ₹${Math.round(s.amount).toLocaleString('en-IN')} (${Math.round((s.amount / sum) * 100)}%)</title>
      </path>
    `;
  });

  // Anti-collision evenly spaced vertical column target positions
  const rightTargets = getCalloutColumnTargets(rightSlices.length, cy);
  const leftTargets = getCalloutColumnTargets(leftSlices.length, cy);

  let calloutsHtml = '';

  // Left Callouts: Left-aligned text column with soft tangent bezier leader lines
  const leftEndX = 20;
  const leftShelfX = 150;
  leftSlices.forEach((it, i) => {
    const targetY = leftTargets[i];
    const amtStr = formatCalloutAmount(it.amount);
    const pctStr = (Math.round((it.amount / sum) * 1000) / 10).toFixed(1).replace(/\.0$/, '');
    const pathD = buildSoftTangentLeaderPath(it.attachX, it.attachY, it.mid, leftShelfX, targetY, leftEndX, false);
    const txtColor = _calloutAmountColor(it.color);

    calloutsHtml += `
      <g class="cursor-pointer group">
        <title>${it.name}: ₹${Math.round(it.amount).toLocaleString('en-IN')} (${pctStr}%)</title>
        <path d="${pathD}"
              stroke="${txtColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.9" />
        <circle cx="${it.attachX.toFixed(1)}" cy="${it.attachY.toFixed(1)}" r="2.5" fill="${txtColor}" />
        <text x="${leftEndX}" y="${targetY - 5}" text-anchor="start" fill="${txtColor}" font-size="14.5px" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">${amtStr}</text>
        <text x="${leftEndX}" y="${targetY + 15}" text-anchor="start" fill="var(--chart-callout-label)" font-size="11.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif">${it.name} <tspan fill="var(--chart-callout-sub)" font-weight="500">(${pctStr}%)</tspan></text>
      </g>
    `;
  });

  // Right Callouts: Right-aligned text column with soft tangent bezier leader lines
  const rightEndX = 560;
  const rightShelfX = 430;
  rightSlices.forEach((it, i) => {
    const targetY = rightTargets[i];
    const amtStr = formatCalloutAmount(it.amount);
    const pctStr = (Math.round((it.amount / sum) * 1000) / 10).toFixed(1).replace(/\.0$/, '');
    const pathD = buildSoftTangentLeaderPath(it.attachX, it.attachY, it.mid, rightShelfX, targetY, rightEndX, true);
    const txtColor = _calloutAmountColor(it.color);

    calloutsHtml += `
      <g class="cursor-pointer group">
        <title>${it.name}: ₹${Math.round(it.amount).toLocaleString('en-IN')} (${pctStr}%)</title>
        <path d="${pathD}"
              stroke="${txtColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" fill="none" opacity="0.9" />
        <circle cx="${it.attachX.toFixed(1)}" cy="${it.attachY.toFixed(1)}" r="2.5" fill="${txtColor}" />
        <text x="${rightEndX}" y="${targetY - 5}" text-anchor="end" fill="${txtColor}" font-size="14.5px" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">${amtStr}</text>
        <text x="${rightEndX}" y="${targetY + 15}" text-anchor="end" fill="var(--chart-callout-label)" font-size="11.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif">${it.name} <tspan fill="var(--chart-callout-sub)" font-weight="500">(${pctStr}%)</tspan></text>
      </g>
    `;
  });

  // Center Theme Badge
  const centerAmtStr = formatCalloutCenter(totalValue);
  const centerFontSize = centerAmtStr.length > 8 ? '18px' : '22px';
  const centerBadgeHtml = `
    <circle cx="${cx}" cy="${cy}" r="62" fill="var(--chart-center-bg)" stroke="var(--chart-center-border)" stroke-width="1.5" />
    <text x="${cx}" y="166" text-anchor="middle" fill="#ffffff" font-size="${centerFontSize}" font-weight="800" font-family="'Plus Jakarta Sans', sans-serif">${centerAmtStr}</text>
    <text x="${cx}" y="182" text-anchor="middle" fill="#a3a3a3" font-size="8.5px" font-weight="600" font-family="'Plus Jakarta Sans', sans-serif" letter-spacing="0.08em">${centerTitle}</text>
  `;

  svgEl.innerHTML = defs + slicesHtml + calloutsHtml + centerBadgeHtml;
}

/**
 * Render Revenue by Product Donut Chart using the reference callout design
 */
function renderDonutChart(streamYield, totalRev, totalPeople) {
  const xerox = streamYield['Xerox Services'] || { amount: 0, customers: 0, pct: 0 };
  const prod = streamYield['Product Sales'] || { amount: 0, customers: 0, pct: 0 };
  const combo = streamYield['Combo Services'] || { amount: 0, customers: 0, pct: 0 };

  const items = [
    { name: 'Xerox Services', amount: xerox.amount || 0, pct: xerox.pct || 0, color: '#4338CA', customers: xerox.customers || 0 },
    { name: 'Combo Bundles', amount: combo.amount || 0, pct: combo.pct || 0, color: '#F59E0B', customers: combo.customers || 0 },
    { name: 'Product Sales', amount: prod.amount || 0, pct: prod.pct || 0, color: '#059669', customers: prod.customers || 0 }
  ];

  const svgEl = document.getElementById('donut-svg-ring');
  renderCalloutDonutSVG(svgEl, items, totalRev, 'GROSS REVENUE', 'rev-pie-shadow', 'NO REVENUE');
}

/**
 * Render Spending Breakdown: Only Pie Chart with Reference Callout Design
 */
function renderSpendingCharts(breakdown, summary, totalSpend) {
  renderSpendingPieChart(breakdown, summary, totalSpend);
}

function renderSpendingPieChart(breakdown, summary, totalSpend) {
  const svgEl = document.getElementById('spending-pie-ring');
  if (!svgEl) return;

  const items = (breakdown || []).map(cat => ({
    name: cat.category,
    amount: cat.amount || 0,
    pct: cat.pct || 0,
    color: cat.color || '#6366F1',
    count: cat.count || 0
  }));

  renderCalloutDonutSVG(svgEl, items, totalSpend, 'TOTAL SPEND', 'spend-pie-shadow', 'NO SPEND');
}
