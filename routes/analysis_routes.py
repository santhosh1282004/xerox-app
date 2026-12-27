"""Analytics, print spool activity, and CSV fiscal export API routes."""

from flask import Blueprint, Response, jsonify, request
from services.analysis_service import (
    export_fiscal_csv,
    get_analysis_data,
    get_spool_activity_data,
)
from services.excel_export_service import build_analysis_excel
from utils.formatters import parse_csv_list

analysis_bp = Blueprint('analysis', __name__)


@analysis_bp.route('/api/analysis')
def api_analysis():
    """Return high-performance SQL aggregated analytics."""
    preset = request.args.get('preset', 'month')
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    traj_mode = request.args.get('trajectory_mode', 'weekly')
    spool_year = request.args.get('spool_year') or request.args.get('year')
    streams = parse_csv_list(request.args.get('streams'))

    data = get_analysis_data(
        start_date=start_date,
        end_date=end_date,
        preset=preset,
        stream_filters=streams,
        trajectory_mode=traj_mode,
        spool_year=spool_year,
    )
    return jsonify(data)


@analysis_bp.route('/api/spool/activity', methods=['GET'])
def api_spool_activity():
    """Return print spool activity telemetry, heatmap matrix, and activity log records for a chosen year."""
    year = request.args.get('year')
    return jsonify(get_spool_activity_data(year))


@analysis_bp.route('/api/export/csv')
def api_export_csv():
    """Stream CSV telemetry of all shop transactions and expenses."""
    csv_content = export_fiscal_csv()
    return Response(
        csv_content,
        mimetype="text/csv",
        headers={"Content-Disposition": "attachment;filename=docuflow_fiscal_telemetry.csv"},
    )


@analysis_bp.route('/api/export/excel')
def api_export_excel():
    """Stream 3-sheet Excel (.xlsx) report matching the active Income Analysis filters."""
    preset = request.args.get('preset', 'month')
    start_date = request.args.get('start_date')
    end_date = request.args.get('end_date')
    traj_mode = request.args.get('trajectory_mode', 'weekly')
    streams = parse_csv_list(request.args.get('streams'))

    xlsx_bytes, filename = build_analysis_excel(
        start_date=start_date,
        end_date=end_date,
        preset=preset,
        stream_filters=streams,
        trajectory_mode=traj_mode,
    )
    return Response(
        xlsx_bytes,
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

