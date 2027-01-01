"""API endpoints for Stage 1.5 self-update check, verified download, and installer launch."""

from flask import Blueprint, jsonify, request
from services.update_service import (
    check_for_updates,
    get_update_status,
    open_downloaded_installer,
    open_updates_folder,
    start_update_download,
)

update_bp = Blueprint('updates', __name__)


@update_bp.route('/api/updates/check', methods=['GET'])
def api_check_updates():
    force = request.args.get('force', '').lower() in ('1', 'true', 'yes')
    return jsonify(check_for_updates(force=force))


@update_bp.route('/api/updates/status', methods=['GET'])
def api_update_status():
    return jsonify(get_update_status())


@update_bp.route('/api/updates/download', methods=['POST'])
def api_download_update():
    ok, msg, status = start_update_download()
    return jsonify({'ok': ok, 'message': msg, 'update': status}), (200 if ok else 400)


@update_bp.route('/api/updates/install', methods=['POST'])
def api_install_update():
    payload = request.get_json(silent=True) or {}
    close_app = bool(payload.get('close_app', True))
    ok, msg = open_downloaded_installer(close_app=close_app)
    return jsonify({'ok': ok, 'message': msg}), (200 if ok else 400)


@update_bp.route('/api/updates/open-folder', methods=['POST'])
def api_open_updates_folder():
    ok, msg = open_updates_folder()
    return jsonify({'ok': ok, 'message': msg}), (200 if ok else 400)

