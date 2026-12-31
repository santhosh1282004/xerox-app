"""Admin shop profile, UI preferences (ui_settings), & .env mail configuration routes."""

import os
from flask import Blueprint, jsonify, request, send_file
from config import DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT, SHOP_LOGO_PATH
from services.env_service import get_mail_settings, save_mail_settings
from services.settings_service import (
    get_shop_settings,
    get_ui_settings,
    remove_shop_logo,
    save_shop_logo,
    update_shop_settings,
    update_ui_settings,
)
from services.system_theme_service import get_system_theme

settings_bp = Blueprint('settings', __name__)


@settings_bp.route('/api/settings', methods=['GET'])
def api_get_settings():
    """Get shop & terminal details from admin_settings."""
    return jsonify(get_shop_settings())


@settings_bp.route('/api/settings', methods=['POST'])
def api_update_settings():
    """Update shop & terminal details in admin_settings."""
    data = request.get_json(silent=True) or {}
    updated = update_shop_settings(data)
    return jsonify({"message": "Admin settings updated successfully", "settings": updated})


@settings_bp.route('/api/shop-logo', methods=['GET'])
def api_get_shop_logo():
    """Serve the uploaded company logo image if present."""
    if not os.path.exists(SHOP_LOGO_PATH):
        return jsonify({"error": "No company logo uploaded"}), 404
    resp = send_file(SHOP_LOGO_PATH, mimetype='image/png')
    resp.headers['Cache-Control'] = 'no-store'
    return resp


@settings_bp.route('/api/settings/logo', methods=['POST'])
def api_upload_shop_logo():
    """Upload or replace the company logo image."""
    file_obj = request.files.get('logo')
    ok, res = save_shop_logo(file_obj)
    if not ok:
        return jsonify({"error": res}), 400
    return jsonify({"message": "Company logo uploaded!", **res})


@settings_bp.route('/api/settings/logo', methods=['DELETE'])
def api_delete_shop_logo():
    """Remove the uploaded company logo so the shop name displays instead."""
    meta = remove_shop_logo()
    return jsonify({"message": "Logo removed. Shop name will show everywhere.", **meta})


@settings_bp.route('/api/settings/ui', methods=['GET'])
def api_get_ui_settings():
    """Get UI look, text controls, accent color, contrast, and language from ui_settings."""
    return jsonify(get_ui_settings())


@settings_bp.route('/api/settings/ui', methods=['POST', 'PUT'])
def api_update_ui_settings():
    """Persist UI preferences into ui_settings table."""
    data = request.get_json(silent=True) or {}
    updated = update_ui_settings(data)
    return jsonify({"message": "UI preferences saved", "settings": updated})


@settings_bp.route('/api/system-theme', methods=['GET'])
def api_get_system_theme():
    """Return the host OS theme ('dark' or 'light') for desktop Auto mode."""
    resp = jsonify({"theme": get_system_theme()})
    resp.headers['Cache-Control'] = 'no-store'
    return resp


@settings_bp.route('/api/settings/mail', methods=['GET'])
def api_get_mail_settings():
    """Return Mail ID and SMTP config from .env (never exposing raw password)."""
    return jsonify(get_mail_settings())


@settings_bp.route('/api/settings/mail', methods=['POST'])
def api_save_mail_settings():
    """Save Mail ID, password, and SMTP settings into .env and mirror non-secrets to admin_settings."""
    data = request.get_json(silent=True) or {}
    mail_email = (data.get('mail_email') or '').strip()
    mail_password = data.get('mail_password')
    smtp_host = (data.get('smtp_host') or DEFAULT_SMTP_HOST).strip()
    smtp_port = data.get('smtp_port') or DEFAULT_SMTP_PORT

    if not mail_email:
        return jsonify({"error": "Mail ID is required"}), 400

    existing = get_mail_settings()
    if (mail_password is None or mail_password == '') and not existing.get('has_password'):
        return jsonify({"error": "Mail password / App password is required"}), 400

    updated = save_mail_settings(
        mail_email=mail_email,
        mail_password=mail_password,
        smtp_host=smtp_host,
        smtp_port=smtp_port,
    )
    return jsonify({
        "message": "Mail credentials saved to .env successfully",
        "settings": updated,
    })
