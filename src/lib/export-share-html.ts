import type { EmployeeKpiSummaryRow } from '@/types/kpi';
import { formatDayNumber } from './kpi-config';

function esc(value: string | number): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export interface ShareSnapshotPayload {
  dateRangeLabel: string;
  workingDaysPerEmployee: number;
  weeklyOffDays: number;
  holidayDays: number;
  generatedAtLabel: string;
  employeesCount: number;
  totalEmployeesCount: number;
  averageAttendance: number;
  absentDays: number;
  lateArrivals: number;
  halfDays: number;
  noAttendanceCount: number;
  shortShifts: number;
  leaveDays: number;
  totalCheckIns: number;
  totalCheckOuts: number;
  rows: EmployeeKpiSummaryRow[];
}

export function buildShareableHtmlSnapshot(payload: ShareSnapshotPayload): string {
  const tableRows = payload.rows
    .map(({ employee, metrics }) => {
      const denom = Math.max(metrics.elapsedWorkingDays, metrics.totalWorkingDays, 1);
      const pPct = Math.min(100, (metrics.daysPresent / denom) * 100);
      const aPct = Math.min(100 - pPct, (metrics.daysAbsent / denom) * 100);
      const lPct = Math.min(100 - pPct - aPct, (metrics.leaveDays / denom) * 100);
      return `<tr>
        <td class="name">${esc(employee.fullName)}</td>
        <td class="bar-cell">
          <div class="bar">
            <span class="seg-p" style="width:${pPct.toFixed(1)}%"></span>
            <span class="seg-a" style="width:${aPct.toFixed(1)}%"></span>
            <span class="seg-l" style="width:${lPct.toFixed(1)}%"></span>
          </div>
        </td>
        <td class="num">${metrics.attendanceRatePercent}%</td>
        <td class="num">${esc(formatDayNumber(metrics.daysPresent))}</td>
        <td class="num">${esc(formatDayNumber(metrics.daysAbsent))}</td>
        <td class="num">${esc(formatDayNumber(metrics.leaveDays))}</td>
        <td class="num">${metrics.halfDaysCount}</td>
        <td class="num">${metrics.lateCheckInCount}</td>
        <td class="num">${metrics.earlyCheckOutCount}</td>
        <td class="num">${metrics.totalCheckInCount}</td>
        <td class="num">${metrics.totalCheckOutCount}</td>
      </tr>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Attendance Report · ${esc(payload.dateRangeLabel)}</title>
<style>
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8f9fb; color: #111827; padding: 28px 24px; }
  .wrap { max-width: 1200px; margin: 0 auto; }
  h1 { margin: 0; font-size: 24px; font-weight: 700; }
  .sub { margin-top: 4px; font-size: 13px; color: #64748b; }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; margin: 20px 0; }
  .card { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; }
  .label { font-size: 12px; color: #64748b; }
  .val { margin-top: 6px; font-size: 24px; font-weight: 700; font-variant-numeric: tabular-nums; }
  .meta { font-size: 12px; color: #64748b; margin: -8px 0 18px; }
  .table-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; overflow-x: auto; }
  .table-head { display: flex; justify-content: space-between; align-items: center; padding: 14px 16px; border-bottom: 1px solid #eef0f3; font-size: 13px; }
  .legend { display: flex; gap: 14px; font-size: 12px; color: #475569; }
  .dot { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: middle; }
  table { width: 100%; border-collapse: collapse; font-size: 13px; min-width: 820px; }
  th { text-align: left; font-weight: 500; color: #64748b; padding: 10px 12px; border-bottom: 1px solid #eef0f3; font-size: 12px; }
  th.num, td.num { text-align: right; font-variant-numeric: tabular-nums; }
  td { padding: 11px 12px; border-bottom: 1px solid #f1f5f9; }
  tr:last-child td { border-bottom: none; }
  .name { font-weight: 500; white-space: nowrap; }
  .bar-cell { width: 220px; }
  .bar { height: 12px; background: #e5e7eb; border-radius: 4px; overflow: hidden; display: flex; }
  .seg-p { background: #1d66d2; }
  .seg-a { background: #f97316; }
  .seg-l { background: #10b981; }
</style>
</head>
<body>
<div class="wrap">
  <h1>Attendance</h1>
  <div class="sub">${esc(payload.dateRangeLabel)} · ${payload.workingDaysPerEmployee} working days · snapshot saved ${esc(payload.generatedAtLabel)}</div>
  <div class="kpis">
    <div class="card"><div class="label">Employees</div><div class="val">${payload.employeesCount}</div></div>
    <div class="card"><div class="label">Average attendance</div><div class="val">${payload.averageAttendance}%</div></div>
    <div class="card"><div class="label">Absent days</div><div class="val">${esc(formatDayNumber(payload.absentDays))}</div></div>
    <div class="card"><div class="label">Late arrivals</div><div class="val">${payload.lateArrivals}</div></div>
    <div class="card"><div class="label">Half days</div><div class="val">${payload.halfDays}</div></div>
    <div class="card"><div class="label">No attendance at all</div><div class="val">${payload.noAttendanceCount}</div></div>
  </div>
  <div class="meta">Totals in selection: ${esc(formatDayNumber(payload.leaveDays))} leave days · ${payload.shortShifts} short shifts (&lt; 8h) · ${payload.totalCheckIns} check-ins · ${payload.totalCheckOuts} check-outs · ${payload.weeklyOffDays} weekly offs · ${payload.holidayDays} holidays per employee</div>
  <div class="table-card">
    <div class="table-head">
      <strong>${payload.employeesCount} of ${payload.totalEmployeesCount} employees</strong>
      <div class="legend">
        <span><i class="dot" style="background:#1d66d2"></i>Present</span>
        <span><i class="dot" style="background:#f97316"></i>Absent</span>
        <span><i class="dot" style="background:#10b981"></i>Leave or half day off</span>
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Employee</th>
          <th>Working days</th>
          <th class="num">Attendance</th>
          <th class="num">Present</th>
          <th class="num">Absent</th>
          <th class="num">Leave / half off</th>
          <th class="num">Half days</th>
          <th class="num">Late</th>
          <th class="num">Short shifts</th>
          <th class="num">Check-ins</th>
          <th class="num">Check-outs</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
    </table>
  </div>
</div>
</body>
</html>`;
}
