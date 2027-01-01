"""Desktop launcher for Bill Pay (Windows, Linux, and macOS).

Runs the existing Flask + SQLite app quietly on localhost and opens it inside
a native pywebview window with no browser tabs or address bar.
"""

import datetime
import logging
import os
import shutil
import socket
import subprocess
import sys
import threading
import time
import traceback
import urllib.request

from werkzeug.serving import make_server

from config import (
    APP_ICON_ICO,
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

CRASH_LOG_PATH = os.path.join(DATA_DIR, 'crash.log')
_MAX_CRASH_LOG_BYTES = 512 * 1024
_WEBVIEW2_URL = 'https://go.microsoft.com/fwlink/p/?LinkId=2124703'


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


def _write_crash_log(context, details):
    """Append diagnostic details to <DATA_DIR>/crash.log safely (auto-trimmed)."""
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        existing = ''
        if os.path.exists(CRASH_LOG_PATH) and os.path.getsize(CRASH_LOG_PATH) > _MAX_CRASH_LOG_BYTES:
            with open(CRASH_LOG_PATH, 'rb') as fh:
                fh.seek(-128 * 1024, os.SEEK_END)
                existing = fh.read().decode('utf-8', errors='replace')
            with open(CRASH_LOG_PATH, 'w', encoding='utf-8') as fh:
                fh.write(existing)
        stamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        entry = (
            f"\n=== [{stamp}] {context} ===\n"
            f"Platform: {sys.platform} | Python: {sys.version.split()[0]} | "
            f"Frozen: {IS_FROZEN} | Packaged: {IS_PACKAGED}\n"
            f"{details.rstrip()}\n"
        )
        with open(CRASH_LOG_PATH, 'a', encoding='utf-8') as fh:
            fh.write(entry)
    except Exception:
        pass


def _show_error_popup(title, message, smoke_test=False):
    """Show a native error dialog so windowed apps never fail silently."""
    if smoke_test:
        return
    try:
        if sys.platform == 'win32':
            import ctypes
            ctypes.windll.user32.MessageBoxW(0, str(message), str(title), 0x10)
            return
        if sys.platform == 'darwin':
            safe_title = str(title).replace('"', '\\"')
            safe_msg = str(message).replace('"', '\\"').replace('\n', ' ')
            subprocess.Popen(
                ['osascript', '-e', f'display alert "{safe_title}" message "{safe_msg}" as critical'],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            return
        if shutil.which('zenity'):
            subprocess.Popen(
                ['zenity', '--error', f'--title={title}', f'--text={message}'],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
        elif shutil.which('notify-send'):
            subprocess.Popen(
                ['notify-send', '-u', 'critical', str(title), str(message)],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
    except Exception:
        pass


def _report_fatal(context, message, exc_text=None, smoke_test=False):
    """Log crash details, write to stderr when available, and pop up a dialog."""
    details = exc_text if exc_text else message
    _write_crash_log(context, details)
    try:
        sys.stderr.write(f'{context}: {message}\n')
    except Exception:
        pass
    popup_msg = f"{message}\n\nCrash log saved to:\n{CRASH_LOG_PATH}"
    _show_error_popup(f'{APP_NAME} — Startup Error', popup_msg, smoke_test=smoke_test)


def _friendly_webview_message(exc):
    """Return a clear user-facing hint when Windows WebView2/pythonnet fails."""
    text = str(exc)
    low = text.lower()
    if sys.platform == 'win32' and any(
        k in low for k in ('webview2', 'edgechromium', 'corewebview2', 'pythonnet', 'clr', 'python.runtime')
    ):
        return (
            "Bill Pay could not open its window component on Windows.\n"
            f"Install Microsoft Edge WebView2 Runtime from:\n{_WEBVIEW2_URL}\n\n"
            f"Details: {text[:240]}"
        )
    return f"Bill Pay could not open its desktop window.\n\nDetails: {text[:300]}"


def _install_crash_hooks():
    """Capture uncaught exceptions on main and background threads in crash.log."""
    def _sys_hook(exc_type, exc_val, exc_tb):
        tb_text = ''.join(traceback.format_exception(exc_type, exc_val, exc_tb))
        _write_crash_log('Uncaught Exception', tb_text)

    def _thread_hook(args):
        tb_text = ''.join(traceback.format_exception(args.exc_type, args.exc_value, args.exc_traceback))
        tname = getattr(args.thread, 'name', 'unknown')
        _write_crash_log(f'Thread Crash ({tname})', tb_text)

    sys.excepthook = _sys_hook
    if hasattr(threading, 'excepthook'):
        threading.excepthook = _thread_hook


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
            try:
                os.chmod(GOOGLE_CLIENT_SECRET_PATH, 0o600)
            except Exception:
                pass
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


def _get_window_icon_path():
    """Pick an OS-safe window icon (.ico for Windows WinForms, .png elsewhere)."""
    if sys.platform == 'win32':
        return APP_ICON_ICO if os.path.exists(APP_ICON_ICO) else None
    return APP_ICON_PNG if os.path.exists(APP_ICON_PNG) else None


def _get_windows_zoom_factor():
    """Return a gentle WebView2 ZoomFactor so Windows HiDPI matches Linux compactness."""
    raw_override = (os.environ.get('BILLPAY_ZOOM') or '').strip()
    if raw_override:
        try:
            val = float(raw_override)
            if 0.65 <= val <= 1.5:
                return val
        except ValueError:
            pass

    dpi = 96
    try:
        import ctypes
        sys_dpi = int(ctypes.windll.user32.GetDpiForSystem())
        if sys_dpi > dpi:
            dpi = sys_dpi
    except Exception:
        pass
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, r'Control Panel\Desktop\WindowMetrics') as key:
            reg_dpi, _ = winreg.QueryValueEx(key, 'AppliedDPI')
            if int(reg_dpi) > dpi:
                dpi = int(reg_dpi)
    except Exception:
        pass

    scale = dpi / 96.0
    if scale <= 1.05:
        return 1.0
    if scale <= 1.35:
        return 0.88
    if scale <= 1.65:
        return 0.82
    return 0.78


def _attach_windows_zoom(win):
    """Apply gentle native WebView2 zoom once on Windows HiDPI (never affects Linux/macOS)."""
    if sys.platform != 'win32':
        return
    zoom = _get_windows_zoom_factor()
    if abs(zoom - 1.0) < 0.01:
        return
    applied = {'done': False}

    def _on_loaded():
        if applied['done']:
            return
        applied['done'] = True
        try:
            from System import Func, Type
            form = getattr(win, 'native', None)
            if form is None or getattr(form, 'webview', None) is None:
                return

            def _set_zoom():
                form.webview.ZoomFactor = zoom

            form.Invoke(Func[Type](_set_zoom))
        except Exception:
            pass

    win.events.loaded += _on_loaded


def _verify_desktop_runtime():
    """Verify bundled GUI dependencies inside packaged binaries during --smoke-test."""
    import webview  # noqa: F401
    if sys.platform == 'win32':
        import clr  # noqa: F401
        import pythonnet  # noqa: F401
        import webview.platforms.winforms  # noqa: F401
        icon_path = _get_window_icon_path()
        if icon_path:
            from System.Drawing import Icon
            ico = Icon(icon_path)
            try:
                if ico.Width <= 0 or ico.Height <= 0:
                    raise RuntimeError(f'Invalid Windows icon size: {icon_path}')
            finally:
                ico.Dispose()


def main():
    _ensure_safe_streams()
    _install_crash_hooks()
    smoke_test = '--smoke-test' in sys.argv

    try:
        _ensure_data_dirs()
        _seed_legacy_data_if_needed()
        _seed_bundled_client_secret()

        lock_path = os.path.join(DATA_DIR, '.billpay.lock')
        with _SingleInstanceLock(lock_path) as lock:
            if not lock.acquired:
                msg = f'{APP_NAME} is already open. Check your taskbar or dock.'
                try:
                    sys.stderr.write(msg + '\n')
                except Exception:
                    pass
                _show_error_popup(APP_NAME, msg, smoke_test=smoke_test)
                return 0

            # Importing app initializes .env, SQLite schema, blueprints, and Drive sync worker once.
            from app import app as flask_app
            from services.google_service import cancel_google_login
            from services.update_service import set_shutdown_callback

            flask_app.config['DESKTOP_MODE'] = True
            port = _pick_local_port(DEFAULT_DESKTOP_PORT)
            url = f'http://127.0.0.1:{port}/'
            server, server_thread = _start_flask_server(flask_app, port)

            try:
                ready, last_err = _wait_for_server(url, timeout=15.0)
                if not ready:
                    _report_fatal(
                        'Server Start Failed',
                        f'Could not start local server at {url} ({last_err})',
                        smoke_test=smoke_test,
                    )
                    return 1

                if smoke_test:
                    _verify_desktop_runtime()
                    print(f'SMOKE TEST OK: {url}')
                    return 0

                try:
                    import webview
                except ImportError as exc:
                    _report_fatal(
                        'Missing Window Library',
                        'pywebview is not installed yet.\nRun: ./.venv/bin/python -m pip install pywebview pyinstaller',
                        exc_text=traceback.format_exc(),
                        smoke_test=smoke_test,
                    )
                    return 1

                try:
                    webview.settings['ALLOW_DOWNLOADS'] = True
                    window = webview.create_window(
                        title=APP_NAME,
                        url=url,
                        width=1366,
                        height=860,
                        min_size=(1024, 640),
                        text_select=True,
                    )
                    _attach_windows_zoom(window)

                    def _request_clean_close():
                        try:
                            window.destroy()
                        except Exception:
                            pass

                    set_shutdown_callback(_request_clean_close)

                    webview_storage_dir = os.path.join(DATA_DIR, 'webview')
                    os.makedirs(webview_storage_dir, exist_ok=True)
                    start_kwargs = {
                        'debug': os.environ.get('BILLPAY_DEBUG') == '1',
                        'private_mode': False,
                        'storage_path': webview_storage_dir,
                    }
                    icon_path = _get_window_icon_path()
                    if icon_path:
                        start_kwargs['icon'] = icon_path
                    try:
                        webview.start(**start_kwargs)
                    except TypeError:
                        start_kwargs.pop('icon', None)
                        webview.start(**start_kwargs)
                except Exception as exc:
                    _report_fatal(
                        'Window Start Failed',
                        _friendly_webview_message(exc),
                        exc_text=traceback.format_exc(),
                        smoke_test=smoke_test,
                    )
                    return 1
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
    except Exception as exc:
        _report_fatal(
            'Fatal Startup Error',
            f'Bill Pay failed to start.\n\n{type(exc).__name__}: {str(exc)[:260]}',
            exc_text=traceback.format_exc(),
            smoke_test=smoke_test,
        )
        return 1


if __name__ == '__main__':
    raise SystemExit(main())
