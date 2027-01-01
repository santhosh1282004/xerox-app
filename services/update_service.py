"""Stage 1.5 self-update checker, SHA-256 verifier, DB backup, and installer launcher.

Uses only Python stdlib so it works identically across Windows Setup, Linux .deb,
and macOS .app with zero extra dependencies.
"""

import datetime
import hashlib
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

from config import APP_NAME, APP_VERSION, BACKUP_DIR, DB_PATH, GITHUB_REPO, IS_PACKAGED, UPDATES_DIR

_CHECK_CACHE_SECONDS = 6 * 3600
_REQUEST_TIMEOUT = 6.0
_DOWNLOAD_TIMEOUT = 30.0
_MAX_DOWNLOAD_BYTES = 350 * 1024 * 1024
_CHUNK_BYTES = 64 * 1024
_ALLOWED_HOSTS = {
    'github.com',
    'api.github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
}

_lock = threading.Lock()
_shutdown_callback = None

_check_state = {
    'status': 'idle',  # idle | up_to_date | available | no_release | offline | error
    'current_version': APP_VERSION,
    'latest_version': '',
    'release_name': '',
    'release_notes': '',
    'release_url': f'https://github.com/{GITHUB_REPO}/releases/latest',
    'asset_name': '',
    'asset_url': '',
    'asset_size': 0,
    'expected_sha256': '',
    'has_sha256': False,
    'checked_at': '',
    'checked_ts': 0.0,
    'error': '',
}

_dl_state = {
    'state': 'idle',  # idle | downloading | verifying | backing_up | ready | error
    'downloaded_bytes': 0,
    'total_bytes': 0,
    'progress_pct': 0,
    'verified': False,
    'sha256': '',
    'backup_file': '',
    'installer_path': '',
    'error': '',
}


def set_shutdown_callback(fn):
    """Register a clean desktop shutdown callback (used after launching an installer)."""
    global _shutdown_callback
    _shutdown_callback = fn


def parse_version(raw):
    """Parse semver-like strings ('v1.2.3', '1.2', '1.2.3-beta') into an int tuple."""
    text = (raw or '').strip().lstrip('vV')
    nums = [int(p) for p in re.findall(r'\d+', text)[:4]]
    return tuple(nums) if nums else (0, 0, 0)


def is_newer_version(latest_raw, current_raw=APP_VERSION):
    """Return True if latest_raw is strictly higher than current_raw."""
    lat = list(parse_version(latest_raw))
    cur = list(parse_version(current_raw))
    width = max(len(lat), len(cur), 3)
    lat.extend([0] * (width - len(lat)))
    cur.extend([0] * (width - len(cur)))
    return tuple(lat) > tuple(cur)


def get_platform_asset_name():
    """Return the GitHub Release asset name matching the current operating system."""
    if sys.platform == 'win32':
        return 'BillPay-Windows-Setup.exe'
    if sys.platform == 'darwin':
        return 'BillPay-macOS.zip'
    return 'BillPay-Linux.deb'


def _is_allowed_url(url):
    try:
        parsed = urllib.parse.urlparse(url or '')
        if parsed.scheme.lower() != 'https':
            return False
        host = (parsed.hostname or '').lower()
        return host in _ALLOWED_HOSTS or host.endswith('.githubusercontent.com')
    except Exception:
        return False


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Allow redirects strictly to HTTPS GitHub asset hosts."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _is_allowed_url(newurl):
            raise urllib.error.URLError(f'Blocked redirect to untrusted host: {newurl}')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _http_open(url, timeout=_REQUEST_TIMEOUT, accept='application/vnd.github+json'):
    if not _is_allowed_url(url):
        raise ValueError(f'Refusing untrusted download URL: {url}')
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': f'BillPay/{APP_VERSION}',
            'Accept': accept,
        },
    )
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    return opener.open(req, timeout=timeout)


def _extract_sha256_from_sums_text(text, target_name):
    target_low = target_name.lower()
    for line in (text or '').splitlines():
        m = re.match(r'^\s*([0-9a-fA-F]{64})\s+\*?(.+?)\s*$', line)
        if m:
            fname = os.path.basename(m.group(2).strip()).lower()
            if fname == target_low:
                return m.group(1).lower()
    return ''


def _resolve_expected_sha256(assets, target_asset, target_name):
    """Check GitHub asset digest first, then SHA256SUMS*.txt assets in the same release."""
    raw_digest = str((target_asset or {}).get('digest') or '').strip()
    if raw_digest.lower().startswith('sha256:'):
        hex_part = raw_digest.split(':', 1)[1].strip().lower()
        if re.fullmatch(r'[0-9a-f]{64}', hex_part):
            return hex_part

    for asset in assets or []:
        name = str(asset.get('name') or '')
        if re.fullmatch(r'SHA256SUMS.*\.txt', name, flags=re.IGNORECASE):
            url = asset.get('browser_download_url') or ''
            size = int(asset.get('size') or 0)
            if size > 65536 or not _is_allowed_url(url):
                continue
            try:
                with _http_open(url, timeout=_REQUEST_TIMEOUT, accept='text/plain') as resp:
                    txt = resp.read(65536).decode('utf-8', errors='replace')
                found = _extract_sha256_from_sums_text(txt, target_name)
                if found:
                    return found
            except Exception:
                continue
    return ''


def _clean_release_notes(body):
    lines = []
    for raw in (body or '').splitlines():
        line = raw.strip()
        if not line:
            continue
        lines.append(line)
        if len(lines) >= 12:
            break
    text = '\n'.join(lines)
    return text[:600] + ('...' if len(text) > 600 else '')


def _build_status_payload():
    with _lock:
        payload = {
            k: v for k, v in _check_state.items()
            if k not in ('checked_ts', 'asset_url', 'expected_sha256')
        }
        payload['is_packaged'] = IS_PACKAGED
        payload['platform'] = sys.platform
        payload['download'] = dict(_dl_state)
        return payload


def get_update_status():
    """Return cached update check status and live download state (no network call)."""
    return _build_status_payload()


def check_for_updates(force=False):
    """Query GitHub Releases latest endpoint (cached 6h unless force=True)."""
    now = time.monotonic()
    with _lock:
        if (
            not force
            and _check_state['checked_ts'] > 0
            and (now - _check_state['checked_ts']) < _CHECK_CACHE_SECONDS
            and _check_state['status'] in ('up_to_date', 'available', 'no_release')
        ):
            return _build_status_payload()

    api_url = f'https://api.github.com/repos/{GITHUB_REPO}/releases/latest'
    stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
    target_name = get_platform_asset_name()

    try:
        with _http_open(api_url, timeout=_REQUEST_TIMEOUT) as resp:
            data = json.loads(resp.read().decode('utf-8'))

        tag = str(data.get('tag_name') or '').strip()
        rel_name = str(data.get('name') or tag).strip()
        rel_url = str(data.get('html_url') or f'https://github.com/{GITHUB_REPO}/releases/latest').strip()
        notes = _clean_release_notes(data.get('body') or '')
        assets = data.get('assets') or []
        matched = next(
            (a for a in assets if str(a.get('name') or '').lower() == target_name.lower()),
            None,
        )

        if not tag or not is_newer_version(tag, APP_VERSION):
            with _lock:
                _check_state.update({
                    'status': 'up_to_date',
                    'current_version': APP_VERSION,
                    'latest_version': tag.lstrip('vV') or APP_VERSION,
                    'release_name': rel_name,
                    'release_notes': notes,
                    'release_url': rel_url,
                    'asset_name': target_name,
                    'asset_url': '',
                    'asset_size': 0,
                    'expected_sha256': '',
                    'has_sha256': False,
                    'checked_at': stamp,
                    'checked_ts': now,
                    'error': '',
                })
            return _build_status_payload()

        asset_url = str((matched or {}).get('browser_download_url') or '')
        asset_size = int((matched or {}).get('size') or 0)
        sha_hex = _resolve_expected_sha256(assets, matched, target_name) if matched else ''

        with _lock:
            _check_state.update({
                'status': 'available',
                'current_version': APP_VERSION,
                'latest_version': tag.lstrip('vV'),
                'release_name': rel_name,
                'release_notes': notes,
                'release_url': rel_url,
                'asset_name': target_name,
                'asset_url': asset_url if _is_allowed_url(asset_url) else '',
                'asset_size': asset_size,
                'expected_sha256': sha_hex,
                'has_sha256': bool(sha_hex),
                'checked_at': stamp,
                'checked_ts': now,
                'error': '' if matched else f'Release found, but {target_name} is not attached yet.',
            })
        return _build_status_payload()

    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            with _lock:
                _check_state.update({
                    'status': 'no_release',
                    'current_version': APP_VERSION,
                    'latest_version': APP_VERSION,
                    'checked_at': stamp,
                    'checked_ts': now,
                    'error': '',
                })
            return _build_status_payload()
        err_msg = 'GitHub rate limit reached. Try again later.' if exc.code == 403 else f'Update check returned HTTP {exc.code}.'
        with _lock:
            _check_state.update({
                'status': 'error',
                'checked_at': stamp,
                'checked_ts': now,
                'error': err_msg,
            })
        return _build_status_payload()

    except Exception as exc:
        low = str(exc).lower()
        is_offline = any(
            k in low for k in ('urlopen', 'timed out', 'timeout', 'temporary failure', 'name or service', 'network', 'connection', 'errno -2', 'errno -3')
        )
        with _lock:
            _check_state.update({
                'status': 'offline' if is_offline else 'error',
                'checked_at': stamp,
                'checked_ts': 0.0 if is_offline else now,
                'error': 'No internet connection.' if is_offline else str(exc)[:180],
            })
        return _build_status_payload()


def _create_pre_update_db_backup(version_tag):
    """Create a WAL-safe backup of billpay.db before opening the installer."""
    if not os.path.exists(DB_PATH):
        return ''
    os.makedirs(BACKUP_DIR, exist_ok=True)
    safe_ver = re.sub(r'[^0-9A-Za-z._-]', '_', version_tag or 'update')
    stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
    backup_name = f'before_update_v{safe_ver}_{stamp}.db'
    backup_path = os.path.join(BACKUP_DIR, backup_name)

    src = sqlite3.connect(DB_PATH, timeout=10.0)
    dst = sqlite3.connect(backup_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()
    return backup_name


def _run_download_worker(asset_name, asset_url, total_hint, expected_sha, latest_version):
    part_path = ''
    try:
        os.makedirs(UPDATES_DIR, exist_ok=True)
        safe_name = os.path.basename(asset_name)
        final_path = os.path.join(UPDATES_DIR, safe_name)
        part_path = final_path + '.part'
        if os.path.exists(part_path):
            os.remove(part_path)

        hasher = hashlib.sha256()
        downloaded = 0
        with _http_open(asset_url, timeout=_DOWNLOAD_TIMEOUT, accept='application/octet-stream') as resp:
            cl = int(resp.headers.get('Content-Length') or 0)
            total = cl if cl > 0 else total_hint
            if total > _MAX_DOWNLOAD_BYTES:
                raise ValueError('Update file exceeds safe size limit.')
            with _lock:
                _dl_state['total_bytes'] = total

            with open(part_path, 'wb') as out_f:
                while True:
                    chunk = resp.read(_CHUNK_BYTES)
                    if not chunk:
                        break
                    downloaded += len(chunk)
                    if downloaded > _MAX_DOWNLOAD_BYTES:
                        raise ValueError('Update file exceeds safe size limit.')
                    out_f.write(chunk)
                    hasher.update(chunk)
                    pct = min(99, int((downloaded * 100) / total)) if total > 0 else 0
                    with _lock:
                        _dl_state['downloaded_bytes'] = downloaded
                        _dl_state['progress_pct'] = pct

        with _lock:
            _dl_state['state'] = 'verifying'
            _dl_state['progress_pct'] = 99

        actual_sha = hasher.hexdigest().lower()
        if expected_sha and actual_sha != expected_sha.lower():
            raise ValueError('SHA-256 safety check failed. Download was deleted.')

        os.replace(part_path, final_path)
        part_path = ''

        with _lock:
            _dl_state['state'] = 'backing_up'

        backup_file = ''
        try:
            backup_file = _create_pre_update_db_backup(latest_version)
        except Exception:
            backup_file = ''

        with _lock:
            _dl_state.update({
                'state': 'ready',
                'downloaded_bytes': downloaded,
                'total_bytes': downloaded if downloaded > 0 else total_hint,
                'progress_pct': 100,
                'verified': bool(expected_sha),
                'sha256': actual_sha,
                'backup_file': backup_file,
                'installer_path': final_path,
                'error': '',
            })
    except Exception as exc:
        if part_path and os.path.exists(part_path):
            try:
                os.remove(part_path)
            except Exception:
                pass
        with _lock:
            _dl_state.update({
                'state': 'error',
                'error': str(exc)[:220],
            })


def start_update_download():
    """Start downloading the verified release asset for this OS in a background thread."""
    with _lock:
        if _dl_state['state'] in ('downloading', 'verifying', 'backing_up'):
            return True, 'Download already running.', _build_status_payload()
        if _check_state['status'] != 'available':
            return False, 'No new update is available yet.', _build_status_payload()
        asset_name = _check_state['asset_name']
        asset_url = _check_state['asset_url']
        asset_size = int(_check_state['asset_size'] or 0)
        expected_sha = _check_state['expected_sha256']
        latest_version = _check_state['latest_version']
        if not asset_url or not _is_allowed_url(asset_url):
            return False, f'{asset_name} is not attached to this release yet.', _build_status_payload()
        _dl_state.update({
            'state': 'downloading',
            'downloaded_bytes': 0,
            'total_bytes': asset_size,
            'progress_pct': 0,
            'verified': False,
            'sha256': '',
            'backup_file': '',
            'installer_path': '',
            'error': '',
        })

    t = threading.Thread(
        target=_run_download_worker,
        args=(asset_name, asset_url, asset_size, expected_sha, latest_version),
        name='billpay-updater-dl',
        daemon=True,
    )
    t.start()
    return True, 'Downloading update...', _build_status_payload()


def _is_inside_updates_dir(path):
    try:
        root = os.path.realpath(UPDATES_DIR)
        target = os.path.realpath(path)
        return os.path.commonpath([root, target]) == root and os.path.isfile(target)
    except Exception:
        return False


def open_downloaded_installer(close_app=True):
    """Open the verified OS installer and optionally close Bill Pay cleanly."""
    with _lock:
        state = _dl_state['state']
        path = _dl_state['installer_path']

    if state != 'ready' or not _is_inside_updates_dir(path):
        return False, 'Update installer is not downloaded yet.'

    try:
        if sys.platform == 'win32':
            os.startfile(path)  # type: ignore[attr-defined]
            will_close = bool(close_app and IS_PACKAGED and _shutdown_callback)
            msg = f'Opening {os.path.basename(path)}. Closing {APP_NAME} so Setup can update.' if will_close else f'Opening {os.path.basename(path)}.'
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', '-R', path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            will_close = False
            msg = 'Opened the new zip in Finder. Close Bill Pay, unzip it, and drag BillPay.app into Applications.'
        else:
            if shutil.which('xdg-open'):
                subprocess.Popen(['xdg-open', path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            else:
                return False, f'Saved update to {path}. Open it with your software installer.'
            will_close = bool(close_app and IS_PACKAGED and _shutdown_callback)
            msg = f'Opening {os.path.basename(path)} in your installer.'
    except Exception as exc:
        return False, f'Could not open installer automatically ({str(exc)[:140]}). Open folder: {UPDATES_DIR}'

    if will_close and _shutdown_callback:
        threading.Timer(0.8, _shutdown_callback).start()
    return True, msg


def open_updates_folder():
    """Open the local updates download folder in the OS file manager."""
    os.makedirs(UPDATES_DIR, exist_ok=True)
    try:
        if sys.platform == 'win32':
            os.startfile(UPDATES_DIR)  # type: ignore[attr-defined]
        elif sys.platform == 'darwin':
            subprocess.Popen(['open', UPDATES_DIR], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        elif shutil.which('xdg-open'):
            subprocess.Popen(['xdg-open', UPDATES_DIR], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        else:
            return False, f'Updates folder: {UPDATES_DIR}'
        return True, f'Opened {UPDATES_DIR}'
    except Exception as exc:
        return False, str(exc)[:160]
