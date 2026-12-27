"""Admin shop settings (admin_settings table) and UI preferences (ui_settings table)."""

import datetime
from config import DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT
from repositories import get_db

_VALID_FONTS = ('default', 'lato', 'roboto')
_VALID_SIZES = ('xs', 'sm', 'md', 'lg', 'xl')
_VALID_MODES = ('light', 'dark', 'auto')
_VALID_ACCENTS = ('blue', 'crimson', 'emerald', 'amber', 'purple', 'orange')
_VALID_LANGS = ('en', 'ta', 'hi')


def get_shop_settings():
    """Retrieve single-row shop & terminal settings from admin_settings."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM admin_settings WHERE id = 1;")
        s = cursor.fetchone()
        if not s:
            return {
                "shop_name": "Sri Sakthi Xerox",
                "tagline": "",
                "address": "",
                "phone": "",
                "bill_prefix": "BL",
                "tax_invoiced": True,
                "gst_number": "",
                "printer_model": "PrimeLink C9070",
                "terminal_id": "Admin Terminal #04",
                "mail_email": "",
                "smtp_host": DEFAULT_SMTP_HOST,
                "smtp_port": DEFAULT_SMTP_PORT,
            }
        return {
            "shop_name": s['shop_name'],
            "tagline": s['tagline'] or '',
            "address": s['address'] or '',
            "phone": s['phone'] or '',
            "bill_prefix": s['bill_prefix'] or 'BL',
            "tax_invoiced": bool(s['tax_invoiced']),
            "gst_number": s['gst_number'] or '',
            "printer_model": s['printer_model'] or 'PrimeLink C9070',
            "terminal_id": s['terminal_id'] or 'Admin Terminal #04',
            "mail_email": s['mail_email'] or '',
            "smtp_host": s['smtp_host'] or DEFAULT_SMTP_HOST,
            "smtp_port": int(s['smtp_port'] or DEFAULT_SMTP_PORT),
        }


def update_shop_settings(data):
    """Update shop branding, bill prefix, GST, printer model, and terminal ID in admin_settings."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM admin_settings WHERE id = 1;")
        curr = cursor.fetchone()

        shop_name = (data.get('shop_name') if data.get('shop_name') is not None else (curr['shop_name'] if curr else 'Sri Sakthi Xerox')).strip()
        tagline = (data.get('tagline') if data.get('tagline') is not None else (curr['tagline'] if curr else '')).strip()
        address = (data.get('address') if data.get('address') is not None else (curr['address'] if curr else '')).strip()
        phone = (data.get('phone') if data.get('phone') is not None else (curr['phone'] if curr else '')).strip()
        bill_prefix = (data.get('bill_prefix') if data.get('bill_prefix') is not None else (curr['bill_prefix'] if curr else 'BL')).strip() or 'BL'
        gst_number = (data.get('gst_number') if data.get('gst_number') is not None else (curr['gst_number'] if curr else '')).strip()
        printer_model = (data.get('printer_model') if data.get('printer_model') is not None else (curr['printer_model'] if curr else 'PrimeLink C9070')).strip() or 'PrimeLink C9070'
        terminal_id = (data.get('terminal_id') if data.get('terminal_id') is not None else (curr['terminal_id'] if curr else 'Admin Terminal #04')).strip() or 'Admin Terminal #04'

        cursor.execute(
            """
            UPDATE admin_settings SET
                shop_name = ?,
                tagline = ?,
                address = ?,
                phone = ?,
                bill_prefix = ?,
                gst_number = ?,
                printer_model = ?,
                terminal_id = ?
            WHERE id = 1;
            """,
            (shop_name, tagline, address, phone, bill_prefix, gst_number, printer_model, terminal_id),
        )
    return get_shop_settings()


def sync_mail_metadata_to_admin(mail_email, smtp_host, smtp_port):
    """Mirror non-secret mail settings into admin_settings (password stays strictly in .env)."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute(
            """
            UPDATE admin_settings SET
                mail_email = ?,
                smtp_host = ?,
                smtp_port = ?
            WHERE id = 1;
            """,
            (
                (mail_email or '').strip(),
                (smtp_host or DEFAULT_SMTP_HOST).strip() or DEFAULT_SMTP_HOST,
                int(smtp_port) if str(smtp_port).strip().isdigit() else DEFAULT_SMTP_PORT,
            ),
        )


def get_ui_settings():
    """Retrieve UI appearance & text preferences from ui_settings table."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM ui_settings WHERE id = 1;")
        r = cursor.fetchone()
        if not r:
            return {
                "font_family": "default",
                "text_size": "md",
                "text_spacing": 2,
                "ui_mode": "light",
                "accent_color": "blue",
                "high_contrast": False,
                "language": "en",
                "updated_at": "",
            }
        return {
            "font_family": r['font_family'] or 'default',
            "text_size": r['text_size'] or 'md',
            "text_spacing": int(r['text_spacing'] or 2),
            "ui_mode": r['ui_mode'] or 'light',
            "accent_color": r['accent_color'] or 'blue',
            "high_contrast": bool(r['high_contrast']),
            "language": r['language'] or 'en',
            "updated_at": r['updated_at'] or '',
        }


def update_ui_settings(data):
    """Persist partial or full UI appearance & typography settings into ui_settings."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM ui_settings WHERE id = 1;")
        curr = cursor.fetchone()

        font_family = data.get('font_family', curr['font_family'] if curr else 'default')
        if font_family not in _VALID_FONTS:
            font_family = curr['font_family'] if curr else 'default'

        text_size = data.get('text_size', curr['text_size'] if curr else 'md')
        if text_size not in _VALID_SIZES:
            text_size = curr['text_size'] if curr else 'md'

        try:
            text_spacing = int(data.get('text_spacing', curr['text_spacing'] if curr else 2))
        except (TypeError, ValueError):
            text_spacing = int(curr['text_spacing']) if curr else 2
        text_spacing = max(1, min(7, text_spacing))

        ui_mode = data.get('ui_mode', curr['ui_mode'] if curr else 'light')
        if ui_mode not in _VALID_MODES:
            ui_mode = curr['ui_mode'] if curr else 'light'

        accent_color = data.get('accent_color', curr['accent_color'] if curr else 'blue')
        if accent_color not in _VALID_ACCENTS:
            accent_color = curr['accent_color'] if curr else 'blue'

        high_contrast = (
            (1 if data.get('high_contrast') else 0)
            if ('high_contrast' in data and data.get('high_contrast') is not None)
            else (int(curr['high_contrast']) if curr else 0)
        )

        language = data.get('language', curr['language'] if curr else 'en')
        if language not in _VALID_LANGS:
            language = curr['language'] if curr else 'en'

        now_str = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
        cursor.execute(
            """
            INSERT INTO ui_settings (
                id, font_family, text_size, text_spacing, ui_mode,
                accent_color, high_contrast, language, updated_at
            ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                font_family = excluded.font_family,
                text_size = excluded.text_size,
                text_spacing = excluded.text_spacing,
                ui_mode = excluded.ui_mode,
                accent_color = excluded.accent_color,
                high_contrast = excluded.high_contrast,
                language = excluded.language,
                updated_at = excluded.updated_at;
            """,
            (font_family, text_size, text_spacing, ui_mode, accent_color, high_contrast, language, now_str),
        )
    return get_ui_settings()
