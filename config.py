import os


BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
UPLOAD_DIR = os.path.join(DATA_DIR, 'uploads')
BACKUP_DIR = os.path.join(DATA_DIR, 'backups')
SHOP_LOGO_PATH = os.path.join(UPLOAD_DIR, 'shop_logo.png')
DB_PATH = os.path.join(DATA_DIR, 'xerox_shop.db')
GOOGLE_CLIENT_SECRET_PATH = os.path.join(DATA_DIR, 'client_secret.json')
GOOGLE_TOKEN_PATH = os.path.join(DATA_DIR, 'google_token.json')
GOOGLE_SYNC_STATE_PATH = os.path.join(DATA_DIR, 'google_sync_state.json')
ENV_PATH = os.path.join(BASE_DIR, '.env')
STATIC_DIR = os.path.join(BASE_DIR, 'static')
LOGO_PATH = os.path.join(STATIC_DIR, 'img', 'sri_sakthi_logo.png')

DEFAULT_HOST = os.environ.get('HOST', '0.0.0.0')
DEFAULT_PORT = int(os.environ.get('PORT', 5007))
SECRET_KEY = os.environ.get('FLASK_SECRET_KEY', 'billpay-precision-local-key')

DEFAULT_SMTP_HOST = 'smtp.gmail.com'
DEFAULT_SMTP_PORT = 587

