"""Seed multi-year sample rows into the normalized 12-table schema (income, customers, income_types)."""

import os
import random
import sys

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from repositories import get_db, find_or_create_customer  # noqa: E402
from repositories.database import init_db  # noqa: E402
from services.master_service import resolve_type_ref  # noqa: E402


def seed_years():
    init_db()
    sample_items = [
        ("Xerox Services", "B&W Xerox A4 (50 copies)", 7500),
        ("Xerox Services", "Engineering Drawing Color Prints", 12500),
        ("Xerox Services", "Spiral Binding with OHP Sheets (3 sets)", 18000),
        ("Xerox Services", "Legal Document Duplex Copies (40 pages)", 8000),
        ("Xerox Services", "A4 High Speed Duplex Booklet Printing", 35000),
        ("Product Sales", "A4 Thermal Lamination Pouches (Pack)", 5000),
        ("Product Sales", "Executive Project File Folders", 20000),
        ("Xerox Services", "Passport Size Photos (8 copies sheet)", 16000),
        ("Xerox Services", "Project Thesis Binding & Golden Emboss", 24000),
        ("Product Sales", "Stationery Kit (Stapler, Pins, Tape)", 15000),
        ("Xerox Services", "Color Brochure Glossy Prints", 18000),
        ("Xerox Services", "Syllabus Notes Spiral Binding", 22000),
        ("Product Sales", "Glossy Photo Paper Ream (50 sheets)", 45000),
    ]
    customers = [
        "Suresh Kumar", "Kavita Reddy", "Deepa Verma", "Srikanth G",
        "Manoj Tiwari", "Pooja Hegde", "City College Dept", "Alok Gupta",
        "Divya M", "Global Enterprises", "Mahesh Iyer", "Harish K",
    ]
    pay_methods = ["Cash", "UPI", "Card"]

    with get_db() as conn:
        cur = conn.cursor()
        cur.execute("SELECT COUNT(*) as cnt FROM income WHERE created_at >= '2025-01-01' AND created_at <= '2025-12-31 23:59:59';")
        c2025 = cur.fetchone()['cnt']
        cur.execute("SELECT COUNT(*) as cnt FROM income WHERE created_at >= '2024-01-01' AND created_at <= '2024-12-31 23:59:59';")
        c2024 = cur.fetchone()['cnt']

        tx_counter = 2000
        inserted = 0
        for year, existing_count, day_rule in ((2024, c2024, lambda m: [5, 12, 19, 26] if m % 2 == 0 else [8, 15, 22]), (2025, c2025, lambda m: [3, 10, 17, 24])):
            if existing_count > 1:
                continue
            for month in range(1, 13):
                for day in day_rule(month):
                    cat, desc, amt = random.choice(sample_items)
                    cust_id = find_or_create_customer(cur, random.choice(customers))
                    type_id, type_name = resolve_type_ref(cur, 'income', type_name=cat, default_name='Xerox Services')
                    dt_str = f"{year}-{month:02d}-{day:02d} {random.randint(9, 19):02d}:{random.randint(10, 55):02d}"
                    tx_code = f"TX-{tx_counter}"
                    tx_counter += 1
                    cur.execute(
                        """
                        INSERT OR IGNORE INTO income (
                            tx_number, created_at, customer_id, income_type_id, income_type_name,
                            description, discount_paise, amount_paise, payment_method, payment_status
                        ) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'Paid');
                        """,
                        (tx_code, dt_str, cust_id, type_id, type_name, desc, amt, random.choice(pay_methods)),
                    )
                    inserted += cur.rowcount

        print(f"Successfully inserted {inserted} multi-year sample rows.")
        cur.execute("SELECT substr(created_at, 1, 4) as yr, COUNT(*) as cnt FROM income GROUP BY yr ORDER BY yr DESC;")
        print("New counts by year:", [(r['yr'], r['cnt']) for r in cur.fetchall()])


if __name__ == '__main__':
    seed_years()
