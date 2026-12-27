/** Theme, Typography, Contrast, Accent Color, and Localization Controllers. */

// =========================================================================
// 7B. THEME, TEXT CONTROLS, APPEARANCE & LOCALIZATION CONTROLLERS
// =========================================================================
function _resolveAutoIsDark() {
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const hour = new Date().getHours();
  return prefersDark || (hour >= 19 || hour < 6);
}

function _applyThemeClass(mode) {
  const isDark = mode === 'dark' || (mode === 'auto' && _resolveAutoIsDark());
  if (isDark) {
    document.documentElement.classList.add('dark');
    if (document.body) document.body.classList.add('dark');
  } else {
    document.documentElement.classList.remove('dark');
    if (document.body) document.body.classList.remove('dark');
  }
}

function _persistUiSettings(patch) {
  try {
    return fetch('/api/settings/ui', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
      keepalive: true,
    })
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .catch(err => {
        console.error('Failed to save UI settings to DB:', err);
        if (typeof showToast === 'function') {
          showToast('Could not save setting to database', 'error');
        }
      });
  } catch (e) {
    if (typeof showToast === 'function') {
      showToast('Could not save setting to database', 'error');
    }
  }
}

async function loadUiSettingsFromServer() {
  try {
    const res = await fetch('/api/settings/ui');
    if (!res.ok) return;
    const s = await res.json();
    if (s.ui_mode) {
      localStorage.setItem('theme', s.ui_mode);
      _applyThemeClass(s.ui_mode);
    }
    if (s.font_family) {
      ['default', 'lato', 'roboto'].forEach(k => document.documentElement.classList.remove(`font-family-${k}`));
      document.documentElement.classList.add(`font-family-${s.font_family}`);
      localStorage.setItem('font_family', s.font_family);
    }
    if (s.text_size) {
      const factorMap = { xs: '0.9', sm: '0.95', md: '1.0', lg: '1.06', xl: '1.12' };
      const key = factorMap[s.text_size] ? s.text_size : 'md';
      const legacyScale = (key === 'xs' || key === 'sm') ? 'small' : ((key === 'lg' || key === 'xl') ? 'large' : 'medium');
      ['font-scale-xs', 'font-scale-sm', 'font-scale-md', 'font-scale-lg', 'font-scale-xl', 'font-scale-small', 'font-scale-medium', 'font-scale-large'].forEach(c => {
        document.documentElement.classList.remove(c);
        if (document.body) document.body.classList.remove(c);
      });
      document.documentElement.classList.add(`font-scale-${key}`, `font-scale-${legacyScale}`);
      if (document.body) document.body.classList.add(`font-scale-${key}`, `font-scale-${legacyScale}`);
      document.documentElement.style.setProperty('--app-font-scale', factorMap[key]);
      document.documentElement.style.setProperty('--font-scale', factorMap[key]);
      localStorage.setItem('text_size', key);
      localStorage.setItem('font_scale', legacyScale);
    }
    if (s.text_spacing) {
      for (let i = 1; i <= 7; i++) document.documentElement.classList.remove(`text-spacing-${i}`);
      document.documentElement.classList.add(`text-spacing-${s.text_spacing}`);
      localStorage.setItem('text_spacing', String(s.text_spacing));
    }
    if (s.accent_color) {
      _applyAccentPalette(s.accent_color);
      localStorage.setItem('accent_color', s.accent_color);
      if (/^#[0-9a-fA-F]{6}$/.test(s.accent_color)) {
        localStorage.setItem('accent_custom_hex', s.accent_color.toLowerCase());
      }
    }
    if (typeof s.high_contrast === 'boolean') {
      document.documentElement.classList.toggle('high-contrast', s.high_contrast);
      localStorage.setItem('high_contrast', s.high_contrast ? 'true' : 'false');
    }
    if (s.language) {
      localStorage.setItem('app_language', s.language);
      document.documentElement.lang = s.language;
    }
    syncAllAppearancePreferences();
  } catch (err) {
    console.error("Failed to sync UI settings from DB:", err);
  }
}

function setTheme(theme) {
  const mode = ['light', 'dark', 'auto'].includes(theme) ? theme : 'light';
  localStorage.setItem('theme', mode);
  _applyThemeClass(mode);
  updateThemeUI();
  updateFontFamilyUI();
  updateFontScaleUI();
  updateTextSpacingUI();
  _persistUiSettings({ ui_mode: mode });

  // Re-render SVG charts and heatmap cells so palette switches immediately without reload
  if (typeof state !== 'undefined' && state.analysis) {
    if (state.analysis.rawTrajectory && typeof renderTrajectoryChart === 'function') {
      renderTrajectoryChart(state.analysis.rawTrajectory);
    }
    if (state.analysis.lastData) {
      if (typeof renderDonutChart === 'function') {
        const d = state.analysis.lastData;
        renderDonutChart(d.stream_yield || {}, d.kpis ? d.kpis.total_revenue : 0, d.kpis ? d.kpis.total_people : 0);
      }
      if (typeof renderSpendingCharts === 'function') {
        const d = state.analysis.lastData;
        renderSpendingCharts(d.spending_breakdown || [], d.spending_summary || {}, d.kpis ? d.kpis.total_spend : 0);
      }
    }
    if (state.analysis.spoolData && typeof renderHeatmap === 'function') {
      renderHeatmap(state.analysis.spoolData.heatmap_data, state.analysis.spoolData.year);
    }
  }
}

function toggleTheme() {
  const isDark = document.documentElement.classList.contains('dark');
  setTheme(isDark ? 'light' : 'dark');
}

function _setOptionActiveState(btn, isActive) {
  if (!btn) return;
  const isDark = document.documentElement.classList.contains('dark');
  const badge = btn.querySelector('.setting-check-badge');
  btn.classList.remove(
    'accent-option-active', 'border-indigo-600', 'bg-indigo-50', 'text-indigo-700', 'font-bold',
    'border-slate-200', 'bg-white', 'text-slate-700', 'border-slate-700', 'bg-slate-800', 'text-slate-300',
    'border-neutral-700', 'bg-neutral-800', 'text-neutral-300'
  );
  if (isActive) {
    btn.classList.add('accent-option-active', 'border-indigo-600', 'bg-indigo-50', 'text-indigo-700', 'font-bold');
    if (badge) badge.classList.remove('hidden');
  } else {
    if (isDark) {
      btn.classList.add('border-neutral-700', 'bg-neutral-800', 'text-neutral-300');
    } else {
      btn.classList.add('border-slate-200', 'bg-white', 'text-slate-700');
    }
    if (badge) badge.classList.add('hidden');
  }
}

function updateThemeUI() {
  const savedMode = localStorage.getItem('theme') || 'light';
  const isDark = document.documentElement.classList.contains('dark');

  ['light', 'dark', 'auto'].forEach(mode => {
    const thumb = document.getElementById(`theme-btn-${mode}`);
    const label = document.getElementById(`theme-label-${mode}`);
    const isActive = savedMode === mode;
    if (thumb) {
      const badge = thumb.querySelector('.setting-check-badge');
      thumb.classList.remove('border-indigo-600', 'border-slate-200', 'border-slate-700', 'border-neutral-700', 'ring-1', 'ring-indigo-600');
      if (isActive) {
        thumb.classList.add('border-indigo-600');
        if (badge) badge.classList.remove('hidden');
      } else {
        thumb.classList.add(isDark ? 'border-neutral-700' : 'border-slate-200');
        if (badge) badge.classList.add('hidden');
      }
    }
    if (label) {
      label.classList.remove('text-indigo-700', 'font-semibold', 'text-slate-700', 'text-slate-300', 'text-neutral-300');
      if (isActive) {
        label.classList.add('text-indigo-700', 'font-semibold');
      } else {
        label.classList.add(isDark ? 'text-neutral-300' : 'text-slate-700');
      }
    }
  });

  const headerThemeIcon = document.getElementById('header-theme-icon');
  if (headerThemeIcon) {
    headerThemeIcon.textContent = isDark ? 'light_mode' : 'dark_mode';
  }
}

function setFontFamily(fontKey) {
  const valid = ['default', 'lato', 'roboto'];
  const key = valid.includes(fontKey) ? fontKey : 'default';
  valid.forEach(k => document.documentElement.classList.remove(`font-family-${k}`));
  document.documentElement.classList.add(`font-family-${key}`);
  localStorage.setItem('font_family', key);
  updateFontFamilyUI();
  _persistUiSettings({ font_family: key });
}

function updateFontFamilyUI() {
  const current = localStorage.getItem('font_family') || 'default';
  ['default', 'lato', 'roboto'].forEach(k => {
    _setOptionActiveState(document.getElementById(`font-family-btn-${k}`), k === current);
  });
}

function setTextSize(sizeKey) {
  const factorMap = { xs: '0.9', sm: '0.95', md: '1.0', lg: '1.06', xl: '1.12' };
  const key = factorMap[sizeKey] ? sizeKey : 'md';
  const legacyScale = (key === 'xs' || key === 'sm') ? 'small' : ((key === 'lg' || key === 'xl') ? 'large' : 'medium');

  const allClasses = [
    'font-scale-xs', 'font-scale-sm', 'font-scale-md', 'font-scale-lg', 'font-scale-xl',
    'font-scale-small', 'font-scale-medium', 'font-scale-large'
  ];
  allClasses.forEach(c => {
    document.documentElement.classList.remove(c);
    if (document.body) document.body.classList.remove(c);
  });

  document.documentElement.classList.add(`font-scale-${key}`, `font-scale-${legacyScale}`);
  if (document.body) {
    document.body.classList.add(`font-scale-${key}`, `font-scale-${legacyScale}`);
  }

  const factor = factorMap[key];
  document.documentElement.style.setProperty('--app-font-scale', factor);
  document.documentElement.style.setProperty('--font-scale', factor);
  if (document.body) {
    document.body.style.setProperty('--app-font-scale', factor);
    document.body.style.setProperty('--font-scale', factor);
  }

  localStorage.setItem('text_size', key);
  localStorage.setItem('font_scale', legacyScale);
  updateFontScaleUI();
  _persistUiSettings({ text_size: key });
}

function setFontScale(scale) {
  const map = { small: 'xs', medium: 'md', large: 'xl' };
  setTextSize(map[scale] || scale || 'md');
}

function updateFontScaleUI() {
  const legacyScale = localStorage.getItem('font_scale') || 'medium';
  let currentSize = localStorage.getItem('text_size');
  if (!currentSize) {
    currentSize = legacyScale === 'small' ? 'xs' : (legacyScale === 'large' ? 'xl' : 'md');
  }

  ['xs', 'sm', 'md', 'lg', 'xl'].forEach(k => {
    _setOptionActiveState(document.getElementById(`font-scale-btn-${k}`), k === currentSize);
  });
}

function setTextSpacing(level) {
  const lvl = Math.min(7, Math.max(1, parseInt(level) || 2));
  for (let i = 1; i <= 7; i++) {
    document.documentElement.classList.remove(`text-spacing-${i}`);
  }
  document.documentElement.classList.add(`text-spacing-${lvl}`);
  localStorage.setItem('text_spacing', String(lvl));
  updateTextSpacingUI();
  _persistUiSettings({ text_spacing: lvl });
}

function updateTextSpacingUI() {
  const current = parseInt(localStorage.getItem('text_spacing') || '2');
  for (let i = 1; i <= 7; i++) {
    _setOptionActiveState(document.getElementById(`text-spacing-btn-${i}`), i === current);
  }
}

const _PRESET_ACCENTS = ['blue', 'crimson', 'emerald', 'amber', 'purple', 'orange'];
const _ACCENT_VARS = ['--brand-50', '--brand-100', '--brand-600', '--brand-700', '--brand-800', '--btn-bg', '--btn-hover'];

function _mixHex(hex, targetRgb, weight) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const nr = Math.round(r * (1 - weight) + targetRgb[0] * weight);
  const ng = Math.round(g * (1 - weight) + targetRgb[1] * weight);
  const nb = Math.round(b * (1 - weight) + targetRgb[2] * weight);
  return `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
}

function _applyAccentPalette(colorKey) {
  const root = document.documentElement;
  if (typeof colorKey === 'string' && /^#[0-9a-fA-F]{6}$/.test(colorKey.trim())) {
    const hex = colorKey.trim().toLowerCase();
    root.setAttribute('data-accent', 'custom');
    root.style.setProperty('--brand-50', _mixHex(hex, [255, 255, 255], 0.90));
    root.style.setProperty('--brand-100', _mixHex(hex, [255, 255, 255], 0.78));
    root.style.setProperty('--brand-600', _mixHex(hex, [255, 255, 255], 0.14));
    root.style.setProperty('--brand-700', hex);
    root.style.setProperty('--brand-800', _mixHex(hex, [0, 0, 0], 0.20));
    root.style.setProperty('--btn-bg', _mixHex(hex, [0, 0, 0], 0.08));
    root.style.setProperty('--btn-hover', _mixHex(hex, [255, 255, 255], 0.16));
    return hex;
  }
  const key = _PRESET_ACCENTS.includes(colorKey) ? colorKey : 'blue';
  root.setAttribute('data-accent', key);
  _ACCENT_VARS.forEach(v => root.style.removeProperty(v));
  return key;
}

function setAccentColor(colorKey) {
  const key = _applyAccentPalette(colorKey);
  localStorage.setItem('accent_color', key);
  updateAccentColorUI();
  _persistUiSettings({ accent_color: key });
}

function openCustomAccentPicker() {
  const input = document.getElementById('accent-custom-input');
  if (!input) return;
  const current = localStorage.getItem('accent_color') || '';
  if (/^#[0-9a-fA-F]{6}$/.test(current)) {
    input.value = current;
  }
  input.click();
}

function setCustomAccentColor(hexVal, saveToServer = true) {
  if (!/^#[0-9a-fA-F]{6}$/.test((hexVal || '').trim())) return;
  const hex = _applyAccentPalette(hexVal);
  localStorage.setItem('accent_color', hex);
  localStorage.setItem('accent_custom_hex', hex);
  updateAccentColorUI();
  if (saveToServer) {
    _persistUiSettings({ accent_color: hex });
  }
}

function updateAccentColorUI() {
  const current = localStorage.getItem('accent_color') || 'blue';
  const isCustom = /^#[0-9a-fA-F]{6}$/.test(current);

  _PRESET_ACCENTS.forEach(key => {
    const swatch = document.getElementById(`accent-swatch-${key}`);
    if (!swatch) return;
    const icon = swatch.querySelector('.accent-swatch-check');
    if (!isCustom && key === current) {
      swatch.classList.add('ring-2', 'ring-offset-2', 'ring-slate-400');
      if (icon) icon.classList.remove('hidden');
    } else {
      swatch.classList.remove('ring-2', 'ring-offset-2', 'ring-slate-400');
      if (icon) icon.classList.add('hidden');
    }
  });

  const customSwatch = document.getElementById('accent-swatch-custom');
  const customIcon = document.getElementById('accent-custom-icon');
  const customHexLabel = document.getElementById('accent-custom-hex');
  const customInput = document.getElementById('accent-custom-input');
  const savedHex = localStorage.getItem('accent_custom_hex') || '#0d9488';

  if (customInput) customInput.value = isCustom ? current : savedHex;
  if (customSwatch) {
    if (isCustom) {
      customSwatch.style.background = current;
      customSwatch.classList.add('ring-2', 'ring-offset-2', 'ring-slate-400');
      if (customIcon) customIcon.textContent = 'check';
    } else {
      customSwatch.style.background = 'conic-gradient(#ef4444, #f59e0b, #10b981, #3b82f6, #8b5cf6, #ec4899, #ef4444)';
      customSwatch.classList.remove('ring-2', 'ring-offset-2', 'ring-slate-400');
      if (customIcon) customIcon.textContent = 'colorize';
    }
  }
  if (customHexLabel) {
    if (isCustom) {
      customHexLabel.textContent = current.toUpperCase();
      customHexLabel.classList.remove('hidden');
    } else {
      customHexLabel.classList.add('hidden');
    }
  }
}

function setContrastLevel(enabled) {
  const on = Boolean(enabled);
  if (on) {
    document.documentElement.classList.add('high-contrast');
  } else {
    document.documentElement.classList.remove('high-contrast');
  }
  localStorage.setItem('high_contrast', on ? 'true' : 'false');
  updateContrastLevelUI();
  _persistUiSettings({ high_contrast: on });
}

function updateContrastLevelUI() {
  const toggle = document.getElementById('setting-contrast-toggle');
  if (toggle) {
    toggle.checked = localStorage.getItem('high_contrast') === 'true';
  }
}

const I18N_DICT = {
  en: {
    nav_income: 'Income & Billing',
    nav_spending: 'Spending Details',
    nav_analysis: 'Income Analysis',
    nav_products: 'Products & Types',
    nav_master: 'Master Types',
    nav_settings: 'Settings',
    nav_recycle: 'Recycle Bin',
    settings_text_controls: 'Text Controls',
    settings_font: 'Font',
    settings_font_desc: 'Select your preferred font for Sri Sakthi Xerox.',
    settings_text_size: 'Text Size',
    settings_text_size_desc: 'Adjust text size for better readability and comfortable viewing.',
    settings_text_spacing: 'Text Spacing',
    settings_text_spacing_desc: 'Customize the text spacing for improved readability and visual clarity.',
    settings_ui_appearance: 'UI Appearance Controls',
    settings_ui_mode: 'User Interface Mode',
    settings_ui_mode_desc: 'Choose from a preferred light or dark mode, or let the system decide based on time.',
    settings_accent_color: 'Accent Color',
    settings_accent_color_desc: 'Select a desired accent color to use in Sri Sakthi Xerox.',
    settings_contrast: 'Contrast Level',
    settings_contrast_desc: 'Boost border definition and text contrast for maximum clarity.',
    settings_localization: 'Localization Controls',
    settings_language: 'Language Selection',
    settings_language_desc: 'Use Sri Sakthi Xerox in your preferred language for a personalized experience.'
  },
  ta: {
    nav_income: 'வருமானம் & பில்லிங்',
    nav_spending: 'செலவு விவரங்கள்',
    nav_analysis: 'வருமான பகுப்பாய்வு',
    nav_products: 'பொருட்கள் & வகைகள்',
    nav_master: 'வகைகள் மேலாண்மை',
    nav_settings: 'அமைப்புகள்',
    nav_recycle: 'மறுசுழற்சி தொட்டி',
    settings_text_controls: 'எழுத்து கட்டுப்பாடுகள்',
    settings_font: 'எழுத்துரு (Font)',
    settings_font_desc: 'ஸ்ரீ சக்தி ஜெராக்ஸ் செயலிக்கான விருப்ப எழுத்துருவைத் தேர்ந்தெடுக்கவும்.',
    settings_text_size: 'எழுத்து அளவு',
    settings_text_size_desc: 'எளிதாக வாசிக்க எழுத்து அளவை சரிசெய்யவும்.',
    settings_text_spacing: 'எழுத்து இடைவெளி',
    settings_text_spacing_desc: 'தெளிவான காட்சிக்கு எழுத்து இடைவெளியை மாற்றவும்.',
    settings_ui_appearance: 'தோற்ற கட்டுப்பாடுகள்',
    settings_ui_mode: 'பயனர் இடைமுக பயன்முறை',
    settings_ui_mode_desc: 'லைட், டார்க் அல்லது நேரத்திற்கு ஏற்ப ஆட்டோ பயன்முறையைத் தேர்ந்தெடுக்கவும்.',
    settings_accent_color: 'முதன்மை நிறம் (Accent Color)',
    settings_accent_color_desc: 'செயலியில் பயன்படுத்த விரும்பும் நிறத்தைத் தேர்ந்தெடுக்கவும்.',
    settings_contrast: 'மாறுபாடு நிலை (Contrast)',
    settings_contrast_desc: 'எழுத்து மற்றும் எல்லைகளின் தெளிவை அதிகரிக்கவும்.',
    settings_localization: 'மொழி கட்டுப்பாடுகள்',
    settings_language: 'மொழி தேர்வு',
    settings_language_desc: 'நீங்கள் விரும்பும் மொழியில் ஸ்ரீ சக்தி ஜெராக்ஸைப் பயன்படுத்தவும்.'
  },
  hi: {
    nav_income: 'आय और बिलिंग',
    nav_spending: 'खर्च विवरण',
    nav_analysis: 'आय विश्लेषण',
    nav_products: 'उत्पाद और प्रकार',
    nav_master: 'मास्टर प्रकार',
    nav_settings: 'सेटिंग्स',
    nav_recycle: 'रीसायकल बिन',
    settings_text_controls: 'टेक्स्ट नियंत्रण',
    settings_font: 'फ़ॉन्ट',
    settings_font_desc: 'श्री शक्ति ज़ेरॉक्स के लिए अपना पसंदीदा फ़ॉन्ट चुनें।',
    settings_text_size: 'टेक्स्ट आकार',
    settings_text_size_desc: 'बेहतर पठनीयता के लिए टेक्स्ट का आकार समायोजित करें।',
    settings_text_spacing: 'टेक्स्ट अंतराल',
    settings_text_spacing_desc: 'स्पष्ट दृश्यता के लिए अक्षरों के बीच अंतराल चुनें।',
    settings_ui_appearance: 'UI दिखावट नियंत्रण',
    settings_ui_mode: 'यूज़र इंटरफ़ेस मोड',
    settings_ui_mode_desc: 'लाइट, डार्क या समय के अनुसार ऑटो मोड चुनें।',
    settings_accent_color: 'एक्सेंट रंग',
    settings_accent_color_desc: 'ऐप के लिए अपना पसंदीदा मुख्य रंग चुनें।',
    settings_contrast: 'कंट्रास्ट स्तर',
    settings_contrast_desc: 'स्पष्टता के लिए बॉर्डर और टेक्स्ट कंट्रास्ट बढ़ाएं।',
    settings_localization: 'स्थानीयकरण नियंत्रण',
    settings_language: 'भाषा चयन',
    settings_language_desc: 'व्यक्तिगत अनुभव के लिए अपनी पसंदीदा भाषा में उपयोग करें।'
  }
};

function setLanguage(lang) {
  const valid = ['en', 'ta', 'hi'];
  const key = valid.includes(lang) ? lang : 'en';
  localStorage.setItem('app_language', key);
  document.documentElement.lang = key;
  applyLanguage(key);
  updateLanguageUI();
  _persistUiSettings({ language: key });
}

function applyLanguage(lang) {
  const dict = I18N_DICT[lang] || I18N_DICT.en;
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const k = el.getAttribute('data-i18n');
    if (dict[k]) el.textContent = dict[k];
  });
  if (typeof translateDOMSubtree === 'function') {
    translateDOMSubtree(document.body, lang);
  }
}

function updateLanguageUI() {
  const lang = localStorage.getItem('app_language') || 'en';
  const select = document.getElementById('setting-language-select');
  if (select) {
    select.value = lang;
    if (typeof refreshCustomSelect === 'function') refreshCustomSelect(select);
  }
  applyLanguage(lang);
}

function syncAllAppearancePreferences() {
  const savedTheme = localStorage.getItem('theme') || 'light';
  _applyThemeClass(savedTheme);
  updateThemeUI();
  updateFontFamilyUI();
  updateFontScaleUI();
  updateTextSpacingUI();
  updateAccentColorUI();
  updateContrastLevelUI();
  updateLanguageUI();
}

if (window.matchMedia) {
  try {
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if ((localStorage.getItem('theme') || 'light') === 'auto') {
        _applyThemeClass('auto');
        updateThemeUI();
      }
    });
  } catch (e) {}
}
