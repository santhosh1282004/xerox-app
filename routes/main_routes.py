"""Primary page rendering routes."""

import os
import time
from flask import Blueprint, current_app, render_template
from config import APP_VERSION, IS_PACKAGED, STATIC_DIR
from services.settings_service import get_ui_settings
from services.system_theme_service import get_system_theme

main_bp = Blueprint('main', __name__)
_asset_v_cache = {'ts': 0.0, 'val': 0}


def _get_asset_version():
    """Return latest static CSS/JS modification timestamp (cached to cut disk walks)."""
    now = time.monotonic()
    if _asset_v_cache['val'] and (IS_PACKAGED or (now - _asset_v_cache['ts']) < 2.0):
        return _asset_v_cache['val']
    latest = 0
    for root, _dirs, files in os.walk(STATIC_DIR):
        for name in files:
            if name.endswith(('.css', '.js')) and name != 'tailwind.js':
                try:
                    mtime = int(os.path.getmtime(os.path.join(root, name)))
                    if mtime > latest:
                        latest = mtime
                except OSError:
                    pass
    val = latest or 1
    _asset_v_cache['ts'] = now
    _asset_v_cache['val'] = val
    return val


@main_bp.route('/')
def index():
    """Render the primary single-page application interface with DB-backed UI settings."""
    return render_template(
        'index.html',
        ui_settings=get_ui_settings(),
        asset_v=_get_asset_version(),
        system_theme=get_system_theme(),
        desktop_mode=bool(current_app.config.get('DESKTOP_MODE', False)),
        app_version=APP_VERSION,
    )

