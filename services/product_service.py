from repositories import get_db
from services.master_service import resolve_type_ref
from utils.formatters import paise_to_rupees, rupees_to_paise


def _serialize_product(r, include_created=False):
    row_keys = r.keys()
    item = {
        "id": r['id'],
        "product_code": r['product_code'],
        "name": r['name'],
        "price": paise_to_rupees(r['price_paise']),
        "income_type_id": r['income_type_id'] if 'income_type_id' in row_keys else None,
        "income_type_color": (r['income_type_color'] if 'income_type_color' in row_keys else None) or '#4338CA',
        "category": r['category'] or 'Xerox Services',
    }
    if include_created:
        item["created_at"] = r['created_at']
    return item


def list_products():
    """Retrieve all products and services ordered by product code and name."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT p.id, p.product_code, p.name, p.price_paise, p.income_type_id,
                   p.category, p.created_at, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            ORDER BY p.product_code ASC, p.name ASC;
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
                   p.category, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            WHERE UPPER(TRIM(p.product_code)) = UPPER(?);
            """,
            (clean_code,),
        )
        r = cursor.fetchone()
        return _serialize_product(r) if r else None


def create_product(data):
    """Create a new product with unique product_code, name, price, and linked income type."""
    product_code = (data.get('product_code') or '').strip()
    name = (data.get('name') or '').strip()
    price = data.get('price', 0)

    if not product_code:
        return False, "Product ID is required."
    if not name:
        return False, "Product Name is required."

    price_paise = rupees_to_paise(price)
    if price_paise < 0:
        return False, "Price cannot be negative."

    with get_db() as conn:
        cursor = conn.cursor()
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
            INSERT INTO product (product_code, name, price_paise, income_type_id, category)
            VALUES (?, ?, ?, ?, ?);
            """,
            (product_code, name, price_paise, type_id, cat_name),
        )
        new_id = cursor.lastrowid

    return True, {
        "id": new_id,
        "product_code": product_code,
        "name": name,
        "price": paise_to_rupees(price_paise),
        "income_type_id": type_id,
        "category": cat_name,
    }


def update_product(product_id, data):
    """Update an existing product."""
    product_code = (data.get('product_code') or '').strip()
    name = (data.get('name') or '').strip()
    price = data.get('price', 0)

    if not product_code:
        return False, "Product ID is required."
    if not name:
        return False, "Product Name is required."

    price_paise = rupees_to_paise(price)
    if price_paise < 0:
        return False, "Price cannot be negative."

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id FROM product WHERE UPPER(TRIM(product_code)) = UPPER(?) AND id != ?;",
            (product_code, product_id),
        )
        if cursor.fetchone():
            return False, f"Product ID '{product_code}' is already used by another item."

        type_id, cat_name = resolve_type_ref(
            cursor, 'income',
            type_id=data.get('income_type_id'),
            type_name=data.get('category') or 'Xerox Services',
            default_name='Xerox Services',
        )

        cursor.execute(
            """
            UPDATE product
            SET product_code = ?, name = ?, price_paise = ?, income_type_id = ?, category = ?
            WHERE id = ?;
            """,
            (product_code, name, price_paise, type_id, cat_name, product_id),
        )
        if cursor.rowcount == 0:
            return False, "Product not found."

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
                   p.category, p.created_at, it.color_hex AS income_type_color
            FROM product p
            LEFT JOIN income_types it ON p.income_type_id = it.id
            WHERE p.id = ?;
            """,
            (product_id,),
        )
        r = cursor.fetchone()
        return _serialize_product(r, include_created=True) if r else None
