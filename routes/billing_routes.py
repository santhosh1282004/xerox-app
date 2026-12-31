"""Billing, invoice rendering, PDF conversion, and SMTP email delivery routes."""

from flask import Blueprint, Response, jsonify, request
from services.bill_export_service import (
    convert_image_to_pdf_bytes,
    render_bill_to_image_bytes,
    send_bill_pdf_email,
)
from services.billing_service import cancel_bill, create_bill, get_bill, get_next_bill_number

billing_bp = Blueprint('billing', __name__)


def _safe_bill_filename(bill, ext):
    return f"{bill['bill_number']}.{ext}".replace('/', '_')


@billing_bp.route('/api/bills/next-number')
def api_next_bill_number():
    """Return the next auto-generated bill number."""
    return jsonify({"bill_number": get_next_bill_number()})


@billing_bp.route('/api/bills', methods=['POST'])
def api_create_bill():
    """Create an invoice with line items and link it into income transactions."""
    data = request.get_json(silent=True) or {}
    try:
        return jsonify(create_bill(data)), 201
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400


@billing_bp.route('/api/bills/<bill_id>', methods=['GET'])
def api_get_bill(bill_id):
    """Retrieve full bill details with shop details for printing."""
    bill = get_bill(bill_id)
    if not bill:
        return jsonify({"error": "Bill not found"}), 404
    return jsonify(bill)


@billing_bp.route('/api/bills/<bill_id>/cancel', methods=['POST'])
def api_cancel_bill(bill_id):
    """Cancel a saved bill and mark its linked income entry as Cancelled."""
    ok, msg, bill_data = cancel_bill(bill_id)
    if not ok:
        status = 404 if 'not found' in msg.lower() else 400
        return jsonify({"error": msg}), status
    return jsonify({"message": msg, "bill": bill_data})


@billing_bp.route('/api/bills/<bill_id>/image', methods=['GET', 'POST'])
def api_bill_image(bill_id):
    """Convert bill into a PNG image and return it."""
    bill = get_bill(bill_id)
    if not bill:
        return jsonify({"error": "Bill not found"}), 404
    data = request.get_json(silent=True) or {}
    img_bytes = render_bill_to_image_bytes(bill, client_image_b64=data.get('image_base64'))
    filename = _safe_bill_filename(bill, 'png')
    return Response(
        img_bytes,
        mimetype="image/png",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@billing_bp.route('/api/bills/<bill_id>/pdf', methods=['GET', 'POST'])
def api_bill_pdf(bill_id):
    """Convert bill -> image -> PDF and return downloadable PDF."""
    bill = get_bill(bill_id)
    if not bill:
        return jsonify({"error": "Bill not found"}), 404
    data = request.get_json(silent=True) or {}
    img_bytes = render_bill_to_image_bytes(bill, client_image_b64=data.get('image_base64'))
    pdf_bytes = convert_image_to_pdf_bytes(img_bytes)
    filename = _safe_bill_filename(bill, 'pdf')
    return Response(
        pdf_bytes,
        mimetype="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@billing_bp.route('/api/bills/<bill_id>/send-email', methods=['POST'])
def api_send_bill_email(bill_id):
    """Convert bill -> image -> PDF and send the PDF via SMTP using .env mail credentials."""
    bill = get_bill(bill_id)
    if not bill:
        return jsonify({"error": "Bill not found"}), 404
    data = request.get_json(silent=True) or {}
    recipient_email = (data.get('recipient_email') or bill.get('customer_email') or '').strip()
    try:
        img_bytes = render_bill_to_image_bytes(bill, client_image_b64=data.get('image_base64'))
        pdf_bytes = convert_image_to_pdf_bytes(img_bytes)
        result = send_bill_pdf_email(bill, recipient_email, pdf_bytes)
        return jsonify({
            "message": f"Invoice PDF sent to {result['sent_to']}",
            "sent_to": result['sent_to'],
            "filename": result['filename'],
        })
    except ValueError as ve:
        return jsonify({"error": str(ve)}), 400
    except Exception as exc:
        return jsonify({"error": f"Failed to send email: {str(exc)}"}), 500

