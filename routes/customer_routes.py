"""Customers directory, profile CRUD, purchase history, and CSV export API routes."""

from flask import Blueprint, Response, jsonify, request
from services.customer_service import (
    create_customer,
    export_customers_csv,
    get_customer_history,
    get_next_customer_id,
    list_customers,
    mark_customer_entry_paid,
    update_customer,
)
from utils.formatters import parse_positive_int

customer_bp = Blueprint('customers', __name__)


@customer_bp.route('/api/customers', methods=['GET'])
def api_list_customers():
    """List customers with search, visit/spend filters, column sorting, pagination, and global KPIs."""
    search = request.args.get('search', '').strip()
    min_visits = request.args.get('min_visits')
    max_visits = request.args.get('max_visits')
    min_spent = request.args.get('min_spent')
    max_spent = request.args.get('max_spent')
    sort_by = request.args.get('sort_by', 'spent').strip().lower()
    sort_order = request.args.get('sort_order', 'desc').strip().lower()
    page = parse_positive_int(request.args.get('page'), default=1, min_val=1)
    per_page = parse_positive_int(request.args.get('per_page'), default=10, min_val=1, max_val=200)
    return jsonify(
        list_customers(
            search=search,
            min_visits=min_visits,
            max_visits=max_visits,
            min_spent=min_spent,
            max_spent=max_spent,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            per_page=per_page,
        )
    )


@customer_bp.route('/api/customers/next-id', methods=['GET'])
def api_next_customer_id():
    """Return the next auto-assigned customer ID."""
    return jsonify({"next_id": get_next_customer_id()})


@customer_bp.route('/api/customers', methods=['POST'])
def api_create_customer():
    """Create a new customer."""
    payload = request.get_json(silent=True) or {}
    cust, err, status = create_customer(payload)
    if err:
        return jsonify({"error": err}), status
    return jsonify({"customer": cust, "message": "Customer added successfully"}), status


@customer_bp.route('/api/customers/<int:customer_id>', methods=['PUT'])
def api_update_customer(customer_id):
    """Update customer name, phone, and email."""
    payload = request.get_json(silent=True) or {}
    cust, err, status = update_customer(customer_id, payload)
    if err:
        return jsonify({"error": err}), status
    return jsonify({"customer": cust, "message": "Customer updated successfully"}), status


@customer_bp.route('/api/customers/<int:customer_id>/history', methods=['GET'])
def api_customer_history(customer_id):
    """Return full purchase history (direct income entries + itemized bills) for a customer."""
    data = get_customer_history(customer_id)
    if data is None:
        return jsonify({"error": "Customer not found"}), 404
    return jsonify(data)


@customer_bp.route('/api/customers/<int:customer_id>/history/<int:income_id>/mark-paid', methods=['POST'])
def api_mark_customer_entry_paid(customer_id, income_id):
    """Mark an unpaid income entry (and linked bill, if any) as Paid."""
    ok, msg, status = mark_customer_entry_paid(customer_id, income_id)
    if not ok:
        return jsonify({"error": msg}), status
    return jsonify({"message": msg}), status


@customer_bp.route('/api/customers/export/csv', methods=['GET'])
def api_export_customers_csv():
    """Download the filtered customer directory as CSV."""
    search = request.args.get('search', '').strip()
    min_visits = request.args.get('min_visits')
    max_visits = request.args.get('max_visits')
    min_spent = request.args.get('min_spent')
    max_spent = request.args.get('max_spent')
    sort_by = request.args.get('sort_by', 'spent').strip().lower()
    sort_order = request.args.get('sort_order', 'desc').strip().lower()
    csv_text = export_customers_csv(
        search=search,
        min_visits=min_visits,
        max_visits=max_visits,
        min_spent=min_spent,
        max_spent=max_spent,
        sort_by=sort_by,
        sort_order=sort_order,
    )
    return Response(
        csv_text,
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment;filename=customers_directory.csv"},
    )

