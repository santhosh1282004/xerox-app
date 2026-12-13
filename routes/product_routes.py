"""Product & service catalog API routes."""

from flask import Blueprint, jsonify, request
from services.product_service import (
    create_product,
    delete_product,
    get_product,
    get_product_by_code,
    list_products,
    update_product,
)

product_bp = Blueprint('product', __name__)


@product_bp.route('/api/products', methods=['GET'])
def api_list_products():
    """Retrieve catalog of products and services."""
    return jsonify(list_products())


@product_bp.route('/api/products', methods=['POST'])
def api_create_product():
    """Add a new product or service with manual Product ID, Name, and Price."""
    data = request.get_json(silent=True) or {}
    success, res = create_product(data)
    if not success:
        return jsonify({"error": res}), 400
    return jsonify(res), 201


@product_bp.route('/api/products/<int:prod_id>', methods=['GET'])
def api_get_product(prod_id):
    """Retrieve details for a single product."""
    prod = get_product(prod_id)
    if not prod:
        return jsonify({"error": "Product not found"}), 404
    return jsonify(prod)


@product_bp.route('/api/products/<int:prod_id>', methods=['PUT'])
def api_update_product(prod_id):
    """Update an existing product or service."""
    data = request.get_json(silent=True) or {}
    success, msg = update_product(prod_id, data)
    if not success:
        return jsonify({"error": msg}), 400
    return jsonify({"message": msg})


@product_bp.route('/api/products/<int:prod_id>', methods=['DELETE'])
def api_delete_product(prod_id):
    """Delete a product or service from the catalog."""
    success, msg = delete_product(prod_id)
    if not success:
        return jsonify({"error": msg}), 404
    return jsonify({"message": msg})


@product_bp.route('/api/products/lookup', methods=['GET'])
def api_lookup_product():
    """Lookup product by product_code (Product ID)."""
    code = request.args.get('code', '').strip()
    prod = get_product_by_code(code)
    if not prod:
        return jsonify({"error": "Product not found"}), 404
    return jsonify(prod)

