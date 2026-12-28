"""Google OAuth 2.0 Sign-In, Gmail API PDF sender, and event-driven Drive auto-backup."""

import base64
import datetime
import json
import os
import socket
import sqlite3
import threading
import time

from config import (
    BACKUP_DIR,
    DB_PATH,
    GOOGLE_CLIENT_SECRET_PATH,
    GOOGLE_SYNC_STATE_PATH,
    GOOGLE_TOKEN_PATH,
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
DEBOUNCE_SECONDS = 3.0
OFFLINE_RETRY_SECONDS = 30.0

_state_lock = threading.Lock()
_sync_event = threading.Event()
_worker_started = False
_auth_thread = None
_auth_state = 'idle'  # idle | connecting | error
_auth_error = ''

_dirty_version = 0
_uploaded_version = 0
_sync_status = 'not_connected'  # not_connected | synced | pending | syncing | offline | error
_sync_error = ''
_sync_meta = {
    'email': '',
    'last_backup_at': '',
    'last_backup_size': 0,
    'pending': False,
    'drive_folder_id': '',
    'drive_file_id': '',
}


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
                for k in ('email', 'last_backup_at', 'last_backup_size', 'pending', 'drive_folder_id', 'drive_file_id'):
                    if k in raw:
                        _sync_meta[k] = raw[k]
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


def perform_drive_backup(force=False):
    """Upload the latest SQLite snapshot to Google Drive (updates single file in place)."""
    global _sync_status, _sync_error, _uploaded_version, _dirty_version
    if not is_google_connected():
        with _state_lock:
            _sync_status = 'not_connected'
        return False, 'Google account is not connected yet.'

    if not _is_internet_available():
        with _state_lock:
            _sync_status = 'offline'
            _sync_meta['pending'] = True
            _sync_error = 'No internet connection. Backup paused and will auto-resume when online.'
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
                _sync_error = 'Google session expired. Please sign in again.'
            return False, _sync_error

        from googleapiclient.discovery import build
        from googleapiclient.http import MediaFileUpload

        snap_path, snap_size = _create_sqlite_snapshot()
        drive_svc = build('drive', 'v3', credentials=creds, cache_discovery=False)
        folder_id = _ensure_backup_folder(drive_svc)

        with _state_lock:
            file_id = _sync_meta.get('drive_file_id') or ''

        media = MediaFileUpload(snap_path, mimetype='application/x-sqlite3', resumable=False)
        exists = False
        if file_id:
            try:
                meta = drive_svc.files().get(fileId=file_id, fields='id, trashed').execute()
                exists = bool(meta and not meta.get('trashed'))
            except Exception:
                exists = False

        if not exists:
            q = (
                f"name = '{DRIVE_BACKUP_FILE_NAME}' "
                f"and '{folder_id}' in parents "
                "and trashed = false"
            )
            found = drive_svc.files().list(q=q, spaces='drive', fields='files(id)', pageSize=5).execute()
            if found.get('files'):
                file_id = found['files'][0]['id']
                exists = True

        if exists and file_id:
            updated = drive_svc.files().update(fileId=file_id, media_body=media, fields='id').execute()
            file_id = updated['id']
        else:
            created = drive_svc.files().create(
                body={'name': DRIVE_BACKUP_FILE_NAME, 'parents': [folder_id]},
                media_body=media,
                fields='id',
            ).execute()
            file_id = created['id']

        now = _now_str()
        with _state_lock:
            _sync_meta['drive_file_id'] = file_id
            _sync_meta['last_backup_at'] = now
            _sync_meta['last_backup_size'] = snap_size
            _uploaded_version = max(_uploaded_version, target_version)
            if force:
                _uploaded_version = max(_uploaded_version, _dirty_version)
            still_dirty = _dirty_version > _uploaded_version
            _sync_meta['pending'] = still_dirty
            _sync_status = 'pending' if still_dirty else 'synced'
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
                'No internet connection. Backup paused and will auto-resume when online.'
                if offline_like
                else f'Backup failed: {err_msg[:180]}'
            )
        _save_sync_meta()
        return False, _sync_error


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
            needs_upload = bool(_dirty_version > _uploaded_version or _sync_meta.get('pending'))
        if not needs_upload:
            continue

        # Short debounce so multiple quick writes upload once
        time.sleep(DEBOUNCE_SECONDS)
        if _is_auto_sync_disabled() or not is_google_connected():
            continue
        perform_drive_backup(force=False)


def ensure_sync_worker_started():
    """Start the Google Drive auto-backup daemon thread once per process."""
    global _worker_started, _sync_status
    _load_sync_meta()
    with _state_lock:
        if not is_google_connected():
            _sync_status = 'not_connected'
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
        if is_google_connected() and (_sync_meta.get('pending') or not _sync_meta.get('last_backup_at')):
            _sync_event.set()


def mark_backup_needed():
    """Called automatically by database.get_db() whenever ANY row is inserted, updated, or deleted."""
    global _dirty_version, _sync_status
    if _is_auto_sync_disabled():
        return
    with _state_lock:
        _dirty_version += 1
        _sync_meta['pending'] = True
        if is_google_connected() and _sync_status != 'syncing':
            _sync_status = 'pending'
    _save_sync_meta()
    _sync_event.set()


def get_google_status():
    """Return non-secret Google login and Drive sync status for Admin Terminal UI."""
    connected = is_google_connected()
    with _state_lock:
        status = _sync_status if connected else 'not_connected'
        if not connected:
            status = 'not_connected'
        return {
            'has_client_secret': _has_client_secret(),
            'connected': connected,
            'email': _sync_meta.get('email', '') if connected else '',
            'auth_state': _auth_state,
            'auth_error': _auth_error,
            'sync_status': status,
            'sync_error': _sync_error if connected else '',
            'pending': bool(_sync_meta.get('pending')) if connected else False,
            'last_backup_at': _sync_meta.get('last_backup_at', ''),
            'last_backup_size': int(_sync_meta.get('last_backup_size') or 0),
            'folder_name': DRIVE_BACKUP_FOLDER_NAME,
            'file_name': DRIVE_BACKUP_FILE_NAME,
        }


def start_google_login():
    """Launch Google Desktop OAuth browser login flow in a background thread."""
    global _auth_thread, _auth_state, _auth_error
    if not _has_client_secret():
        return False, 'data/client_secret.json is missing. Add your Google OAuth JSON first.'

    with _state_lock:
        if _auth_state == 'connecting' and _auth_thread and _auth_thread.is_alive():
            return True, 'Browser login is already open. Complete sign-in there.'
        _auth_state = 'connecting'
        _auth_error = ''

    def _run_oauth():
        global _auth_state, _auth_error, _sync_status, _dirty_version
        try:
            from google_auth_oauthlib.flow import InstalledAppFlow

            flow = InstalledAppFlow.from_client_secrets_file(GOOGLE_CLIENT_SECRET_PATH, GOOGLE_SCOPES)
            creds = flow.run_local_server(
                port=0,
                prompt='consent',
                access_type='offline',
                open_browser=True,
                success_message='Bill Pay is now connected to your Google account. You can close this tab.',
            )
            _save_credentials(creds)
            email = _fetch_account_email(creds)
            with _state_lock:
                _sync_meta['email'] = email
                _sync_meta['drive_folder_id'] = ''
                _sync_meta['drive_file_id'] = ''
                _sync_meta['pending'] = True
                _dirty_version += 1
                _auth_state = 'idle'
                _auth_error = ''
                _sync_status = 'pending'
            _save_sync_meta()
            _sync_event.set()
        except Exception as exc:
            with _state_lock:
                _auth_state = 'error'
                _auth_error = str(exc)[:220]

    _auth_thread = threading.Thread(target=_run_oauth, name='billpay-google-oauth', daemon=True)
    _auth_thread.start()
    return True, 'Opening Google sign-in in your browser. Click Allow to connect.'


def disconnect_google():
    """Remove saved Google OAuth token locally and stop cloud sync."""
    global _auth_state, _auth_error, _sync_status, _sync_error
    if os.path.exists(GOOGLE_TOKEN_PATH):
        os.remove(GOOGLE_TOKEN_PATH)
    with _state_lock:
        _auth_state = 'idle'
        _auth_error = ''
        _sync_status = 'not_connected'
        _sync_error = ''
        _sync_meta['email'] = ''
        _sync_meta['pending'] = False
        _sync_meta['drive_folder_id'] = ''
        _sync_meta['drive_file_id'] = ''
    _save_sync_meta()
    return True, 'Google account disconnected.'


def send_email_via_gmail(email_msg):
    """Send an EmailMessage object via the logged-in user's Gmail API (no App Password needed)."""
    creds = _load_credentials(allow_refresh=True)
    if not creds:
        raise ValueError('Google session expired. Please reconnect your Google account in Admin Terminal.')

    from googleapiclient.discovery import build

    raw_bytes = email_msg.as_bytes()
    encoded = base64.urlsafe_b64encode(raw_bytes).decode('ascii')
    gmail_svc = build('gmail', 'v1', credentials=creds, cache_discovery=False)
    gmail_svc.users().messages().send(userId='me', body={'raw': encoded}).execute()
    return (_sync_meta.get('email') or 'Google Account').strip()

