/** Shop Information, Receipt Branding Sync, and .env Mail Credentials. */

// =========================================================================
// 0. SHOP SETTINGS & LIVE BRANDING SYNC
// =========================================================================
async function loadShopSettings() {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const s = await res.json();
    state.settings = s;
    applyShopSettingsToUI();
  } catch (err) {
    console.error("Could not load shop settings", err);
  }
}

function _getShopInitials(shopName) {
  const words = String(shopName || 'Shop').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] || 'S').slice(0, 2).toUpperCase();
}

function applyShopSettingsToUI() {
  const s = state.settings;
  if (!s) return;

  const resolvedShopName = (s.shop_name || 'Bill Pay').trim();
  const resolvedTagline = (s.tagline || '').trim();
  const hasLogo = Boolean(s.has_logo && s.logo_url);
  const logoUrl = hasLogo ? s.logo_url : '';

  // 1. Decorated Sidebar Brand Frame (logo if uploaded, else monogram + shop name)
  const sideName = document.getElementById('sidebar-shop-name');
  const renderKey = `${resolvedShopName}|${resolvedTagline}|${logoUrl}`;
  if (sideName && sideName.dataset.renderedKey !== renderKey) {
    sideName.dataset.renderedKey = renderKey;
    if (hasLogo) {
      sideName.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-1.5 relative z-10 w-full">
          <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(resolvedShopName)}" class="max-h-20 w-auto max-w-full object-contain select-none" />
          <div class="min-w-0 w-full pt-1 border-t border-slate-200/70">
            <div class="font-headline font-extrabold text-[14px] text-slate-900 leading-tight break-words">${escapeHtml(resolvedShopName)}</div>
            ${resolvedTagline ? `<div class="text-[10.5px] font-body text-slate-500 mt-1 leading-snug break-words whitespace-normal" title="${escapeHtml(resolvedTagline)}">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    } else {
      sideName.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-2 py-1 px-2 relative z-10 w-full">
          <div class="brand-monogram">${escapeHtml(_getShopInitials(resolvedShopName))}</div>
          <div class="min-w-0 w-full">
            <div class="font-headline font-extrabold text-[15px] text-slate-900 leading-tight break-words">${escapeHtml(resolvedShopName)}</div>
            ${resolvedTagline ? `<div class="text-[10.5px] font-body text-slate-500 mt-1 leading-snug break-words whitespace-normal" title="${escapeHtml(resolvedTagline)}">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    }
  }

  // 2. Admin Terminal Company Logo Upload Card Preview
  const adminPrev = document.getElementById('admin-logo-preview-wrap');
  const adminBadge = document.getElementById('admin-logo-status-badge');
  const adminViewBtn = document.getElementById('admin-logo-view-btn');
  const adminRemoveBtn = document.getElementById('admin-logo-remove-btn');
  const adminUploadLabel = document.getElementById('admin-logo-upload-label');
  if (adminPrev) {
    if (hasLogo) {
      adminPrev.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-1 w-full h-full px-1">
          <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(resolvedShopName)}" class="max-h-12 w-auto max-w-full object-contain" />
          <div class="w-full min-w-0 leading-tight">
            <div class="text-[10.5px] font-headline font-bold text-slate-900 break-words leading-tight">${escapeHtml(resolvedShopName)}</div>
            ${resolvedTagline ? `<div class="text-[9.5px] font-body text-slate-500 break-words leading-snug mt-0.5 whitespace-normal">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    } else {
      adminPrev.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-1 px-1">
          <div class="w-8 h-8 rounded-lg bg-indigo-700 text-white text-[12px] font-headline font-extrabold flex items-center justify-center">${escapeHtml(_getShopInitials(resolvedShopName))}</div>
          <span class="text-[11px] font-headline font-bold text-slate-800 leading-tight break-words">${escapeHtml(resolvedShopName)}</span>
          ${resolvedTagline ? `<span class="text-[9.5px] font-body text-slate-500 break-words leading-snug mt-0.5 whitespace-normal max-w-full">${escapeHtml(resolvedTagline)}</span>` : ''}
        </div>
      `;
    }
  }
  if (adminBadge) {
    if (hasLogo) {
      adminBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1';
      adminBadge.innerHTML = '<span class="material-symbols-outlined text-[12px]">verified</span> Custom Logo Active';
    } else {
      adminBadge.className = 'px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 flex items-center gap-1';
      adminBadge.innerHTML = '<span class="material-symbols-outlined text-[12px]">store</span> Showing Shop Name';
    }
  }
  if (adminViewBtn) {
    adminViewBtn.classList.toggle('hidden', !hasLogo);
  }
  if (adminRemoveBtn) adminRemoveBtn.classList.toggle('hidden', !hasLogo);
  if (adminUploadLabel) adminUploadLabel.textContent = hasLogo ? 'Change Logo' : 'Upload Logo';

  // 3. Settings Modal Preview (if opened)
  const modalPrev = document.getElementById('modal-logo-preview-wrap');
  const modalShopName = document.getElementById('modal-brand-shop-name');
  if (modalPrev) {
    if (hasLogo) {
      modalPrev.innerHTML = `<img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(resolvedShopName)}" class="max-h-12 w-auto max-w-[180px] object-contain" />`;
    } else {
      modalPrev.innerHTML = `<span class="text-[12px] font-headline font-extrabold text-slate-900 text-center px-1">${escapeHtml(resolvedShopName)}</span>`;
    }
  }
  if (modalShopName) modalShopName.textContent = resolvedShopName;

  // 4. Billing Modal Receipt Preview Header (Logo if uploaded, else shop name)
  const prevLogo = document.getElementById('preview-shop-logo');
  const prevName = document.getElementById('preview-shop-name');
  const prevAddr = document.getElementById('preview-shop-address');
  const prevPhone = document.getElementById('preview-shop-phone');
  if (prevLogo) {
    if (hasLogo) {
      prevLogo.src = logoUrl;
      prevLogo.alt = resolvedShopName;
      prevLogo.classList.remove('hidden');
      if (prevLogo.parentElement) prevLogo.parentElement.classList.remove('hidden');
    } else {
      prevLogo.classList.add('hidden');
      if (prevLogo.parentElement) prevLogo.parentElement.classList.add('hidden');
    }
  }
  if (prevName) {
    prevName.textContent = resolvedShopName;
    prevName.classList.toggle('hidden', hasLogo);
  }
  if (prevAddr && s.address) prevAddr.textContent = s.address;
  if (prevPhone && s.phone) {
    prevPhone.textContent = `Ph: ${s.phone}${s.gst_number ? ' | GST: ' + s.gst_number : ''}`;
  }
}

function triggerLogoUpload() {
  const input = document.getElementById('admin-logo-file-input');
  if (input) {
    input.value = '';
    input.click();
  }
}

function openLogoPreviewModal() {
  const s = state.settings;
  if (!s || !s.has_logo || !s.logo_url) return;
  const img = document.getElementById('modal-logo-view-img');
  if (img) {
    img.src = s.logo_url;
    img.alt = (s.shop_name || 'Shop Logo');
  }
  openModal('modal-logo-view');
}

// =========================================================================
// OFFLINE CANVAS LOGO CROPPER
// =========================================================================
const _logoCrop = {
  img: null,
  ratioKey: 'wide',
  baseScale: 1,
  zoom: 1,
  offsetX: 0,
  offsetY: 0,
  dragging: false,
  lastX: 0,
  lastY: 0,
  bound: false,
};

function _getCropBox(canvas) {
  const cw = canvas.width;
  const ch = canvas.height;
  let bw = 360;
  let bh = 180;
  if (_logoCrop.ratioKey === 'square') {
    bw = 216;
    bh = 216;
  } else if (_logoCrop.ratioKey === 'tall') {
    bw = 300;
    bh = 225;
  }
  return { x: Math.round((cw - bw) / 2), y: Math.round((ch - bh) / 2), w: bw, h: bh };
}

function _syncCropRatioButtons() {
  document.querySelectorAll('.crop-ratio-btn').forEach(btn => {
    const active = btn.getAttribute('data-crop-ratio') === _logoCrop.ratioKey;
    btn.className = active
      ? 'crop-ratio-btn px-2.5 py-1 rounded-lg border text-[11px] font-headline font-semibold transition-colors bg-indigo-50 text-indigo-700 border-indigo-200'
      : 'crop-ratio-btn px-2.5 py-1 rounded-lg border text-[11px] font-headline font-semibold transition-colors bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100';
  });
}

function _drawLogoCropCanvas() {
  const canvas = document.getElementById('logo-crop-canvas');
  if (!canvas || !_logoCrop.img) return;
  const ctx = canvas.getContext('2d');
  const cw = canvas.width;
  const ch = canvas.height;
  const box = _getCropBox(canvas);
  const isDark = document.documentElement.classList.contains('dark');

  // Checkerboard background inside crop frame (shows transparency clearly)
  ctx.fillStyle = isDark ? '#141417' : '#f1f5f9';
  ctx.fillRect(0, 0, cw, ch);

  const cell = 12;
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.clip();
  for (let y = box.y; y < box.y + box.h; y += cell) {
    for (let x = box.x; x < box.x + box.w; x += cell) {
      const even = (((x - box.x) / cell) + ((y - box.y) / cell)) % 2 === 0;
      ctx.fillStyle = isDark ? (even ? '#202026' : '#18181c') : (even ? '#ffffff' : '#e2e8f0');
      ctx.fillRect(x, y, cell, cell);
    }
  }
  ctx.restore();

  const scale = _logoCrop.baseScale * _logoCrop.zoom;
  const drawW = _logoCrop.img.naturalWidth * scale;
  const drawH = _logoCrop.img.naturalHeight * scale;
  const dx = cw / 2 - drawW / 2 + _logoCrop.offsetX;
  const dy = ch / 2 - drawH / 2 + _logoCrop.offsetY;

  ctx.drawImage(_logoCrop.img, dx, dy, drawW, drawH);

  // Dim area outside crop box
  ctx.save();
  ctx.fillStyle = isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(15, 23, 42, 0.48)';
  ctx.beginPath();
  ctx.rect(0, 0, cw, ch);
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.fill('evenodd');
  ctx.restore();

  // Crisp dual-tone dashed crop border (clearly visible in both Light & Dark modes)
  ctx.save();
  ctx.strokeStyle = isDark ? 'rgba(0, 0, 0, 0.7)' : 'rgba(15, 23, 42, 0.6)';
  ctx.lineWidth = 2;
  ctx.strokeRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.setLineDash([7, 5]);
  ctx.strokeRect(box.x + 1, box.y + 1, box.w - 2, box.h - 2);
  ctx.restore();

  // Subtle corner L-handles for crisp crop framing
  ctx.save();
  const hLen = 14;
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--brand-600').trim() || '#2563eb';
  ctx.lineWidth = 3;
  ctx.lineCap = 'square';
  const corners = [
    [box.x, box.y, 1, 1],
    [box.x + box.w, box.y, -1, 1],
    [box.x, box.y + box.h, 1, -1],
    [box.x + box.w, box.y + box.h, -1, -1],
  ];
  for (const [cx, cy, dxDir, dyDir] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dyDir * hLen);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dxDir * hLen, cy);
    ctx.stroke();
  }
  ctx.restore();
}

function _bindCropCanvasEvents() {
  if (_logoCrop.bound) return;
  const canvas = document.getElementById('logo-crop-canvas');
  if (!canvas) return;
  _logoCrop.bound = true;

  const getPt = (e) => {
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  };

  const onDown = (e) => {
    if (!_logoCrop.img) return;
    const pt = getPt(e);
    _logoCrop.dragging = true;
    _logoCrop.lastX = pt.x;
    _logoCrop.lastY = pt.y;
    e.preventDefault();
  };
  const onMove = (e) => {
    if (!_logoCrop.dragging) return;
    const pt = getPt(e);
    _logoCrop.offsetX += pt.x - _logoCrop.lastX;
    _logoCrop.offsetY += pt.y - _logoCrop.lastY;
    _logoCrop.lastX = pt.x;
    _logoCrop.lastY = pt.y;
    _drawLogoCropCanvas();
    e.preventDefault();
  };
  const onUp = () => { _logoCrop.dragging = false; };

  canvas.addEventListener('mousedown', onDown);
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  canvas.addEventListener('touchstart', onDown, { passive: false });
  window.addEventListener('touchmove', onMove, { passive: false });
  window.addEventListener('touchend', onUp);
}

function setLogoCropRatio(ratioKey) {
  _logoCrop.ratioKey = ['wide', 'square', 'tall'].includes(ratioKey) ? ratioKey : 'wide';
  _syncCropRatioButtons();
  resetLogoCropView();
}

function setLogoCropZoom(val) {
  _logoCrop.zoom = Math.max(0.5, Math.min(3.5, parseFloat(val) || 1));
  const label = document.getElementById('logo-crop-zoom-label');
  if (label) label.textContent = `${_logoCrop.zoom.toFixed(1)}×`;
  _drawLogoCropCanvas();
}

function resetLogoCropView() {
  const canvas = document.getElementById('logo-crop-canvas');
  if (!canvas || !_logoCrop.img) return;
  const box = _getCropBox(canvas);
  const fitW = box.w / _logoCrop.img.naturalWidth;
  const fitH = box.h / _logoCrop.img.naturalHeight;
  _logoCrop.baseScale = Math.min(fitW, fitH);
  _logoCrop.zoom = 1;
  _logoCrop.offsetX = 0;
  _logoCrop.offsetY = 0;
  const slider = document.getElementById('logo-crop-zoom');
  const label = document.getElementById('logo-crop-zoom-label');
  if (slider) slider.value = '1';
  if (label) label.textContent = '1.0×';
  _drawLogoCropCanvas();
}

function cancelLogoCrop() {
  _logoCrop.img = null;
  _logoCrop.dragging = false;
  closeModal('modal-logo-crop');
}

function handleLogoFileSelected(event) {
  const file = event && event.target && event.target.files ? event.target.files[0] : null;
  if (!file) return;
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (file.type && !allowed.includes(file.type)) {
    showToast('Please choose a PNG, JPG, or WEBP image.', 'error');
    return;
  }
  if (file.size > 3 * 1024 * 1024) {
    showToast('Logo file must be 3 MB or smaller.', 'error');
    return;
  }

  const reader = new FileReader();
  reader.onload = (ev) => {
    const img = new Image();
    img.onload = () => {
      _logoCrop.img = img;
      _logoCrop.ratioKey = 'wide';
      _bindCropCanvasEvents();
      _syncCropRatioButtons();
      resetLogoCropView();
      openModal('modal-logo-crop');
    };
    img.onerror = () => showToast('Could not read that image file.', 'error');
    img.src = ev.target.result;
  };
  reader.readAsDataURL(file);
}

function applyLogoCropAndUpload() {
  const canvas = document.getElementById('logo-crop-canvas');
  if (!canvas || !_logoCrop.img) return;
  const box = _getCropBox(canvas);

  // Render clean high-res cropped PNG (2× crop box size, transparent outside image)
  const exportScale = 2.5;
  const out = document.createElement('canvas');
  out.width = Math.round(box.w * exportScale);
  out.height = Math.round(box.h * exportScale);
  const octx = out.getContext('2d');

  const scale = _logoCrop.baseScale * _logoCrop.zoom;
  const drawW = _logoCrop.img.naturalWidth * scale;
  const drawH = _logoCrop.img.naturalHeight * scale;
  const dx = canvas.width / 2 - drawW / 2 + _logoCrop.offsetX - box.x;
  const dy = canvas.height / 2 - drawH / 2 + _logoCrop.offsetY - box.y;

  octx.drawImage(
    _logoCrop.img,
    dx * exportScale,
    dy * exportScale,
    drawW * exportScale,
    drawH * exportScale
  );

  const btn = document.getElementById('btn-save-cropped-logo');
  if (btn) btn.disabled = true;

  out.toBlob(async (blob) => {
    try {
      if (!blob) throw new Error('Could not export cropped image.');
      const fd = new FormData();
      fd.append('logo', blob, 'shop_logo.png');
      const res = await fetch('/api/settings/logo', { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Logo upload failed');
      state.settings = Object.assign({}, state.settings || {}, { has_logo: data.has_logo, logo_url: data.logo_url });
      cancelLogoCrop();
      applyShopSettingsToUI();
      showToast('Cropped logo saved!');
    } catch (err) {
      showToast(err.message || 'Error uploading logo', 'error');
    } finally {
      if (btn) btn.disabled = false;
    }
  }, 'image/png');
}

async function confirmRemoveShopLogo() {
  const ok = await showConfirmModal({
    title: 'Remove Company Logo?',
    badge: (state.settings && state.settings.shop_name) || 'Shop Logo',
    message: 'Your shop name will show in the sidebar and on all printed bills.',
    confirmLabel: 'Remove Logo',
    confirmIcon: 'delete',
    tone: 'red',
  });
  if (!ok) return;

  try {
    const res = await fetch('/api/settings/logo', { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Could not remove logo');
    state.settings = Object.assign({}, state.settings || {}, { has_logo: false, logo_url: '' });
    applyShopSettingsToUI();
    showToast(data.message || 'Logo removed. Shop name will show everywhere.');
  } catch (err) {
    showToast(err.message || 'Error removing logo', 'error');
  }
}


const _SHOP_FORM_FIELD_IDS = [
  'page-set-shop-name',
  'page-set-shop-tagline',
  'page-set-shop-addr',
  'page-set-shop-phone',
  'page-set-bill-prefix',
  'page-set-gst-number',
];
let _savedShopSnapshot = '';

function _readShopFormSnapshot() {
  return JSON.stringify(
    _SHOP_FORM_FIELD_IDS.map(id => (document.getElementById(id)?.value || '').trim())
  );
}

function _syncShopSaveButtonVisibility() {
  const footer = document.getElementById('admin-save-footer');
  if (!footer) return;
  const dirty = _savedShopSnapshot !== '' && _readShopFormSnapshot() !== _savedShopSnapshot;
  footer.classList.toggle('hidden', !dirty);
}

function _bindShopDirtyWatchers() {
  _SHOP_FORM_FIELD_IDS.forEach(id => {
    const el = document.getElementById(id);
    if (el && !el.dataset.dirtyBound) {
      el.dataset.dirtyBound = '1';
      el.addEventListener('input', _syncShopSaveButtonVisibility);
      el.addEventListener('change', _syncShopSaveButtonVisibility);
    }
  });
}

async function loadSettingsPage() {
  try {
    const res = await fetch('/api/settings');
    if (res.ok) {
      const s = await res.json();
      state.settings = s;
      const nameEl = document.getElementById('page-set-shop-name');
      const tagEl = document.getElementById('page-set-shop-tagline');
      const addrEl = document.getElementById('page-set-shop-addr');
      const phoneEl = document.getElementById('page-set-shop-phone');
      const prefixEl = document.getElementById('page-set-bill-prefix');
      const gstEl = document.getElementById('page-set-gst-number');

      if (nameEl) nameEl.value = s.shop_name || '';
      if (tagEl) tagEl.value = s.tagline || '';
      if (addrEl) addrEl.value = s.address || '';
      if (phoneEl) phoneEl.value = s.phone || '';
      if (prefixEl) prefixEl.value = s.bill_prefix || 'BL';
      if (gstEl) gstEl.value = s.gst_number || '';
    }
  } catch (err) {
    console.error("Could not load settings:", err);
  }
  _bindShopDirtyWatchers();
  _savedShopSnapshot = _readShopFormSnapshot();
  _syncShopSaveButtonVisibility();
  updateThemeUI();
  updateFontFamilyUI();
  updateFontScaleUI();
  updateTextSpacingUI();
  updateAccentColorUI();
  updateContrastLevelUI();
  updateLanguageUI();
  loadGoogleStatus();
}

async function handleSettingsPageSubmit(e) {
  e.preventDefault();
  const payload = {
    shop_name: document.getElementById('page-set-shop-name')?.value.trim() || '',
    tagline: document.getElementById('page-set-shop-tagline')?.value.trim() || '',
    address: document.getElementById('page-set-shop-addr')?.value.trim() || '',
    phone: document.getElementById('page-set-shop-phone')?.value.trim() || '',
    bill_prefix: document.getElementById('page-set-bill-prefix')?.value.trim() || 'BL',
    gst_number: document.getElementById('page-set-gst-number')?.value.trim() || ''
  };

  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("Failed to save settings");
    showToast("Admin shop settings saved!");
    await loadShopSettings();
    await loadSettingsPage();
  } catch (err) {
    showToast("Error updating shop settings", "error");
  }
}


async function loadSettingsIntoModal() {
  try {
    const res = await fetch('/api/settings');
    if (!res.ok) return;
    const s = await res.json();
    const nameEl = document.getElementById('set-shop-name');
    const tagEl = document.getElementById('set-shop-tagline');
    const addrEl = document.getElementById('set-shop-addr');
    const phoneEl = document.getElementById('set-shop-phone');
    const prefixEl = document.getElementById('set-bill-prefix');
    const gstEl = document.getElementById('set-gst-number');

    if (nameEl) nameEl.value = s.shop_name || '';
    if (tagEl) tagEl.value = s.tagline || '';
    if (addrEl) addrEl.value = s.address || '';
    if (phoneEl) phoneEl.value = s.phone || '';
    if (prefixEl) prefixEl.value = s.bill_prefix || 'BL';
    if (gstEl) gstEl.value = s.gst_number || '';
  } catch (e) {
    console.error("Could not load settings", e);
  }
}

async function handleSettingsSubmit(e) {
  e.preventDefault();
  const data = {
    shop_name: document.getElementById('set-shop-name')?.value || '',
    tagline: document.getElementById('set-shop-tagline')?.value || '',
    address: document.getElementById('set-shop-addr')?.value || '',
    phone: document.getElementById('set-shop-phone')?.value || '',
    bill_prefix: document.getElementById('set-bill-prefix')?.value || 'BL',
    gst_number: document.getElementById('set-gst-number')?.value || ''
  };

  try {
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    if (!res.ok) throw new Error("Failed to save settings");
    showToast("Shop settings updated!");
    closeModal('modal-settings');
    await loadShopSettings();
    fetchNextBillNumber();
  } catch (err) {
    showToast("Error updating settings", "error");
  }
}

// =========================================================================
// GOOGLE OAUTH LOGIN, GMAIL & CLOUD BACKUP CONTROLLERS (OPTION B)
// =========================================================================
let _googlePollTimer = null;
let _lastGoogleStatus = null;

function _stopGooglePolling() {
  if (_googlePollTimer) {
    clearTimeout(_googlePollTimer);
    _googlePollTimer = null;
  }
}

function _formatBytes(bytes) {
  const b = Number(bytes || 0);
  if (b <= 0) return '0 KB';
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(b / 1024))} KB`;
}

function _renderGoogleStatus(st) {
  if (!st) return;
  _lastGoogleStatus = st;

  const badge = document.getElementById('google-sync-status-badge');
  const titleEl = document.getElementById('google-account-title');
  const subEl = document.getElementById('google-account-subtitle');
  const btnCancel = document.getElementById('btn-google-cancel');
  const btnLogin = document.getElementById('btn-google-login');
  const btnLoginLbl = document.getElementById('btn-google-login-label');
  const btnBackup = document.getElementById('btn-google-backup');
  const btnBackupIcon = document.getElementById('btn-google-backup-icon');
  const btnBackupLbl = document.getElementById('btn-google-backup-label');
  const btnLogout = document.getElementById('btn-google-logout');
  const authErrBox = document.getElementById('google-auth-error-box');
  const authErrTxt = document.getElementById('google-auth-error-text');
  const panel = document.getElementById('google-connected-panel');

  const cloudBanner = document.getElementById('google-cloud-found-banner');
  const cloudBannerTxt = document.getElementById('google-cloud-found-text');
  const errBox = document.getElementById('google-sync-error-box');
  const errTxt = document.getElementById('google-sync-error-text');
  const offlinePill = document.getElementById('google-offline-pending-pill');

  const mailTag = document.getElementById('google-mail-status-tag');
  const mailMode = document.getElementById('google-mail-mode');
  const mailNote = document.getElementById('google-mail-note');
  const cloudSizeEl = document.getElementById('google-cloud-size');
  const lastEl = document.getElementById('google-last-backup');
  const rowsEl = document.getElementById('google-record-counts');
  const barEl = document.getElementById('google-sync-progress-bar');
  const barCapEl = document.getElementById('google-bar-caption');
  const pendRow = document.getElementById('google-pending-row');
  const pendSum = document.getElementById('google-pending-summary');

  const toggleBtn = document.getElementById('toggle-google-auto-backup');
  const toggleThumb = document.getElementById('toggle-google-auto-thumb');
  const toggleLbl = document.getElementById('google-auto-backup-label');
  const toggleHint = document.getElementById('google-auto-backup-hint');
  const restoreBtn = document.getElementById('btn-google-restore');

  const isConnecting = st.auth_state === 'connecting';
  const isConnected = Boolean(st.connected);
  const autoOn = st.auto_backup !== false;
  const syncSt = st.sync_status || (isConnected ? 'synced' : 'not_connected');
  const isOffline = isConnected && syncSt === 'offline';
  const isMismatch = isConnected && (syncSt === 'account_mismatch' || Boolean(st.account_mismatch));
  const isCloudFound = isConnected && (syncSt === 'cloud_found' || Boolean(st.cloud_backup_found) || isMismatch);
  const pendingChanges = Number(st.pending_changes || 0);
  const pendingBytes = Number(st.pending_bytes || 0);
  const histCount = Number(st.backup_history_count || 0);

  // Minimal states: hide everything below the account row before sign-in
  if (panel) panel.classList.toggle('hidden', !isConnected);
  if (btnLogout) btnLogout.classList.toggle('hidden', !isConnected);
  if (btnCancel) btnCancel.classList.toggle('hidden', isConnected || !isConnecting);

  if (btnLogin) {
    btnLogin.classList.toggle('hidden', isConnected);
    btnLogin.disabled = !st.has_client_secret;
    if (btnLoginLbl) {
      btnLoginLbl.textContent = isConnecting ? 'Sign in Again' : 'Sign in with Google';
    }
  }

  // Backup Now shows ONLY when signed in AND Auto Backup is OFF
  // (or Retry Now when Offline with pending changes; hidden on mismatch since banner has Overwrite Cloud)
  if (btnBackup) {
    const showManual = isConnected && !isMismatch && (!autoOn || isCloudFound);
    const showRetry = isConnected && !isMismatch && isOffline && autoOn;
    btnBackup.classList.toggle('hidden', !(showManual || showRetry));
    if (btnBackupIcon) btnBackupIcon.textContent = showRetry ? 'refresh' : 'cloud_upload';
    if (btnBackupLbl) btnBackupLbl.textContent = showRetry ? 'Retry Now' : 'Backup Now';
  }

  if (titleEl) {
    if (isConnected) {
      titleEl.textContent = st.email || 'Google Account Connected';
    } else if (isConnecting) {
      titleEl.textContent = 'Finish sign-in in Chrome';
    } else {
      titleEl.textContent = 'Not Connected';
    }
  }
  if (subEl) {
    if (isConnected) {
      subEl.textContent = 'Connected to Google';
      subEl.classList.remove('hidden');
    } else if (!st.has_client_secret) {
      subEl.textContent = 'Missing data/client_secret.json file.';
      subEl.classList.remove('hidden');
    } else {
      subEl.textContent = '';
      subEl.classList.add('hidden');
    }
  }

  if (authErrBox && authErrTxt) {
    if (!isConnected && st.auth_error) {
      authErrTxt.textContent = st.auth_error;
      authErrBox.classList.remove('hidden');
    } else {
      authErrBox.classList.add('hidden');
    }
  }

  // Status badge pill
  if (badge) {
    let cls = 'bg-slate-100 text-slate-600 border-slate-200';
    let icon = 'cloud_off';
    let label = 'Not Connected';
    if (!isConnected && isConnecting) {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
      icon = 'open_in_new';
      label = 'Waiting in Chrome';
    } else if (isMismatch) {
      cls = 'bg-rose-50 text-rose-700 border-rose-200';
      icon = 'warning';
      label = 'Different Account';
    } else if (isCloudFound) {
      cls = 'bg-blue-50 text-blue-700 border-blue-200';
      icon = 'cloud_download';
      label = 'Cloud Data Found';
    } else if (isOffline) {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
      icon = 'wifi_off';
      label = 'Offline · Paused';
    } else if (syncSt === 'syncing') {
      cls = 'bg-blue-50 text-blue-700 border-blue-200';
      icon = 'cloud_sync';
      label = 'Syncing...';
    } else if (syncSt === 'error') {
      cls = 'bg-rose-50 text-rose-700 border-rose-200';
      icon = 'warning';
      label = 'Sync Error';
    } else if (syncSt === 'pending' && autoOn) {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
      icon = 'cloud_upload';
      label = 'Backup Queued';
    } else if (isConnected && !autoOn) {
      cls = 'bg-slate-100 text-slate-700 border-slate-200';
      icon = 'pause_circle';
      label = 'Auto Backup Off';
    } else if (isConnected && syncSt === 'synced') {
      cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      icon = 'cloud_done';
      label = 'Synced';
    }
    badge.className = `px-2.5 py-0.5 rounded-full text-[11px] font-headline font-semibold border inline-flex items-center gap-1 ${cls}`;
    badge.innerHTML = `<span class="material-symbols-outlined text-[13px]">${icon}</span><span>${label}</span>`;
  }

  // Connected-only Option B split cards & bottom controls
  if (isConnected) {
    // Different Account / New PC Cloud Found Banner
    const cloudBannerIcon = document.getElementById('google-cloud-found-icon');
    const cloudBannerTitle = document.getElementById('google-cloud-found-title');
    const overwriteBtn = document.getElementById('btn-google-overwrite-banner');
    if (cloudBanner && cloudBannerTxt) {
      cloudBanner.classList.toggle('hidden', !isCloudFound);
      if (isCloudFound) {
        const cSize = _formatBytes(st.cloud_file_size || st.last_backup_size);
        const cTime = st.cloud_modified_at ? ` · ${st.cloud_modified_at}` : '';
        if (isMismatch) {
          cloudBanner.className = 'p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
          if (cloudBannerIcon) {
            cloudBannerIcon.textContent = 'warning';
            cloudBannerIcon.className = 'material-symbols-outlined text-rose-600 text-[20px] shrink-0 mt-0.5';
          }
          if (cloudBannerTitle) cloudBannerTitle.textContent = 'Different Google account! Auto backup is paused.';
          const prevOwner = st.last_backup_email || 'another account';
          cloudBannerTxt.textContent = `This PC last backed up to ${prevOwner}. ${st.email || 'This account'} already has ${cSize} in Drive${cTime}. Nothing was overwritten.`;
        } else {
          cloudBanner.className = 'p-3.5 rounded-xl bg-blue-50 border border-blue-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3';
          if (cloudBannerIcon) {
            cloudBannerIcon.textContent = 'cloud_download';
            cloudBannerIcon.className = 'material-symbols-outlined text-blue-600 text-[20px] shrink-0 mt-0.5';
          }
          if (cloudBannerTitle) cloudBannerTitle.textContent = 'Backup found in your Google Drive';
          cloudBannerTxt.textContent = `${cSize} saved in Drive${cTime}. Restore it to set up this PC?`;
        }
        if (overwriteBtn) overwriteBtn.classList.toggle('hidden', !isMismatch);
      }
    }

    const pendingText = pendingChanges > 0
      ? `${pendingChanges} change${pendingChanges === 1 ? '' : 's'} left${pendingBytes > 0 ? ` (+${_formatBytes(pendingBytes)})` : ''}`
      : 'Waiting for internet';

    if (errBox && errTxt) {
      const showWarn = isOffline || Boolean(st.sync_error);
      errBox.classList.toggle('hidden', !showWarn);
      if (showWarn) {
        errTxt.textContent = isOffline
          ? 'No internet. Data is safe on this PC and saves automatically when online.'
          : st.sync_error;
      }
    }
    if (offlinePill) {
      offlinePill.classList.toggle('hidden', !isOffline);
      if (isOffline) offlinePill.textContent = pendingText;
    }

    // Left Card: Gmail
    if (mailTag) {
      mailTag.textContent = isOffline ? 'No Internet' : 'Gmail Ready';
      mailTag.className = isOffline
        ? 'text-[11px] font-headline font-semibold text-amber-700'
        : 'text-[11px] font-headline font-semibold text-emerald-700';
    }
    if (mailMode) mailMode.textContent = 'Gmail (Google Login)';
    if (mailNote) {
      mailNote.textContent = isOffline
        ? 'Connect internet to send PDF bills.'
        : 'PDF bills send from your Gmail. No App Password needed.';
    }

    // Right Card: Drive Cloud Backup
    const displaySize = st.cloud_file_size || st.last_backup_size || 0;
    if (cloudSizeEl) cloudSizeEl.textContent = _formatBytes(displaySize);
    if (lastEl) {
      lastEl.textContent = st.last_backup_at || (st.cloud_modified_at || 'Never');
    }
    if (rowsEl) {
      const rows = st.last_backup_rows || st.local_rows || 0;
      const tbls = st.last_backup_tables || st.local_tables || 12;
      rowsEl.textContent = `${rows} rows · ${tbls} tables`;
    }

    const folderCapEl = document.getElementById('google-folder-caption');
    if (folderCapEl) {
      folderCapEl.textContent = histCount > 0
        ? `Bill Pay Backups (${histCount} kept)`
        : 'Bill Pay Backups';
    }

    if (barEl && barCapEl) {
      if (isMismatch) {
        barEl.style.width = '100%';
        barEl.className = 'h-full rounded-full bg-rose-500 transition-all duration-300';
        barCapEl.textContent = 'Paused · Pick action';
      } else if (isOffline) {
        barEl.style.width = '72%';
        barEl.className = 'h-full rounded-full bg-amber-500 transition-all duration-300';
        barCapEl.textContent = pendingText;
      } else if (syncSt === 'syncing') {
        barEl.style.width = '60%';
        barEl.className = 'h-full rounded-full bg-blue-500 transition-all duration-300';
        barCapEl.textContent = 'Uploading...';
      } else if (isCloudFound) {
        barEl.style.width = '100%';
        barEl.className = 'h-full rounded-full bg-blue-500 transition-all duration-300';
        barCapEl.textContent = 'Ready to restore';
      } else if (!autoOn) {
        barEl.style.width = pendingChanges > 0 ? '80%' : '100%';
        barEl.className = pendingChanges > 0
          ? 'h-full rounded-full bg-amber-500 transition-all duration-300'
          : 'h-full rounded-full bg-slate-400 transition-all duration-300';
        barCapEl.textContent = pendingChanges > 0 ? pendingText : 'Manual only';
      } else {
        barEl.style.width = pendingChanges > 0 ? '85%' : '100%';
        barEl.className = 'h-full rounded-full bg-emerald-500 transition-all duration-300';
        barCapEl.textContent = pendingChanges > 0 ? 'Saving soon...' : 'All data saved in Drive';
      }
    }

    if (pendRow && pendSum) {
      const showPend = (isOffline || (!autoOn && pendingChanges > 0)) && pendingChanges > 0;
      pendRow.classList.toggle('hidden', !showPend);
      if (showPend) pendSum.textContent = pendingText;
    }

    // Bottom Bar: Auto Backup ON/OFF Toggle
    if (toggleBtn) {
      toggleBtn.setAttribute('aria-checked', autoOn ? 'true' : 'false');
      toggleBtn.className = `relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer focus:outline-none ${autoOn ? 'bg-emerald-500' : 'bg-slate-300'}`;
    }
    if (toggleThumb) {
      toggleThumb.style.transform = autoOn ? 'translateX(22px)' : 'translateX(2px)';
    }
    if (toggleLbl) {
      toggleLbl.textContent = autoOn ? 'ON' : 'OFF';
      toggleLbl.className = autoOn ? 'text-emerald-700' : 'text-slate-500';
    }
    if (toggleHint) {
      toggleHint.textContent = autoOn
        ? 'Every new bill, edit, or delete saves to Drive when online.'
        : 'Paused. Click Backup Now whenever you want to save.';
    }
    if (restoreBtn) {
      restoreBtn.disabled = isOffline;
      restoreBtn.classList.toggle('opacity-50', isOffline);
      restoreBtn.classList.toggle('cursor-not-allowed', isOffline);
      restoreBtn.title = isOffline ? 'Needs internet to restore from Drive' : 'Restore saved data from Google Drive';
    }
  }

  if (typeof translateDOMSubtree === 'function') {
    const lang = (typeof window.safeStorageGet === 'function' ? window.safeStorageGet('app_language', 'en') : 'en') || 'en';
    const cardRoot = document.getElementById('google-sync-status-badge')?.closest('.rounded-2xl');
    if (cardRoot && lang !== 'en') {
      const walker = document.createTreeWalker(cardRoot, NodeFilter.SHOW_TEXT, null);
      let tn;
      while ((tn = walker.nextNode())) {
        if (tn.__i18nOrig !== undefined && tn.nodeValue !== tn.__i18nLastTranslated) {
          delete tn.__i18nOrig;
          delete tn.__i18nLastTranslated;
        }
      }
      translateDOMSubtree(cardRoot, lang);
    }
  }

  _stopGooglePolling();
  if (isConnecting || (isConnected && (syncSt === 'syncing' || (autoOn && syncSt === 'pending')))) {
    _googlePollTimer = setTimeout(loadGoogleStatus, 2000);
  }
}

async function loadGoogleStatus() {
  try {
    const res = await fetch('/api/google/status');
    if (!res.ok) return;
    _renderGoogleStatus(await res.json());
  } catch (err) {
    console.error('Could not load Google status:', err);
  }
}

async function startGoogleSignIn() {
  try {
    const res = await fetch('/api/google/login', { method: 'POST' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Could not start Google sign-in');
    showToast(data.message || 'Opening Chrome for Google sign-in...');
    _renderGoogleStatus(data.status);
  } catch (err) {
    showToast(err.message || 'Google sign-in failed', 'error');
  }
}

async function cancelGoogleSignIn() {
  try {
    const res = await fetch('/api/google/cancel', { method: 'POST' });
    const data = await res.json();
    if (data.status) _renderGoogleStatus(data.status);
    showToast('Sign-in cancelled.');
  } catch (err) {
    showToast('Could not cancel sign-in', 'error');
  }
}

async function toggleGoogleAutoBackup() {
  const nextVal = !(_lastGoogleStatus && _lastGoogleStatus.auto_backup !== false);
  try {
    const res = await fetch('/api/google/auto-backup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: nextVal }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || 'Could not update auto backup');
    _renderGoogleStatus(data.status);
    showToast(data.message || (nextVal ? 'Auto backup ON' : 'Auto backup OFF'));
  } catch (err) {
    showToast(err.message || 'Could not toggle auto backup', 'error');
  }
}

async function triggerGoogleBackupNow() {
  const st = _lastGoogleStatus || {};
  if (st.account_mismatch) {
    const cSize = _formatBytes(st.cloud_file_size || st.last_backup_size || 0);
    const ok = await showConfirmModal({
      title: 'Overwrite Cloud Backup?',
      badge: `${cSize} in Drive`,
      message: `This replaces ${st.email || 'this account'}'s cloud backup with this PC's data. We save the old cloud copy into history (keeps last 3 copies) first.`,
      confirmLabel: 'Overwrite Cloud',
      confirmIcon: 'cloud_upload',
      tone: 'red',
    });
    if (!ok) return;
  }

  const btn = document.getElementById('btn-google-backup');
  const owBtn = document.getElementById('btn-google-overwrite-banner');
  if (btn) btn.disabled = true;
  if (owBtn) owBtn.disabled = true;
  try {
    const res = await fetch('/api/google/backup-now', { method: 'POST' });
    const data = await res.json();
    _renderGoogleStatus(data.status);
    if (!res.ok) {
      showToast(data.message || 'Backup paused or failed', 'error');
      return;
    }
    showToast(data.message || 'Backed up to Google Drive!');
  } catch (err) {
    showToast('Could not reach server for backup', 'error');
  } finally {
    if (btn) btn.disabled = false;
    if (owBtn) owBtn.disabled = false;
  }
}

async function confirmRestoreFromCloud(isNewPcBanner) {
  const st = _lastGoogleStatus || {};
  const sizeLabel = _formatBytes(st.cloud_file_size || st.last_backup_size || 0);
  const ok = await showConfirmModal({
    title: isNewPcBanner ? 'Restore to This PC?' : 'Restore from Cloud?',
    badge: `${sizeLabel} in Drive`,
    message: 'We will save a safety copy of your local data first. Then your cloud backup from Google Drive replaces the data on this PC.',
    confirmLabel: 'Restore Data',
    confirmIcon: 'cloud_download',
    tone: 'red',
  });
  if (!ok) return;

  const btn = document.getElementById('btn-google-restore');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/google/restore', { method: 'POST' });
    const data = await res.json();
    if (data.status) _renderGoogleStatus(data.status);
    if (!res.ok) throw new Error(data.message || 'Restore failed');
    showToast(data.message || 'Cloud data restored!');
    setTimeout(() => window.location.reload(), 900);
  } catch (err) {
    showToast(err.message || 'Could not restore from Cloud', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function disconnectGoogleAccount() {
  try {
    const ok = await showConfirmModal({
      title: 'Sign out from Google?',
      message: 'This stops Gmail sending and Drive backups on this PC. Your Google Drive backups stay safe.',
      confirmLabel: 'Sign out',
      confirmIcon: 'logout',
      tone: 'red',
    });
    if (!ok) return;
    const res = await fetch('/api/google/logout', { method: 'POST' });
    const data = await res.json();
    _renderGoogleStatus(data.status);
    showToast(data.message || 'Signed out from Google.');
  } catch (err) {
    showToast('Error signing out', 'error');
  }
}
