# Sri Sakthi Xerox — Shop Billing & Income-Analysis Software

A lightweight, high-performance local web application built specifically for single-PC Xerox & Print Shop operations. Engineered to run smoothly on legacy hardware (Intel 3rd Gen CPU, 8 GB RAM, HDD, and very limited disk space <1 GB).

---

## 🚀 Key Architectural Advantages

- **Zero Heavy Frameworks:** Built with pure Vanilla JavaScript, clean semantic HTML5, and modular CSS. No Node.js runtime, no Electron bloat, no React build step.
- **Micro Storage Footprint:** Entire application files occupy **less than 2 MB** on disk.
- **Ultra-Low Memory Footprint:** Python Flask + SQLite consumes only **~30–50 MB of RAM** at runtime.
- **100% Offline Operation:** All assets (Tailwind JS engine, Material Symbols font, Inter/System typography) are bundled locally in `static/`. Operates completely without an internet connection.
- **Safe Monetary Math:** All financial transactions (Income, Bills, Expenses) are calculated in integer paise in SQLite (`₹240.50` = `24050`) to eliminate floating-point rounding errors.
- **Embedded SQLite Database:** Single-file database located at `data/xerox_shop.db`. Configured with Write-Ahead Logging (`PRAGMA journal_mode = WAL`), foreign keys (`PRAGMA foreign_keys = ON`), and indexed queries for instant lookups on slow HDDs.

---

## 📂 Project Directory Structure

```text
xerox-app/
├── app.py                      # Flask application factory, error handlers & server entrypoint
├── config.py                   # Centralized paths (DB, .env, logo), server & SMTP defaults
├── init_db.py                  # Database CLI helper (--info / --reset)
├── requirements.txt            # Python dependencies (Flask, Pillow)
├── start_app.bat               # Windows 1-click startup script (launches browser)
├── start_app.sh                # Linux/Mac startup script
├── data/
│   └── xerox_shop.db           # SQLite database file (WAL mode + composite indexes)
├── utils/
│   ├── __init__.py
│   └── formatters.py           # Currency conversions, datetimes, payment status & query parsing
├── repositories/
│   ├── __init__.py
│   ├── common.py               # Shared customer upsert, sequence generator & pagination SQL
│   └── database.py             # SQLite connection pool, 12-table schema, 24 indexes, migration & seed data
├── services/
│   ├── __init__.py
│   ├── billing_service.py      # Bill number generator, atomic invoices & line items
│   ├── bill_export_service.py  # Bill PNG rendering, image-to-PDF conversion & SMTP mailer
│   ├── env_service.py          # .env reader/writer for persistent SMTP credentials
│   ├── master_service.py       # Dynamic Income Types & Expense Types CRUD & snapshot resolver
│   ├── income_service.py       # Income entries, counter metrics & SQL search/filter
│   ├── expense_service.py      # Shop expenses, spending summaries & categories
│   ├── analysis_service.py     # Consolidated single-scan analytics, KPIs & CSV export
│   ├── product_service.py      # Product catalog CRUD & manual Product ID lookup
│   ├── recycle_bin_service.py  # Separate Income & Expense recycle bin archive, restore & purge
│   └── settings_service.py     # Admin shop/terminal settings & UI appearance persistence
├── routes/
│   ├── __init__.py             # Blueprint registration helper
│   ├── common.py               # Shared ledger query-string parser
│   ├── main_routes.py          # Root SPA route
│   ├── master_routes.py        # Dynamic Income/Expense Master Types API endpoints
│   ├── income_routes.py        # Income CRUD & today summary endpoints
│   ├── billing_routes.py       # Invoice, PNG image, PDF & SMTP email endpoints
│   ├── expense_routes.py       # Expense CRUD & spending summary endpoints
│   ├── analysis_routes.py      # Analytics, spool heatmap & CSV export endpoints
│   ├── product_routes.py       # Product catalog & code lookup endpoints
│   ├── settings_routes.py      # Admin settings, UI preferences & .env mail credential endpoints
│   └── recycle_bin_routes.py   # Separate income/expense recycle bin restore & purge endpoints
├── static/
│   ├── css/
│   │   ├── app.css             # Theme modes (light/neutral dark/high contrast), print CSS
│   │   └── material-symbols.css# Local Material Symbols font-face
│   ├── fonts/
│   │   └── material-symbols-outlined.ttf # Offline icon font
│   └── js/
│       ├── app.js              # Global state, page router & DOMContentLoaded bootstrap
│       ├── tailwind.js         # Offline Tailwind CSS runtime engine
│       └── modules/            # Modular Vanilla JS domains (ui, preferences, charts, ...)
├── templates/
│   ├── index.html              # Master page shell stitching partials, pages & modals
│   ├── partials/               # Head, persistent sidebar & top header
│   ├── pages/                  # Dedicated views (income, spending, analysis, products, master, settings, admin, recycle)
│   └── modals/                 # Reusable modals for billing, editing, print/export & inspection
├── scripts/
│   └── seed_multi_year_spool.py# Multi-year telemetry seed helper
└── tests/
    └── test_app_suite.py       # Automated backend, SQLite index, PDF/SMTP & headless browser tests
```

---

## ⚡ How to Run the Application

### On Windows
1. Double-click `start_app.bat`.
2. It will automatically start the lightweight server and open your browser to `http://127.0.0.1:5007`.

*Alternatively via Command Prompt / PowerShell:*
```cmd
python app.py
```

### On Linux
```bash
./start_app.sh
```

### Running the Verification Suite
```bash
./venv/bin/python tests/test_app_suite.py
```

---

## 📋 Features & Workflows

### 1. Income & Billing (`Page 1`)
- **Metric Cards:** Real-time Today's Income (with % change vs yesterday), Transaction count by payment method (Cash / UPI / Card), and Bills generated count.
- **Filter Toolbar:** Live instant search across customer names, phone numbers, bill numbers, and descriptions. Time period popovers, amount brackets, and classification filters.
- **Add Income Entry:** Form with date/time, customer details, job description, quantity, rate, discount, and payment method.
- **Create Customer Invoice:** Multi-item invoice generator with live line items, discounts, GST/extra charges, auto-generated bill numbers (`BL-YYYY-XXXX`), and live receipt preview.
- **Print & Finalize Bill:** Saves bill to SQLite and automatically creates a linked income entry so revenue is never double-counted. Opens the dedicated thermal/laser print dialog.

### 2. Spending Details (`Page 2`)
- **Metric Cards:** Today's spending with description, This Month's spending (with % comparison vs last month), and audited receipt counts.
- **Filter Toolbar:** Search by payee, item, invoice number, and filter by spending verticals (*Stationery Items, Paper, Photo Sheets, Spirals, Service Charges, Toner / Ink, EB Bill, Shop Rent*).
- **Add Spending Modal:** Quick modal to record shop operational expenses with payee, amount, payment method, and category.

### 3. Income Analysis (`Page 3`)
- **Top 4 KPI Cards:** Total Profit, Total Spend, Total Revenue, and Unique Retail Customers with growth indicators.
- **Preset Filters:** Quick toggles for *Today*, *This Week*, *This Month*, and *This Year*, plus custom date pickers.
- **Chart A (Comparative Trajectory):** Pure SVG multi-line visualization of Revenue, Spending, and Profit trends (switchable between Daily, Weekly, and Monthly views). Zero canvas memory overhead!
- **Chart B (Stream Yield Donut):** Pure SVG donut visualization showing breakdown across *Xerox Services*, *Product Sales*, and *Combo Services*.
- **Operational Velocity:** 5 auto-calibrated throughput metrics (*Avg Customers/day, Avg Revenue/day, Avg Spending/day, Avg Profit/day, Avg Spend/Customer*).
- **Spool Activity & Print Ledger:** 52-week GitHub-style activity heatmap powered by actual SQLite print job telemetry.
- **CSV Telemetry Export:** 1-click download of the complete fiscal ledger (`docuflow_fiscal_telemetry.csv`).

### 4. Master Types & Dynamic Categories (`Page 5`)
- Manage **Income Types** and **Expense Types** in real SQLite tables (`income_types`, `expense_types`) with custom colors and active/inactive toggles.
- Dropdowns, filter checkboxes, badges, and analytics donut charts update dynamically; deleting a type never breaks past rows because snapshot names are preserved.

### 5. UI Settings & Admin Terminal (`Pages 6 & 7`)
- **UI Settings (`ui_settings` table):** Font family, 5-step text size, 7-step text spacing, Light/Dark/Auto theme (neutral grey/black Dark Mode), accent color, high contrast toggle, and language selector. Synced with `localStorage` for instant zero-flash load.
- **Admin Terminal (`admin_settings` table + `.env`):** Shop name, tagline, address, phone, bill prefix (`BL`), GST number, printer model, terminal ID, and SMTP email configuration (`MAIL_PASSWORD` stays strictly in `.env`).

### 6. Separate Recycle Bins (`Page 8`)
- Deleted income and expense records are archived with native relational columns in `income_recycle_bin` and `expense_recycle_bin` (zero JSON blobs). Linked invoices and line items remain intact and inspectable live via `bill_id`.

---

## 🗄️ Database Schema (12 Tables, 24 Indexes)

`income_types`, `expense_types`, `customers`, `bill`, `bill_items`, `product`, `income`, `expense`, `income_recycle_bin`, `expense_recycle_bin`, `ui_settings`, `admin_settings`.

---

## 💾 Database Backup & Maintenance

Because SQLite stores all data in a single file, backup is as simple as copying one file:
- Database path: `data/xerox_shop.db`
- Recommended practice for low disk space: Periodically copy `data/xerox_shop.db` to a secondary USB drive or external folder.
