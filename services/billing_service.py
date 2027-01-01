import datetime
from repositories import get_db, find_or_create_customer, next_prefixed_sequence
from services.income_service import generate_tx_number
from services.master_service import resolve_type_ref
from services.settings_service import get_shop_logo_meta
from utils.formatters import paise_to_rupees, rupees_to_paise, normalize_datetime_str


def generate_bill_number(conn):
    """Generate next sequential bill number (starts at BL-YYYY-1 on fresh DB)."""
    year = datetime.datetime.now().strftime('%Y')
    cursor = conn.cursor()
    cursor.execute("SELECT bill_prefix FROM admin_settings WHERE id = 1;")
    s_row = cursor.fetchone()
    prefix = s_row['bill_prefix'] if s_row and s_row['bill_prefix'] else 'BL'
    return next_prefixed_sequence(cursor, 'bill', 'bill_number', f"{prefix}-{year}-", min_seq=0)


def get_next_bill_number():
    """Fetch the next sequential bill number using a managed connection."""
    with get_db() as conn:
        return generate_bill_number(conn)


def create_bill(data):
    """
    Create a bill with its line items and automatically record the matching
    income row linked via bill_id and customer_id in one atomic transaction.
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
        if not items:
            raise ValueError("Bill must contain at least one item.")
        subtotal_paise = 0
        has_service = False
        has_product = False
        prepared_items = []

        for it in items:
            try:
                qty = int(it.get('qty', 1))
            except (TypeError, ValueError):
                raise ValueError("Item quantity must be a whole number.")
            if qty <= 0:
                raise ValueError("Item quantity must be greater than zero.")
            rate_paise = rupees_to_paise(it.get('rate', 0))
            if rate_paise < 0:
                raise ValueError("Item rate cannot be negative.")
            line_tot_paise = qty * rate_paise
            subtotal_paise += line_tot_paise

            item_name = it.get('name') or 'Service Item'
            name_lower = item_name.lower()
            if any(k in name_lower for k in ('service', 'xerox', 'copy', 'print', 'binding', 'scan', 'lamination')):
                has_service = True
            else:
                has_product = True

            raw_code = it.get('product_id') or it.get('product_code') or ''
            prod_code = str(raw_code).strip() if raw_code else None
            prepared_items.append((prod_code, item_name, qty, rate_paise, line_tot_paise))

        disc_paise = rupees_to_paise(data.get('discount', 0))
        extra_paise = rupees_to_paise(data.get('extra_charges', 0))
        if disc_paise < 0 or extra_paise < 0:
            raise ValueError("Discount and extra charges cannot be negative.")
        total_paise = max(0, subtotal_paise - disc_paise + extra_paise)
        payment_method = data.get('payment_method') or 'Cash'

        cursor.execute(
            """
            INSERT INTO bill (
                bill_number, customer_id, customer_name, customer_phone, customer_email,
                created_at, subtotal_paise, discount_paise, extra_charges_paise,
                total_paise, payment_method, payment_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID');
            """,
            (
                bill_number, cust_id, cust_name, cust_phone, cust_email,
                created_at, subtotal_paise, disc_paise, extra_paise,
                total_paise, payment_method,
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

        if has_service and has_product:
            raw_cat = 'Combo Services'
        elif has_product:
            raw_cat = 'Product Sales'
        else:
            raw_cat = 'Services'

        type_id, type_name = resolve_type_ref(cursor, 'income', type_name=raw_cat, default_name='')
        if type_id is None:
            cursor.execute("SELECT id, name FROM income_types WHERE is_active = 1 ORDER BY id ASC LIMIT 1;")
            first_type = cursor.fetchone()
            if first_type:
                type_id, type_name = first_type['id'], first_type['name']
            else:
                type_name = ''

        next_tx = generate_tx_number(conn)
        item_names = [f"{it.get('qty', 1)}x {it.get('name')}" for it in items[:2]]
        desc_summary = ", ".join(item_names) if item_names else "Counter Service"
        if len(items) > 2:
            desc_summary += f" (+{len(items) - 2} more)"

        cursor.execute(
            """
            INSERT INTO income (
                tx_number, created_at, customer_id, income_type_id, income_type_name,
                description, discount_paise, amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?);
            """,
            (
                next_tx, created_at, cust_id, type_id, type_name,
                desc_summary, disc_paise, total_paise, payment_method, bill_id,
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
    """Retrieve full bill details with items and admin shop settings for printing/export."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM bill WHERE id = ? OR bill_number = ?;", (bill_id, bill_id))
        bill = cursor.fetchone()
        if not bill:
            return None

        cursor.execute("SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC;", (bill['id'],))
        items_rows = cursor.fetchall()

        cursor.execute("SELECT * FROM admin_settings WHERE id = 1;")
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

        logo_meta = get_shop_logo_meta()
        return {
            "id": bill['id'],
            "bill_number": bill['bill_number'],
            "customer_name": bill['customer_name'],
            "customer_phone": bill['customer_phone'] or '',
            "customer_email": bill['customer_email'] or '',
            "created_at": bill['created_at'],
            "subtotal": paise_to_rupees(bill['subtotal_paise']),
            "discount": paise_to_rupees(bill['discount_paise']),
            "extra_charges": paise_to_rupees(bill['extra_charges_paise']),
            "total": paise_to_rupees(bill['total_paise']),
            "payment_method": bill['payment_method'],
            "payment_status": bill['payment_status'],
            "items": items,
            "shop": {
                "name": settings['shop_name'] if settings else 'Bill Pay',
                "tagline": settings['tagline'] if settings else 'Smart Billing. Better Business.',
                "address": (settings['address'] if settings else '') or '',
                "phone": (settings['phone'] if settings else '') or '',
                "gst_number": (settings['gst_number'] if settings else '') or '',
                "has_logo": logo_meta["has_logo"],
                "logo_url": logo_meta["logo_url"],
            },
        }


def cancel_bill(bill_id):
    """
    Cancel a generated bill (Option A safe audit trail).
    Marks bill as CANCELLED and linked income row as Cancelled without deleting items,
    returning bill payload so the UI can pre-fill a fresh replacement bill.
    """
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM bill WHERE id = ? OR bill_number = ?;", (bill_id, bill_id))
        bill = cursor.fetchone()
        if not bill:
            return False, "Bill not found", None

        if str(bill['payment_status'] or '').strip().upper() == 'CANCELLED':
            return False, f"Bill {bill['bill_number']} is already cancelled", None

        cursor.execute("UPDATE bill SET payment_status = 'CANCELLED' WHERE id = ?;", (bill['id'],))
        cursor.execute(
            "UPDATE income SET payment_status = 'Cancelled' WHERE bill_id = ?;",
            (bill['id'],),
        )

        cursor.execute("SELECT * FROM bill_items WHERE bill_id = ? ORDER BY id ASC;", (bill['id'],))
        items = [
            {
                "product_code": it['product_code'] or '',
                "item_name": it['item_name'],
                "quantity": it['quantity'],
                "rate": paise_to_rupees(it['rate_paise']),
                "line_total": paise_to_rupees(it['line_total_paise']),
            }
            for it in cursor.fetchall()
        ]

        return True, f"Bill {bill['bill_number']} cancelled", {
            "id": bill['id'],
            "bill_number": bill['bill_number'],
            "customer_name": bill['customer_name'],
            "customer_phone": bill['customer_phone'] or '',
            "customer_email": bill['customer_email'] or '',
            "discount": paise_to_rupees(bill['discount_paise']),
            "extra_charges": paise_to_rupees(bill['extra_charges_paise']),
            "payment_method": bill['payment_method'],
            "items": items,
        }
