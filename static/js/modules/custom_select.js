/**
 * Shared Custom Select Dropdown Enhancer (Zero-Build, Offline).
 *
 * Wraps native <select> elements with a theme-aware floating menu matching
 * the Income/Spending filter popovers while keeping the real <select> hidden
 * so existing value reads/writes, onchange handlers, form validation, and
 * MutationObserver updates from master.js / billing.js keep working seamlessly.
 */

(function () {
  const _instances = new Map();
  let _openSelect = null;
  let _menuEl = null;
  let _searchInput = null;
  let _optionsListEl = null;
  let _activeIndex = -1;
  let _visibleOptions = [];

  const PAY_META = {
    'Cash': { icon: 'payments', color: '#059669' },
    'UPI': { icon: 'qr_code_2', color: '#2563EB' },
    'Card': { icon: 'credit_card', color: '#7C3AED' },
    'NetBanking': { icon: 'account_balance', color: 'var(--brand-600, #4F46E5)' },
    'Bank IMPS': { icon: 'account_balance', color: 'var(--brand-600, #4F46E5)' },
    'Other': { icon: 'more_horiz', color: '#64748B' },
  };

  const STATUS_META = {
    'Paid': { dot: '#10B981', textClass: 'cs-status-paid' },
    'Not Paid': { dot: '#F59E0B', textClass: 'cs-status-unpaid' },
  };

  const MODE_META = {
    'daily': { icon: 'today', color: 'var(--brand-600, #4F46E5)' },
    'weekly': { icon: 'date_range', color: 'var(--brand-600, #4F46E5)' },
    'monthly': { icon: 'calendar_month', color: 'var(--brand-600, #4F46E5)' },
  };

  const _nativeValueDesc = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');

  function _esc(str) {
    if (typeof escapeHtml === 'function') return escapeHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _detectKind(select) {
    const id = select.id || '';
    if (id === 'item-product-select') return 'product';
    if (id === 'inc-form-status') return 'status';
    if (id.includes('pay')) return 'payment';
    if (id === 'trajectory-mode-select') return 'mode';
    if (id === 'spool-year-select') return 'year';
    if (id === 'setting-language-select') return 'language';
    if (select.hasAttribute('data-master-select')) return 'master';
    return 'default';
  }

  function _getVisualMeta(select, opt) {
    const kind = _detectKind(select);
    const val = opt ? opt.value : '';
    const rawText = opt ? (opt.textContent || '').trim() : '';
    const canTranslate = kind !== 'product' && kind !== 'master' && kind !== 'year' && kind !== 'language';
    const text = (canTranslate && rawText && typeof window.i18nTranslate === 'function')
      ? window.i18nTranslate(rawText)
      : rawText;

    if (!opt || val === '') {
      if (kind === 'product') {
        const phText = rawText || 'Select product or service';
        return { kind, label: typeof window.i18nTranslate === 'function' ? window.i18nTranslate(phText) : phText, icon: 'inventory_2', iconColor: '#94A3B8', isPlaceholder: true };
      }
      return { kind, label: text || 'Select...', isPlaceholder: true };
    }

    if (kind === 'product') {
      const name = (opt.getAttribute('data-name') || text).trim();
      const rateNum = parseFloat(opt.getAttribute('data-rate'));
      const rate = Number.isFinite(rateNum) ? `₹${rateNum.toFixed(2)}` : '';
      return { kind, label: name, code: val, rate };
    }

    if (kind === 'master') {
      const color = opt.getAttribute('data-color') || '';
      return { kind, label: text, dot: color || '#6366F1' };
    }

    if (kind === 'payment') {
      const meta = PAY_META[val] || PAY_META.Other;
      return { kind, label: text, icon: meta.icon, iconColor: meta.color };
    }

    if (kind === 'status') {
      const meta = STATUS_META[val] || { dot: '#64748B', textClass: '' };
      return { kind, label: text, dot: meta.dot, textClass: meta.textClass };
    }

    if (kind === 'mode') {
      const meta = MODE_META[val] || { icon: 'tune', color: 'var(--brand-600, #4F46E5)' };
      return { kind, label: text, icon: meta.icon, iconColor: meta.color };
    }

    if (kind === 'year') {
      return { kind, label: text, icon: 'calendar_month', iconColor: 'var(--brand-600, #6366F1)' };
    }

    if (kind === 'language') {
      return { kind, label: text, icon: 'translate', iconColor: 'var(--brand-600, #6366F1)' };
    }

    return { kind, label: text };
  }

  function _leadingHtml(meta) {
    if (meta.dot) {
      return `<span class="cs-dot" style="background-color:${_esc(meta.dot)};"></span>`;
    }
    if (meta.icon) {
      return `<span class="material-symbols-outlined cs-icon" style="color:${_esc(meta.iconColor || 'currentColor')};">${_esc(meta.icon)}</span>`;
    }
    return '';
  }

  function _ensureMenuElement() {
    if (_menuEl) return;
    _menuEl = document.createElement('div');
    _menuEl.id = 'custom-select-portal';
    _menuEl.className = 'cs-menu hidden';
    _menuEl.setAttribute('role', 'listbox');
    _menuEl.innerHTML = `
      <div class="cs-search-wrap hidden">
        <span class="material-symbols-outlined cs-search-icon">search</span>
        <input type="text" class="cs-search-input" placeholder="Search options..." autocomplete="off" />
      </div>
      <div class="cs-options-list"></div>
    `;
    document.body.appendChild(_menuEl);

    _searchInput = _menuEl.querySelector('.cs-search-input');
    _optionsListEl = _menuEl.querySelector('.cs-options-list');

    _searchInput.addEventListener('input', () => {
      if (_openSelect) {
        _renderMenuOptions(_openSelect, _searchInput.value);
      }
    });

    _searchInput.addEventListener('keydown', (e) => {
      _handleMenuKeydown(e);
    });
  }

  function _syncTrigger(select) {
    const inst = _instances.get(select);
    if (!inst) return;
    const selectedOpt = select.options[select.selectedIndex] || select.options[0] || null;
    const meta = _getVisualMeta(select, selectedOpt);

    const leadHtml = _leadingHtml(meta);
    let labelHtml = `<span class="cs-trigger-text ${meta.isPlaceholder ? 'cs-placeholder' : ''} ${meta.textClass || ''}">${_esc(meta.label)}</span>`;
    if (meta.kind === 'product' && !meta.isPlaceholder && meta.rate) {
      labelHtml = `<span class="cs-trigger-text">${_esc(meta.label)}</span><span class="cs-trigger-meta">${_esc(meta.rate)}</span>`;
    }

    inst.trigger.innerHTML = `
      <span class="cs-trigger-main">${leadHtml}${labelHtml}</span>
      <span class="material-symbols-outlined cs-chevron">expand_more</span>
    `;
    inst.trigger.disabled = !!select.disabled;
    inst.trigger.setAttribute('aria-expanded', _openSelect === select ? 'true' : 'false');
    inst.trigger.classList.toggle('is-open', _openSelect === select);
  }

  function _renderMenuOptions(select, filterText) {
    const q = (filterText || '').trim().toLowerCase();
    const allOpts = Array.from(select.options);
    _visibleOptions = allOpts.filter(opt => {
      if (!q) return true;
      const hay = `${opt.textContent || ''} ${opt.value || ''} ${opt.getAttribute('data-name') || ''}`.toLowerCase();
      return hay.includes(q);
    });

    if (_visibleOptions.length === 0) {
      _optionsListEl.innerHTML = `<div class="cs-empty">No matching options</div>`;
      _activeIndex = -1;
      return;
    }

    const currentVal = select.value;
    _activeIndex = Math.max(0, _visibleOptions.findIndex(o => o.value === currentVal));

    _optionsListEl.innerHTML = _visibleOptions.map((opt, idx) => {
      const meta = _getVisualMeta(select, opt);
      const isSelected = opt.value === currentVal;
      const isDisabled = !!opt.disabled;
      const leadHtml = _leadingHtml(meta);

      let bodyHtml = `<span class="cs-opt-label ${meta.isPlaceholder ? 'cs-placeholder' : ''} ${meta.textClass || ''}">${_esc(meta.label)}</span>`;
      if (meta.kind === 'product' && !meta.isPlaceholder) {
        bodyHtml = `
          <span class="cs-opt-product">
            <span class="cs-opt-label">${_esc(meta.label)}</span>
            ${meta.code ? `<span class="cs-opt-code">${_esc(meta.code)}</span>` : ''}
          </span>
          ${meta.rate ? `<span class="cs-opt-rate">${_esc(meta.rate)}</span>` : ''}
        `;
      }

      return `
        <button
          type="button"
          role="option"
          aria-selected="${isSelected ? 'true' : 'false'}"
          data-cs-idx="${idx}"
          ${isDisabled ? 'disabled' : ''}
          class="cs-option ${isSelected ? 'is-selected' : ''} ${idx === _activeIndex ? 'is-active' : ''}"
        >
          <span class="cs-option-left">${leadHtml}${bodyHtml}</span>
          <span class="material-symbols-outlined cs-check">check</span>
        </button>
      `;
    }).join('');

    _optionsListEl.querySelectorAll('.cs-option').forEach(btn => {
      btn.addEventListener('mouseenter', () => {
        const idx = parseInt(btn.getAttribute('data-cs-idx'), 10);
        if (!Number.isNaN(idx)) _setActiveIndex(idx);
      });
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = parseInt(btn.getAttribute('data-cs-idx'), 10);
        const opt = _visibleOptions[idx];
        if (!opt || opt.disabled) return;
        _selectOption(select, opt.value);
      });
    });

    _positionMenu(select);
  }

  function _setActiveIndex(idx) {
    if (!_optionsListEl || _visibleOptions.length === 0) return;
    _activeIndex = Math.max(0, Math.min(_visibleOptions.length - 1, idx));
    _optionsListEl.querySelectorAll('.cs-option').forEach((btn, i) => {
      btn.classList.toggle('is-active', i === _activeIndex);
    });
    const activeBtn = _optionsListEl.querySelector(`.cs-option[data-cs-idx="${_activeIndex}"]`);
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      activeBtn.scrollIntoView({ block: 'nearest' });
    }
  }

  function _selectOption(select, value) {
    const prev = select.value;
    select.value = value;
    closeCustomSelectMenu(true);
    if (prev !== value) {
      select.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      _syncTrigger(select);
    }
  }

  function _positionMenu(select) {
    const inst = _instances.get(select);
    if (!inst || !_menuEl || _menuEl.classList.contains('hidden')) return;
    const rect = inst.trigger.getBoundingClientRect();
    const gap = 6;
    const margin = 10;
    const kind = _detectKind(select);

    const minMenuW = kind === 'product' ? Math.max(rect.width, 320) : Math.max(rect.width, 160);
    const maxAllowedW = Math.max(160, window.innerWidth - margin * 2);
    const menuW = Math.min(minMenuW, maxAllowedW);
    _menuEl.style.width = `${menuW}px`;

    let left = rect.left;
    if (left + menuW > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - menuW - margin);
    }
    _menuEl.style.left = `${left}px`;

    const spaceBelow = window.innerHeight - rect.bottom - gap - margin;
    const spaceAbove = rect.top - gap - margin;
    const naturalH = Math.min(_menuEl.scrollHeight || 260, 320);

    const openUp = spaceBelow < Math.min(naturalH, 180) && spaceAbove > spaceBelow;
    if (openUp) {
      _menuEl.style.top = 'auto';
      _menuEl.style.bottom = `${window.innerHeight - rect.top + gap}px`;
      _optionsListEl.style.maxHeight = `${Math.max(110, Math.min(260, spaceAbove - 56))}px`;
    } else {
      _menuEl.style.bottom = 'auto';
      _menuEl.style.top = `${rect.bottom + gap}px`;
      _optionsListEl.style.maxHeight = `${Math.max(110, Math.min(260, spaceBelow - 56))}px`;
    }
  }

  function openCustomSelectMenu(select) {
    const inst = _instances.get(select);
    if (!inst || select.disabled) return;
    if (_openSelect === select) {
      closeCustomSelectMenu(true);
      return;
    }

    // Close any open filter popovers so only one floating menu shows at a time
    document.querySelectorAll('[id^="popover-"]').forEach(p => p.classList.add('hidden'));
    if (_openSelect) closeCustomSelectMenu(false);

    _ensureMenuElement();
    _openSelect = select;

    const kind = _detectKind(select);
    const searchable = kind === 'product' || select.getAttribute('data-searchable') === 'true' || select.options.length > 6;
    const searchWrap = _menuEl.querySelector('.cs-search-wrap');
    searchWrap.classList.toggle('hidden', !searchable);
    _searchInput.value = '';
    _searchInput.placeholder = kind === 'product' ? 'Search product name or code...' : 'Search options...';

    _menuEl.classList.remove('hidden');
    _syncTrigger(select);
    _renderMenuOptions(select, '');
    _positionMenu(select);

    if (searchable) {
      setTimeout(() => { if (_openSelect === select) _searchInput.focus(); }, 0);
    }
  }

  function closeCustomSelectMenu(restoreFocus = false) {
    const prev = _openSelect;
    _openSelect = null;
    if (_menuEl) _menuEl.classList.add('hidden');
    if (prev) {
      _syncTrigger(prev);
      if (restoreFocus) {
        const inst = _instances.get(prev);
        if (inst && inst.trigger) inst.trigger.focus();
      }
    }
  }

  function _handleMenuKeydown(e) {
    if (!_openSelect) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeCustomSelectMenu(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      _setActiveIndex(_activeIndex + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      _setActiveIndex(_activeIndex - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const opt = _visibleOptions[_activeIndex];
      if (opt && !opt.disabled) _selectOption(_openSelect, opt.value);
    }
  }

  function _sizeClassFromSelect(select) {
    const cls = select.className || '';
    if (/\bh-10\b/.test(cls)) return 'cs-size-lg';
    if (/\bh-8\b/.test(cls)) return 'cs-size-sm';
    if (/\bpy-1\.5\b/.test(cls)) return 'cs-size-sm';
    return 'cs-size-md';
  }

  function enhanceSelect(select) {
    if (!select || _instances.has(select) || select.hasAttribute('data-native-select')) return;
    if (select.multiple || parseInt(select.getAttribute('size') || '0', 10) > 1) return;

    const kind = _detectKind(select);
    const wrap = document.createElement('div');
    wrap.className = `cs-wrapper ${select.classList.contains('w-full') ? 'cs-full' : 'cs-inline'}`;
    if (kind === 'mode') wrap.classList.add('cs-min-mode');
    if (kind === 'year') wrap.classList.add('cs-min-year');

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = `cs-trigger ${_sizeClassFromSelect(select)}`;
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    if (select.id) trigger.id = `cs-trigger-${select.id}`;

    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);
    wrap.appendChild(trigger);

    select.classList.add('cs-native-hidden');
    select.setAttribute('tabindex', '-1');
    select.setAttribute('aria-hidden', 'true');

    // Sync programmatic select.value = '...' assignments directly to the trigger
    if (_nativeValueDesc && _nativeValueDesc.get && _nativeValueDesc.set) {
      Object.defineProperty(select, 'value', {
        configurable: true,
        enumerable: true,
        get() {
          return _nativeValueDesc.get.call(this);
        },
        set(v) {
          _nativeValueDesc.set.call(this, v);
          _syncTrigger(this);
        },
      });
    }

    const observer = new MutationObserver(() => {
      _syncTrigger(select);
      if (_openSelect === select) {
        _renderMenuOptions(select, _searchInput ? _searchInput.value : '');
      }
    });
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'data-color', 'data-name', 'data-rate', 'selected'],
    });

    trigger.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openCustomSelectMenu(select);
    });

    trigger.addEventListener('keydown', (e) => {
      if (_openSelect === select) {
        _handleMenuKeydown(e);
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openCustomSelectMenu(select);
      }
    });

    select.addEventListener('change', () => _syncTrigger(select));
    if (select.form) {
      select.form.addEventListener('reset', () => setTimeout(() => _syncTrigger(select), 0));
    }

    _instances.set(select, { wrap, trigger, observer });
    _syncTrigger(select);
  }

  function initCustomSelects(root = document) {
    root.querySelectorAll('select').forEach(enhanceSelect);
  }

  function refreshCustomSelect(selectOrId) {
    const sel = typeof selectOrId === 'string' ? document.getElementById(selectOrId) : selectOrId;
    if (!sel) return;
    if (!_instances.has(sel)) enhanceSelect(sel);
    else _syncTrigger(sel);
  }

  document.addEventListener('click', (e) => {
    if (!_openSelect) return;
    if (_menuEl && _menuEl.contains(e.target)) return;
    const inst = _instances.get(_openSelect);
    if (inst && inst.trigger.contains(e.target)) return;
    closeCustomSelectMenu(false);
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && _openSelect) {
      e.preventDefault();
      closeCustomSelectMenu(true);
    }
  });

  window.addEventListener('resize', () => {
    if (_openSelect) _positionMenu(_openSelect);
  });

  window.addEventListener('scroll', (e) => {
    if (!_openSelect) return;
    if (_menuEl && _menuEl.contains(e.target)) return;
    closeCustomSelectMenu(false);
  }, true);

  window.initCustomSelects = initCustomSelects;
  window.refreshCustomSelect = refreshCustomSelect;
  window.closeCustomSelectMenu = closeCustomSelectMenu;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => initCustomSelects());
  } else {
    initCustomSelects();
  }
})();

