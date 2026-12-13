"""Shared HTTP request parsing helpers for route blueprints."""

from utils.formatters import parse_csv_list, parse_positive_int

_SORT_ALIASES = {
    'time_asc': ('time', 'asc'),
    'time_desc': ('time', 'desc'),
    'amount_asc': ('amount', 'asc'),
    'amount_desc': ('amount', 'desc'),
}


def parse_ledger_query_args(args, default_per_page=10):
    """Parse common search, range, category, payment method, pagination, and sort parameters."""
    sort_by = args.get('sort_by', 'time')
    sort_order = args.get('sort_order', 'desc')
    combined_sort = args.get('sort')
    if combined_sort in _SORT_ALIASES:
        sort_by, sort_order = _SORT_ALIASES[combined_sort]

    return {
        'search': args.get('search', '').strip(),
        'start_date': args.get('start_date'),
        'end_date': args.get('end_date'),
        'min_amt': args.get('min_amt'),
        'max_amt': args.get('max_amt'),
        'categories': parse_csv_list(args.get('categories')),
        'payment_methods': parse_csv_list(args.get('payment_methods') or args.get('payment_method')),
        'page': parse_positive_int(args.get('page'), default=1, min_val=1),
        'per_page': parse_positive_int(args.get('per_page'), default=default_per_page, min_val=1, max_val=200),
        'sort_by': sort_by,
        'sort_order': sort_order,
    }

