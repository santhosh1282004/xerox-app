"""Application entrypoint & Flask factory for Bill Pay."""

import os
from flask import Flask, jsonify, request
from config import DEFAULT_HOST, DEFAULT_PORT, SECRET_KEY, STATIC_DIR, TEMPLATE_DIR
from repositories.database import init_db
from routes import register_blueprints
from services.env_service import load_env_file


def create_app():
    """Configure and return the initialized Flask application instance."""
    load_env_file()

    application = Flask(
        __name__,
        template_folder=TEMPLATE_DIR,
        static_folder=STATIC_DIR,
    )
    application.config['SECRET_KEY'] = SECRET_KEY

    init_db()
    register_blueprints(application)
    _register_error_handlers(application)
    try:
        from services.google_service import ensure_sync_worker_started
        ensure_sync_worker_started()
    except Exception:
        pass
    return application


def _register_error_handlers(application):
    """Ensure API endpoints return consistent JSON payloads on HTTP errors."""
    @application.errorhandler(404)
    def handle_not_found(err):
        if request.path.startswith('/api/'):
            return jsonify({"error": "Endpoint or resource not found"}), 404
        return err

    @application.errorhandler(405)
    def handle_method_not_allowed(err):
        if request.path.startswith('/api/'):
            return jsonify({"error": "Method not allowed"}), 405
        return err

    @application.errorhandler(500)
    def handle_internal_error(err):
        if request.path.startswith('/api/'):
            return jsonify({"error": "Internal server error"}), 500
        return err


app = create_app()

if __name__ == '__main__':
    host = os.environ.get('HOST', DEFAULT_HOST)
    port = int(os.environ.get('PORT', DEFAULT_PORT))
    print(f"Bill Pay running at http://127.0.0.1:{port}")
    app.run(host=host, port=port, debug=False)
