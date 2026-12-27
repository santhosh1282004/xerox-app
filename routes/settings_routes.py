"""Admin shop profile, UI preferences (ui_settings), & .env mail configuration routes."""

from flask import Blueprint, jsonify, request
from config import DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT
from services.env_service import get_mail_settings, save_mail_settings
from services.settings_service import (
    get_shop_settings,
    get_ui_settings,
    sync_mail_metadata_to_admin,
    update_shop_settings,
    update_ui_settings,
)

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
    sync_mail_metadata_to_admin(
        mail_email=updated['mail_email'],
        smtp_host=updated['smtp_host'],
        smtp_port=updated['smtp_port'],
    )
    return jsonify({
        "message": "Mail credentials saved to .env successfully",
        "settings": updated,
    })
