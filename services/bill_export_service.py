import base64
import io
import os
import re
import smtplib
import textwrap
from email.message import EmailMessage
from PIL import Image, ImageDraw, ImageFont
from config import ASSETS_DIR, SHOP_LOGO_PATH, DEFAULT_SMTP_HOST, DEFAULT_SMTP_PORT
from services.env_service import read_env_dict, get_mail_settings

_BUNDLED_FONT_DIR = os.path.join(ASSETS_DIR, 'fonts')
_FONT_REG_CANDIDATES = [
    os.path.join(_BUNDLED_FONT_DIR, 'NotoSans-Regular.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
    r'C:\Windows\Fonts\segoeui.ttf',
    r'C:\Windows\Fonts\arial.ttf',
    '/System/Library/Fonts/Supplemental/Arial.ttf',
    '/Library/Fonts/Arial.ttf',
]
_FONT_BOLD_CANDIDATES = [
    os.path.join(_BUNDLED_FONT_DIR, 'NotoSans-Bold.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf',
    '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
    r'C:\Windows\Fonts\segoeuib.ttf',
    r'C:\Windows\Fonts\arialbd.ttf',
    '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
    '/Library/Fonts/Arial Bold.ttf',
]
_FONT_MONO_CANDIDATES = [
    os.path.join(_BUNDLED_FONT_DIR, 'DejaVuSansMono.ttf'),
    '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
    os.path.join(_BUNDLED_FONT_DIR, 'NotoSans-Regular.ttf'),
    '/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf',
    r'C:\Windows\Fonts\consola.ttf',
    '/System/Library/Fonts/Supplemental/Courier New.ttf',
]


def _load_font(candidates, size):
    for path in candidates:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except Exception:
                continue
    return ImageFont.load_default()


def _fit_font(draw, candidates, max_size, min_size, text, max_width):
    size = max_size
    while size > min_size:
        font = _load_font(candidates, size)
        try:
            w = draw.textlength(text, font=font)
        except Exception:
            w = len(text) * (size * 0.6)
        if w <= max_width:
            return font
        size -= 1
    return _load_font(candidates, min_size)


def _format_inr(amount):
    val = float(amount or 0)
    neg = val < 0
    s = f"{abs(val):.2f}"
    whole, dec = s.split('.')
    if len(whole) > 3:
        last3 = whole[-3:]
        rest = whole[:-3]
        groups = []
        while len(rest) > 2:
            groups.append(rest[-2:])
            rest = rest[:-2]
        if rest:
            groups.append(rest)
        whole = ','.join(reversed(groups)) + ',' + last3
    return f"{'-' if neg else ''}₹{whole}.{dec}"


def _format_bill_payment_line(bill):
    raw_status = str(bill.get('payment_status') or 'PAID').strip().upper()
    method = str(bill.get('payment_method') or 'Cash').strip()
    if raw_status == 'CANCELLED':
        return 'Status: CANCELLED', '#DC2626', True
    if raw_status in ('NOT PAID', 'UNPAID', 'PENDING'):
        return 'Payment Pending', '#D97706', False
    return f"Paid by {method}", '#059669', False


def _draw_dashed_line(draw, x1, x2, y, color='#334155', dash=8, gap=6, width=2):
    x = x1
    while x < x2:
        draw.line([(x, y), (min(x + dash, x2), y)], fill=color, width=width)
        x += dash + gap


def _decode_client_image_b64(client_image_b64):
    if not client_image_b64 or not isinstance(client_image_b64, str):
        return None
    raw = client_image_b64.strip()
    if ',' in raw and raw.lower().startswith('data:image'):
        raw = raw.split(',', 1)[1]
    img_bytes = base64.b64decode(raw)
    with Image.open(io.BytesIO(img_bytes)) as im:
        out = io.BytesIO()
        im.save(out, format='PNG')
        return out.getvalue()


def render_bill_to_image_bytes(bill, client_image_b64=None):
    """
    Step 1 of Bill Export: Convert bill into a crisp high-resolution PNG image.
    Uses client-rendered canvas PNG if provided, or renders deterministically via Pillow.
    """
    if client_image_b64:
        decoded = _decode_client_image_b64(client_image_b64)
        if decoded:
            return decoded

    width = 760
    pad_x = 44
    inner_w = width - 2 * pad_x

    f_title = _load_font(_FONT_BOLD_CANDIDATES, 22)
    f_sub = _load_font(_FONT_REG_CANDIDATES, 15)
    f_bold = _load_font(_FONT_BOLD_CANDIDATES, 16)
    f_reg = _load_font(_FONT_REG_CANDIDATES, 16)
    f_small = _load_font(_FONT_REG_CANDIDATES, 14)
    f_total = _load_font(_FONT_BOLD_CANDIDATES, 22)

    shop = bill.get('shop') or {}
    addr_lines = textwrap.wrap(shop.get('address') or '', width=58) or ['']
    items = bill.get('items') or []

    # Prepare wrapped item rows to compute exact dynamic height (hard-breaks long unspaced text)
    rendered_items = []
    for it in items:
        prefix = f"[{it['product_code']}] " if it.get('product_code') else ''
        label = f"{prefix}{it.get('item_name') or 'Item'}"
        wrapped = textwrap.wrap(label, width=26, break_long_words=True, break_on_hyphens=True) or ['Item']
        rendered_items.append((wrapped, it))

    cust_raw = f"Customer: {bill.get('customer_name') or 'Walk-in Customer'}"
    if bill.get('customer_email'):
        cust_raw += f" ({bill['customer_email']})"
    cust_lines = textwrap.wrap(cust_raw, width=56, break_long_words=True, break_on_hyphens=True) or ['Customer: Walk-in Customer']
    pay_text, pay_color, is_cancelled = _format_bill_payment_line(bill)

    logo_h = 0
    logo_img = None
    if os.path.exists(SHOP_LOGO_PATH):
        try:
            with Image.open(SHOP_LOGO_PATH) as raw_logo:
                ratio = 120.0 / raw_logo.height
                new_w = min(int(raw_logo.width * ratio), 340)
                new_h = int(raw_logo.height * (new_w / raw_logo.width))
                logo_img = raw_logo.convert('RGBA').resize((new_w, new_h), getattr(Image, 'Resampling', Image).LANCZOS)
                logo_h = new_h + 14
        except Exception:
            logo_img = None

    est_height = 240 + logo_h + len(addr_lines) * 22 + len(cust_lines) * 22 + (36 if is_cancelled else 0)
    for wrapped, _ in rendered_items:
        est_height += max(1, len(wrapped)) * 24 + 10
    est_height += 260

    img = Image.new('RGB', (width, est_height), '#FFFFFF')
    draw = ImageDraw.Draw(img)

    # Subtle outer receipt border
    draw.rectangle([(16, 16), (width - 17, est_height - 17)], outline='#CBD5E1', width=2)

    y = 38
    if logo_img:
        lx = (width - logo_img.width) // 2
        img.paste(logo_img, (lx, y), logo_img)
        y += logo_img.height + 10
    else:
        shop_name = shop.get('name') or 'Bill Pay'
        draw.text((width // 2, y), shop_name, fill='#0F172A', font=f_title, anchor='mt')
        y += 30

    for line in addr_lines:
        draw.text((width // 2, y), line, fill='#475569', font=f_small, anchor='mt')
        y += 20

    contact_parts = []
    if shop.get('phone'):
        contact_parts.append(f"Ph: {shop['phone']}")
    if shop.get('gst_number'):
        contact_parts.append(f"GST: {shop['gst_number']}")
    if contact_parts:
        draw.text((width // 2, y), '  |  '.join(contact_parts), fill='#475569', font=f_small, anchor='mt')
        y += 24

    y += 4
    draw.text((width // 2, y), f"TAX INVOICE: {bill.get('bill_number', '')}", fill='#312E81', font=f_title, anchor='mt')
    y += 32
    if is_cancelled:
        draw.rectangle([(width // 2 - 110, y), (width // 2 + 110, y + 28)], fill='#FEF2F2', outline='#DC2626', width=2)
        draw.text((width // 2, y + 6), "CANCELLED BILL", fill='#DC2626', font=f_bold, anchor='mt')
        y += 38

    _draw_dashed_line(draw, pad_x, width - pad_x, y, color='#64748B')
    y += 16

    # Metadata row
    draw.text((pad_x, y), f"Date: {bill.get('created_at', '')}", fill='#334155', font=f_small)
    draw.text((width - pad_x, y), f"Ph: {bill.get('customer_phone') or '—'}", fill='#334155', font=f_small, anchor='rt')
    y += 24

    for cline in cust_lines:
        draw.text((pad_x, y), cline, fill='#0F172A', font=f_bold)
        y += 22
    y += 8

    draw.line([(pad_x, y), (width - pad_x, y)], fill='#CBD5E1', width=2)
    y += 14

    # Table Header
    col_item = pad_x
    col_qty = pad_x + int(inner_w * 0.50)
    col_rate = pad_x + int(inner_w * 0.72)
    col_total = width - pad_x

    draw.text((col_item, y), "ITEM", fill='#475569', font=f_bold)
    draw.text((col_qty, y), "QTY", fill='#475569', font=f_bold, anchor='mt')
    draw.text((col_rate, y), "RATE", fill='#475569', font=f_bold, anchor='rt')
    draw.text((col_total, y), "TOTAL", fill='#475569', font=f_bold, anchor='rt')
    y += 26
    _draw_dashed_line(draw, pad_x, width - pad_x, y, color='#64748B')
    y += 14

    # Table Rows (auto-shrink Rate/Total font for very large amounts)
    for wrapped, it in rendered_items:
        rate_str = _format_inr(it.get('rate', 0))
        tot_str = _format_inr(it.get('line_total', 0))
        f_cell_rate = _fit_font(draw, _FONT_REG_CANDIDATES, 15, 10, rate_str, int(inner_w * 0.21))
        f_cell_tot = _fit_font(draw, _FONT_BOLD_CANDIDATES, 15, 10, tot_str, int(inner_w * 0.26))
        for idx, line in enumerate(wrapped):
            draw.text((col_item, y), line, fill='#0F172A', font=f_reg)
            if idx == 0:
                draw.text((col_qty, y), str(it.get('quantity', 1)), fill='#0F172A', font=f_reg, anchor='mt')
                draw.text((col_rate, y), rate_str, fill='#334155', font=f_cell_rate, anchor='rt')
                draw.text((col_total, y), tot_str, fill='#0F172A', font=f_cell_tot, anchor='rt')
            y += 24
        y += 8

    y += 6
    _draw_dashed_line(draw, pad_x, width - pad_x, y, color='#64748B')
    y += 16

    # Totals (auto-fit font so huge values never collide with label)
    max_val_w = int(inner_w * 0.68)
    sub_str = _format_inr(bill.get('subtotal', 0))
    draw.text((pad_x, y), "Subtotal:", fill='#475569', font=f_sub)
    draw.text((col_total, y), sub_str, fill='#0F172A', font=_fit_font(draw, _FONT_BOLD_CANDIDATES, 16, 11, sub_str, max_val_w), anchor='rt')
    y += 24

    if float(bill.get('discount', 0)) > 0:
        disc_str = f"-{_format_inr(bill['discount'])}"
        draw.text((pad_x, y), "Discount:", fill='#475569', font=f_sub)
        draw.text((col_total, y), disc_str, fill='#DC2626', font=_fit_font(draw, _FONT_BOLD_CANDIDATES, 16, 11, disc_str, max_val_w), anchor='rt')
        y += 24

    if float(bill.get('extra_charges', 0)) > 0:
        extra_str = f"+{_format_inr(bill['extra_charges'])}"
        draw.text((pad_x, y), "Extra / GST:", fill='#475569', font=f_sub)
        draw.text((col_total, y), extra_str, fill='#0F172A', font=_fit_font(draw, _FONT_BOLD_CANDIDATES, 16, 11, extra_str, max_val_w), anchor='rt')
        y += 24

    y += 4
    draw.line([(pad_x, y), (width - pad_x, y)], fill='#0F172A', width=2)
    y += 14

    grand_str = _format_inr(bill.get('total', 0))
    f_grand_val = _fit_font(draw, _FONT_BOLD_CANDIDATES, 22, 12, grand_str, int(inner_w * 0.65))
    draw.text((pad_x, y), "Grand Total:", fill='#0F172A', font=f_total)
    draw.text((col_total, y), grand_str, fill='#DC2626' if is_cancelled else '#059669', font=f_grand_val, anchor='rt')
    y += 42

    _draw_dashed_line(draw, pad_x, width - pad_x, y, color='#CBD5E1')
    y += 18

    draw.text((width // 2, y), pay_text, fill=pay_color, font=f_bold, anchor='mt')
    y += 24
    shop_display = shop.get('name') or 'Bill Pay'
    draw.text((width // 2, y), f"Thank you for choosing {shop_display}! Please visit again.", fill='#64748B', font=f_small, anchor='mt')
    y += 38

    # Crop accurately to content height
    final_h = min(est_height, max(y + 12, 320))
    cropped = img.crop((0, 0, width, final_h))
    # Re-draw bottom border neatly after crop
    c_draw = ImageDraw.Draw(cropped)
    c_draw.rectangle([(16, 16), (width - 17, final_h - 17)], outline='#CBD5E1', width=2)

    out = io.BytesIO()
    cropped.save(out, format='PNG')
    return out.getvalue()


def convert_image_to_pdf_bytes(image_bytes):
    """
    Step 2 of Bill Export: Convert a rendered bill PNG/JPEG image into a PDF document.
    Composites alpha onto white background before saving as a crisp PDF via Pillow.
    """
    with Image.open(io.BytesIO(image_bytes)) as im:
        if im.mode in ('RGBA', 'LA') or (im.mode == 'P' and 'transparency' in im.info):
            rgba = im.convert('RGBA')
            bg = Image.new('RGB', rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.split()[3])
            rgb_img = bg
        else:
            rgb_img = im.convert('RGB')

        pdf_out = io.BytesIO()
        rgb_img.save(pdf_out, format='PDF', resolution=150.0)
        return pdf_out.getvalue()


def _is_valid_email(email):
    return bool(email and re.match(r'^[^@\s]+@[^@\s]+\.[^@\s]+$', email.strip()))


def send_bill_pdf_email(bill, recipient_email, pdf_bytes):
    """
    Step 3 of Bill Export: Send the image-converted PDF invoice.
    Uses Google Gmail API (OAuth2, no App Password) when connected,
    or falls back to SMTP credentials stored in .env.
    """
    recipient = (recipient_email or '').strip()
    if not _is_valid_email(recipient):
        raise ValueError("Please enter a valid recipient email address.")

    from services.google_service import get_google_status, is_google_connected, send_email_via_gmail

    shop_name = (bill.get('shop') or {}).get('name') or 'Bill Pay'
    bill_number = bill.get('bill_number') or f"BILL-{bill.get('id', '')}"
    cust_name = bill.get('customer_name') or 'Customer'
    total_amt = float(bill.get('total') or 0)

    google_connected = is_google_connected()
    google_email = (get_google_status().get('email') or '').strip() if google_connected else ''

    mail_cfg = get_mail_settings()
    env_dict = read_env_dict()
    sender_email = google_email or (mail_cfg.get('mail_email') or '').strip()
    sender_password = env_dict.get('MAIL_PASSWORD') or os.environ.get('MAIL_PASSWORD', '')
    smtp_host = (mail_cfg.get('smtp_host') or DEFAULT_SMTP_HOST).strip()
    smtp_port = int(mail_cfg.get('smtp_port') or DEFAULT_SMTP_PORT)

    if not google_connected and (not sender_email or not sender_password):
        raise ValueError("Please sign in with Google in My Shop (or configure SMTP Mail ID & Password).")

    msg = EmailMessage()
    msg['Subject'] = f"Invoice {bill_number} from {shop_name}"
    msg['From'] = f"{shop_name} <{sender_email}>" if sender_email else shop_name
    msg['To'] = recipient

    text_body = (
        f"Hello {cust_name},\n\n"
        f"Thank you for visiting {shop_name}.\n"
        f"Please find attached your invoice {bill_number} dated {bill.get('created_at', '')} "
        f"for ₹{total_amt:.2f} ({bill.get('payment_status', 'PAID')}).\n\n"
        f"Best regards,\n{shop_name}\n"
        f"{(bill.get('shop') or {}).get('phone', '')}"
    )
    msg.set_content(text_body)

    filename = f"{bill_number}.pdf".replace('/', '_')
    msg.add_attachment(pdf_bytes, maintype='application', subtype='pdf', filename=filename)

    if google_connected:
        used_email = send_email_via_gmail(msg)
        return {
            "sent_to": recipient,
            "from": used_email or sender_email,
            "filename": filename,
            "provider": "gmail_oauth",
        }

    if smtp_port == 465:
        with smtplib.SMTP_SSL(smtp_host, smtp_port, timeout=20) as server:
            server.login(sender_email, sender_password)
            server.send_message(msg)
    else:
        with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as server:
            server.ehlo()
            if server.has_extn('starttls'):
                server.starttls()
                server.ehlo()
            server.login(sender_email, sender_password)
            server.send_message(msg)

    return {
        "sent_to": recipient,
        "from": sender_email,
        "filename": filename,
    }

