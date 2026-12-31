"""
Comprehensive automated verification suite for Sri Sakthi Xerox Management System.

Validates:
1. SQLite PRAGMAs (WAL mode, foreign_keys, busy_timeout) and index utilization.
2. All Flask Blueprint API routes: Income CRUD, Expense CRUD, Products CRUD & lookup fix,
   Billing create -> PNG image -> Image-to-PDF -> Mock SMTP Email, .env mail config,
   Recycle Bin restore/delete/empty, Analysis, Spool Activity, and CSV Export.
3. Non-destructive restore of live SQLite database and .env after tests finish.
4. End-to-end headless Chromium browser verification (if Chromium + Node are available).
"""

import json
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request
from unittest.mock import MagicMock, patch
from werkzeug.serving import make_server

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from config import DB_PATH, ENV_PATH  # noqa: E402
from repositories.database import get_db, init_db  # noqa: E402
from app import app  # noqa: E402


class StateBackup:
    """Safely back up and restore data/xerox_shop.db (including WAL/SHM) and .env."""

    def __init__(self):
        self.tmp_dir = tempfile.mkdtemp(prefix='xerox_test_backup_')
        self.db_files = [DB_PATH, f"{DB_PATH}-wal", f"{DB_PATH}-shm"]
        self.env_existed = os.path.exists(ENV_PATH)

    def __enter__(self):
        self.prev_auto_sync = os.environ.get('BILLPAY_DISABLE_AUTO_SYNC')
        os.environ['BILLPAY_DISABLE_AUTO_SYNC'] = '1'
        for p in self.db_files:
            if os.path.exists(p):
                shutil.copy2(p, os.path.join(self.tmp_dir, os.path.basename(p)))
        if self.env_existed:
            shutil.copy2(ENV_PATH, os.path.join(self.tmp_dir, '.env'))
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if self.prev_auto_sync is None:
            os.environ.pop('BILLPAY_DISABLE_AUTO_SYNC', None)
        else:
            os.environ['BILLPAY_DISABLE_AUTO_SYNC'] = self.prev_auto_sync
        for p in self.db_files:
            if os.path.exists(p):
                os.remove(p)
            backup = os.path.join(self.tmp_dir, os.path.basename(p))
            if os.path.exists(backup):
                shutil.copy2(backup, p)

        env_backup = os.path.join(self.tmp_dir, '.env')
        if self.env_existed and os.path.exists(env_backup):
            shutil.copy2(env_backup, ENV_PATH)
        elif not self.env_existed and os.path.exists(ENV_PATH):
            os.remove(ENV_PATH)

        shutil.rmtree(self.tmp_dir, ignore_errors=True)


class BackendArchitectureTestCase(unittest.TestCase):
    """Test DB structure, pragmas, indexes, and all Flask API blueprints."""

    @classmethod
    def setUpClass(cls):
        cls._backup = StateBackup()
        cls._backup.__enter__()
        init_db()
        cls.client = app.test_client()

    @classmethod
    def tearDownClass(cls):
        cls._backup.__exit__(None, None, None)

    def test_01_sqlite_pragmas_and_indexes(self):
        with get_db() as conn:
            cur = conn.cursor()
            cur.execute("PRAGMA journal_mode;")
            self.assertEqual(cur.fetchone()[0].lower(), 'wal')
            cur.execute("PRAGMA foreign_keys;")
            self.assertEqual(cur.fetchone()[0], 1)
            cur.execute("PRAGMA busy_timeout;")
            self.assertGreaterEqual(cur.fetchone()[0], 5000)

            cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%';")
            tables = {row[0] for row in cur.fetchall()}
            expected_tables = {
                'income_types',
                'expense_types',
                'customers',
                'bill',
                'bill_items',
                'product',
                'income',
                'expense',
                'income_recycle_bin',
                'expense_recycle_bin',
                'ui_settings',
                'admin_settings',
            }
            self.assertEqual(tables, expected_tables)

            def table_cols(t):
                cur.execute(f"PRAGMA table_info({t});")
                return {r[1] for r in cur.fetchall()}

            self.assertFalse(table_cols('income') & {'customer_name', 'customer_phone', 'quantity', 'unit_rate_paise', 'notes'})
            self.assertNotIn('address', table_cols('customers'))
            self.assertNotIn('notes', table_cols('bill'))
            self.assertFalse(table_cols('admin_settings') & {'default_xerox_rate_paise', 'default_binding_rate_paise', 'app_theme'})
            self.assertNotIn('record_data_json', table_cols('income_recycle_bin'))
            self.assertNotIn('record_data_json', table_cols('expense_recycle_bin'))
            self.assertNotIn('sort_order', table_cols('income_types'))
            self.assertNotIn('sort_order', table_cols('expense_types'))

            cur.execute("SELECT name FROM sqlite_master WHERE type = 'index';")
            indexes = {row[0] for row in cur.fetchall()}
            expected_indexes = {
                'idx_income_created_at',
                'idx_income_type_id',
                'idx_income_type_name',
                'idx_income_type_created',
                'idx_income_pay_status',
                'idx_income_customer_id',
                'idx_income_bill_id',
                'idx_expense_date',
                'idx_expense_type_id',
                'idx_expense_category',
                'idx_bill_customer_id',
                'idx_bill_items_bill_id',
                'idx_customers_email',
                'idx_customers_phone',
                'idx_product_code',
                'idx_inc_bin_deleted_at',
                'idx_exp_bin_deleted_at',
            }
            self.assertTrue(expected_indexes.issubset(indexes), f"Missing indexes: {expected_indexes - indexes}")

            # Verify query plan uses range index for spool activity instead of full table scan
            cur.execute(
                "EXPLAIN QUERY PLAN SELECT created_at, amount_paise FROM income "
                "WHERE created_at >= '2026-01-01 00:00' AND created_at <= '2026-12-31 23:59';"
            )
            plan_text = ' '.join(str(r[3]) for r in cur.fetchall())
            self.assertIn('INDEX', plan_text.upper(), f"Expected index scan in plan: {plan_text}")

    def test_02_root_and_error_handlers(self):
        resp = self.client.get('/')
        self.assertEqual(resp.status_code, 200)
        html = resp.get_data(as_text=True)
        self.assertIn('id="page-income"', html)
        self.assertIn('id="pt-tab-panel-products"', html)
        self.assertIn('id="pt-tab-panel-types"', html)
        self.assertIn('id="page-settings"', html)
        self.assertIn('static/js/modules/ui.js', html)
        self.assertIn('static/js/modules/master.js', html)

        not_found = self.client.get('/api/does-not-exist')
        self.assertEqual(not_found.status_code, 404)
        self.assertIn('error', not_found.get_json())

    def test_03_product_crud_and_lookup_fix(self):
        code = f"TST{int(time.time()) % 100000}"
        create_resp = self.client.post('/api/products', json={
            'product_code': code,
            'name': 'Test Spiral Folder',
            'price': 45.50,
            'category': 'Product Sales',
        })
        self.assertEqual(create_resp.status_code, 201)
        prod = create_resp.get_json()
        prod_id = prod['id']

        # Verify the fixed /api/products/lookup endpoint returns 200 JSON (previously fell off function!)
        lookup_ok = self.client.get(f'/api/products/lookup?code={code.lower()}')
        self.assertEqual(lookup_ok.status_code, 200)
        self.assertEqual(lookup_ok.get_json()['product_code'], code)
        self.assertEqual(lookup_ok.get_json()['price'], 45.50)

        lookup_miss = self.client.get('/api/products/lookup?code=NONEXISTENT_999')
        self.assertEqual(lookup_miss.status_code, 404)

        upd = self.client.put(f'/api/products/{prod_id}', json={
            'product_code': code,
            'name': 'Updated Spiral Folder',
            'price': 55.00,
            'category': 'Product Sales',
        })
        self.assertEqual(upd.status_code, 200)

        del_resp = self.client.delete(f'/api/products/{prod_id}')
        self.assertEqual(del_resp.status_code, 200)

        # Verify auto-generated numeric Product ID (no PRD- prefix) & is_active toggle
        next_resp = self.client.get('/api/products/next-id')
        self.assertEqual(next_resp.status_code, 200)
        next_code = next_resp.get_json()['next_product_code']
        self.assertTrue(next_code.isdigit(), f"Expected numeric auto Product ID, got {next_code}")

        auto_resp = self.client.post('/api/products', json={
            'name': 'Auto ID Test Item',
            'price': 12.0,
            'category': 'Product Sales',
        })
        self.assertEqual(auto_resp.status_code, 201)
        auto_prod = auto_resp.get_json()
        self.assertEqual(auto_prod['product_code'], next_code)
        self.assertTrue(auto_prod['is_active'])

        toggle_off = self.client.put(f"/api/products/{auto_prod['id']}", json={'is_active': False})
        self.assertEqual(toggle_off.status_code, 200)
        self.assertFalse(toggle_off.get_json()['product']['is_active'])

        active_ids = {p['id'] for p in self.client.get('/api/products?active_only=1').get_json()}
        self.assertNotIn(auto_prod['id'], active_ids)

        self.assertEqual(self.client.delete(f"/api/products/{auto_prod['id']}").status_code, 200)

    def test_04_master_types_crud_and_snapshot_safety(self):
        # Create custom income type -> create income -> delete type -> snapshot name stays intact!
        it_resp = self.client.post('/api/master/income-types', json={
            'name': 'Lamination Test',
            'color_hex': '#10b981',
            'is_active': True,
        })
        self.assertEqual(it_resp.status_code, 201)
        it_obj = it_resp.get_json()
        it_id = it_obj['id']
        self.assertEqual(it_obj['color_hex'], '#10B981')

        dup_resp = self.client.post('/api/master/income-types', json={'name': 'lamination test'})
        self.assertEqual(dup_resp.status_code, 400)

        inc_resp = self.client.post('/api/income', json={
            'customer_name': 'Master Type Tester',
            'customer_phone': '9000099999',
            'description': 'A4 Lamination Job',
            'income_type_id': it_id,
            'amount': 60.0,
            'payment_method': 'Cash',
            'payment_status': 'Paid',
        })
        self.assertEqual(inc_resp.status_code, 201)
        inc_id = inc_resp.get_json()['id']

        del_type = self.client.delete(f'/api/master/income-types/{it_id}')
        self.assertEqual(del_type.status_code, 200)

        inc_after = self.client.get(f'/api/income/{inc_id}').get_json()
        self.assertIsNone(inc_after['income_type_id'])
        self.assertEqual(inc_after['income_type_name'], 'Lamination Test')

        # Expense type CRUD
        et_resp = self.client.post('/api/master/expense-types', json={
            'name': 'Internet Test',
            'color_hex': '#0ea5e9',
        })
        self.assertEqual(et_resp.status_code, 201)
        et_id = et_resp.get_json()['id']

        et_upd = self.client.put(f'/api/master/expense-types/{et_id}', json={
            'name': 'Fiber Bill Test',
            'is_active': False,
        })
        self.assertEqual(et_upd.status_code, 200)
        self.assertFalse(et_upd.get_json()['is_active'])

        et_del = self.client.delete(f'/api/master/expense-types/{et_id}')
        self.assertEqual(et_del.status_code, 200)

    def test_05_income_expense_and_separate_recycle_bins(self):
        # Create income -> update -> delete (income_recycle_bin) -> inspect native columns -> restore
        inc_resp = self.client.post('/api/income', json={
            'customer_name': 'Suite Test Customer',
            'customer_phone': '9000012345',
            'description': 'Architecture Test Print',
            'income_type_name': 'Xerox Services',
            'amount': 25.0,
            'discount': 5.0,
            'payment_method': 'UPI',
            'payment_status': 'Paid',
        })
        self.assertEqual(inc_resp.status_code, 201)
        inc_id = inc_resp.get_json()['id']

        # Invalid page parameter should not crash with 500
        bad_page = self.client.get('/api/income?page=abc&per_page=10')
        self.assertEqual(bad_page.status_code, 200)

        upd_resp = self.client.put(f'/api/income/{inc_id}', json={
            'payment_status': 'Not Paid',
            'description': 'Architecture Test Print - Pending',
        })
        self.assertEqual(upd_resp.status_code, 200)
        self.assertEqual(upd_resp.get_json()['payment_status'], 'Not Paid')

        del_resp = self.client.delete(f'/api/income/{inc_id}')
        self.assertEqual(del_resp.status_code, 200)

        rec_list = self.client.get('/api/recycle-bin?type=income&search=Architecture+Test+Print')
        self.assertEqual(rec_list.status_code, 200)
        rec_items = rec_list.get_json()['items']
        self.assertTrue(len(rec_items) >= 1)
        rec_id = rec_items[0]['id']

        rec_detail = self.client.get(f'/api/recycle-bin/{rec_id}?type=income').get_json()
        self.assertNotIn('record_data_json', rec_detail)
        self.assertEqual(rec_detail['category'], 'Xerox Services')
        self.assertEqual(rec_detail['record_data']['income_type_name'], 'Xerox Services')

        restored = self.client.post(f'/api/recycle-bin/{rec_id}/restore?type=income')
        self.assertEqual(restored.status_code, 200)

        # Expense CRUD -> soft delete to expense_recycle_bin -> restore -> permanent delete
        exp_resp = self.client.post('/api/expenses', json={
            'description': 'Test Paper Ream Bundle',
            'category': 'Paper',
            'amount': 320.0,
            'payment_method': 'Cash',
            'payee': 'Test Supplier',
        })
        self.assertEqual(exp_resp.status_code, 201)
        exp_id = exp_resp.get_json()['id']

        exp_get = self.client.get(f'/api/expenses/{exp_id}')
        self.assertEqual(exp_get.status_code, 200)
        self.assertEqual(exp_get.get_json()['amount'], 320.0)

        exp_del = self.client.delete(f'/api/expenses/{exp_id}')
        self.assertEqual(exp_del.status_code, 200)

        exp_rec = self.client.get('/api/recycle-bin?type=expense&search=Test+Paper+Ream+Bundle').get_json()['items']
        self.assertTrue(len(exp_rec) >= 1)
        exp_rec_id = exp_rec[0]['id']
        exp_perm = self.client.delete(f'/api/recycle-bin/{exp_rec_id}?type=expense')
        self.assertEqual(exp_perm.status_code, 200)

    def test_06_billing_image_pdf_env_and_smtp_flow(self):
        # 1. Save mail settings to .env via POST /api/settings/mail
        mail_save = self.client.post('/api/settings/mail', json={
            'mail_email': 'shoptest@example.com',
            'mail_password': 'test_app_password_1234',
            'smtp_host': 'smtp.gmail.com',
            'smtp_port': 587,
        })
        self.assertEqual(mail_save.status_code, 200)
        mail_get = self.client.get('/api/settings/mail').get_json()
        self.assertEqual(mail_get['mail_email'], 'shoptest@example.com')
        self.assertTrue(mail_get['has_password'])
        self.assertNotIn('mail_password', mail_get)  # Password must never be exposed in GET

        admin_meta = self.client.get('/api/settings').get_json()
        self.assertNotIn('mail_email', admin_meta)
        self.assertNotIn('smtp_host', admin_meta)
        self.assertNotIn('smtp_port', admin_meta)
        self.assertNotIn('mail_password', admin_meta)

        # 2. Create Bill -> Render Image PNG -> Convert Image to PDF -> Mock SMTP Send
        bill_resp = self.client.post('/api/bills', json={
            'customer_name': 'PDF Mail Tester',
            'customer_phone': '9888877777',
            'customer_email': 'buyer@example.com',
            'payment_method': 'UPI',
            'payment_status': 'PAID',
            'items': [
                {'product_id': 'XR001', 'name': 'B&W Xerox A4', 'qty': 20, 'rate': 2.0},
                {'product_id': 'BN001', 'name': 'Spiral Binding', 'qty': 1, 'rate': 60.0},
            ],
        })
        self.assertEqual(bill_resp.status_code, 201)
        bill_id = bill_resp.get_json()['bill_id']

        img_resp = self.client.post(f'/api/bills/{bill_id}/image', json={})
        self.assertEqual(img_resp.status_code, 200)
        self.assertEqual(img_resp.mimetype, 'image/png')
        self.assertTrue(img_resp.data.startswith(b'\x89PNG'))

        pdf_resp = self.client.post(f'/api/bills/{bill_id}/pdf', json={})
        self.assertEqual(pdf_resp.status_code, 200)
        self.assertEqual(pdf_resp.mimetype, 'application/pdf')
        self.assertTrue(pdf_resp.data.startswith(b'%PDF'))

        mock_smtp_instance = MagicMock()
        mock_smtp_instance.has_extn.return_value = True
        with patch('services.bill_export_service.smtplib.SMTP') as mock_smtp_cls, \
             patch('services.google_service.is_google_connected', return_value=False):
            mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance
            email_resp = self.client.post(f'/api/bills/{bill_id}/send-email', json={
                'recipient_email': 'customer@example.com',
            })
            self.assertEqual(email_resp.status_code, 200)
            payload = email_resp.get_json()
            self.assertEqual(payload['sent_to'], 'customer@example.com')
            self.assertTrue(payload['filename'].endswith('.pdf'))
            mock_smtp_instance.login.assert_called_once_with('shoptest@example.com', 'test_app_password_1234')
            mock_smtp_instance.send_message.assert_called_once()

        # 3. Soft-delete billed income and confirm linked bill & items remain viewable live
        inc_items = self.client.get('/api/income?search=PDF+Mail+Tester').get_json()['items']
        self.assertTrue(len(inc_items) >= 1)
        billed_inc_id = inc_items[0]['id']
        self.assertEqual(self.client.delete(f'/api/income/{billed_inc_id}').status_code, 200)
        rec_items = self.client.get('/api/recycle-bin?type=income&search=PDF+Mail+Tester').get_json()['items']
        self.assertTrue(len(rec_items) >= 1)
        rec_detail = self.client.get(f"/api/recycle-bin/{rec_items[0]['id']}?type=income").get_json()
        bill_details = rec_detail.get('record_data', {}).get('bill_details')
        self.assertIsNotNone(bill_details)
        self.assertEqual(len(bill_details['items']), 2)

    def test_07_analysis_spool_settings_ui_and_csv(self):
        ana = self.client.get('/api/analysis?preset=month&trajectory_mode=weekly')
        self.assertEqual(ana.status_code, 200)
        ana_json = ana.get_json()
        for key in ('kpis', 'trajectory', 'stream_yield', 'spending_breakdown', 'velocity', 'spool_activity'):
            self.assertIn(key, ana_json)

        spool = self.client.get('/api/spool/activity?year=2026')
        self.assertEqual(spool.status_code, 200)
        spool_json = spool.get_json()
        self.assertIn('summary', spool_json)
        self.assertIn('heatmap_data', spool_json)

        csv_resp = self.client.get('/api/export/csv')
        self.assertEqual(csv_resp.status_code, 200)
        self.assertIn('text/csv', csv_resp.mimetype)

        # Admin settings (7 clean columns only — legacy fields removed)
        shop_set = self.client.get('/api/settings')
        self.assertEqual(shop_set.status_code, 200)
        shop_json = shop_set.get_json()
        for keep in ('shop_name', 'tagline', 'address', 'phone', 'bill_prefix', 'gst_number'):
            self.assertIn(keep, shop_json)
        for drop in ('tax_invoiced', 'printer_model', 'terminal_id', 'mail_email', 'smtp_host', 'smtp_port', 'default_xerox_rate', 'default_binding_rate'):
            self.assertNotIn(drop, shop_json)

        upd_shop = self.client.post('/api/settings', json={
            'tagline': 'Clean Test Tagline',
            'gst_number': '33ABCDE1234F1Z5',
        })
        self.assertEqual(upd_shop.status_code, 200)
        self.assertEqual(upd_shop.get_json()['settings']['tagline'], 'Clean Test Tagline')
        self.assertEqual(upd_shop.get_json()['settings']['gst_number'], '33ABCDE1234F1Z5')

        # UI settings persistence + validation clamping
        ui_upd = self.client.put('/api/settings/ui', json={
            'font_family': 'lato',
            'text_size': 'lg',
            'text_spacing': 99,
            'ui_mode': 'dark',
            'accent_color': 'emerald',
            'high_contrast': True,
            'language': 'ta',
        })
        self.assertEqual(ui_upd.status_code, 200)
        ui_get = self.client.get('/api/settings/ui').get_json()
        self.assertEqual(ui_get['font_family'], 'lato')
        self.assertEqual(ui_get['text_size'], 'lg')
        self.assertEqual(ui_get['text_spacing'], 7)
        self.assertEqual(ui_get['ui_mode'], 'dark')
        self.assertEqual(ui_get['accent_color'], 'emerald')
        self.assertTrue(ui_get['high_contrast'])
        self.assertEqual(ui_get['language'], 'ta')

    def test_08_option_a_bill_lock_cancel_and_big_total_png(self):
        # 1. Create a bill with a long unspaced name & huge amount
        bill_resp = self.client.post('/api/bills', json={
            'customer_name': 'Big Total Audit Tester',
            'customer_phone': '9000011122',
            'payment_method': 'UPI',
            'items': [
                {'product_id': 'PRD-101', 'name': 'superlongunspacedproductnameforwrappingcheck1234567890', 'qty': 10, 'rate': 10000000.0},
            ],
        })
        self.assertEqual(bill_resp.status_code, 201)
        bill_id = bill_resp.get_json()['bill_id']
        orig_total = bill_resp.get_json()['total']
        self.assertEqual(orig_total, 100000000.0)

        inc_items = self.client.get('/api/income?search=Big+Total+Audit+Tester').get_json()['items']
        self.assertTrue(len(inc_items) >= 1)
        inc_id = inc_items[0]['id']

        # 2. Option A lock: tampering amount/description on billed row must be ignored; method/status must sync
        upd = self.client.put(f'/api/income/{inc_id}', json={
            'amount': 1.0,
            'description': 'Tampered',
            'payment_method': 'Cash',
            'payment_status': 'Not Paid',
        })
        self.assertEqual(upd.status_code, 200)
        upd_json = upd.get_json()
        self.assertTrue(upd_json['bill_locked'])
        self.assertEqual(upd_json['amount'], orig_total)
        self.assertEqual(upd_json['payment_status'], 'Not Paid')

        bill_after = self.client.get(f'/api/bills/{bill_id}').get_json()
        self.assertEqual(bill_after['total'], orig_total)
        self.assertEqual(bill_after['payment_method'], 'Cash')
        self.assertEqual(bill_after['payment_status'], 'NOT PAID')

        # 3. Render huge unpaid bill to PNG cleanly
        png_resp = self.client.post(f'/api/bills/{bill_id}/image', json={})
        self.assertEqual(png_resp.status_code, 200)
        self.assertTrue(png_resp.data.startswith(b'\x89PNG'))

        # 4. Cancel bill -> linked income becomes Cancelled, excluded from summary, cannot be edited again
        before_sum = self.client.get('/api/summary/today').get_json()['today_income']
        cancel_resp = self.client.post(f'/api/bills/{bill_id}/cancel')
        self.assertEqual(cancel_resp.status_code, 200)
        self.assertEqual(self.client.get(f'/api/bills/{bill_id}').get_json()['payment_status'], 'CANCELLED')
        self.assertEqual(self.client.get(f'/api/income/{inc_id}').get_json()['payment_status'], 'Cancelled')
        after_sum = self.client.get('/api/summary/today').get_json()['today_income']
        self.assertLess(after_sum, before_sum)

        blocked = self.client.put(f'/api/income/{inc_id}', json={'payment_status': 'Paid'})
        self.assertEqual(blocked.status_code, 400)

        dup_cancel = self.client.post(f'/api/bills/{bill_id}/cancel')
        self.assertEqual(dup_cancel.status_code, 400)


def _free_port():
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


def run_browser_e2e_checks():
    """Run real Chromium headless CDP verification across UI pages, dark mode, charts, and modals."""
    if not (os.path.exists('/usr/bin/chromium') and shutil.which('node')):
        print("Skipping Chromium E2E checks (chromium or node not installed).")
        return

    port = _free_port()
    cdp_port = _free_port()
    server = make_server('127.0.0.1', port, app, threaded=True)
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    chrome_home = tempfile.mkdtemp(prefix='chrome_e2e_home_')
    env = os.environ.copy()
    env['HOME'] = chrome_home
    env['XDG_CONFIG_HOME'] = chrome_home
    env['XDG_CACHE_HOME'] = chrome_home

    chrome_proc = subprocess.Popen(
        [
            '/usr/bin/chromium',
            '--headless',
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            f'--remote-debugging-port={cdp_port}',
            f'--user-data-dir={chrome_home}/profile',
            'about:blank',
        ],
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        env=env,
    )

    try:
        # Wait for CDP endpoint without proxy
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        ws_url = None
        for _ in range(40):
            try:
                with opener.open(f'http://127.0.0.1:{cdp_port}/json', timeout=1) as resp:
                    targets = json.loads(resp.read().decode('utf-8'))
                    for t in targets:
                        if t.get('type') == 'page' and t.get('webSocketDebuggerUrl'):
                            ws_url = t['webSocketDebuggerUrl']
                            break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.25)

        if not ws_url:
            raise RuntimeError("Chromium CDP failed to expose WebSocket target")

        node_script = r"""
const wsUrl = process.argv[1];
const appUrl = process.argv[2];
const shotDir = process.argv[3] || '';
const fs = require('fs');
const path = require('path');

async function run() {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let msgId = 0;
  const pending = new Map();
  const consoleErrors = [];
  const pageExceptions = [];

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(msg.params.args.map(a => a.value || a.description || '').join(' '));
    } else if (msg.method === 'Runtime.exceptionThrown') {
      pageExceptions.push(msg.params.exceptionDetails.text);
    }
  };

  function cdp(method, params = {}) {
    const id = ++msgId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function saveShot(name) {
    if (!shotDir) return;
    fs.mkdirSync(shotDir, { recursive: true });
    const res = await cdp('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(shotDir, name), Buffer.from(res.data, 'base64'));
  }

  async function evalJs(expr) {
    const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error('Eval error: ' + JSON.stringify(r.exceptionDetails));
    }
    return r.result ? r.result.value : undefined;
  }

  await cdp('Page.enable');
  await cdp('Runtime.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

  await cdp('Page.navigate', { url: appUrl });
  await new Promise(r => setTimeout(r, 1400));

  // Reset UI preferences cleanly before visual checks in case previous test mutated DB
  await evalJs(`(async () => {
    await fetch('/api/settings/ui', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ font_family: 'default', text_size: 'md', text_spacing: 2, ui_mode: 'light', accent_color: 'blue', high_contrast: false, language: 'en' })
    });
    await loadUiSettingsFromServer();
  })()`);
  await new Promise(r => setTimeout(r, 250));

  // 1. Check top nav holds 5 core items (Master Types merged into Products & Types, no Settings), bottom holds Settings & Admin
  const navResults = await evalJs(`(async () => {
    const topButtons = Array.from(document.querySelectorAll('#nav-container > button')).map(b => b.id);
    const expectedTop = ['nav-income', 'nav-spending', 'nav-analysis', 'nav-products', 'nav-recycle'];
    const hasExpectedTop = topButtons.length === 5 && expectedTop.every(id => topButtons.includes(id)) && !topButtons.includes('nav-settings') && !topButtons.includes('nav-master');
    const noScaleLabel = !document.getElementById('header-font-scale-label');

    // Click top bar gear button -> navigates to settings (without shop/mail forms)
    document.getElementById('header-settings-btn').click();
    await new Promise(r => setTimeout(r, 250));
    const settingsOnlyUi = !document.getElementById('page-settings').classList.contains('hidden')
      && !document.getElementById('page-settings').querySelector('#page-set-mail-email');

    // Click bottom My Shop card -> navigates to admin (shop details + Google backup; no removed legacy fields)
    document.getElementById('nav-admin').click();
    await new Promise(r => setTimeout(r, 350));
    const adminPage = document.getElementById('page-admin');
    const adminHasConfig = !adminPage.classList.contains('hidden')
      && !!adminPage.querySelector('#btn-google-login')
      && !!adminPage.querySelector('#page-set-shop-name')
      && !adminPage.querySelector('#page-set-printer-model')
      && !adminPage.querySelector('#page-set-terminal-id')
      && !adminPage.querySelector('#page-set-mail-email')
      && !adminPage.querySelector('#page-set-xerox-rate')
      && !adminPage.querySelector('#page-set-binding-rate');

    const pages = ['income', 'spending', 'analysis', 'products', 'settings', 'admin', 'recycle'];
    const shown = {};
    for (const p of pages) {
      showPage(p);
      await new Promise(r => setTimeout(r, 300));
      const el = document.getElementById('page-' + p);
      shown[p] = !!el && !el.classList.contains('hidden');
    }
    // Check legacy showPage('master') redirects to Products & Types -> Tab 2
    showPage('master');
    await new Promise(r => setTimeout(r, 250));
    shown.master = !document.getElementById('page-products').classList.contains('hidden')
      && !document.getElementById('pt-tab-panel-types').classList.contains('hidden');

    // Check Master Types tables & dynamic form/filter population
    const incRows = document.querySelectorAll('#master-income-tbody tr').length;
    const expRows = document.querySelectorAll('#master-expense-tbody tr').length;
    const incSelectOpts = document.querySelectorAll('#inc-form-type option').length;
    const activeIncCount = (state.master.incomeTypes || []).filter(t => t.is_active).length;
    const incFilterCbs = document.querySelectorAll('#income-cat-filter-list .income-cat-cb').length;
    const noIncNotes = !document.getElementById('inc-form-notes');

    return { topButtons, hasExpectedTop, noScaleLabel, settingsOnlyUi, adminHasConfig, shown, incRows, expRows, incSelectOpts, activeIncCount, incFilterCbs, noIncNotes };
  })()`);
  if (!navResults.hasExpectedTop || !navResults.noScaleLabel || !navResults.settingsOnlyUi || !navResults.adminHasConfig) {
    throw new Error('Navigation/Settings split check failed: ' + JSON.stringify(navResults));
  }
  if (navResults.incRows < 3 || navResults.expRows < 8 || navResults.incSelectOpts !== navResults.activeIncCount || navResults.incFilterCbs < 3 || !navResults.noIncNotes) {
    throw new Error('Master Types / Income Modal dynamic check failed: ' + JSON.stringify(navResults));
  }
  for (const [p, ok] of Object.entries(navResults.shown)) {
    if (!ok) throw new Error('Page failed to activate: ' + p);
  }

  // Optional screenshots in light mode
  if (shotDir) {
    await evalJs(`showPage('master');`);
    await new Promise(r => setTimeout(r, 350));
    await saveShot('master_light.png');

    await evalJs(`showPage('admin');`);
    await new Promise(r => setTimeout(r, 350));
    await saveShot('admin_light.png');

    await evalJs(`showPage('settings');`);
    await new Promise(r => setTimeout(r, 350));
    await saveShot('settings_light.png');

    await evalJs(`showPage('income'); openModal('modal-add-income');`);
    await new Promise(r => setTimeout(r, 350));
    await saveShot('income_modal_light.png');
    await evalJs(`closeModal('modal-add-income');`);
  }

  // 2. Check Dark Mode is neutral grey/black & persists across reload via localStorage + ui_settings DB
  await evalJs(`setTheme('dark');`);
  await new Promise(r => setTimeout(r, 450));
  const dbMode = await evalJs(`(async () => (await (await fetch('/api/settings/ui')).json()).ui_mode)()`);
  if (dbMode !== 'dark') {
    throw new Error('ui_settings DB did not persist dark mode: ' + dbMode);
  }
  await cdp('Page.reload');
  await new Promise(r => setTimeout(r, 1200));

  const darkCheck = await evalJs(`(() => {
    const html = document.documentElement;
    const bg = getComputedStyle(document.body).backgroundColor;
    const m = bg.match(/\\d+/g).map(Number);
    return {
      isDarkClass: html.classList.contains('dark'),
      bg,
      isNeutralGrey: Math.abs(m[0] - m[2]) <= 4 && m[0] < 40
    };
  })()`);
  if (!darkCheck.isDarkClass || !darkCheck.isNeutralGrey) {
    throw new Error('Dark mode persistence or neutral color failed: ' + JSON.stringify(darkCheck));
  }
  if (shotDir) {
    await evalJs(`showPage('master');`);
    await new Promise(r => setTimeout(r, 350));
    await saveShot('master_dark.png');
  }

  // 3. Check Font Scaling updates root CSS / class
  const fontScaleVal = await evalJs(`(() => {
    setTextSize('large');
    return {
      cls: document.documentElement.className,
      fontSize: getComputedStyle(document.documentElement).fontSize
    };
  })()`);
  if (!fontScaleVal.cls.includes('font-scale-')) {
    throw new Error('Font scale class missing on <html>: ' + JSON.stringify(fontScaleVal));
  }
  await evalJs(`setTheme('light'); setTextSize('medium');`);
  await new Promise(r => setTimeout(r, 300));

  // 4. Check Analysis Callout Donut bezier paths & Heatmap full-width responsiveness
  const analysisDom = await evalJs(`(async () => {
    showPage('analysis');
    await new Promise(r => setTimeout(r, 900));
    const heat = document.getElementById('analysis-heatmap-grid');
    const card = heat ? heat.parentElement : null;
    const revPaths = Array.from(document.querySelectorAll('#donut-svg-ring path')).map(p => p.getAttribute('d') || '');
    const spendPaths = Array.from(document.querySelectorAll('#spending-pie-ring path')).map(p => p.getAttribute('d') || '');
    const polylines = document.querySelectorAll('#donut-svg-ring polyline, #spending-pie-ring polyline').length;
    return {
      heatCols: heat ? heat.children.length : 0,
      heatRatio: heat && card && card.clientWidth > 0 ? heat.getBoundingClientRect().width / card.clientWidth : 0,
      hasBezierRev: revPaths.some(d => d.includes(' C ')),
      hasBezierSpend: spendPaths.some(d => d.includes(' C ')),
      polylines
    };
  })()`);
  if (analysisDom.heatCols < 52 || analysisDom.heatRatio < 0.85 || analysisDom.polylines !== 0) {
    throw new Error('Analysis visual DOM check failed: ' + JSON.stringify(analysisDom));
  }

  // 5. Check all 14 <select> elements are enhanced with shared custom dropdown menus
  const customSelectCheck = await evalJs(`(async () => {
    const allSelects = Array.from(document.querySelectorAll('select'));
    const unenhanced = allSelects.filter(s => !s.classList.contains('cs-native-hidden') || !document.getElementById('cs-trigger-' + s.id)).map(s => s.id);
    const hasDuplicateTrajArrow = !!document.querySelector('#trajectory-mode-select')?.parentElement?.parentElement?.querySelector(':scope > span.material-symbols-outlined');

    // Open Add Income -> verify Income Type color dots, Pay Method icons, Status dots & selection sync
    openModal('modal-add-income');
    await new Promise(r => setTimeout(r, 250));
    document.getElementById('cs-trigger-inc-form-type').click();
    await new Promise(r => setTimeout(r, 150));
    const typeDots = document.querySelectorAll('#custom-select-portal .cs-dot').length;
    const typePortalVisible = !document.getElementById('custom-select-portal').classList.contains('hidden');

    document.getElementById('cs-trigger-inc-form-pay').click();
    await new Promise(r => setTimeout(r, 150));
    const payIcons = document.querySelectorAll('#custom-select-portal .cs-icon').length;

    document.getElementById('cs-trigger-inc-form-status').click();
    await new Promise(r => setTimeout(r, 150));
    const statusOpts = Array.from(document.querySelectorAll('#custom-select-portal .cs-option'));
    if (statusOpts.length >= 2) statusOpts[1].click();
    await new Promise(r => setTimeout(r, 100));
    const statusSynced = document.getElementById('inc-form-status').value === 'Not Paid';
    closeModal('modal-add-income');

    // Open Create Bill -> verify Product search, code badge, price, selection -> ID/rate sync, Escape close
    openModal('modal-create-bill');
    await new Promise(r => setTimeout(r, 400));
    document.getElementById('cs-trigger-item-product-select').click();
    await new Promise(r => setTimeout(r, 200));
    const searchWrap = document.querySelector('#custom-select-portal .cs-search-wrap');
    const searchVisible = !!searchWrap && !searchWrap.classList.contains('hidden');
    const prodCodes = document.querySelectorAll('#custom-select-portal .cs-opt-code').length;
    const prodRates = document.querySelectorAll('#custom-select-portal .cs-opt-rate').length;
    const searchInput = document.querySelector('#custom-select-portal .cs-search-input');
    searchInput.value = 'spiral';
    searchInput.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 100));
    const filteredCount = document.querySelectorAll('#custom-select-portal .cs-option').length;
    const firstFiltered = document.querySelector('#custom-select-portal .cs-option');
    if (firstFiltered) firstFiltered.click();
    await new Promise(r => setTimeout(r, 100));
    const prodIdAfterPick = document.getElementById('item-product-id').value;
    const prodTriggerText = document.getElementById('cs-trigger-item-product-select').textContent || '';

    // Test manual ID input updates custom select button text automatically
    const idIn = document.getElementById('item-product-id');
    idIn.value = 'XR001';
    onProductIdInput('XR001');
    await new Promise(r => setTimeout(r, 80));
    const triggerAfterManualId = document.getElementById('cs-trigger-item-product-select').textContent || '';

    // Escape closes open menu
    document.getElementById('cs-trigger-bill-payment-method').click();
    await new Promise(r => setTimeout(r, 100));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await new Promise(r => setTimeout(r, 80));
    const closedOnEsc = document.getElementById('custom-select-portal').classList.contains('hidden');
    closeModal('modal-create-bill');

    return {
      totalSelects: allSelects.length,
      unenhanced,
      hasDuplicateTrajArrow,
      typeDots,
      typePortalVisible,
      payIcons,
      statusSynced,
      searchVisible,
      prodCodes,
      prodRates,
      filteredCount,
      prodIdAfterPick,
      prodTriggerText: prodTriggerText.trim(),
      triggerAfterManualId: triggerAfterManualId.trim(),
      closedOnEsc
    };
  })()`);
  if (
    customSelectCheck.totalSelects !== 14 ||
    customSelectCheck.unenhanced.length > 0 ||
    customSelectCheck.hasDuplicateTrajArrow ||
    customSelectCheck.typeDots < 3 ||
    !customSelectCheck.typePortalVisible ||
    customSelectCheck.payIcons < 3 ||
    !customSelectCheck.statusSynced ||
    !customSelectCheck.searchVisible ||
    customSelectCheck.prodCodes < 1 ||
    customSelectCheck.prodRates < 1 ||
    customSelectCheck.filteredCount < 1 ||
    !customSelectCheck.prodIdAfterPick ||
    !customSelectCheck.closedOnEsc
  ) {
    throw new Error('Custom select check failed: ' + JSON.stringify(customSelectCheck));
  }

  // Optional custom dropdown screenshots (Light & Dark)
  if (shotDir) {
    await evalJs(`setTheme('light'); showPage('income'); openModal('modal-add-income');`);
    await new Promise(r => setTimeout(r, 300));
    await evalJs(`document.getElementById('cs-trigger-inc-form-type').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('income_modal_open_type_light.png');
    await evalJs(`closeModal('modal-add-income');`);

    await evalJs(`openModal('modal-create-bill');`);
    await new Promise(r => setTimeout(r, 400));
    await evalJs(`document.getElementById('cs-trigger-item-product-select').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('bill_modal_product_open_light.png');
    await evalJs(`closeModal('modal-create-bill');`);

    await evalJs(`showPage('analysis');`);
    await new Promise(r => setTimeout(r, 600));
    await evalJs(`document.getElementById('cs-trigger-trajectory-mode-select').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('analysis_dropdown_open_light.png');
    await evalJs(`closeCustomSelectMenu(false);`);

    await evalJs(`showPage('settings');`);
    await new Promise(r => setTimeout(r, 300));
    await evalJs(`document.getElementById('cs-trigger-setting-language-select').scrollIntoView({block:'center'});`);
    await new Promise(r => setTimeout(r, 150));
    await evalJs(`document.getElementById('cs-trigger-setting-language-select').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('settings_lang_open_light.png');
    await evalJs(`closeCustomSelectMenu(false);`);

    await evalJs(`setTheme('dark'); showPage('income'); openModal('modal-add-income');`);
    await new Promise(r => setTimeout(r, 350));
    await evalJs(`document.getElementById('cs-trigger-inc-form-status').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('income_modal_open_status_dark.png');
    await evalJs(`closeModal('modal-add-income');`);

    await evalJs(`openModal('modal-create-bill');`);
    await new Promise(r => setTimeout(r, 400));
    await evalJs(`document.getElementById('cs-trigger-item-product-select').click();`);
    await new Promise(r => setTimeout(r, 200));
    await saveShot('bill_modal_product_open_dark.png');
    await evalJs(`closeModal('modal-create-bill'); setTheme('light');`);
  }

  // 6. Check Billing Modal & Print Export options
  const billModalOk = await evalJs(`(async () => {
    openModal('modal-create-bill');
    await new Promise(r => setTimeout(r, 300));
    const imgBtn = !!document.getElementById('btn-download-bill-image') || !!document.querySelector('[onclick*="downloadBillPdf"]');
    const googleLoginBtn = !!document.getElementById('btn-google-login');
    closeModal('modal-create-bill');
    return { billModalVisible: !document.getElementById('modal-create-bill').classList.contains('hidden'), imgBtn, googleLoginBtn };
  })()`);
  if (!billModalOk.imgBtn || !billModalOk.googleLoginBtn) {
    throw new Error('Billing export or Google login DOM check failed: ' + JSON.stringify(billModalOk));
  }

  if (consoleErrors.length || pageExceptions.length) {
    throw new Error('Browser console/page errors: ' + JSON.stringify({ consoleErrors, pageExceptions }));
  }

  console.log('CHROMIUM E2E OK:', JSON.stringify({ navResults, darkCheck, analysisDom, customSelectCheck, billModalOk }));
  ws.close();
}

run().catch(err => { console.error(err); process.exit(1); });
"""
        shot_dir = os.environ.get('SCREENSHOT_DIR', '')
        proc = subprocess.run(
            ['node', '-e', node_script, ws_url, f'http://127.0.0.1:{port}/', shot_dir],
            capture_output=True,
            text=True,
            timeout=45,
        )
        print(proc.stdout.strip())
        if proc.returncode != 0:
            raise AssertionError(f"Chromium E2E failed:\nSTDOUT: {proc.stdout}\nSTDERR: {proc.stderr}")
    finally:
        chrome_proc.terminate()
        try:
            chrome_proc.wait(timeout=3)
        except Exception:
            chrome_proc.kill()
        server.shutdown()
        server.server_close()
        shutil.rmtree(chrome_home, ignore_errors=True)


if __name__ == '__main__':
    with StateBackup():
        suite = unittest.defaultTestLoader.loadTestsFromTestCase(BackendArchitectureTestCase)
        result = unittest.TextTestRunner(verbosity=2).run(suite)
        if not result.wasSuccessful():
            sys.exit(1)
        run_browser_e2e_checks()
