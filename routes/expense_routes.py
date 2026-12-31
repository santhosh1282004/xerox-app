"""Expense & spending ledger API routes."""

from flask import Blueprint, jsonify, request
from routes.common import parse_ledger_query_args
from services.expense_service import (
    create_expense,
    delete_expense,
    get_expense,
    get_spending_summary,
    list_expenses,
    update_expense,
)

expense_bp = Blueprint('expense', __name__)


@expense_bp.route('/api/summary/spending')
def api_spending_summary():
    """Return spending summary metrics."""
    return jsonify(get_spending_summary())


@expense_bp.route('/api/expenses', methods=['GET'])
def api_list_expenses():
    """List shop expenses with filters and pagination."""
    params = parse_ledger_query_args(request.args, default_per_page=10)
    return jsonify(list_expenses(**params))


@expense_bp.route('/api/expenses', methods=['POST'])
def api_create_expense():
    """Record a new shop expense."""
    data = request.get_json(silent=True) or {}
    try:
        return jsonify(create_expense(data)), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@expense_bp.route('/api/expenses/<int:expense_id>', methods=['GET'])
def api_get_expense(expense_id):
    """Retrieve details for a single expense record."""
    exp = get_expense(expense_id)
    if not exp:
        return jsonify({"error": "Expense not found"}), 404
    return jsonify(exp)


@expense_bp.route('/api/expenses/<int:expense_id>', methods=['PUT'])
def api_update_expense(expense_id):
    """Update an existing expense record."""
    data = request.get_json(silent=True) or {}
    success, res = update_expense(expense_id, data)
    if not success:
        return jsonify({"error": res}), 400
    return jsonify(res)


@expense_bp.route('/api/expenses/<int:expense_id>', methods=['DELETE'])
def api_delete_expense(expense_id):
    """Delete an expense record (moves record to Recycle Bin)."""
    success, msg = delete_expense(expense_id)
    if success:
        return jsonify({"message": msg})
    return jsonify({"error": msg}), 404

