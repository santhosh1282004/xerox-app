"""Modern 3-sheet Excel (.xlsx) analytics report generator using XlsxWriter."""

import datetime
import io
import re
import xlsxwriter

from repositories import get_db
from services.analysis_service import get_analysis_data
from services.settings_service import get_shop_settings
from utils.formatters import paise_to_rupees

_SAFE_HEX_RE = re.compile(r'^#[0-9A-Fa-f]{6}$')
_DEFAULT_BAR_COLORS = (
    '#2563EB', '#10B981', '#F59E0B', '#7C3AED',
    '#EF4444', '#0D9488', '#EC4899', '#64748B',
)


def _safe_hex(color, fallback='#2563EB'):
    c = str(color or '').strip()
    return c.upper() if _SAFE_HEX_RE.match(c) else fallback


def _safe_filename_part(val):
    return re.sub(r'[^0-9A-Za-z_-]+', '_', str(val or '')).strip('_') or 'all'


def _fetch_income_rows(start_date, end_date, stream_filters=None):
    conditions = [
        "i.created_at >= ?",
        "i.created_at <= ?",
        "UPPER(COALESCE(i.payment_status, 'PAID')) != 'CANCELLED'",
    ]
    params = [f"{start_date} 00:00:00", f"{end_date} 23:59:59"]
    if stream_filters:
        placeholders = ",".join(["?"] * len(stream_filters))
        conditions.append(f"i.income_type_name IN ({placeholders})")
        params.extend(list(stream_filters))

    sql = f"""
        SELECT i.tx_number, i.created_at, i.bill_id, i.income_type_name,
               i.amount_paise, i.payment_method, i.payment_status, i.description
        FROM income i
        WHERE {' AND '.join(conditions)}
        ORDER BY i.created_at DESC, i.id DESC;
    """
    with get_db() as conn:
        return conn.execute(sql, params).fetchall()


def _fetch_expense_rows(start_date, end_date):
    sql = """
        SELECT exp_number, expense_date, category, amount_paise, payment_method, description
        FROM expense
        WHERE expense_date >= ? AND expense_date <= ?
        ORDER BY expense_date DESC, id DESC;
    """
    with get_db() as conn:
        return conn.execute(sql, (f"{start_date} 00:00:00", f"{end_date} 23:59:59")).fetchall()


def build_analysis_excel(
    start_date=None,
    end_date=None,
    preset='month',
    stream_filters=None,
    trajectory_mode='weekly',
):
    """Build a styled 3-sheet Excel workbook (Dashboard, Income & Billing, Spending Details).

    Returns (bytes_data, download_filename).
    """
    mode = trajectory_mode if trajectory_mode in ('daily', 'weekly', 'monthly') else 'weekly'
    data = get_analysis_data(
        start_date=start_date,
        end_date=end_date,
        preset=preset,
        stream_filters=stream_filters,
        trajectory_mode=mode,
    )
    period = data.get('period', {})
    p_start = period.get('start') or ''
    p_end = period.get('end') or ''

    shop = get_shop_settings() or {}
    shop_name = (shop.get('shop_name') or 'Sri Sakthi Xerox').strip()

    income_rows = _fetch_income_rows(p_start, p_end, stream_filters=stream_filters)
    expense_rows = _fetch_expense_rows(p_start, p_end)

    kpis = data['kpis']
    velocity = data['velocity']
    traj_points = (data.get('trajectory') or {}).get('points') or []
    stream_yield = data.get('stream_yield') or {}
    spending_breakdown = data.get('spending_breakdown') or []

    output = io.BytesIO()
    wb = xlsxwriter.Workbook(output, {'in_memory': True})
    wb.set_properties({
        'title': f'{shop_name} — Income Analysis ({p_start} to {p_end})',
        'author': shop_name,
        'subject': 'Income Analysis, Billing & Spending Report',
    })

    # Shared palette & formats
    font_name = 'Calibri'
    fmt_banner_title = wb.add_format({
        'font_name': font_name, 'font_size': 18, 'bold': True,
        'font_color': '#FFFFFF', 'bg_color': '#0F172A',
        'align': 'left', 'valign': 'vcenter', 'indent': 1,
    })
    fmt_banner_sub = wb.add_format({
        'font_name': font_name, 'font_size': 10,
        'font_color': '#CBD5E1', 'bg_color': '#1E293B',
        'align': 'left', 'valign': 'vcenter', 'indent': 1,
    })
    fmt_section_hdr = wb.add_format({
        'font_name': font_name, 'font_size': 11, 'bold': True,
        'font_color': '#0F172A', 'bg_color': '#E2E8F0',
        'align': 'left', 'valign': 'vcenter', 'indent': 1,
        'top': 1, 'bottom': 1, 'left': 1, 'right': 1,
        'top_color': '#CBD5E1', 'bottom_color': '#CBD5E1',
        'left_color': '#CBD5E1', 'right_color': '#CBD5E1',
    })

    def _kpi_formats(accent_hex, bg_hex, val_hex, num_fmt):
        return (
            wb.add_format({'bg_color': accent_hex, 'top': 1, 'left': 1, 'right': 1, 'border_color': accent_hex}),
            wb.add_format({
                'font_name': font_name, 'font_size': 9, 'bold': True,
                'font_color': '#475569', 'bg_color': bg_hex,
                'align': 'left', 'valign': 'vcenter', 'indent': 1,
                'left': 1, 'right': 1, 'left_color': '#E2E8F0', 'right_color': '#E2E8F0',
            }),
            wb.add_format({
                'font_name': font_name, 'font_size': 19, 'bold': True,
                'font_color': val_hex, 'bg_color': bg_hex,
                'align': 'left', 'valign': 'vcenter', 'indent': 1,
                'num_format': num_fmt,
                'left': 1, 'right': 1, 'left_color': '#E2E8F0', 'right_color': '#E2E8F0',
            }),
            wb.add_format({
                'font_name': font_name, 'font_size': 9, 'italic': True,
                'font_color': '#64748B', 'bg_color': bg_hex,
                'align': 'left', 'valign': 'vcenter', 'indent': 1,
                'bottom': 1, 'left': 1, 'right': 1,
                'bottom_color': '#CBD5E1', 'left_color': '#E2E8F0', 'right_color': '#E2E8F0',
            }),
        )

    is_loss = float(kpis.get('total_profit', 0)) < 0
    money_fmt = '₹#,##0.00;[Red]-₹#,##0.00'
    int_fmt = '#,##0'
    dec1_fmt = '#,##0.0'
    pct_fmt = '0.0"%"'

    # ------------------------------------------------------------------
    # WORKSHEETS (3 visible tabs + 1 hidden ChartData tab)
    # ------------------------------------------------------------------
    ws_dash = wb.add_worksheet('Dashboard')
    ws_inc = wb.add_worksheet('Income & Billing')
    ws_exp = wb.add_worksheet('Spending Details')
    ws_data = wb.add_worksheet('ChartData')
    ws_data.hide()

    ws_dash.set_tab_color('#0F172A')
    ws_inc.set_tab_color('#059669')
    ws_exp.set_tab_color('#DC2626')

    # ------------------------------------------------------------------
    # POPULATE HIDDEN ChartData SHEET
    # ------------------------------------------------------------------
    ws_data.write_row(0, 0, ['Label', 'Revenue', 'Spending', 'Profit', 'People'])
    if traj_points:
        for idx, pt in enumerate(traj_points, start=1):
            ws_data.write(idx, 0, pt.get('label') or pt.get('bucket') or f'P{idx}')
            ws_data.write_number(idx, 1, float(pt.get('revenue', 0)))
            ws_data.write_number(idx, 2, float(pt.get('spend', 0)))
            ws_data.write_number(idx, 3, float(pt.get('profit', 0)))
            ws_data.write_number(idx, 4, int(pt.get('people', 0)))
        traj_last_row = len(traj_points)
    else:
        ws_data.write_row(1, 0, ['No Data', 0.0, 0.0, 0.0, 0])
        traj_last_row = 1

    # Product Revenue table in cols G:I (cols 6..8)
    prod_items = sorted(
        ((k, v.get('amount', 0.0), _safe_hex(v.get('color'), _DEFAULT_BAR_COLORS[i % len(_DEFAULT_BAR_COLORS)]))
         for i, (k, v) in enumerate(stream_yield.items()) if float(v.get('amount', 0)) > 0),
        key=lambda x: x[1],
        reverse=True,
    )
    if not prod_items:
        prod_items = [('No Revenue', 0.0, '#94A3B8')]
    ws_data.write_row(0, 6, ['Service Type', 'Revenue', 'Color'])
    for idx, (name, amt, col_hex) in enumerate(prod_items, start=1):
        ws_data.write(idx, 6, name)
        ws_data.write_number(idx, 7, float(amt))
        ws_data.write(idx, 8, col_hex)
    prod_last_row = len(prod_items)

    # Spending Breakdown table in cols K:M (cols 10..12)
    spend_items = [
        (
            it.get('category') or 'Other',
            float(it.get('amount', 0)),
            _safe_hex(it.get('color'), _DEFAULT_BAR_COLORS[i % len(_DEFAULT_BAR_COLORS)]),
        )
        for i, it in enumerate(spending_breakdown)
        if float(it.get('amount', 0)) > 0
    ]
    if not spend_items:
        spend_items = [('No Spending', 0.0, '#94A3B8')]
    ws_data.write_row(0, 10, ['Category', 'Amount', 'Color'])
    for idx, (name, amt, col_hex) in enumerate(spend_items, start=1):
        ws_data.write(idx, 10, name)
        ws_data.write_number(idx, 11, float(amt))
        ws_data.write(idx, 12, col_hex)
    spend_last_row = len(spend_items)

    # ------------------------------------------------------------------
    # TAB 1: DASHBOARD (20 uniform columns A:T -> divides by 4, 5, and 2)
    # ------------------------------------------------------------------
    ws_dash.hide_gridlines(2)
    ws_dash.set_landscape()
    ws_dash.fit_to_pages(1, 1)
    ws_dash.set_margins(0.35, 0.35, 0.4, 0.4)
    ws_dash.set_column(0, 19, 7.9)

    gen_ts = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
    ws_dash.set_row(0, 34)
    ws_dash.set_row(1, 20)
    ws_dash.merge_range('A1:T1', f'{shop_name}  —  Income Analysis Dashboard', fmt_banner_title)
    ws_dash.merge_range(
        'A2:T2',
        f'Date Range: {p_start} to {p_end}   |   Trend View: {mode.capitalize()}   |   Generated: {gen_ts}',
        fmt_banner_sub,
    )
    ws_dash.set_row(2, 10)

    # 4 Big KPI Cards (each spans 5 columns: A:E, F:J, K:O, P:T)
    ws_dash.set_row(3, 5)
    ws_dash.set_row(4, 20)
    ws_dash.set_row(5, 32)
    ws_dash.set_row(6, 18)

    p_pct = float(kpis.get('profit_pct', 0))
    s_pct = float(kpis.get('spend_pct', 0))
    r_pct = float(kpis.get('rev_pct', 0))

    kpi_cards = [
        (
            0, 4,
            'TOTAL PROFIT' if not is_loss else 'TOTAL PROFIT (LOSS)',
            float(kpis.get('total_profit', 0)),
            f'{"+" if p_pct > 0 else ""}{p_pct}% vs prior period',
            '#DC2626' if is_loss else '#10B981',
            '#FEF2F2' if is_loss else '#ECFDF5',
            '#B91C1C' if is_loss else '#047857',
            money_fmt,
        ),
        (
            5, 9,
            'TOTAL SPENDING',
            float(kpis.get('total_spend', 0)),
            f'{"+" if s_pct > 0 else ""}{s_pct}% expenses logged',
            '#EF4444', '#FFF1F2', '#BE123C', money_fmt,
        ),
        (
            10, 14,
            'TOTAL REVENUE',
            float(kpis.get('total_revenue', 0)),
            f'{"+" if r_pct > 0 else ""}{r_pct}% run-rate target',
            '#2563EB', '#EFF6FF', '#1D4ED8', money_fmt,
        ),
        (
            15, 19,
            'TOTAL PEOPLE',
            int(kpis.get('total_people', 0)),
            'Unique retail customers',
            '#7C3AED', '#F5F3FF', '#6D28D9', int_fmt,
        ),
    ]
    for c_start, c_end, label, val, sub, accent_hex, bg_hex, val_hex, nfmt in kpi_cards:
        f_bar, f_lbl, f_val, f_sub = _kpi_formats(accent_hex, bg_hex, val_hex, nfmt)
        ws_dash.merge_range(3, c_start, 3, c_end, '', f_bar)
        ws_dash.merge_range(4, c_start, 4, c_end, label, f_lbl)
        ws_dash.merge_range(5, c_start, 5, c_end, val, f_val)
        ws_dash.merge_range(6, c_start, 6, c_end, sub, f_sub)

    ws_dash.set_row(7, 12)

    # Operational Velocity Table (Daily | Weekly | Monthly)
    ws_dash.set_row(8, 22)
    ws_dash.merge_range('A9:T9', 'OPERATIONAL VELOCITY  —  AVERAGE METRICS (DAILY / WEEKLY / MONTHLY)', fmt_section_hdr)

    fmt_vel_th_left = wb.add_format({
        'font_name': font_name, 'font_size': 10, 'bold': True,
        'font_color': '#FFFFFF', 'bg_color': '#1E293B',
        'align': 'left', 'valign': 'vcenter', 'indent': 1, 'border': 1, 'border_color': '#334155',
    })
    fmt_vel_th = wb.add_format({
        'font_name': font_name, 'font_size': 10, 'bold': True,
        'font_color': '#FFFFFF', 'bg_color': '#1E293B',
        'align': 'right', 'valign': 'vcenter', 'border': 1, 'border_color': '#334155',
    })

    ws_dash.set_row(9, 22)
    ws_dash.merge_range(9, 0, 9, 4, 'Metric', fmt_vel_th_left)
    ws_dash.merge_range(9, 5, 9, 9, 'Daily Avg', fmt_vel_th)
    ws_dash.merge_range(9, 10, 9, 14, 'Weekly Avg', fmt_vel_th)
    ws_dash.merge_range(9, 15, 9, 19, 'Monthly Avg', fmt_vel_th)

    vel_d = velocity.get('daily') or {}
    vel_w = velocity.get('weekly') or {}
    vel_m = velocity.get('monthly') or {}
    vel_rows = [
        ('Avg Customers', vel_d.get('avg_customers', 0), vel_w.get('avg_customers', 0), vel_m.get('avg_customers', 0), dec1_fmt, False),
        ('Avg Revenue (₹)', vel_d.get('avg_revenue', 0), vel_w.get('avg_revenue', 0), vel_m.get('avg_revenue', 0), money_fmt, False),
        ('Avg Spending (₹)', vel_d.get('avg_spending', 0), vel_w.get('avg_spending', 0), vel_m.get('avg_spending', 0), money_fmt, False),
        ('Avg Profit (₹)', vel_d.get('avg_profit', 0), vel_w.get('avg_profit', 0), vel_m.get('avg_profit', 0), money_fmt, True),
        ('Avg Spend / Customer (₹)', vel_d.get('avg_spend_per_customer', 0), vel_w.get('avg_spend_per_customer', 0), vel_m.get('avg_spend_per_customer', 0), money_fmt, False),
        ('Profit Margin (%)', vel_d.get('profit_margin_pct', 0), vel_w.get('profit_margin_pct', 0), vel_m.get('profit_margin_pct', 0), pct_fmt, True),
    ]

    for r_off, (m_label, vd, vw, vm, nfmt, color_sign) in enumerate(vel_rows):
        row_idx = 10 + r_off
        ws_dash.set_row(row_idx, 20)
        stripe = '#F8FAFC' if r_off % 2 == 1 else '#FFFFFF'
        f_lbl = wb.add_format({
            'font_name': font_name, 'font_size': 10, 'bold': True,
            'font_color': '#1E293B', 'bg_color': stripe,
            'align': 'left', 'valign': 'vcenter', 'indent': 1,
            'border': 1, 'border_color': '#E2E8F0',
        })
        ws_dash.merge_range(row_idx, 0, row_idx, 4, m_label, f_lbl)

        for col_start, val in ((5, vd), (10, vw), (15, vm)):
            num_val = float(val or 0)
            txt_col = '#0F172A'
            if color_sign:
                txt_col = '#DC2626' if num_val < 0 else '#059669'
            f_num = wb.add_format({
                'font_name': font_name, 'font_size': 10, 'bold': color_sign,
                'font_color': txt_col, 'bg_color': stripe,
                'align': 'right', 'valign': 'vcenter', 'num_format': nfmt,
                'border': 1, 'border_color': '#E2E8F0',
            })
            ws_dash.merge_range(row_idx, col_start, row_idx, col_start + 4, num_val, f_num)

    ws_dash.set_row(16, 12)

    # Chart 1: Revenue, Spending & Profit Trend (Line Chart) — Left (A18)
    chart_trend = wb.add_chart({'type': 'line'})
    chart_trend.set_title({'name': f'Revenue, Spending & Profit Trend ({mode.capitalize()})', 'name_font': {'size': 11, 'bold': True, 'color': '#0F172A'}})
    for col_idx, name, color_hex in ((1, 'Revenue', '#2563EB'), (2, 'Spending', '#EF4444'), (3, 'Profit', '#10B981')):
        chart_trend.add_series({
            'name': ['ChartData', 0, col_idx],
            'categories': ['ChartData', 1, 0, traj_last_row, 0],
            'values': ['ChartData', 1, col_idx, traj_last_row, col_idx],
            'line': {'color': color_hex, 'width': 2.5},
            'marker': {'type': 'circle', 'size': 6, 'border': {'color': color_hex}, 'fill': {'color': '#FFFFFF'}},
            'smooth': True,
        })
    chart_trend.set_y_axis({'num_format': '₹#,##0', 'major_gridlines': {'visible': True, 'line': {'color': '#E2E8F0'}}})
    chart_trend.set_x_axis({'line': {'color': '#CBD5E1'}, 'label_position': 'low'})
    chart_trend.set_legend({'position': 'top'})
    chart_trend.set_chartarea({'border': {'color': '#CBD5E1'}, 'fill': {'color': '#FFFFFF'}})
    chart_trend.set_size({'width': 595, 'height': 310})
    ws_dash.insert_chart('A18', chart_trend, {'x_offset': 1, 'y_offset': 2})

    # Chart 2: Total People Trend (Line Chart) — Right (K18)
    chart_people = wb.add_chart({'type': 'line'})
    chart_people.set_title({'name': f'Total People Trend ({mode.capitalize()})', 'name_font': {'size': 11, 'bold': True, 'color': '#0F172A'}})
    chart_people.add_series({
        'name': ['ChartData', 0, 4],
        'categories': ['ChartData', 1, 0, traj_last_row, 0],
        'values': ['ChartData', 1, 4, traj_last_row, 4],
        'line': {'color': '#7C3AED', 'width': 2.5},
        'marker': {'type': 'diamond', 'size': 6, 'border': {'color': '#7C3AED'}, 'fill': {'color': '#7C3AED'}},
        'smooth': True,
        'data_labels': {'value': True, 'position': 'above', 'font': {'size': 8, 'color': '#5B21B6'}},
    })
    chart_people.set_y_axis({'num_format': '#,##0', 'major_gridlines': {'visible': True, 'line': {'color': '#E2E8F0'}}})
    chart_people.set_x_axis({'line': {'color': '#CBD5E1'}})
    chart_people.set_legend({'position': 'top'})
    chart_people.set_chartarea({'border': {'color': '#CBD5E1'}, 'fill': {'color': '#FFFFFF'}})
    chart_people.set_size({'width': 595, 'height': 310})
    ws_dash.insert_chart('K18', chart_people, {'x_offset': 6, 'y_offset': 2})

    # Chart 3: Product / Service Revenue (Column Bar Chart) — Left (A35)
    chart_prod = wb.add_chart({'type': 'column'})
    chart_prod.set_title({'name': 'Revenue by Product / Service', 'name_font': {'size': 11, 'bold': True, 'color': '#0F172A'}})
    prod_points = [{'fill': {'color': col_hex}, 'border': {'none': True}} for _, _, col_hex in prod_items]
    chart_prod.add_series({
        'name': 'Revenue (₹)',
        'categories': ['ChartData', 1, 6, prod_last_row, 6],
        'values': ['ChartData', 1, 7, prod_last_row, 7],
        'points': prod_points,
        'gap': 80,
        'data_labels': {'value': True, 'num_format': '₹#,##0', 'font': {'size': 8, 'color': '#334155'}},
    })
    chart_prod.set_y_axis({'num_format': '₹#,##0', 'major_gridlines': {'visible': True, 'line': {'color': '#E2E8F0'}}})
    chart_prod.set_x_axis({'line': {'color': '#CBD5E1'}})
    chart_prod.set_legend({'none': True})
    chart_prod.set_chartarea({'border': {'color': '#CBD5E1'}, 'fill': {'color': '#FFFFFF'}})
    chart_prod.set_size({'width': 595, 'height': 310})
    ws_dash.insert_chart('A35', chart_prod, {'x_offset': 1, 'y_offset': 2})

    # Chart 4: Spending Breakdown (Column Bar Chart) — Right (K35)
    chart_spend = wb.add_chart({'type': 'column'})
    chart_spend.set_title({'name': 'Spending Breakdown by Category', 'name_font': {'size': 11, 'bold': True, 'color': '#0F172A'}})
    spend_points = [{'fill': {'color': col_hex}, 'border': {'none': True}} for _, _, col_hex in spend_items]
    chart_spend.add_series({
        'name': 'Spending (₹)',
        'categories': ['ChartData', 1, 10, spend_last_row, 10],
        'values': ['ChartData', 1, 11, spend_last_row, 11],
        'points': spend_points,
        'gap': 80,
        'data_labels': {'value': True, 'num_format': '₹#,##0', 'font': {'size': 8, 'color': '#334155'}},
    })
    chart_spend.set_y_axis({'num_format': '₹#,##0', 'major_gridlines': {'visible': True, 'line': {'color': '#E2E8F0'}}})
    chart_spend.set_x_axis({'line': {'color': '#CBD5E1'}})
    chart_spend.set_legend({'none': True})
    chart_spend.set_chartarea({'border': {'color': '#CBD5E1'}, 'fill': {'color': '#FFFFFF'}})
    chart_spend.set_size({'width': 595, 'height': 310})
    ws_dash.insert_chart('K35', chart_spend, {'x_offset': 6, 'y_offset': 2})

    # ------------------------------------------------------------------
    # SHARED LEDGER STYLES FOR TABS 2 & 3
    # ------------------------------------------------------------------
    def _make_ledger_formats(hdr_hex, total_bg_hex, total_txt_hex):
        return {
            'title': wb.add_format({
                'font_name': font_name, 'font_size': 15, 'bold': True,
                'font_color': '#FFFFFF', 'bg_color': hdr_hex,
                'align': 'left', 'valign': 'vcenter', 'indent': 1,
            }),
            'sub': wb.add_format({
                'font_name': font_name, 'font_size': 9.5,
                'font_color': '#E2E8F0', 'bg_color': '#1E293B',
                'align': 'left', 'valign': 'vcenter', 'indent': 1,
            }),
            'th': wb.add_format({
                'font_name': font_name, 'font_size': 10, 'bold': True,
                'font_color': '#FFFFFF', 'bg_color': hdr_hex,
                'align': 'left', 'valign': 'vcenter', 'border': 1, 'border_color': '#FFFFFF',
            }),
            'th_r': wb.add_format({
                'font_name': font_name, 'font_size': 10, 'bold': True,
                'font_color': '#FFFFFF', 'bg_color': hdr_hex,
                'align': 'right', 'valign': 'vcenter', 'border': 1, 'border_color': '#FFFFFF',
            }),
            'th_c': wb.add_format({
                'font_name': font_name, 'font_size': 10, 'bold': True,
                'font_color': '#FFFFFF', 'bg_color': hdr_hex,
                'align': 'center', 'valign': 'vcenter', 'border': 1, 'border_color': '#FFFFFF',
            }),
            'total_lbl': wb.add_format({
                'font_name': font_name, 'font_size': 10.5, 'bold': True,
                'font_color': total_txt_hex, 'bg_color': total_bg_hex,
                'align': 'left', 'valign': 'vcenter', 'top': 2, 'bottom': 2,
                'top_color': hdr_hex, 'bottom_color': hdr_hex,
            }),
            'total_val': wb.add_format({
                'font_name': font_name, 'font_size': 11, 'bold': True,
                'font_color': total_txt_hex, 'bg_color': total_bg_hex,
                'align': 'right', 'valign': 'vcenter', 'num_format': money_fmt,
                'top': 2, 'bottom': 2, 'top_color': hdr_hex, 'bottom_color': hdr_hex,
            }),
        }

    def _row_fmt_pair(stripe_hex, align='left', bold=False, num_format=None, wrap=False, color='#1E293B'):
        props = {
            'font_name': font_name, 'font_size': 10, 'bold': bold,
            'font_color': color, 'bg_color': stripe_hex,
            'align': align, 'valign': 'vcenter',
            'border': 1, 'border_color': '#E2E8F0',
        }
        if num_format:
            props['num_format'] = num_format
        if wrap:
            props['text_wrap'] = True
        return wb.add_format(props)

    # ------------------------------------------------------------------
    # TAB 2: INCOME & BILLING
    # ------------------------------------------------------------------
    inc_f = _make_ledger_formats('#065F46', '#D1FAE5', '#064E3B')
    ws_inc.set_landscape()
    ws_inc.fit_to_pages(1, 0)
    ws_inc.set_row(0, 30)
    ws_inc.set_row(1, 18)
    ws_inc.set_row(2, 8)
    ws_inc.set_row(3, 25)

    ws_inc.merge_range('A1:I1', f'{shop_name}  —  Income & Billing', inc_f['title'])
    ws_inc.merge_range(
        'A2:I2',
        f'Date Range: {p_start} to {p_end}   |   Records: {len(income_rows)}   |   Cancelled entries excluded to match Dashboard',
        inc_f['sub'],
    )

    inc_headers = [
        ('ID', inc_f['th'], 14),
        ('Date', inc_f['th_c'], 13),
        ('Time', inc_f['th_c'], 11),
        ('Bill ID', inc_f['th_c'], 15),
        ('Service Type', inc_f['th'], 22),
        ('Amount (₹)', inc_f['th_r'], 15),
        ('Payment Method', inc_f['th_c'], 16),
        ('Status', inc_f['th_c'], 13),
        ('Description', inc_f['th'], 38),
    ]
    for c_idx, (title, h_fmt, width) in enumerate(inc_headers):
        ws_inc.write(3, c_idx, title, h_fmt)
        ws_inc.set_column(c_idx, c_idx, width)

    status_fmts = {
        'paid': wb.add_format({
            'font_name': font_name, 'font_size': 9.5, 'bold': True,
            'font_color': '#065F46', 'bg_color': '#D1FAE5',
            'align': 'center', 'valign': 'vcenter', 'border': 1, 'border_color': '#E2E8F0',
        }),
        'not paid': wb.add_format({
            'font_name': font_name, 'font_size': 9.5, 'bold': True,
            'font_color': '#92400E', 'bg_color': '#FEF3C7',
            'align': 'center', 'valign': 'vcenter', 'border': 1, 'border_color': '#E2E8F0',
        }),
        'other': wb.add_format({
            'font_name': font_name, 'font_size': 9.5, 'bold': True,
            'font_color': '#991B1B', 'bg_color': '#FEE2E2',
            'align': 'center', 'valign': 'vcenter', 'border': 1, 'border_color': '#E2E8F0',
        }),
    }

    inc_styles = {}
    for stripe_key, bg_hex in ((0, '#FFFFFF'), (1, '#F8FAFC')):
        inc_styles[stripe_key] = {
            'id': _row_fmt_pair(bg_hex, bold=True, color='#0F172A'),
            'c': _row_fmt_pair(bg_hex, align='center'),
            'l': _row_fmt_pair(bg_hex, align='left'),
            'amt': _row_fmt_pair(bg_hex, align='right', bold=True, num_format=money_fmt, color='#065F46'),
            'wrap': _row_fmt_pair(bg_hex, align='left', wrap=True),
        }

    first_data_row = 4
    if income_rows:
        for i, row in enumerate(income_rows):
            r_idx = first_data_row + i
            st = inc_styles[i % 2]
            raw_dt = str(row['created_at'] or '')
            date_part = raw_dt[:10] if len(raw_dt) >= 10 else ''
            time_part = raw_dt[11:19] if len(raw_dt) >= 19 else (raw_dt.split(' ')[1] if ' ' in raw_dt else '')
            status_raw = str(row['payment_status'] or 'Paid').strip()
            s_key = status_raw.lower()
            s_fmt = status_fmts.get(s_key, status_fmts['other'])

            ws_inc.write(r_idx, 0, row['tx_number'] or '-', st['id'])
            ws_inc.write(r_idx, 1, date_part, st['c'])
            ws_inc.write(r_idx, 2, time_part or '-', st['c'])
            ws_inc.write(r_idx, 3, row['bill_id'] or '-', st['c'])
            ws_inc.write(r_idx, 4, row['income_type_name'] or '-', st['l'])
            ws_inc.write_number(r_idx, 5, paise_to_rupees(row['amount_paise']), st['amt'])
            ws_inc.write(r_idx, 6, row['payment_method'] or '-', st['c'])
            ws_inc.write(r_idx, 7, status_raw, s_fmt)
            ws_inc.write(r_idx, 8, row['description'] or '', st['wrap'])
        last_inc_row = first_data_row + len(income_rows) - 1
        tot_r_idx = last_inc_row + 1
        inc_total_val = round(sum(paise_to_rupees(r['amount_paise']) for r in income_rows), 2)
        ws_inc.set_row(tot_r_idx, 24)
        ws_inc.merge_range(tot_r_idx, 0, tot_r_idx, 4, f'TOTAL  ({len(income_rows)} records)', inc_f['total_lbl'])
        ws_inc.write_formula(tot_r_idx, 5, f'=SUM(F{first_data_row + 1}:F{last_inc_row + 1})', inc_f['total_val'], inc_total_val)
        ws_inc.merge_range(tot_r_idx, 6, tot_r_idx, 8, '', inc_f['total_lbl'])
        ws_inc.autofilter(3, 0, last_inc_row, 8)
    else:
        empty_fmt = _row_fmt_pair('#FFFFFF', align='center', color='#64748B')
        ws_inc.merge_range(4, 0, 4, 8, 'No income records found for the selected date range.', empty_fmt)
        ws_inc.set_row(4, 28)

    ws_inc.freeze_panes(4, 0)
    ws_inc.repeat_rows(3)

    # ------------------------------------------------------------------
    # TAB 3: SPENDING DETAILS
    # ------------------------------------------------------------------
    exp_f = _make_ledger_formats('#991B1B', '#FEE2E2', '#7F1D1D')
    ws_exp.set_landscape()
    ws_exp.fit_to_pages(1, 0)
    ws_exp.set_row(0, 30)
    ws_exp.set_row(1, 18)
    ws_exp.set_row(2, 8)
    ws_exp.set_row(3, 25)

    ws_exp.merge_range('A1:F1', f'{shop_name}  —  Spending Details', exp_f['title'])
    ws_exp.merge_range(
        'A2:F2',
        f'Date Range: {p_start} to {p_end}   |   Records: {len(expense_rows)}',
        exp_f['sub'],
    )

    exp_headers = [
        ('ID', exp_f['th'], 14),
        ('Date', exp_f['th_c'], 13),
        ('Category', exp_f['th'], 24),
        ('Amount (₹)', exp_f['th_r'], 16),
        ('Payment Method', exp_f['th_c'], 17),
        ('Description', exp_f['th'], 44),
    ]
    for c_idx, (title, h_fmt, width) in enumerate(exp_headers):
        ws_exp.write(3, c_idx, title, h_fmt)
        ws_exp.set_column(c_idx, c_idx, width)

    exp_styles = {}
    for stripe_key, bg_hex in ((0, '#FFFFFF'), (1, '#F8FAFC')):
        exp_styles[stripe_key] = {
            'id': _row_fmt_pair(bg_hex, bold=True, color='#0F172A'),
            'c': _row_fmt_pair(bg_hex, align='center'),
            'l': _row_fmt_pair(bg_hex, align='left'),
            'amt': _row_fmt_pair(bg_hex, align='right', bold=True, num_format=money_fmt, color='#991B1B'),
            'wrap': _row_fmt_pair(bg_hex, align='left', wrap=True),
        }

    if expense_rows:
        for i, row in enumerate(expense_rows):
            r_idx = first_data_row + i
            st = exp_styles[i % 2]
            raw_dt = str(row['expense_date'] or '')
            date_part = raw_dt[:10] if len(raw_dt) >= 10 else ''

            ws_exp.write(r_idx, 0, row['exp_number'] or '-', st['id'])
            ws_exp.write(r_idx, 1, date_part, st['c'])
            ws_exp.write(r_idx, 2, row['category'] or '-', st['l'])
            ws_exp.write_number(r_idx, 3, paise_to_rupees(row['amount_paise']), st['amt'])
            ws_exp.write(r_idx, 4, row['payment_method'] or '-', st['c'])
            ws_exp.write(r_idx, 5, row['description'] or '', st['wrap'])
        last_exp_row = first_data_row + len(expense_rows) - 1
        tot_r_idx = last_exp_row + 1
        exp_total_val = round(sum(paise_to_rupees(r['amount_paise']) for r in expense_rows), 2)
        ws_exp.set_row(tot_r_idx, 24)
        ws_exp.merge_range(tot_r_idx, 0, tot_r_idx, 2, f'TOTAL  ({len(expense_rows)} records)', exp_f['total_lbl'])
        ws_exp.write_formula(tot_r_idx, 3, f'=SUM(D{first_data_row + 1}:D{last_exp_row + 1})', exp_f['total_val'], exp_total_val)
        ws_exp.merge_range(tot_r_idx, 4, tot_r_idx, 5, '', exp_f['total_lbl'])
        ws_exp.autofilter(3, 0, last_exp_row, 5)
    else:
        empty_fmt = _row_fmt_pair('#FFFFFF', align='center', color='#64748B')
        ws_exp.merge_range(4, 0, 4, 5, 'No spending records found for the selected date range.', empty_fmt)
        ws_exp.set_row(4, 28)

    ws_exp.freeze_panes(4, 0)
    ws_exp.repeat_rows(3)

    wb.close()
    output.seek(0)
    filename = f"income_analysis_{_safe_filename_part(p_start)}_to_{_safe_filename_part(p_end)}.xlsx"
    return output.getvalue(), filename
