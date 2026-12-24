'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck2,
  CalendarX2,
  Clock,
  ClockAlert,
  Download,
  Info,
  Share2,
  TimerOff,
  TrendingUp,
  UserX,
  Users,
  X,
} from 'lucide-react';
import type { AllEmployeesKpiReport, Employee, EmployeeKpiReport } from '@/types/kpi';
import {
  formatClockTime12h,
  formatDayNumber,
  formatMinutesAsDuration,
  formatSecondsAsDelay,
} from '@/lib/kpi-config';
import { buildShareableHtmlSnapshot } from '@/lib/export-share-html';
import { cn } from '@/lib/utils';
import {
  AnalyticsWidgets,
  matchesPctBand,
  type PctBandFilter,
} from './AnalyticsWidgets';

type ShowFilter =
  | 'everyone'
  | 'has_absences'
  | 'has_late'
  | 'has_half_days'
  | 'has_short_shifts'
  | 'no_attendance';

type MetricFilterKey = 'attendance' | 'late' | 'absent' | 'short' | 'leave' | 'half_days';

type SortKey =
  | 'name'
  | 'attendance'
  | 'present'
  | 'absent'
  | 'leave'
  | 'halfDays'
  | 'late'
  | 'shortShifts'
  | 'checkIns'
  | 'checkOuts';

type DetailTab = 'daily' | 'punches' | 'late' | 'early' | 'absences';

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function formatHumanDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${SHORT_MONTHS[m - 1] ?? ''} ${y}`;
}

function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;
}

function formatNowStamp(date: Date): string {
  const d = date.getDate();
  const mon = SHORT_MONTHS[date.getMonth()] ?? '';
  const y = date.getFullYear();
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${d} ${mon} ${y}, ${hh}:${mm}`;
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');
}

function csvCell(value: string | number | null | undefined): string {
  const str = String(value ?? '');
  return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function getEmployeePercentages(metrics: EmployeeKpiReport['metrics']) {
  const presentDenom = metrics.daysPresent;
  const elapsedDenom = metrics.elapsedWorkingDays;

  const attendancePct = Math.min(100, Math.max(0, Math.round(metrics.attendanceRatePercent)));
  const latePct =
    presentDenom > 0
      ? Math.min(100, Math.round((metrics.lateCheckInCount / presentDenom) * 100))
      : 0;
  const shortPct =
    presentDenom > 0
      ? Math.min(100, Math.round((metrics.earlyCheckOutCount / presentDenom) * 100))
      : 0;
  const halfDayPct =
    presentDenom > 0
      ? Math.min(100, Math.round((metrics.halfDaysCount / presentDenom) * 100))
      : 0;
  const absentPct =
    elapsedDenom > 0
      ? Math.min(100, Math.round((metrics.daysAbsent / elapsedDenom) * 100))
      : 0;
  const leavePct =
    elapsedDenom > 0
      ? Math.min(100, Math.round((metrics.leaveDays / elapsedDenom) * 100))
      : 0;

  return { attendancePct, latePct, shortPct, halfDayPct, absentPct, leavePct };
}

function getMetricPct(metrics: EmployeeKpiReport['metrics'], metric: MetricFilterKey): number {
  const p = getEmployeePercentages(metrics);
  switch (metric) {
    case 'attendance':
      return p.attendancePct;
    case 'late':
      return p.latePct;
    case 'absent':
      return p.absentPct;
    case 'short':
      return p.shortPct;
    case 'leave':
      return p.leavePct;
    case 'half_days':
      return p.halfDayPct;
  }
}

function metricLabel(metric: MetricFilterKey): string {
  switch (metric) {
    case 'attendance':
      return 'Attendance';
    case 'late':
      return 'Late arrivals';
    case 'absent':
      return 'Absent';
    case 'short':
      return 'Short shifts';
    case 'leave':
      return 'Leave';
    case 'half_days':
      return 'Half days';
  }
}

function pctBandLabel(band: PctBandFilter): string {
  switch (band) {
    case 'lte_50':
      return '50% and less';
    case '51_75':
      return '51% – 75%';
    case '76_90':
      return '76% – 90%';
    case '91_100':
      return '91% – 100%';
    default:
      return 'Any';
  }
}

function matchesShowFilter(metrics: EmployeeKpiReport['metrics'], filter: ShowFilter): boolean {
  if (filter === 'has_absences') return metrics.daysAbsent > 0;
  if (filter === 'has_late') return metrics.lateCheckInCount > 0;
  if (filter === 'has_half_days') return metrics.halfDaysCount > 0;
  if (filter === 'has_short_shifts') return metrics.earlyCheckOutCount > 0;
  if (filter === 'no_attendance') return metrics.daysPresent <= 0;
  return true;
}

function showLabel(show: ShowFilter): string {
  switch (show) {
    case 'has_absences':
      return 'Has absences';
    case 'has_late':
      return 'Has late arrivals';
    case 'has_half_days':
      return 'Has half days';
    case 'has_short_shifts':
      return 'Has short shifts';
    case 'no_attendance':
      return 'No attendance at all';
    default:
      return 'Everyone';
  }
}

function dayStatusBadge(status: string): { label: string; className: string } {
  switch (status) {
    case 'present':
      return { label: 'Present', className: 'bg-blue-50 text-blue-700 border-blue-200' };
    case 'half_day':
      return { label: 'Half day', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'present_flagged':
      return { label: 'Present (late/short)', className: 'bg-amber-50 text-amber-800 border-amber-200' };
    case 'absent':
      return { label: 'Absent', className: 'bg-orange-50 text-orange-700 border-orange-200' };
    case 'leave':
      return { label: 'Leave', className: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
    case 'holiday':
      return { label: 'Holiday', className: 'bg-indigo-50 text-indigo-700 border-indigo-200' };
    case 'weekend':
      return { label: 'Weekly off', className: 'bg-slate-100 text-slate-500 border-slate-200' };
    default:
      return { label: 'Upcoming', className: 'bg-white text-slate-400 border-slate-200' };
  }
}

interface Props {
  initialEmployees: Employee[];
  initialAllReport: AllEmployeesKpiReport;
}

export function AttendanceKpiDashboard({ initialEmployees, initialAllReport }: Props) {
  const [fromInput, setFromInput] = useState(initialAllReport.startDate);
  const [toInput, setToInput] = useState(initialAllReport.endDate);
  const [selectedEmpId, setSelectedEmpId] = useState(''); // '' = All employees
  const [showFilter, setShowFilter] = useState<ShowFilter>('everyone');
  const [selectedMetric, setSelectedMetric] = useState<MetricFilterKey>('attendance');
  const [pctBand, setPctBand] = useState<PctBandFilter>('any');
  const [sortKey, setSortKey] = useState<SortKey>('shortShifts');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showHalfDayGuide, setShowHalfDayGuide] = useState(false);

  const [allReport, setAllReport] = useState<AllEmployeesKpiReport>(initialAllReport);
  const [loadedAt, setLoadedAt] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeEmployeeId, setActiveEmployeeId] = useState<number | null>(null);
  const [singleReport, setSingleReport] = useState<EmployeeKpiReport | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailTab, setDetailTab] = useState<DetailTab>('daily');

  useEffect(() => {
    setLoadedAt(formatNowStamp(new Date()));
  }, []);

  const loadRange = useCallback(async (startDate: string, endDate: string) => {
    if (!startDate || !endDate) return;
    if (startDate > endDate) {
      setError('Start date must be on or before end date.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        employeeId: 'all',
        startDate,
        endDate,
      });
      const res = await fetch(`/api/kpi?${params.toString()}`, { cache: 'no-store' });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Failed to fetch attendance');
      setAllReport(json as AllEmployeesKpiReport);
      setLoadedAt(formatNowStamp(new Date()));
      setActiveEmployeeId(null);
      setSingleReport(null);
    } catch (err) {
      setError(
        `Could not load attendance. ${err instanceof Error ? err.message : 'Failed to fetch'}`
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const applyDatePreset = (preset: 'this_month' | 'last_month' | 'last_7_days') => {
    const now = new Date();
    let start: Date;
    let end: Date;
    if (preset === 'this_month') {
      start = new Date(now.getFullYear(), now.getMonth(), 1);
      end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    } else if (preset === 'last_month') {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      end = new Date(now.getFullYear(), now.getMonth(), 0);
    } else {
      end = now;
      start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    }
    const s = toIsoDate(start);
    const e = toIsoDate(end);
    setFromInput(s);
    setToInput(e);
    loadRange(s, e);
  };

  const openEmployeeDetail = useCallback(
    async (empId: number) => {
      setActiveEmployeeId(empId);
      setDetailTab('daily');
      setDetailLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({
          employeeId: String(empId),
          startDate: allReport.startDate,
          endDate: allReport.endDate,
        });
        const res = await fetch(`/api/kpi?${params.toString()}`, { cache: 'no-store' });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Failed to load employee details');
        setSingleReport(json as EmployeeKpiReport);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load employee details');
        setActiveEmployeeId(null);
      } finally {
        setDetailLoading(false);
      }
    },
    [allReport.startDate, allReport.endDate]
  );

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'name' ? 'asc' : 'desc');
    }
  };

  const sortArrow = (key: SortKey) => {
    if (sortKey !== key) return '';
    return sortDir === 'desc' ? ' ↓' : ' ↑';
  };

  const handleClearFilters = () => {
    setSelectedEmpId('');
    setShowFilter('everyone');
    setSelectedMetric('attendance');
    setPctBand('any');
  };

  const handleMetricChange = (nextMetric: MetricFilterKey) => {
    setSelectedMetric(nextMetric);
    setPctBand('any');
  };

  const handleSelectAttendanceBand = (band: PctBandFilter) => {
    setSelectedMetric('attendance');
    setPctBand(band);
  };

  const employeeOptions = useMemo(() => {
    if (allReport.rows.length > 0) return allReport.rows.map((r) => r.employee);
    return initialEmployees;
  }, [allReport.rows, initialEmployees]);

  const selectedEmployeeObj = useMemo(
    () => employeeOptions.find((e) => String(e.id) === selectedEmpId) ?? null,
    [employeeOptions, selectedEmpId]
  );

  // Step 1: filter by Employee dropdown
  const queryMatchedRows = useMemo(() => {
    if (!selectedEmpId) return allReport.rows;
    return allReport.rows.filter(({ employee }) => String(employee.id) === selectedEmpId);
  }, [allReport.rows, selectedEmpId]);

  // Step 2: filter by Show dropdown
  const showMatchedRows = useMemo(
    () => queryMatchedRows.filter(({ metrics }) => matchesShowFilter(metrics, showFilter)),
    [queryMatchedRows, showFilter]
  );

  const showCounts = useMemo(() => {
    const counts: Record<ShowFilter, number> = {
      everyone: queryMatchedRows.length,
      has_absences: 0,
      has_late: 0,
      has_half_days: 0,
      has_short_shifts: 0,
      no_attendance: 0,
    };
    for (const r of queryMatchedRows) {
      if (r.metrics.daysAbsent > 0) counts.has_absences++;
      if (r.metrics.lateCheckInCount > 0) counts.has_late++;
      if (r.metrics.halfDaysCount > 0) counts.has_half_days++;
      if (r.metrics.earlyCheckOutCount > 0) counts.has_short_shifts++;
      if (r.metrics.daysPresent <= 0) counts.no_attendance++;
    }
    return counts;
  }, [queryMatchedRows]);

  // Live counts for the 4 consistent percentage bands (<=50%, 51-75%, 76-90%, 91-100%)
  const pctCounts = useMemo(() => {
    const counts: Record<PctBandFilter, number> = {
      any: showMatchedRows.length,
      lte_50: 0,
      '51_75': 0,
      '76_90': 0,
      '91_100': 0,
    };
    for (const r of showMatchedRows) {
      const pct = getMetricPct(r.metrics, selectedMetric);
      if (pct <= 50) counts.lte_50++;
      else if (pct <= 75) counts['51_75']++;
      else if (pct <= 90) counts['76_90']++;
      else counts['91_100']++;
    }
    return counts;
  }, [showMatchedRows, selectedMetric]);

  // Step 3: apply selected Metric + Percentage band filter and sort
  const filteredRows = useMemo(() => {
    const list = showMatchedRows.filter(({ metrics }) =>
      matchesPctBand(getMetricPct(metrics, selectedMetric), pctBand)
    );

    list.sort((a, b) => {
      const mul = sortDir === 'asc' ? 1 : -1;
      switch (sortKey) {
        case 'name':
          return mul * a.employee.fullName.localeCompare(b.employee.fullName);
        case 'attendance':
          return mul * (a.metrics.attendanceRatePercent - b.metrics.attendanceRatePercent);
        case 'present':
          return mul * (a.metrics.daysPresent - b.metrics.daysPresent);
        case 'absent':
          return mul * (a.metrics.daysAbsent - b.metrics.daysAbsent);
        case 'leave':
          return mul * (a.metrics.leaveDays - b.metrics.leaveDays);
        case 'halfDays':
          return mul * (a.metrics.halfDaysCount - b.metrics.halfDaysCount);
        case 'late':
          return mul * (a.metrics.lateCheckInCount - b.metrics.lateCheckInCount);
        case 'shortShifts':
          return mul * (a.metrics.earlyCheckOutCount - b.metrics.earlyCheckOutCount);
        case 'checkIns':
          return mul * (a.metrics.totalCheckInCount - b.metrics.totalCheckInCount);
        case 'checkOuts':
          return mul * (a.metrics.totalCheckOutCount - b.metrics.totalCheckOutCount);
        default:
          return 0;
      }
    });

    return list;
  }, [showMatchedRows, selectedMetric, pctBand, sortKey, sortDir]);

  const selectionStats = useMemo(() => {
    const count = filteredRows.length;
    const totalElapsed = filteredRows.reduce((s, r) => s + r.metrics.elapsedWorkingDays, 0);
    const sumPresent =
      Math.round(filteredRows.reduce((s, r) => s + r.metrics.daysPresent, 0) * 100) / 100;
    const sumAbsent =
      Math.round(filteredRows.reduce((s, r) => s + r.metrics.daysAbsent, 0) * 100) / 100;
    const sumLeave =
      Math.round(filteredRows.reduce((s, r) => s + r.metrics.leaveDays, 0) * 100) / 100;
    const sumHalfDays = filteredRows.reduce((s, r) => s + r.metrics.halfDaysCount, 0);
    const sumLate = filteredRows.reduce((s, r) => s + r.metrics.lateCheckInCount, 0);
    const sumShortShifts = filteredRows.reduce((s, r) => s + r.metrics.earlyCheckOutCount, 0);
    const sumCheckIns = filteredRows.reduce((s, r) => s + r.metrics.totalCheckInCount, 0);
    const sumCheckOuts = filteredRows.reduce((s, r) => s + r.metrics.totalCheckOutCount, 0);
    const sumWorkMinutes = filteredRows.reduce((s, r) => s + r.metrics.totalWorkMinutes, 0);
    const noAttendanceCount = filteredRows.filter((r) => r.metrics.daysPresent <= 0).length;
    const avgAttendance =
      totalElapsed > 0 ? Math.round((sumPresent / totalElapsed) * 100) : 0;
    const avgShiftMinutes = sumPresent > 0 ? Math.round(sumWorkMinutes / sumPresent) : 0;

    return {
      count,
      avgAttendance,
      avgShiftMinutes,
      sumPresent,
      sumAbsent,
      sumLeave,
      sumHalfDays,
      sumLate,
      sumShortShifts,
      sumCheckIns,
      sumCheckOuts,
      noAttendanceCount,
    };
  }, [filteredRows]);

  const topLate = useMemo(
    () =>
      [...filteredRows]
        .filter((r) => r.metrics.lateCheckInCount > 0)
        .sort((a, b) => b.metrics.lateCheckInCount - a.metrics.lateCheckInCount)
        .slice(0, 5),
    [filteredRows]
  );

  const topAbsent = useMemo(
    () =>
      [...filteredRows]
        .filter((r) => r.metrics.daysAbsent > 0)
        .sort((a, b) => b.metrics.daysAbsent - a.metrics.daysAbsent)
        .slice(0, 5),
    [filteredRows]
  );

  const topShortShifts = useMemo(
    () =>
      [...filteredRows]
        .filter((r) => r.metrics.earlyCheckOutCount > 0)
        .sort((a, b) => b.metrics.earlyCheckOutCount - a.metrics.earlyCheckOutCount)
        .slice(0, 5),
    [filteredRows]
  );

  const hasActiveFilters =
    selectedEmpId !== '' || showFilter !== 'everyone' || pctBand !== 'any';

  const dateRangeLabel = `${formatHumanDate(allReport.startDate)} to ${formatHumanDate(
    allReport.endDate
  )}`;

  const handleDownloadCsv = () => {
    const lines: string[] = [
      [
        'Employee',
        'Code',
        'Working days',
        'Attendance %',
        'Present',
        'Absent',
        'Absent %',
        'Leave / half off',
        'Leave %',
        'Half days',
        'Half days %',
        'Weekly offs',
        'Holidays',
        'Late',
        'Late %',
        'Short shifts',
        'Short shifts %',
        'Check-ins',
        'Check-outs',
      ]
        .map(csvCell)
        .join(','),
    ];

    for (const { employee, metrics } of filteredRows) {
      const p = getEmployeePercentages(metrics);
      lines.push(
        [
          employee.fullName,
          employee.employeeCode,
          metrics.totalWorkingDays,
          `${p.attendancePct}%`,
          metrics.daysPresent,
          metrics.daysAbsent,
          `${p.absentPct}%`,
          metrics.leaveDays,
          `${p.leavePct}%`,
          metrics.halfDaysCount,
          `${p.halfDayPct}%`,
          metrics.weekendDays,
          metrics.holidayDaysOnWorkdays,
          metrics.lateCheckInCount,
          `${p.latePct}%`,
          metrics.earlyCheckOutCount,
          `${p.shortPct}%`,
          metrics.totalCheckInCount,
          metrics.totalCheckOutCount,
        ]
          .map(csvCell)
          .join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `attendance-${allReport.startDate}-to-${allReport.endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const shareSnapshot = useMemo(
    () => ({
      dateRangeLabel,
      workingDaysPerEmployee: allReport.totals.totalWorkingDays,
      weeklyOffDays: allReport.totals.weekendDays,
      holidayDays: allReport.totals.holidayDaysOnWorkdays,
      generatedAtLabel: loadedAt || formatNowStamp(new Date()),
      employeesCount: selectionStats.count,
      totalEmployeesCount: allReport.employeeCount,
      averageAttendance: selectionStats.avgAttendance,
      absentDays: selectionStats.sumAbsent,
      lateArrivals: selectionStats.sumLate,
      halfDays: selectionStats.sumHalfDays,
      noAttendanceCount: selectionStats.noAttendanceCount,
      shortShifts: selectionStats.sumShortShifts,
      leaveDays: selectionStats.sumLeave,
      totalCheckIns: selectionStats.sumCheckIns,
      totalCheckOuts: selectionStats.sumCheckOuts,
      rows: filteredRows,
    }),
    [dateRangeLabel, allReport, loadedAt, selectionStats, filteredRows]
  );

  const shareFilename = `attendance-share-${allReport.startDate}-to-${allReport.endDate}.html`;

  const handleSaveCopyToShare = () => {
    const html = buildShareableHtmlSnapshot(shareSnapshot);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = shareFilename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const maxLateVal = topLate[0]?.metrics.lateCheckInCount ?? 1;
  const maxAbsentVal = topAbsent[0]?.metrics.daysAbsent ?? 1;
  const maxShortVal = topShortShifts[0]?.metrics.earlyCheckOutCount ?? 1;

  return (
    <div className="min-h-screen w-full bg-[#f4f6fa] text-[#111827]">
      <div className="w-full space-y-4 px-4 py-5 sm:px-6 lg:px-8">
        {/* Header */}
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[24px] font-bold leading-tight tracking-tight text-slate-900">
                Attendance
              </h1>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Live SQL Server
              </span>
              {selectionStats.avgShiftMinutes > 0 ? (
                <span className="rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
                  Avg shift: {formatMinutesAsDuration(selectionStats.avgShiftMinutes)}
                </span>
              ) : null}
            </div>
            <p className="mt-1 text-[13px] text-slate-500">
              {dateRangeLabel} · {allReport.totals.totalWorkingDays} working days ·{' '}
              {allReport.totals.weekendDays} weekly offs · {allReport.totals.holidayDaysOnWorkdays}{' '}
              holidays
              {loadedAt ? ` · updated ${loadedAt}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowHalfDayGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <Info className="h-3.5 w-3.5 text-slate-500" />
              Half-day rule
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-800 shadow-[0_1px_1px_rgba(0,0,0,0.02)] transition-colors hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5 text-slate-500" />
              Download CSV
            </button>
            <button
              type="button"
              onClick={handleSaveCopyToShare}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1d66d2] px-3.5 py-2 text-[13px] font-medium text-white shadow-[0_1px_3px_rgba(29,102,210,0.25)] transition-colors hover:bg-[#1857b6]"
            >
              <Share2 className="h-3.5 w-3.5" />
              Save copy to share
            </button>
          </div>
        </header>

        {/* Optional Collapsible Half-Day Calculation Guide */}
        {showHalfDayGuide ? (
          <section className="rounded-xl border border-blue-200 bg-blue-50/60 px-5 py-4 text-[13px] text-slate-700">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-slate-900">
                  How Half Days are currently calculated (8-hour shift)
                </p>
                <p className="mt-1 text-[12px] text-slate-600">
                  Current rule: Any completed past working day where{' '}
                  <strong>(Last Out − First In)</strong> is <strong>greater than 0 and under 6h 00m</strong>{' '}
                  (or explicitly marked <code>0.5</code> / <code>Half</code> in SQL Server) counts as{' '}
                  <strong>0.5 Present + 0.5 Leave</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowHalfDayGuide(false)}
                className="rounded-md p-1 text-slate-400 hover:bg-blue-100 hover:text-slate-700"
                aria-label="Close half-day guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-3 text-[12px]">
              <div className="rounded-lg border border-blue-100 bg-white px-3 py-2">
                <p className="font-semibold text-slate-900">Full day</p>
                <p className="mt-0.5 text-slate-600">≥ 8h 00m span → 1.0 Present (6h–7h59m = 1.0 Present + Short shift)</p>
              </div>
              <div className="rounded-lg border border-blue-100 bg-white px-3 py-2">
                <p className="font-semibold text-slate-900">Half day (current)</p>
                <p className="mt-0.5 text-slate-600">&gt; 0m to 5h 59m span → 0.5 Present + 0.5 Leave</p>
              </div>
              <div className="rounded-lg border border-blue-100 bg-white px-3 py-2">
                <p className="font-semibold text-slate-900">Absent / Full leave</p>
                <p className="mt-0.5 text-slate-600">No check-in (1900-01-01) → Status = Absent or approved Leave</p>
              </div>
            </div>
          </section>
        ) : null}

        {/* Filter Card */}
        <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              loadRange(fromInput, toInput);
            }}
            className="flex flex-wrap items-end gap-3 px-4 py-3.5"
          >
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">From</span>
              <input
                type="date"
                value={fromInput}
                onChange={(e) => setFromInput(e.target.value)}
                className="h-9 w-[154px] rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] tabular-nums text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">To</span>
              <input
                type="date"
                value={toInput}
                onChange={(e) => setToInput(e.target.value)}
                className="h-9 w-[154px] rounded-lg border border-slate-300 bg-white px-2.5 text-[13px] tabular-nums text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">Employee</span>
              <select
                value={selectedEmpId}
                onChange={(e) => {
                  setSelectedEmpId(e.target.value);
                  if (activeEmployeeId !== null) {
                    setActiveEmployeeId(null);
                    setSingleReport(null);
                  }
                }}
                className="kpi-select w-[240px] rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="">All employees ({employeeOptions.length})</option>
                {employeeOptions.map((emp) => (
                  <option key={emp.id} value={String(emp.id)}>
                    {emp.fullName} (#{emp.employeeCode})
                  </option>
                ))}
              </select>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="h-9 rounded-lg bg-[#1d66d2] px-4 text-[13px] font-medium text-white shadow-sm transition-colors hover:bg-[#1857b6] disabled:opacity-60"
            >
              {loading ? 'Loading...' : 'Update'}
            </button>

            {/* Quick Date Presets */}
            <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
              <span className="mr-1 text-[11px] font-medium text-slate-400">Quick range:</span>
              <button
                type="button"
                onClick={() => applyDatePreset('last_7_days')}
                className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                Last 7 days
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('this_month')}
                className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                This month
              </button>
              <button
                type="button"
                onClick={() => applyDatePreset('last_month')}
                className="h-8 rounded-md border border-slate-200 bg-slate-50 px-2.5 text-[12px] font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900"
              >
                Last month
              </button>
            </div>
          </form>

          <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 px-4 py-3">
            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">Show</span>
              <select
                value={showFilter}
                onChange={(e) => setShowFilter(e.target.value as ShowFilter)}
                className="kpi-select w-[210px] rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="everyone">Everyone ({showCounts.everyone})</option>
                <option value="has_absences">Has absences ({showCounts.has_absences})</option>
                <option value="has_late">Has late arrivals ({showCounts.has_late})</option>
                <option value="has_half_days">Has half days ({showCounts.has_half_days})</option>
                <option value="has_short_shifts">Has short shifts ({showCounts.has_short_shifts})</option>
                <option value="no_attendance">No attendance at all ({showCounts.no_attendance})</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">Filter by metric</span>
              <select
                value={selectedMetric}
                onChange={(e) => handleMetricChange(e.target.value as MetricFilterKey)}
                className="kpi-select w-[240px] rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="attendance">Attendance (% of working days)</option>
                <option value="late">Late arrivals (% of present)</option>
                <option value="absent">Absent (% of working days)</option>
                <option value="short">Short shifts (% of present)</option>
                <option value="leave">Leave (% of working days)</option>
                <option value="half_days">Half days (% of present)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">Percentage</span>
              <select
                value={pctBand}
                onChange={(e) => setPctBand(e.target.value as PctBandFilter)}
                className="kpi-select w-[210px] rounded-lg border border-slate-300 bg-white text-[13px] text-slate-900 focus:border-[#1d66d2] focus:outline-none focus:ring-2 focus:ring-blue-100"
              >
                <option value="any">Any ({pctCounts.any})</option>
                <option value="lte_50">50% and less ({pctCounts.lte_50})</option>
                <option value="51_75">51% – 75% ({pctCounts['51_75']})</option>
                <option value="76_90">76% – 90% ({pctCounts['76_90']})</option>
                <option value="91_100">91% – 100% ({pctCounts['91_100']})</option>
              </select>
            </label>

            <button
              type="button"
              onClick={handleClearFilters}
              className="h-9 whitespace-nowrap rounded-lg border border-slate-300 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              Clear filters
            </button>
          </div>

          {/* Active filter pills */}
          {hasActiveFilters ? (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-[12px]">
              <span className="text-slate-500">Active filters:</span>
              {selectedEmployeeObj ? (
                <button
                  type="button"
                  onClick={() => setSelectedEmpId('')}
                  className="inline-flex items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 font-medium text-blue-700 hover:bg-blue-100"
                >
                  Employee: {selectedEmployeeObj.fullName}
                  <X className="h-3 w-3" />
                </button>
              ) : null}
              {showFilter !== 'everyone' ? (
                <button
                  type="button"
                  onClick={() => setShowFilter('everyone')}
                  className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 font-medium text-amber-800 hover:bg-amber-100"
                >
                  {showLabel(showFilter)}
                  <X className="h-3 w-3" />
                </button>
              ) : null}
              {pctBand !== 'any' ? (
                <button
                  type="button"
                  onClick={() => setPctBand('any')}
                  className="inline-flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2.5 py-0.5 font-medium text-orange-800 hover:bg-orange-100"
                >
                  {metricLabel(selectedMetric)}: {pctBandLabel(pctBand)}
                  <X className="h-3 w-3" />
                </button>
              ) : null}
              {filteredRows.length === 0 && showMatchedRows.length > 0 && pctBand !== 'any' ? (
                <span className="ml-1 text-orange-700">
                  ({showMatchedRows.length} match found outside &ldquo;{pctBandLabel(pctBand)}&rdquo;)
                </span>
              ) : null}
            </div>
          ) : null}
        </section>

        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-[13px] text-red-800">
            {error}{' '}
            <span className="text-red-700/80">The figures below are from the previous search.</span>
          </div>
        ) : null}

        {/* 8 Polished KPI Cards (4 x 2 Grid) */}
        <section
          className={cn(
            'grid grid-cols-2 gap-3 lg:grid-cols-4 transition-opacity',
            loading && 'opacity-65'
          )}
        >
          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Employees</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                <Users className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.count}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">
              of {allReport.employeeCount} active employees
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Average attendance</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1d66d2]">
                <TrendingUp className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.avgAttendance}%
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-[#1d66d2] transition-all duration-300"
                style={{ width: `${Math.min(100, selectionStats.avgAttendance)}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Days present</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
                <CalendarCheck2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {formatDayNumber(selectionStats.sumPresent)}
            </p>
            <p className="mt-1.5 text-[11px] tabular-nums text-slate-500">
              {formatDayNumber(selectionStats.sumLeave)} leave / half day off
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Absent days</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-50 text-[#f97316]">
                <CalendarX2 className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {formatDayNumber(selectionStats.sumAbsent)}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">Status = Absent in logs</p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Late arrivals</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                <ClockAlert className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.sumLate}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">First check-in after 11:30 AM</p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Half days</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                <Clock className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.sumHalfDays}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">Completed shift under 6h</p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">Short shifts</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-600">
                <TimerOff className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.sumShortShifts}
            </p>
            <p className="mt-1.5 text-[11px] text-slate-500">Daily span under 8h 00m</p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium text-slate-500">No attendance at all</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <UserX className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-[28px] font-bold leading-none tabular-nums text-slate-900">
              {selectionStats.noAttendanceCount}
            </p>
            <p className="mt-1.5 text-[11px] tabular-nums text-slate-500">
              {selectionStats.sumCheckIns} in · {selectionStats.sumCheckOuts} out punches
            </p>
          </div>
        </section>

        {/* Visual Analytics Widgets Row */}
        <AnalyticsWidgets
          baseRows={showMatchedRows}
          filteredRows={filteredRows}
          activeBand={selectedMetric === 'attendance' ? pctBand : 'any'}
          onSelectBand={handleSelectAttendanceBand}
          sumPresent={selectionStats.sumPresent}
          sumAbsent={selectionStats.sumAbsent}
          sumLeave={selectionStats.sumLeave}
          sumLate={selectionStats.sumLate}
          sumShortShifts={selectionStats.sumShortShifts}
          sumCheckIns={selectionStats.sumCheckIns}
          sumCheckOuts={selectionStats.sumCheckOuts}
          sumHalfDays={selectionStats.sumHalfDays}
        />

        {/* 3 Compact Leaderboard Cards */}
        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <h2 className="text-[13px] font-semibold text-slate-900">Most late arrivals</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">First check-in after 11:30 AM</p>
            {topLate.length === 0 ? (
              <p className="mt-3 text-[12px] text-slate-500">None in this selection.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {topLate.map(({ employee, metrics }) => (
                  <li key={employee.id}>
                    <button
                      type="button"
                      onClick={() => openEmployeeDetail(employee.id)}
                      className="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-left text-[12px] transition-colors hover:bg-slate-50"
                    >
                      <span className="w-28 shrink-0 truncate font-medium text-slate-800">
                        {employee.fullName}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-500"
                          style={{
                            width: `${Math.max(8, (metrics.lateCheckInCount / maxLateVal) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-slate-900">
                        {metrics.lateCheckInCount}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <h2 className="text-[13px] font-semibold text-slate-900">Most absent days</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Days marked absent</p>
            {topAbsent.length === 0 ? (
              <p className="mt-3 text-[12px] text-slate-500">None in this selection.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {topAbsent.map(({ employee, metrics }) => (
                  <li key={employee.id}>
                    <button
                      type="button"
                      onClick={() => openEmployeeDetail(employee.id)}
                      className="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-left text-[12px] transition-colors hover:bg-slate-50"
                    >
                      <span className="w-28 shrink-0 truncate font-medium text-slate-800">
                        {employee.fullName}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-[#f97316]"
                          style={{
                            width: `${Math.max(8, (metrics.daysAbsent / maxAbsentVal) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-slate-900">
                        {formatDayNumber(metrics.daysAbsent)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white px-4 py-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <h2 className="text-[13px] font-semibold text-slate-900">Most short shifts</h2>
            <p className="mt-0.5 text-[11px] text-slate-500">Daily span under 8h 00m</p>
            {topShortShifts.length === 0 ? (
              <p className="mt-3 text-[12px] text-slate-500">None in this selection.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {topShortShifts.map(({ employee, metrics }) => (
                  <li key={employee.id}>
                    <button
                      type="button"
                      onClick={() => openEmployeeDetail(employee.id)}
                      className="flex w-full items-center gap-2.5 rounded-md px-1 py-1 text-left text-[12px] transition-colors hover:bg-slate-50"
                    >
                      <span className="w-28 shrink-0 truncate font-medium text-slate-800">
                        {employee.fullName}
                      </span>
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-rose-500"
                          style={{
                            width: `${Math.max(8, (metrics.earlyCheckOutCount / maxShortVal) * 100)}%`,
                          }}
                        />
                      </div>
                      <span className="w-7 shrink-0 text-right font-semibold tabular-nums text-slate-900">
                        {metrics.earlyCheckOutCount}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Main Table / Individual Drill-Down */}
        {activeEmployeeId !== null && (singleReport || detailLoading) ? (
          <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setActiveEmployeeId(null);
                    setSingleReport(null);
                  }}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                >
                  ← All employees
                </button>
                {singleReport ? (
                  <div className="text-[14px]">
                    <span className="font-semibold text-slate-900">
                      {singleReport.employee.fullName}
                    </span>{' '}
                    <span className="text-[12px] text-slate-500">
                      ({singleReport.employee.employeeCode})
                      {singleReport.employee.designation
                        ? ` · ${singleReport.employee.designation}`
                        : ''}
                    </span>
                  </div>
                ) : (
                  <span className="text-[13px] text-slate-500">Loading employee logs...</span>
                )}
              </div>

              {singleReport ? (
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      ['daily', `Daily (${singleReport.dailySummaries.length})`],
                      ['punches', `Punches (${singleReport.punchSessions.length})`],
                      ['late', `Late (${singleReport.metrics.lateCheckInCount})`],
                      ['early', `Short shifts (${singleReport.metrics.earlyCheckOutCount})`],
                      [
                        'absences',
                        `Absent & leave (${formatDayNumber(
                          singleReport.metrics.daysAbsent + singleReport.metrics.leaveDays
                        )})`,
                      ],
                    ] as Array<[DetailTab, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setDetailTab(id)}
                      className={cn(
                        'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                        detailTab === id
                          ? 'bg-[#1d66d2] text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {detailLoading || !singleReport ? (
              <div className="px-5 py-10 text-center text-[13px] text-slate-500">
                Loading daily attendance and punches...
              </div>
            ) : detailTab === 'punches' ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[12px] font-medium text-slate-500">
                      <th className="px-5 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Check-in</th>
                      <th className="px-3 py-2.5">Check-out</th>
                      <th className="px-3 py-2.5 text-right">Duration</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-5 py-2.5">Device / Note</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {singleReport.punchSessions.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-5 py-8 text-center text-slate-500">
                          No punch records found.
                        </td>
                      </tr>
                    ) : (
                      singleReport.punchSessions.map((s) => (
                        <tr key={s.id} className="hover:bg-slate-50/70">
                          <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">
                            <span className="font-medium text-slate-900">{s.date}</span>{' '}
                            <span className="text-slate-400">{s.dayName}</span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                            {formatClockTime12h(s.checkInTime)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                            {formatClockTime12h(s.checkOutTime)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                            {formatMinutesAsDuration(s.spanMinutes)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[12px]">
                            {s.pairStatus !== 'paired' ? (
                              <span className="text-slate-400">Unpaired</span>
                            ) : (
                              <span className="text-slate-700">Paired</span>
                            )}
                          </td>
                          <td className="px-5 py-2.5 text-[12px] text-slate-500">
                            {s.remarks || s.checkInDevice || s.checkOutDevice || '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[12px] font-medium text-slate-500">
                      <th className="px-5 py-2.5">Date</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-3 py-2.5">First in</th>
                      <th className="px-3 py-2.5">Last out</th>
                      <th className="px-3 py-2.5 text-right">Span</th>
                      <th className="px-3 py-2.5 text-center">In / Out</th>
                      <th className="px-3 py-2.5">Late</th>
                      <th className="px-5 py-2.5">Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {singleReport.dailySummaries
                      .filter((d) => {
                        if (detailTab === 'late') return d.dailyIsLate;
                        if (detailTab === 'early') return d.dailyIsEarly;
                        if (detailTab === 'absences')
                          return (
                            d.absentValue > 0 ||
                            d.leaveValue > 0 ||
                            d.isHalfDay ||
                            d.status === 'absent' ||
                            d.status === 'leave'
                          );
                        return true;
                      })
                      .map((d) => {
                        const badge = dayStatusBadge(d.status);
                        return (
                          <tr key={d.date} className="hover:bg-slate-50/70">
                            <td className="whitespace-nowrap px-5 py-2.5 tabular-nums">
                              <span className="font-medium text-slate-900">{d.date}</span>{' '}
                              <span className="text-slate-400">{d.dayName}</span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5">
                              <span
                                className={cn(
                                  'inline-block rounded border px-2 py-0.5 text-[11px] font-medium',
                                  badge.className
                                )}
                              >
                                {d.holidayName && d.status === 'holiday'
                                  ? d.holidayName
                                  : badge.label}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                              {formatClockTime12h(d.firstInTime)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 tabular-nums">
                              {formatClockTime12h(d.lastOutTime)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                              {formatMinutesAsDuration(d.dailySpanMinutes)}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-center tabular-nums text-slate-600">
                              {d.checkInCount} / {d.checkOutCount}
                            </td>
                            <td className="whitespace-nowrap px-3 py-2.5 text-[12px]">
                              {d.dailyIsLate ? (
                                <span className="font-medium text-amber-700">
                                  {formatSecondsAsDelay(d.dailyLateBySeconds)}
                                </span>
                              ) : d.firstInTime ? (
                                <span className="text-slate-500">On time</span>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                            <td className="px-5 py-2.5 text-[12px] text-slate-500">
                              {d.leaveReasonNote ||
                                (d.dailyIsEarly && d.dailyShortByMinutes > 0
                                  ? `Short ${formatMinutesAsDuration(d.dailyShortByMinutes)}`
                                  : '—')}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : (
          <section className="rounded-xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3.5">
              <p className="text-[14px] font-semibold text-slate-900">
                {filteredRows.length} of {allReport.employeeCount} employees
              </p>

              <div className="flex flex-wrap items-center gap-4 text-[12px] text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#1d66d2]" />
                  Present
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#f97316]" />
                  Absent
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[2px] bg-[#10b981]" />
                  Leave or half day off
                </span>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[12px] font-medium text-slate-500">
                    <th className="px-5 py-2.5">
                      <button
                        type="button"
                        onClick={() => handleSort('name')}
                        className="hover:text-slate-900"
                      >
                        Employee{sortArrow('name')}
                      </button>
                    </th>
                    <th className="w-[220px] px-3 py-2.5">Working days</th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('attendance')}
                        className="hover:text-slate-900"
                      >
                        Attendance{sortArrow('attendance')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('present')}
                        className="hover:text-slate-900"
                      >
                        Present{sortArrow('present')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('absent')}
                        className="hover:text-slate-900"
                      >
                        Absent{sortArrow('absent')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('leave')}
                        className="hover:text-slate-900"
                      >
                        Leave / half off{sortArrow('leave')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('halfDays')}
                        className="hover:text-slate-900"
                      >
                        Half days{sortArrow('halfDays')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('late')}
                        className="hover:text-slate-900"
                      >
                        Late{sortArrow('late')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('shortShifts')}
                        className="font-semibold text-slate-800 hover:text-slate-900"
                      >
                        Short shifts{sortArrow('shortShifts')}
                      </button>
                    </th>
                    <th className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('checkIns')}
                        className="hover:text-slate-900"
                      >
                        Check-ins{sortArrow('checkIns')}
                      </button>
                    </th>
                    <th className="px-5 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort('checkOuts')}
                        className="hover:text-slate-900"
                      >
                        Check-outs{sortArrow('checkOuts')}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="px-5 py-10 text-center">
                        <p className="text-[13px] font-medium text-slate-700">
                          No employees match all active filters.
                        </p>
                        {showMatchedRows.length > 0 && pctBand !== 'any' ? (
                          <p className="mt-1 text-[12px] text-slate-500">
                            {showMatchedRows.length} employee(s) match your Employee &amp; Show
                            filters, but fall outside <strong>{pctBandLabel(pctBand)}</strong> for{' '}
                            <strong>{metricLabel(selectedMetric)}</strong>.
                          </p>
                        ) : null}
                        <div className="mt-3 flex flex-wrap justify-center gap-2">
                          {pctBand !== 'any' ? (
                            <button
                              type="button"
                              onClick={() => setPctBand('any')}
                              className="rounded-md bg-[#1d66d2] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1857b6]"
                            >
                              Set Percentage to Any
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={handleClearFilters}
                            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-[12px] font-medium text-slate-700 hover:bg-slate-50"
                          >
                            Clear all filters
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map(({ employee, metrics }) => {
                      const denom = Math.max(metrics.elapsedWorkingDays, 1);
                      const pPct = Math.min(100, (metrics.daysPresent / denom) * 100);
                      const aPct = Math.min(100 - pPct, (metrics.daysAbsent / denom) * 100);
                      const lPct = Math.min(100 - pPct - aPct, (metrics.leaveDays / denom) * 100);
                      const rates = getEmployeePercentages(metrics);

                      return (
                        <tr
                          key={employee.id}
                          onClick={() => openEmployeeDetail(employee.id)}
                          className="cursor-pointer transition-colors hover:bg-blue-50/40"
                        >
                          <td className="whitespace-nowrap px-5 py-3">
                            <div className="flex items-center gap-2.5">
                              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[10px] font-semibold text-slate-600">
                                {getInitials(employee.fullName)}
                              </span>
                              <div>
                                <p className="font-medium text-slate-900">{employee.fullName}</p>
                                <p className="text-[11px] text-slate-400">
                                  #{employee.employeeCode}
                                  {employee.designation ? ` · ${employee.designation}` : ''}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <div
                              className="flex h-3 w-full overflow-hidden rounded-[4px] bg-slate-200/80"
                              title={`Present: ${formatDayNumber(
                                metrics.daysPresent
                              )}, Absent: ${formatDayNumber(
                                metrics.daysAbsent
                              )}, Leave/half off: ${formatDayNumber(metrics.leaveDays)}`}
                            >
                              {pPct > 0 ? (
                                <span
                                  className="h-full bg-[#1d66d2]"
                                  style={{ width: `${pPct}%` }}
                                />
                              ) : null}
                              {aPct > 0 ? (
                                <span
                                  className="h-full bg-[#f97316]"
                                  style={{ width: `${aPct}%` }}
                                />
                              ) : null}
                              {lPct > 0 ? (
                                <span
                                  className="h-full bg-[#10b981]"
                                  style={{ width: `${lPct}%` }}
                                />
                              ) : null}
                            </div>
                          </td>
                          <td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-800">
                            {rates.attendancePct}%
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-800">
                            {formatDayNumber(metrics.daysPresent)}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {metrics.daysAbsent > 0 ? (
                              <div>
                                <span className="rounded-md bg-orange-50 px-1.5 py-0.5 text-[12px] font-semibold text-orange-700">
                                  {formatDayNumber(metrics.daysAbsent)}
                                </span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {rates.absentPct}%
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {metrics.leaveDays > 0 ? (
                              <div>
                                <span className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[12px] font-medium text-emerald-700">
                                  {formatDayNumber(metrics.leaveDays)}
                                </span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {rates.leavePct}%
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {metrics.halfDaysCount > 0 ? (
                              <div>
                                <span className="font-medium text-slate-800">
                                  {metrics.halfDaysCount}
                                </span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {rates.halfDayPct}%
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">
                            {metrics.lateCheckInCount > 0 ? (
                              <div>
                                <span className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[12px] font-semibold text-amber-800">
                                  {metrics.lateCheckInCount}
                                </span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {rates.latePct}%
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-800">
                            {metrics.earlyCheckOutCount > 0 ? (
                              <div>
                                <span>{metrics.earlyCheckOutCount}</span>
                                <div className="mt-0.5 text-[10px] text-slate-400">
                                  {rates.shortPct}%
                                </div>
                              </div>
                            ) : (
                              <span className="text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums text-slate-700">
                            {metrics.totalCheckInCount}
                          </td>
                          <td className="px-5 py-3 text-right tabular-nums text-slate-700">
                            {metrics.totalCheckOutCount}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
