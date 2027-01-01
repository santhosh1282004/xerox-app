# Bill Pay — Cross-OS Handoff & Windows Testing Guide

> **For AI assistants opening this repo on Windows, Linux, or macOS:**
> Read this file first before making edits. It summarizes the current project state,
> completed fixes, pending tests, and known issues without exposing any secrets.

---

## 1. User Preferences & Rules (ALWAYS Follow)
- **Explanation style:** Always explain things to the user in **Fog Index 2** — very short sentences, simple 1–2 syllable words, clear bullets, no heavy jargon.
- **Secrets safety:** Never print, log, commit, or embed `data/client_secret.json`, `data/google_token.json`, `.env`, `.secret_key`, or SMTP passwords.
- **Live data safety:** Never wipe, overwrite, or mutate live shop rows in `data/billpay.db` (or the installed app data folder) without explicit user approval.
- **Verification before claiming fixed:** Do not trust a green compile/build alone. Run smoke tests and real checks on the target OS whenever possible.

---

## 2. Project Overview
- **App name:** Bill Pay (offline-first desktop & web shop billing, customer ledger, expense tracking, reports, recycle bin, Gmail bill PDF sending, and Google Drive auto-backup).
- **Stack:** Python 3.12 + Flask 3.1 + SQLite (WAL mode, integer paise math, 12 tables, 27 indexes) + Vanilla JS + Tailwind/custom CSS (`bp-btn` / `bp-card` macros).
- **Desktop wrapper:** `pywebview` (WinForms/Edge WebView2 on Windows, GTK3/WebKit2GTK on Linux, WKWebView on macOS) started by `desktop_app.py`.
- **Current `HEAD` commit on `main`:** `29607ec` (`feat: remove default types, add crash log/popup, and fix Windows Setup build`).
- **GitHub repo:** `santhosh1282004/xerox-app` (branch: `main`).

---

## 3. Where User Data Lives on Every OS
| Mode | Data Folder (`DATA_DIR`) | Notes |
|---|---|---|
| Dev run (`python app.py` / `desktop_app.py`) | `<repo>/data/` | Uses `data/billpay.db` and `<repo>/.env` (gitignored) |
| Windows packaged (`BillPay-Windows-Setup.exe`) | `%APPDATA%\BillPay\` | App files install to `%LOCALAPPDATA%\Programs\BillPay\` |
| Linux packaged (`BillPay-Linux.deb`) | `~/.local/share/BillPay/` | App files install to `/opt/billpay/` |
| macOS packaged (`BillPay.app`) | `~/Library/Application Support/BillPay/` | `IS_FROZEN = True` |

`IS_PACKAGED = IS_FROZEN or os.environ.get('BILLPAY_PACKAGED') == '1'` in `config.py`.
Updating or reinstalling the app **never** wipes user data in `DATA_DIR`.

---

## 4. Key Files Map
- `config.py` — Paths, `IS_FROZEN`, `IS_PACKAGED`, `DATA_DIR`, `DB_PATH` (`billpay.db`), `LEGACY_DB_PATH` (`xerox_shop.db`), `SECRET_KEY`.
- `app.py` — Flask factory, blueprint registration, `init_db()`, Drive sync worker startup.
- `desktop_app.py` — Single-instance file lock, local port picker (`18765` then OS free port, `127.0.0.1` only), Flask daemon thread, `pywebview` window (`1366×860`, min `1024×640`), `crash.log` writer, native error popups (`MessageBoxW` on Windows), WebView2 hint, and `--smoke-test` runtime check.
- `repositories/database.py` — SQLite WAL connection, 8 MB cache + 32 MB mmap, 12 tables, 27 indexes, legacy filename migration (`xerox_shop.db -> billpay.db`). **No default income/expense types or sample rows are seeded on fresh DBs.**
- `services/master_service.py` — Dynamic `income_types` / `expense_types` CRUD (`resolve_type_ref` defaults to `''`).
- `services/google_service.py` — Google OAuth desktop sign-in (opens system browser), Gmail API bill sending, debounced Drive backup (`Bill Pay Backups/billpay_backup.db`, keeps 3 rolling `billpay_backup_history_*.db` copies), and Restore from Cloud.
- `services/system_theme_service.py` — Native OS light/dark theme reader (Linux XDG Portal -> GNOME `color-scheme` -> legacy `gtk-theme`, with headless guard + 350 ms timeout + 30 s cooldown; Windows registry `AppsUseLightTheme`; macOS `AppleInterfaceStyle`).
- `services/recycle_bin_service.py` — Separate income & expense recycle bins, 30-day auto-purge throttled to every 5 minutes.
- `routes/main_routes.py` — Injects `ui_settings`, cached `asset_v`, `system_theme`, `desktop_mode`.
- `scripts/build_deb.sh` — Builds pure-Python `Architecture: all` `.deb` (`BillPay-Linux.deb`, zero `.so` files, uses system `python3`, GTK3, WebKit2GTK, Pillow, cryptography, cffi, MarkupSafe).
- `scripts/billpay.iss` — Inno Setup script bundling `dist\BillPay\*` into `release\BillPay-Windows-Setup.exe` (per-user, no UAC prompt, Desktop + Start Menu icons).
- `.github/workflows/build.yml` — Auto-builds & smoke-tests **Windows, macOS, and Linux** on every push to `main`, `v*` tags, or manual run.
- `templates/partials/ui_macros.html` & `static/css/app.css` — Reusable `bp_btn` and `bp_kpi_card` macros/styles (migrated on `header.html`, `income.html`, `customers.html`, `app.js`).
- `tests/test_app_suite.py` — 8 automated backend tests (backs up and restores `data/billpay.db` automatically).

---

## 5. What Is Already Done & Verified
1. **DB rename & hardcode cleanup:** Renamed `xerox_shop.db` -> `billpay.db` with WAL-safe auto-migration. Removed auto-seeded sample rows and deleted `DEFAULT_INCOME_TYPES` / `DEFAULT_EXPENSE_TYPES` / `seed_default_types()`. Fresh DB starts with **0 income types, 0 expense types, 0 bills, 0 customers, 0 products**. Verified empty-DB CRUD saves `''` cleanly with no fake `'Services'` / `'Paper'` fallbacks.
2. **Desktop storage & Auto theme fixes:** `pywebview` uses `private_mode=False` with persistent `storage_path` (`<DATA_DIR>/webview`). Auto theme follows OS preference (not clock time). Theme polling pauses when window is hidden.
3. **Performance & UI cleanup:** SQLite `cache_size = -8000`, `mmap_size = 33554432`, 27 indexes, cached dir/migration checks, cached `asset_v`, skipped redundant startup `/api/settings/ui` fetch, shared JS helpers in `ui.js`, shared Python helpers in `customer_service.py`, reusable `bp_btn` / `bp_kpi_card` macros.
4. **Linux `.deb` package:** Fixed prior PyInstaller `GLIBC_2.43` and `g_once_init_enter_pointer` clashes by switching Linux to `BillPay-Linux.deb` (~9.4 MB, `Architecture: all`, zero `.so` files). Works on Ubuntu 22.04/24.04/26.04, Linux Mint 21/22, Debian 12/13, and Kali Linux. Verified locally on Linux Mint 22.2 and installed cleanly (`billpay 1.0.0`).
5. **Windows crash log, popup & Setup build (`29607ec`):**
   - Added `<DATA_DIR>\crash.log` (auto-trimmed at 512 KB), `sys.excepthook`, `threading.excepthook`, and native `MessageBoxW` error popup.
   - Added WebView2 Runtime hint with download URL if Windows WebView2/pythonnet fails.
   - Switched Windows build from `--onefile` to `--onedir` with `--collect-all pythonnet --collect-all clr_loader --collect-all webview`.
   - Added Inno Setup script (`scripts/billpay.iss`) producing `BillPay-Windows-Setup.exe`.
   - Added real CI smoke tests for **Windows** (`Python.Runtime.dll` check + `BillPay.exe --smoke-test`), **macOS** (`BillPay --smoke-test`), and **Linux** (`apt-get install` + `/usr/bin/billpay --smoke-test` + GTK/WebKit2/PNG/PDF/Flask checks).
6. **GitHub Secret configured:** `GOOGLE_CLIENT_SECRET_JSON` is saved in repo Actions secrets and bundled into packaged builds at CI time (copied once to `<DATA_DIR>/client_secret.json` with `0600` on first launch).

---

## 6. Pending Tests & Known Issues

### A. Primary task on Windows (test `29607ec`!)
1. Open GitHub Actions and verify the latest run for commit `29607ec` has **3 green checks** (`windows`, `macos`, `linux`).
   - If **Windows** turned red, open its log and read the printed `crash.log` — fix the exact error right on Windows.
2. Download the **`BillPay-Windows`** artifact zip, unzip it, and run **`BillPay-Windows-Setup.exe`**.
3. If SmartScreen shows a blue/red warning (expected because the installer is unsigned), click **More info -> Run anyway**.
4. Test checklist inside the installed Windows app:
   - [ ] App opens cleanly with Desktop / Start Menu icon (no console window, no silent exit).
   - [ ] **Products & Types** starts with `0` Income Types and `0` Expense Types on a fresh DB.
   - [ ] Add custom Income Type, Expense Type, Product, Customer, Income entry, Expense entry, and Bill.
   - [ ] Verify Export Excel (`.xlsx`), Download Bill PNG, and Download Bill PDF.
   - [ ] Verify Light, Dark, and Auto theme (matches Windows Dark/Light setting).
   - [ ] Verify Google Sign-In (opens Chrome/Edge), Gmail bill send, and Drive backup/restore.
   - [ ] Close and reopen — confirm all saved rows and settings persist in `%APPDATA%\BillPay\`.
5. If the app crashes or refuses to open, check:
   - `%APPDATA%\BillPay\crash.log`

### B. Known Data-Safety Bug in Google Drive Backup (NOT fixed yet)
- **What happened on Linux test:** A brand-new installed app had an empty DB (0 bills, 13 starter/settings rows = ~208 KB SQLite file with 12 tables + 27 indexes). After saving shop settings with **Auto Backup: ON**, it uploaded that tiny empty DB over `Bill Pay Backups/billpay_backup.db` in Google Drive. Clicking Restore from Cloud then pulled back that 13-row file.
- **Note:** The user's older full dev DB (`260 KB`: 191 income, 73 bills, 36 customers, 15 products, 11 expenses) was on Linux at `<repo>/data/billpay.db` (gitignored, safe). Up to 3 older snapshots (`billpay_backup_history_*.db`) may also remain in Google Drive under `Bill Pay Backups/`.
- **Planned fix (ask user before implementing):**
  1. Warn/pause before Auto Backup overwrites a larger cloud DB with a smaller or empty DB.
  2. Add a UI picker to restore from any of the 3 kept `billpay_backup_history_*.db` snapshots.

### C. Optional Future Improvements
- Migrate remaining pages (`spending.html`, `analysis.html`, `products.html`, `recycle_bin.html`, `admin.html`) to `bp_btn` / `bp_kpi_card`.
- Make hardcoded business rules configurable (VIP Top 5, 30-day recycle-bin auto-purge, payment modes list, 3 Drive history copies).
- Add Flatpak / `.rpm` if Fedora/Arch Linux users need builds.
- Add Intel Mac (`x86_64`) build if needed.
- Disable unused GitHub Pages on `xerox-app` (`Settings -> Pages -> Unpublish site`).

---

## 7. Quick Windows Commands (PowerShell)

```powershell
# Clone / update repo
git pull origin main

# Local dev setup (only if testing or fixing source on Windows)
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m pip install pywebview pyinstaller

# Run unit tests
.\.venv\Scripts\python -m unittest discover -s tests -v

# Run desktop app from source
.\.venv\Scripts\python desktop_app.py

# Check installed Windows app crash log
Get-Content "$env:APPDATA\BillPay\crash.log"

# Run installed Windows app smoke test (with fresh temp data folder)
$tmp = "$env:TEMP\bp-win-test"
New-Item -ItemType Directory -Force -Path $tmp | Out-Null
$env:APPDATA = $tmp
& "$env:LOCALAPPDATA\Programs\BillPay\BillPay.exe" --smoke-test
Remove-Item -Recurse -Force $tmp

# Optional: rebuild Windows Setup locally (if Inno Setup 6 is installed)
.\.venv\Scripts\pyinstaller --noconfirm --clean --windowed --onedir --name BillPay --icon assets\billpay.ico --collect-all webview --collect-all pythonnet --collect-all clr_loader --collect-data certifi --add-data "templates;templates" --add-data "static;static" --add-data "assets;assets" desktop_app.py
& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" "scripts\billpay.iss"
```

---

## 8. Quick Linux Commands (Reinstall `.deb`)

```bash
# Uninstall old package
sudo apt remove -y billpay

# Optional: wipe installed app data for a 100% fresh DB (does NOT touch <repo>/data/billpay.db)
rm -rf ~/.local/share/BillPay

# Install new BillPay-Linux.deb from GitHub Actions artifact
cd ~/Downloads
rm -f BillPay-Linux.deb
unzip -o "BillPay-Linux*.zip"
sudo apt install -y ./BillPay-Linux.deb

# Launch from Apps menu or terminal
billpay

# Check crash log if anything fails
cat ~/.local/share/BillPay/crash.log
```

---

## 9. Suggested Prompt When Opening in Windows
> "Read `HANDOFF.md` and explain my Windows test steps in Fog Index 2. If I paste a `crash.log` or error, fix it cleanly and keep changes tested."

