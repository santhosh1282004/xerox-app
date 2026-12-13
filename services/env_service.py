import os
from config import BASE_DIR, ENV_PATH, DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT

MAIL_ENV_KEYS = (
    'MAIL_EMAIL',
    'MAIL_PASSWORD',
    'MAIL_SMTP_HOST',
    'MAIL_SMTP_PORT',
)


def _strip_quotes(val):
    val = val.strip()
    if len(val) >= 2 and ((val[0] == '"' and val[-1] == '"') or (val[0] == "'" and val[-1] == "'")):
        inner = val[1:-1]
        if val[0] == '"':
            inner = inner.replace('\\"', '"').replace('\\\\', '\\')
        return inner
    return val


def _format_env_value(val):
    s = '' if val is None else str(val)
    if s == '' or any(c in s for c in (' ', '\t', '#', '"', "'", '$', '\n', '\r')):
        escaped = s.replace('\\', '\\\\').replace('"', '\\"')
        return f'"{escaped}"'
    return s


def read_env_dict(env_path=ENV_PATH):
    """Parse a .env file into an ordered dictionary."""
    data = {}
    if not os.path.exists(env_path):
        return data
    with open(env_path, 'r', encoding='utf-8') as f:
        for raw_line in f:
            line = raw_line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, val = line.split('=', 1)
            key = key.strip()
            if key:
                data[key] = _strip_quotes(val)
    return data


def load_env_file(env_path=ENV_PATH):
    """Load values from .env into os.environ (overriding empty/stale mail keys)."""
    data = read_env_dict(env_path)
    for k, v in data.items():
        os.environ[k] = v
    return data


def write_env_updates(updates, env_path=ENV_PATH):
    """Safely update or insert key-value pairs in the .env file while preserving existing keys."""
    existing_lines = []
    if os.path.exists(env_path):
        with open(env_path, 'r', encoding='utf-8') as f:
            existing_lines = f.read().splitlines()

    remaining = dict(updates)
    new_lines = []

    for line in existing_lines:
        stripped = line.strip()
        if stripped and not stripped.startswith('#') and '=' in stripped:
            key = stripped.split('=', 1)[0].strip()
            if key in remaining:
                new_lines.append(f"{key}={_format_env_value(remaining.pop(key))}")
                continue
        new_lines.append(line)

    if remaining:
        if new_lines and new_lines[-1].strip() != '':
            new_lines.append('')
        for key, val in remaining.items():
            new_lines.append(f"{key}={_format_env_value(val)}")

    with open(env_path, 'w', encoding='utf-8') as f:
        f.write('\n'.join(new_lines) + '\n')

    for key, val in updates.items():
        os.environ[key] = '' if val is None else str(val)


def get_mail_settings(env_path=ENV_PATH):
    """Return non-secret mail settings and configuration status from .env."""
    env_data = read_env_dict(env_path)
    mail_email = env_data.get('MAIL_EMAIL') or os.environ.get('MAIL_EMAIL', '')
    mail_password = env_data.get('MAIL_PASSWORD') or os.environ.get('MAIL_PASSWORD', '')
    smtp_host = env_data.get('MAIL_SMTP_HOST') or os.environ.get('MAIL_SMTP_HOST', DEFAULT_SMTP_HOST)
    smtp_port = env_data.get('MAIL_SMTP_PORT') or os.environ.get('MAIL_SMTP_PORT', str(DEFAULT_SMTP_PORT))

    return {
        "mail_email": mail_email,
        "has_password": bool(mail_password),
        "smtp_host": smtp_host or DEFAULT_SMTP_HOST,
        "smtp_port": int(smtp_port) if str(smtp_port).isdigit() else DEFAULT_SMTP_PORT,
        "env_exists": os.path.exists(env_path),
    }


def save_mail_settings(
    mail_email,
    mail_password=None,
    smtp_host=DEFAULT_SMTP_HOST,
    smtp_port=DEFAULT_SMTP_PORT,
    env_path=ENV_PATH,
):
    """Persist mail credentials and SMTP config into the .env file."""
    existing = read_env_dict(env_path)
    password_to_save = mail_password if (mail_password is not None and mail_password != '') else existing.get('MAIL_PASSWORD', '')

    updates = {
        'MAIL_EMAIL': (mail_email or '').strip(),
        'MAIL_PASSWORD': password_to_save,
        'MAIL_SMTP_HOST': (smtp_host or DEFAULT_SMTP_HOST).strip() or DEFAULT_SMTP_HOST,
        'MAIL_SMTP_PORT': str(int(smtp_port)) if str(smtp_port).strip().isdigit() else str(DEFAULT_SMTP_PORT),
    }
    write_env_updates(updates, env_path=env_path)
    return get_mail_settings(env_path=env_path)

