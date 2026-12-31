import datetime
from repositories import get_db, find_or_create_customer, next_prefixed_sequence, paginated_fetch
from services.master_service import resolve_type_ref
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
    return next_prefixed_sequence(cursor, 'income', 'tx_number', 'TX-', min_seq=1000)


def _serialize_income_row(r):
    row_keys = r.keys()
    cust_name = r['customer_name'] if 'customer_name' in row_keys else None
    cust_phone = r['customer_phone'] if 'customer_phone' in row_keys else None
    cust_email = r['customer_email'] if 'customer_email' in row_keys else None
    bill_num = r['bill_number'] if 'bill_number' in row_keys else None
    type_color = r['income_type_color'] if 'income_type_color' in row_keys else None
    type_name = r['income_type_name'] or 'Xerox Services'

    return {
        "id": r['id'],
        "tx_number": r['tx_number'],
        "created_at": r['created_at'],
        "customer_id": r['customer_id'],
        "customer_name": cust_name or 'Counter Walk-in',
        "customer_phone": cust_phone or '',
        "customer_email": cust_email or '',
        "income_type_id": r['income_type_id'],
        "income_type_name": type_name,
        "income_type_color": type_color or '#4338CA',
        "category": type_name,
        "description": r['description'],
        "discount": paise_to_rupees(r['discount_paise']),
        "amount": paise_to_rupees(r['amount_paise']),
        "payment_method": r['payment_method'],
        "payment_status": r['payment_status'] or 'Paid',
        "bill_id": r['bill_id'],
        "bill_number": bill_num or '',
    }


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
    """Paginated list of income rows joined with customers, bill, and income_types."""
    with get_db() as conn:
        cursor = conn.cursor()
        conditions = []
        params = []

        if search:
            pat = f"%{search.strip()}%"
            conditions.append("""(
                i.tx_number LIKE ? OR
                c.name LIKE ? OR
                c.phone LIKE ? OR
                i.description LIKE ? OR
                i.income_type_name LIKE ? OR
                b.bill_number LIKE ?
            )""")
            params.extend([pat] * 6)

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
            conditions.append(f"i.income_type_name IN ({placeholders})")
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
            elif ps_clean == 'cancelled':
                conditions.append("UPPER(i.payment_status) = 'CANCELLED'")

        where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
        direction = 'ASC' if str(sort_order).lower() == 'asc' else 'DESC'
        if sort_by == 'amount':
            order_clause = f"ORDER BY i.amount_paise {direction}, i.id {direction}"
        elif sort_by == 'id':
            order_clause = (
                f"ORDER BY CAST(substr(i.tx_number, instr(i.tx_number, '-') + 1) AS INTEGER) {direction}, "
                f"i.tx_number {direction}, i.id {direction}"
            )
        elif sort_by == 'bill':
            order_clause = (
                f"ORDER BY CASE WHEN b.bill_number IS NULL OR b.bill_number = '' THEN 1 ELSE 0 END ASC, "
                f"b.id {direction}, b.bill_number {direction}, i.id {direction}"
            )
        else:
            order_clause = f"ORDER BY i.created_at {direction}, i.id {direction}"

        join_sql = """
            FROM income i
            LEFT JOIN customers c ON i.customer_id = c.id
            LEFT JOIN bill b ON i.bill_id = b.id
            LEFT JOIN income_types it ON i.income_type_id = it.id
        """
        rows, total_records, safe_page, _, total_pages = paginated_fetch(
            cursor=cursor,
            count_sql=f"SELECT COUNT(*) as total {join_sql}",
            select_sql=f"""
                SELECT i.*, c.name AS customer_name, c.phone AS customer_phone,
                       b.bill_number, it.color_hex AS income_type_color
                {join_sql}
            """,
            where_clause=where_clause,
            params=params,
            order_clause=order_clause,
            page=page,
            per_page=per_page,
        )

        items = [_serialize_income_row(r) for r in rows]

        cursor.execute("""
            SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as count
            FROM income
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
    """Create a new income row referencing customers(id) and income_types(id) + snapshot name."""
    with get_db() as conn:
        cursor = conn.cursor()
        tx_number = generate_tx_number(conn)
        created_at = normalize_datetime_str(data.get('created_at')) or datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

        cust_id = data.get('customer_id')
        if cust_id is None:
            cust_name = (data.get('customer_name') or '').strip()
            cust_phone = (data.get('customer_phone') or '').strip()
            cust_email = (data.get('customer_email') or '').strip()
            cust_id = find_or_create_customer(cursor, cust_name, cust_phone, cust_email)

        raw_type_id = data.get('income_type_id')
        raw_type_name = data.get('income_type_name') or data.get('category') or 'Xerox Services'
        type_id, type_name = resolve_type_ref(
            cursor, 'income', type_id=raw_type_id, type_name=raw_type_name, default_name='Xerox Services'
        )

        description = (data.get('description') or type_name or 'Counter Service').strip()
        extra_notes = (data.get('notes') or '').strip()
        if extra_notes and extra_notes not in description:
            description = f"{description} | {extra_notes}" if description else extra_notes

        discount_paise = rupees_to_paise(data.get('discount', 0))
        if 'amount' in data and data.get('amount') is not None:
            amount_paise = max(0, rupees_to_paise(data.get('amount')))
        else:
            gross_paise = rupees_to_paise(data.get('unit_rate', 10))
            amount_paise = max(0, gross_paise - discount_paise)

        payment_method = data.get('payment_method') or 'Cash'
        payment_status = normalize_income_payment_status(data.get('payment_status'))
        bill_id = data.get('bill_id')

        cursor.execute(
            """
            INSERT INTO income (
                tx_number, created_at, customer_id, income_type_id, income_type_name,
                description, discount_paise, amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                tx_number, created_at, cust_id, type_id, type_name,
                description, discount_paise, amount_paise, payment_method, payment_status, bill_id,
            ),
        )

        return {
            "id": cursor.lastrowid,
            "tx_number": tx_number,
            "income_type_id": type_id,
            "income_type_name": type_name,
            "amount": paise_to_rupees(amount_paise),
            "payment_status": payment_status,
        }


def delete_income(income_id):
    """Move an income row to income_recycle_bin."""
    from services.recycle_bin_service import move_income_to_recycle_bin
    success, res = move_income_to_recycle_bin(income_id)
    if success:
        return True, f"Transaction moved to Recycle Bin (Deletion ID: {res})"
    return False, res


def get_income(income_id):
    """Retrieve a single income row by ID."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT i.*, c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
                   b.bill_number, it.color_hex AS income_type_color
            FROM income i
            LEFT JOIN customers c ON i.customer_id = c.id
            LEFT JOIN bill b ON i.bill_id = b.id
            LEFT JOIN income_types it ON i.income_type_id = it.id
            WHERE i.id = ?;
            """,
            (income_id,),
        )
        r = cursor.fetchone()
        return _serialize_income_row(r) if r else None


def update_income(income_id, data):
    """Update an existing income row and sync linked bill totals/status."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM income WHERE id = ?;", (income_id,))
        existing = cursor.fetchone()
        if not existing:
            return False, "Transaction not found."

        is_billed = bool(existing['bill_id'])
        if is_billed:
            cursor.execute("SELECT payment_status FROM bill WHERE id = ?;", (existing['bill_id'],))
            bill_row = cursor.fetchone()
            bill_st = str(bill_row['payment_status'] if bill_row else existing['payment_status'] or '').strip().upper()
            if bill_st == 'CANCELLED' or str(existing['payment_status'] or '').strip().upper() == 'CANCELLED':
                return False, "Cancelled bills are locked and cannot be edited."

            payment_method = data.get('payment_method') or existing['payment_method']
            if 'payment_status' in data and data.get('payment_status') is not None:
                payment_status = normalize_income_payment_status(data.get('payment_status'))
            else:
                payment_status = existing['payment_status'] or 'Paid'

            cursor.execute(
                "UPDATE income SET payment_method = ?, payment_status = ? WHERE id = ?;",
                (payment_method, payment_status, income_id),
            )
            cursor.execute(
                "UPDATE bill SET payment_method = ?, payment_status = ? WHERE id = ?;",
                (payment_method, to_bill_payment_status(payment_status), existing['bill_id']),
            )
            return True, {
                "id": income_id,
                "tx_number": existing['tx_number'],
                "income_type_id": existing['income_type_id'],
                "income_type_name": existing['income_type_name'],
                "amount": paise_to_rupees(existing['amount_paise']),
                "payment_method": payment_method,
                "payment_status": payment_status,
                "bill_locked": True,
            }

        created_at = normalize_datetime_str(data.get('created_at')) or existing['created_at']

        if 'income_type_id' in data or 'income_type_name' in data or 'category' in data:
            raw_tid = data.get('income_type_id')
            raw_tname = data.get('income_type_name') or data.get('category') or existing['income_type_name']
            type_id, type_name = resolve_type_ref(
                cursor, 'income', type_id=raw_tid, type_name=raw_tname, default_name=existing['income_type_name']
            )
        else:
            type_id = existing['income_type_id']
            type_name = existing['income_type_name']

        description = (data.get('description') if data.get('description') is not None else existing['description']).strip()
        extra_notes = (data.get('notes') or '').strip()
        if extra_notes and extra_notes not in description:
            description = f"{description} | {extra_notes}" if description else extra_notes

        payment_method = data.get('payment_method') or existing['payment_method']
        if 'payment_status' in data and data.get('payment_status') is not None:
            payment_status = normalize_income_payment_status(data.get('payment_status'))
        else:
            payment_status = existing['payment_status'] or 'Paid'

        discount_paise = (
            rupees_to_paise(data.get('discount', 0))
            if ('discount' in data and data.get('discount') is not None)
            else existing['discount_paise']
        )
        amount_paise = (
            max(0, rupees_to_paise(data.get('amount')))
            if ('amount' in data and data.get('amount') is not None)
            else existing['amount_paise']
        )

        customer_id = existing['customer_id']
        if any(k in data for k in ('customer_name', 'customer_phone', 'customer_email')):
            cust_name = (data.get('customer_name') or '').strip()
            cust_phone = (data.get('customer_phone') or '').strip()
            cust_email = (data.get('customer_email') or '').strip()
            if cust_name or cust_phone or cust_email:
                customer_id = find_or_create_customer(cursor, cust_name, cust_phone, cust_email)

        cursor.execute(
            """
            UPDATE income
            SET created_at = ?, customer_id = ?, income_type_id = ?, income_type_name = ?, description = ?,
                discount_paise = ?, amount_paise = ?, payment_method = ?, payment_status = ?
            WHERE id = ?;
            """,
            (created_at, customer_id, type_id, type_name, description, discount_paise, amount_paise, payment_method, payment_status, income_id),
        )

        return True, {
            "id": income_id,
            "tx_number": existing['tx_number'],
            "income_type_id": type_id,
            "income_type_name": type_name,
            "amount": paise_to_rupees(amount_paise),
            "payment_status": payment_status,
            "bill_locked": False,
        }


def get_today_summary():
    """Calculate real-time sargable SQL metrics for today's counter display."""
    now = datetime.datetime.now()
    today = now.strftime('%Y-%m-%d')
    yesterday = (now - datetime.timedelta(days=1)).strftime('%Y-%m-%d')

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN amount_paise ELSE 0 END), 0) as today_total,
                SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN 1 ELSE 0 END) as today_count,
                COALESCE(SUM(CASE WHEN created_at >= ? AND created_at <= ? THEN amount_paise ELSE 0 END), 0) as yesterday_total
            FROM income
            WHERE created_at >= ? AND created_at <= ?
              AND UPPER(COALESCE(payment_status, 'PAID')) != 'CANCELLED';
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
            FROM income
            WHERE created_at >= ? AND created_at <= ?
              AND UPPER(COALESCE(payment_status, 'PAID')) != 'CANCELLED'
            GROUP BY payment_method
            ORDER BY count DESC;
            """,
            (today, f"{today} 23:59:59"),
        )
        pm_rows = cursor.fetchall()
        pm_summary = " • ".join(f"{r['count']} {r['payment_method']}" for r in pm_rows) if pm_rows else "0 Cash"

        cursor.execute(
            "SELECT COUNT(*) as count FROM bill WHERE created_at >= ? AND created_at <= ? AND UPPER(COALESCE(payment_status, 'PAID')) != 'CANCELLED';",
            (today, f"{today} 23:59:59"),
        )
        today_bills_count = cursor.fetchone()['count']

        cursor.execute("""
            SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as count
            FROM income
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
