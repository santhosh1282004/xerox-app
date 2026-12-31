import datetime
import json
import os
import shutil
import sqlite3
from contextlib import contextmanager
from config import DATA_DIR, DB_PATH, DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT, LEGACY_DB_PATH

DB_DIR = DATA_DIR

DEFAULT_INCOME_TYPES = [
    ("Services", "#4338CA"),
    ("Product Sales", "#059669"),
    ("Combo Services", "#D97706"),
]

DEFAULT_EXPENSE_TYPES = [
    ("Stock / Supplies", "#6366F1"),
    ("Rent", "#475569"),
    ("Electricity / Bills", "#7C3AED"),
    ("Staff / Salary", "#059669"),
    ("Transport", "#0284C7"),
    ("Maintenance", "#D97706"),
    ("Marketing", "#2563EB"),
    ("Other", "#64748B"),
]

LEGACY_TABLES = ("income_transactions", "expenses", "products", "bills", "settings", "recycle_bin")


_ensured_dirs = set()
_migrated_db_pairs = set()


def migrate_legacy_db_filename():
    """One-time safe rename of legacy data/xerox_shop.db -> data/billpay.db."""
    pair = (DB_PATH, LEGACY_DB_PATH)
    if pair in _migrated_db_pairs:
        return
    if os.path.exists(DB_PATH) or not os.path.exists(LEGACY_DB_PATH):
        _migrated_db_pairs.add(pair)
        return
    if DB_DIR not in _ensured_dirs:
        os.makedirs(DB_DIR, exist_ok=True)
        _ensured_dirs.add(DB_DIR)
    # Flush any WAL frames into the main database file before renaming.
    try:
        conn = sqlite3.connect(LEGACY_DB_PATH, timeout=10.0)
        try:
            conn.execute("PRAGMA wal_checkpoint(TRUNCATE);").fetchall()
        finally:
            conn.close()
    except Exception:
        pass
    shutil.move(LEGACY_DB_PATH, DB_PATH)
    for suffix in ('-wal', '-shm'):
        old_sidecar = f"{LEGACY_DB_PATH}{suffix}"
        if os.path.exists(old_sidecar):
            try:
                shutil.move(old_sidecar, f"{DB_PATH}{suffix}")
            except Exception:
                pass
    _migrated_db_pairs.add(pair)


def get_db_connection():
    """Create a lightweight, tuned SQLite connection with foreign keys and low-I/O pragmas."""
    if DB_DIR not in _ensured_dirs:
        os.makedirs(DB_DIR, exist_ok=True)
        _ensured_dirs.add(DB_DIR)
    migrate_legacy_db_filename()
    conn = sqlite3.connect(DB_PATH, timeout=10.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA busy_timeout = 5000;")
    conn.execute("PRAGMA temp_store = MEMORY;")
    conn.execute("PRAGMA cache_size = -8000;")
    conn.execute("PRAGMA mmap_size = 33554432;")
    return conn


@contextmanager
def get_db():
    """Context manager for safe transactional database operations."""
    conn = get_db_connection()
    changed = False
    try:
        yield conn
        changed = conn.total_changes > 0
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()
    if changed:
        try:
            from services.google_service import mark_backup_needed
            mark_backup_needed()
        except Exception:
            pass


def _create_v2_tables(cursor):
    """Create the 12-table relational schema."""
    # 1. Income Types Master Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS income_types (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            color_hex TEXT NOT NULL DEFAULT '#4338CA',
            is_active BOOLEAN NOT NULL DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
    """)

    # 2. Expense Types Master Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS expense_types (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT UNIQUE NOT NULL,
            color_hex TEXT NOT NULL DEFAULT '#D97706',
            is_active BOOLEAN NOT NULL DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
    """)

    # 3. Customers Table (no address column)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS customers (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            phone TEXT,
            email TEXT,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
    """)

    # 4. Bill Table (invoice header, no notes column)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS bill (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_number TEXT UNIQUE NOT NULL,
            customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
            customer_name TEXT NOT NULL,
            customer_phone TEXT,
            customer_email TEXT,
            created_at TEXT NOT NULL,
            subtotal_paise INTEGER NOT NULL,
            discount_paise INTEGER NOT NULL DEFAULT 0,
            extra_charges_paise INTEGER NOT NULL DEFAULT 0,
            total_paise INTEGER NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payment_status TEXT NOT NULL DEFAULT 'PAID'
        );
    """)

    # 5. Bill Items Table
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS bill_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            bill_id INTEGER NOT NULL REFERENCES bill(id) ON DELETE CASCADE,
            product_code TEXT,
            item_name TEXT NOT NULL,
            quantity INTEGER NOT NULL DEFAULT 1,
            rate_paise INTEGER NOT NULL,
            line_total_paise INTEGER NOT NULL
        );
    """)

    # 6. Product Table (catalog)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS product (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            product_code TEXT UNIQUE NOT NULL,
            name TEXT NOT NULL,
            price_paise INTEGER NOT NULL,
            income_type_id INTEGER REFERENCES income_types(id) ON DELETE SET NULL,
            category TEXT NOT NULL DEFAULT 'Services',
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
    """)

    # 7. Income Table (customer_id only, income_type_id + income_type_name snapshot, description only)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS income (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            tx_number TEXT UNIQUE NOT NULL,
            created_at TEXT NOT NULL,
            customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL,
            income_type_id INTEGER REFERENCES income_types(id) ON DELETE SET NULL,
            income_type_name TEXT NOT NULL,
            description TEXT NOT NULL,
            discount_paise INTEGER NOT NULL DEFAULT 0,
            amount_paise INTEGER NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payment_status TEXT NOT NULL DEFAULT 'Paid',
            bill_id INTEGER REFERENCES bill(id) ON DELETE SET NULL
        );
    """)

    # 8. Expense Table (keeps all fields + expense_type_id link)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS expense (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            exp_number TEXT UNIQUE NOT NULL,
            expense_date TEXT NOT NULL,
            expense_type_id INTEGER REFERENCES expense_types(id) ON DELETE SET NULL,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            amount_paise INTEGER NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payee TEXT,
            notes TEXT
        );
    """)

    # 9. Income Recycle Bin Table (exact real columns matching income + deletion metadata)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS income_recycle_bin (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            deletion_id TEXT UNIQUE NOT NULL,
            original_income_id INTEGER NOT NULL,
            deleted_at TEXT NOT NULL,
            tx_number TEXT NOT NULL,
            created_at TEXT NOT NULL,
            customer_id INTEGER,
            income_type_id INTEGER,
            income_type_name TEXT NOT NULL,
            description TEXT NOT NULL,
            discount_paise INTEGER NOT NULL DEFAULT 0,
            amount_paise INTEGER NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payment_status TEXT NOT NULL DEFAULT 'Paid',
            bill_id INTEGER
        );
    """)

    # 10. Expense Recycle Bin Table (exact real columns matching expense + deletion metadata)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS expense_recycle_bin (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            deletion_id TEXT UNIQUE NOT NULL,
            original_expense_id INTEGER NOT NULL,
            deleted_at TEXT NOT NULL,
            exp_number TEXT NOT NULL,
            expense_date TEXT NOT NULL,
            expense_type_id INTEGER,
            category TEXT NOT NULL,
            description TEXT NOT NULL,
            amount_paise INTEGER NOT NULL,
            payment_method TEXT NOT NULL DEFAULT 'Cash',
            payee TEXT,
            notes TEXT
        );
    """)

    # 11. UI Settings Table (Settings page controls — singleton row id=1)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS ui_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            font_family TEXT NOT NULL DEFAULT 'default',
            text_size TEXT NOT NULL DEFAULT 'md',
            text_spacing INTEGER NOT NULL DEFAULT 2,
            ui_mode TEXT NOT NULL DEFAULT 'light',
            accent_color TEXT NOT NULL DEFAULT 'blue',
            high_contrast BOOLEAN NOT NULL DEFAULT 0,
            language TEXT NOT NULL DEFAULT 'en',
            updated_at TEXT DEFAULT (datetime('now', 'localtime'))
        );
    """)

    # 12. Admin Settings Table (My Shop details & bill prefix — singleton row id=1)
    cursor.execute("""
        CREATE TABLE IF NOT EXISTS admin_settings (
            id INTEGER PRIMARY KEY CHECK (id = 1),
            shop_name TEXT NOT NULL DEFAULT 'Bill Pay',
            tagline TEXT DEFAULT '',
            address TEXT DEFAULT '',
            phone TEXT DEFAULT '',
            bill_prefix TEXT DEFAULT 'BL',
            gst_number TEXT DEFAULT ''
        );
    """)


def _create_indexes(cursor):
    """Create B-tree performance indexes across all active tables."""
    indexes = [
        "CREATE INDEX IF NOT EXISTS idx_income_created_at ON income(created_at);",
        "CREATE INDEX IF NOT EXISTS idx_income_type_id ON income(income_type_id);",
        "CREATE INDEX IF NOT EXISTS idx_income_type_name ON income(income_type_name);",
        "CREATE INDEX IF NOT EXISTS idx_income_type_created ON income(income_type_name, created_at);",
        "CREATE INDEX IF NOT EXISTS idx_income_pay_status ON income(payment_status);",
        "CREATE INDEX IF NOT EXISTS idx_income_status_amt ON income(payment_status, amount_paise);",
        "CREATE INDEX IF NOT EXISTS idx_income_customer_id ON income(customer_id);",
        "CREATE INDEX IF NOT EXISTS idx_income_bill_id ON income(bill_id);",
        "CREATE INDEX IF NOT EXISTS idx_bill_number ON bill(bill_number);",
        "CREATE INDEX IF NOT EXISTS idx_bill_created_at ON bill(created_at);",
        "CREATE INDEX IF NOT EXISTS idx_bill_customer ON bill(customer_name);",
        "CREATE INDEX IF NOT EXISTS idx_bill_customer_id ON bill(customer_id);",
        "CREATE INDEX IF NOT EXISTS idx_bill_items_bill_id ON bill_items(bill_id);",
        "CREATE INDEX IF NOT EXISTS idx_product_active ON product(is_active);",
        "CREATE INDEX IF NOT EXISTS idx_expense_date ON expense(expense_date);",
        "CREATE INDEX IF NOT EXISTS idx_expense_type_id ON expense(expense_type_id);",
        "CREATE INDEX IF NOT EXISTS idx_expense_type_date ON expense(expense_type_id, expense_date);",
        "CREATE INDEX IF NOT EXISTS idx_expense_category ON expense(category);",
        "CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);",
        "CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);",
        "CREATE INDEX IF NOT EXISTS idx_product_code ON product(product_code);",
        "CREATE INDEX IF NOT EXISTS idx_product_name ON product(name);",
        "CREATE INDEX IF NOT EXISTS idx_product_type_id ON product(income_type_id);",
        "CREATE INDEX IF NOT EXISTS idx_inc_bin_del_id ON income_recycle_bin(deletion_id);",
        "CREATE INDEX IF NOT EXISTS idx_inc_bin_deleted_at ON income_recycle_bin(deleted_at);",
        "CREATE INDEX IF NOT EXISTS idx_exp_bin_del_id ON expense_recycle_bin(deletion_id);",
        "CREATE INDEX IF NOT EXISTS idx_exp_bin_deleted_at ON expense_recycle_bin(deleted_at);",
    ]
    for idx_sql in indexes:
        cursor.execute(idx_sql)


def seed_default_types(cursor):
    """Seed baseline income and expense types only when each master table is empty."""
    now_str = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    cursor.execute("SELECT COUNT(*) as cnt FROM income_types;")
    if cursor.fetchone()['cnt'] == 0:
        for name, color in DEFAULT_INCOME_TYPES:
            cursor.execute(
                "INSERT OR IGNORE INTO income_types (name, color_hex, is_active, created_at) VALUES (?, ?, 1, ?);",
                (name, color, now_str),
            )
    cursor.execute("SELECT COUNT(*) as cnt FROM expense_types;")
    if cursor.fetchone()['cnt'] == 0:
        for name, color in DEFAULT_EXPENSE_TYPES:
            cursor.execute(
                "INSERT OR IGNORE INTO expense_types (name, color_hex, is_active, created_at) VALUES (?, ?, 1, ?);",
                (name, color, now_str),
            )


def _get_or_create_type_id(cursor, table, name, default_color='#0D9488'):
    clean = (name or '').strip()
    if not clean:
        return None
    cursor.execute(f"SELECT id FROM {table} WHERE name = ?;", (clean,))
    row = cursor.fetchone()
    if row:
        return row['id']
    now_str = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    cursor.execute(
        f"INSERT INTO {table} (name, color_hex, is_active, created_at) VALUES (?, ?, 1, ?);",
        (clean, default_color, now_str),
    )
    return cursor.lastrowid


def _table_has_column(cursor, table_name, col_name):
    cursor.execute(f"PRAGMA table_info({table_name});")
    return any(row['name'] == col_name for row in cursor.fetchall())


def _table_exists(cursor, table_name):
    cursor.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?;", (table_name,))
    return cursor.fetchone() is not None


def _migrate_legacy_schema_if_needed(conn):
    """
    Safely migrate from the legacy 8-table schema into the 12-table schema without data loss.
    Runs only if legacy table names or old columns exist.
    """
    cursor = conn.cursor()
    existing_legacy = [t for t in LEGACY_TABLES if _table_exists(cursor, t)]
    has_old_customers = _table_exists(cursor, 'customers') and _table_has_column(cursor, 'customers', 'address')
    has_old_bill_items_fk = False
    if _table_exists(cursor, 'bill_items'):
        cursor.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='bill_items';")
        bi_sql_row = cursor.fetchone()
        if bi_sql_row and bi_sql_row['sql'] and 'REFERENCES bills(' in bi_sql_row['sql']:
            has_old_bill_items_fk = True

    if not existing_legacy and not has_old_customers and not has_old_bill_items_fk:
        return

    cursor.execute("PRAGMA foreign_keys = OFF;")

    # Ensure new target tables exist cleanly before copying
    _create_v2_tables(cursor)
    seed_default_types(cursor)

    # 1. Migrate customers (strip address)
    if has_old_customers:
        cursor.execute("SELECT id, name, phone, email, created_at FROM customers ORDER BY id ASC;")
        old_custs = [dict(r) for r in cursor.fetchall()]
        cursor.execute("DROP TABLE customers;")
        cursor.execute("""
            CREATE TABLE customers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                phone TEXT,
                email TEXT,
                created_at TEXT DEFAULT (datetime('now', 'localtime'))
            );
        """)
        for c in old_custs:
            cursor.execute(
                "INSERT INTO customers (id, name, phone, email, created_at) VALUES (?, ?, ?, ?, ?);",
                (c['id'], c['name'], c['phone'], c.get('email'), c['created_at']),
            )

    # 2. Migrate settings -> admin_settings (drop default rates & app_theme) + ui_settings
    if _table_exists(cursor, 'settings'):
        cursor.execute("SELECT * FROM settings WHERE id = 1;")
        old_s = cursor.fetchone()
        cursor.execute("SELECT COUNT(*) as cnt FROM admin_settings;")
        if cursor.fetchone()['cnt'] == 0 and old_s:
            s_keys = old_s.keys()
            cursor.execute(
                """
                INSERT INTO admin_settings (
                    id, shop_name, tagline, address, phone, bill_prefix, gst_number
                ) VALUES (1, ?, ?, ?, ?, ?, ?);
                """,
                (
                    old_s['shop_name'],
                    old_s['tagline'],
                    old_s['address'],
                    old_s['phone'],
                    old_s['bill_prefix'] or 'BL',
                    old_s['gst_number'] or '',
                ),
            )

    # 3. Migrate bills -> bill (strip notes)
    if _table_exists(cursor, 'bills'):
        cursor.execute("SELECT * FROM bills ORDER BY id ASC;")
        for b in cursor.fetchall():
            b_keys = b.keys()
            cursor.execute(
                """
                INSERT OR IGNORE INTO bill (
                    id, bill_number, customer_id, customer_name, customer_phone, customer_email,
                    created_at, subtotal_paise, discount_paise, extra_charges_paise,
                    total_paise, payment_method, payment_status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    b['id'], b['bill_number'], b['customer_id'], b['customer_name'],
                    b['customer_phone'], b['customer_email'] if 'customer_email' in b_keys else None,
                    b['created_at'], b['subtotal_paise'], b['discount_paise'],
                    b['extra_charges_paise'], b['total_paise'], b['payment_method'], b['payment_status'],
                ),
            )

    # 4. Rebuild bill_items so its FK references bill(id) instead of bills(id)
    if has_old_bill_items_fk:
        cursor.execute("SELECT id, bill_id, product_code, item_name, quantity, rate_paise, line_total_paise FROM bill_items ORDER BY id ASC;")
        old_bi = [dict(r) for r in cursor.fetchall()]
        cursor.execute("DROP TABLE bill_items;")
        cursor.execute("""
            CREATE TABLE bill_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bill_id INTEGER NOT NULL REFERENCES bill(id) ON DELETE CASCADE,
                product_code TEXT,
                item_name TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                rate_paise INTEGER NOT NULL,
                line_total_paise INTEGER NOT NULL
            );
        """)
        for bi in old_bi:
            cursor.execute(
                """
                INSERT INTO bill_items (id, bill_id, product_code, item_name, quantity, rate_paise, line_total_paise)
                VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (bi['id'], bi['bill_id'], bi['product_code'], bi['item_name'], bi['quantity'], bi['rate_paise'], bi['line_total_paise']),
            )

    # 5. Migrate products -> product (link income_type_id)
    if _table_exists(cursor, 'products'):
        cursor.execute("SELECT * FROM products ORDER BY id ASC;")
        for p in cursor.fetchall():
            cat = (p['category'] or 'Services').strip()
            type_id = _get_or_create_type_id(cursor, 'income_types', cat, '#4338CA')
            cursor.execute(
                """
                INSERT OR IGNORE INTO product (id, product_code, name, price_paise, income_type_id, category, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?);
                """,
                (p['id'], p['product_code'], p['name'], p['price_paise'], type_id, cat, p['created_at']),
            )

    # 6. Migrate income_transactions -> income (link customer_id & income_type_id, preserve type name & notes text)
    if _table_exists(cursor, 'income_transactions'):
        from repositories.common import find_or_create_customer

        cursor.execute("SELECT * FROM income_transactions ORDER BY id ASC;")
        for row in cursor.fetchall():
            r_keys = row.keys()
            cust_id = row['customer_id']
            c_name = (row['customer_name'] or '').strip() if 'customer_name' in r_keys else ''
            c_phone = (row['customer_phone'] or '').strip() if 'customer_phone' in r_keys else ''
            if cust_id is None and (c_name or c_phone):
                cust_id = find_or_create_customer(cursor, c_name, c_phone)

            type_name = (row['category'] or 'Services').strip()
            type_id = _get_or_create_type_id(cursor, 'income_types', type_name, '#4338CA')

            desc = (row['description'] or '').strip()
            notes = (row['notes'] or '').strip() if 'notes' in r_keys else ''
            if notes and notes not in desc:
                desc = f"{desc} | {notes}" if desc else notes
            if not desc:
                desc = type_name

            pay_status = row['payment_status'] if 'payment_status' in r_keys and row['payment_status'] else 'Paid'
            cursor.execute(
                """
                INSERT OR IGNORE INTO income (
                    id, tx_number, created_at, customer_id, income_type_id, income_type_name,
                    description, discount_paise, amount_paise, payment_method, payment_status, bill_id
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    row['id'], row['tx_number'], row['created_at'], cust_id, type_id, type_name,
                    desc, row['discount_paise'] or 0, row['amount_paise'], row['payment_method'],
                    pay_status, row['bill_id'],
                ),
            )

    # 7. Migrate expenses -> expense (link expense_type_id)
    if _table_exists(cursor, 'expenses'):
        cursor.execute("SELECT * FROM expenses ORDER BY id ASC;")
        for e in cursor.fetchall():
            cat = (e['category'] or 'Paper').strip()
            type_id = _get_or_create_type_id(cursor, 'expense_types', cat, '#D97706')
            cursor.execute(
                """
                INSERT OR IGNORE INTO expense (
                    id, exp_number, expense_date, expense_type_id, category,
                    description, amount_paise, payment_method, payee, notes
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """,
                (
                    e['id'], e['exp_number'], e['expense_date'], type_id, cat,
                    e['description'], e['amount_paise'], e['payment_method'], e['payee'], e['notes'],
                ),
            )

    # 8. Split recycle_bin -> income_recycle_bin & expense_recycle_bin (real columns, zero JSON blob!)
    if _table_exists(cursor, 'recycle_bin'):
        from repositories.common import find_or_create_customer

        cursor.execute("SELECT * FROM recycle_bin ORDER BY id ASC;")
        for r in cursor.fetchall():
            try:
                parsed = json.loads(r['record_data_json'])
            except Exception:
                parsed = {}

            if r['record_type'] == 'income':
                cust_id = parsed.get('customer_id')
                c_name = (parsed.get('customer_name') or r['customer_or_payee'] or '').strip()
                c_phone = (parsed.get('customer_phone') or '').strip()
                if cust_id is None and (c_name and c_name.lower() != 'walk-in customer' or c_phone):
                    cust_id = find_or_create_customer(cursor, c_name, c_phone)

                type_name = (parsed.get('category') or r['category'] or 'Services').strip()
                type_id = _get_or_create_type_id(cursor, 'income_types', type_name, '#4338CA')

                desc = (parsed.get('description') or r['description'] or '').strip()
                notes = (parsed.get('notes') or '').strip()
                if notes and notes not in desc:
                    desc = f"{desc} | {notes}" if desc else notes
                if not desc:
                    desc = type_name

                cursor.execute(
                    """
                    INSERT OR IGNORE INTO income_recycle_bin (
                        deletion_id, original_income_id, deleted_at, tx_number, created_at,
                        customer_id, income_type_id, income_type_name, description,
                        discount_paise, amount_paise, payment_method, payment_status, bill_id
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        r['deletion_id'],
                        r['original_id'],
                        r['deleted_at'],
                        parsed.get('tx_number') or r['record_identifier'],
                        parsed.get('created_at') or r['original_date'],
                        cust_id,
                        type_id,
                        type_name,
                        desc,
                        parsed.get('discount_paise') or 0,
                        parsed.get('amount_paise') if parsed.get('amount_paise') is not None else r['amount_paise'],
                        parsed.get('payment_method') or r['payment_method'],
                        parsed.get('payment_status') or 'Paid',
                        parsed.get('bill_id'),
                    ),
                )
            elif r['record_type'] == 'expense':
                cat = (parsed.get('category') or r['category'] or 'Paper').strip()
                type_id = _get_or_create_type_id(cursor, 'expense_types', cat, '#D97706')
                cursor.execute(
                    """
                    INSERT OR IGNORE INTO expense_recycle_bin (
                        deletion_id, original_expense_id, deleted_at, exp_number, expense_date,
                        expense_type_id, category, description, amount_paise, payment_method, payee, notes
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        r['deletion_id'],
                        r['original_id'],
                        r['deleted_at'],
                        parsed.get('exp_number') or r['record_identifier'],
                        parsed.get('expense_date') or r['original_date'],
                        type_id,
                        cat,
                        parsed.get('description') or r['description'],
                        parsed.get('amount_paise') if parsed.get('amount_paise') is not None else r['amount_paise'],
                        parsed.get('payment_method') or r['payment_method'],
                        parsed.get('payee') or r['customer_or_payee'] or '',
                        parsed.get('notes'),
                    ),
                )

    # 9. Drop legacy tables now that all data lives in the 12 new tables
    for old_tbl in ("recycle_bin", "income_transactions", "expenses", "products", "bills", "settings"):
        cursor.execute(f"DROP TABLE IF EXISTS {old_tbl};")

    cursor.close()
    conn.commit()
    conn.execute("PRAGMA foreign_keys = ON;")


def init_db():
    """Initialize 12-table database schema, WAL journal mode, migration, indexes, and initial data."""
    os.makedirs(DB_DIR, exist_ok=True)
    with get_db() as conn:
        cursor = conn.cursor()
        # Persistent WAL mode stored in SQLite header (consume result so no cursor stays open!)
        cursor.execute("PRAGMA journal_mode = WAL;").fetchall()
        cursor.close()
        conn.commit()

        _migrate_legacy_schema_if_needed(conn)

        cursor = conn.cursor()
        _create_v2_tables(cursor)

        # Safe incremental column migration: product.is_active (Active / Hidden toggle)
        cursor.execute("PRAGMA table_info(product);")
        prod_cols = {r[1] for r in cursor.fetchall()}
        if 'is_active' not in prod_cols:
            cursor.execute("ALTER TABLE product ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1;")

        _create_indexes(cursor)

        seed_default_types(cursor)

        # Drop legacy unused columns from admin_settings if present (keeps the 7 active columns)
        _expected_admin_cols = {'id', 'shop_name', 'tagline', 'address', 'phone', 'bill_prefix', 'gst_number'}
        cursor.execute("PRAGMA table_info(admin_settings);")
        cur_admin_cols = {r[1] for r in cursor.fetchall()}
        if cur_admin_cols and cur_admin_cols != _expected_admin_cols:
            cursor.execute("SELECT * FROM admin_settings WHERE id = 1;")
            old_adm = cursor.fetchone()
            cursor.execute("DROP TABLE admin_settings;")
            cursor.execute("""
                CREATE TABLE admin_settings (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    shop_name TEXT NOT NULL DEFAULT 'Bill Pay',
                    tagline TEXT DEFAULT '',
                    address TEXT DEFAULT '',
                    phone TEXT DEFAULT '',
                    bill_prefix TEXT DEFAULT 'BL',
                    gst_number TEXT DEFAULT ''
                );
            """)
            if old_adm:
                okeys = old_adm.keys()
                cursor.execute(
                    """
                    INSERT INTO admin_settings (id, shop_name, tagline, address, phone, bill_prefix, gst_number)
                    VALUES (1, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        old_adm['shop_name'] if 'shop_name' in okeys else 'Bill Pay',
                        (old_adm['tagline'] if 'tagline' in okeys else '') or '',
                        (old_adm['address'] if 'address' in okeys else '') or '',
                        (old_adm['phone'] if 'phone' in okeys else '') or '',
                        (old_adm['bill_prefix'] if 'bill_prefix' in okeys else 'BL') or 'BL',
                        (old_adm['gst_number'] if 'gst_number' in okeys else '') or '',
                    ),
                )

        # Ensure singleton admin_settings row exists
        cursor.execute("SELECT COUNT(*) as count FROM admin_settings;")
        if cursor.fetchone()['count'] == 0:
            cursor.execute(
                """
                INSERT INTO admin_settings (
                    id, shop_name, tagline, address, phone, bill_prefix, gst_number
                ) VALUES (1, 'Bill Pay', '', '', '', 'BL', '');
                """
            )

        # Ensure singleton ui_settings row exists
        cursor.execute("SELECT COUNT(*) as count FROM ui_settings;")
        if cursor.fetchone()['count'] == 0:
            cursor.execute(
                """
                INSERT INTO ui_settings (id, font_family, text_size, text_spacing, ui_mode, accent_color, high_contrast, language)
                VALUES (1, 'default', 'md', 2, 'light', 'blue', 0, 'en');
                """
            )


def seed_products(conn):
    """Seed initial shop product and service catalog items for a fresh database."""
    products = [
        ("1", "Standard Service", 5000, "Services"),
        ("2", "Express Service", 10000, "Services"),
        ("3", "B&W Print A4", 150, "Services"),
        ("4", "Color Print A4", 1000, "Services"),
        ("5", "Spiral Binding", 6000, "Services"),
        ("6", "A4 Lamination Pouch", 2500, "Product Sales"),
        ("7", "Executive File Folder", 5000, "Product Sales"),
        ("8", "Passport Photo Pack", 8000, "Services"),
    ]
    cursor = conn.cursor()
    for code, name, price, cat in products:
        type_id = _get_or_create_type_id(cursor, 'income_types', cat, '#4338CA')
        cursor.execute(
            """
            INSERT OR IGNORE INTO product (product_code, name, price_paise, income_type_id, category)
            VALUES (?, ?, ?, ?, ?);
            """,
            (code, name, price, type_id, cat),
        )


def seed_initial_data(conn):
    """Seed realistic initial data on a fresh empty database."""
    now = datetime.datetime.now()
    today_str = now.strftime('%Y-%m-%d')
    year_str = now.strftime('%Y')

    seed_bills = [
        {
            "num": f"BL-{year_str}-1082",
            "date": f"{today_str} 10:14",
            "cust_name": "Ramesh Chandra",
            "cust_phone": "+91 98765 43210",
            "items": [{"name": "B&W Print A4", "qty": 160, "rate": 150, "total": 24000}],
            "subtotal": 24000, "disc": 0, "extra": 0, "total": 24000,
            "pay": "UPI", "cat": "Services", "desc": "B&W Print A4 (160 pages)",
        },
        {
            "num": f"BL-{year_str}-1081",
            "date": f"{today_str} 09:45",
            "cust_name": "Priya Sharma",
            "cust_phone": "+91 98123 45678",
            "items": [
                {"name": "Color Print A4", "qty": 30, "rate": 1000, "total": 30000},
                {"name": "Spiral Binding", "qty": 2, "rate": 7500, "total": 15000},
            ],
            "subtotal": 45000, "disc": 0, "extra": 0, "total": 45000,
            "pay": "Cash", "cat": "Combo Services", "desc": "Color Print A4 & Spiral Binding combo",
        },
    ]

    cursor = conn.cursor()
    tx_idx = 1042
    for b in seed_bills:
        cursor.execute("SELECT id FROM customers WHERE name = ? AND phone = ?;", (b["cust_name"], b["cust_phone"]))
        cust_row = cursor.fetchone()
        if cust_row:
            cust_id = cust_row['id']
        else:
            cursor.execute("INSERT INTO customers (name, phone) VALUES (?, ?);", (b["cust_name"], b["cust_phone"]))
            cust_id = cursor.lastrowid

        cursor.execute(
            """
            INSERT INTO bill (
                bill_number, customer_id, customer_name, customer_phone, created_at,
                subtotal_paise, discount_paise, extra_charges_paise, total_paise,
                payment_method, payment_status
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PAID');
            """,
            (b["num"], cust_id, b["cust_name"], b["cust_phone"], b["date"], b["subtotal"], b["disc"], b["extra"], b["total"], b["pay"]),
        )
        bill_id = cursor.lastrowid

        for it in b["items"]:
            cursor.execute(
                """
                INSERT INTO bill_items (bill_id, item_name, quantity, rate_paise, line_total_paise)
                VALUES (?, ?, ?, ?, ?);
                """,
                (bill_id, it["name"], it["qty"], it["rate"], it["total"]),
            )

        type_id = _get_or_create_type_id(cursor, 'income_types', b["cat"], '#4338CA')
        cursor.execute(
            """
            INSERT INTO income (
                tx_number, created_at, customer_id, income_type_id, income_type_name,
                description, discount_paise, amount_paise, payment_method, payment_status, bill_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'Paid', ?);
            """,
            (f"TX-{tx_idx}", b["date"], cust_id, type_id, b["cat"], b["desc"], 0, b["total"], b["pay"], bill_id),
        )
        tx_idx -= 1

    seed_expenses = [
        {"exp": "EXP-088", "days_ago": 3, "time": "16:30", "cat": "Paper", "desc": "JK Copier A4 Paper (5 boxes)", "amt": 420000, "pay": "UPI", "payee": "Sri Balaji Paper Mart"},
        {"exp": "EXP-087", "days_ago": 7, "time": "14:15", "cat": "Toner / Ink", "desc": "High Yield Black Toner Cartridge", "amt": 380000, "pay": "Bank IMPS", "payee": "PrintTech Solutions"},
    ]
    for e in seed_expenses:
        exp_date = (now - datetime.timedelta(days=e["days_ago"])).strftime('%Y-%m-%d') + f" {e['time']}"
        type_id = _get_or_create_type_id(cursor, 'expense_types', e["cat"], '#D97706')
        cursor.execute(
            """
            INSERT INTO expense (
                exp_number, expense_date, expense_type_id, category,
                description, amount_paise, payment_method, payee
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (e["exp"], exp_date, type_id, e["cat"], e["desc"], e["amt"], e["pay"], e["payee"]),
        )


if __name__ == '__main__':
    print("Initializing Bill Pay SQLite database...")
    init_db()
    print(f"Database ready at: {DB_PATH}")
