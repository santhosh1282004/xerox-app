"""Income & counter API routes."""

from flask import Blueprint, jsonify, request
from routes.common import parse_ledger_query_args
from services.income_service import (
    create_income,
    delete_income,
    get_income,
    get_today_summary,
    list_income,
    update_income,
)

income_bp = Blueprint('income', __name__)


@income_bp.route('/api/summary/today')
def api_today_summary():
    """Return metrics for today's counter display."""
    return jsonify(get_today_summary())


@income_bp.route('/api/income', methods=['GET'])
def api_list_income():
    """List income transactions with search, date/amount range, filters, and pagination."""
    params = parse_ledger_query_args(request.args, default_per_page=10)
    params['payment_status'] = request.args.get('payment_status')
    return jsonify(list_income(**params))


@income_bp.route('/api/income', methods=['POST'])
def api_create_income():
    """Create a new income transaction."""
    data = request.get_json(silent=True) or {}
    return jsonify(create_income(data)), 201


@income_bp.route('/api/income/<int:income_id>', methods=['GET'])
def api_get_income(income_id):
    """Retrieve details for a single income transaction."""
    item = get_income(income_id)
    if not item:
        return jsonify({"error": "Transaction not found"}), 404
    return jsonify(item)


@income_bp.route('/api/income/<int:income_id>', methods=['PUT'])
def api_update_income(income_id):
    """Update an existing income transaction."""
    data = request.get_json(silent=True) or {}
    success, res = update_income(income_id, data)
    if not success:
        return jsonify({"error": res}), 400
    return jsonify(res)


@income_bp.route('/api/income/<int:income_id>', methods=['DELETE'])
def api_delete_income(income_id):
    """Delete an income transaction (moves record to Recycle Bin)."""
    success, msg = delete_income(income_id)
    if success:
        return jsonify({"message": msg})
    return jsonify({"error": msg}), 404

