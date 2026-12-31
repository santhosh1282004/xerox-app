"""Cross-platform OS light/dark theme reader for Bill Pay Auto mode.

Uses the same native OS signals as Chrome, Firefox, and Electron across Linux
(XDG Desktop Portal -> GNOME color-scheme -> legacy gtk-theme), Windows
(AppsUseLightTheme), and macOS (AppleInterfaceStyle), so customers never need
manual configuration even when GTK3/WebKitGTK does not forward prefers-color-scheme.
"""

import os
import subprocess
import sys
import threading
import time

_LINUX_PORTAL_BUS = 'org.freedesktop.portal.Desktop'
_LINUX_PORTAL_PATH = '/org/freedesktop/portal/desktop'
_LINUX_PORTAL_IFACE = 'org.freedesktop.portal.Settings'
_LINUX_APPEARANCE_NS = 'org.freedesktop.appearance'
_LINUX_SCHEMA = 'org.gnome.desktop.interface'

_lock = threading.Lock()
_portal_proxy_cache = None
_portal_checked = False
_portal_retry_after = 0.0
_gio_settings_cache = None
_gio_checked = False


def _unpack_portal_uint(value):
    """Unwrap nested GLib.Variant containers returned by portal Read/ReadOne."""
    cur = value
    for _ in range(4):
        if hasattr(cur, 'unpack'):
            cur = cur.unpack()
        elif isinstance(cur, (tuple, list)) and len(cur) == 1:
            cur = cur[0]
        else:
            break
    if isinstance(cur, int) and not isinstance(cur, bool):
        return cur
    return None


def _get_portal_proxy():
    """Return a cached Gio.DBusProxy for org.freedesktop.portal.Settings when available."""
    global _portal_proxy_cache, _portal_checked
    if _portal_checked:
        return _portal_proxy_cache
    _portal_checked = True
    try:
        from gi.repository import Gio
        _portal_proxy_cache = Gio.DBusProxy.new_for_bus_sync(
            Gio.BusType.SESSION,
            Gio.DBusProxyFlags.DO_NOT_LOAD_PROPERTIES | Gio.DBusProxyFlags.DO_NOT_CONNECT_SIGNALS,
            None,
            _LINUX_PORTAL_BUS,
            _LINUX_PORTAL_PATH,
            _LINUX_PORTAL_IFACE,
            None,
        )
    except Exception:
        _portal_proxy_cache = None
    return _portal_proxy_cache


def _read_xdg_portal_color_scheme():
    """Return 'dark', 'light', or None from the XDG Desktop Portal standard."""
    global _portal_retry_after
    if not (os.environ.get('DISPLAY') or os.environ.get('WAYLAND_DISPLAY')):
        return None
    now = time.monotonic()
    if now < _portal_retry_after:
        return None
    proxy = _get_portal_proxy()
    if proxy is None:
        return None
    try:
        from gi.repository import GLib
        args = GLib.Variant('(ss)', (_LINUX_APPEARANCE_NS, 'color-scheme'))
        for method in ('ReadOne', 'Read'):
            try:
                res = proxy.call_sync(method, args, 0, 350, None)
                code = _unpack_portal_uint(res)
                if code == 1:
                    return 'dark'
                if code in (0, 2):
                    return 'light'
            except Exception:
                continue
    except Exception:
        pass
    # Cool down briefly if portal is unavailable/slow so page loads never stall.
    _portal_retry_after = now + 30.0
    return None


def _get_gio_interface_settings():
    """Return a cached Gio.Settings instance for org.gnome.desktop.interface when available."""
    global _gio_settings_cache, _gio_checked
    if _gio_checked:
        return _gio_settings_cache
    _gio_checked = True
    try:
        from gi.repository import Gio
        src = Gio.SettingsSchemaSource.get_default()
        if src and src.lookup(_LINUX_SCHEMA, True):
            _gio_settings_cache = Gio.Settings.new(_LINUX_SCHEMA)
    except Exception:
        _gio_settings_cache = None
    return _gio_settings_cache


def _interpret_color_scheme_str(raw):
    """Map GNOME color-scheme string to 'dark', 'light', or None if unknown."""
    scheme = (raw or '').strip().strip("'\"").lower()
    if not scheme:
        return None
    if 'dark' in scheme:
        return 'dark'
    if scheme in ('default', 'prefer-light', 'light'):
        return 'light'
    return None


def _get_linux_theme():
    with _lock:
        # 1. Cross-desktop standard (GNOME, KDE, Mint/Cinnamon, XFCE, Hyprland, Sway).
        #    When answered (0=no preference, 1=dark, 2=light), STOP and never fall through.
        portal_theme = _read_xdg_portal_color_scheme()
        if portal_theme is not None:
            return portal_theme

        # 2. GNOME color-scheme (only when portal is unavailable).
        #    'default' and 'prefer-light' mean LIGHT — STOP and never fall through to gtk-theme.
        settings = _get_gio_interface_settings()
        if settings is not None:
            try:
                keys = set(settings.props.settings_schema.list_keys())
                if 'color-scheme' in keys:
                    parsed = _interpret_color_scheme_str(settings.get_string('color-scheme'))
                    if parsed is not None:
                        return parsed
                # 3. Legacy GTK theme fallback ONLY when no color-scheme key exists.
                if 'gtk-theme' in keys:
                    gtk_theme = (settings.get_string('gtk-theme') or '').strip().lower()
                    if gtk_theme:
                        return 'dark' if 'dark' in gtk_theme else 'light'
            except Exception:
                pass

    # CLI fallback when PyGObject schemas/D-Bus are unavailable.
    try:
        out = subprocess.check_output(
            ['gsettings', 'get', _LINUX_SCHEMA, 'color-scheme'],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=0.5,
        )
        parsed = _interpret_color_scheme_str(out)
        if parsed is not None:
            return parsed
    except Exception:
        pass

    try:
        theme = subprocess.check_output(
            ['gsettings', 'get', _LINUX_SCHEMA, 'gtk-theme'],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=0.5,
        ).strip().lower()
        if theme:
            return 'dark' if 'dark' in theme else 'light'
    except Exception:
        pass

    gtk_env = (os.environ.get('GTK_THEME') or '').lower()
    if 'dark' in gtk_env:
        return 'dark'
    return 'light'


def _get_windows_theme():
    try:
        import winreg
        with winreg.OpenKey(
            winreg.HKEY_CURRENT_USER,
            r'Software\Microsoft\Windows\CurrentVersion\Themes\Personalize',
        ) as key:
            for value_name in ('AppsUseLightTheme', 'SystemUsesLightTheme'):
                try:
                    val, _ = winreg.QueryValueEx(key, value_name)
                    return 'light' if int(val) == 1 else 'dark'
                except FileNotFoundError:
                    continue
    except Exception:
        pass
    return 'light'


def _get_macos_theme():
    try:
        out = subprocess.check_output(
            ['defaults', 'read', '-g', 'AppleInterfaceStyle'],
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=1.5,
        ).strip().lower()
        return 'dark' if 'dark' in out else 'light'
    except Exception:
        return 'light'


def get_system_theme():
    """Return 'dark' or 'light' matching the current OS appearance."""
    if sys.platform == 'win32':
        return _get_windows_theme()
    if sys.platform == 'darwin':
        return _get_macos_theme()
    return _get_linux_theme()
