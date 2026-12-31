/** Billing Modal, Line Items, Live Receipt Preview, Canvas PNG/PDF, and Email Delivery. */

// =========================================================================
// 4. BILLING & INVOICE GENERATOR LOGIC
// =========================================================================
async function fetchNextBillNumber() {
  try {
    const res = await fetch('/api/bills/next-number');
    if (res.ok) {
      const data = await res.json();
      const el = document.getElementById('bill-auto-num');
      const prevEl = document.getElementById('preview-bill-id');
      if (el) el.textContent = `Bill #${data.bill_number} (Auto-Generated)`;
      if (prevEl) prevEl.textContent = `INVOICE: ${data.bill_number}`;
    }
  } catch (e) {
    console.error("Could not fetch next bill number", e);
  }
}

// =========================================================================
// 5. BILLING & PRODUCT SELECTION ACTIONS
// =========================================================================
async function loadProductsForBilling() {
  try {
    const res = await fetch('/api/products');
    if (res.ok) {
      state.products = await res.json();
      renderProductsDropdown();
    }
  } catch (err) {
    console.error("Could not load products for billing", err);
  }
}

function renderProductsDropdown() {
  const select = document.getElementById('item-product-select');
  if (!select) return;
  const currentVal = select.value;
  const activeProducts = (state.products || []).filter(p => p.is_active !== false);
  select.innerHTML = '<option value="">-- Select Product / Service --</option>' +
    activeProducts.map(p => `
      <option value="${escapeHtml(p.product_code)}" data-name="${escapeHtml(p.name)}" data-rate="${Number(p.price)}">
        ${escapeHtml(p.name)} (₹${Number(p.price).toFixed(2)}) [${escapeHtml(p.product_code)}]
      </option>
    `).join('');
  if (currentVal && activeProducts.some(p => p.product_code === currentVal)) {
    select.value = currentVal;
  }
}

function onProductNameSelect(prodCode) {
  const statusEl = document.getElementById('item-sync-status');
  const idInput = document.getElementById('item-product-id');
  const rateInput = document.getElementById('item-rate');

  if (!prodCode) {
    if (idInput) idInput.value = '';
    if (rateInput) rateInput.value = '0.00';
    if (statusEl) statusEl.innerHTML = 'Select from dropdown or enter Product ID';
    calculateItemAmount();
    return;
  }

  const p = state.products.find(item => item.product_code.toUpperCase() === prodCode.toUpperCase());
  if (p) {
    if (idInput) idInput.value = p.product_code;
    if (rateInput) rateInput.value = p.price.toFixed(2);
    if (statusEl) statusEl.innerHTML = `<span class="text-emerald-600 font-semibold">✓ Selected: ${escapeHtml(p.name)} (₹${p.price.toFixed(2)})</span>`;
  }
  calculateItemAmount();
}

function onProductIdInput(val) {
  const clean = (val || '').trim().toUpperCase();
  const select = document.getElementById('item-product-select');
  const rateInput = document.getElementById('item-rate');
  const statusEl = document.getElementById('item-sync-status');

  if (!clean) {
    if (select) select.value = '';
    if (statusEl) statusEl.innerHTML = 'Select from dropdown or enter Product ID';
    calculateItemAmount();
    return;
  }

  const p = state.products.find(item => item.product_code.toUpperCase() === clean);
  if (p) {
    if (select) select.value = p.product_code;
    if (rateInput) rateInput.value = p.price.toFixed(2);
    if (statusEl) statusEl.innerHTML = `<span class="text-emerald-600 font-semibold">✓ Matched: ${escapeHtml(p.name)} (₹${p.price.toFixed(2)})</span>`;
  } else {
    if (select) select.value = '';
    if (statusEl) statusEl.innerHTML = `<span class="text-slate-400 font-mono">Custom / ID '${escapeHtml(clean)}'</span>`;
  }
  calculateItemAmount();
}

function calculateItemAmount() {
  const qty = parseFloat(document.getElementById('item-qty')?.value) || 1;
  const rate = parseFloat(document.getElementById('item-rate')?.value) || 0;
  const amount = Math.max(0, qty * rate);
  const amountDisplay = document.getElementById('item-amount-display');
  if (amountDisplay) amountDisplay.textContent = `₹${amount.toFixed(2)}`;
  return amount;
}

function renderBillItemsTable() {
  const tbody = document.getElementById('bill-items-list');
  if (!tbody) return;

  if (state.billItems.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="p-4 text-center text-slate-400 font-body text-[11px]">
          No items added yet. Select a product above and click "Add to Bill".
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = state.billItems.map((it, idx) => `
    <tr class="hover:bg-slate-50/70 transition-colors ${state.editingBillItemIndex === idx ? 'bg-indigo-50/60 ring-1 ring-indigo-300' : ''}">
      <td class="p-2 font-mono font-bold text-indigo-700 text-[11px]">
        <span class="px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-100">${escapeHtml(it.product_id || '—')}</span>
      </td>
      <td class="p-2 font-medium text-slate-900">${escapeHtml(it.name)}</td>
      <td class="p-2 text-center font-bold text-slate-700">${it.qty}</td>
      <td class="p-2 text-right font-mono">₹${it.rate.toFixed(2)}</td>
      <td class="p-2 text-right font-headline font-bold text-slate-900">₹${it.total.toFixed(2)}</td>
      <td class="p-2 text-center">
        <div class="inline-flex items-center gap-1">
          <button type="button" onclick="editBillItem(${idx})" class="p-1 text-slate-400 hover:text-indigo-600 rounded transition-colors" title="Edit line item">
            <span class="material-symbols-outlined text-[16px]">edit</span>
          </button>
          <button type="button" onclick="removeBillItem(${idx})" class="p-1 text-slate-400 hover:text-red-600 rounded transition-colors" title="Remove item">
            <span class="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      </td>
    </tr>
  `).join('');
}

function editBillItem(idx) {
  if (idx < 0 || idx >= state.billItems.length) return;
  state.editingBillItemIndex = idx;
  const it = state.billItems[idx];

  const select = document.getElementById('item-product-select');
  const idInput = document.getElementById('item-product-id');
  const qtyInput = document.getElementById('item-qty');
  const rateInput = document.getElementById('item-rate');
  const cancelBtn = document.getElementById('item-cancel-edit-btn');
  const addBtn = document.getElementById('item-add-btn');
  const addBtnIcon = document.getElementById('item-add-btn-icon');
  const addBtnText = document.getElementById('item-add-btn-text');

  if (idInput) idInput.value = it.product_id || '';
  if (select) {
    select.value = it.product_id || '';
  }
  if (qtyInput) qtyInput.value = it.qty;
  if (rateInput) rateInput.value = it.rate.toFixed(2);

  const statusEl = document.getElementById('item-sync-status');
  if (statusEl) statusEl.innerHTML = `<span class="text-amber-600 font-bold">Editing: ${escapeHtml(it.name)}</span>`;

  calculateItemAmount();

  if (cancelBtn) cancelBtn.classList.remove('hidden');
  if (addBtn) {
    addBtn.classList.remove('bg-indigo-700', 'hover:bg-indigo-800');
    addBtn.classList.add('bg-amber-600', 'hover:bg-amber-700');
  }
  if (addBtnIcon) addBtnIcon.textContent = 'check';
  if (addBtnText) addBtnText.textContent = 'Update Item';

  renderBillItemsTable();
}

function cancelEditBillItem() {
  state.editingBillItemIndex = null;
  const select = document.getElementById('item-product-select');
  const idInput = document.getElementById('item-product-id');
  const qtyInput = document.getElementById('item-qty');
  const rateInput = document.getElementById('item-rate');
  const cancelBtn = document.getElementById('item-cancel-edit-btn');
  const addBtn = document.getElementById('item-add-btn');
  const addBtnIcon = document.getElementById('item-add-btn-icon');
  const addBtnText = document.getElementById('item-add-btn-text');

  if (select) select.value = '';
  if (idInput) idInput.value = '';
  if (qtyInput) qtyInput.value = '1';
  if (rateInput) rateInput.value = '0.00';
  const statusEl = document.getElementById('item-sync-status');
  if (statusEl) statusEl.innerHTML = 'Select from dropdown or enter Product ID';

  calculateItemAmount();

  if (cancelBtn) cancelBtn.classList.add('hidden');
  if (addBtn) {
    addBtn.classList.remove('bg-amber-600', 'hover:bg-amber-700');
    addBtn.classList.add('bg-indigo-700', 'hover:bg-indigo-800');
  }
  if (addBtnIcon) addBtnIcon.textContent = 'add';
  if (addBtnText) addBtnText.textContent = 'Add to Bill';

  renderBillItemsTable();
}

function addBillItem() {
  const select = document.getElementById('item-product-select');
  const idInput = document.getElementById('item-product-id');
  const qtyInput = document.getElementById('item-qty');
  const rateInput = document.getElementById('item-rate');

  let prodId = (idInput?.value || '').trim().toUpperCase();
  let prodName = '';
  let rate = parseFloat(rateInput?.value) || 0;
  const qty = parseInt(qtyInput?.value) || 1;

  if (select && select.value) {
    const selectedOpt = select.options[select.selectedIndex];
    prodId = select.value;
    prodName = selectedOpt.getAttribute('data-name') || selectedOpt.text.split(' (')[0];
  } else if (prodId) {
    const p = state.products.find(item => item.product_code.toUpperCase() === prodId);
    if (p) {
      prodName = p.name;
      if (rate === 0) rate = p.price;
    } else {
      prodName = prodId;
    }
  }

  if (!prodName) {
    showToast("Please select a product from the dropdown or enter a Product ID", "error");
    return;
  }

  const total = qty * rate;

  if (state.editingBillItemIndex !== null && state.editingBillItemIndex !== undefined) {
    state.billItems[state.editingBillItemIndex] = {
      product_id: prodId,
      name: prodName,
      qty: qty,
      rate: rate,
      total: total
    };
    showToast(`Updated item: ${qty}x ${prodName} (₹${total.toFixed(2)})`);
    cancelEditBillItem();
  } else {
    // Check if product already exists in current invoice items
    const existingIndex = state.billItems.findIndex(it =>
      (prodId && it.product_id && it.product_id.toUpperCase() === prodId.toUpperCase()) ||
      (!prodId && it.name.trim().toLowerCase() === prodName.trim().toLowerCase())
    );

    if (existingIndex !== -1) {
      // Merge/update product count directly
      const existing = state.billItems[existingIndex];
      existing.qty += qty;
      if (rate > 0) existing.rate = rate;
      existing.total = existing.qty * existing.rate;
      showToast(`Updated ${prodName} count: ${existing.qty} units (₹${existing.total.toFixed(2)})`);
    } else {
      state.billItems.push({
        product_id: prodId,
        name: prodName,
        qty: qty,
        rate: rate,
        total: total
      });
      showToast(`Added ${qty}x ${prodName} (₹${total.toFixed(2)})`);
    }

    // Reset inputs
    if (select) select.value = '';
    if (idInput) idInput.value = '';
    if (qtyInput) qtyInput.value = '1';
    if (rateInput) rateInput.value = '0.00';
    const statusEl = document.getElementById('item-sync-status');
    if (statusEl) statusEl.innerHTML = 'Select from dropdown or enter Product ID';
    calculateItemAmount();
  }

  renderBillItemsTable();
  calculateBillTotals();
}

function removeBillItem(idx) {
  if (state.editingBillItemIndex === idx) {
    cancelEditBillItem();
  } else if (state.editingBillItemIndex !== null && state.editingBillItemIndex > idx) {
    state.editingBillItemIndex--;
  }
  state.billItems.splice(idx, 1);
  renderBillItemsTable();
  calculateBillTotals();
}

function calculateBillTotals() {
  let subtotal = 0;
  let totalUnits = 0;
  const previewBox = document.getElementById('preview-items-box');
  if (previewBox) previewBox.innerHTML = '';

  if (state.billItems.length === 0) {
    if (previewBox) {
      previewBox.innerHTML = '<div class="text-slate-400 py-3 text-center italic text-[10px]">No items added to invoice</div>';
    }
  } else {
    state.billItems.forEach(it => {
      subtotal += it.total;
      totalUnits += (parseInt(it.qty) || 0);
      if (previewBox) {
        const itemRow = document.createElement('div');
        itemRow.className = 'flex justify-between py-0.5 items-center';
        itemRow.innerHTML = `
          <div class="truncate max-w-[170px]">
            <span class="font-bold text-slate-900">${Number(it.qty)}x</span>
            <span>${escapeHtml(it.name)}</span>
            ${it.product_id ? `<span class="text-slate-400 font-mono text-[9px]">[${escapeHtml(it.product_id)}]</span>` : ''}
          </div>
          <span class="font-bold text-slate-900">₹${it.total.toFixed(2)}</span>
        `;
        previewBox.appendChild(itemRow);
      }
    });
  }

  const disc = parseFloat(document.getElementById('bill-discount')?.value) || 0;
  const extra = parseFloat(document.getElementById('bill-extra')?.value) || 0;
  const grand = Math.max(0, subtotal - disc + extra);

  const prevSub = document.getElementById('preview-subtotal');
  const prevDisc = document.getElementById('preview-disc');
  const prevExtra = document.getElementById('preview-extra');
  const prevGrand = document.getElementById('preview-grand');
  const badgeCount = document.getElementById('preview-items-count-badge');
  const totalUnitsEl = document.getElementById('preview-total-units');

  if (prevSub) prevSub.textContent = `₹${subtotal.toFixed(2)}`;
  if (prevDisc) prevDisc.textContent = `-₹${disc.toFixed(2)}`;
  if (prevExtra) prevExtra.textContent = `+₹${extra.toFixed(2)}`;
  if (prevGrand) prevGrand.textContent = `₹${grand.toFixed(2)}`;

  const itemCountText = `${state.billItems.length} item${state.billItems.length === 1 ? '' : 's'}`;
  if (badgeCount) badgeCount.textContent = itemCountText;
  if (totalUnitsEl) {
    totalUnitsEl.textContent = `${itemCountText} (${totalUnits} total unit${totalUnits === 1 ? '' : 's'})`;
  }

  updateBillPreview();
}

function updateBillPreview() {
  const name = document.getElementById('bill-cust-name')?.value.trim();
  const phone = document.getElementById('bill-cust-phone')?.value.trim();
  const payMethod = document.getElementById('bill-payment-method')?.value || 'UPI';

  const prevName = document.getElementById('preview-cust-name');
  const prevPhone = document.getElementById('preview-cust-phone');
  const prevPay = document.getElementById('preview-pay-badge');
  const prevDate = document.getElementById('preview-bill-date');

  if (prevName) prevName.textContent = name || 'Walk-in Customer';
  if (prevPhone) prevPhone.textContent = phone || '—';
  if (prevPay) prevPay.textContent = `PAID (${payMethod.toUpperCase()})`;
  if (prevDate) {
    const now = new Date();
    prevDate.textContent = `Date: Today ${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
  }

  // Ensure current shop settings are refreshed in receipt preview
  applyShopSettingsToUI();
}

async function generateAndSaveBill(openPrint = true) {
  if (state.billItems.length === 0) {
    showToast("Please add at least one line item to the bill", "error");
    return;
  }

  const custName = document.getElementById('bill-cust-name')?.value.trim() || 'Walk-in Customer';
  const custPhone = document.getElementById('bill-cust-phone')?.value.trim() || '';
  const custEmail = document.getElementById('bill-cust-email')?.value.trim() || '';
  const disc = parseFloat(document.getElementById('bill-discount')?.value) || 0;
  const extra = parseFloat(document.getElementById('bill-extra')?.value) || 0;
  const payMethod = document.getElementById('bill-payment-method')?.value || 'Cash';

  const billPayload = {
    customer_name: custName,
    customer_phone: custPhone,
    customer_email: custEmail,
    items: state.billItems,
    discount: disc,
    extra_charges: extra,
    payment_method: payMethod
  };

  try {
    const res = await fetch('/api/bills', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(billPayload)
    });
    if (!res.ok) throw new Error("Failed to save bill");
    const result = await res.json();

    showToast(`Bill #${result.bill_number} generated successfully (₹${result.total.toFixed(2)})!`);
    closeModal('modal-create-bill');

    // Reset bill items state and form for next invoice
    state.billItems = [];
    const custNameEl = document.getElementById('bill-cust-name');
    const custPhoneEl = document.getElementById('bill-cust-phone');
    const custEmailEl = document.getElementById('bill-cust-email');
    const discEl = document.getElementById('bill-discount');
    const extraEl = document.getElementById('bill-extra');
    if (custNameEl) custNameEl.value = '';
    if (custPhoneEl) custPhoneEl.value = '';
    if (custEmailEl) custEmailEl.value = '';
    if (discEl) discEl.value = '0';
    if (extraEl) extraEl.value = '0';
    renderBillItemsTable();
    calculateBillTotals();
    fetchNextBillNumber();

    // Immediately update UI metrics and income records table
    await Promise.all([
      loadTodaySummary(),
      loadIncomeRecords()
    ]);

    // Immediately show bill preview allowing user to choose Print or Cancel
    if (openPrint) {
      await viewPrintBill(result.bill_id, false);
    }
  } catch (err) {
    showToast("Error creating bill", "error");
  }
}

// Keep printBillReceipt as an alias for backwards compatibility
function printBillReceipt() {
  return generateAndSaveBill(true);
}

function _formatInrBill(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function _getBillPaymentMeta(bill) {
  const st = String(bill.payment_status || 'PAID').trim().toUpperCase();
  const method = String(bill.payment_method || 'Cash').trim();
  if (st === 'CANCELLED') {
    return { text: 'Status: CANCELLED', color: '#DC2626', isCancelled: true };
  }
  if (st === 'NOT PAID' || st === 'UNPAID' || st === 'PENDING') {
    return { text: 'Payment Pending', color: '#D97706', isCancelled: false };
  }
  return { text: `Paid by ${method}`, color: '#059669', isCancelled: false };
}

function _fitCanvasFont(ctx, fontSpecFn, maxPx, minPx, text, maxWidth) {
  let px = maxPx;
  while (px > minPx) {
    ctx.font = fontSpecFn(px);
    if (ctx.measureText(text).width <= maxWidth) return ctx.font;
    px -= 1;
  }
  return fontSpecFn(minPx);
}

async function viewPrintBill(billId, autoPrint = false) {
  try {
    const res = await fetch(`/api/bills/${billId}`);
    if (!res.ok) throw new Error("Bill not found");
    const bill = await res.json();

    const printableBox = document.getElementById('printable-receipt-content');
    if (!printableBox) return;

    const payMeta = _getBillPaymentMeta(bill);
    const totalStr = _formatInrBill(bill.total);
    const totalFontPx = totalStr.length > 16 ? '11px' : (totalStr.length > 12 ? '12px' : '13.5px');

    printableBox.innerHTML = `
      <div class="receipt-preview-paper" style="width: 100%; overflow: hidden;">
        <div class="receipt-dash-border" style="text-align: center; padding-bottom: 8px; margin-bottom: 8px;">
          ${bill.shop && bill.shop.has_logo && bill.shop.logo_url
            ? `<div style="display: flex; justify-content: center; align-items: center; margin-bottom: 6px;">
                <img src="${escapeHtml(bill.shop.logo_url)}" alt="${escapeHtml(bill.shop.name)}" style="height: 82px; max-width: 92%; object-fit: contain; display: block; margin: 0 auto;">
              </div>`
            : `<div style="font-size: 16px; font-weight: 800; letter-spacing: 0.3px; margin-bottom: 4px; word-break: break-word;">${escapeHtml((bill.shop && bill.shop.name) || 'Bill Pay')}</div>`
          }
          <div class="receipt-sub" style="font-size: 10px; word-break: break-word;">${escapeHtml(bill.shop.address)}</div>
          <div class="receipt-sub" style="font-size: 10px;">Ph: ${escapeHtml(bill.shop.phone)} ${bill.shop.gst_number ? `| GST: ${escapeHtml(bill.shop.gst_number)}` : ''}</div>
          <div style="font-size: 12px; font-weight: bold; margin-top: 4px; letter-spacing: 0.5px;">TAX INVOICE: ${escapeHtml(bill.bill_number)}</div>
          ${payMeta.isCancelled ? `<div style="display:inline-block;margin-top:6px;padding:2px 10px;border:1.5px solid #dc2626;border-radius:6px;color:#dc2626;font-size:10px;font-weight:800;letter-spacing:1px;">CANCELLED BILL</div>` : ''}
        </div>
        <div class="receipt-sub" style="display: flex; justify-content: space-between; gap: 8px; font-size: 10px; margin-bottom: 4px;">
          <span>Date: ${escapeHtml(bill.created_at)}</span>
          <span style="white-space: nowrap;">Ph: ${escapeHtml(bill.customer_phone || '—')}</span>
        </div>
        <div class="receipt-solid-divider" style="font-size: 11px; margin-bottom: 6px; font-weight: bold; padding-bottom: 4px; word-break: break-word; overflow-wrap: anywhere;">
          Customer: ${escapeHtml(bill.customer_name)}
        </div>
        <div style="margin-bottom: 8px;">
          <table style="width: 100%; table-layout: fixed; font-size: 10px; border-collapse: collapse;">
            <colgroup>
              <col style="width: 44%;">
              <col style="width: 10%;">
              <col style="width: 21%;">
              <col style="width: 25%;">
            </colgroup>
            <thead>
              <tr class="receipt-dash-border">
                <th style="text-align: left; padding: 2px 4px 2px 0;">Item</th>
                <th style="text-align: center; padding: 2px 2px;">Qty</th>
                <th style="text-align: right; padding: 2px 4px;">Rate</th>
                <th style="text-align: right; padding: 2px 0;">Total</th>
              </tr>
            </thead>
            <tbody>
              ${bill.items.map(it => {
                const rateStr = _formatInrBill(it.rate);
                const lineStr = _formatInrBill(it.line_total);
                const isHuge = rateStr.length > 11 || lineStr.length > 12;
                const itemLabel = `${it.product_code ? `<strong>[${escapeHtml(it.product_code)}]</strong> ` : ''}${escapeHtml(it.item_name)}`;
                if (isHuge) {
                  return `
                  <tr>
                    <td colspan="4" style="padding: 4px 0 6px; vertical-align: top;">
                      <div style="word-break: break-word; overflow-wrap: anywhere; margin-bottom: 2px;">${itemLabel}</div>
                      <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px; font-size: 9.5px; font-variant-numeric: tabular-nums;">
                        <span class="receipt-sub">${it.quantity} × ${rateStr}</span>
                        <strong style="white-space: nowrap;">${lineStr}</strong>
                      </div>
                    </td>
                  </tr>`;
                }
                return `
                <tr>
                  <td style="padding: 3px 4px 3px 0; word-break: break-word; overflow-wrap: anywhere; vertical-align: top;">${itemLabel}</td>
                  <td style="text-align: center; padding: 3px 2px; vertical-align: top;">${it.quantity}</td>
                  <td style="text-align: right; padding: 3px 4px; white-space: nowrap; font-variant-numeric: tabular-nums; vertical-align: top;">${rateStr}</td>
                  <td style="text-align: right; font-weight: bold; padding: 3px 0; white-space: nowrap; font-variant-numeric: tabular-nums; vertical-align: top;">${lineStr}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
        <div class="receipt-top-dash" style="padding-top: 6px; font-size: 11px;">
          <div style="display: flex; justify-content: space-between; gap: 10px;"><span>Subtotal:</span><span style="white-space: nowrap; font-variant-numeric: tabular-nums;">${_formatInrBill(bill.subtotal)}</span></div>
          ${bill.discount > 0 ? `<div style="display: flex; justify-content: space-between; gap: 10px;"><span>Discount:</span><span style="white-space: nowrap; font-variant-numeric: tabular-nums;">-${_formatInrBill(bill.discount)}</span></div>` : ''}
          ${bill.extra_charges > 0 ? `<div style="display: flex; justify-content: space-between; gap: 10px;"><span>Extra / GST:</span><span style="white-space: nowrap; font-variant-numeric: tabular-nums;">+${_formatInrBill(bill.extra_charges)}</span></div>` : ''}
          <div class="receipt-solid-top" style="display: flex; justify-content: space-between; align-items: baseline; gap: 10px; font-size: 13px; font-weight: bold; padding-top: 4px; margin-top: 4px;">
            <span style="flex-shrink: 0;">Grand Total:</span>
            <span style="font-size: ${totalFontPx}; white-space: nowrap; font-variant-numeric: tabular-nums; color: ${payMeta.isCancelled ? '#dc2626' : 'inherit'};">${totalStr}</span>
          </div>
        </div>
        <div class="receipt-soft-top-dash receipt-sub" style="text-align: center; margin-top: 12px; font-size: 10px; padding-top: 6px;">
          <div style="font-weight: 700; color: ${payMeta.color};">${payMeta.text}</div>
          <div style="font-weight: 600; margin-top: 2px;">Thank you for choosing ${escapeHtml(bill.shop.name || 'Bill Pay')}! Please visit again.</div>
        </div>
      </div>
    `;

    openModal('modal-print-bill');

    state.currentPreviewBill = bill;
    state.currentPreviewImageB64 = null;

    const emailInput = document.getElementById('bill-preview-send-email');
    if (emailInput) {
      emailInput.value = bill.customer_email || '';
    }

    const pipeStatus = document.getElementById('bill-image-pipeline-status');
    if (pipeStatus) {
      pipeStatus.textContent = 'Converting bill to image...';
      pipeStatus.className = 'text-[10px] font-mono text-indigo-600 font-semibold';
    }

    // Step 1: Convert bill into crisp PNG image in browser canvas
    renderBillToCanvasPng(bill).then((pngDataUrl) => {
      if (state.currentPreviewBill && state.currentPreviewBill.id === bill.id) {
        state.currentPreviewImageB64 = pngDataUrl;
        if (pipeStatus) {
          pipeStatus.textContent = 'Bill → Image (PNG) → PDF Ready';
          pipeStatus.className = 'text-[10px] font-mono text-emerald-600 font-semibold';
        }
      }
    }).catch(() => {
      if (pipeStatus) {
        pipeStatus.textContent = 'Server Image → PDF Ready';
        pipeStatus.className = 'text-[10px] font-mono text-emerald-600 font-semibold';
      }
    });

    if (autoPrint) {
      setTimeout(() => {
        window.print();
      }, 250);
    }
  } catch (err) {
    showToast("Error loading bill details", "error");
  }
}

function executePrintReceipt() {
  window.print();
}

function _wrapCanvasText(ctx, text, maxWidth) {
  const words = String(text || '').split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth) {
      if (line) {
        lines.push(line);
        line = '';
      }
      // Hard-break single overlong words with no spaces
      if (ctx.measureText(w).width > maxWidth) {
        let chunk = '';
        for (const ch of w) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        line = chunk;
      } else {
        line = w;
      }
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function renderBillToCanvasPng(bill) {
  return new Promise((resolve) => {
    const W = 760;
    const padX = 44;
    const innerW = W - 2 * padX;

    const drawReceipt = (logoImg) => {
      const tmpCanvas = document.createElement('canvas');
      const mCtx = tmpCanvas.getContext('2d');
      mCtx.font = '15px "Inter", system-ui, sans-serif';

      const shop = bill.shop || {};
      const addrLines = _wrapCanvasText(mCtx, shop.address || '', innerW - 40);

      mCtx.font = '16px "Inter", system-ui, sans-serif';
      const itemMaxW = Math.floor(innerW * 0.44);
      const wrappedItems = (bill.items || []).map(it => {
        const prefix = it.product_code ? `[${it.product_code}] ` : '';
        return {
          lines: _wrapCanvasText(mCtx, `${prefix}${it.item_name || 'Item'}`, itemMaxW),
          item: it
        };
      });

      mCtx.font = 'bold 15px "Inter", system-ui, sans-serif';
      const custRaw = `Customer: ${bill.customer_name || 'Walk-in Customer'}${bill.customer_email ? ` (${bill.customer_email})` : ''}`;
      const custLines = _wrapCanvasText(mCtx, custRaw, innerW);
      const payMeta = _getBillPaymentMeta(bill);

      let logoH = 0;
      let logoW = 0;
      if (logoImg && logoImg.naturalWidth > 0 && logoImg.naturalHeight > 0) {
        logoH = 110;
        logoW = Math.min(340, Math.round(logoImg.naturalWidth * (logoH / logoImg.naturalHeight)));
        logoH = Math.round(logoImg.naturalHeight * (logoW / logoImg.naturalWidth));
      }

      let totalH = 44 + (logoImg ? logoH + 14 : 34) + addrLines.length * 20 + 26 + 38 + (payMeta.isCancelled ? 36 : 0) + 20 + 24 + custLines.length * 22 + 12 + 18 + 30 + 16;
      wrappedItems.forEach(wi => { totalH += Math.max(1, wi.lines.length) * 24 + 8; });
      totalH += 22 + 24;
      if ((bill.discount || 0) > 0) totalH += 24;
      if ((bill.extra_charges || 0) > 0) totalH += 24;
      totalH += 56 + 22 + 24 + 44;

      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = totalH;
      const ctx = canvas.getContext('2d');

      // White crisp receipt background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, totalH);

      // Subtle card border
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 2;
      ctx.strokeRect(16, 16, W - 32, totalH - 32);

      let y = 40;
      if (logoImg) {
        ctx.drawImage(logoImg, Math.round((W - logoW) / 2), y, logoW, logoH);
        y += logoH + 14;
      } else {
        ctx.fillStyle = '#0F172A';
        ctx.font = 'bold 22px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(shop.name || 'Bill Pay', W / 2, y + 20);
        y += 34;
      }

      ctx.fillStyle = '#475569';
      ctx.font = '14px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'center';
      addrLines.forEach(line => {
        ctx.fillText(line, W / 2, y + 12);
        y += 20;
      });

      const contactParts = [];
      if (shop.phone) contactParts.push(`Ph: ${shop.phone}`);
      if (shop.gst_number) contactParts.push(`GST: ${shop.gst_number}`);
      if (contactParts.length) {
        ctx.fillText(contactParts.join('  |  '), W / 2, y + 12);
        y += 26;
      }

      ctx.fillStyle = '#312E81';
      ctx.font = 'bold 20px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(`TAX INVOICE: ${bill.bill_number || ''}`, W / 2, y + 18);
      y += 32;
      if (payMeta.isCancelled) {
        ctx.fillStyle = '#FEF2F2';
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 2;
        ctx.fillRect(W / 2 - 110, y, 220, 26);
        ctx.strokeRect(W / 2 - 110, y, 220, 26);
        ctx.fillStyle = '#DC2626';
        ctx.font = 'bold 14px "Plus Jakarta Sans", system-ui, sans-serif';
        ctx.fillText('CANCELLED BILL', W / 2, y + 18);
        y += 36;
      }

      // Dashed divider
      ctx.save();
      ctx.setLineDash([7, 5]);
      ctx.strokeStyle = '#64748B';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      ctx.restore();
      y += 20;

      ctx.font = '14px "Inter", system-ui, sans-serif';
      ctx.fillStyle = '#334155';
      ctx.textAlign = 'left';
      ctx.fillText(`Date: ${bill.created_at || ''}`, padX, y + 10);
      ctx.textAlign = 'right';
      ctx.fillText(`Ph: ${bill.customer_phone || '—'}`, W - padX, y + 10);
      y += 26;

      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 15px "Inter", system-ui, sans-serif';
      ctx.textAlign = 'left';
      custLines.forEach(cl => {
        ctx.fillText(cl, padX, y + 10);
        y += 22;
      });
      y += 6;

      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      y += 20;

      // Table Header
      const colItem = padX;
      const colQty = padX + Math.round(innerW * 0.50);
      const colRate = padX + Math.round(innerW * 0.72);
      const colTotal = W - padX;

      ctx.fillStyle = '#475569';
      ctx.font = 'bold 14px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('ITEM', colItem, y + 10);
      ctx.textAlign = 'center';
      ctx.fillText('QTY', colQty, y + 10);
      ctx.textAlign = 'right';
      ctx.fillText('RATE', colRate, y + 10);
      ctx.fillText('TOTAL', colTotal, y + 10);
      y += 22;

      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#64748B';
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      ctx.restore();
      y += 18;

      // Table Items (auto-shrink Rate/Total font so large amounts stay neat)
      wrappedItems.forEach(({ lines, item }) => {
        const rateStr = _formatInrBill(item.rate || 0);
        const totStr = _formatInrBill(item.line_total || 0);
        lines.forEach((line, idx) => {
          ctx.fillStyle = '#0F172A';
          ctx.font = '15px "Inter", system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(line, colItem, y + 10);
          if (idx === 0) {
            ctx.textAlign = 'center';
            ctx.fillText(String(item.quantity || 1), colQty, y + 10);
            ctx.textAlign = 'right';
            ctx.fillStyle = '#334155';
            ctx.font = _fitCanvasFont(ctx, px => `${px}px "Inter", system-ui, sans-serif`, 15, 10, rateStr, Math.floor(innerW * 0.21));
            ctx.fillText(rateStr, colRate, y + 10);
            ctx.fillStyle = '#0F172A';
            ctx.font = _fitCanvasFont(ctx, px => `bold ${px}px "Inter", system-ui, sans-serif`, 15, 10, totStr, Math.floor(innerW * 0.26));
            ctx.fillText(totStr, colTotal, y + 10);
          }
          y += 24;
        });
        y += 8;
      });

      y += 6;
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.strokeStyle = '#64748B';
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      ctx.restore();
      y += 20;

      // Totals (auto-fit font width so huge values never touch the label)
      const drawTotalRow = (label, valStr, color = '#0F172A') => {
        ctx.font = '15px "Inter", system-ui, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.textAlign = 'left';
        ctx.fillText(label, padX, y + 10);
        ctx.fillStyle = color;
        ctx.font = _fitCanvasFont(ctx, px => `bold ${px}px "Inter", system-ui, sans-serif`, 15, 10, valStr, Math.floor(innerW * 0.68));
        ctx.textAlign = 'right';
        ctx.fillText(valStr, colTotal, y + 10);
        y += 24;
      };

      drawTotalRow('Subtotal:', _formatInrBill(bill.subtotal || 0));
      if ((bill.discount || 0) > 0) drawTotalRow('Discount:', `-${_formatInrBill(bill.discount)}`, '#DC2626');
      if ((bill.extra_charges || 0) > 0) drawTotalRow('Extra / GST:', `+${_formatInrBill(bill.extra_charges)}`);

      y += 6;
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      y += 24;

      const grandStr = _formatInrBill(bill.total || 0);
      ctx.font = 'bold 21px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'left';
      ctx.fillText('Grand Total:', padX, y + 10);
      ctx.fillStyle = payMeta.isCancelled ? '#DC2626' : '#059669';
      ctx.font = _fitCanvasFont(ctx, px => `bold ${px}px "Plus Jakarta Sans", system-ui, sans-serif`, 21, 12, grandStr, Math.floor(innerW * 0.65));
      ctx.textAlign = 'right';
      ctx.fillText(grandStr, colTotal, y + 10);
      y += 32;

      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padX, y);
      ctx.lineTo(W - padX, y);
      ctx.stroke();
      ctx.restore();
      y += 20;

      ctx.textAlign = 'center';
      ctx.fillStyle = payMeta.color;
      ctx.font = 'bold 14px "Inter", system-ui, sans-serif';
      ctx.fillText(payMeta.text, W / 2, y + 10);
      y += 22;

      ctx.fillStyle = '#64748B';
      ctx.font = '13px "Inter", system-ui, sans-serif';
      ctx.fillText(`Thank you for choosing ${shop.name || 'Bill Pay'}! Please visit again.`, W / 2, y + 10);

      resolve(canvas.toDataURL('image/png'));
    };

    if (bill.shop && bill.shop.has_logo && bill.shop.logo_url) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => drawReceipt(img);
      img.onerror = () => drawReceipt(null);
      img.src = bill.shop.logo_url;
    } else {
      drawReceipt(null);
    }
  });
}

async function _getPreparedBillImageB64(bill) {
  if (state.currentPreviewImageB64) return state.currentPreviewImageB64;
  if (!bill) return null;
  const pngUrl = await renderBillToCanvasPng(bill);
  state.currentPreviewImageB64 = pngUrl;
  return pngUrl;
}

async function downloadBillImage() {
  const bill = state.currentPreviewBill;
  if (!bill) return showToast("No bill loaded to export", "error");
  try {
    const imgB64 = await _getPreparedBillImageB64(bill);
    const link = document.createElement('a');
    link.href = imgB64;
    link.download = `${bill.bill_number || 'invoice'}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    showToast(`Downloaded ${bill.bill_number}.png`);
  } catch (err) {
    showToast("Failed to download bill image", "error");
  }
}

async function downloadBillPdf() {
  const bill = state.currentPreviewBill;
  if (!bill) return showToast("No bill loaded to export", "error");
  const btn = document.getElementById('btn-download-bill-pdf');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-[17px] animate-spin">progress_activity</span><span>Converting...</span>`;
  }
  try {
    const imgB64 = await _getPreparedBillImageB64(bill);
    const res = await fetch(`/api/bills/${bill.id}/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_base64: imgB64 })
    });
    if (!res.ok) throw new Error("PDF conversion failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bill.bill_number || 'invoice'}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(`Bill image converted & downloaded as ${bill.bill_number}.pdf`);
  } catch (err) {
    showToast("Error generating bill PDF", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}

async function sendBillPdfViaEmail() {
  const bill = state.currentPreviewBill;
  if (!bill) return showToast("No bill loaded to email", "error");
  const emailInput = document.getElementById('bill-preview-send-email');
  const recipient = (emailInput?.value || '').trim();
  if (!recipient || !recipient.includes('@')) {
    showToast("Please enter a valid customer email address", "error");
    emailInput?.focus();
    return;
  }

  const btn = document.getElementById('btn-send-bill-email');
  const origHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="material-symbols-outlined text-[16px] animate-spin">progress_activity</span><span>Sending...</span>`;
  }

  try {
    const imgB64 = await _getPreparedBillImageB64(bill);
    const res = await fetch(`/api/bills/${bill.id}/send-email`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        recipient_email: recipient,
        image_base64: imgB64
      })
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Failed to send email");
    }
    showToast(`Invoice PDF emailed to ${recipient}!`);
  } catch (err) {
    showToast(err.message || "Error sending email. Check Settings (.env)", "error");
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = origHtml;
    }
  }
}
