import os
import secrets
import sys


APP_NAME = 'Bill Pay'
APP_VERSION = '1.0.0'
GITHUB_REPO = 'santhosh1282004/xerox-app'
APP_FOLDER_NAME = 'BillPay'
IS_FROZEN = bool(getattr(sys, 'frozen', False))
IS_PACKAGED = IS_FROZEN or os.environ.get('BILLPAY_PACKAGED') == '1'

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
RESOURCE_DIR = getattr(sys, '_MEIPASS', BASE_DIR) if IS_FROZEN else BASE_DIR


def _get_user_data_dir():
    """Return a writable OS user-data folder so app updates never wipe shop data."""
    if sys.platform == 'win32':
        root = os.environ.get('APPDATA') or os.path.expanduser('~')
        return os.path.join(root, APP_FOLDER_NAME)
    if sys.platform == 'darwin':
        return os.path.join(os.path.expanduser('~'), 'Library', 'Application Support', APP_FOLDER_NAME)
    root = os.environ.get('XDG_DATA_HOME') or os.path.join(os.path.expanduser('~'), '.local', 'share')
    return os.path.join(root, APP_FOLDER_NAME)


# Dev runs keep <project>/data; packaged desktop apps store user data in the OS data dir.
DATA_DIR = _get_user_data_dir() if IS_PACKAGED else os.path.join(BASE_DIR, 'data')
UPLOAD_DIR = os.path.join(DATA_DIR, 'uploads')
BACKUP_DIR = os.path.join(DATA_DIR, 'backups')
UPDATES_DIR = os.path.join(DATA_DIR, 'updates')
SHOP_LOGO_PATH = os.path.join(UPLOAD_DIR, 'shop_logo.png')
LEGACY_DB_PATH = os.path.join(DATA_DIR, 'xerox_shop.db')
DB_PATH = os.path.join(DATA_DIR, 'billpay.db')
GOOGLE_CLIENT_SECRET_PATH = os.path.join(DATA_DIR, 'client_secret.json')
BUNDLED_CLIENT_SECRET_PATH = os.path.join(RESOURCE_DIR, 'data', 'client_secret.json')
GOOGLE_TOKEN_PATH = os.path.join(DATA_DIR, 'google_token.json')
GOOGLE_SYNC_STATE_PATH = os.path.join(DATA_DIR, 'google_sync_state.json')
ENV_PATH = os.path.join(DATA_DIR, '.env') if IS_PACKAGED else os.path.join(BASE_DIR, '.env')

TEMPLATE_DIR = os.path.join(RESOURCE_DIR, 'templates')
STATIC_DIR = os.path.join(RESOURCE_DIR, 'static')
ASSETS_DIR = os.path.join(RESOURCE_DIR, 'assets')
APP_ICON_PNG = os.path.join(ASSETS_DIR, 'billpay.png')
APP_ICON_ICO = os.path.join(ASSETS_DIR, 'billpay.ico')


def _load_or_create_secret_key():
    env_key = (os.environ.get('FLASK_SECRET_KEY') or '').strip()
    if env_key:
        return env_key
    key_path = os.path.join(DATA_DIR, '.secret_key')
    try:
        if os.path.exists(key_path):
            saved = open(key_path, 'r', encoding='utf-8').read().strip()
            if len(saved) >= 32:
                return saved
        os.makedirs(DATA_DIR, exist_ok=True)
        generated = secrets.token_hex(32)
        with open(key_path, 'w', encoding='utf-8') as f:
            f.write(generated)
        try:
            os.chmod(key_path, 0o600)
        except Exception:
            pass
        return generated
    except Exception:
        return secrets.token_hex(32)


DEFAULT_HOST = os.environ.get('HOST', '0.0.0.0')
DEFAULT_PORT = int(os.environ.get('PORT', 5007))
DEFAULT_DESKTOP_PORT = int(os.environ.get('BILLPAY_DESKTOP_PORT', 18765))
SECRET_KEY = _load_or_create_secret_key()

DEFAULT_SMTP_HOST = 'smtp.gmail.com'
DEFAULT_SMTP_PORT = 587


