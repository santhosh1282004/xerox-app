"""Desktop launcher for Bill Pay (Windows, Linux, and macOS).

Runs the existing Flask + SQLite app quietly on localhost and opens it inside
a native pywebview window with no browser tabs or address bar.
"""

import logging
import os
import shutil
import socket
import sys
import threading
import time
import urllib.request

from werkzeug.serving import make_server

from config import (
    APP_ICON_PNG,
    APP_NAME,
    BACKUP_DIR,
    BUNDLED_CLIENT_SECRET_PATH,
    DATA_DIR,
    DEFAULT_DESKTOP_PORT,
    GOOGLE_CLIENT_SECRET_PATH,
    IS_FROZEN,
    IS_PACKAGED,
    UPLOAD_DIR,
)


class _NullStream:
    """Prevent print()/werkzeug crashes in windowed PyInstaller builds where stdout/stderr are None."""

    def write(self, _data):
        return 0

    def flush(self):
        return None


def _ensure_safe_streams():
    if sys.stdout is None:
        sys.stdout = _NullStream()
    if sys.stderr is None:
        sys.stderr = _NullStream()


def _ensure_data_dirs():
    for path in (DATA_DIR, UPLOAD_DIR, BACKUP_DIR):
        os.makedirs(path, exist_ok=True)


def _seed_legacy_data_if_needed():
    """One-time copy of an existing sibling data/ folder when running a packaged binary for the first time."""
    if not IS_FROZEN:
        return
    exe_data_dir = os.path.join(os.path.dirname(os.path.abspath(sys.executable)), 'data')
    if os.path.abspath(exe_data_dir) == os.path.abspath(DATA_DIR) or not os.path.isdir(exe_data_dir):
        return
    for rel in ('billpay.db', os.path.join('uploads', 'shop_logo.png'), 'google_token.json', 'google_sync_state.json'):
        src = os.path.join(exe_data_dir, rel)
        dst = os.path.join(DATA_DIR, rel)
        if os.path.exists(src) and not os.path.exists(dst):
            try:
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copy2(src, dst)
            except Exception:
                pass
    legacy_src = os.path.join(exe_data_dir, 'xerox_shop.db')
    db_dst = os.path.join(DATA_DIR, 'billpay.db')
    if os.path.exists(legacy_src) and not os.path.exists(db_dst):
        try:
            os.makedirs(os.path.dirname(db_dst), exist_ok=True)
            shutil.copy2(legacy_src, db_dst)
        except Exception:
            pass


def _seed_bundled_client_secret():
    """Copy a bundled client_secret.json once into the writable user-data folder (never overwrites)."""
    if not IS_PACKAGED:
        return
    if os.path.exists(GOOGLE_CLIENT_SECRET_PATH):
        return
    if os.path.exists(BUNDLED_CLIENT_SECRET_PATH):
        try:
            shutil.copy2(BUNDLED_CLIENT_SECRET_PATH, GOOGLE_CLIENT_SECRET_PATH)
            os.chmod(GOOGLE_CLIENT_SECRET_PATH, 0o600)
        except Exception:
            pass


class _SingleInstanceLock:
    """OS-level file lock so two Bill Pay windows never write to billpay.db at once."""

    def __init__(self, lock_path):
        self.lock_path = lock_path
        self._fh = None
        self.acquired = False

    def __enter__(self):
        os.makedirs(os.path.dirname(self.lock_path), exist_ok=True)
        fh = open(self.lock_path, 'a+', encoding='utf-8')
        try:
            if sys.platform == 'win32':
                import msvcrt
                fh.seek(0)
                if fh.read(1) == '':
                    fh.write('1')
                    fh.flush()
                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(fh.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            self._fh = fh
            self.acquired = True
        except OSError:
            fh.close()
            self.acquired = False
        return self

    def __exit__(self, _exc_type, _exc_val, _exc_tb):
        if not self._fh:
            return
        try:
            if sys.platform == 'win32':
                import msvcrt
                self._fh.seek(0)
                msvcrt.locking(self._fh.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                import fcntl
                fcntl.flock(self._fh.fileno(), fcntl.LOCK_UN)
        except Exception:
            pass
        finally:
            try:
                self._fh.close()
            except Exception:
                pass
            self._fh = None


def _pick_local_port(preferred=DEFAULT_DESKTOP_PORT):
    """Try a stable local port first so cache stays intact; fall back to any free OS port."""
    for candidate in (preferred, 0):
        try:
            with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
                sock.bind(('127.0.0.1', candidate))
                return sock.getsockname()[1]
        except OSError:
            continue
    return preferred


def _wait_for_server(url, timeout=15.0):
    """Poll localhost directly (ignoring system proxies) until Flask replies HTTP < 500."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            with opener.open(url, timeout=5.0) as resp:
                if resp.status < 500:
                    return True, None
                last_err = f'HTTP {resp.status}'
        except Exception as exc:
            last_err = repr(exc)
            time.sleep(0.1)
    return False, last_err


def _start_flask_server(flask_app, port):
    """Run Werkzeug HTTP server quietly on a daemon thread bound strictly to 127.0.0.1."""
    logging.getLogger('werkzeug').setLevel(logging.ERROR)
    server = make_server('127.0.0.1', port, flask_app, threaded=True)
    thread = threading.Thread(
        target=server.serve_forever,
        name='billpay-local-server',
        daemon=True,
    )
    thread.start()
    return server, thread


def main():
    _ensure_safe_streams()
    _ensure_data_dirs()
    _seed_legacy_data_if_needed()
    _seed_bundled_client_secret()

    smoke_test = '--smoke-test' in sys.argv
    lock_path = os.path.join(DATA_DIR, '.billpay.lock')

    with _SingleInstanceLock(lock_path) as lock:
        if not lock.acquired:
            sys.stderr.write(f'{APP_NAME} is already open. Check your taskbar or dock.\n')
            return 0

        # Importing app initializes .env, SQLite schema, blueprints, and Drive sync worker once.
        from app import app as flask_app
        from services.google_service import cancel_google_login

        flask_app.config['DESKTOP_MODE'] = True
        port = _pick_local_port(DEFAULT_DESKTOP_PORT)
        url = f'http://127.0.0.1:{port}/'
        server, server_thread = _start_flask_server(flask_app, port)

        try:
            ready, last_err = _wait_for_server(url, timeout=15.0)
            if not ready:
                sys.stderr.write(f'Could not start local server at {url} (last error: {last_err})\n')
                return 1

            if smoke_test:
                print(f'SMOKE TEST OK: {url}')
                return 0

            try:
                import webview
            except ImportError:
                sys.stderr.write(
                    'pywebview is not installed yet. Run:\n'
                    '  ./.venv/bin/pip install pywebview pyinstaller\n'
                    '  ./.venv/bin/pip freeze > requirements.txt\n'
                )
                return 1

            webview.settings['ALLOW_DOWNLOADS'] = True
            webview.create_window(
                title=APP_NAME,
                url=url,
                width=1366,
                height=860,
                min_size=(1024, 640),
                text_select=True,
            )

            webview_storage_dir = os.path.join(DATA_DIR, 'webview')
            os.makedirs(webview_storage_dir, exist_ok=True)
            start_kwargs = {
                'debug': os.environ.get('BILLPAY_DEBUG') == '1',
                'private_mode': False,
                'storage_path': webview_storage_dir,
            }
            if os.path.exists(APP_ICON_PNG):
                start_kwargs['icon'] = APP_ICON_PNG
            try:
                webview.start(**start_kwargs)
            except TypeError:
                start_kwargs.pop('icon', None)
                webview.start(**start_kwargs)
            return 0
        finally:
            try:
                cancel_google_login()
            except Exception:
                pass
            try:
                server.shutdown()
            except Exception:
                pass
            try:
                server.server_close()
            except Exception:
                pass
            if server_thread.is_alive():
                server_thread.join(timeout=2.0)


if __name__ == '__main__':
    raise SystemExit(main())

