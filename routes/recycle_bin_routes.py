"""Recycle Bin recovery and purge API routes (backed by income_recycle_bin & expense_recycle_bin)."""

from flask import Blueprint, jsonify, request
from services.recycle_bin_service import (
    delete_recycle_record_permanent,
    empty_recycle_bin,
    get_recycle_record,
    get_recycle_summary,
    list_recycle_records,
    restore_all_recycle_records,
    restore_recycle_record,
)
from utils.formatters import parse_csv_list, parse_positive_int

recycle_bin_bp = Blueprint('recycle_bin', __name__)


def _resolve_rec_type(raw_val):
    rt = (raw_val or 'income').strip().lower()
    return 'expense' if rt in ('expense', 'spending') else 'income'


@recycle_bin_bp.route('/api/recycle-bin/summary', methods=['GET'])
def api_recycle_summary():
    """Return count summary for Income and Expense Recycle Bin tables."""
    return jsonify(get_recycle_summary())


@recycle_bin_bp.route('/api/recycle-bin', methods=['GET'])
def api_list_recycle_bin():
    """List deleted records separated by table with search, filters, and pagination."""
    rec_type = _resolve_rec_type(request.args.get('type'))
    search = request.args.get('search', '').strip()
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    min_amt = request.args.get('min_amt')
    max_amt = request.args.get('max_amt')
    payment_methods = parse_csv_list(request.args.get('payment_methods'))
    categories = parse_csv_list(request.args.get('categories'))
    payment_status = request.args.get('payment_status')
    sort_by = request.args.get('sort_by', 'deleted_at').strip().lower()
    sort_order = request.args.get('sort_order', 'desc').strip().lower()
    page = parse_positive_int(request.args.get('page'), default=1, min_val=1)
    per_page = parse_positive_int(request.args.get('per_page'), default=10, min_val=1, max_val=200)
    return jsonify(
        list_recycle_records(
            record_type=rec_type,
            search=search,
            start_date=start_date,
            end_date=end_date,
            min_amt=min_amt,
            max_amt=max_amt,
            payment_methods=payment_methods,
            categories=categories,
            payment_status=payment_status,
            sort_by=sort_by,
            sort_order=sort_order,
            page=page,
            per_page=per_page,
        )
    )


@recycle_bin_bp.route('/api/recycle-bin/<int:recycle_id>', methods=['GET'])
def api_get_recycle_record(recycle_id):
    """Get complete original column data and deletion details for a deleted record."""
    rec_type = _resolve_rec_type(request.args.get('type'))
    item = get_recycle_record(recycle_id, record_type=rec_type)
    if not item:
        return jsonify({"error": "Deleted record not found"}), 404
    return jsonify(item)


@recycle_bin_bp.route('/api/recycle-bin/restore-all', methods=['POST'])
def api_restore_all_recycle_records():
    """Restore every record in income_recycle_bin or expense_recycle_bin at once."""
    body = request.get_json(silent=True) or {}
    rec_type = _resolve_rec_type(request.args.get('type') or body.get('type'))
    _, count, msg = restore_all_recycle_records(record_type=rec_type)
    return jsonify({"restored_count": count, "message": msg})


@recycle_bin_bp.route('/api/recycle-bin/<int:recycle_id>/restore', methods=['POST'])
def api_restore_recycle_record(recycle_id):
    """Restore a deleted record back to income or expense."""
    body = request.get_json(silent=True) or {}
    rec_type = _resolve_rec_type(request.args.get('type') or body.get('type'))
    success, msg = restore_recycle_record(recycle_id, record_type=rec_type)
    if not success:
        return jsonify({"error": msg}), 404
    return jsonify({"message": msg})


@recycle_bin_bp.route('/api/recycle-bin/<int:recycle_id>', methods=['DELETE'])
def api_permanent_delete_recycle_record(recycle_id):
    """Permanently delete a record from its recycle bin table."""
    rec_type = _resolve_rec_type(request.args.get('type'))
    success, msg = delete_recycle_record_permanent(recycle_id, record_type=rec_type)
    if not success:
        return jsonify({"error": msg}), 404
    return jsonify({"message": msg})


@recycle_bin_bp.route('/api/recycle-bin/empty', methods=['DELETE'])
def api_empty_recycle_bin():
    """Empty income_recycle_bin, expense_recycle_bin, or both."""
    rec_type = request.args.get('type')
    if rec_type:
        rec_type = _resolve_rec_type(rec_type)
    _, msg = empty_recycle_bin(rec_type)
    return jsonify({"message": msg})
