"""Google Account OAuth Login, Status, Disconnect, and Drive Backup routes."""

from flask import Blueprint, jsonify
from services.google_service import (
    disconnect_google,
    get_google_status,
    perform_drive_backup,
    start_google_login,
)

google_bp = Blueprint('google', __name__)


@google_bp.route('/api/google/status', methods=['GET'])
def api_google_status():
    """Return Google account connection and real-time Drive backup status."""
    return jsonify(get_google_status())


@google_bp.route('/api/google/login', methods=['POST'])
def api_google_login():
    """Open Google OAuth sign-in flow in the default browser."""
    ok, msg = start_google_login()
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()}), (200 if ok else 400)


@google_bp.route('/api/google/logout', methods=['POST'])
def api_google_logout():
    """Disconnect Google account locally."""
    ok, msg = disconnect_google()
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()})


@google_bp.route('/api/google/backup-now', methods=['POST'])
def api_google_backup_now():
    """Trigger an immediate Google Drive backup of the SQLite database."""
    ok, msg = perform_drive_backup(force=True)
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()}), (200 if ok else 400)

