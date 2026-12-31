import datetime
from repositories import get_db, next_prefixed_sequence, paginated_fetch
from services.master_service import resolve_type_ref
from utils.formatters import paise_to_rupees, rupees_to_paise, normalize_datetime_str


def generate_exp_number(conn):
    """Generate next expense number like EXP-089."""
    cursor = conn.cursor()
    return next_prefixed_sequence(cursor, 'expense', 'exp_number', 'EXP-', min_seq=88, pad=3)


def _serialize_expense(r):
    row_keys = r.keys()
    return {
        "id": r['id'],
        "exp_number": r['exp_number'],
        "expense_date": r['expense_date'],
        "expense_type_id": r['expense_type_id'],
        "expense_type_color": (r['expense_type_color'] if 'expense_type_color' in row_keys else None) or '#6366F1',
        "category": r['category'],
        "description": r['description'],
        "amount": paise_to_rupees(r['amount_paise']),
        "payment_method": r['payment_method'],
        "payee": r['payee'] or '',
        "notes": r['notes'] or '',
    }


def list_expenses(
    search='',
    categories=None,
    payment_methods=None,
    min_amt=None,
    max_amt=None,
    start_date=None,
    end_date=None,
    page=1,
    per_page=20,
    sort_by='time',
    sort_order='desc',
):
    """Paginated list of expenses with SQL filters and sorting."""
    with get_db() as conn:
        cursor = conn.cursor()
        conditions = []
        params = []

        if search:
            pat = f"%{search.strip()}%"
            conditions.append("(e.exp_number LIKE ? OR e.description LIKE ? OR e.payee LIKE ? OR e.category LIKE ?)")
            params.extend([pat] * 4)

        if categories:
            placeholders = ",".join(["?"] * len(categories))
            conditions.append(f"e.category IN ({placeholders})")
            params.extend(categories)

        if payment_methods:
            placeholders = ",".join(["?"] * len(payment_methods))
            conditions.append(f"e.payment_method IN ({placeholders})")
            params.extend(payment_methods)

        if start_date:
            conditions.append("e.expense_date >= ?")
            params.append(f"{start_date} 00:00:00")

        if end_date:
            conditions.append("e.expense_date <= ?")
            params.append(f"{end_date} 23:59:59")

        if min_amt is not None and min_amt != '':
            conditions.append("e.amount_paise >= ?")
            params.append(rupees_to_paise(min_amt))

        if max_amt is not None and max_amt != '':
            conditions.append("e.amount_paise <= ?")
            params.append(rupees_to_paise(max_amt))

        where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
        direction = 'ASC' if str(sort_order).lower() == 'asc' else 'DESC'
        if sort_by == 'amount':
            order_clause = f"ORDER BY e.amount_paise {direction}, e.id {direction}"
        elif sort_by == 'id':
            order_clause = (
                f"ORDER BY CAST(substr(e.exp_number, instr(e.exp_number, '-') + 1) AS INTEGER) {direction}, "
                f"e.exp_number {direction}, e.id {direction}"
            )
        else:
            order_clause = f"ORDER BY e.expense_date {direction}, e.id {direction}"

        join_sql = "FROM expense e LEFT JOIN expense_types et ON e.expense_type_id = et.id"
        rows, total_records, safe_page, _, total_pages = paginated_fetch(
            cursor=cursor,
            count_sql=f"SELECT COUNT(*) as total {join_sql}",
            select_sql=f"SELECT e.*, et.color_hex AS expense_type_color {join_sql}",
            where_clause=where_clause,
            params=params,
            order_clause=order_clause,
            page=page,
            per_page=per_page,
        )

        return {
            "items": [_serialize_expense(r) for r in rows],
            "total_records": total_records,
            "page": safe_page,
            "per_page": per_page,
            "total_pages": total_pages,
        }


def create_expense(data):
    """Record a new shop expense linked to expense_types(id) + snapshot category."""
    with get_db() as conn:
        cursor = conn.cursor()
        exp_number = generate_exp_number(conn)
        exp_date = normalize_datetime_str(data.get('expense_date')) or datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

        raw_tid = data.get('expense_type_id')
        raw_cat = data.get('category') or 'Paper'
        type_id, cat_name = resolve_type_ref(cursor, 'expense', type_id=raw_tid, type_name=raw_cat, default_name='Paper')

        description = (data.get('description') or '').strip()
        amount_paise = rupees_to_paise(data.get('amount', 0))
        if amount_paise < 0:
            raise ValueError("Expense amount cannot be negative.")
        payment_method = data.get('payment_method') or 'Cash'
        payee = (data.get('payee') or '').strip()

        cursor.execute(
            """
            INSERT INTO expense (
                exp_number, expense_date, expense_type_id, category,
                description, amount_paise, payment_method, payee, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (exp_number, exp_date, type_id, cat_name, description, amount_paise, payment_method, payee, data.get('notes')),
        )

        return {
            "id": cursor.lastrowid,
            "exp_number": exp_number,
            "expense_type_id": type_id,
            "category": cat_name,
            "amount": paise_to_rupees(amount_paise),
        }


def delete_expense(expense_id):
    """Move an expense row to expense_recycle_bin."""
    from services.recycle_bin_service import move_expense_to_recycle_bin
    success, res = move_expense_to_recycle_bin(expense_id)
    if success:
        return True, f"Expense moved to Recycle Bin (Deletion ID: {res})"
    return False, res


def get_expense(expense_id):
    """Retrieve a single expense by ID."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT e.*, et.color_hex AS expense_type_color
            FROM expense e
            LEFT JOIN expense_types et ON e.expense_type_id = et.id
            WHERE e.id = ?;
            """,
            (expense_id,),
        )
        r = cursor.fetchone()
        return _serialize_expense(r) if r else None


def update_expense(expense_id, data):
    """Update an existing expense record."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM expense WHERE id = ?;", (expense_id,))
        existing = cursor.fetchone()
        if not existing:
            return False, "Expense not found."

        expense_date = normalize_datetime_str(data.get('expense_date')) or existing['expense_date']

        if 'expense_type_id' in data or 'category' in data:
            raw_tid = data.get('expense_type_id')
            raw_cat = data.get('category') or existing['category']
            type_id, cat_name = resolve_type_ref(cursor, 'expense', type_id=raw_tid, type_name=raw_cat, default_name=existing['category'])
        else:
            type_id = existing['expense_type_id']
            cat_name = existing['category']

        description = (data.get('description') if data.get('description') is not None else existing['description']).strip()
        payee = (data.get('payee') if data.get('payee') is not None else existing['payee'] or '').strip()
        payment_method = data.get('payment_method') or existing['payment_method']
        notes = data.get('notes') if data.get('notes') is not None else existing['notes']
        amount_paise = (
            rupees_to_paise(data.get('amount'))
            if ('amount' in data and data.get('amount') is not None)
            else existing['amount_paise']
        )
        if amount_paise < 0:
            return False, "Expense amount cannot be negative."

        cursor.execute(
            """
            UPDATE expense
            SET expense_date = ?, expense_type_id = ?, category = ?, description = ?,
                amount_paise = ?, payment_method = ?, payee = ?, notes = ?
            WHERE id = ?;
            """,
            (expense_date, type_id, cat_name, description, amount_paise, payment_method, payee, notes, expense_id),
        )

        return True, {
            "id": expense_id,
            "exp_number": existing['exp_number'],
            "expense_type_id": type_id,
            "category": cat_name,
            "amount": paise_to_rupees(amount_paise),
        }


def get_spending_summary():
    """Sargable SQL aggregation for spending summary metrics."""
    now = datetime.datetime.now()
    today_str = now.strftime('%Y-%m-%d')
    this_month_start = now.strftime('%Y-%m-01')
    this_month_end = f"{today_str} 23:59:59"

    first_of_this_month = now.replace(day=1)
    last_month_end_dt = first_of_this_month - datetime.timedelta(days=1)
    last_month_start = last_month_end_dt.strftime('%Y-%m-01')
    last_month_end = f"{last_month_end_dt.strftime('%Y-%m-%d')} 23:59:59"

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT description FROM expense WHERE expense_date >= ? AND expense_date <= ? ORDER BY id DESC LIMIT 1;",
            (today_str, this_month_end),
        )
        row = cursor.fetchone()
        today_desc = (row['description'] or "Today's expense") if row else "No expenses today"

        range_start = min(last_month_start, this_month_start)
        cursor.execute(
            """
            SELECT
                COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN amount_paise ELSE 0 END), 0) as today_spend,
                COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN amount_paise ELSE 0 END), 0) as this_month_spend,
                SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN 1 ELSE 0 END) as month_count,
                COALESCE(SUM(CASE WHEN expense_date >= ? AND expense_date <= ? THEN amount_paise ELSE 0 END), 0) as last_month_spend
            FROM expense
            WHERE expense_date >= ?;
            """,
            (
                today_str, this_month_end,
                this_month_start, f"{now.strftime('%Y-%m')}-31 23:59:59",
                this_month_start, f"{now.strftime('%Y-%m')}-31 23:59:59",
                last_month_start, last_month_end,
                range_start,
            ),
        )
        agg = cursor.fetchone()
        today_spend = agg['today_spend'] or 0
        this_month_spend = agg['this_month_spend'] or 0
        month_count = agg['month_count'] or 0
        last_month_spend = agg['last_month_spend'] or 0

        pct_change = round(((this_month_spend - last_month_spend) / last_month_spend) * 100, 1) if last_month_spend > 0 else 0.0

        return {
            "today_spend": paise_to_rupees(today_spend),
            "today_desc": today_desc,
            "this_month_spend": paise_to_rupees(this_month_spend),
            "pct_vs_last_month": pct_change,
            "is_spend_reduction": pct_change <= 0,
            "month_transactions_count": month_count,
        }
