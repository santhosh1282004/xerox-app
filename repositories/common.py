import datetime


def find_or_create_customer(cursor, name, phone='', email=''):
    """Look up an existing customer by phone, email, or name, or insert a new record.

    Any ONE non-empty field (name, phone, or email) is enough to create/link a customer.
    """
    clean_name = (name or '').strip()
    clean_phone = (phone or '').strip()
    clean_email = (email or '').strip()

    if not clean_name and not clean_phone and not clean_email:
        return None

    norm_phone = ''.join(ch for ch in clean_phone if ch.isdigit())
    norm_email = clean_email.lower()

    row = None
    if norm_phone or norm_email:
        candidates = cursor.execute("SELECT id, name, phone, email FROM customers;").fetchall()
        for c in candidates:
            c_phone_norm = ''.join(ch for ch in str(c['phone'] or '') if ch.isdigit())
            c_email_norm = str(c['email'] or '').strip().lower()
            if (norm_phone and c_phone_norm and c_phone_norm == norm_phone) or (
                norm_email and c_email_norm and c_email_norm == norm_email
            ):
                row = c
                break

    if not row and clean_name:
        cursor.execute(
            "SELECT id, name, phone, email FROM customers WHERE LOWER(name) = LOWER(?);",
            (clean_name,),
        )
        for c in cursor.fetchall():
            c_phone_norm = ''.join(ch for ch in str(c['phone'] or '') if ch.isdigit())
            c_email_norm = str(c['email'] or '').strip().lower()
            phone_conflict = bool(norm_phone and c_phone_norm and c_phone_norm != norm_phone)
            email_conflict = bool(norm_email and c_email_norm and c_email_norm != norm_email)
            if not phone_conflict and not email_conflict:
                if not norm_phone and not norm_email:
                    row = c
                    break
                if (norm_phone and not c_phone_norm) or (norm_email and not c_email_norm):
                    row = c
                    break

    if row:
        cust_id = row['id']
        updates = []
        params = []
        if clean_phone and not (row['phone'] or '').strip():
            updates.append("phone = ?")
            params.append(clean_phone)
        if clean_email and not (row['email'] or '').strip():
            updates.append("email = ?")
            params.append(clean_email)
        if clean_name and (row['name'] or '').strip() in ('', 'Walk-in Customer', 'Customer'):
            updates.append("name = ?")
            params.append(clean_name)
        if updates:
            params.append(cust_id)
            cursor.execute(f"UPDATE customers SET {', '.join(updates)} WHERE id = ?;", params)
        return cust_id

    fallback_name = clean_name or (clean_email.split('@')[0] if clean_email else clean_phone) or 'Walk-in Customer'
    cursor.execute(
        "INSERT INTO customers (name, phone, email) VALUES (?, ?, ?);",
        (fallback_name, clean_phone or None, clean_email or None),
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

