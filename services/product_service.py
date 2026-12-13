from repositories import get_db
from utils.formatters import paise_to_rupees, rupees_to_paise


def _serialize_product(r, include_created=False):
    item = {
        "id": r['id'],
        "product_code": r['product_code'],
        "name": r['name'],
        "price": paise_to_rupees(r['price_paise']),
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
            SELECT id, product_code, name, price_paise, category, created_at
            FROM products
            ORDER BY product_code ASC, name ASC;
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
            SELECT id, product_code, name, price_paise, category
            FROM products
            WHERE UPPER(TRIM(product_code)) = UPPER(?);
            """,
            (clean_code,),
        )
        r = cursor.fetchone()
        return _serialize_product(r) if r else None


def create_product(data):
    """Create a new product with unique product_code, name, and price."""
    product_code = (data.get('product_code') or '').strip()
    name = (data.get('name') or '').strip()
    price = data.get('price', 0)
    category = (data.get('category') or 'Xerox Services').strip()

    if not product_code:
        return False, "Product ID is required."
    if not name:
        return False, "Product Name is required."

    price_paise = rupees_to_paise(price)
    if price_paise < 0:
        return False, "Price cannot be negative."

    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT id FROM products WHERE UPPER(TRIM(product_code)) = UPPER(?);", (product_code,))
        if cursor.fetchone():
            return False, f"Product ID '{product_code}' already exists. Please choose a unique ID."

        cursor.execute(
            """
            INSERT INTO products (product_code, name, price_paise, category)
            VALUES (?, ?, ?, ?);
            """,
            (product_code, name, price_paise, category),
        )
        new_id = cursor.lastrowid

    return True, {
        "id": new_id,
        "product_code": product_code,
        "name": name,
        "price": paise_to_rupees(price_paise),
        "category": category,
    }


def update_product(product_id, data):
    """Update an existing product."""
    product_code = (data.get('product_code') or '').strip()
    name = (data.get('name') or '').strip()
    price = data.get('price', 0)
    category = (data.get('category') or 'Xerox Services').strip()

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
            "SELECT id FROM products WHERE UPPER(TRIM(product_code)) = UPPER(?) AND id != ?;",
            (product_code, product_id),
        )
        if cursor.fetchone():
            return False, f"Product ID '{product_code}' is already used by another item."

        cursor.execute(
            """
            UPDATE products
            SET product_code = ?, name = ?, price_paise = ?, category = ?
            WHERE id = ?;
            """,
            (product_code, name, price_paise, category, product_id),
        )
        if cursor.rowcount == 0:
            return False, "Product not found."

    return True, "Product updated successfully."


def delete_product(product_id):
    """Delete a product by id."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("DELETE FROM products WHERE id = ?;", (product_id,))
        if cursor.rowcount == 0:
            return False, "Product not found."
    return True, "Product deleted successfully."


def get_product(product_id):
    """Retrieve a single product by ID."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT id, product_code, name, price_paise, category, created_at
            FROM products
            WHERE id = ?;
            """,
            (product_id,),
        )
        r = cursor.fetchone()
        return _serialize_product(r, include_created=True) if r else None
