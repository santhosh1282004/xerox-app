"""Google OAuth 2.0 Sign-In, Gmail API PDF sender, and event-driven Drive auto-backup."""

import base64
import datetime
import html as _html
import io
import json
import os
import socket
import sqlite3
import threading
import time
import urllib.parse
import webbrowser
import wsgiref.simple_server
import wsgiref.util

from config import (
    BACKUP_DIR,
    DB_PATH,
    GOOGLE_CLIENT_SECRET_PATH,
    GOOGLE_SYNC_STATE_PATH,
    GOOGLE_TOKEN_PATH,
    SHOP_LOGO_PATH,
    UPLOAD_DIR,
)

# Google sometimes normalizes 'userinfo.email' <-> 'email' on token exchange.
os.environ.setdefault('OAUTHLIB_RELAX_TOKEN_SCOPE', '1')

GOOGLE_SCOPES = [
    'openid',
    'https://www.googleapis.com/auth/userinfo.email',
    'https://www.googleapis.com/auth/gmail.send',
    'https://www.googleapis.com/auth/drive.file',
]

DRIVE_BACKUP_FOLDER_NAME = 'Bill Pay Backups'
DRIVE_BACKUP_FILE_NAME = 'billpay_backup.db'
DRIVE_LOGO_FILE_NAME = 'billpay_logo.png'
DRIVE_HISTORY_PREFIX = 'billpay_backup_history_'
MAX_HISTORY_COPIES = 3
HISTORY_INTERVAL_SECONDS = 600
DEBOUNCE_SECONDS = 3.0
OFFLINE_RETRY_SECONDS = 30.0

_state_lock = threading.Lock()
_sync_event = threading.Event()
_worker_started = False
_auth_thread = None
_auth_generation = 0
_auth_state = 'idle'  # idle | connecting | error
_auth_error = ''

_db_stats_cache = {'ts': 0.0, 'size': 0, 'tables': 0, 'rows': 0}

_BUSINESS_TABLES = (
    'income', 'expense', 'bill', 'customers', 'product', 'income_types', 'expense_types',
)
_dirty_version = 0
_uploaded_version = 0
_sync_status = 'not_connected'  # not_connected | synced | syncing | pending | offline | cloud_found | account_mismatch | manual | error
_sync_error = ''
_sync_meta = {
    'email': '',
    'last_backup_email': '',
    'auto_backup': True,
    'last_backup_at': '',
    'last_backup_size': 0,
    'last_backup_rows': 0,
    'last_backup_business_rows': 0,
    'last_backup_tables': 0,
    'pending': False,
    'pending_changes': 0,
    'cloud_backup_found': False,
    'account_mismatch': False,
    'overwrite_confirm_required': False,
    'cloud_file_size': 0,
    'cloud_modified_at': '',
    'backup_history_count': 0,
    'last_history_at': '',
    'drive_folder_id': '',
    'drive_file_id': '',
}

_META_KEYS = (
    'email', 'last_backup_email', 'auto_backup', 'last_backup_at', 'last_backup_size',
    'last_backup_rows', 'last_backup_business_rows', 'last_backup_tables', 'pending', 'pending_changes',
    'cloud_backup_found', 'account_mismatch', 'overwrite_confirm_required', 'cloud_file_size', 'cloud_modified_at',
    'backup_history_count', 'last_history_at',
    'drive_folder_id', 'drive_file_id',
)


def _now_str():
    return datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')


def _is_auto_sync_disabled():
    return os.environ.get('BILLPAY_DISABLE_AUTO_SYNC') == '1'


def _load_sync_meta():
    global _sync_meta, _dirty_version
    if not os.path.exists(GOOGLE_SYNC_STATE_PATH):
        return
    try:
        with open(GOOGLE_SYNC_STATE_PATH, 'r', encoding='utf-8') as f:
            raw = json.load(f)
        if isinstance(raw, dict):
            with _state_lock:
                for k in _META_KEYS:
                    if k in raw:
                        _sync_meta[k] = raw[k]
                # Backfill owner email once for existing users upgrading from older state JSON
                if not _sync_meta.get('last_backup_email') and _sync_meta.get('last_backup_at') and _sync_meta.get('email'):
                    _sync_meta['last_backup_email'] = _sync_meta['email']
                if _sync_meta.get('pending') and _dirty_version == _uploaded_version:
                    _dirty_version += 1
    except Exception:
        pass


def _save_sync_meta():
    try:
        os.makedirs(os.path.dirname(GOOGLE_SYNC_STATE_PATH), exist_ok=True)
        with _state_lock:
            payload = dict(_sync_meta)
        with open(GOOGLE_SYNC_STATE_PATH, 'w', encoding='utf-8') as f:
            json.dump(payload, f, indent=2)
    except Exception:
        pass


def _set_private_file_mode(path):
    try:
        os.chmod(path, 0o600)
    except Exception:
        pass


def _has_client_secret():
    return os.path.exists(GOOGLE_CLIENT_SECRET_PATH)


def _has_token():
    return os.path.exists(GOOGLE_TOKEN_PATH)


def _is_internet_available(timeout=2.0):
    try:
        with socket.create_connection(('www.googleapis.com', 443), timeout=timeout):
            return True
    except OSError:
        return False


def _save_credentials(creds):
    os.makedirs(os.path.dirname(GOOGLE_TOKEN_PATH), exist_ok=True)
    with open(GOOGLE_TOKEN_PATH, 'w', encoding='utf-8') as f:
        f.write(creds.to_json())
    _set_private_file_mode(GOOGLE_TOKEN_PATH)


def _load_credentials(allow_refresh=True):
    """Load saved Google OAuth credentials from disk and refresh quietly if expired."""
    if not _has_token():
        return None
    from google.oauth2.credentials import Credentials
    from google.auth.transport.requests import Request

    creds = Credentials.from_authorized_user_file(GOOGLE_TOKEN_PATH, GOOGLE_SCOPES)
    if creds and creds.expired and creds.refresh_token and allow_refresh:
        creds.refresh(Request())
        _save_credentials(creds)
    if creds and creds.valid:
        return creds
    if creds and creds.refresh_token and not allow_refresh:
        return creds
    return None


def is_google_connected():
    """Return True if a Google OAuth token file is saved (even while offline)."""
    return _has_token() and _has_client_secret()


def _fetch_account_email(creds):
    try:
        from googleapiclient.discovery import build
        svc = build('oauth2', 'v2', credentials=creds, cache_discovery=False)
        info = svc.userinfo().get().execute()
        return (info.get('email') or '').strip()
    except Exception:
        return ''


def _ensure_backup_folder(drive_svc):
    with _state_lock:
        folder_id = _sync_meta.get('drive_folder_id') or ''
    if folder_id:
        try:
            meta = drive_svc.files().get(fileId=folder_id, fields='id, trashed').execute()
            if meta and not meta.get('trashed'):
                return folder_id
        except Exception:
            pass

    q = (
        f"name = '{DRIVE_BACKUP_FOLDER_NAME}' "
        "and mimeType = 'application/vnd.google-apps.folder' "
        "and trashed = false"
    )
    res = drive_svc.files().list(q=q, spaces='drive', fields='files(id, name)', pageSize=5).execute()
    files = res.get('files') or []
    if files:
        folder_id = files[0]['id']
    else:
        created = drive_svc.files().create(
            body={'name': DRIVE_BACKUP_FOLDER_NAME, 'mimeType': 'application/vnd.google-apps.folder'},
            fields='id',
        ).execute()
        folder_id = created['id']

    with _state_lock:
        _sync_meta['drive_folder_id'] = folder_id
    _save_sync_meta()
    return folder_id


def _create_sqlite_snapshot():
    """Make a consistent WAL-safe SQLite copy of all tables via online backup()."""
    os.makedirs(BACKUP_DIR, exist_ok=True)
    snap_path = os.path.join(BACKUP_DIR, DRIVE_BACKUP_FILE_NAME)
    tmp_path = snap_path + '.tmp'
    if os.path.exists(tmp_path):
        os.remove(tmp_path)

    src = sqlite3.connect(DB_PATH, timeout=10.0)
    dst = sqlite3.connect(tmp_path)
    try:
        src.backup(dst)
    finally:
        dst.close()
        src.close()

    os.replace(tmp_path, snap_path)
    return snap_path, os.path.getsize(snap_path)


def _format_drive_mtime(iso_str):
    if not iso_str:
        return ''
    try:
        dt = datetime.datetime.fromisoformat(iso_str.replace('Z', '+00:00')).astimezone()
        return dt.strftime('%Y-%m-%d %H:%M:%S')
    except Exception:
        return str(iso_str)[:19].replace('T', ' ')


def _get_db_file_stats(path):
    """Return (size_bytes, table_count, row_count) for a SQLite database file."""
    if not path or not os.path.exists(path):
        return 0, 0, 0
    size_bytes = os.path.getsize(path)
    tables = 0
    rows = 0
    conn = None
    try:
        conn = sqlite3.connect(f'file:{path}?mode=ro', uri=True, timeout=5.0)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
        names = [r[0] for r in cur.fetchall()]
        tables = len(names)
        for name in names:
            safe_name = name.replace('"', '""')
            cur.execute(f'SELECT COUNT(*) FROM "{safe_name}";')
            rows += int(cur.fetchone()[0] or 0)
    except Exception:
        pass
    finally:
        if conn:
            conn.close()
    return size_bytes, tables, rows


def _get_db_business_rows(path):
    """Count rows in core shop tables (excludes singleton settings rows)."""
    if not path or not os.path.exists(path):
        return 0
    total = 0
    conn = None
    try:
        conn = sqlite3.connect(f'file:{path}?mode=ro', uri=True, timeout=5.0)
        cur = conn.cursor()
        cur.execute("SELECT name FROM sqlite_master WHERE type='table';")
        existing = {r[0] for r in cur.fetchall()}
        for name in _BUSINESS_TABLES:
            if name in existing:
                cur.execute(f'SELECT COUNT(*) FROM "{name}";')
                total += int(cur.fetchone()[0] or 0)
    except Exception:
        pass
    finally:
        if conn:
            conn.close()
    return total


def _is_shrink_overwrite_risk(local_biz_rows, snap_size, cloud_size, last_biz_rows=0):
    """Return True if upload would replace a larger/populated Drive DB with an empty or much smaller DB."""
    if cloud_size <= 0:
        return False
    if local_biz_rows == 0 and (cloud_size > snap_size + 1024 or last_biz_rows > 0):
        return True
    if cloud_size >= 65536 and snap_size < cloud_size * 0.75:
        return True
    return False


def _replace_db_file_safely(tmp_path, target_path):
    """Replace live SQLite DB safely across Linux, macOS, and Windows file locks."""
    last_err = None
    # Try flushing WAL first so sidecars are quiet before replacement.
    try:
        c = sqlite3.connect(target_path, timeout=5.0)
        try:
            c.execute('PRAGMA wal_checkpoint(TRUNCATE);').fetchall()
        finally:
            c.close()
    except Exception:
        pass

    for attempt in range(3):
        try:
            for sidecar in (f'{target_path}-wal', f'{target_path}-shm'):
                if os.path.exists(sidecar):
                    os.remove(sidecar)
            os.replace(tmp_path, target_path)
            return
        except (PermissionError, OSError) as exc:
            last_err = exc
            time.sleep(0.2 * (attempt + 1))

    # Windows fallback: overwrite DB contents via SQLite online backup API (works with WAL/readers).
    try:
        src = sqlite3.connect(tmp_path, timeout=10.0)
        dst = sqlite3.connect(target_path, timeout=10.0)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
    except Exception:
        raise last_err


def _get_local_db_stats(force=False):
    now = time.time()
    if not force and (now - _db_stats_cache['ts']) < 5.0:
        return _db_stats_cache['size'], _db_stats_cache['tables'], _db_stats_cache['rows']
    size_b, tables, rows = _get_db_file_stats(DB_PATH)
    _db_stats_cache.update({'ts': now, 'size': size_b, 'tables': tables, 'rows': rows})
    return size_b, tables, rows


def _inspect_cloud_backup(creds):
    """Check if Bill Pay Backups/billpay_backup.db already exists on Google Drive."""
    try:
        from googleapiclient.discovery import build
        drive_svc = build('drive', 'v3', credentials=creds, cache_discovery=False)
        fq = (
            f"name = '{DRIVE_BACKUP_FOLDER_NAME}' "
            "and mimeType = 'application/vnd.google-apps.folder' "
            "and trashed = false"
        )
        fres = drive_svc.files().list(q=fq, spaces='drive', fields='files(id)', pageSize=5).execute()
        folders = fres.get('files') or []
        if not folders:
            return {'exists': False, 'folder_id': '', 'file_id': '', 'size': 0, 'modified_at': ''}
        folder_id = folders[0]['id']
        q = (
            f"name = '{DRIVE_BACKUP_FILE_NAME}' "
            f"and '{folder_id}' in parents "
            "and trashed = false"
        )
        res = drive_svc.files().list(
            q=q, spaces='drive', fields='files(id, size, modifiedTime)', pageSize=5
        ).execute()
        files = res.get('files') or []
        if not files:
            return {'exists': False, 'folder_id': folder_id, 'file_id': '', 'size': 0, 'modified_at': ''}
        f0 = files[0]
        return {
            'exists': True,
            'folder_id': folder_id,
            'file_id': f0.get('id', ''),
            'size': int(f0.get('size') or 0),
            'modified_at': _format_drive_mtime(f0.get('modifiedTime', '')),
        }
    except Exception:
        return {'exists': False, 'folder_id': '', 'file_id': '', 'size': 0, 'modified_at': ''}


def _archive_existing_cloud_backup(drive_svc, folder_id, file_id, force_archive=False):
    """Copy the current Drive backup to a rolling history snapshot (keeps newest MAX_HISTORY_COPIES)."""
    try:
        with _state_lock:
            last_hist = _sync_meta.get('last_history_at') or ''
        should_copy = force_archive or not last_hist
        if not should_copy:
            try:
                prev_dt = datetime.datetime.strptime(last_hist, '%Y-%m-%d %H:%M:%S')
                should_copy = (datetime.datetime.now() - prev_dt).total_seconds() >= HISTORY_INTERVAL_SECONDS
            except Exception:
                should_copy = True
        if not should_copy:
            return

        stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
        hist_name = f'{DRIVE_HISTORY_PREFIX}{stamp}.db'
        drive_svc.files().copy(
            fileId=file_id,
            body={'name': hist_name, 'parents': [folder_id]},
            fields='id',
        ).execute()

        hq = (
            f"name contains '{DRIVE_HISTORY_PREFIX}' "
            f"and '{folder_id}' in parents "
            "and trashed = false"
        )
        res = drive_svc.files().list(
            q=hq,
            spaces='drive',
            orderBy='createdTime desc',
            fields='files(id, name, createdTime)',
            pageSize=20,
        ).execute()
        hist_files = res.get('files') or []
        for old_file in hist_files[MAX_HISTORY_COPIES:]:
            try:
                drive_svc.files().delete(fileId=old_file['id']).execute()
            except Exception:
                pass
        kept = min(len(hist_files), MAX_HISTORY_COPIES)
        with _state_lock:
            _sync_meta['backup_history_count'] = kept
            _sync_meta['last_history_at'] = _now_str()
    except Exception:
        pass


def perform_drive_backup(force=False, confirm_overwrite=False):
    """Upload the latest SQLite snapshot to Google Drive (updates in place + keeps 3 history copies)."""
    global _sync_status, _sync_error, _uploaded_version, _dirty_version
    if not is_google_connected():
        with _state_lock:
            _sync_status = 'not_connected'
        return False, 'Not signed in to Google.'

    with _state_lock:
        if not force and _sync_meta.get('account_mismatch'):
            _sync_status = 'account_mismatch'
            return False, 'Different Google account detected. Auto backup is paused.'
        if not force and not _sync_meta.get('auto_backup', True):
            _sync_status = 'manual'
            return False, 'Auto backup is OFF.'
        if not force and _sync_meta.get('cloud_backup_found'):
            _sync_status = 'cloud_found'
            return False, 'Cloud backup found. Restore it or click Backup Now.'
        was_mismatch = bool(_sync_meta.get('account_mismatch'))

    if not _is_internet_available():
        with _state_lock:
            _sync_status = 'offline'
            _sync_meta['pending'] = True
            _sync_error = 'No internet. Backup paused and will run when online.'
        _save_sync_meta()
        return False, _sync_error

    target_version = _dirty_version
    with _state_lock:
        _sync_status = 'syncing'
        _sync_error = ''

    try:
        creds = _load_credentials(allow_refresh=True)
        if not creds:
            with _state_lock:
                _sync_status = 'error'
                _sync_error = 'Google sign-in expired. Please sign in again.'
            return False, _sync_error

        from googleapiclient.discovery import build
        from googleapiclient.http import MediaFileUpload

        snap_path, snap_size = _create_sqlite_snapshot()
        _, snap_tables, snap_rows = _get_db_file_stats(snap_path)
        snap_biz_rows = _get_db_business_rows(snap_path)
        drive_svc = build('drive', 'v3', credentials=creds, cache_discovery=False)
        folder_id = _ensure_backup_folder(drive_svc)

        with _state_lock:
            file_id = _sync_meta.get('drive_file_id') or ''
            cached_cloud_size = int(_sync_meta.get('cloud_file_size') or 0)
            last_biz_rows = int(_sync_meta.get('last_backup_business_rows') or 0)

        media = MediaFileUpload(snap_path, mimetype='application/x-sqlite3', resumable=False)
        exists = False
        existing_cloud_size = cached_cloud_size
        if file_id:
            try:
                meta = drive_svc.files().get(fileId=file_id, fields='id, trashed, size').execute()
                exists = bool(meta and not meta.get('trashed'))
                if exists and meta.get('size') is not None:
                    existing_cloud_size = int(meta.get('size') or 0)
            except Exception:
                exists = False

        if not exists:
            q = (
                f"name = '{DRIVE_BACKUP_FILE_NAME}' "
                f"and '{folder_id}' in parents "
                "and trashed = false"
            )
            found = drive_svc.files().list(q=q, spaces='drive', fields='files(id, size)', pageSize=5).execute()
            if found.get('files'):
                f0 = found['files'][0]
                file_id = f0['id']
                if f0.get('size') is not None:
                    existing_cloud_size = int(f0.get('size') or 0)
                exists = True

        if exists and file_id:
            if not confirm_overwrite and _is_shrink_overwrite_risk(
                snap_biz_rows, snap_size, existing_cloud_size, last_biz_rows
            ):
                with _state_lock:
                    _sync_meta['drive_file_id'] = file_id
                    _sync_meta['cloud_file_size'] = existing_cloud_size
                    _sync_meta['cloud_backup_found'] = True
                    _sync_meta['overwrite_confirm_required'] = True
                    _sync_status = 'cloud_found'
                    _sync_error = (
                        'Safety pause: Google Drive has a larger backup while this PC looks empty '
                        'or much smaller. Restore from Cloud first, or confirm overwrite.'
                    )
                _save_sync_meta()
                return False, _sync_error

            _archive_existing_cloud_backup(
                drive_svc, folder_id, file_id, force_archive=(force or was_mismatch or confirm_overwrite)
            )
            updated = drive_svc.files().update(
                fileId=file_id, media_body=media, fields='id, size, modifiedTime'
            ).execute()
            file_id = updated['id']
            cloud_size = int(updated.get('size') or snap_size)
            cloud_mod = _format_drive_mtime(updated.get('modifiedTime', ''))
        else:
            created = drive_svc.files().create(
                body={'name': DRIVE_BACKUP_FILE_NAME, 'parents': [folder_id]},
                media_body=media,
                fields='id, size, modifiedTime',
            ).execute()
            file_id = created['id']
            cloud_size = int(created.get('size') or snap_size)
            cloud_mod = _format_drive_mtime(created.get('modifiedTime', ''))

        # Sync shop logo alongside DB (never delete an existing cloud logo just because this PC has none yet).
        try:
            lq = (
                f"name = '{DRIVE_LOGO_FILE_NAME}' "
                f"and '{folder_id}' in parents "
                "and trashed = false"
            )
            lfound = drive_svc.files().list(q=lq, spaces='drive', fields='files(id)', pageSize=5).execute()
            logo_files = lfound.get('files') or []
            if os.path.exists(SHOP_LOGO_PATH):
                logo_media = MediaFileUpload(SHOP_LOGO_PATH, mimetype='image/png', resumable=False)
                if logo_files:
                    drive_svc.files().update(fileId=logo_files[0]['id'], media_body=logo_media).execute()
                else:
                    drive_svc.files().create(
                        body={'name': DRIVE_LOGO_FILE_NAME, 'parents': [folder_id]},
                        media_body=logo_media,
                        fields='id',
                    ).execute()
        except Exception:
            pass

        now = _now_str()
        with _state_lock:
            _sync_meta['drive_file_id'] = file_id
            _sync_meta['last_backup_at'] = now
            if _sync_meta.get('email'):
                _sync_meta['last_backup_email'] = _sync_meta['email']
            _sync_meta['last_backup_size'] = snap_size
            _sync_meta['last_backup_rows'] = snap_rows
            _sync_meta['last_backup_business_rows'] = snap_biz_rows
            _sync_meta['last_backup_tables'] = snap_tables
            _sync_meta['cloud_file_size'] = cloud_size
            _sync_meta['cloud_modified_at'] = cloud_mod or now
            _sync_meta['cloud_backup_found'] = False
            _sync_meta['account_mismatch'] = False
            _sync_meta['overwrite_confirm_required'] = False
            _uploaded_version = max(_uploaded_version, target_version)
            if force:
                _uploaded_version = max(_uploaded_version, _dirty_version)
            still_dirty = _dirty_version > _uploaded_version
            _sync_meta['pending'] = still_dirty
            _sync_meta['pending_changes'] = max(1, _dirty_version - _uploaded_version) if still_dirty else 0
            if still_dirty:
                _sync_status = 'pending' if _sync_meta.get('auto_backup', True) else 'manual'
            else:
                _sync_status = 'synced' if _sync_meta.get('auto_backup', True) else 'manual'
            _sync_error = ''
        _save_sync_meta()
        return True, f'Backed up to Google Drive ({DRIVE_BACKUP_FOLDER_NAME}/{DRIVE_BACKUP_FILE_NAME})'
    except Exception as exc:
        err_msg = str(exc)
        offline_like = any(k in err_msg.lower() for k in ('connection', 'network', 'timed out', 'timeout', 'temporary failure', 'name or service'))
        with _state_lock:
            _sync_meta['pending'] = True
            _sync_status = 'offline' if offline_like else 'error'
            _sync_error = (
                'No internet. Backup paused and will run when online.'
                if offline_like
                else f'Backup failed: {err_msg[:180]}'
            )
        _save_sync_meta()
        return False, _sync_error


def restore_from_cloud():
    """Download Bill Pay Backups/billpay_backup.db, save a local safety copy, and restore safely."""
    global _sync_status, _sync_error, _uploaded_version
    if not is_google_connected():
        return False, 'Not signed in to Google.', ''

    if not _is_internet_available():
        return False, 'No internet. Connect to restore from Cloud.', ''

    tmp_path = ''
    try:
        creds = _load_credentials(allow_refresh=True)
        if not creds:
            return False, 'Google sign-in expired. Please sign in again.', ''

        cloud_info = _inspect_cloud_backup(creds)
        if not cloud_info.get('exists') or not cloud_info.get('file_id'):
            return False, 'No backup file found in Google Drive yet.', ''

        from googleapiclient.discovery import build
        from googleapiclient.http import MediaIoBaseDownload

        os.makedirs(BACKUP_DIR, exist_ok=True)
        tmp_path = os.path.join(BACKUP_DIR, 'restore_tmp.db')
        if os.path.exists(tmp_path):
            os.remove(tmp_path)

        drive_svc = build('drive', 'v3', credentials=creds, cache_discovery=False)
        req = drive_svc.files().get_media(fileId=cloud_info['file_id'])
        with open(tmp_path, 'wb') as out_f:
            downloader = MediaIoBaseDownload(out_f, req)
            done = False
            while not done:
                _, done = downloader.next_chunk()

        # Verify downloaded SQLite integrity before touching local DB
        check_conn = sqlite3.connect(tmp_path, timeout=5.0)
        try:
            res = check_conn.execute('PRAGMA integrity_check;').fetchone()
            if not res or str(res[0]).lower() != 'ok':
                raise ValueError('Cloud backup file failed integrity check.')
            tbls = {r[0] for r in check_conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table';"
            ).fetchall()}
            if not {'bill', 'income', 'admin_settings'}.issubset(tbls):
                raise ValueError('Cloud backup is missing required Bill Pay tables.')
        finally:
            check_conn.close()

        # Save a timestamped safety copy of current local database first
        stamp = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
        safety_name = f'before_restore_{stamp}.db'
        safety_path = os.path.join(BACKUP_DIR, safety_name)
        if os.path.exists(DB_PATH):
            src = sqlite3.connect(DB_PATH, timeout=10.0)
            dst = sqlite3.connect(safety_path)
            try:
                src.backup(dst)
            finally:
                dst.close()
                src.close()

        # Safely replace live SQLite DB (handles transient Windows file locks).
        _replace_db_file_safely(tmp_path, DB_PATH)
        tmp_path = ''

        # Restore shop logo from Drive if present (non-fatal if DB-only backup)
        try:
            lq = (
                f"name = '{DRIVE_LOGO_FILE_NAME}' "
                f"and '{cloud_info['folder_id']}' in parents "
                "and trashed = false"
            )
            lres = drive_svc.files().list(q=lq, spaces='drive', fields='files(id)', pageSize=5).execute()
            lfiles = lres.get('files') or []
            if lfiles:
                os.makedirs(UPLOAD_DIR, exist_ok=True)
                logo_tmp = SHOP_LOGO_PATH + '.tmp'
                lreq = drive_svc.files().get_media(fileId=lfiles[0]['id'])
                with open(logo_tmp, 'wb') as lf:
                    ld = MediaIoBaseDownload(lf, lreq)
                    ldone = False
                    while not ldone:
                        _, ldone = ld.next_chunk()
                os.replace(logo_tmp, SHOP_LOGO_PATH)
        except Exception:
            pass

        from repositories.database import init_db
        prev_disable = os.environ.get('BILLPAY_DISABLE_AUTO_SYNC')
        os.environ['BILLPAY_DISABLE_AUTO_SYNC'] = '1'
        try:
            init_db()
        finally:
            if prev_disable is None:
                os.environ.pop('BILLPAY_DISABLE_AUTO_SYNC', None)
            else:
                os.environ['BILLPAY_DISABLE_AUTO_SYNC'] = prev_disable

        db_size, db_tables, db_rows = _get_local_db_stats(force=True)
        db_biz_rows = _get_db_business_rows(DB_PATH)
        now = _now_str()
        with _state_lock:
            _sync_meta['drive_folder_id'] = cloud_info['folder_id']
            _sync_meta['drive_file_id'] = cloud_info['file_id']
            _sync_meta['cloud_backup_found'] = False
            _sync_meta['account_mismatch'] = False
            _sync_meta['overwrite_confirm_required'] = False
            if _sync_meta.get('email'):
                _sync_meta['last_backup_email'] = _sync_meta['email']
            _sync_meta['cloud_file_size'] = cloud_info['size'] or db_size
            _sync_meta['cloud_modified_at'] = cloud_info['modified_at'] or now
            _sync_meta['last_backup_at'] = cloud_info['modified_at'] or now
            _sync_meta['last_backup_size'] = db_size
            _sync_meta['last_backup_rows'] = db_rows
            _sync_meta['last_backup_business_rows'] = db_biz_rows
            _sync_meta['last_backup_tables'] = db_tables
            _sync_meta['pending'] = False
            _sync_meta['pending_changes'] = 0
            _uploaded_version = _dirty_version
            _sync_status = 'synced' if _sync_meta.get('auto_backup', True) else 'manual'
            _sync_error = ''
        _save_sync_meta()
        return True, f'Cloud data restored ({db_rows} rows). Local safety copy saved as {safety_name}.', safety_name
    except Exception as exc:
        return False, f'Restore failed: {str(exc)[:180]}', ''
    finally:
        if tmp_path and os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


def set_auto_backup(enabled):
    """Turn Google Drive Auto Backup ON or OFF."""
    global _sync_status
    flag = bool(enabled)
    with _state_lock:
        _sync_meta['auto_backup'] = flag
        if not is_google_connected():
            _sync_status = 'not_connected'
        elif _sync_meta.get('account_mismatch'):
            _sync_status = 'account_mismatch'
        elif _sync_meta.get('cloud_backup_found'):
            _sync_status = 'cloud_found'
        elif flag:
            if _sync_meta.get('pending') or not _sync_meta.get('last_backup_at'):
                _sync_status = 'pending'
                _sync_event.set()
            else:
                _sync_status = 'synced'
        else:
            _sync_status = 'manual'
    _save_sync_meta()
    msg = 'Auto backup turned ON.' if flag else 'Auto backup turned OFF. Use Backup Now to save.'
    return True, msg


def _sync_worker_loop():
    """Quiet background thread: uploads shortly after any DB edit, pauses offline, retries every 30s."""
    while True:
        _sync_event.wait(timeout=OFFLINE_RETRY_SECONDS)
        _sync_event.clear()

        if _is_auto_sync_disabled():
            continue
        if not is_google_connected():
            with _state_lock:
                _sync_status = 'not_connected'
            continue

        with _state_lock:
            if (
                not _sync_meta.get('auto_backup', True)
                or _sync_meta.get('cloud_backup_found')
                or _sync_meta.get('account_mismatch')
            ):
                continue
            needs_upload = bool(_dirty_version > _uploaded_version or _sync_meta.get('pending'))
        if not needs_upload:
            continue

        # Short debounce so multiple quick writes upload once
        time.sleep(DEBOUNCE_SECONDS)
        if _is_auto_sync_disabled() or not is_google_connected():
            continue
        with _state_lock:
            if (
                not _sync_meta.get('auto_backup', True)
                or _sync_meta.get('cloud_backup_found')
                or _sync_meta.get('account_mismatch')
            ):
                continue
        perform_drive_backup(force=False)


def ensure_sync_worker_started():
    """Start the Google Drive auto-backup daemon thread once per process."""
    global _worker_started, _sync_status
    _load_sync_meta()
    with _state_lock:
        if not is_google_connected():
            _sync_status = 'not_connected'
        elif _sync_meta.get('account_mismatch'):
            _sync_status = 'account_mismatch'
        elif _sync_meta.get('cloud_backup_found'):
            _sync_status = 'cloud_found'
        elif not _sync_meta.get('auto_backup', True):
            _sync_status = 'manual'
        elif _sync_meta.get('pending'):
            _sync_status = 'offline'
        elif _sync_meta.get('last_backup_at'):
            _sync_status = 'synced'
        else:
            _sync_status = 'pending'

        if _worker_started:
            return
        _worker_started = True
        t = threading.Thread(target=_sync_worker_loop, name='billpay-drive-sync', daemon=True)
        t.start()
        if (
            is_google_connected()
            and _sync_meta.get('auto_backup', True)
            and not _sync_meta.get('cloud_backup_found')
            and not _sync_meta.get('account_mismatch')
            and (_sync_meta.get('pending') or not _sync_meta.get('last_backup_at'))
        ):
            _sync_event.set()


def mark_backup_needed():
    """Called automatically by database.get_db() whenever ANY row is inserted, updated, or deleted."""
    global _dirty_version, _sync_status
    if _is_auto_sync_disabled():
        return
    _db_stats_cache['ts'] = 0.0
    should_wake = False
    with _state_lock:
        _dirty_version += 1
        _sync_meta['pending'] = True
        _sync_meta['pending_changes'] = int(_sync_meta.get('pending_changes') or 0) + 1
        if is_google_connected() and _sync_status != 'syncing':
            if _sync_meta.get('account_mismatch'):
                _sync_status = 'account_mismatch'
            elif _sync_meta.get('cloud_backup_found'):
                _sync_status = 'cloud_found'
            elif _sync_meta.get('auto_backup', True):
                if _sync_status != 'offline':
                    _sync_status = 'pending'
                should_wake = True
            else:
                _sync_status = 'manual'
    _save_sync_meta()
    if should_wake:
        _sync_event.set()


def get_google_status():
    """Return non-secret Google login and Drive sync status for Shop & Mail Settings UI."""
    connected = is_google_connected()
    local_size, local_tables, local_rows = _get_local_db_stats()
    with _state_lock:
        auto_on = bool(_sync_meta.get('auto_backup', True))
        status = _sync_status if connected else 'not_connected'
        if connected and status not in ('syncing', 'offline', 'error', 'cloud_found', 'account_mismatch'):
            if not auto_on:
                status = 'manual'
            elif _sync_meta.get('pending'):
                status = 'pending'
            elif _sync_meta.get('last_backup_at'):
                status = 'synced'
        last_size = int(_sync_meta.get('last_backup_size') or 0)
        pending_changes = int(_sync_meta.get('pending_changes') or 0) if connected else 0
        pending_flag = bool(_sync_meta.get('pending')) if connected else False
        if pending_flag and pending_changes == 0:
            pending_changes = 1
        pending_bytes = max(0, local_size - last_size) if (pending_flag and last_size > 0) else 0
        return {
            'has_client_secret': _has_client_secret(),
            'connected': connected,
            'email': _sync_meta.get('email', '') if connected else '',
            'last_backup_email': _sync_meta.get('last_backup_email', ''),
            'auto_backup': auto_on,
            'auth_state': _auth_state,
            'auth_error': _auth_error,
            'sync_status': status,
            'sync_error': _sync_error if connected else '',
            'pending': pending_flag,
            'pending_changes': pending_changes,
            'pending_bytes': pending_bytes,
            'last_backup_at': _sync_meta.get('last_backup_at', ''),
            'last_backup_size': last_size,
            'last_backup_rows': int(_sync_meta.get('last_backup_rows') or 0),
            'last_backup_business_rows': int(_sync_meta.get('last_backup_business_rows') or 0),
            'last_backup_tables': int(_sync_meta.get('last_backup_tables') or 0),
            'local_db_size': local_size,
            'local_rows': local_rows,
            'local_tables': local_tables,
            'cloud_backup_found': bool(_sync_meta.get('cloud_backup_found')) if connected else False,
            'account_mismatch': bool(_sync_meta.get('account_mismatch')) if connected else False,
            'overwrite_confirm_required': bool(_sync_meta.get('overwrite_confirm_required')) if connected else False,
            'cloud_file_size': int(_sync_meta.get('cloud_file_size') or last_size) if connected else 0,
            'cloud_modified_at': _sync_meta.get('cloud_modified_at', '') if connected else '',
            'backup_history_count': int(_sync_meta.get('backup_history_count') or 0) if connected else 0,
            'folder_name': DRIVE_BACKUP_FOLDER_NAME,
            'file_name': DRIVE_BACKUP_FILE_NAME,
        }


def render_oauth_callback_html(success=True, email='', error_msg=''):
    """Return a clean, offline, Light/Dark-aware Bill Pay HTML page for the Google OAuth browser tab."""
    safe_email = _html.escape((email or '').strip())
    safe_err = _html.escape((error_msg or 'Google sign-in was cancelled or could not be completed.').strip())
    favicon_uri = (
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E"
        "%3Cpath d='M18 8H43C56 8 63 14.5 63 22C63 28.5 58 33.5 50 35C59 36.5 65 42.5 65 50.5C65 59.5 58 66 44 66H18Z' fill='%23008CF0'/%3E"
        "%3Cpath d='M34 35H60C75.5 35 85 44 85 56.5C85 69 75.5 78 60 78H50V94H34Z' fill='%234BE6A1'/%3E"
        "%3Cpath d='M34 35H50C59 36.5 65 42.5 65 50.5C65 59.5 58 66 44 66H34Z' fill='%23043B6E'/%3E%3C/svg%3E"
    )

    if success:
        page_title = 'Signed In — Bill Pay'
        badge_cls = 'icon-ok'
        badge_svg = '<svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'
        heading = 'Thank you for signing in!'
        subtitle = (
            'You are now connected to <strong>Bill Pay</strong> with your Google account. '
            'Gmail bill delivery and auto Drive backup are ready.'
        )
        account_pill = (
            f'<div class="pill pill-ok"><span class="dot"></span><span>{safe_email}</span></div>'
            if safe_email else ''
        )
        hint_text = 'Click × on the tab or press Ctrl + W to close.'
        features_html = """
        <div class="features">
          <div class="feat">
            <span class="feat-dot dot-blue"></span>
            <span>Bill PDF emails via Gmail</span>
          </div>
          <div class="feat">
            <span class="feat-dot dot-green"></span>
            <span>Auto backup to Google Drive</span>
          </div>
        </div>
        """
    else:
        page_title = 'Sign-In Cancelled — Bill Pay'
        badge_cls = 'icon-err'
        badge_svg = '<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>'
        heading = 'Sign-in was not completed'
        subtitle = f'{safe_err}'
        account_pill = '<div class="pill pill-err">Connection paused</div>'
        hint_text = 'Click × on the tab or press Ctrl + W, then try again.'
        features_html = ''

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>{page_title}</title>
  <link rel="icon" type="image/svg+xml" href="{favicon_uri}">
  <style>
    :root {{
      --bg: #f1f5f9;
      --bg-glow: rgba(0, 140, 240, 0.10);
      --card: #ffffff;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #475569;
      --subtle: #64748b;
      --bill: #002b66;
      --pay: #0099ff;
      --tagline: #33526e;
      --ok-bg: #ecfdf5;
      --ok-fg: #059669;
      --ok-bd: #a7f3d0;
      --err-bg: #fef2f2;
      --err-fg: #dc2626;
      --err-bd: #fecaca;
      --chip-bg: #f8fafc;
      --btn-bg: #0f172a;
      --btn-fg: #ffffff;
      --btn-hover: #1e293b;
      --shadow: 0 24px 60px -20px rgba(15, 23, 42, 0.18);
    }}
    @media (prefers-color-scheme: dark) {{
      :root {{
        --bg: #0b0b0d;
        --bg-glow: rgba(56, 189, 248, 0.12);
        --card: #16161a;
        --border: #2a2a32;
        --text: #f4f4f5;
        --muted: #a1a1aa;
        --subtle: #71717a;
        --bill: #3b82f6;
        --pay: #38bdf8;
        --tagline: #94a3b8;
        --ok-bg: rgba(16, 185, 129, 0.14);
        --ok-fg: #34d399;
        --ok-bd: rgba(16, 185, 129, 0.32);
        --err-bg: rgba(239, 68, 68, 0.14);
        --err-fg: #f87171;
        --err-bd: rgba(239, 68, 68, 0.32);
        --chip-bg: #1f1f25;
        --btn-bg: #2563eb;
        --btn-fg: #ffffff;
        --btn-hover: #1d4ed8;
        --shadow: 0 24px 60px -16px rgba(0, 0, 0, 0.72);
      }}
    }}
    * {{ box-sizing: border-box; margin: 0; padding: 0; }}
    body {{
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Inter, sans-serif;
      background:
        radial-gradient(640px 360px at 50% 0%, var(--bg-glow), transparent 70%),
        var(--bg);
      color: var(--text);
    }}
    .card {{
      width: 100%;
      max-width: 440px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 24px;
      box-shadow: var(--shadow);
      overflow: hidden;
      text-align: center;
    }}
    .top-bar {{
      height: 5px;
      background: linear-gradient(90deg, #043b6e 0%, #008cf0 52%, #4be6a1 100%);
    }}
    .inner {{
      padding: 36px 32px 32px;
    }}
    .brand {{
      display: inline-flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 28px;
    }}
    .brand-text {{
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      line-height: 1.05;
    }}
    .wordmark {{
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.02em;
    }}
    .w-bill {{ color: var(--bill); }}
    .w-pay {{ color: var(--pay); }}
    .tagline {{
      font-size: 11px;
      font-weight: 500;
      color: var(--tagline);
      margin-top: 3px;
    }}
    .icon-ring {{
      width: 68px;
      height: 68px;
      border-radius: 999px;
      display: flex;
      align-items: center;
      justify-content: center;
      margin: 0 auto 20px;
      border: 1.5px solid transparent;
    }}
    .icon-ok {{
      background: var(--ok-bg);
      color: var(--ok-fg);
      border-color: var(--ok-bd);
    }}
    .icon-err {{
      background: var(--err-bg);
      color: var(--err-fg);
      border-color: var(--err-bd);
    }}
    h1 {{
      font-size: 22px;
      font-weight: 800;
      letter-spacing: -0.02em;
      margin-bottom: 10px;
    }}
    .sub {{
      font-size: 14px;
      line-height: 1.55;
      color: var(--muted);
      margin-bottom: 20px;
    }}
    .pill {{
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 7px 14px;
      border-radius: 999px;
      font-size: 12.5px;
      font-weight: 600;
      border: 1px solid transparent;
      margin-bottom: 20px;
      max-width: 100%;
      word-break: break-all;
    }}
    .pill-ok {{
      background: var(--ok-bg);
      color: var(--ok-fg);
      border-color: var(--ok-bd);
    }}
    .pill-err {{
      background: var(--err-bg);
      color: var(--err-fg);
      border-color: var(--err-bd);
    }}
    .dot {{
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: currentColor;
      flex-shrink: 0;
    }}
    .features {{
      display: flex;
      flex-direction: column;
      gap: 8px;
      background: var(--chip-bg);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 14px 16px;
      margin-bottom: 22px;
      text-align: left;
    }}
    .feat {{
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 13px;
      font-weight: 500;
      color: var(--text);
    }}
    .feat-dot {{
      width: 9px;
      height: 9px;
      border-radius: 999px;
      flex-shrink: 0;
    }}
    .dot-blue {{ background: #008cf0; }}
    .dot-green {{ background: #10b981; }}
    .close-note {{
      width: 100%;
      padding: 12px 16px;
      border-radius: 12px;
      background: var(--chip-bg);
      border: 1px solid var(--border);
      color: var(--muted);
      font-size: 13px;
      font-weight: 600;
    }}
  </style>
</head>
<body>
  <main class="card">
    <div class="top-bar"></div>
    <div class="inner">
      <div class="brand">
        <svg viewBox="0 0 100 100" width="44" height="44" role="img" aria-label="Bill Pay logo">
          <path d="M 18 8 H 43 C 56 8 63 14.5 63 22 C 63 28.5 58 33.5 50 35 C 59 36.5 65 42.5 65 50.5 C 65 59.5 58 66 44 66 H 18 Z" fill="#008CF0"/>
          <path d="M 34 35 H 60 C 75.5 35 85 44 85 56.5 C 85 69 75.5 78 60 78 H 50 V 94 H 34 Z" fill="#4BE6A1"/>
          <path d="M 34 35 H 50 C 59 36.5 65 42.5 65 50.5 C 65 59.5 58 66 44 66 H 34 Z" fill="#043B6E"/>
        </svg>
        <div class="brand-text">
          <span class="wordmark"><span class="w-bill">Bill</span> <span class="w-pay">Pay</span></span>
          <span class="tagline">Smart Billing. Better Business.</span>
        </div>
      </div>

      <div class="icon-ring {badge_cls}">
        {badge_svg}
      </div>

      <h1>{heading}</h1>
      <p class="sub">{subtitle}</p>
      {account_pill}
      {features_html}
      <div class="close-note">{hint_text}</div>
    </div>
  </main>
</body>
</html>"""


class _QuietOAuthHandler(wsgiref.simple_server.WSGIRequestHandler):
    """Suppress noisy stdout request logs during local OAuth callback."""
    def log_message(self, format, *args):
        return


def cancel_google_login():
    """Cancel any pending Google browser sign-in wait immediately."""
    global _auth_generation, _auth_state, _auth_error
    with _state_lock:
        _auth_generation += 1
        _auth_state = 'idle'
        _auth_error = ''
    return True, 'Sign-in cancelled.'


def start_google_login():
    """Launch Google Desktop OAuth browser login flow with instant cancel/retry support."""
    global _auth_thread, _auth_generation, _auth_state, _auth_error
    if not _has_client_secret():
        return False, 'data/client_secret.json is missing. Add your Google OAuth JSON first.'

    with _state_lock:
        _auth_generation += 1
        my_gen = _auth_generation
        _auth_state = 'connecting'
        _auth_error = ''

    def _run_oauth():
        global _auth_state, _auth_error, _sync_status, _dirty_version
        local_server = None
        try:
            from google_auth_oauthlib.flow import InstalledAppFlow

            flow = InstalledAppFlow.from_client_secrets_file(GOOGLE_CLIENT_SECRET_PATH, GOOGLE_SCOPES)
            callback_done = {'finished': False}

            def _wsgi_app(environ, start_response):
                global _auth_state, _auth_error, _sync_status, _dirty_version
                path = environ.get('PATH_INFO', '/')
                if path == '/favicon.ico':
                    start_response('204 No Content', [])
                    return [b'']

                request_uri = wsgiref.util.request_uri(environ)
                query = urllib.parse.parse_qs(urllib.parse.urlparse(request_uri).query)
                callback_done['finished'] = True

                with _state_lock:
                    stale = my_gen != _auth_generation
                if stale:
                    body = render_oauth_callback_html(
                        success=False, error_msg='This sign-in tab expired. Use the newest tab.'
                    ).encode('utf-8')
                    start_response('400 Bad Request', [('Content-Type', 'text/html; charset=utf-8')])
                    return [body]

                if 'error' in query:
                    err_code = query['error'][0]
                    friendly = 'Access was cancelled on Google sign-in.' if err_code == 'access_denied' else f'Google error: {err_code}'
                    with _state_lock:
                        if my_gen == _auth_generation:
                            _auth_state = 'error'
                            _auth_error = friendly
                    body = render_oauth_callback_html(success=False, error_msg=friendly).encode('utf-8')
                    start_response('400 Bad Request', [('Content-Type', 'text/html; charset=utf-8')])
                    return [body]

                try:
                    auth_response = request_uri.replace('http:', 'https:', 1) if request_uri.startswith('http:') else request_uri
                    flow.fetch_token(authorization_response=auth_response)
                    creds = flow.credentials
                    _save_credentials(creds)
                    email = _fetch_account_email(creds)
                    cloud_info = _inspect_cloud_backup(creds)
                    should_wake = False
                    with _state_lock:
                        had_local_backup = bool(_sync_meta.get('last_backup_at'))
                        prev_owner = (_sync_meta.get('last_backup_email') or '').strip().lower()
                        new_email = (email or '').strip().lower()
                        is_different_owner = bool(prev_owner and new_email and prev_owner != new_email)

                        _sync_meta['email'] = email
                        _sync_meta['drive_folder_id'] = cloud_info.get('folder_id', '')
                        _sync_meta['drive_file_id'] = cloud_info.get('file_id', '')
                        if cloud_info.get('exists'):
                            _sync_meta['cloud_file_size'] = cloud_info['size']
                            _sync_meta['cloud_modified_at'] = cloud_info['modified_at']

                        if cloud_info.get('exists') and is_different_owner:
                            _sync_meta['account_mismatch'] = True
                            _sync_meta['cloud_backup_found'] = True
                            _sync_meta['pending'] = False
                            _sync_meta['pending_changes'] = 0
                            _sync_status = 'account_mismatch'
                        elif cloud_info.get('exists') and not had_local_backup:
                            _sync_meta['account_mismatch'] = False
                            _sync_meta['cloud_backup_found'] = True
                            _sync_meta['pending'] = False
                            _sync_meta['pending_changes'] = 0
                            _sync_status = 'cloud_found'
                        else:
                            _sync_meta['account_mismatch'] = False
                            _sync_meta['cloud_backup_found'] = False
                            if _sync_meta.get('auto_backup', True):
                                _sync_meta['pending'] = True
                                _dirty_version += 1
                                _sync_status = 'pending'
                                should_wake = True
                            else:
                                _sync_status = 'manual'
                        if my_gen == _auth_generation:
                            _auth_state = 'idle'
                            _auth_error = ''
                    _save_sync_meta()
                    if should_wake:
                        _sync_event.set()
                    body = render_oauth_callback_html(success=True, email=email).encode('utf-8')
                    start_response('200 OK', [('Content-Type', 'text/html; charset=utf-8')])
                    return [body]
                except Exception as inner_exc:
                    err_text = str(inner_exc)[:220]
                    with _state_lock:
                        if my_gen == _auth_generation:
                            _auth_state = 'error'
                            _auth_error = err_text
                    body = render_oauth_callback_html(success=False, error_msg=err_text).encode('utf-8')
                    start_response('500 Internal Server Error', [('Content-Type', 'text/html; charset=utf-8')])
                    return [body]

            local_server = wsgiref.simple_server.make_server(
                '127.0.0.1', 0, _wsgi_app, handler_class=_QuietOAuthHandler
            )
            local_server.timeout = 1.0
            port = local_server.server_port
            flow.redirect_uri = f'http://localhost:{port}/'

            auth_url, _ = flow.authorization_url(prompt='consent', access_type='offline')
            webbrowser.open(auth_url, new=1, autoraise=True)

            deadline = time.time() + 60
            while not callback_done['finished'] and time.time() < deadline:
                with _state_lock:
                    if my_gen != _auth_generation:
                        break
                local_server.handle_request()

            with _state_lock:
                if not callback_done['finished'] and my_gen == _auth_generation:
                    _auth_state = 'idle'
                    _auth_error = ''
        except Exception as exc:
            with _state_lock:
                if my_gen == _auth_generation:
                    _auth_state = 'error'
                    _auth_error = str(exc)[:220]
        finally:
            if local_server:
                try:
                    local_server.server_close()
                except Exception:
                    pass

    _auth_thread = threading.Thread(target=_run_oauth, name='billpay-google-oauth', daemon=True)
    _auth_thread.start()
    return True, 'Opening Google sign-in in Chrome. Click Allow to finish.'


def disconnect_google():
    """Remove saved Google OAuth token locally and stop cloud sync."""
    global _auth_generation, _auth_state, _auth_error, _sync_status, _sync_error
    if os.path.exists(GOOGLE_TOKEN_PATH):
        os.remove(GOOGLE_TOKEN_PATH)
    with _state_lock:
        _auth_generation += 1
        _auth_state = 'idle'
        _auth_error = ''
        _sync_status = 'not_connected'
        _sync_error = ''
        _sync_meta['email'] = ''
        _sync_meta['pending'] = False
        _sync_meta['pending_changes'] = 0
        _sync_meta['cloud_backup_found'] = False
        _sync_meta['account_mismatch'] = False
        _sync_meta['overwrite_confirm_required'] = False
        _sync_meta['drive_folder_id'] = ''
        _sync_meta['drive_file_id'] = ''
    _save_sync_meta()
    return True, 'Signed out from Google.'


def send_email_via_gmail(email_msg):
    """Send an EmailMessage object via the logged-in user's Gmail API (no App Password needed)."""
    creds = _load_credentials(allow_refresh=True)
    if not creds:
        raise ValueError('Google session expired. Please reconnect your Google account in My Shop.')

    from googleapiclient.discovery import build

    raw_bytes = email_msg.as_bytes()
    encoded = base64.urlsafe_b64encode(raw_bytes).decode('ascii')
    gmail_svc = build('gmail', 'v1', credentials=creds, cache_discovery=False)
    gmail_svc.users().messages().send(userId='me', body={'raw': encoded}).execute()
    return (_sync_meta.get('email') or 'Google Account').strip()

