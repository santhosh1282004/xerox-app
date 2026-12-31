"""Generate Bill Pay desktop app icons (.png, .ico, .icns) using pure Pillow.

Uses the exact overlapping BP mark geometry and colors from
templates/partials/billpay_logo.html.
"""

import os
from PIL import Image, ImageDraw


ASSETS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets')


def _cubic_bezier(p0, p1, p2, p3, steps=40):
    pts = []
    for i in range(1, steps + 1):
        t = i / steps
        mt = 1.0 - t
        x = (mt ** 3) * p0[0] + 3 * (mt ** 2) * t * p1[0] + 3 * mt * (t ** 2) * p2[0] + (t ** 3) * p3[0]
        y = (mt ** 3) * p0[1] + 3 * (mt ** 2) * t * p1[1] + 3 * mt * (t ** 2) * p2[1] + (t ** 3) * p3[1]
        pts.append((x, y))
    return pts


def _scale_pt(pt, offset_x, offset_y, scale):
    return (offset_x + pt[0] * scale, offset_y + pt[1] * scale)


def _render_bp_icon(size=512):
    """Render a crisp 4x-supersampled BP rounded-square app icon."""
    hi = size * 4
    img = Image.new('RGBA', (hi, hi), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # White rounded square badge with subtle cool border
    pad = int(hi * 0.04)
    radius = int(hi * 0.22)
    draw.rounded_rectangle(
        [(pad, pad), (hi - pad, hi - pad)],
        radius=radius,
        fill=(255, 255, 255, 255),
        outline=(226, 232, 240, 255),
        width=max(2, int(hi * 0.012)),
    )

    # Map the 100x100 SVG coordinate box cleanly inside the badge
    scale = (hi * 0.72) / 100.0
    ox = (hi - 100.0 * scale) / 2.0
    oy = (hi - 100.0 * scale) / 2.0

    def sp(p):
        return _scale_pt(p, ox, oy, scale)

    # 1. B (bright blue #008CF0)
    b_poly = [sp((18, 8)), sp((43, 8))]
    b_poly += _cubic_bezier(sp((43, 8)), sp((56, 8)), sp((63, 14.5)), sp((63, 22)))
    b_poly += _cubic_bezier(sp((63, 22)), sp((63, 28.5)), sp((58, 33.5)), sp((50, 35)))
    b_poly += _cubic_bezier(sp((50, 35)), sp((59, 36.5)), sp((65, 42.5)), sp((65, 50.5)))
    b_poly += _cubic_bezier(sp((65, 50.5)), sp((65, 59.5)), sp((58, 66)), sp((44, 66)))
    b_poly.append(sp((18, 66)))
    draw.polygon(b_poly, fill=(0, 140, 240, 255))

    # 2. P (mint green #4BE6A1)
    p_poly = [sp((34, 35)), sp((60, 35))]
    p_poly += _cubic_bezier(sp((60, 35)), sp((75.5, 35)), sp((85, 44)), sp((85, 56.5)))
    p_poly += _cubic_bezier(sp((85, 56.5)), sp((85, 69)), sp((75.5, 78)), sp((60, 78)))
    p_poly.extend([sp((50, 78)), sp((50, 94)), sp((34, 94))])
    draw.polygon(p_poly, fill=(75, 230, 161, 255))

    # 3. Overlap region (dark navy blue #043B6E)
    ov_poly = [sp((34, 35)), sp((50, 35))]
    ov_poly += _cubic_bezier(sp((50, 35)), sp((59, 36.5)), sp((65, 42.5)), sp((65, 50.5)))
    ov_poly += _cubic_bezier(sp((65, 50.5)), sp((65, 59.5)), sp((58, 66)), sp((44, 66)))
    ov_poly.append(sp((34, 66)))
    draw.polygon(ov_poly, fill=(4, 59, 110, 255))

    return img.resize((size, size), getattr(Image, 'Resampling', Image).LANCZOS)


def main():
    os.makedirs(ASSETS_DIR, exist_ok=True)
    icon_512 = _render_bp_icon(512)

    png_path = os.path.join(ASSETS_DIR, 'billpay.png')
    ico_path = os.path.join(ASSETS_DIR, 'billpay.ico')
    icns_path = os.path.join(ASSETS_DIR, 'billpay.icns')

    icon_512.save(png_path, format='PNG')
    icon_512.save(
        ico_path,
        format='ICO',
        sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    icon_512.save(icns_path, format='ICNS')

    print(f'Created: {png_path}')
    print(f'Created: {ico_path}')
    print(f'Created: {icns_path}')


if __name__ == '__main__':
    main()

