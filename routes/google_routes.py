"""Google Account OAuth Login, Status, Disconnect, and Drive Backup routes."""

from flask import Blueprint, jsonify, request
from services.google_service import (
    cancel_google_login,
    disconnect_google,
    get_google_status,
    perform_drive_backup,
    restore_from_cloud,
    set_auto_backup,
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


@google_bp.route('/api/google/cancel', methods=['POST'])
def api_google_cancel():
    """Cancel an active browser OAuth sign-in wait immediately."""
    ok, msg = cancel_google_login()
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()})


@google_bp.route('/api/google/logout', methods=['POST'])
def api_google_logout():
    """Sign out from Google locally (Drive backups stay safe)."""
    ok, msg = disconnect_google()
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()})


@google_bp.route('/api/google/auto-backup', methods=['POST'])
def api_google_auto_backup():
    """Toggle Google Drive Auto Backup ON or OFF."""
    payload = request.get_json(silent=True) or {}
    enabled = bool(payload.get('enabled', True))
    ok, msg = set_auto_backup(enabled)
    return jsonify({'ok': ok, 'message': msg, 'status': get_google_status()})


@google_bp.route('/api/google/backup-now', methods=['POST'])
def api_google_backup_now():
    """Trigger an immediate Google Drive backup of the SQLite database."""
    payload = request.get_json(silent=True) or {}
    confirm_overwrite = bool(payload.get('confirm_overwrite', False))
    ok, msg = perform_drive_backup(force=True, confirm_overwrite=confirm_overwrite)
    status = get_google_status()
    needs_confirm = bool(not ok and status.get('overwrite_confirm_required'))
    return jsonify({
        'ok': ok,
        'needs_confirm': needs_confirm,
        'message': msg,
        'status': status,
    }), (200 if ok else (409 if needs_confirm else 400))


@google_bp.route('/api/google/restore', methods=['POST'])
def api_google_restore():
    """Download and restore Bill Pay data from Google Drive (saves a local safety copy first)."""
    ok, msg, safety_name = restore_from_cloud()
    return jsonify({
        'ok': ok,
        'message': msg,
        'safety_backup': safety_name,
        'status': get_google_status(),
    }), (200 if ok else 400)

