import datetime
import io
import csv
from collections import defaultdict
from repositories import get_db
from utils.formatters import paise_to_rupees

MONTH_NAMES = {
    "01": "January", "02": "February", "03": "March", "04": "April",
    "05": "May", "06": "June", "07": "July", "08": "August",
    "09": "September", "10": "October", "11": "November", "12": "December",
}

_FALLBACK_COLORS = ("#4338CA", "#059669", "#D97706", "#0284C7", "#DC2626", "#7C3AED", "#0D9488", "#475569")


def get_date_range_for_preset(preset):
    now = datetime.datetime.now()
    today_str = now.strftime('%Y-%m-%d')
    if preset == 'today':
        return today_str, today_str
    if preset == 'week':
        start_week = (now - datetime.timedelta(days=now.weekday())).strftime('%Y-%m-%d')
        return start_week, today_str
    if preset == 'year':
        return now.strftime('%Y-01-01'), now.strftime('%Y-12-31')
    return now.strftime('%Y-%m-01'), today_str


def _parse_dt_safe(raw_dt):
    if not raw_dt:
        return None
    try:
        return datetime.datetime.strptime(raw_dt[:10], '%Y-%m-%d')
    except ValueError:
        return None


def _bucket_key(dt_obj, date_str, mode):
    if mode == 'weekly':
        return dt_obj.strftime('%Y-W%W') if dt_obj else date_str[:7]
    if mode == 'monthly':
        return date_str[:7]
    return date_str[:10]


def get_analysis_data(start_date=None, end_date=None, preset='month', stream_filters=None, trajectory_mode='weekly', spool_year=None):
    """Consolidated analytics engine querying normalized income, expense, and master type tables."""
    now = datetime.datetime.now()
    today_str = now.strftime('%Y-%m-%d')
    if not start_date or not end_date:
        start_date, end_date = get_date_range_for_preset(preset)

    try:
        d_start = datetime.datetime.strptime(start_date, '%Y-%m-%d')
        d_end = datetime.datetime.strptime(end_date, '%Y-%m-%d')
        days_count = max(1, (d_end - d_start).days + 1)
    except Exception:
        d_start = now - datetime.timedelta(days=30)
        d_end = now
        days_count = 30

    prior_start = (d_start - datetime.timedelta(days=days_count)).strftime('%Y-%m-%d')
    prior_end = (d_start - datetime.timedelta(days=1)).strftime('%Y-%m-%d')

    active_streams = set(stream_filters) if stream_filters else None
    stream_condition = ""
    stream_params = []
    if stream_filters:
        placeholders = ",".join(["?"] * len(stream_filters))
        stream_condition = f"AND income_type_name IN ({placeholders})"
        stream_params = list(stream_filters)

    with get_db() as conn:
        cursor = conn.cursor()

        cursor.execute("SELECT name, color_hex FROM income_types ORDER BY id ASC;")
        inc_type_colors = {r['name']: r['color_hex'] for r in cursor.fetchall()}

        cursor.execute("SELECT name, color_hex FROM expense_types ORDER BY id ASC;")
        exp_type_colors = {r['name']: r['color_hex'] for r in cursor.fetchall()}

        cursor.execute(
            """
            SELECT i.id, i.created_at, i.income_type_name, i.amount_paise,
                   COALESCE('c-' || c.id, 'w-' || i.id) as cust_key
            FROM income i
            LEFT JOIN customers c ON i.customer_id = c.id
            WHERE i.created_at >= ? AND i.created_at <= ?
              AND UPPER(COALESCE(i.payment_status, 'PAID')) != 'CANCELLED'
            ORDER BY i.created_at ASC;
            """,
            (f"{start_date} 00:00:00", f"{end_date} 23:59:59"),
        )
        period_income_rows = cursor.fetchall()

        cursor.execute(
            """
            SELECT category, amount_paise, expense_date
            FROM expense
            WHERE expense_date >= ? AND expense_date <= ?
            ORDER BY expense_date ASC;
            """,
            (f"{start_date} 00:00:00", f"{end_date} 23:59:59"),
        )
        period_expense_rows = cursor.fetchall()

        cursor.execute(
            f"""
            SELECT COALESCE(SUM(amount_paise), 0) as prior_rev
            FROM income
            WHERE created_at >= ? AND created_at <= ?
              AND UPPER(COALESCE(payment_status, 'PAID')) != 'CANCELLED' {stream_condition};
            """,
            [f"{prior_start} 00:00:00", f"{prior_end} 23:59:59"] + stream_params,
        )
        prior_rev_paise = cursor.fetchone()['prior_rev']

        cursor.execute(
            """
            SELECT COALESCE(SUM(amount_paise), 0) as prior_spend
            FROM expense
            WHERE expense_date >= ? AND expense_date <= ?;
            """,
            (f"{prior_start} 00:00:00", f"{prior_end} 23:59:59"),
        )
        prior_spend_paise = cursor.fetchone()['prior_spend']

    total_revenue_paise = 0
    total_tx = 0
    unique_cust_set = set()
    peak_day_paise = defaultdict(int)

    traj_rev_paise = defaultdict(int)
    traj_tx = defaultdict(int)
    traj_cust_sets = defaultdict(set)

    vel_daily_cust = defaultdict(set)
    vel_weekly_cust = defaultdict(set)
    vel_monthly_cust = defaultdict(set)

    stream_paise = {name: 0 for name in inc_type_colors}
    stream_cust_sets = {name: set() for name in inc_type_colors}

    for row in period_income_rows:
        cat = row['income_type_name'] or 'Xerox Services'
        amt_p = row['amount_paise'] or 0
        cust_k = row['cust_key']
        raw_dt = row['created_at'] or ''
        day_str = raw_dt[:10]
        dt_obj = _parse_dt_safe(raw_dt)

        if cat not in stream_paise:
            stream_paise[cat] = 0
            stream_cust_sets[cat] = set()
        if active_streams is not None and cat not in active_streams:
            continue

        stream_paise[cat] += amt_p
        stream_cust_sets[cat].add(cust_k)
        peak_day_paise[day_str] += amt_p

        total_revenue_paise += amt_p
        total_tx += 1
        unique_cust_set.add(cust_k)

        b_key = _bucket_key(dt_obj, day_str, trajectory_mode)
        traj_rev_paise[b_key] += amt_p
        traj_tx[b_key] += 1
        traj_cust_sets[b_key].add(cust_k)

        vel_daily_cust[day_str].add(cust_k)
        if dt_obj:
            vel_weekly_cust[dt_obj.strftime('%Y-W%W')].add(cust_k)
        vel_monthly_cust[day_str[:7]].add(cust_k)

    unique_customers = len(unique_cust_set)

    total_spend_paise = 0
    exp_count = len(period_expense_rows)
    spend_cat_agg = defaultdict(lambda: [0, 0])
    traj_spend_paise = defaultdict(int)

    for er in period_expense_rows:
        amt_p = er['amount_paise'] or 0
        cat = er['category']
        raw_dt = er['expense_date'] or ''
        day_str = raw_dt[:10]
        dt_obj = _parse_dt_safe(raw_dt)

        total_spend_paise += amt_p
        spend_cat_agg[cat][0] += amt_p
        spend_cat_agg[cat][1] += 1

        b_key = _bucket_key(dt_obj, day_str, trajectory_mode)
        traj_spend_paise[b_key] += amt_p

    total_profit_paise = total_revenue_paise - total_spend_paise
    prior_profit_paise = prior_rev_paise - prior_spend_paise

    rev_pct = round(((total_revenue_paise - prior_rev_paise) / prior_rev_paise) * 100, 1) if prior_rev_paise > 0 else 0.0
    spend_pct = round(((total_spend_paise - prior_spend_paise) / prior_spend_paise) * 100, 1) if prior_spend_paise > 0 else 0.0
    if prior_profit_paise != 0:
        profit_pct = round(((total_profit_paise - prior_profit_paise) / abs(prior_profit_paise)) * 100, 1)
    else:
        profit_pct = 0.0

    tot_rev_val = paise_to_rupees(total_revenue_paise)
    stream_breakdown = {}
    for idx, (s_name, s_amt_p) in enumerate(stream_paise.items()):
        amt_r = paise_to_rupees(s_amt_p)
        pct = round((amt_r / tot_rev_val) * 100, 1) if tot_rev_val > 0 else 0.0
        stream_breakdown[s_name] = {
            "amount": amt_r,
            "customers": len(stream_cust_sets[s_name]),
            "pct": pct,
            "color": inc_type_colors.get(s_name, _FALLBACK_COLORS[idx % len(_FALLBACK_COLORS)]),
        }

    tot_spend_val = paise_to_rupees(total_spend_paise)
    spending_breakdown = []
    for idx, (c_name, (sum_p, cnt)) in enumerate(sorted(spend_cat_agg.items(), key=lambda kv: kv[1][0], reverse=True)):
        amt = paise_to_rupees(sum_p)
        pct = round((amt / tot_spend_val) * 100, 1) if tot_spend_val > 0 else 0
        color = exp_type_colors.get(c_name, _FALLBACK_COLORS[idx % len(_FALLBACK_COLORS)])
        spending_breakdown.append({
            "category": c_name,
            "amount": amt,
            "count": cnt,
            "pct": pct,
            "color": color,
            "icon": "receipt_long",
            "short": c_name[:8],
        })

    if not spending_breakdown:
        for idx, (dc, color) in enumerate(exp_type_colors.items()):
            spending_breakdown.append({
                "category": dc,
                "amount": 0,
                "count": 0,
                "pct": 0,
                "color": color,
                "icon": "receipt_long",
                "short": dc[:8],
            })

    top_spend = spending_breakdown[0] if spending_breakdown and spending_breakdown[0]["amount"] > 0 else None

    all_buckets = []
    bucket_labels = {}
    days_count_iter = 0
    weeks_set = set()
    months_set = set()

    curr = d_start
    seen_buckets = set()
    while curr <= d_end:
        days_count_iter += 1
        wk_str = curr.strftime('%Y-W%W')
        m_str = curr.strftime('%Y-%m')
        weeks_set.add(wk_str)
        months_set.add(m_str)

        if trajectory_mode == 'daily':
            b = curr.strftime('%Y-%m-%d')
            all_buckets.append(b)
            bucket_labels[b] = curr.strftime('%b %d')
        elif trajectory_mode == 'weekly':
            if wk_str not in seen_buckets:
                seen_buckets.add(wk_str)
                all_buckets.append(wk_str)
                try:
                    wk_monday = datetime.datetime.strptime(wk_str + '-1', '%Y-W%W-%w')
                    bucket_labels[wk_str] = f"Wk {curr.strftime('%W')} ({wk_monday.strftime('%b %d')})"
                except Exception:
                    bucket_labels[wk_str] = wk_str
        elif trajectory_mode == 'monthly':
            if m_str not in seen_buckets:
                seen_buckets.add(m_str)
                all_buckets.append(m_str)
                bucket_labels[m_str] = curr.strftime('%b %Y')
        curr += datetime.timedelta(days=1)

    if not all_buckets:
        all_buckets = sorted(set(list(traj_rev_paise.keys()) + list(traj_spend_paise.keys())))
        for b in all_buckets:
            bucket_labels[b] = b

    chart_points = []
    for b in all_buckets:
        r_val = paise_to_rupees(traj_rev_paise.get(b, 0))
        s_val = paise_to_rupees(traj_spend_paise.get(b, 0))
        chart_points.append({
            "bucket": b,
            "label": bucket_labels.get(b, b),
            "revenue": r_val,
            "spend": s_val,
            "profit": r_val - s_val,
            "reviews": traj_tx.get(b, 0),
            "people": len(traj_cust_sets.get(b, ())),
        })

    days_count = max(1, days_count_iter)
    weeks_count = max(1, len(weeks_set))
    months_count = max(1, len(months_set))

    d_cust_sum = sum(len(s) for s in vel_daily_cust.values())
    w_cust_sum = sum(len(s) for s in vel_weekly_cust.values())
    m_cust_sum = sum(len(s) for s in vel_monthly_cust.values())

    tot_profit_val = paise_to_rupees(total_profit_paise)
    avg_spend_per_cust = round(tot_rev_val / unique_customers, 2) if unique_customers > 0 else 0
    margin_pct = round((tot_profit_val / tot_rev_val) * 100, 1) if tot_rev_val > 0 else 0

    velocity_dict = {
        "daily": {
            "avg_customers": round(d_cust_sum / days_count, 1),
            "avg_revenue": round(tot_rev_val / days_count, 2),
            "avg_spending": round(tot_spend_val / days_count, 2),
            "avg_profit": round(tot_profit_val / days_count, 2),
            "avg_spend_per_customer": avg_spend_per_cust,
            "profit_margin_pct": margin_pct,
            "count": days_count,
            "unit": "day",
        },
        "weekly": {
            "avg_customers": round(w_cust_sum / weeks_count, 1),
            "avg_revenue": round(tot_rev_val / weeks_count, 2),
            "avg_spending": round(tot_spend_val / weeks_count, 2),
            "avg_profit": round(tot_profit_val / weeks_count, 2),
            "avg_spend_per_customer": avg_spend_per_cust,
            "profit_margin_pct": margin_pct,
            "count": weeks_count,
            "unit": "week",
        },
        "monthly": {
            "avg_customers": round(m_cust_sum / months_count, 1),
            "avg_revenue": round(tot_rev_val / months_count, 2),
            "avg_spending": round(tot_spend_val / months_count, 2),
            "avg_profit": round(tot_profit_val / months_count, 2),
            "avg_spend_per_customer": avg_spend_per_cust,
            "profit_margin_pct": margin_pct,
            "count": months_count,
            "unit": "month",
        },
    }
    velocity_dict["avg_customers"] = velocity_dict["daily"]["avg_customers"]
    velocity_dict["avg_revenue"] = velocity_dict["daily"]["avg_revenue"]
    velocity_dict["avg_spending"] = velocity_dict["daily"]["avg_spending"]
    velocity_dict["avg_profit"] = velocity_dict["daily"]["avg_profit"]
    velocity_dict["avg_spend_per_customer"] = avg_spend_per_cust
    velocity_dict["profit_margin_pct"] = margin_pct

    if peak_day_paise:
        peak_day_str, peak_p = max(peak_day_paise.items(), key=lambda kv: kv[1])
        peak_day_rev = paise_to_rupees(peak_p)
    else:
        peak_day_str = today_str
        peak_day_rev = tot_rev_val

    spool_data = get_spool_activity_data(spool_year)

    return {
        "period": {"start": start_date, "end": end_date, "preset": preset},
        "kpis": {
            "total_profit": tot_profit_val,
            "profit_pct": profit_pct,
            "total_spend": tot_spend_val,
            "spend_pct": spend_pct,
            "total_revenue": tot_rev_val,
            "rev_pct": rev_pct,
            "total_people": unique_customers,
            "total_reviews": total_tx,
            "total_transactions": total_tx,
        },
        "stream_yield": stream_breakdown,
        "spending_breakdown": spending_breakdown,
        "spending_summary": {
            "total": tot_spend_val,
            "count": exp_count,
            "top_category": top_spend["category"] if top_spend else "None",
            "top_amount": top_spend["amount"] if top_spend else 0,
            "top_pct": top_spend["pct"] if top_spend else 0,
            "verticals_count": len([s for s in spending_breakdown if s["amount"] > 0]) or len(spending_breakdown),
        },
        "trajectory": {
            "mode": trajectory_mode,
            "points": chart_points,
            "peak_day": peak_day_str,
            "peak_amount": peak_day_rev,
            "totals": {
                "profit": tot_profit_val,
                "spend": tot_spend_val,
                "revenue": tot_rev_val,
                "reviews": total_tx,
                "people": unique_customers,
            },
        },
        "velocity": velocity_dict,
        "heatmap_data": spool_data["heatmap_data"],
        "spool_activity": spool_data,
    }


def get_spool_activity_data(year=None):
    """Retrieve spool telemetry and heatmap matrix using indexed year bounds."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT DISTINCT substr(created_at, 1, 4) as yr
            FROM income
            WHERE created_at IS NOT NULL AND length(created_at) >= 4
            ORDER BY yr DESC;
        """)
        db_years = [r['yr'] for r in cursor.fetchall() if r['yr'] and r['yr'].isdigit()]
        now_year_int = datetime.datetime.now().year
        now_year = str(now_year_int)
        available_years = sorted(
            set(db_years + [now_year, str(now_year_int - 1), str(now_year_int - 2)]),
            reverse=True,
        )

        selected_year = str(year) if year and str(year) in available_years else (available_years[0] if available_years else now_year)
        year_start = f"{selected_year}-01-01"
        year_end = f"{selected_year}-12-31 23:59:59"

        cursor.execute(
            """
            SELECT i.id, i.tx_number, i.created_at, c.name AS customer_name, c.phone AS customer_phone,
                   i.income_type_name, i.description, i.discount_paise, i.amount_paise,
                   i.payment_method, i.payment_status, i.bill_id
            FROM income i
            LEFT JOIN customers c ON i.customer_id = c.id
            WHERE i.created_at >= ? AND i.created_at <= ?
              AND UPPER(COALESCE(i.payment_status, 'PAID')) != 'CANCELLED'
            ORDER BY i.created_at DESC;
            """,
            (year_start, year_end),
        )
        activity_rows = cursor.fetchall()

    day_agg = defaultdict(lambda: [0, 0])
    month_counts = defaultdict(int)
    total_jobs = len(activity_rows)
    total_volume_paise = 0
    activities = []

    for row in activity_rows:
        raw_dt = row['created_at'] or ''
        date_part = raw_dt.split(' ')[0] if ' ' in raw_dt else raw_dt[:10]
        time_part = raw_dt.split(' ')[1] if ' ' in raw_dt else ''
        amt_p = row['amount_paise'] or 0

        total_volume_paise += amt_p
        day_agg[date_part][0] += 1
        day_agg[date_part][1] += amt_p
        if len(date_part) >= 7:
            month_counts[date_part[5:7]] += 1

        activities.append({
            "id": row['id'],
            "tx_number": row['tx_number'],
            "created_at": raw_dt,
            "date_only": date_part,
            "time_only": time_part,
            "customer_name": row['customer_name'] or 'Walk-in Customer',
            "customer_phone": row['customer_phone'] or '',
            "category": row['income_type_name'],
            "description": row['description'],
            "discount": paise_to_rupees(row['discount_paise']),
            "amount": paise_to_rupees(amt_p),
            "payment_method": row['payment_method'],
            "payment_status": row['payment_status'] or 'Paid',
            "bill_id": row['bill_id'],
        })

    heatmap_data = {}
    peak_day = {"date": None, "count": 0, "amount": 0.0}
    for d, (cnt, amt_p) in sorted(day_agg.items()):
        amt_r = paise_to_rupees(amt_p)
        heatmap_data[d] = {"count": cnt, "amount": amt_r}
        if cnt > peak_day["count"]:
            peak_day = {"date": d, "count": cnt, "amount": amt_r}

    busiest_month = "None"
    if month_counts:
        top_m_code, top_m_count = max(month_counts.items(), key=lambda kv: kv[1])
        busiest_month = f"{MONTH_NAMES.get(top_m_code, top_m_code)} ({top_m_count} jobs)"

    return {
        "year": selected_year,
        "available_years": available_years,
        "summary": {
            "total_jobs": total_jobs,
            "active_days": len(day_agg),
            "total_volume": paise_to_rupees(total_volume_paise),
            "peak_day": peak_day["date"] or "N/A",
            "peak_day_count": peak_day["count"],
            "busiest_month": busiest_month,
        },
        "heatmap_data": heatmap_data,
        "activities": activities,
    }


def export_fiscal_csv():
    """Generate CSV ledger directly from income and expense tables."""
    with get_db() as conn:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT 'Income' as entry_type, i.tx_number as ref_code, i.created_at as record_date,
                   i.income_type_name as category, i.description, c.name as party, i.payment_method,
                   i.amount_paise / 100.0 as amount_rupees
            FROM income i
            LEFT JOIN customers c ON i.customer_id = c.id
            UNION ALL
            SELECT 'Expense' as entry_type, e.exp_number as ref_code, e.expense_date as record_date,
                   e.category, e.description, e.payee as party, e.payment_method,
                   (e.amount_paise / 100.0) * -1 as amount_rupees
            FROM expense e
            ORDER BY record_date DESC;
        """)
        rows = cursor.fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Type", "Reference #", "Date & Time", "Category", "Description", "Party / Customer", "Payment Method", "Amount (INR)"])
    for r in rows:
        writer.writerow([
            r['entry_type'],
            r['ref_code'],
            r['record_date'],
            r['category'],
            r['description'],
            r['party'] or '',
            r['payment_method'],
            f"{r['amount_rupees']:.2f}",
        ])
    return output.getvalue()
