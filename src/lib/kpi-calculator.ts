import type {
  AttendanceDayRecord,
  AttendanceKpiMetrics,
  AttendancePunch,
  DailyAttendanceSummary,
  DataSourceMode,
  DayStatus,
  Employee,
  EmployeeKpiReport,
  EvaluatedPunchSession,
  Holiday,
  KpiRules,
  LeaveEntry,
} from '@/types/kpi';
import { getRequiredSpanMinutes } from './kpi-config';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function formatDateISO(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getDaysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

export function getMonthBoundsISO(year: number, month: number): {
  startDate: string;
  endDate: string;
} {
  return {
    startDate: formatDateISO(year, month, 1),
    endDate: formatDateISO(year, month, getDaysInMonth(year, month)),
  };
}

export function enumerateDatesISO(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const [ey, em, ed] = endDate.split('-').map(Number);
  const cursor = new Date(sy, sm - 1, sd);
  const end = new Date(ey, em - 1, ed);
  const maxDays = 370;

  while (cursor <= end && dates.length < maxDays) {
    dates.push(
      formatDateISO(cursor.getFullYear(), cursor.getMonth() + 1, cursor.getDate())
    );
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

export function getDayOfWeek(dateIso: string): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(y, m - 1, d).getDay();
}

export function isWeekendDay(dayOfWeek: number): boolean {
  // Weekly offs: Saturday (6) and Sunday (0)
  return dayOfWeek === 0 || dayOfWeek === 6;
}

export function timeToSeconds(timeStr: string): number {
  const parts = timeStr.trim().split(':').map(Number);
  const h = parts[0] ?? 0;
  const m = parts[1] ?? 0;
  const s = parts[2] ?? 0;
  return h * 3600 + m * 60 + s;
}

export function getTodayISO(): string {
  const now = new Date();
  return formatDateISO(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function roundHalf(value: number): number {
  return Math.round(value * 100) / 100;
}

function findLeaveForDate(leaves: LeaveEntry[], dateIso: string): LeaveEntry | undefined {
  const matching = leaves.filter((l) => l.startDate <= dateIso && dateIso <= l.endDate);
  return matching.find((l) => l.isApproved) ?? matching[0];
}

function evaluateDayPunches(
  dateIso: string,
  punches: AttendancePunch[],
  isWorkingDay: boolean,
  holidayName: string | undefined,
  rules: KpiRules
): EvaluatedPunchSession[] {
  const dayOfWeek = getDayOfWeek(dateIso);
  const dayName = DAY_NAMES[dayOfWeek];
  const cutoffSeconds = timeToSeconds(rules.lateCutoff);
  const requiredSpanMinutes = getRequiredSpanMinutes(rules);

  const sorted = [...punches].sort((a, b) => {
    const diff = timeToSeconds(a.time) - timeToSeconds(b.time);
    if (diff !== 0) return diff;
    if (a.punchType === b.punchType) return a.id - b.id;
    return a.punchType === 'IN' ? -1 : 1;
  });

  const sessions: EvaluatedPunchSession[] = [];
  const openCheckIns: AttendancePunch[] = [];

  for (const punch of sorted) {
    if (punch.punchType === 'IN') {
      openCheckIns.push(punch);
    } else {
      const matchedIn = openCheckIns.shift();
      if (matchedIn) {
        const inSec = timeToSeconds(matchedIn.time);
        const outSec = timeToSeconds(punch.time);
        const lateBySeconds = Math.max(0, inSec - cutoffSeconds);
        const isLateCheckIn = inSec > cutoffSeconds;

        const spanMinutes = Math.max(0, (outSec - inSec) / 60);
        const netWorkMinutes = Math.max(0, spanMinutes - rules.breakMinutes);
        const isEarlyCheckOut = spanMinutes < requiredSpanMinutes;
        const isHalfDaySession = spanMinutes > 0 && spanMinutes < rules.halfDayMaxMinutes;
        const shortByMinutes = isEarlyCheckOut ? requiredSpanMinutes - spanMinutes : 0;

        sessions.push({
          id: `${dateIso}-in${matchedIn.id}-out${punch.id}`,
          date: dateIso,
          dayOfWeek,
          dayName,
          isWorkingDay,
          holidayName,
          checkInId: matchedIn.id,
          checkInTime: matchedIn.time,
          checkInDevice: matchedIn.deviceName,
          isLateCheckIn,
          lateBySeconds,
          checkOutId: punch.id,
          checkOutTime: punch.time,
          checkOutDevice: punch.deviceName,
          isAutoShiftEnd: punch.isAutoShiftEnd,
          spanMinutes,
          netWorkMinutes,
          requiredSpanMinutes,
          isEarlyCheckOut,
          isHalfDaySession,
          shortByMinutes,
          pairStatus: 'paired',
          remarks: punch.remarks || matchedIn.remarks,
        });
      } else {
        sessions.push({
          id: `${dateIso}-out${punch.id}`,
          date: dateIso,
          dayOfWeek,
          dayName,
          isWorkingDay,
          holidayName,
          isLateCheckIn: false,
          lateBySeconds: 0,
          checkOutId: punch.id,
          checkOutTime: punch.time,
          checkOutDevice: punch.deviceName,
          isAutoShiftEnd: punch.isAutoShiftEnd,
          spanMinutes: null,
          netWorkMinutes: null,
          requiredSpanMinutes,
          isEarlyCheckOut: false,
          isHalfDaySession: false,
          shortByMinutes: 0,
          pairStatus: 'missing_checkin',
          remarks: punch.remarks || 'Unpaired check-out',
        });
      }
    }
  }

  for (const openIn of openCheckIns) {
    const inSec = timeToSeconds(openIn.time);
    const lateBySeconds = Math.max(0, inSec - cutoffSeconds);
    const isLateCheckIn = inSec > cutoffSeconds;

    sessions.push({
      id: `${dateIso}-in${openIn.id}`,
      date: dateIso,
      dayOfWeek,
      dayName,
      isWorkingDay,
      holidayName,
      checkInId: openIn.id,
      checkInTime: openIn.time,
      checkInDevice: openIn.deviceName,
      isLateCheckIn,
      lateBySeconds,
      spanMinutes: null,
      netWorkMinutes: null,
      requiredSpanMinutes,
      isEarlyCheckOut: false,
      isHalfDaySession: false,
      shortByMinutes: 0,
      pairStatus: 'missing_checkout',
      remarks: openIn.remarks || 'Missing check-out',
    });
  }

  sessions.sort((a, b) => {
    const aTime = a.checkInTime ?? a.checkOutTime ?? '00:00:00';
    const bTime = b.checkInTime ?? b.checkOutTime ?? '00:00:00';
    return timeToSeconds(aTime) - timeToSeconds(bTime);
  });

  return sessions;
}

export interface CalculateReportInput {
  employee: Employee;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  holidays: Holiday[];
  leaves: LeaveEntry[];
  punches: AttendancePunch[];
  dayRecords?: AttendanceDayRecord[];
  untaggedPunchesByDate?: Map<string, number>;
  rules: KpiRules;
  dataSource: DataSourceMode;
  dataSourceNote: string;
  asOfDate?: string;
}

/**
 * Matches the unified SQL Server KPI query:
 *   - WeeklyOff: Sat/Sun OR WeeklyOff = 1 OR Status LIKE '%WeeklyOff%' / '%Weekly Off%'
 *   - Holiday: Holiday = 1 OR Status LIKE '%Holiday%' OR [dbo].[Holidays]
 *   - IsHalfDay: working day & (DbPresent = 0.5 OR Status LIKE '%Half%' OR past day span < 360m)
 *   - LateCheckInCount: count of days where FirstInTime (from ValidPunches) > 11:30:00 AM
 *   - EarlyCheckOutCount: count of days where (LastOutTime - FirstInTime) < 480m (8h)
 *   - TotalCheckInCount / TotalCheckOutCount: ALL directed IN / OUT punches
 *   - DaysPresent: working day <= Today & (IsHalfDay ? 0.5 : (DbPresent > 0 ? DbPresent : 1 if valid In/Out))
 *   - DaysAbsent: working day <= Today & LOWER(Status) LIKE '%absent%' -> IsHalfDay ? 0.5 : 1
 *   - LeaveDays: working day <= Today & (IsHalfDay ? 0.5 : (no valid In/Out & (missing row OR (DbPresent<=0 & approved leave))))
 */
export function calculateEmployeeKpiReport(input: CalculateReportInput): EmployeeKpiReport {
  const {
    employee,
    startDate,
    endDate,
    holidays,
    leaves,
    punches,
    dayRecords = [],
    untaggedPunchesByDate = new Map<string, number>(),
    rules,
    dataSource,
    dataSourceNote,
  } = input;

  const asOfDate = input.asOfDate ?? getTodayISO();
  const dateList = enumerateDatesISO(startDate, endDate);
  const totalCalendarDays = dateList.length;
  const cutoffSeconds = timeToSeconds(rules.lateCutoff);
  const requiredSpanMinutes = getRequiredSpanMinutes(rules);

  const rangeHolidays = holidays
    .filter((h) => h.date >= startDate && h.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date));

  const mandatoryHolidayMap = new Map<string, Holiday>();
  for (const h of rangeHolidays) {
    if (!h.isOptional && !mandatoryHolidayMap.has(h.date)) {
      mandatoryHolidayMap.set(h.date, h);
    }
  }

  const dayRecordMap = new Map<string, AttendanceDayRecord>();
  for (const rec of dayRecords) {
    if (rec.date >= startDate && rec.date <= endDate) {
      dayRecordMap.set(rec.date, rec);
    }
  }

  const punchesByDate = new Map<string, AttendancePunch[]>();
  for (const punch of punches) {
    if (punch.date < startDate || punch.date > endDate) continue;
    const list = punchesByDate.get(punch.date) ?? [];
    list.push(punch);
    punchesByDate.set(punch.date, list);
  }

  let weekendDays = 0;
  let holidayDaysOnWorkdays = 0;
  let totalWorkingDays = 0;
  let elapsedWorkingDays = 0;
  let futureWorkingDays = 0;
  let daysPresent = 0;
  let weekendOrHolidayWorkDays = 0;
  let daysAbsent = 0;
  let leaveDays = 0;
  let approvedLeaveDays = 0;
  let missingLogLeaveDays = 0;
  let halfDaysCount = 0;
  let unexcusedAbsentDays = 0;

  let totalCheckInCount = 0;
  let totalCheckOutCount = 0;
  let lateCheckInCount = 0;
  let earlyCheckOutCount = 0;
  let totalWorkMinutes = 0;
  let daysWithWork = 0;
  let unpairedPunchesCount = 0;
  let untaggedPunchesCount = 0;

  const dailySummaries: DailyAttendanceSummary[] = [];
  const punchSessions: EvaluatedPunchSession[] = [];

  for (const dateIso of dateList) {
    const dayNumber = Number(dateIso.slice(8, 10));
    const dayOfWeek = getDayOfWeek(dateIso);
    const dayName = DAY_NAMES[dayOfWeek];
    const dayRec = dayRecordMap.get(dateIso);
    const attendanceStatus = (dayRec?.statusText ?? '').trim();
    const statusLower = attendanceStatus.toLowerCase();

    const isWeeklyOff =
      isWeekendDay(dayOfWeek) ||
      Boolean(dayRec?.isWeeklyOffFlag) ||
      /weekly\s*off/i.test(attendanceStatus);
    const holidayFromTable = mandatoryHolidayMap.get(dateIso);
    const isHolidayFlag =
      Boolean(holidayFromTable || dayRec?.isHolidayFlag) ||
      /holiday/i.test(attendanceStatus);
    const holidayName =
      holidayFromTable?.name ?? (isHolidayFlag ? 'Holiday' : undefined);
    const leave = findLeaveForDate(leaves, dateIso);
    const isWorkingDay = !isWeeklyOff && !isHolidayFlag;
    const isFuture = dateIso > asOfDate;
    const isPastDay = dateIso < asOfDate;

    if (isWeeklyOff) weekendDays++;
    if (!isWeeklyOff && isHolidayFlag) holidayDaysOnWorkdays++;
    if (isWorkingDay) {
      totalWorkingDays++;
      if (isFuture) {
        futureWorkingDays++;
      } else {
        elapsedWorkingDays++;
      }
    }

    const dayPunches = punchesByDate.get(dateIso) ?? [];
    const untaggedToday = untaggedPunchesByDate.get(dateIso) ?? 0;
    untaggedPunchesCount += untaggedToday;

    // Sort directed punches ascending by time (matches ValidPunches AscSeq/DescSeq)
    const sortedPunches = [...dayPunches].sort((a, b) => {
      const diff = timeToSeconds(a.time) - timeToSeconds(b.time);
      if (diff !== 0) return diff;
      return a.id - b.id;
    });
    const inPunches = sortedPunches.filter((p) => p.punchType === 'IN');
    const outPunches = sortedPunches.filter((p) => p.punchType === 'OUT');

    const sessions = evaluateDayPunches(dateIso, dayPunches, isWorkingDay, holidayName, rules);
    const dayUnpaired = sessions.filter((s) => s.pairStatus !== 'paired').length;
    const daySpanMinutes = sessions.reduce((sum, s) => sum + (s.spanMinutes ?? 0), 0);
    const dayNetWorkMinutes = sessions.reduce((sum, s) => sum + (s.netWorkMinutes ?? 0), 0);

    // DayBoundaryPunches: strictly from ValidPunches (First IN asc, Last OUT desc)
    const boundaryFirstIn = inPunches[0]?.time;
    const boundaryLastOut = outPunches[outPunches.length - 1]?.time;
    const boundaryInSec = boundaryFirstIn ? timeToSeconds(boundaryFirstIn) : null;
    const boundaryOutSec = boundaryLastOut ? timeToSeconds(boundaryLastOut) : null;

    const boundaryIsLate = boundaryInSec !== null && boundaryInSec > cutoffSeconds;
    const boundaryLateBySeconds =
      boundaryInSec !== null ? Math.max(0, boundaryInSec - cutoffSeconds) : 0;
    const boundarySpanMinutes =
      boundaryInSec !== null && boundaryOutSec !== null && boundaryOutSec >= boundaryInSec
        ? (boundaryOutSec - boundaryInSec) / 60
        : null;
    const boundaryIsEarly =
      boundarySpanMinutes !== null && boundarySpanMinutes < requiredSpanMinutes;
    const boundaryShortByMinutes =
      boundaryIsEarly && boundarySpanMinutes !== null
        ? requiredSpanMinutes - boundarySpanMinutes
        : 0;

    // ValidInTime / ValidOutTime (for display & IsHalfDay span matching SQL DayKPIs)
    const validInTime = dayRec?.inTime ?? boundaryFirstIn;
    const validOutTime = dayRec?.outTime ?? boundaryLastOut;
    const validInSec = validInTime ? timeToSeconds(validInTime) : null;
    const validOutSec = validOutTime ? timeToSeconds(validOutTime) : null;
    const recordSpanMinutes =
      validInSec !== null && validOutSec !== null && validOutSec >= validInSec
        ? (validOutSec - validInSec) / 60
        : null;
    const dailyNetMinutes =
      recordSpanMinutes !== null ? Math.max(0, recordSpanMinutes - rules.breakMinutes) : null;

    // IsHalfDay matching SQL:
    //   DbPresent = 0.5 OR Status LIKE '%Half%'
    //   OR (WorkDate < Today AND span > 0 AND span < 360 AND (no log row OR DbPresent > 0))
    const dbPresent = dayRec?.presentValue ?? 0;
    const isHalfDay =
      isWorkingDay &&
      (dbPresent === 0.5 ||
        statusLower.includes('half') ||
        (isPastDay &&
          recordSpanMinutes !== null &&
          recordSpanMinutes > 0 &&
          recordSpanMinutes < rules.halfDayMaxMinutes &&
          (!dayRec || dbPresent > 0)));

    // Counts:
    //   TotalCheckInCount / TotalCheckOutCount -> every directed punch
    //   LateCheckInCount / EarlyCheckOutCount  -> DayBoundaryPunches (daily mode) or every punch
    const dayLateCount =
      rules.evaluationMode === 'daily'
        ? boundaryIsLate
          ? 1
          : 0
        : sessions.filter((s) => s.isLateCheckIn).length;
    const dayEarlyCount =
      rules.evaluationMode === 'daily'
        ? boundaryIsEarly
          ? 1
          : 0
        : sessions.filter((s) => s.isEarlyCheckOut).length;

    totalCheckInCount += inPunches.length;
    totalCheckOutCount += outPunches.length;
    lateCheckInCount += dayLateCount;
    earlyCheckOutCount += dayEarlyCount;
    unpairedPunchesCount += dayUnpaired;

    const effectiveWorkMinutes = boundarySpanMinutes ?? recordSpanMinutes ?? daySpanMinutes;
    if (effectiveWorkMinutes > 0) {
      totalWorkMinutes += effectiveWorkMinutes;
      daysWithWork++;
    }

    const hasValidInOrOut = Boolean(validInTime || validOutTime);
    const hasApprovedLeave = Boolean((leave && leave.isApproved) || dayRec?.isOnLeaveFlag);
    let presentValue = 0;
    let absentValue = 0;
    let leaveValue = 0;
    let leaveReasonNote: string | undefined;

    if (!isWorkingDay) {
      if (dbPresent > 0) {
        presentValue = dbPresent;
        weekendOrHolidayWorkDays += dbPresent;
      }
    } else if (!isFuture) {
      // DaysPresent (matches SQL CASE)
      if (isHalfDay) {
        presentValue = 0.5;
        halfDaysCount += 1;
        daysPresent += 0.5;
      } else if (dbPresent > 0 || hasValidInOrOut) {
        presentValue = dbPresent > 0 ? dbPresent : 1;
        daysPresent += presentValue;
      }

      // DaysAbsent (matches SQL: LOWER(AttendanceStatus) LIKE '%absent%')
      if (statusLower.includes('absent')) {
        absentValue = isHalfDay ? 0.5 : 1;
        daysAbsent += absentValue;
        unexcusedAbsentDays += absentValue;
        leaveReasonNote = 'Absent (Status)';
      }

      // LeaveDays (matches SQL CASE)
      if (isHalfDay) {
        leaveValue = 0.5;
        leaveDays += 0.5;
        leaveReasonNote = 'Half Day Leave';
        if (hasApprovedLeave) approvedLeaveDays += 0.5;
      } else if (
        !hasValidInOrOut &&
        (!dayRec || (dbPresent <= 0 && hasApprovedLeave))
      ) {
        leaveValue = 1;
        leaveDays += 1;
        if (hasApprovedLeave) {
          approvedLeaveDays += 1;
          leaveReasonNote = leave?.leaveType || dayRec?.leaveType || 'Approved Leave';
        } else {
          missingLogLeaveDays += 1;
          leaveReasonNote = 'Missing log (Leave)';
        }
      }
    } else if (hasApprovedLeave) {
      leaveReasonNote = leave?.leaveType || dayRec?.leaveType || 'Planned Leave';
    }

    let status: DayStatus;
    if (isWeeklyOff) {
      status = presentValue > 0 ? 'present' : 'weekend';
    } else if (isHolidayFlag) {
      status = presentValue > 0 ? 'present' : 'holiday';
    } else if (isFuture) {
      status = hasApprovedLeave ? 'leave' : 'future';
    } else if (isHalfDay) {
      status = 'half_day';
    } else if (presentValue > 0) {
      status = dayLateCount > 0 || dayEarlyCount > 0 ? 'present_flagged' : 'present';
    } else if (absentValue > 0) {
      status = 'absent';
    } else if (leaveValue > 0) {
      status = 'leave';
    } else {
      status = 'absent';
    }

    punchSessions.push(...sessions);
    dailySummaries.push({
      date: dateIso,
      dayNumber,
      dayOfWeek,
      dayName,
      isWeekend: isWeeklyOff,
      holidayName,
      leaveType: leave?.leaveType || dayRec?.leaveType || undefined,
      leaveStatus: leave?.status || (dayRec?.isOnLeaveFlag ? 'Approved' : undefined),
      leaveReasonNote,
      dbStatus: attendanceStatus || undefined,
      presentValue,
      absentValue,
      leaveValue,
      isHalfDay,
      firstInTime: validInTime,
      lastOutTime: validOutTime,
      dailyLateBySeconds: boundaryLateBySeconds,
      dailyIsLate: boundaryIsLate,
      dailySpanMinutes: boundarySpanMinutes ?? recordSpanMinutes,
      dailyNetMinutes,
      dailyIsEarly: boundaryIsEarly,
      dailyShortByMinutes: boundaryShortByMinutes,
      isWorkingDay,
      isFuture,
      status,
      checkInCount: inPunches.length,
      checkOutCount: outPunches.length,
      lateCheckInCount: dayLateCount,
      earlyCheckOutCount: dayEarlyCount,
      totalSpanMinutes: daySpanMinutes,
      totalNetWorkMinutes: dayNetWorkMinutes,
      untaggedPunchesCount: untaggedToday,
      sessions,
    });
  }

  daysPresent = roundHalf(daysPresent);
  daysAbsent = roundHalf(daysAbsent);
  leaveDays = roundHalf(leaveDays);
  approvedLeaveDays = roundHalf(approvedLeaveDays);
  missingLogLeaveDays = roundHalf(missingLogLeaveDays);
  unexcusedAbsentDays = roundHalf(unexcusedAbsentDays);

  const attendanceRatePercent =
    elapsedWorkingDays > 0
      ? Math.round((daysPresent / elapsedWorkingDays) * 1000) / 10
      : 0;

  const averageWorkMinutes =
    daysWithWork > 0 ? Math.round(totalWorkMinutes / daysWithWork) : 0;

  const metrics: AttendanceKpiMetrics = {
    totalWorkingDays,
    totalCalendarDays,
    weekendDays,
    holidayDaysOnWorkdays,
    holidaysTotal: rangeHolidays.length,
    elapsedWorkingDays,
    futureWorkingDays,
    lateCheckInCount,
    earlyCheckOutCount,
    totalCheckOutCount,
    totalCheckInCount,
    daysAbsent,
    leaveDays,
    approvedLeaveDays,
    missingLogLeaveDays,
    halfDaysCount,
    unexcusedAbsentDays,
    daysPresent,
    weekendOrHolidayWorkDays: roundHalf(weekendOrHolidayWorkDays),
    attendanceRatePercent,
    averageWorkMinutes,
    totalWorkMinutes: Math.round(totalWorkMinutes),
    unpairedPunchesCount,
    untaggedPunchesCount,
  };

  return {
    employee,
    startDate,
    endDate,
    rangeLabel: `${startDate} to ${endDate}`,
    dataSource,
    dataSourceNote,
    rules,
    metrics,
    holidays: rangeHolidays,
    leaves,
    dailySummaries,
    punchSessions,
    asOfDate,
  };
}
