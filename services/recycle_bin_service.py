"""Separate Income & Expense Recycle Bin service using real relational columns (zero JSON blobs)."""

import datetime
from repositories import get_db, paginated_fetch
from utils.formatters import paise_to_rupees


def _next_deletion_id(conn, record_type: str) -> str:
    """Generate unique deletion ID like DEL-INC-2026-0001 or DEL-EXP-2026-0001."""
    table = 'income_recycle_bin' if record_type == 'income' else 'expense_recycle_bin'
    prefix = 'DEL-INC' if record_type == 'income' else 'DEL-EXP'
    year = datetime.datetime.now().year
    cursor = conn.cursor()
    cursor.execute(
        f"SELECT deletion_id FROM {table} WHERE deletion_id LIKE ? ORDER BY id DESC LIMIT 1;",
        (f"{prefix}-{year}-%",),
    )
    row = cursor.fetchone()
    if row and row['deletion_id']:
        try:
            next_num = int(row['deletion_id'].split('-')[-1]) + 1
        except (ValueError, IndexError):
            next_num = 1
    else:
        cursor.execute(f"SELECT COUNT(*) as cnt FROM {table};")
        next_num = (cursor.fetchone()['cnt'] or 0) + 1
    return f"{prefix}-{year}-{next_num:04d}"


def _fetch_type_counts(cursor):
    cursor.execute("SELECT COUNT(*) as cnt FROM income_recycle_bin;")
    inc_cnt = cursor.fetchone()['cnt'] or 0
    cursor.execute("SELECT COUNT(*) as cnt FROM expense_recycle_bin;")
    exp_cnt = cursor.fetchone()['cnt'] or 0
    return inc_cnt, exp_cnt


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


def list_recycle_records(record_type: str = 'income', search: str = '', page: int = 1, per_page: int = 10):
    """List deleted records from income_recycle_bin or expense_recycle_bin with search and pagination."""
    is_expense = record_type == 'expense'
    with get_db() as conn:
        cursor = conn.cursor()
        income_count, spending_count = _fetch_type_counts(cursor)

        conditions = []
        params = []
        if is_expense:
            if search:
                s = f"%{search.strip()}%"
                conditions.append("(deletion_id LIKE ? OR exp_number LIKE ? OR payee LIKE ? OR description LIKE ? OR category LIKE ?)")
                params.extend([s] * 5)
            where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
            rows, total_records, safe_page, safe_per_page, total_pages = paginated_fetch(
                cursor=cursor,
                count_sql="SELECT COUNT(*) as total FROM expense_recycle_bin",
                select_sql="SELECT * FROM expense_recycle_bin",
                where_clause=where_clause,
                params=params,
                order_clause="ORDER BY id DESC",
                page=page,
                per_page=per_page,
            )
            items = [
                {
                    "id": r['id'],
                    "deletion_id": r['deletion_id'],
                    "record_type": "expense",
                    "original_id": r['original_expense_id'],
                    "record_identifier": r['exp_number'],
                    "deleted_at": r['deleted_at'],
                    "customer_or_payee": r['payee'] or 'Counter Payee',
                    "category": r['category'],
                    "description": r['description'],
                    "amount": paise_to_rupees(r['amount_paise']),
                    "payment_method": r['payment_method'],
                    "original_date": r['expense_date'],
                    "notes": r['notes'] or '',
                }
                for r in rows
            ]
        else:
            join_sql = "FROM income_recycle_bin ir LEFT JOIN customers c ON ir.customer_id = c.id"
            if search:
                s = f"%{search.strip()}%"
                conditions.append("(ir.deletion_id LIKE ? OR ir.tx_number LIKE ? OR c.name LIKE ? OR ir.description LIKE ? OR ir.income_type_name LIKE ?)")
                params.extend([s] * 5)
            where_clause = "WHERE " + " AND ".join(conditions) if conditions else ""
            rows, total_records, safe_page, safe_per_page, total_pages = paginated_fetch(
                cursor=cursor,
                count_sql=f"SELECT COUNT(*) as total {join_sql}",
                select_sql=f"SELECT ir.*, c.name AS customer_name, c.phone AS customer_phone {join_sql}",
                where_clause=where_clause,
                params=params,
                order_clause="ORDER BY ir.id DESC",
                page=page,
                per_page=per_page,
            )
            items = [
                {
                    "id": r['id'],
                    "deletion_id": r['deletion_id'],
                    "record_type": "income",
                    "original_id": r['original_income_id'],
                    "record_identifier": r['tx_number'],
                    "deleted_at": r['deleted_at'],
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
                }
                for r in rows
            ]

        return {
            "items": items,
            "total_records": total_records,
            "page": safe_page,
            "per_page": safe_per_page,
            "total_pages": total_pages,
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
            return {
                "id": r['id'],
                "deletion_id": r['deletion_id'],
                "record_type": "expense",
                "original_id": r['original_expense_id'],
                "record_identifier": r['exp_number'],
                "deleted_at": r['deleted_at'],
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
        return {
            "id": r['id'],
            "deletion_id": r['deletion_id'],
            "record_type": "income",
            "original_id": r['original_income_id'],
            "record_identifier": r['tx_number'],
            "deleted_at": r['deleted_at'],
            "customer_or_payee": r['customer_name'] or 'Walk-in Customer',
            "category": r['income_type_name'],
            "description": r['description'],
            "amount": paise_to_rupees(r['amount_paise']),
            "payment_method": r['payment_method'],
            "original_date": r['created_at'],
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


def restore_recycle_record(recycle_id: int, record_type: str = 'income'):
    """Restore a deleted record from its dedicated recycle table back to income or expense."""
    with get_db() as conn:
        cursor = conn.cursor()
        if record_type == 'expense':
            cursor.execute("SELECT * FROM expense_recycle_bin WHERE id = ?;", (recycle_id,))
            row = cursor.fetchone()
            if not row:
                return False, "Record not found in Expense Recycle Bin"

            type_id = row['expense_type_id']
            if type_id is not None:
                cursor.execute("SELECT id FROM expense_types WHERE id = ?;", (type_id,))
                if not cursor.fetchone():
                    type_id = None

            cursor.execute(
                """
                INSERT INTO expense (
                    exp_number, expense_date, expense_type_id, category,
                    description, amount_paise, payment_method, payee, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    row['exp_number'], row['expense_date'], type_id, row['category'],
                    row['description'], row['amount_paise'], row['payment_method'], row['payee'], row['notes'],
                ),
            )
            cursor.execute("DELETE FROM expense_recycle_bin WHERE id = ?;", (recycle_id,))
            return True, f"Successfully restored {row['exp_number']} ({row['deletion_id']}) to Expenses"

        cursor.execute("SELECT * FROM income_recycle_bin WHERE id = ?;", (recycle_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Record not found in Income Recycle Bin"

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

        cursor.execute(
            """
            INSERT INTO income (
                tx_number, created_at, customer_id, income_type_id, income_type_name,
                description, discount_paise, amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                row['tx_number'], row['created_at'], cust_id, type_id, row['income_type_name'],
                row['description'], row['discount_paise'], row['amount_paise'],
                row['payment_method'], row['payment_status'] or 'Paid', bill_id,
            ),
        )
        cursor.execute("DELETE FROM income_recycle_bin WHERE id = ?;", (recycle_id,))
        return True, f"Successfully restored {row['tx_number']} ({row['deletion_id']}) to Income"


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
    """Return counts from both dedicated recycle bin tables."""
    with get_db() as conn:
        cursor = conn.cursor()
        inc, exp = _fetch_type_counts(cursor)
        return {
            "income_count": inc,
            "spending_count": exp,
            "total_count": inc + exp,
        }
