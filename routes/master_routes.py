"""Master data API routes for dynamic Income Types and Expense Types."""

from flask import Blueprint, jsonify, request
from services.master_service import (
    create_master_type,
    delete_master_type,
    list_master_types,
    update_master_type,
)

master_bp = Blueprint('master', __name__)


def _handle_list(kind):
    active_only = request.args.get('active_only', '').lower() in ('1', 'true', 'yes')
    return jsonify(list_master_types(kind, active_only=active_only))


def _handle_create(kind):
    data = request.get_json(silent=True) or {}
    ok, res = create_master_type(kind, data)
    if not ok:
        return jsonify({"error": res}), 400
    return jsonify(res), 201


def _handle_update(kind, type_id):
    data = request.get_json(silent=True) or {}
    ok, res = update_master_type(kind, type_id, data)
    if not ok:
        status = 404 if 'not found' in str(res).lower() else 400
        return jsonify({"error": res}), status
    return jsonify(res)


def _handle_delete(kind, type_id):
    ok, msg = delete_master_type(kind, type_id)
    if not ok:
        return jsonify({"error": msg}), 404
    return jsonify({"message": msg})


@master_bp.route('/api/master/income-types', methods=['GET'])
def api_list_income_types():
    return _handle_list('income')


@master_bp.route('/api/master/income-types', methods=['POST'])
def api_create_income_type():
    return _handle_create('income')


@master_bp.route('/api/master/income-types/<int:type_id>', methods=['PUT'])
def api_update_income_type(type_id):
    return _handle_update('income', type_id)


@master_bp.route('/api/master/income-types/<int:type_id>', methods=['DELETE'])
def api_delete_income_type(type_id):
    return _handle_delete('income', type_id)


@master_bp.route('/api/master/expense-types', methods=['GET'])
def api_list_expense_types():
    return _handle_list('expense')


@master_bp.route('/api/master/expense-types', methods=['POST'])
def api_create_expense_type():
    return _handle_create('expense')


@master_bp.route('/api/master/expense-types/<int:type_id>', methods=['PUT'])
def api_update_expense_type(type_id):
    return _handle_update('expense', type_id)


@master_bp.route('/api/master/expense-types/<int:type_id>', methods=['DELETE'])
def api_delete_expense_type(type_id):
    return _handle_delete('expense', type_id)

