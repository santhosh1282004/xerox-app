"""Separate Income & Expense Recycle Bin service using real relational columns (zero JSON blobs)."""

import datetime
from repositories import get_db, paginated_fetch
from utils.formatters import paise_to_rupees


def _next_deletion_id(conn, record_type: str) -> str:
    """Generate unique deletion ID like DEL-INC-2026-0001 or DEL-EXP-2026-0001 without reusing recent IDs."""
    table = 'income_recycle_bin' if record_type == 'income' else 'expense_recycle_bin'
    prefix = 'DEL-INC' if record_type == 'income' else 'DEL-EXP'
    year = datetime.datetime.now().year
    cursor = conn.cursor()
    cursor.execute(
        f"SELECT deletion_id FROM {table} WHERE deletion_id LIKE ? ORDER BY id DESC LIMIT 1;",
        (f"{prefix}-{year}-%",),
    )
    row = cursor.fetchone()
    max_num = 0
    if row and row['deletion_id']:
        try:
            max_num = int(row['deletion_id'].split('-')[-1])
        except (ValueError, IndexError):
            max_num = 0
    cursor.execute("SELECT seq FROM sqlite_sequence WHERE name = ?;", (table,))
    seq_row = cursor.fetchone()
    seq_val = int(seq_row['seq'] or 0) if seq_row else 0
    next_num = max(max_num, seq_val) + 1
    return f"{prefix}-{year}-{next_num:04d}"


RECYCLE_RETENTION_DAYS = 30


def _compute_retention_meta(deleted_at_str):
    """Compute (auto_delete_date_str, days_left) from deleted_at timestamp."""
    raw = str(deleted_at_str or '').strip()
    now = datetime.datetime.now()
    deleted_dt = None
    for fmt in ('%Y-%m-%d %H:%M:%S', '%Y-%m-%d %H:%M', '%Y-%m-%d'):
        try:
            deleted_dt = datetime.datetime.strptime(raw[:len(fmt) + 2].strip(), fmt)
            break
        except ValueError:
            continue
    if not deleted_dt:
        try:
            deleted_dt = datetime.datetime.strptime(raw[:10], '%Y-%m-%d')
        except ValueError:
            deleted_dt = now

    expires_dt = deleted_dt + datetime.timedelta(days=RECYCLE_RETENTION_DAYS)
    days_left = max(0, (expires_dt.date() - now.date()).days)
    return expires_dt.strftime('%Y-%m-%d'), days_left


_PURGE_INTERVAL_SECONDS = 300.0
_last_auto_purge_ts = 0.0
_last_auto_purge_db = ''


def purge_expired_recycle_records(cursor=None, days: int = RECYCLE_RETENTION_DAYS, force: bool = False) -> int:
    """Delete records older than `days` (default 30), throttled to avoid needless writes on every read."""
    global _last_auto_purge_ts, _last_auto_purge_db
    import time
    from config import DB_PATH
    now_ts = time.monotonic()
    if not force and _last_auto_purge_db == DB_PATH and (now_ts - _last_auto_purge_ts) < _PURGE_INTERVAL_SECONDS:
        return 0
    cutoff = (datetime.datetime.now() - datetime.timedelta(days=days)).strftime('%Y-%m-%d %H:%M:%S')

    def _run(cur):
        cur.execute("DELETE FROM income_recycle_bin WHERE substr(deleted_at, 1, 19) < ?;", (cutoff,))
        del_inc = cur.rowcount or 0
        cur.execute("DELETE FROM expense_recycle_bin WHERE substr(deleted_at, 1, 19) < ?;", (cutoff,))
        del_exp = cur.rowcount or 0
        return del_inc + del_exp

    deleted = _run(cursor) if cursor is not None else None
    if deleted is None:
        with get_db() as conn:
            deleted = _run(conn.cursor())
    _last_auto_purge_ts = now_ts
    _last_auto_purge_db = DB_PATH
    return deleted


def _fetch_type_counts(cursor):
    cursor.execute(
        """
        SELECT
            (SELECT COUNT(*) FROM income_recycle_bin) AS inc_cnt,
            (SELECT COUNT(*) FROM expense_recycle_bin) AS exp_cnt;
        """
    )
    row = cursor.fetchone()
    return (row['inc_cnt'] or 0), (row['exp_cnt'] or 0)


def _fetch_bill_details(cursor, bill_id):
    if not bill_id:
        return None
    cursor.execute("SELECT * FROM bill WHERE id = ?;", (bill_id,))
    b = cursor.fetchone()
    if not b:
        return None
    cursor.execute(
        "SELECT product_code, item_name, quantity, rate_paise, line_total_paise FROM bill_items WHERE bill_id = ? ORDER BY id ASC;",
        (bill_id,),
    )
    items = [
        {
            "product_code": bit['product_code'] or '',
            "item_name": bit['item_name'],
            "quantity": bit['quantity'],
            "rate": paise_to_rupees(bit['rate_paise']),
            "line_total": paise_to_rupees(bit['line_total_paise']),
        }
        for bit in cursor.fetchall()
    ]
    return {
        "bill_number": b['bill_number'],
        "subtotal": paise_to_rupees(b['subtotal_paise']),
        "discount": paise_to_rupees(b['discount_paise']),
        "extra_charges": paise_to_rupees(b['extra_charges_paise']),
        "total": paise_to_rupees(b['total_paise']),
        "items": items,
    }


def move_income_to_recycle_bin(income_id: int):
    """Move an income row to income_recycle_bin preserving every column natively."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM income WHERE id = ?;", (income_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Transaction not found"

        del_id = _next_deletion_id(conn, 'income')
        deleted_at = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

        cursor.execute(
            """
            INSERT INTO income_recycle_bin (
                deletion_id, original_income_id, deleted_at, tx_number, created_at,
                customer_id, income_type_id, income_type_name, description,
                discount_paise, amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                del_id, row['id'], deleted_at, row['tx_number'], row['created_at'],
                row['customer_id'], row['income_type_id'], row['income_type_name'], row['description'],
                row['discount_paise'], row['amount_paise'], row['payment_method'],
                row['payment_status'] or 'Paid', row['bill_id'],
            ),
        )
        cursor.execute("DELETE FROM income WHERE id = ?;", (income_id,))
        return True, del_id


def move_expense_to_recycle_bin(expense_id: int):
    """Move an expense row to expense_recycle_bin preserving every column natively."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM expense WHERE id = ?;", (expense_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Expense not found"

        del_id = _next_deletion_id(conn, 'expense')
        deleted_at = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')

        cursor.execute(
            """
            INSERT INTO expense_recycle_bin (
                deletion_id, original_expense_id, deleted_at, exp_number, expense_date,
                expense_type_id, category, description, amount_paise, payment_method, payee, notes
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                del_id, row['id'], deleted_at, row['exp_number'], row['expense_date'],
                row['expense_type_id'], row['category'], row['description'],
                row['amount_paise'], row['payment_method'], row['payee'], row['notes'],
            ),
        )
        cursor.execute("DELETE FROM expense WHERE id = ?;", (expense_id,))
        return True, del_id


def list_recycle_records(
    record_type: str = 'income',
    search: str = '',
    start_date=None,
    end_date=None,
    min_amt=None,
    max_amt=None,
    payment_methods=None,
    categories=None,
    payment_status=None,
    sort_by='deleted_at',
    sort_order='desc',
    page: int = 1,
    per_page: int = 10,
):
    """List deleted records from income_recycle_bin or expense_recycle_bin with full filters, sorting, and pagination."""
    is_expense = record_type == 'expense'
    direction = 'ASC' if str(sort_order or 'desc').lower() == 'asc' else 'DESC'
    exp_sort_map = {
        'deletion_id': f"CAST(substr(deletion_id, -4) AS INTEGER) {direction}, deletion_id {direction}, id {direction}",
        'deleted_at': f"deleted_at {direction}, id {direction}",
        'code': f"CAST(substr(exp_number, instr(exp_number, '-') + 1) AS INTEGER) {direction}, exp_number {direction}, id {direction}",
        'amount': f"amount_paise {direction}, id {direction}",
        'auto_delete': f"deleted_at {direction}, id {direction}",
    }
    inc_sort_map = {
        'deletion_id': f"CAST(substr(ir.deletion_id, -4) AS INTEGER) {direction}, ir.deletion_id {direction}, ir.id {direction}",
        'deleted_at': f"ir.deleted_at {direction}, ir.id {direction}",
        'code': f"CAST(substr(ir.tx_number, instr(ir.tx_number, '-') + 1) AS INTEGER) {direction}, ir.tx_number {direction}, ir.id {direction}",
        'amount': f"ir.amount_paise {direction}, ir.id {direction}",
        'auto_delete': f"ir.deleted_at {direction}, ir.id {direction}",
    }
    sort_key = str(sort_by or 'deleted_at').lower()
    exp_order_sql = "ORDER BY " + exp_sort_map.get(sort_key, exp_sort_map['deleted_at'])
    inc_order_sql = "ORDER BY " + inc_sort_map.get(sort_key, inc_sort_map['deleted_at'])
    min_paise = None
    max_paise = None
    if min_amt is not None and str(min_amt).strip() != '':
        try:
            min_paise = int(round(float(min_amt) * 100))
        except (TypeError, ValueError):
            min_paise = None
    if max_amt is not None and str(max_amt).strip() != '':
        try:
            max_paise = int(round(float(max_amt) * 100))
        except (TypeError, ValueError):
            max_paise = None

    with get_db() as conn:
        cursor = conn.cursor()
        purged_count = purge_expired_recycle_records(cursor, RECYCLE_RETENTION_DAYS)
        income_count, spending_count = _fetch_type_counts(cursor)

        conditions = []
        params = []
        if is_expense:
            if search:
                s = f"%{search.strip()}%"
                conditions.append("(deletion_id LIKE ? OR exp_number LIKE ? OR payee LIKE ? OR description LIKE ? OR category LIKE ?)")
                params.extend([s] * 5)
            if start_date:
                conditions.append("substr(deleted_at, 1, 10) >= ?")
                params.append(start_date.strip()[:10])
            if end_date:
                conditions.append("substr(deleted_at, 1, 10) <= ?")
                params.append(end_date.strip()[:10])
            if min_paise is not None:
                conditions.append("amount_paise >= ?")
                params.append(min_paise)
            if max_paise is not None:
                conditions.append("amount_paise <= ?")
                params.append(max_paise)
            if payment_methods:
                ph = ",".join("?" for _ in payment_methods)
                conditions.append(f"payment_method IN ({ph})")
                params.extend(payment_methods)
            if categories:
                ph = ",".join("?" for _ in categories)
                conditions.append(f"category IN ({ph})")
                params.extend(categories)

            where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
            rows, total_records, safe_page, safe_per_page, total_pages = paginated_fetch(
                cursor=cursor,
                count_sql="SELECT COUNT(*) as total FROM expense_recycle_bin",
                select_sql="SELECT * FROM expense_recycle_bin",
                where_clause=where_clause,
                params=params,
                order_clause=exp_order_sql,
                page=page,
                per_page=per_page,
            )
            items = []
            for r in rows:
                auto_del_at, days_left = _compute_retention_meta(r['deleted_at'])
                items.append({
                    "id": r['id'],
                    "deletion_id": r['deletion_id'],
                    "record_type": "expense",
                    "original_id": r['original_expense_id'],
                    "record_identifier": r['exp_number'],
                    "deleted_at": r['deleted_at'],
                    "auto_delete_at": auto_del_at,
                    "days_left": days_left,
                    "customer_or_payee": r['payee'] or 'Counter Payee',
                    "category": r['category'],
                    "description": r['description'],
                    "amount": paise_to_rupees(r['amount_paise']),
                    "payment_method": r['payment_method'],
                    "original_date": r['expense_date'],
                    "notes": r['notes'] or '',
                })
        else:
            join_sql = "FROM income_recycle_bin ir LEFT JOIN customers c ON ir.customer_id = c.id"
            if search:
                s = f"%{search.strip()}%"
                conditions.append("(ir.deletion_id LIKE ? OR ir.tx_number LIKE ? OR c.name LIKE ? OR ir.description LIKE ? OR ir.income_type_name LIKE ?)")
                params.extend([s] * 5)
            if start_date:
                conditions.append("substr(ir.deleted_at, 1, 10) >= ?")
                params.append(start_date.strip()[:10])
            if end_date:
                conditions.append("substr(ir.deleted_at, 1, 10) <= ?")
                params.append(end_date.strip()[:10])
            if min_paise is not None:
                conditions.append("ir.amount_paise >= ?")
                params.append(min_paise)
            if max_paise is not None:
                conditions.append("ir.amount_paise <= ?")
                params.append(max_paise)
            if payment_methods:
                ph = ",".join("?" for _ in payment_methods)
                conditions.append(f"ir.payment_method IN ({ph})")
                params.extend(payment_methods)
            if categories:
                ph = ",".join("?" for _ in categories)
                conditions.append(f"ir.income_type_name IN ({ph})")
                params.extend(categories)
            if payment_status:
                ps_clean = payment_status.strip().lower()
                if ps_clean in ('not paid', 'unpaid'):
                    conditions.append("UPPER(COALESCE(ir.payment_status, 'Paid')) IN ('NOT PAID', 'UNPAID')")
                elif ps_clean == 'paid':
                    conditions.append("UPPER(COALESCE(ir.payment_status, 'Paid')) = 'PAID'")
                elif ps_clean == 'cancelled':
                    conditions.append("UPPER(COALESCE(ir.payment_status, 'Paid')) = 'CANCELLED'")

            where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
            rows, total_records, safe_page, safe_per_page, total_pages = paginated_fetch(
                cursor=cursor,
                count_sql=f"SELECT COUNT(*) as total {join_sql}",
                select_sql=f"SELECT ir.*, c.name AS customer_name, c.phone AS customer_phone {join_sql}",
                where_clause=where_clause,
                params=params,
                order_clause=inc_order_sql,
                page=page,
                per_page=per_page,
            )
            items = []
            for r in rows:
                auto_del_at, days_left = _compute_retention_meta(r['deleted_at'])
                items.append({
                    "id": r['id'],
                    "deletion_id": r['deletion_id'],
                    "record_type": "income",
                    "original_id": r['original_income_id'],
                    "record_identifier": r['tx_number'],
                    "deleted_at": r['deleted_at'],
                    "auto_delete_at": auto_del_at,
                    "days_left": days_left,
                    "customer_id": r['customer_id'],
                    "customer_or_payee": r['customer_name'] or 'Walk-in Customer',
                    "customer_phone": r['customer_phone'] or '',
                    "income_type_id": r['income_type_id'],
                    "category": r['income_type_name'],
                    "description": r['description'],
                    "discount": paise_to_rupees(r['discount_paise']),
                    "amount": paise_to_rupees(r['amount_paise']),
                    "payment_method": r['payment_method'],
                    "payment_status": r['payment_status'] or 'Paid',
                    "original_date": r['created_at'],
                    "bill_id": r['bill_id'],
                })

        return {
            "items": items,
            "total_records": total_records,
            "page": safe_page,
            "per_page": safe_per_page,
            "total_pages": total_pages,
            "retention_days": RECYCLE_RETENTION_DAYS,
            "purged_count": purged_count,
            "counts": {
                "income": income_count,
                "spending": spending_count,
                "total": income_count + spending_count,
            },
        }


def get_recycle_record(recycle_id: int, record_type: str = 'income'):
    """Retrieve complete native columns for a single deleted income or expense record."""
    with get_db() as conn:
        cursor = conn.cursor()
        if record_type == 'expense':
            cursor.execute("SELECT * FROM expense_recycle_bin WHERE id = ?;", (recycle_id,))
            r = cursor.fetchone()
            if not r:
                return None
            auto_del_at, days_left = _compute_retention_meta(r['deleted_at'])
            return {
                "id": r['id'],
                "deletion_id": r['deletion_id'],
                "record_type": "expense",
                "original_id": r['original_expense_id'],
                "record_identifier": r['exp_number'],
                "deleted_at": r['deleted_at'],
                "auto_delete_at": auto_del_at,
                "days_left": days_left,
                "retention_days": RECYCLE_RETENTION_DAYS,
                "customer_or_payee": r['payee'] or 'Counter Payee',
                "category": r['category'],
                "description": r['description'],
                "amount": paise_to_rupees(r['amount_paise']),
                "payment_method": r['payment_method'],
                "original_date": r['expense_date'],
                "record_data": {
                    "exp_number": r['exp_number'],
                    "expense_date": r['expense_date'],
                    "expense_type_id": r['expense_type_id'],
                    "category": r['category'],
                    "description": r['description'],
                    "amount": paise_to_rupees(r['amount_paise']),
                    "payment_method": r['payment_method'],
                    "payee": r['payee'] or '',
                    "notes": r['notes'] or '',
                },
            }

        cursor.execute(
            """
            SELECT ir.*, c.name AS customer_name, c.phone AS customer_phone
            FROM income_recycle_bin ir
            LEFT JOIN customers c ON ir.customer_id = c.id
            WHERE ir.id = ?;
            """,
            (recycle_id,),
        )
        r = cursor.fetchone()
        if not r:
            return None
        bill_details = _fetch_bill_details(cursor, r['bill_id'])
        auto_del_at, days_left = _compute_retention_meta(r['deleted_at'])
        return {
            "id": r['id'],
            "deletion_id": r['deletion_id'],
            "record_type": "income",
            "original_id": r['original_income_id'],
            "record_identifier": r['tx_number'],
            "deleted_at": r['deleted_at'],
            "auto_delete_at": auto_del_at,
            "days_left": days_left,
            "retention_days": RECYCLE_RETENTION_DAYS,
            "customer_or_payee": r['customer_name'] or 'Walk-in Customer',
            "customer_phone": r['customer_phone'] or '',
            "category": r['income_type_name'],
            "description": r['description'],
            "discount": paise_to_rupees(r['discount_paise']),
            "amount": paise_to_rupees(r['amount_paise']),
            "payment_method": r['payment_method'],
            "payment_status": r['payment_status'] or 'Paid',
            "original_date": r['created_at'],
            "bill_id": r['bill_id'],
            "record_data": {
                "tx_number": r['tx_number'],
                "created_at": r['created_at'],
                "customer_id": r['customer_id'],
                "customer_name": r['customer_name'] or 'Walk-in Customer',
                "customer_phone": r['customer_phone'] or '',
                "income_type_id": r['income_type_id'],
                "income_type_name": r['income_type_name'],
                "description": r['description'],
                "discount": paise_to_rupees(r['discount_paise']),
                "amount": paise_to_rupees(r['amount_paise']),
                "payment_method": r['payment_method'],
                "payment_status": r['payment_status'] or 'Paid',
                "bill_id": r['bill_id'],
                "bill_details": bill_details,
            },
        }


def _restore_expense_row(cursor, row):
    """Insert a single expense_recycle_bin row back into expense and remove it from trash."""
    type_id = row['expense_type_id']
    if type_id is not None:
        cursor.execute("SELECT id FROM expense_types WHERE id = ?;", (type_id,))
        if not cursor.fetchone():
            type_id = None

    exp_number = row['exp_number']
    cursor.execute("SELECT 1 FROM expense WHERE exp_number = ?;", (exp_number,))
    if cursor.fetchone():
        exp_number = f"{exp_number}-R{row['id']}"

    cursor.execute(
        """
        INSERT INTO expense (
            exp_number, expense_date, expense_type_id, category,
            description, amount_paise, payment_method, payee, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (
            exp_number, row['expense_date'], type_id, row['category'],
            row['description'], row['amount_paise'], row['payment_method'], row['payee'], row['notes'],
        ),
    )
    cursor.execute("DELETE FROM expense_recycle_bin WHERE id = ?;", (row['id'],))
    return exp_number


def _restore_income_row(cursor, row):
    """Insert a single income_recycle_bin row back into income and remove it from trash."""
    cust_id = row['customer_id']
    if cust_id is not None:
        cursor.execute("SELECT id FROM customers WHERE id = ?;", (cust_id,))
        if not cursor.fetchone():
            cust_id = None

    bill_id = row['bill_id']
    if bill_id is not None:
        cursor.execute("SELECT id FROM bill WHERE id = ?;", (bill_id,))
        if not cursor.fetchone():
            bill_id = None

    type_id = row['income_type_id']
    if type_id is not None:
        cursor.execute("SELECT id FROM income_types WHERE id = ?;", (type_id,))
        if not cursor.fetchone():
            type_id = None

    tx_number = row['tx_number']
    cursor.execute("SELECT 1 FROM income WHERE tx_number = ?;", (tx_number,))
    if cursor.fetchone():
        tx_number = f"{tx_number}-R{row['id']}"

    cursor.execute(
        """
        INSERT INTO income (
            tx_number, created_at, customer_id, income_type_id, income_type_name,
            description, discount_paise, amount_paise, payment_method, payment_status, bill_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        (
            tx_number, row['created_at'], cust_id, type_id, row['income_type_name'],
            row['description'], row['discount_paise'], row['amount_paise'],
            row['payment_method'], row['payment_status'] or 'Paid', bill_id,
        ),
    )
    cursor.execute("DELETE FROM income_recycle_bin WHERE id = ?;", (row['id'],))
    return tx_number


def restore_recycle_record(recycle_id: int, record_type: str = 'income'):
    """Restore a deleted record from its dedicated recycle table back to income or expense."""
    with get_db() as conn:
        cursor = conn.cursor()
        if record_type == 'expense':
            cursor.execute("SELECT * FROM expense_recycle_bin WHERE id = ?;", (recycle_id,))
            row = cursor.fetchone()
            if not row:
                return False, "Record not found in Expense Recycle Bin"
            restored_ref = _restore_expense_row(cursor, row)
            return True, f"Successfully restored {restored_ref} ({row['deletion_id']}) to Expenses"

        cursor.execute("SELECT * FROM income_recycle_bin WHERE id = ?;", (recycle_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Record not found in Income Recycle Bin"
        restored_ref = _restore_income_row(cursor, row)
        return True, f"Successfully restored {restored_ref} ({row['deletion_id']}) to Income"


def restore_all_recycle_records(record_type: str = 'income'):
    """Restore every record from income_recycle_bin or expense_recycle_bin in one transaction."""
    is_expense = record_type == 'expense'
    table = 'expense_recycle_bin' if is_expense else 'income_recycle_bin'
    label = 'Spending Details' if is_expense else 'Income Billing'

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT * FROM {table} ORDER BY id ASC;")
        rows = cursor.fetchall()
        if not rows:
            return True, 0, f"No deleted records to restore in {label}"

        restored = 0
        for row in rows:
            if is_expense:
                _restore_expense_row(cursor, row)
            else:
                _restore_income_row(cursor, row)
            restored += 1

    noun = 'record' if restored == 1 else 'records'
    return True, restored, f"Restored all {restored} {noun} to {label}"


def delete_recycle_record_permanent(recycle_id: int, record_type: str = 'income'):
    """Permanently delete a record from its dedicated recycle bin table."""
    table = 'expense_recycle_bin' if record_type == 'expense' else 'income_recycle_bin'
    id_col = 'exp_number' if record_type == 'expense' else 'tx_number'
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT deletion_id, {id_col} AS ref FROM {table} WHERE id = ?;", (recycle_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Record not found"
        cursor.execute(f"DELETE FROM {table} WHERE id = ?;", (recycle_id,))
        return True, f"Permanently removed {row['ref']} ({row['deletion_id']})"


def empty_recycle_bin(record_type: str = None):
    """Empty income_recycle_bin, expense_recycle_bin, or both."""
    with get_db() as conn:
        cursor = conn.cursor()
        if record_type == 'income':
            cursor.execute("DELETE FROM income_recycle_bin;")
            return True, "Recycle Bin emptied for Income Billing"
        if record_type == 'expense':
            cursor.execute("DELETE FROM expense_recycle_bin;")
            return True, "Recycle Bin emptied for Spending Details"
        cursor.execute("DELETE FROM income_recycle_bin;")
        cursor.execute("DELETE FROM expense_recycle_bin;")
        return True, "Recycle Bin completely emptied"


def get_recycle_summary():
    """Purge expired (>30 days) records and return counts from both recycle bin tables."""
    with get_db() as conn:
        cursor = conn.cursor()
        purged = purge_expired_recycle_records(cursor, RECYCLE_RETENTION_DAYS)
        inc, exp = _fetch_type_counts(cursor)
        return {
            "income_count": inc,
            "spending_count": exp,
            "total_count": inc + exp,
            "retention_days": RECYCLE_RETENTION_DAYS,
            "purged_count": purged,
        }
