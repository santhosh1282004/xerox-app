"""Customer directory, purchase history, billing aggregation, and CSV export service."""

import csv
import io
import re
from collections import defaultdict

from repositories import get_db
from utils.formatters import paise_to_rupees

TOP_VIP_LIMIT = 5


def _normalize_phone(phone):
    return re.sub(r'\D+', '', str(phone or ''))


def _parse_opt_int(val):
    if val is None or str(val).strip() == '':
        return None
    try:
        return int(float(val))
    except (TypeError, ValueError):
        return None


def _parse_opt_float(val):
    if val is None or str(val).strip() == '':
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _mark_top_vips(items, limit=TOP_VIP_LIMIT):
    """Assign VIP strictly to the top `limit` customers ranked by combined spend + visits."""
    eligible = [r for r in items if r['visits'] > 0 or r['total_spent'] > 0]
    max_spent = max((r['total_spent'] for r in eligible), default=0.0) or 1.0
    max_visits = max((r['visits'] for r in eligible), default=0) or 1.0

    scored = sorted(
        eligible,
        key=lambda r: (
            -((r['total_spent'] / max_spent) * 0.5 + (r['visits'] / max_visits) * 0.5),
            -r['total_spent'],
            -r['visits'],
            r['id'],
        ),
    )
    vip_ids = {r['id'] for r in scored[:limit]}
    for r in items:
        r['is_vip'] = r['id'] in vip_ids
    return vip_ids


def _build_customer_rows(conn):
    """Aggregate all customers with visit count, spent, paid, due, last visit, and Top-5 VIP flag."""
    rows = conn.execute(
        """
        SELECT c.id, c.name, c.phone, c.email, c.created_at,
               COUNT(i.id) AS visits,
               COALESCE(SUM(i.amount_paise), 0) AS total_spent_paise,
               COALESCE(SUM(CASE WHEN UPPER(COALESCE(i.payment_status, 'PAID')) = 'PAID'
                                 THEN i.amount_paise ELSE 0 END), 0) AS paid_paise,
               COALESCE(SUM(CASE WHEN UPPER(COALESCE(i.payment_status, 'PAID')) = 'NOT PAID'
                                 THEN i.amount_paise ELSE 0 END), 0) AS due_paise,
               MAX(substr(i.created_at, 1, 10)) AS last_visit
        FROM customers c
        LEFT JOIN income i
          ON i.customer_id = c.id
         AND UPPER(COALESCE(i.payment_status, 'PAID')) != 'CANCELLED'
        GROUP BY c.id
        ORDER BY total_spent_paise DESC, c.id ASC;
        """
    ).fetchall()

    items = []
    for r in rows:
        spent = paise_to_rupees(r['total_spent_paise'])
        paid = paise_to_rupees(r['paid_paise'])
        due = paise_to_rupees(r['due_paise'])
        items.append({
            "id": r['id'],
            "name": r['name'] or 'Walk-in Customer',
            "phone": r['phone'] or '',
            "email": r['email'] or '',
            "created_at": r['created_at'] or '',
            "visits": int(r['visits'] or 0),
            "total_spent": spent,
            "paid_amount": paid,
            "due_amount": due,
            "last_visit": r['last_visit'] or '',
            "is_vip": False,
        })

    _mark_top_vips(items, TOP_VIP_LIMIT)
    return items


def list_customers(
    search='',
    min_visits=None,
    max_visits=None,
    min_spent=None,
    max_spent=None,
    sort_by='spent',
    sort_order='desc',
    page=1,
    per_page=10,
):
    """List customers with search, visit/spend min-max filters, column sorting, pagination, and KPIs."""
    with get_db() as conn:
        all_rows = _build_customer_rows(conn)

    summary = {
        "total_customers": len(all_rows),
        "total_spent": round(sum(r['total_spent'] for r in all_rows), 2),
        "repeat_visitors": sum(1 for r in all_rows if r['visits'] >= 2),
        "unpaid_customers": sum(1 for r in all_rows if r['due_amount'] > 0),
        "total_due": round(sum(r['due_amount'] for r in all_rows), 2),
        "vip_count": sum(1 for r in all_rows if r['is_vip']),
    }

    min_v = _parse_opt_int(min_visits)
    max_v = _parse_opt_int(max_visits)
    min_s = _parse_opt_float(min_spent)
    max_s = _parse_opt_float(max_spent)
    q = (search or '').strip().lower()

    filtered = []
    for r in all_rows:
        if q:
            hay = f"#{r['id']} {r['id']} {r['name']} {r['phone']} {r['email']}".lower()
            if q not in hay:
                continue
        if min_v is not None and r['visits'] < min_v:
            continue
        if max_v is not None and r['visits'] > max_v:
            continue
        if min_s is not None and r['total_spent'] < min_s:
            continue
        if max_s is not None and r['total_spent'] > max_s:
            continue
        filtered.append(r)

    reverse = str(sort_order or 'desc').lower() != 'asc'
    if sort_by == 'id':
        filtered.sort(key=lambda r: r['id'], reverse=reverse)
    elif sort_by == 'visits':
        filtered.sort(key=lambda r: (r['visits'], r['total_spent']), reverse=reverse)
    elif sort_by == 'recent':
        filtered.sort(key=lambda r: (r['last_visit'] or '', r['id']), reverse=reverse)
    elif sort_by == 'name':
        filtered.sort(key=lambda r: r['name'].lower(), reverse=reverse)
    else:  # spent (default)
        filtered.sort(key=lambda r: (r['total_spent'], r['visits']), reverse=reverse)

    total_records = len(filtered)
    safe_per_page = max(1, min(int(per_page or 10), 200))
    total_pages = max(1, (total_records + safe_per_page - 1) // safe_per_page)
    safe_page = max(1, min(int(page or 1), total_pages))
    start_idx = (safe_page - 1) * safe_per_page
    page_items = filtered[start_idx:start_idx + safe_per_page]

    return {
        "items": page_items,
        "total_records": total_records,
        "page": safe_page,
        "per_page": safe_per_page,
        "total_pages": total_pages,
        "summary": summary,
    }


def get_next_customer_id():
    """Preview the next auto-assigned customer ID."""
    with get_db() as conn:
        row = conn.execute("SELECT COALESCE(MAX(id), 0) AS max_id FROM customers;").fetchone()
        seq_row = conn.execute("SELECT seq FROM sqlite_sequence WHERE name = 'customers';").fetchone()
        next_id = max(int(row['max_id'] or 0), int(seq_row['seq'] if seq_row else 0)) + 1
    return next_id


def _normalize_customer_payload(data):
    """Validate and normalize customer create/update fields."""
    name = str(data.get('name') or '').strip()
    phone = str(data.get('phone') or '').strip()
    email = str(data.get('email') or '').strip()
    if not name and not phone and not email:
        return None, "Enter at least one: Name, Phone Number, or Email ID"
    fallback_name = name or (email.split('@')[0] if email else phone)
    return {
        'name': fallback_name,
        'phone': phone or None,
        'email': email or None,
        'norm_phone': _normalize_phone(phone),
        'norm_email': email.lower(),
    }, None


def _check_duplicate_customer(conn, norm_phone, norm_email, exclude_id=None):
    """Check email (indexed SQL) and normalized phone digits without scanning empty rows."""
    if norm_email:
        if exclude_id is None:
            row = conn.execute(
                "SELECT id, name FROM customers WHERE LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1;",
                (norm_email,),
            ).fetchone()
        else:
            row = conn.execute(
                "SELECT id, name FROM customers WHERE id != ? AND LOWER(TRIM(COALESCE(email, ''))) = ? LIMIT 1;",
                (exclude_id, norm_email),
            ).fetchone()
        if row:
            return f"Email ID already exists for #{row['id']} ({row['name']})"

    if norm_phone:
        if exclude_id is None:
            rows = conn.execute(
                "SELECT id, name, phone FROM customers WHERE phone IS NOT NULL AND phone != '';"
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, name, phone FROM customers WHERE id != ? AND phone IS NOT NULL AND phone != '';",
                (exclude_id,),
            ).fetchall()
        for row in rows:
            if _normalize_phone(row['phone']) == norm_phone:
                return f"Phone number already exists for #{row['id']} ({row['name']})"
    return None


def create_customer(data):
    """Create a new customer when ANY ONE of name, phone, or email is provided."""
    payload, err = _normalize_customer_payload(data)
    if err:
        return None, err, 400

    with get_db() as conn:
        dup_err = _check_duplicate_customer(conn, payload['norm_phone'], payload['norm_email'])
        if dup_err:
            return None, dup_err, 409

        cursor = conn.execute(
            "INSERT INTO customers (name, phone, email) VALUES (?, ?, ?);",
            (payload['name'], payload['phone'], payload['email']),
        )
        new_id = cursor.lastrowid
        created = conn.execute(
            "SELECT id, name, phone, email, created_at FROM customers WHERE id = ?;",
            (new_id,),
        ).fetchone()

    return {
        "id": created['id'],
        "name": created['name'],
        "phone": created['phone'] or '',
        "email": created['email'] or '',
        "created_at": created['created_at'] or '',
    }, None, 201


def update_customer(customer_id, data):
    """Update a customer when ANY ONE of name, phone, or email is provided."""
    payload, err = _normalize_customer_payload(data)
    if err:
        return None, err, 400

    with get_db() as conn:
        cur_row = conn.execute("SELECT id FROM customers WHERE id = ?;", (customer_id,)).fetchone()
        if not cur_row:
            return None, "Customer not found", 404

        dup_err = _check_duplicate_customer(conn, payload['norm_phone'], payload['norm_email'], exclude_id=customer_id)
        if dup_err:
            return None, dup_err, 409

        conn.execute(
            "UPDATE customers SET name = ?, phone = ?, email = ? WHERE id = ?;",
            (payload['name'], payload['phone'], payload['email'], customer_id),
        )
        updated = conn.execute(
            "SELECT id, name, phone, email, created_at FROM customers WHERE id = ?;",
            (customer_id,),
        ).fetchone()

    return {
        "id": updated['id'],
        "name": updated['name'],
        "phone": updated['phone'] or '',
        "email": updated['email'] or '',
        "created_at": updated['created_at'] or '',
    }, None, 200


def get_customer_history(customer_id):
    """Fetch complete purchase timeline (direct income entries + itemized generated bills)."""
    with get_db() as conn:
        cust = conn.execute(
            "SELECT id, name, phone, email, created_at FROM customers WHERE id = ?;",
            (customer_id,),
        ).fetchone()
        if not cust:
            return None

        vip_ids = _mark_top_vips(_build_customer_rows(conn), TOP_VIP_LIMIT)

        rows = conn.execute(
            """
            SELECT i.id AS income_id, i.tx_number, i.created_at, i.income_type_name,
                   i.description, i.discount_paise, i.amount_paise, i.payment_method,
                   i.payment_status, i.bill_id,
                   b.id AS b_id, b.bill_number, b.subtotal_paise,
                   b.discount_paise AS b_discount_paise,
                   b.extra_charges_paise AS b_extra_paise,
                   b.total_paise AS b_total_paise
            FROM income i
            LEFT JOIN bill b ON i.bill_id = b.id
            WHERE i.customer_id = ?
              AND UPPER(COALESCE(i.payment_status, 'PAID')) != 'CANCELLED'
            ORDER BY i.created_at DESC, i.id DESC;
            """,
            (customer_id,),
        ).fetchall()

        bill_ids = sorted({r['b_id'] for r in rows if r['b_id'] is not None})
        items_by_bill = defaultdict(list)
        if bill_ids:
            placeholders = ",".join(["?"] * len(bill_ids))
            item_rows = conn.execute(
                f"""
                SELECT bill_id, product_code, item_name, quantity, rate_paise, line_total_paise
                FROM bill_items
                WHERE bill_id IN ({placeholders})
                ORDER BY id ASC;
                """,
                bill_ids,
            ).fetchall()
            for it in item_rows:
                items_by_bill[it['bill_id']].append({
                    "product_code": it['product_code'] or '',
                    "item_name": it['item_name'] or '',
                    "quantity": it['quantity'] or 0,
                    "rate": paise_to_rupees(it['rate_paise']),
                    "line_total": paise_to_rupees(it['line_total_paise']),
                })

    history = []
    total_spent_p = 0
    paid_p = 0
    due_p = 0
    income_count = 0
    bill_count = 0

    for r in rows:
        raw_dt = str(r['created_at'] or '')
        date_part = raw_dt[:10] if len(raw_dt) >= 10 else ''
        time_part = raw_dt[11:19] if len(raw_dt) >= 19 else (raw_dt.split(' ')[1] if ' ' in raw_dt else '')
        amt_p = int(r['amount_paise'] or 0)
        status = str(r['payment_status'] or 'Paid').strip()
        status_upper = status.upper()

        total_spent_p += amt_p
        if status_upper == 'PAID':
            paid_p += amt_p
        elif status_upper == 'NOT PAID':
            due_p += amt_p

        if r['b_id'] is not None:
            bill_count += 1
            history.append({
                "kind": "bill",
                "income_id": r['income_id'],
                "tx_number": r['tx_number'] or '',
                "date": date_part,
                "time": time_part,
                "bill_id": r['b_id'],
                "bill_number": r['bill_number'] or f"BL-{r['b_id']}",
                "category": r['income_type_name'] or 'Billing',
                "description": r['description'] or '',
                "payment_method": r['payment_method'] or 'Cash',
                "payment_status": status,
                "subtotal": paise_to_rupees(r['subtotal_paise']),
                "discount": paise_to_rupees(r['b_discount_paise']),
                "extra_charges": paise_to_rupees(r['b_extra_paise']),
                "amount": paise_to_rupees(amt_p),
                "bill_total": paise_to_rupees(r['b_total_paise']),
                "items": items_by_bill.get(r['b_id'], []),
            })
        else:
            income_count += 1
            history.append({
                "kind": "income",
                "income_id": r['income_id'],
                "tx_number": r['tx_number'] or '',
                "date": date_part,
                "time": time_part,
                "category": r['income_type_name'] or 'Services',
                "description": r['description'] or '',
                "payment_method": r['payment_method'] or 'Cash',
                "payment_status": status,
                "discount": paise_to_rupees(r['discount_paise']),
                "amount": paise_to_rupees(amt_p),
            })

    total_spent = paise_to_rupees(total_spent_p)
    return {
        "customer": {
            "id": cust['id'],
            "name": cust['name'] or 'Walk-in Customer',
            "phone": cust['phone'] or '',
            "email": cust['email'] or '',
            "created_at": cust['created_at'] or '',
            "is_vip": cust['id'] in vip_ids,
        },
        "summary": {
            "visits": len(rows),
            "total_spent": total_spent,
            "paid_amount": paise_to_rupees(paid_p),
            "due_amount": paise_to_rupees(due_p),
            "income_count": income_count,
            "bill_count": bill_count,
        },
        "history": history,
    }


def mark_customer_entry_paid(customer_id, income_id):
    """Mark a customer's unpaid income entry (and its linked bill, if any) as Paid."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, bill_id, payment_status FROM income WHERE id = ? AND customer_id = ?;",
            (income_id, customer_id),
        ).fetchone()
        if not row:
            return False, "Transaction not found for this customer", 404
        if str(row['payment_status'] or '').upper() == 'CANCELLED':
            return False, "Cancelled records cannot be marked as paid", 400

        conn.execute("UPDATE income SET payment_status = 'Paid' WHERE id = ?;", (income_id,))
        if row['bill_id'] is not None:
            conn.execute("UPDATE bill SET payment_status = 'PAID' WHERE id = ?;", (row['bill_id'],))

    return True, "Marked as Paid", 200


def export_customers_csv(search='', min_visits=None, max_visits=None, min_spent=None, max_spent=None, sort_by='spent', sort_order='desc'):
    """Export the filtered customer directory as a clean CSV string."""
    with get_db() as conn:
        all_rows = _build_customer_rows(conn)

    min_v = _parse_opt_int(min_visits)
    max_v = _parse_opt_int(max_visits)
    min_s = _parse_opt_float(min_spent)
    max_s = _parse_opt_float(max_spent)
    q = (search or '').strip().lower()

    rows = []
    for r in all_rows:
        if q and q not in f"#{r['id']} {r['id']} {r['name']} {r['phone']} {r['email']}".lower():
            continue
        if min_v is not None and r['visits'] < min_v:
            continue
        if max_v is not None and r['visits'] > max_v:
            continue
        if min_s is not None and r['total_spent'] < min_s:
            continue
        if max_s is not None and r['total_spent'] > max_s:
            continue
        rows.append(r)

    reverse = str(sort_order or 'desc').lower() != 'asc'
    if sort_by == 'id':
        rows.sort(key=lambda r: r['id'], reverse=reverse)
    elif sort_by == 'visits':
        rows.sort(key=lambda r: (r['visits'], r['total_spent']), reverse=reverse)
    elif sort_by == 'recent':
        rows.sort(key=lambda r: (r['last_visit'] or '', r['id']), reverse=reverse)
    else:
        rows.sort(key=lambda r: (r['total_spent'], r['visits']), reverse=reverse)

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow([
        'Customer ID', 'Name', 'Phone Number', 'Email ID',
        'Total Visits', 'Total Spent (INR)', 'Paid (INR)', 'Unpaid Due (INR)',
        'Last Visit', 'VIP (Top 5)', 'Member Since',
    ])
    for r in rows:
        writer.writerow([
            f"#{r['id']}",
            r['name'],
            r['phone'],
            r['email'],
            r['visits'],
            f"{r['total_spent']:.2f}",
            f"{r['paid_amount']:.2f}",
            f"{r['due_amount']:.2f}",
            r['last_visit'] or '',
            'Yes' if r['is_vip'] else 'No',
            r['created_at'][:10] if r['created_at'] else '',
        ])
    return buf.getvalue()
