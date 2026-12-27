from repositories import get_db
from services.master_service import resolve_type_ref
from utils.formatters import paise_to_rupees, rupees_to_paise


def _serialize_product(r, include_created=False):
    row_keys = r.keys()
    is_active_val = r['is_active'] if 'is_active' in row_keys else 1
    item = {
        "id": r['id'],
        "product_code": r['product_code'],
        "name": r['name'],
        "price": paise_to_rupees(r['price_paise']),
        "income_type_id": r['income_type_id'] if 'income_type_id' in row_keys else None,
        "income_type_color": (r['income_type_color'] if 'income_type_color' in row_keys else None) or '#4338CA',
        "category": r['category'] or 'Xerox Services',
        "is_active": bool(1 if is_active_val is None else is_active_val),
    }
    if include_created:
        item["created_at"] = r['created_at']
    return item


def get_next_product_code():
    """Return the next simple sequential numeric Product ID (1, 2, 3, 4...)."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT product_code FROM product;")
        used_upper = set()
        numeric_codes = []
        for row in cursor.fetchall():
            code = str(row['product_code'] or '').strip()
            used_upper.add(code.upper())
            if code.isdigit():
                numeric_codes.append(int(code))

    candidate = (max(numeric_codes) + 1) if numeric_codes else 1
    while str(candidate).upper() in used_upper:
        candidate += 1
    return str(candidate)


def list_products(active_only=False):
    """Retrieve products and services ordered by numeric ID first, then legacy codes."""
    with get_db() as conn:
        cursor = conn.cursor()
        where_sql = "WHERE COALESCE(p.is_active, 1) = 1" if active_only else ""
        cursor.execute(f"""
            SELECT p.id, p.product_code, p.name, p.price_paise, p.income_type_id,
                   p.category, COALESCE(p.is_active, 1) AS is_active,
                   p.created_at, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            {where_sql}
            ORDER BY
                CASE WHEN p.product_code GLOB '[0-9]*' AND p.product_code NOT GLOB '*[^0-9]*' THEN 0 ELSE 1 END,
                CAST(p.product_code AS INTEGER) ASC,
                p.product_code ASC,
                p.name ASC;
        """)
        return [_serialize_product(r, include_created=True) for r in cursor.fetchall()]


def get_product_by_code(product_code):
    """Find a product by its product_code (case-insensitive)."""
    clean_code = (product_code or '').strip()
    if not clean_code:
        return None
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT p.id, p.product_code, p.name, p.price_paise, p.income_type_id,
                   p.category, COALESCE(p.is_active, 1) AS is_active, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            WHERE UPPER(TRIM(p.product_code)) = UPPER(?);
            """,
            (clean_code,),
        )
        r = cursor.fetchone()
        return _serialize_product(r) if r else None


def create_product(data):
    """Create a new product; auto-generates simple numeric Product ID when omitted."""
    product_code = str(data.get('product_code') or '').strip()
    name = (data.get('name') or '').strip()
    price = data.get('price', 0)
    is_active = 1 if data.get('is_active', True) else 0

    if not name:
        return False, "Product Name is required."

    price_paise = rupees_to_paise(price)
    if price_paise < 0:
        return False, "Price cannot be negative."

    with get_db() as conn:
        cursor = conn.cursor()
        if not product_code:
            cursor.execute("SELECT product_code FROM product;")
            used_upper = set()
            numeric_codes = []
            for row in cursor.fetchall():
                c = str(row['product_code'] or '').strip()
                used_upper.add(c.upper())
                if c.isdigit():
                    numeric_codes.append(int(c))
            candidate = (max(numeric_codes) + 1) if numeric_codes else 1
            while str(candidate).upper() in used_upper:
                candidate += 1
            product_code = str(candidate)
        else:
            cursor.execute("SELECT id FROM product WHERE UPPER(TRIM(product_code)) = UPPER(?);", (product_code,))
            if cursor.fetchone():
                return False, f"Product ID '{product_code}' already exists. Please choose a unique ID."

        type_id, cat_name = resolve_type_ref(
            cursor, 'income',
            type_id=data.get('income_type_id'),
            type_name=data.get('category') or 'Xerox Services',
            default_name='Xerox Services',
        )

        cursor.execute(
            """
            INSERT INTO product (product_code, name, price_paise, income_type_id, category, is_active)
            VALUES (?, ?, ?, ?, ?, ?);
            """,
            (product_code, name, price_paise, type_id, cat_name, is_active),
        )
        new_id = cursor.lastrowid

        cursor.execute(
            """
            SELECT p.id, p.product_code, p.name, p.price_paise, p.income_type_id,
                   p.category, COALESCE(p.is_active, 1) AS is_active, p.created_at,
                   it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            WHERE p.id = ?;
            """,
            (new_id,),
        )
        created_row = cursor.fetchone()

    return True, _serialize_product(created_row, include_created=True)


def update_product(product_id, data):
    """Update an existing product (supports partial is_active status toggle)."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id, product_code, name, price_paise, income_type_id, category, COALESCE(is_active, 1) AS is_active FROM product WHERE id = ?;",
            (product_id,),
        )
        existing = cursor.fetchone()
        if not existing:
            return False, "Product not found."

        product_code = str(data.get('product_code') if 'product_code' in data else existing['product_code']).strip()
        name = str(data.get('name') if 'name' in data else existing['name']).strip()
        is_active = (1 if data['is_active'] else 0) if 'is_active' in data else int(existing['is_active'])

        if not product_code:
            return False, "Product ID is required."
        if not name:
            return False, "Product Name is required."

        price_paise = rupees_to_paise(data['price']) if 'price' in data else existing['price_paise']
        if price_paise < 0:
            return False, "Price cannot be negative."

        cursor.execute(
            "SELECT id FROM product WHERE UPPER(TRIM(product_code)) = UPPER(?) AND id != ?;",
            (product_code, product_id),
        )
        if cursor.fetchone():
            return False, f"Product ID '{product_code}' is already used by another item."

        if 'income_type_id' in data or 'category' in data:
            type_id, cat_name = resolve_type_ref(
                cursor, 'income',
                type_id=data.get('income_type_id'),
                type_name=data.get('category') or existing['category'] or 'Xerox Services',
                default_name='Xerox Services',
            )
        else:
            type_id, cat_name = existing['income_type_id'], existing['category']

        cursor.execute(
            """
            UPDATE product
            SET product_code = ?, name = ?, price_paise = ?, income_type_id = ?, category = ?, is_active = ?
            WHERE id = ?;
            """,
            (product_code, name, price_paise, type_id, cat_name, is_active, product_id),
        )

    return True, "Product updated successfully."


def delete_product(product_id):
    """Delete a product by id."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM product WHERE id = ?;", (product_id,))
        if cursor.rowcount == 0:
            return False, "Product not found."
    return True, "Product deleted successfully."


def get_product(product_id):
    """Retrieve a single product by ID."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT p.id, p.product_code, p.name, p.price_paise, p.income_type_id,
                   p.category, COALESCE(p.is_active, 1) AS is_active,
                   p.created_at, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            WHERE p.id = ?;
            """,
            (product_id,),
        )
        r = cursor.fetchone()
        return _serialize_product(r, include_created=True) if r else None
