/**
 * Bill Pay Stage 1.5 Self-Updater Client
 * Checks GitHub Releases quietly, verifies SHA-256, backs up billpay.db,
 * and launches the normal OS installer.
 */

let _updateInfo = null;
let _updatePollTimer = null;
let _updateDismissed = false;
let _autoLaunchDone = false;

function _fmtBytes(n) {
  const num = Number(n) || 0;
  if (num <= 0) return '';
  if (num >= 1024 * 1024) return `${(num / (1024 * 1024)).toFixed(1)} MB`;
  if (num >= 1024) return `${Math.round(num / 1024)} KB`;
  return `${num} B`;
}

function _stopUpdatePoll() {
  if (_updatePollTimer) {
    clearInterval(_updatePollTimer);
    _updatePollTimer = null;
  }
}

function _renderSettingsUpdateCard(info) {
  const verEl = document.getElementById('settings-app-version');
  const statusEl = document.getElementById('settings-update-status');
  const installBtn = document.getElementById('settings-install-update-btn');
  if (verEl && info?.current_version) {
    verEl.textContent = `v${info.current_version}`;
  }
  if (!statusEl || !info) return;

  if (info.status === 'available') {
    statusEl.textContent = `New update ready: v${info.current_version} → v${info.latest_version}.`;
    statusEl.className = 'text-[12px] font-semibold text-emerald-600';
    if (installBtn) installBtn.classList.remove('hidden');
  } else if (info.status === 'up_to_date') {
    statusEl.textContent = `You have the latest version (checked ${info.checked_at || 'now'}).`;
    statusEl.className = 'text-[12px] text-slate-500';
    if (installBtn) installBtn.classList.add('hidden');
  } else if (info.status === 'no_release') {
    statusEl.textContent = 'No public release published yet.';
    statusEl.className = 'text-[12px] text-slate-500';
    if (installBtn) installBtn.classList.add('hidden');
  } else if (info.status === 'offline') {
    statusEl.textContent = 'Offline — will check again when internet is connected.';
    statusEl.className = 'text-[12px] text-slate-500';
    if (installBtn) installBtn.classList.add('hidden');
  } else if (info.status === 'error') {
    statusEl.textContent = info.error || 'Could not check for updates right now.';
    statusEl.className = 'text-[12px] text-rose-600';
    if (installBtn) installBtn.classList.add('hidden');
  }
}

function _renderUpdateBanner(info) {
  const banner = document.getElementById('update-banner');
  if (!banner) return;
  if (!info || info.status !== 'available' || _updateDismissed) {
    banner.classList.add('hidden');
    return;
  }
  const versEl = document.getElementById('update-banner-versions');
  const noteEl = document.getElementById('update-banner-note');
  if (versEl) versEl.textContent = `v${info.current_version} → v${info.latest_version}`;
  if (noteEl) {
    const firstLine = (info.release_notes || '').split('\n').map(s => s.trim()).find(Boolean);
    noteEl.textContent = firstLine || 'Your shop bills stay safe when you update.';
  }
  banner.classList.remove('hidden');
}

function _renderUpdateModal(info) {
  if (!info) return;
  const versEl = document.getElementById('update-modal-versions');
  const metaEl = document.getElementById('update-modal-meta');
  const shaEl = document.getElementById('update-modal-sha-badge');
  const notesEl = document.getElementById('update-modal-notes');
  const progWrap = document.getElementById('update-progress-wrap');
  const progLabel = document.getElementById('update-progress-label');
  const progPct = document.getElementById('update-progress-pct');
  const progBar = document.getElementById('update-progress-bar');
  const backupInfo = document.getElementById('update-backup-info');
  const errBox = document.getElementById('update-error-box');
  const errText = document.getElementById('update-error-text');
  const folderBtn = document.getElementById('update-open-folder-btn');
  const actionBtn = document.getElementById('update-action-btn');
  const actionIcon = document.getElementById('update-action-icon');
  const actionLabel = document.getElementById('update-action-label');

  if (versEl) versEl.textContent = `v${info.current_version} → v${info.latest_version}`;
  if (metaEl) {
    const sz = _fmtBytes(info.asset_size);
    metaEl.textContent = [info.asset_name, sz].filter(Boolean).join(' · ');
  }
  if (shaEl) shaEl.classList.toggle('hidden', !info.has_sha256);
  if (notesEl) notesEl.textContent = (info.release_notes || '').trim() || 'Bug fixes and speed improvements.';

  const dl = info.download || {};
  const st = dl.state || 'idle';

  if (errBox && errText) {
    const msg = dl.error || info.error || '';
    errBox.classList.toggle('hidden', !(msg && (st === 'error' || !info.asset_size)));
    errText.textContent = msg;
  }

  if (progWrap) progWrap.classList.toggle('hidden', st === 'idle');
  if (progBar) progBar.style.width = `${Math.max(0, Math.min(100, Number(dl.progress_pct) || 0))}%`;
  if (progPct) progPct.textContent = `${Math.max(0, Math.min(100, Number(dl.progress_pct) || 0))}%`;

  if (progLabel) {
    if (st === 'downloading') {
      const doneStr = _fmtBytes(dl.downloaded_bytes);
      const totStr = _fmtBytes(dl.total_bytes || info.asset_size);
      progLabel.textContent = totStr ? `Downloading (${doneStr} / ${totStr})...` : 'Downloading update...';
    } else if (st === 'verifying') {
      progLabel.textContent = 'Checking file safety (SHA-256)...';
    } else if (st === 'backing_up') {
      progLabel.textContent = 'Backing up your database...';
    } else if (st === 'ready') {
      progLabel.textContent = dl.verified ? 'Verified and ready to install!' : 'Downloaded and ready to install!';
    } else if (st === 'error') {
      progLabel.textContent = 'Update stopped.';
    }
  }

  if (backupInfo) {
    if (dl.backup_file) {
      backupInfo.textContent = `Backup saved: ${dl.backup_file}`;
      backupInfo.classList.remove('hidden');
    } else {
      backupInfo.classList.add('hidden');
    }
  }

  if (folderBtn) folderBtn.classList.toggle('hidden', st !== 'ready');

  if (actionBtn && actionIcon && actionLabel) {
    if (st === 'downloading' || st === 'verifying' || st === 'backing_up') {
      actionBtn.disabled = true;
      actionIcon.textContent = 'hourglass_top';
      actionLabel.textContent = 'Working...';
    } else if (st === 'ready') {
      actionBtn.disabled = false;
      actionIcon.textContent = 'install_desktop';
      actionLabel.textContent = info.platform === 'darwin' ? 'Show in Finder' : 'Open Installer';
    } else {
      actionBtn.disabled = false;
      actionIcon.textContent = 'download';
      actionLabel.textContent = st === 'error' ? 'Retry Download' : 'Download & Install';
    }
  }
}

function dismissUpdateBanner() {
  _updateDismissed = true;
  const banner = document.getElementById('update-banner');
  if (banner) banner.classList.add('hidden');
}

function openUpdateModal() {
  if (!_updateInfo || _updateInfo.status !== 'available') return;
  _renderUpdateModal(_updateInfo);
  if (typeof openModal === 'function') openModal('modal-app-update');
}

function closeUpdateModal() {
  _stopUpdatePoll();
  if (typeof closeModal === 'function') closeModal('modal-app-update');
}

async function checkForUpdatesQuietly() {
  try {
    const res = await fetch('/api/updates/check');
    if (!res.ok) return;
    _updateInfo = await res.json();
    _renderSettingsUpdateCard(_updateInfo);
    _renderUpdateBanner(_updateInfo);
  } catch (err) {
    // Stay silent when offline or during startup
  }
}

async function checkForUpdatesManual() {
  const btn = document.getElementById('settings-check-update-btn');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch('/api/updates/check?force=1');
    const info = await res.json();
    _updateInfo = info;
    _updateDismissed = false;
    _renderSettingsUpdateCard(info);
    _renderUpdateBanner(info);
    if (info.status === 'available') {
      if (typeof showToast === 'function') showToast(`New update found: v${info.latest_version}!`);
      openUpdateModal();
    } else if (info.status === 'up_to_date') {
      if (typeof showToast === 'function') showToast('Bill Pay is already up to date.');
    } else if (info.status === 'no_release') {
      if (typeof showToast === 'function') showToast('No release published yet.');
    } else if (info.status === 'offline') {
      if (typeof showToast === 'function') showToast('No internet connection.', 'error');
    } else {
      if (typeof showToast === 'function') showToast(info.error || 'Update check failed.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Could not reach update server.', 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function _startUpdatePoll() {
  _stopUpdatePoll();
  _updatePollTimer = setInterval(async () => {
    try {
      const res = await fetch('/api/updates/status');
      if (!res.ok) return;
      _updateInfo = await res.json();
      _renderUpdateModal(_updateInfo);
      const st = _updateInfo?.download?.state || 'idle';
      if (st === 'ready') {
        _stopUpdatePoll();
        if (!_autoLaunchDone) {
          _autoLaunchDone = true;
          await launchDownloadedUpdate();
        }
      } else if (st === 'error' || st === 'idle') {
        _stopUpdatePoll();
      }
    } catch (err) {
      // Keep polling briefly if a single local status tick fails
    }
  }, 400);
}

async function handleUpdatePrimaryAction() {
  const st = _updateInfo?.download?.state || 'idle';
  if (st === 'ready') {
    await launchDownloadedUpdate();
    return;
  }
  _autoLaunchDone = false;
  try {
    const res = await fetch('/api/updates/download', { method: 'POST' });
    const data = await res.json();
    if (data.update) _updateInfo = data.update;
    _renderUpdateModal(_updateInfo);
    if (!res.ok || !data.ok) {
      if (typeof showToast === 'function') showToast(data.message || 'Download could not start.', 'error');
      return;
    }
    _startUpdatePoll();
  } catch (err) {
    if (typeof showToast === 'function') showToast('Could not start update download.', 'error');
  }
}

async function launchDownloadedUpdate() {
  try {
    const res = await fetch('/api/updates/install', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ close_app: true }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      if (typeof showToast === 'function') showToast(data.message || 'Open the folder to run the installer.', 'error');
      return;
    }
    if (typeof showToast === 'function') showToast(data.message || 'Opening installer...');
  } catch (err) {
    if (typeof showToast === 'function') showToast('Could not open installer.', 'error');
  }
}

async function openUpdatesFolder() {
  try {
    const res = await fetch('/api/updates/open-folder', { method: 'POST' });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      if (typeof showToast === 'function') showToast(data.message || 'Could not open folder.', 'error');
    }
  } catch (err) {
    if (typeof showToast === 'function') showToast('Could not open folder.', 'error');
  }
}

function initUpdateChecker() {
  setTimeout(checkForUpdatesQuietly, 2500);
}

