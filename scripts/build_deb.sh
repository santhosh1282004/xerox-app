#!/usr/bin/env bash
# Build an Architecture:all Debian/Ubuntu/Mint/Kali .deb package for Bill Pay.
#
# Uses the target PC's own python3, GTK3, WebKit2GTK, Pillow, cryptography,
# cffi, and MarkupSafe (zero bundled .so files -> zero GLIBC/GLib clashes
# across Ubuntu 22.04/24.04/26.04, Linux Mint 21/22, Debian 12/13, and Kali).
# Pure-Python dependencies live in /opt/billpay/vendor/.

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VERSION="1.0.0"
OUT_PATH="${ROOT_DIR}/release/BillPay-Linux.deb"
VENDOR_FROM=""
PYTHON_BIN="python3"

while [[ $# -gt 0 ]]; do
  case "$1" in
    --version)
      VERSION="$2"
      shift 2
      ;;
    --output)
      OUT_PATH="$2"
      shift 2
      ;;
    --vendor-from)
      VENDOR_FROM="$2"
      shift 2
      ;;
    --python)
      PYTHON_BIN="$2"
      shift 2
      ;;
    *)
      echo "Unknown option: $1" >&2
      exit 2
      ;;
  esac
done

WORK_DIR="$(mktemp -d -t billpay-deb-XXXXXX)"
trap 'rm -rf "$WORK_DIR"' EXIT

STAGE="${WORK_DIR}/pkg"
APP_DIR="${STAGE}/opt/billpay"
VENDOR_DIR="${APP_DIR}/vendor"

mkdir -p \
  "${STAGE}/DEBIAN" \
  "${STAGE}/usr/bin" \
  "${STAGE}/usr/share/applications" \
  "${STAGE}/usr/share/icons/hicolor/256x256/apps" \
  "${APP_DIR}" \
  "${VENDOR_DIR}"

# 1. Copy application source & static assets (never dev data, .env, .git, tests).
for f in app.py config.py desktop_app.py init_db.py; do
  cp "${ROOT_DIR}/${f}" "${APP_DIR}/${f}"
done
for d in repositories routes services utils templates static assets; do
  cp -r "${ROOT_DIR}/${d}" "${APP_DIR}/${d}"
done

# Optional bundled Google OAuth client_secret.json (only when injected by CI secret).
if [[ -f "${ROOT_DIR}/data/client_secret.json" ]]; then
  mkdir -p "${APP_DIR}/data"
  cp "${ROOT_DIR}/data/client_secret.json" "${APP_DIR}/data/client_secret.json"
  chmod 0644 "${APP_DIR}/data/client_secret.json"
fi

# 2. Bundle pure-Python packages only (native C extensions come from apt).
# Excluded: build tools + packages provided by apt on Ubuntu/Mint/Debian/Kali.
mapfile -t PURE_REQS < <("${PYTHON_BIN}" - "${ROOT_DIR}/requirements.txt" <<'PY'
import re, sys
SKIP = {
    'altgraph',
    'cffi',
    'cryptography',
    'markupsafe',
    'pillow',
    'pycairo',
    'pycparser',
    'pygobject',
    'pygobject-stubs',
    'pyinstaller',
    'pyinstaller-hooks-contrib',
    'setuptools',
}
with open(sys.argv[1], encoding='utf-8') as fh:
    for raw in fh:
        line = raw.split('#', 1)[0].strip()
        if not line:
            continue
        name = re.split(r'[<>=!~;\[\s]', line, maxsplit=1)[0].strip().lower().replace('_', '-')
        if name not in SKIP:
            print(line)
PY
)

if [[ -n "${VENDOR_FROM}" ]]; then
  "${PYTHON_BIN}" - "${VENDOR_FROM}" "${VENDOR_DIR}" "${PURE_REQS[@]}" <<'PY'
import os, re, shutil, sys
from pathlib import Path
import importlib.metadata as meta

src_root = Path(sys.argv[1]).resolve()
dst_root = Path(sys.argv[2]).resolve()
reqs = sys.argv[3:]
SKIP_SUFFIXES = ('.so', '.pyd', '.pyc', '.pyo')

dists = list(meta.distributions(path=[str(src_root)]))
by_name = {}
for d in dists:
    n = (d.metadata.get('Name') or '').lower().replace('_', '-')
    if n:
        by_name[n] = d

for req in reqs:
    name = re.split(r'[<>=!~;\[\s]', req, maxsplit=1)[0].strip().lower().replace('_', '-')
    dist = by_name.get(name)
    if dist is None:
        raise SystemExit(f'Missing package in {src_root}: {req}')
    for rel in (dist.files or []):
        rel_str = str(rel)
        if rel_str.startswith('..') or rel_str.startswith('bin/') or '/__pycache__/' in rel_str or rel_str.startswith('__pycache__/'):
            continue
        base = os.path.basename(rel_str)
        if base.endswith(SKIP_SUFFIXES) or '.so.' in base:
            continue
        src = src_root / rel_str
        if not src.is_file():
            continue
        dst = dst_root / rel_str
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
PY
else
  "${PYTHON_BIN}" -m pip install \
    --no-deps \
    --no-compile \
    --target "${VENDOR_DIR}" \
    "${PURE_REQS[@]}"
  rm -rf "${VENDOR_DIR}/bin"
fi

# 3. Guarantee zero compiled .so/.pyd binaries or bytecode caches inside the .deb.
find "${STAGE}" -type d -name '__pycache__' -exec rm -rf {} +
find "${STAGE}" -type f \( -name '*.pyc' -o -name '*.pyo' -o -name '*.so' -o -name '*.so.*' -o -name '*.pyd' \) -delete

LEFTOVER_SO="$(find "${STAGE}" -type f \( -name '*.so' -o -name '*.so.*' \))"
if [[ -n "${LEFTOVER_SO}" ]]; then
  echo "ERROR: Native shared libraries found inside Architecture:all .deb:" >&2
  echo "${LEFTOVER_SO}" >&2
  exit 1
fi

# 4. Install launcher, desktop entry, and icon.
cat > "${STAGE}/usr/bin/billpay" <<'EOF'
#!/bin/sh
export BILLPAY_PACKAGED=1
export PYTHONNOUSERSITE=1
export PYTHONPATH="/opt/billpay/vendor${PYTHONPATH:+:$PYTHONPATH}"
cd /opt/billpay || exit 1
exec /usr/bin/python3 /opt/billpay/desktop_app.py "$@"
EOF
chmod 0755 "${STAGE}/usr/bin/billpay"

cp "${ROOT_DIR}/assets/billpay.png" "${STAGE}/usr/share/icons/hicolor/256x256/apps/billpay.png"

cat > "${STAGE}/usr/share/applications/billpay.desktop" <<'EOF'
[Desktop Entry]
Version=1.0
Name=Bill Pay
Comment=Offline shop billing, ledger, and expense manager
Exec=/usr/bin/billpay
Icon=billpay
Type=Application
Terminal=false
Categories=Office;Finance;
StartupWMClass=Bill Pay
EOF

# 5. Debian metadata.
cat > "${STAGE}/DEBIAN/control" <<EOF
Package: billpay
Version: ${VERSION}
Section: office
Priority: optional
Architecture: all
Maintainer: Bill Pay <support@billpay.local>
Depends: python3 (>= 3.10), python3-gi, python3-gi-cairo, gir1.2-gtk-3.0, gir1.2-webkit2-4.1 | gir1.2-webkit2-4.0, python3-pil, python3-cryptography, python3-cffi, python3-markupsafe
Description: Bill Pay offline shop billing, customer ledger, and backup app
 Uses the system Python, GTK3, and WebKit2GTK runtime with zero bundled
 native libraries for broad compatibility across Ubuntu, Linux Mint, Debian,
 and Kali Linux. User data is stored safely in ~/.local/share/BillPay.
EOF

cat > "${STAGE}/DEBIAN/postinst" <<'EOF'
#!/bin/sh
set -e
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -q /usr/share/icons/hicolor 2>/dev/null || true
fi
if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database -q /usr/share/applications 2>/dev/null || true
fi
exit 0
EOF
chmod 0755 "${STAGE}/DEBIAN/postinst"

# 6. Normalize permissions and build .deb.
chmod 0755 "${STAGE}" "${STAGE}/DEBIAN" "${STAGE}/opt" "${STAGE}/usr" "${STAGE}/usr/bin"
chmod 0644 "${STAGE}/DEBIAN/control"
chmod 0755 "${STAGE}/DEBIAN/postinst" "${STAGE}/usr/bin/billpay"
find "${STAGE}/opt" "${STAGE}/usr/share" -type d -exec chmod 0755 {} +
find "${STAGE}/opt" "${STAGE}/usr/share" -type f -exec chmod 0644 {} +

mkdir -p "$(dirname "${OUT_PATH}")"
dpkg-deb --root-owner-group --build "${STAGE}" "${OUT_PATH}"
ls -lh "${OUT_PATH}"
