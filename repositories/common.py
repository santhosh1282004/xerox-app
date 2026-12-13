import datetime


def find_or_create_customer(cursor, name, phone='', email=''):
    """Look up an existing customer by phone or name, or insert a new record safely."""
    clean_name = (name or '').strip()
    clean_phone = (phone or '').strip()
    clean_email = (email or '').strip()

    if not clean_name and not clean_phone:
        return None

    cursor.execute(
        """
        SELECT id, email
        FROM customers
        WHERE (phone = ? AND ? != '') OR (name = ? AND ? != '')
        LIMIT 1;
        """,
        (clean_phone, clean_phone, clean_name, clean_name),
    )
    row = cursor.fetchone()
    if row:
        cust_id = row['id']
        if clean_email and not (row['email'] or '').strip():
            cursor.execute("UPDATE customers SET email = ? WHERE id = ?;", (clean_email, cust_id))
        return cust_id

    cursor.execute(
        "INSERT INTO customers (name, phone, email) VALUES (?, ?, ?);",
        (clean_name or 'Walk-in Customer', clean_phone, clean_email),
    )
    return cursor.lastrowid


def next_prefixed_sequence(cursor, table, column, prefix, min_seq=1000, pad=0):
    """
    Generate the next sequential identifier like 'TX-1043', 'EXP-089', or 'BL-2026-1083'.
    Uses SQL LIKE filtering on the prefixed column and computes the numeric tail maximum.
    """
    cursor.execute(
        f"SELECT {column} FROM {table} WHERE {column} LIKE ?;",
        (f"{prefix}%",),
    )
    max_seq = min_seq
    for row in cursor.fetchall():
        val = row[column] or ''
        try:
            seq = int(val.rsplit('-', 1)[-1])
            if seq > max_seq:
                max_seq = seq
        except (ValueError, IndexError):
            continue

    next_seq = max_seq + 1
    formatted = f"{next_seq:0{pad}d}" if pad > 0 else str(next_seq)
    return f"{prefix}{formatted}"


def paginated_fetch(cursor, count_sql, select_sql, where_clause, params, order_clause, page=1, per_page=20):
    """Execute a count query and paginated select query consistently with bounds clamping."""
    safe_page = max(1, int(page or 1))
    safe_per_page = max(1, min(200, int(per_page or 20)))

    cursor.execute(f"{count_sql} {where_clause};", params)
    total_records = cursor.fetchone()['total']
    total_pages = (total_records + safe_per_page - 1) // safe_per_page if total_records > 0 else 1

    offset = (safe_page - 1) * safe_per_page
    cursor.execute(
        f"{select_sql} {where_clause} {order_clause} LIMIT ? OFFSET ?;",
        list(params) + [safe_per_page, offset],
    )
    rows = cursor.fetchall()
    return rows, total_records, safe_page, safe_per_page, total_pages


def format_today_and_yesterday():
    """Return (now, today_str, yesterday_str)."""
    now = datetime.datetime.now()
    today_str = now.strftime('%Y-%m-%d')
    yesterday_str = (now - datetime.timedelta(days=1)).strftime('%Y-%m-%d')
    return now, today_str, yesterday_str

