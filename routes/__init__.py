"""Flask route blueprints registration."""

from .analysis_routes import analysis_bp
from .billing_routes import billing_bp
from .customer_routes import customer_bp
from .expense_routes import expense_bp
from .google_routes import google_bp
from .income_routes import income_bp
from .main_routes import main_bp
from .master_routes import master_bp
from .product_routes import product_bp
from .recycle_bin_routes import recycle_bin_bp
from .settings_routes import settings_bp
from .update_routes import update_bp

ALL_BLUEPRINTS = (
    main_bp,
    income_bp,
    billing_bp,
    expense_bp,
    analysis_bp,
    customer_bp,
    product_bp,
    master_bp,
    settings_bp,
    google_bp,
    recycle_bin_bp,
    update_bp,
)


def register_blueprints(app):
    """Register all application HTTP and API blueprints onto the Flask app."""
    for bp in ALL_BLUEPRINTS:
        app.register_blueprint(bp)
