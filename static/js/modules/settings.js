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

function applyShopSettingsToUI() {
  const s = state.settings;
  if (!s) return;

  // 1. Sidebar Brand Details (skip redundant DOM replacement if already rendered for same shop name)
  const sideName = document.getElementById('sidebar-shop-name');
  const resolvedShopName = s.shop_name || 'Sri Sakthi Xerox';
  if (sideName && sideName.dataset.renderedShop !== resolvedShopName) {
    sideName.dataset.renderedShop = resolvedShopName;
    sideName.innerHTML = `<img src="/static/img/sri_sakthi_logo.png" alt="${escapeHtml(resolvedShopName)}" class="h-28 w-auto max-w-full object-contain drop-shadow-xs select-none" />`;
  }

  // 2. Billing Modal Receipt Preview Header (Render uploaded brand logo design)
  const prevLogo = document.getElementById('preview-shop-logo');
  const prevName = document.getElementById('preview-shop-name');
  const prevAddr = document.getElementById('preview-shop-address');
  const prevPhone = document.getElementById('preview-shop-phone');
  if (prevLogo) {
    prevLogo.src = '/static/img/sri_sakthi_logo.png';
  }
  if (prevName) {
    prevName.classList.add('hidden');
  }
  if (prevAddr && s.address) prevAddr.textContent = s.address;
  if (prevPhone && s.phone) {
    prevPhone.textContent = `Ph: ${s.phone}${s.gst_number ? ' | GST: ' + s.gst_number : ''}`;
  }

  // 3. Sync Terminal ID & Printer Model on Admin card & page badge
  const navAdminLabel = document.querySelector('#nav-admin p.font-semibold');
  if (navAdminLabel && s.terminal_id) navAdminLabel.textContent = s.terminal_id;
  const adminTitle = document.getElementById('admin-page-title');
  if (adminTitle && s.terminal_id) adminTitle.textContent = s.terminal_id;
  const adminBadge = document.getElementById('admin-terminal-badge');
  if (adminBadge && s.printer_model) adminBadge.textContent = `v2.4.0 • ${s.printer_model}`;
  if (state.currentPage === 'admin' && s.terminal_id) {
    const headerTitle = document.getElementById('header-title');
    if (headerTitle) headerTitle.textContent = s.terminal_id;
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
