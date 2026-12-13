"""Shop profile & .env mail configuration API routes."""

from flask import Blueprint, jsonify, request
from config import DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT
from services.env_service import get_mail_settings, save_mail_settings
from services.settings_service import get_shop_settings, update_shop_settings

settings_bp = Blueprint('settings', __name__)


@settings_bp.route('/api/settings', methods=['GET'])
def api_get_settings():
    """Get shop settings and default rates."""
    return jsonify(get_shop_settings())


@settings_bp.route('/api/settings', methods=['POST'])
def api_update_settings():
    """Update shop settings and default rates."""
    data = request.get_json(silent=True) or {}
    update_shop_settings(data)
    return jsonify({"message": "Settings updated successfully"})


@settings_bp.route('/api/settings/mail', methods=['GET'])
def api_get_mail_settings():
    """Return Mail ID and SMTP config from .env (never exposing raw password)."""
    return jsonify(get_mail_settings())


@settings_bp.route('/api/settings/mail', methods=['POST'])
def api_save_mail_settings():
    """Save Mail ID, password, and SMTP settings directly into .env."""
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

