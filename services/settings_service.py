from repositories import get_db
from utils.formatters import paise_to_rupees, rupees_to_paise


def get_shop_settings():
    """Retrieve single-row shop settings and default service rates."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT * FROM settings WHERE id = 1;")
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
                "default_xerox_rate": 1.5,
                "default_binding_rate": 60.0,
            }
        return {
            "shop_name": s['shop_name'],
            "tagline": s['tagline'],
            "address": s['address'],
            "phone": s['phone'],
            "bill_prefix": s['bill_prefix'],
            "tax_invoiced": bool(s['tax_invoiced']),
            "gst_number": s['gst_number'],
            "default_xerox_rate": paise_to_rupees(s['default_xerox_rate_paise']),
            "default_binding_rate": paise_to_rupees(s['default_binding_rate_paise']),
        }


def update_shop_settings(data):
    """Update shop branding information, bill prefix, GST number, and default rates."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("SELECT default_xerox_rate_paise, default_binding_rate_paise FROM settings WHERE id = 1;")
        curr = cursor.fetchone()
        curr_xerox = curr['default_xerox_rate_paise'] if curr else 150
        curr_binding = curr['default_binding_rate_paise'] if curr else 6000

        xerox_paise = (
            rupees_to_paise(data['default_xerox_rate'])
            if ('default_xerox_rate' in data and data['default_xerox_rate'] is not None)
            else curr_xerox
        )
        binding_paise = (
            rupees_to_paise(data['default_binding_rate'])
            if ('default_binding_rate' in data and data['default_binding_rate'] is not None)
            else curr_binding
        )

        cursor.execute(
            """
            UPDATE settings SET
                shop_name = ?,
                tagline = ?,
                address = ?,
                phone = ?,
                bill_prefix = ?,
                gst_number = ?,
                default_xerox_rate_paise = ?,
                default_binding_rate_paise = ?
            WHERE id = 1;
            """,
            (
                data.get('shop_name', 'Sri Sakthi Xerox'),
                data.get('tagline', ''),
                data.get('address', ''),
                data.get('phone', ''),
                data.get('bill_prefix', 'BL'),
                data.get('gst_number', ''),
                xerox_paise,
                binding_paise,
            ),
        )
    return get_shop_settings()

