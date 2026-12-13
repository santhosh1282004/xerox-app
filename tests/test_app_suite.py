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
        for p in self.db_files:
            if os.path.exists(p):
                shutil.copy2(p, os.path.join(self.tmp_dir, os.path.basename(p)))
        if self.env_existed:
            shutil.copy2(ENV_PATH, os.path.join(self.tmp_dir, '.env'))
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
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
        init_db()
        cls.client = app.test_client()

    def test_01_sqlite_pragmas_and_indexes(self):
        with get_db() as conn:
            cur = conn.cursor()
            cur.execute("PRAGMA journal_mode;")
            self.assertEqual(cur.fetchone()[0].lower(), 'wal')
            cur.execute("PRAGMA foreign_keys;")
            self.assertEqual(cur.fetchone()[0], 1)
            cur.execute("PRAGMA busy_timeout;")
            self.assertGreaterEqual(cur.fetchone()[0], 5000)

            cur.execute("SELECT name FROM sqlite_master WHERE type = 'index';")
            indexes = {row[0] for row in cur.fetchall()}
            expected = {
                'idx_income_created_at',
                'idx_income_cat_created',
                'idx_income_pay_status',
                'idx_expenses_date',
                'idx_expenses_category',
                'idx_bills_customer_id',
                'idx_customers_email',
                'idx_recycle_type',
                'idx_recycle_deleted_at',
            }
            self.assertTrue(expected.issubset(indexes), f"Missing indexes: {expected - indexes}")

            # Verify query plan uses range index for spool activity instead of full table scan
            cur.execute(
                "EXPLAIN QUERY PLAN SELECT created_at, amount_paise FROM income_transactions "
                "WHERE created_at >= '2026-01-01 00:00' AND created_at <= '2026-12-31 23:59';"
            )
            plan_text = ' '.join(str(r[3]) for r in cur.fetchall())
            self.assertIn('INDEX', plan_text.upper(), f"Expected index scan in plan: {plan_text}")

    def test_02_root_and_error_handlers(self):
        resp = self.client.get('/')
        self.assertEqual(resp.status_code, 200)
        html = resp.get_data(as_text=True)
        self.assertIn('id="page-income"', html)
        self.assertIn('id="page-settings"', html)
        self.assertIn('static/js/modules/ui.js', html)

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

    def test_04_income_expense_and_recycle_bin_lifecycle(self):
        # Create income -> update -> delete (soft delete to recycle bin) -> restore -> delete -> permanent purge
        inc_resp = self.client.post('/api/income', json={
            'customer_name': 'Suite Test Customer',
            'customer_phone': '9000012345',
            'description': 'Architecture Test Print',
            'category': 'Xerox Services',
            'qty': 10,
            'rate': 2.5,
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
            'notes': 'Pending collection',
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

        restored = self.client.post(f'/api/recycle-bin/{rec_id}/restore')
        self.assertEqual(restored.status_code, 200)

        # Expense CRUD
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

    def test_05_billing_image_pdf_env_and_smtp_flow(self):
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
        with patch('services.bill_export_service.smtplib.SMTP') as mock_smtp_cls:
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

    def test_06_analysis_spool_settings_and_csv(self):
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

        shop_set = self.client.get('/api/settings')
        self.assertEqual(shop_set.status_code, 200)
        self.assertIn('shop_name', shop_set.get_json())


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

  // 1. Check all pages switch cleanly & products catalog is decoupled from settings
  const navResults = await evalJs(`(async () => {
    const pages = ['income', 'spending', 'analysis', 'products', 'settings', 'recycle'];
    const shown = {};
    for (const p of pages) {
      showPage(p);
      await new Promise(r => setTimeout(r, 350));
      const el = document.getElementById('page-' + p);
      shown[p] = !!el && !el.classList.contains('hidden');
    }
    return shown;
  })()`);
  for (const [p, ok] of Object.entries(navResults)) {
    if (!ok) throw new Error('Page failed to activate: ' + p);
  }

  // 2. Check Dark Mode is neutral grey/black & persists across reload via localStorage
  await evalJs(`setTheme('dark');`);
  await new Promise(r => setTimeout(r, 200));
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

  // 5. Check Billing Modal & Print Export options
  const billModalOk = await evalJs(`(async () => {
    openModal('modal-create-bill');
    await new Promise(r => setTimeout(r, 300));
    const imgBtn = !!document.getElementById('btn-download-bill-image') || !!document.querySelector('[onclick*="downloadBillPdf"]');
    const mailInput = !!document.getElementById('page-set-mail-email');
    closeModal('modal-create-bill');
    return { billModalVisible: !document.getElementById('modal-create-bill').classList.contains('hidden'), imgBtn, mailInput };
  })()`);
  if (!billModalOk.imgBtn || !billModalOk.mailInput) {
    throw new Error('Billing export or mail settings DOM check failed: ' + JSON.stringify(billModalOk));
  }

  if (consoleErrors.length || pageExceptions.length) {
    throw new Error('Browser console/page errors: ' + JSON.stringify({ consoleErrors, pageExceptions }));
  }

  console.log('CHROMIUM E2E OK:', JSON.stringify({ navResults, darkCheck, analysisDom, billModalOk }));
  ws.close();
}

run().catch(err => { console.error(err); process.exit(1); });
"""
        proc = subprocess.run(
            ['node', '-e', node_script, ws_url, f'http://127.0.0.1:{port}/'],
            capture_output=True,
            text=True,
            timeout=30,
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
