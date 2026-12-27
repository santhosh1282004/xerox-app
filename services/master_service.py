"""Master tables service for managing Income Types and Expense Types dynamically."""

import datetime
import re
from repositories import get_db

_KIND_MAP = {
    'income': ('income_types', '#4338CA'),
    'expense': ('expense_types', '#D97706'),
}

_HEX_RE = re.compile(r'^#[0-9a-fA-F]{6}$')


def _normalize_color(color_hex, default_hex):
    c = (color_hex or '').strip()
    return c.upper() if _HEX_RE.match(c) else default_hex


def _serialize_type_row(r):
    return {
        "id": r['id'],
        "name": r['name'],
        "color_hex": r['color_hex'],
        "is_active": bool(r['is_active']),
        "created_at": r['created_at'],
    }


def resolve_type_ref(cursor, kind, type_id=None, type_name=None, default_name='Xerox Services'):
    """
    Resolve (type_id, type_name) safely from master table.
    - Matches by ID first if provided, else by case-insensitive name.
    - Always returns the snapshot name string even if the type is inactive or missing.
    """
    table, default_color = _KIND_MAP[kind]
    resolved_id = None
    resolved_name = (type_name or '').strip()

    if type_id is not None and str(type_id).strip() != '':
        try:
            tid = int(type_id)
            cursor.execute(f"SELECT id, name FROM {table} WHERE id = ?;", (tid,))
            row = cursor.fetchone()
            if row:
                return row['id'], row['name']
        except (TypeError, ValueError):
            pass

    if not resolved_name:
        resolved_name = default_name

    cursor.execute(f"SELECT id, name FROM {table} WHERE UPPER(TRIM(name)) = UPPER(?);", (resolved_name,))
    row = cursor.fetchone()
    if row:
        resolved_id = row['id']
        resolved_name = row['name']
    return resolved_id, resolved_name


def list_master_types(kind, active_only=False):
    """Return all income or expense types ordered by ID."""
    table, _ = _KIND_MAP[kind]
    where = "WHERE is_active = 1" if active_only else ""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT id, name, color_hex, is_active, created_at FROM {table} {where} ORDER BY id ASC;")
        return [_serialize_type_row(r) for r in cursor.fetchall()]


def create_master_type(kind, data):
    """Create a new income or expense type in the master table."""
    table, default_color = _KIND_MAP[kind]
    name = (data.get('name') or '').strip()
    if not name:
        return False, "Type name is required."

    color_hex = _normalize_color(data.get('color_hex'), default_color)
    is_active = 1 if data.get('is_active', True) else 0
    now_str = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT id FROM {table} WHERE UPPER(TRIM(name)) = UPPER(?);", (name,))
        if cursor.fetchone():
            return False, f"Type '{name}' already exists."

        cursor.execute(
            f"INSERT INTO {table} (name, color_hex, is_active, created_at) VALUES (?, ?, ?, ?);",
            (name, color_hex, is_active, now_str),
        )
        new_id = cursor.lastrowid
        cursor.execute(f"SELECT id, name, color_hex, is_active, created_at FROM {table} WHERE id = ?;", (new_id,))
        return True, _serialize_type_row(cursor.fetchone())


def update_master_type(kind, type_id, data):
    """Update name, color, or active status of a master type (preserving historical snapshots)."""
    table, default_color = _KIND_MAP[kind]
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT * FROM {table} WHERE id = ?;", (type_id,))
        existing = cursor.fetchone()
        if not existing:
            return False, "Type not found."

        new_name = (data.get('name') if data.get('name') is not None else existing['name']).strip()
        if not new_name:
            return False, "Type name cannot be empty."

        cursor.execute(
            f"SELECT id FROM {table} WHERE UPPER(TRIM(name)) = UPPER(?) AND id != ?;",
            (new_name, type_id),
        )
        if cursor.fetchone():
            return False, f"Another type named '{new_name}' already exists."

        color_hex = (
            _normalize_color(data.get('color_hex'), existing['color_hex'] or default_color)
            if data.get('color_hex') is not None
            else existing['color_hex']
        )
        is_active = (
            (1 if data.get('is_active') else 0)
            if 'is_active' in data and data.get('is_active') is not None
            else existing['is_active']
        )

        cursor.execute(
            f"UPDATE {table} SET name = ?, color_hex = ?, is_active = ? WHERE id = ?;",
            (new_name, color_hex, is_active, type_id),
        )
        cursor.execute(f"SELECT id, name, color_hex, is_active, created_at FROM {table} WHERE id = ?;", (type_id,))
        return True, _serialize_type_row(cursor.fetchone())


def delete_master_type(kind, type_id):
    """
    Delete a master type. Historical income/expense rows keep their saved
    text name column safely while their FK turns NULL (ON DELETE SET NULL).
    """
    table, _ = _KIND_MAP[kind]
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(f"SELECT name FROM {table} WHERE id = ?;", (type_id,))
        row = cursor.fetchone()
        if not row:
            return False, "Type not found."
        cursor.execute(f"DELETE FROM {table} WHERE id = ?;", (type_id,))
        return True, f"Deleted type '{row['name']}'. Past records keep their saved name."

