"""Primary page rendering routes."""

from flask import Blueprint, render_template
from services.settings_service import get_ui_settings

main_bp = Blueprint('main', __name__)


@main_bp.route('/')
def index():
    """Render the primary single-page application interface with DB-backed UI settings."""
    return render_template('index.html', ui_settings=get_ui_settings())

