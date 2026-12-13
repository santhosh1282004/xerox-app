import datetime
from repositories import get_db, find_or_create_customer, next_prefixed_sequence
from services.income_service import generate_tx_number
from utils.formatters import paise_to_rupees, rupees_to_paise, normalize_datetime_str


def generate_bill_number(conn):
    """Generate next sequential bill number like BL-YYYY-1083."""
    year = datetime.datetime.now().strftime('%Y')
    cursor = conn.cursor()
    cursor.execute("SELECT bill_prefix FROM settings WHERE id = 1;")
    s_row = cursor.fetchone()
    prefix = s_row['bill_prefix'] if s_row and s_row['bill_prefix'] else 'BL'
    return next_prefixed_sequence(cursor, 'bills', 'bill_number', f"{prefix}-{year}-", min_seq=1082)


def get_next_bill_number():
    """Fetch the next sequential bill number using a managed connection."""
    with get_db() as conn:
        return generate_bill_number(conn)


def create_bill(data):
    """
    Create a bill with its line items and automatically record the corresponding
    income transaction linked to the bill in an atomic transaction.
    """
    with get_db() as conn:
        cursor = conn.cursor()
        bill_number = generate_bill_number(conn)
        created_at = normalize_datetime_str(data.get('created_at')) or datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

        cust_name = (data.get('customer_name') or 'Walk-in Customer').strip()
        cust_phone = (data.get('customer_phone') or '').strip()
        cust_email = (data.get('customer_email') or '').strip()
        cust_id = find_or_create_customer(cursor, cust_name, cust_phone, cust_email)

        items = data.get('items') or []
        subtotal_paise = 0
        has_xerox = False
        has_product = False
        prepared_items = []

        for it in items:
            qty = int(it.get('qty', 1))
            rate_paise = rupees_to_paise(it.get('rate', 0))
            line_tot_paise = qty * rate_paise
            subtotal_paise += line_tot_paise

            item_name = it.get('name') or 'Service Item'
            name_lower = item_name.lower()
            if any(k in name_lower for k in ('xerox', 'copy', 'print', 'binding', 'scan', 'lamination')):
                has_xerox = True
            else:
                has_product = True

            raw_code = it.get('product_id') or it.get('product_code') or ''
            prod_code = str(raw_code).strip() if raw_code else None
            prepared_items.append((prod_code, item_name, qty, rate_paise, line_tot_paise))

        disc_paise = rupees_to_paise(data.get('discount', 0))
        extra_paise = rupees_to_paise(data.get('extra_charges', 0))
        total_paise = max(0, subtotal_paise - disc_paise + extra_paise)
        payment_method = data.get('payment_method') or 'Cash'

        cursor.execute(
            """
            INSERT INTO bills (
                bill_number, customer_id, customer_name, customer_phone, customer_email,
                created_at, subtotal_paise, discount_paise, extra_charges_paise,
                total_paise, payment_method, payment_status, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID', ?);
            """,
            (
                bill_number, cust_id, cust_name, cust_phone, cust_email,
                created_at, subtotal_paise, disc_paise, extra_paise,
                total_paise, payment_method, data.get('notes'),
            ),
        )
        bill_id = cursor.lastrowid

        cursor.executemany(
            """
            INSERT INTO bill_items (bill_id, product_code, item_name, quantity, rate_paise, line_total_paise)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            [(bill_id, pc, name, qty, rate_p, line_p) for pc, name, qty, rate_p, line_p in prepared_items],
        )

        if has_xerox and has_product:
            cat = 'Combo Services'
        elif has_product:
            cat = 'Product Sales'
        else:
            cat = 'Xerox Services'

        next_tx = generate_tx_number(conn)
        item_names = [f"{it.get('qty', 1)}x {it.get('name')}" for it in items[:2]]
        desc_summary = ", ".join(item_names) if item_names else "Counter Service"
        if len(items) > 2:
            desc_summary += f" (+{len(items) - 2} more)"

        total_qty = sum(int(it.get('qty', 1)) for it in items)
        unit_rate_paise = (subtotal_paise // max(1, total_qty)) if total_qty > 0 else 0

        cursor.execute(
            """
            INSERT INTO income_transactions (
                tx_number, created_at, customer_id, customer_name, customer_phone,
                category, description, quantity, unit_rate_paise, discount_paise,
                amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?);
            """,
            (
                next_tx, created_at, cust_id, cust_name, cust_phone,
                cat, desc_summary, total_qty, unit_rate_paise, disc_paise,
                total_paise, payment_method, bill_id,
            ),
        )

        return {
            "bill_id": bill_id,
            "bill_number": bill_number,
            "total": paise_to_rupees(total_paise),
            "customer_name": cust_name,
            "customer_email": cust_email,
            "created_at": created_at,
        }


def get_bill(bill_id):
    """Retrieve full bill details with items and shop settings for printing/export."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM bills WHERE id = ? OR bill_number = ?;", (bill_id, bill_id))
        bill = cursor.fetchone()
        if not bill:
            return None

        cursor.execute("SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC;", (bill['id'],))
        items_rows = cursor.fetchall()

        cursor.execute("SELECT * FROM settings WHERE id = 1;")
        settings = cursor.fetchone()

        items = [
            {
                "id": it['id'],
                "product_code": it['product_code'] or '',
                "item_name": it['item_name'],
                "quantity": it['quantity'],
                "rate": paise_to_rupees(it['rate_paise']),
                "line_total": paise_to_rupees(it['line_total_paise']),
            }
            for it in items_rows
        ]

        cust_email = bill['customer_email'] if 'customer_email' in bill.keys() else ''
        return {
            "id": bill['id'],
            "bill_number": bill['bill_number'],
            "customer_name": bill['customer_name'],
            "customer_phone": bill['customer_phone'] or '',
            "customer_email": cust_email or '',
            "created_at": bill['created_at'],
            "subtotal": paise_to_rupees(bill['subtotal_paise']),
            "discount": paise_to_rupees(bill['discount_paise']),
            "extra_charges": paise_to_rupees(bill['extra_charges_paise']),
            "total": paise_to_rupees(bill['total_paise']),
            "payment_method": bill['payment_method'],
            "payment_status": bill['payment_status'],
            "items": items,
            "shop": {
                "name": settings['shop_name'] if settings else 'Sri Sakthi Xerox',
                "tagline": settings['tagline'] if settings else 'Precision Xerox & Digital Printing Services',
                "address": settings['address'] if settings else 'Sri Mariamman Building, Thuraiyur Main Road, Namakkal',
                "phone": settings['phone'] if settings else '+91 7010146966',
                "gst_number": settings['gst_number'] if settings else '',
            },
        }
