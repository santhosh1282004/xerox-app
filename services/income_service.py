import datetime
from repositories import get_db, find_or_create_customer, next_prefixed_sequence, paginated_fetch
from utils.formatters import (
    paise_to_rupees,
    rupees_to_paise,
    normalize_datetime_str,
    normalize_income_payment_status,
    to_bill_payment_status,
)


def generate_tx_number(conn):
    """Generate next unique TX number (e.g. TX-1043)."""
    cursor = conn.cursor()
    return next_prefixed_sequence(cursor, 'income_transactions', 'tx_number', 'TX-', min_seq=1000)


def _serialize_income_row(r, include_notes=False):
    row_keys = r.keys()
    item = {
        "id": r['id'],
        "tx_number": r['tx_number'],
        "created_at": r['created_at'],
        "customer_name": r['customer_name'] or ('' if include_notes else 'Counter Walk-in'),
        "customer_phone": r['customer_phone'] or '',
        "category": r['category'],
        "description": r['description'],
        "quantity": r['quantity'],
        "unit_rate": paise_to_rupees(r['unit_rate_paise']),
        "discount": paise_to_rupees(r['discount_paise']),
        "amount": paise_to_rupees(r['amount_paise']),
        "payment_method": r['payment_method'],
        "payment_status": r['payment_status'] if 'payment_status' in row_keys and r['payment_status'] else 'Paid',
        "bill_id": r['bill_id'],
        "bill_number": r['bill_number'] or '' if 'bill_number' in row_keys else '',
    }
    if include_notes:
        item["notes"] = r['notes'] or ''
    return item


def list_income(
    search='',
    start_date=None,
    end_date=None,
    min_amt=None,
    max_amt=None,
    categories=None,
    payment_methods=None,
    payment_status=None,
    page=1,
    per_page=20,
    sort_by='time',
    sort_order='desc',
):
    """Paginated list of income transactions with SQL filtering and sorting."""
    with get_db() as conn:
        cursor = conn.cursor()
        conditions = []
        params = []

        if search:
            search_pattern = f"%{search.strip()}%"
            conditions.append("""(
                i.tx_number LIKE ? OR
                i.customer_name LIKE ? OR
                i.customer_phone LIKE ? OR
                i.description LIKE ? OR
                i.category LIKE ? OR
                i.bill_id IN (SELECT id FROM bills WHERE bill_number LIKE ?)
            )""")
            params.extend([search_pattern] * 6)

        if start_date:
            conditions.append("i.created_at >= ?")
            params.append(f"{start_date} 00:00:00")

        if end_date:
            conditions.append("i.created_at <= ?")
            params.append(f"{end_date} 23:59:59")

        if min_amt is not None and min_amt != '':
            conditions.append("i.amount_paise >= ?")
            params.append(rupees_to_paise(min_amt))

        if max_amt is not None and max_amt != '':
            conditions.append("i.amount_paise <= ?")
            params.append(rupees_to_paise(max_amt))

        if categories:
            placeholders = ",".join(["?"] * len(categories))
            conditions.append(f"i.category IN ({placeholders})")
            params.extend(categories)

        if payment_methods:
            placeholders = ",".join(["?"] * len(payment_methods))
            conditions.append(f"i.payment_method IN ({placeholders})")
            params.extend(payment_methods)

        if payment_status:
            ps_clean = payment_status.strip().lower()
            if ps_clean in ('not paid', 'unpaid'):
                conditions.append("i.payment_status IN ('Not Paid', 'Unpaid', 'not paid', 'unpaid')")
            elif ps_clean == 'paid':
                conditions.append("i.payment_status IN ('Paid', 'paid', 'PAID')")

        where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""

        direction = 'ASC' if str(sort_order).lower() == 'asc' else 'DESC'
        if sort_by == 'amount':
            order_clause = f"ORDER BY i.amount_paise {direction}, i.id {direction}"
        else:
            order_clause = f"ORDER BY i.created_at {direction}, i.id {direction}"

        rows, total_records, safe_page, _, total_pages = paginated_fetch(
            cursor=cursor,
            count_sql="SELECT COUNT(*) as total FROM income_transactions i",
            select_sql="SELECT i.*, b.bill_number FROM income_transactions i LEFT JOIN bills b ON i.bill_id = b.id",
            where_clause=where_clause,
            params=params,
            order_clause=order_clause,
            page=page,
            per_page=per_page,
        )

        items = [_serialize_income_row(r) for r in rows]

        cursor.execute("""
            SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as count
            FROM income_transactions
            WHERE payment_status IN ('Not Paid', 'Unpaid', 'not paid', 'unpaid');
        """)
        unpaid_row = cursor.fetchone()

        return {
            "items": items,
            "total_records": total_records,
            "page": safe_page,
            "per_page": per_page,
            "total_pages": total_pages,
            "unpaid_total": paise_to_rupees(unpaid_row['total']),
            "unpaid_count": unpaid_row['count'],
        }


def create_income(data):
    """Create a new income transaction and optional customer record."""
    with get_db() as conn:
        cursor = conn.cursor()
        tx_number = generate_tx_number(conn)
        created_at = normalize_datetime_str(data.get('created_at')) or datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

        cust_name = (data.get('customer_name') or '').strip()
        cust_phone = (data.get('customer_phone') or '').strip()
        cust_id = find_or_create_customer(cursor, cust_name, cust_phone)

        category = data.get('category') or 'Xerox Services'
        description = (data.get('description') or category or 'Counter Xerox Print Service').strip()
        quantity = int(data.get('quantity') or 1)
        discount_paise = rupees_to_paise(data.get('discount', 0))

        if 'amount' in data and data.get('amount') is not None:
            amount_paise = rupees_to_paise(data.get('amount'))
            unit_rate_paise = (
                rupees_to_paise(data.get('unit_rate'))
                if data.get('unit_rate')
                else (amount_paise + discount_paise) // max(1, quantity)
            )
        else:
            unit_rate_paise = rupees_to_paise(data.get('unit_rate', 10))
            amount_paise = max(0, (quantity * unit_rate_paise) - discount_paise)

        payment_method = data.get('payment_method') or 'Cash'
        payment_status = normalize_income_payment_status(data.get('payment_status'))
        bill_id = data.get('bill_id')

        cursor.execute(
            """
            INSERT INTO income_transactions (
                tx_number, created_at, customer_id, customer_name, customer_phone,
                category, description, quantity, unit_rate_paise, discount_paise,
                amount_paise, payment_method, payment_status, bill_id, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                tx_number, created_at, cust_id, cust_name or None, cust_phone or None,
                category, description, quantity, unit_rate_paise, discount_paise,
                amount_paise, payment_method, payment_status, bill_id, data.get('notes'),
            ),
        )

        return {
            "id": cursor.lastrowid,
            "tx_number": tx_number,
            "amount": paise_to_rupees(amount_paise),
            "payment_status": payment_status,
        }


def delete_income(income_id):
    """Move an income transaction to the Recycle Bin preserving complete original data."""
    from services.recycle_bin_service import move_income_to_recycle_bin
    success, res = move_income_to_recycle_bin(income_id)
    if success:
        return True, f"Transaction moved to Recycle Bin (Deletion ID: {res})"
    return False, res


def get_income(income_id):
    """Retrieve a single income transaction by ID."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT i.*, b.bill_number
            FROM income_transactions i
            LEFT JOIN bills b ON i.bill_id = b.id
            WHERE i.id = ?;
            """,
            (income_id,),
        )
        r = cursor.fetchone()
        return _serialize_income_row(r, include_notes=True) if r else None


def update_income(income_id, data):
    """Update an existing income transaction and sync linked bill totals/status."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM income_transactions WHERE id = ?;", (income_id,))
        existing = cursor.fetchone()
        if not existing:
            return False, "Transaction not found."

        created_at = normalize_datetime_str(data.get('created_at')) or existing['created_at']
        category = data.get('category') or existing['category']
        description = (data.get('description') if data.get('description') is not None else existing['description']).strip()
        payment_method = data.get('payment_method') or existing['payment_method']

        if 'payment_status' in data and data.get('payment_status') is not None:
            payment_status = normalize_income_payment_status(data.get('payment_status'))
        else:
            payment_status = existing['payment_status'] if 'payment_status' in existing.keys() and existing['payment_status'] else 'Paid'

        notes = data.get('notes') if data.get('notes') is not None else existing['notes']
        discount_paise = (
            rupees_to_paise(data.get('discount', 0))
            if ('discount' in data and data.get('discount') is not None)
            else existing['discount_paise']
        )
        amount_paise = (
            rupees_to_paise(data.get('amount'))
            if ('amount' in data and data.get('amount') is not None)
            else existing['amount_paise']
        )

        cursor.execute(
            """
            UPDATE income_transactions
            SET created_at = ?, category = ?, description = ?, discount_paise = ?,
                amount_paise = ?, payment_method = ?, payment_status = ?, notes = ?
            WHERE id = ?;
            """,
            (created_at, category, description, discount_paise, amount_paise, payment_method, payment_status, notes, income_id),
        )

        if existing['bill_id']:
            cursor.execute(
                """
                UPDATE bills
                SET total_paise = ?, payment_method = ?, payment_status = ?
                WHERE id = ?;
                """,
                (amount_paise, payment_method, to_bill_payment_status(payment_status), existing['bill_id']),
            )

        return True, {
            "id": income_id,
            "tx_number": existing['tx_number'],
            "amount": paise_to_rupees(amount_paise),
            "payment_status": payment_status,
        }


def get_today_summary():
    """Calculate real-time sargable SQL metrics for today's counter display."""
    now = datetime.datetime.now()
    today = now.strftime('%Y-%m-%d')
    yesterday = (now - datetime.timedelta(days=1)).strftime('%Y-%m-%d')

    with get_db() as conn:
        cursor = conn.cursor()

        # Single indexed range scan covering yesterday..today for both totals and today's payment breakdown
        cursor.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN amount_paise ELSE 0 END), 0) as today_total,
                SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN 1 ELSE 0 END) as today_count,
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN amount_paise ELSE 0 END), 0) as yesterday_total
            FROM income_transactions
            WHERE created_at >= ? AND created_at <= ?;
            """,
            (
                today, f"{today} 23:59:59",
                today, f"{today} 23:59:59",
                yesterday, f"{yesterday} 23:59:59",
                yesterday, f"{today} 23:59:59",
            ),
        )
        totals_row = cursor.fetchone()
        today_total_paise = totals_row['today_total'] or 0
        today_count = totals_row['today_count'] or 0
        yesterday_total_paise = totals_row['yesterday_total'] or 0

        if yesterday_total_paise > 0:
            pct_change = round(((today_total_paise - yesterday_total_paise) / yesterday_total_paise) * 100, 1)
        elif today_total_paise > 0:
            pct_change = 100.0
        else:
            pct_change = 0.0

        cursor.execute(
            """
            SELECT payment_method, COUNT(*) as count
            FROM income_transactions
            WHERE created_at >= ? AND created_at <= ?
            GROUP BY payment_method
            ORDER BY count DESC;
            """,
            (today, f"{today} 23:59:59"),
        )
        pm_rows = cursor.fetchall()
        pm_summary = " • ".join(f"{r['count']} {r['payment_method']}" for r in pm_rows) if pm_rows else "0 Cash"

        cursor.execute(
            "SELECT COUNT(*) as count FROM bills WHERE created_at >= ? AND created_at <= ?;",
            (today, f"{today} 23:59:59"),
        )
        today_bills_count = cursor.fetchone()['count']

        cursor.execute("""
            SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as count
            FROM income_transactions
            WHERE payment_status IN ('Not Paid', 'Unpaid', 'not paid', 'unpaid');
        """)
        unpaid_row = cursor.fetchone()

        return {
            "today_income": paise_to_rupees(today_total_paise),
            "pct_vs_yesterday": pct_change,
            "is_increase": pct_change >= 0,
            "transactions_count": today_count,
            "payment_methods_summary": pm_summary,
            "bills_count": today_bills_count,
            "unpaid_total": paise_to_rupees(unpaid_row['total']),
            "unpaid_count": unpaid_row['count'],
        }
