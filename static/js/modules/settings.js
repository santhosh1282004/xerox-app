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
            ${resolvedTagline ? `<div class="text-[10.5px] font-body text-slate-500 mt-0.5 truncate" title="${escapeHtml(resolvedTagline)}">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    } else {
      sideName.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-2 py-1 px-2 relative z-10 w-full">
          <div class="brand-monogram">${escapeHtml(_getShopInitials(resolvedShopName))}</div>
          <div class="min-w-0 w-full">
            <div class="font-headline font-extrabold text-[15px] text-slate-900 leading-tight break-words">${escapeHtml(resolvedShopName)}</div>
            ${resolvedTagline ? `<div class="text-[10.5px] font-body text-slate-500 mt-0.5 truncate" title="${escapeHtml(resolvedTagline)}">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    }
  }

  // 2. Admin Terminal Company Logo Upload Card Preview
  const adminPrev = document.getElementById('admin-logo-preview-wrap');
  const adminBadge = document.getElementById('admin-logo-status-badge');
  const adminViewLink = document.getElementById('admin-logo-view-link');
  const adminRemoveBtn = document.getElementById('admin-logo-remove-btn');
  const adminUploadLabel = document.getElementById('admin-logo-upload-label');
  if (adminPrev) {
    if (hasLogo) {
      adminPrev.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-1 w-full h-full px-1">
          <img src="${escapeHtml(logoUrl)}" alt="${escapeHtml(resolvedShopName)}" class="max-h-12 w-auto max-w-full object-contain" />
          <div class="w-full min-w-0 leading-tight">
            <div class="text-[10.5px] font-headline font-bold text-slate-900 truncate">${escapeHtml(resolvedShopName)}</div>
            ${resolvedTagline ? `<div class="text-[9.5px] font-body text-slate-500 truncate">${escapeHtml(resolvedTagline)}</div>` : ''}
          </div>
        </div>
      `;
    } else {
      adminPrev.innerHTML = `
        <div class="flex flex-col items-center justify-center text-center gap-1 px-1">
          <div class="w-8 h-8 rounded-lg bg-indigo-700 text-white text-[12px] font-headline font-extrabold flex items-center justify-center">${escapeHtml(_getShopInitials(resolvedShopName))}</div>
          <span class="text-[11px] font-headline font-bold text-slate-800 leading-tight line-clamp-1">${escapeHtml(resolvedShopName)}</span>
          ${resolvedTagline ? `<span class="text-[9.5px] font-body text-slate-500 truncate max-w-full">${escapeHtml(resolvedTagline)}</span>` : ''}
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
  if (adminViewLink) {
    adminViewLink.classList.toggle('hidden', !hasLogo);
    if (hasLogo) adminViewLink.href = logoUrl;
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

  // 5. Sync Terminal ID & Printer Model on Admin card & page badge
  const navAdminLabel = document.querySelector('#nav-admin p.font-semibold');
  if (navAdminLabel && s.terminal_id) navAdminLabel.textContent = s.terminal_id;
  const adminTitle = document.getElementById('admin-page-title');
  if (adminTitle && s.terminal_id) adminTitle.textContent = s.terminal_id;
  const adminTermBadge = document.getElementById('admin-terminal-badge');
  if (adminTermBadge && s.printer_model) adminTermBadge.textContent = `v2.4.0 • ${s.printer_model}`;
  if (state.currentPage === 'admin' && s.terminal_id) {
    const headerTitle = document.getElementById('header-title');
    if (headerTitle) headerTitle.textContent = s.terminal_id;
  }
}

function triggerLogoUpload() {
  const input = document.getElementById('admin-logo-file-input');
  if (input) {
    input.value = '';
    input.click();
  }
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
      const printerEl = document.getElementById('page-set-printer-model');
      const termEl = document.getElementById('page-set-terminal-id');
      const titleEl = document.getElementById('admin-page-title');
      const badgeEl = document.getElementById('admin-terminal-badge');

      if (nameEl) nameEl.value = s.shop_name || '';
      if (tagEl) tagEl.value = s.tagline || '';
      if (addrEl) addrEl.value = s.address || '';
      if (phoneEl) phoneEl.value = s.phone || '';
      if (prefixEl) prefixEl.value = s.bill_prefix || 'BL';
      if (gstEl) gstEl.value = s.gst_number || '';
      if (printerEl) printerEl.value = s.printer_model || 'PrimeLink C9070';
      if (termEl) termEl.value = s.terminal_id || 'Admin Terminal #04';
      if (titleEl && s.terminal_id) titleEl.textContent = s.terminal_id;
      if (badgeEl && s.printer_model) badgeEl.textContent = `v2.4.0 • ${s.printer_model}`;
      if (state.currentPage === 'admin' && s.terminal_id) {
        const headerTitle = document.getElementById('header-title');
        if (headerTitle) headerTitle.textContent = s.terminal_id;
      }
    }
  } catch (err) {
    console.error("Could not load settings:", err);
  }
  updateThemeUI();
  updateFontFamilyUI();
  updateFontScaleUI();
  updateTextSpacingUI();
  updateAccentColorUI();
  updateContrastLevelUI();
  updateLanguageUI();
  loadMailSettings();
  loadGoogleStatus();
}

async function loadMailSettings() {
  try {
    const res = await fetch('/api/settings/mail');
    if (!res.ok) return;
    const s = await res.json();
    const emailEl = document.getElementById('page-set-mail-email');
    const pwdEl = document.getElementById('page-set-mail-password');
    const hostEl = document.getElementById('page-set-smtp-host');
    const portEl = document.getElementById('page-set-smtp-port');
    const badgeEl = document.getElementById('mail-env-status-badge');
    const hintEl = document.getElementById('page-set-mail-pwd-hint');

    if (emailEl) emailEl.value = s.mail_email || '';
    if (hostEl) hostEl.value = s.smtp_host || 'smtp.gmail.com';
    if (portEl) portEl.value = s.smtp_port || 587;
    if (pwdEl) {
      pwdEl.value = '';
      pwdEl.placeholder = s.has_password ? '•••••••• (Saved in .env — leave blank to keep)' : 'Enter mail password or App Password';
    }
    if (hintEl) {
      hintEl.textContent = s.has_password
        ? 'Password is saved in .env (MAIL_PASSWORD). Enter a new value only if changing it.'
        : 'Saved securely in .env as MAIL_PASSWORD';
    }
    if (badgeEl) {
      if (s.mail_email && s.has_password) {
        badgeEl.textContent = 'Configured in .env';
        badgeEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-headline font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
      } else {
        badgeEl.textContent = 'Not Configured';
        badgeEl.className = 'px-2.5 py-0.5 rounded-full text-[11px] font-headline font-semibold bg-amber-50 text-amber-700 border border-amber-200';
      }
    }
  } catch (err) {
    console.error("Could not load mail settings:", err);
  }
}

function toggleMailPasswordVisibility() {
  const pwdEl = document.getElementById('page-set-mail-password');
  const iconEl = document.getElementById('mail-pwd-eye-icon');
  if (!pwdEl) return;
  if (pwdEl.type === 'password') {
    pwdEl.type = 'text';
    if (iconEl) iconEl.textContent = 'visibility_off';
  } else {
    pwdEl.type = 'password';
    if (iconEl) iconEl.textContent = 'visibility';
  }
}

async function handleMailSettingsSubmit(e) {
  e.preventDefault();
  const mailEmail = document.getElementById('page-set-mail-email')?.value.trim() || '';
  const mailPassword = document.getElementById('page-set-mail-password')?.value || '';
  const smtpHost = document.getElementById('page-set-smtp-host')?.value.trim() || 'smtp.gmail.com';
  const smtpPort = parseInt(document.getElementById('page-set-smtp-port')?.value) || 587;

  const btn = document.getElementById('btn-save-mail-settings');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-[18px] animate-spin">progress_activity</span><span>Saving to .env...</span>`;
  }

  try {
    const res = await fetch('/api/settings/mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mail_email: mailEmail,
        mail_password: mailPassword,
        smtp_host: smtpHost,
        smtp_port: smtpPort
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Failed to save mail credentials");
    showToast("Mail ID & password saved to .env!");
    await loadMailSettings();
  } catch (err) {
    showToast(err.message || "Error saving mail settings", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

async function handleSettingsPageSubmit(e) {
  e.preventDefault();
  const payload = {
    shop_name: document.getElementById('page-set-shop-name')?.value.trim() || '',
    tagline: document.getElementById('page-set-shop-tagline')?.value.trim() || '',
    address: document.getElementById('page-set-shop-addr')?.value.trim() || '',
    phone: document.getElementById('page-set-shop-phone')?.value.trim() || '',
    bill_prefix: document.getElementById('page-set-bill-prefix')?.value.trim() || 'BL',
    gst_number: document.getElementById('page-set-gst-number')?.value.trim() || '',
    printer_model: document.getElementById('page-set-printer-model')?.value.trim() || 'PrimeLink C9070',
    terminal_id: document.getElementById('page-set-terminal-id')?.value.trim() || 'Admin Terminal #04'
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
    const xeroxEl = document.getElementById('set-xerox-rate');
    const bindEl = document.getElementById('set-binding-rate');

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
// GOOGLE OAUTH LOGIN, GMAIL & AUTO DRIVE BACKUP CONTROLLERS
// =========================================================================
let _googlePollTimer = null;

function _stopGooglePolling() {
  if (_googlePollTimer) {
    clearTimeout(_googlePollTimer);
    _googlePollTimer = null;
  }
}

function _renderGoogleStatus(st) {
  if (!st) return;
  const badge = document.getElementById('google-sync-status-badge');
  const titleEl = document.getElementById('google-account-title');
  const subEl = document.getElementById('google-account-subtitle');
  const mailMode = document.getElementById('google-mail-mode');
  const lastEl = document.getElementById('google-last-backup');
  const errBox = document.getElementById('google-sync-error-box');
  const errTxt = document.getElementById('google-sync-error-text');
  const btnLogin = document.getElementById('btn-google-login');
  const btnBackup = document.getElementById('btn-google-backup');
  const btnLogout = document.getElementById('btn-google-logout');

  const isConnecting = st.auth_state === 'connecting';
  const isConnected = Boolean(st.connected);

  if (btnLogin) {
    btnLogin.classList.toggle('hidden', isConnected);
    btnLogin.disabled = isConnecting || !st.has_client_secret;
    btnLogin.innerHTML = isConnecting
      ? '<span class="material-symbols-outlined text-[16px] text-blue-600 animate-spin">progress_activity</span><span>Waiting for Browser...</span>'
      : '<span class="material-symbols-outlined text-[16px] text-blue-600">login</span><span>Sign in with Google</span>';
  }
  if (btnBackup) btnBackup.classList.toggle('hidden', !isConnected);
  if (btnLogout) btnLogout.classList.toggle('hidden', !isConnected);

  if (titleEl) {
    titleEl.textContent = isConnected
      ? (st.email || 'Google Account Connected')
      : (isConnecting ? 'Finish sign-in in browser...' : 'Not Connected');
  }
  if (subEl) {
    if (isConnected) {
      subEl.textContent = 'Every add, edit, or delete updates Google Drive automatically when internet is on.';
    } else if (!st.has_client_secret) {
      subEl.textContent = 'Missing data/client_secret.json file. Add your Google OAuth Desktop JSON first.';
    } else {
      subEl.textContent = 'Sign in once to send PDF bills via Gmail and auto-back up all tables to Google Drive.';
    }
  }
  if (mailMode) {
    mailMode.textContent = isConnected ? `Gmail API (${st.email || 'Connected'})` : 'Fallback SMTP (.env)';
  }
  if (lastEl) {
    if (st.last_backup_at) {
      const kb = st.last_backup_size ? ` (${Math.max(1, Math.round(st.last_backup_size / 1024))} KB)` : '';
      lastEl.textContent = `${st.last_backup_at}${kb}`;
    } else {
      lastEl.textContent = 'Never';
    }
  }

  if (badge) {
    const syncSt = st.sync_status || 'not_connected';
    let cls = 'bg-slate-100 text-slate-600 border-slate-200';
    let icon = 'cloud_off';
    let label = 'Not Connected';
    if (isConnecting) {
      cls = 'bg-blue-50 text-blue-700 border-blue-200';
      icon = 'cloud_sync';
      label = 'Signing in...';
    } else if (syncSt === 'synced') {
      cls = 'bg-emerald-50 text-emerald-700 border-emerald-200';
      icon = 'cloud_done';
      label = 'Synced';
    } else if (syncSt === 'syncing') {
      cls = 'bg-blue-50 text-blue-700 border-blue-200';
      icon = 'cloud_sync';
      label = 'Syncing...';
    } else if (syncSt === 'pending') {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
      icon = 'cloud_upload';
      label = 'Backup Queued';
    } else if (syncSt === 'offline') {
      cls = 'bg-amber-50 text-amber-800 border-amber-200';
      icon = 'cloud_off';
      label = 'Waiting for Internet';
    } else if (syncSt === 'error') {
      cls = 'bg-rose-50 text-rose-700 border-rose-200';
      icon = 'warning';
      label = 'Sync Error';
    }
    badge.className = `px-2.5 py-0.5 rounded-full text-[11px] font-headline font-semibold border inline-flex items-center gap-1 ${cls}`;
    badge.innerHTML = `<span class="material-symbols-outlined text-[13px]">${icon}</span><span>${label}</span>`;
  }

  const msg = st.auth_error || st.sync_error || '';
  if (errBox && errTxt) {
    if (msg) {
      errTxt.textContent = msg;
      errBox.classList.remove('hidden');
    } else {
      errBox.classList.add('hidden');
    }
  }

  _stopGooglePolling();
  if (isConnecting || st.sync_status === 'syncing' || st.sync_status === 'pending') {
    _googlePollTimer = setTimeout(loadGoogleStatus, 2500);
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
    if (!res.ok) throw new Error(data.message || 'Could not start Google login');
    showToast(data.message || 'Opening Google sign-in...');
    _renderGoogleStatus(data.status);
  } catch (err) {
    showToast(err.message || 'Google sign-in failed', 'error');
  }
}

async function triggerGoogleBackupNow() {
  const btn = document.getElementById('btn-google-backup');
  if (btn) btn.disabled = true;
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
  }
}

async function disconnectGoogleAccount() {
  try {
    const ok = await showConfirmModal({
      title: 'Disconnect Google Account?',
      message: 'This stops Gmail sending and auto Google Drive backups on this PC. Your existing Drive backups stay safe.',
      confirmLabel: 'Disconnect',
      confirmIcon: 'logout',
      tone: 'red',
    });
    if (!ok) return;
    const res = await fetch('/api/google/logout', { method: 'POST' });
    const data = await res.json();
    _renderGoogleStatus(data.status);
    showToast(data.message || 'Google account disconnected');
  } catch (err) {
    showToast('Error disconnecting Google account', 'error');
  }
}
