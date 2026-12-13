def paise_to_rupees(paise):
    """Safely convert integer paise to float rupees."""
    return round((paise or 0) / 100.0, 2)


def rupees_to_paise(rupees):
    """Safely convert numeric rupees to integer paise."""
    try:
        return int(round(float(rupees) * 100))
    except (ValueError, TypeError):
        return 0


def normalize_datetime_str(dt_str):
    """Normalize ISO datetime-local strings (YYYY-MM-DDTHH:MM) into YYYY-MM-DD HH:MM."""
    if not dt_str:
        return dt_str
    s = str(dt_str).strip()
    if 'T' in s:
        s = s.replace('T', ' ')
    return s


def normalize_income_payment_status(raw_status):
    """Normalize input payment status strings to canonical 'Paid' or 'Not Paid'."""
    s = str(raw_status or 'Paid').strip().lower()
    if s in ('not paid', 'unpaid', 'pending'):
        return 'Not Paid'
    return 'Paid'


def to_bill_payment_status(income_status):
    """Convert canonical income status ('Paid'/'Not Paid') to bills table casing."""
    return 'PAID' if normalize_income_payment_status(income_status) == 'Paid' else 'NOT PAID'


def parse_positive_int(raw_val, default=1, min_val=1, max_val=None):
    """Parse an integer query parameter with safe bounds and fallback."""
    try:
        val = int(raw_val)
    except (TypeError, ValueError):
        val = default
    if min_val is not None and val < min_val:
        val = min_val
    if max_val is not None and val > max_val:
        val = max_val
    return val


def parse_csv_list(raw_val):
    """Parse a comma-separated query string into a stripped list or None."""
    if not raw_val:
        return None
    items = [item.strip() for item in str(raw_val).split(',') if item.strip()]
    return items or None

