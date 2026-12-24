import { describe, expect, it } from 'vitest';
import { calculateEmployeeKpiReport } from './kpi-calculator';
import { parseEsslDateTime, parsePunchRecords } from './punch-parser';
import type { AttendanceDayRecord, AttendancePunch, Employee, Holiday, KpiRules } from '@/types/kpi';

const baseEmployee: Employee = {
  id: 1,
  employeeCode: '1',
  fullName: 'Test Employee',
  email: 'test@company.com',
  department: 'Engineering',
  designation: 'Developer',
  isActive: true,
};

const sqlMatchedRules: KpiRules = {
  lateCutoff: '11:30:00',
  requiredShiftMinutes: 480, // 8 hours
  halfDayMaxMinutes: 360, // < 6 hours = half day
  breakMinutes: 45,
  earlyCheckoutMode: 'span_required',
  evaluationMode: 'daily', // First IN / Last OUT boundary punches (matches SQL query)
};

describe('eSSL PunchRecords parser', () => {
  it('parses directed :in / :out tokens, skips directionless taps, and keeps exact seconds', () => {
    const raw = '11:10:in(x990),13:09:out(x990),13:09:(F22),13:12:in(x990),23:59:out(SE),';
    const result = parsePunchRecords(raw, 10, '2026-12-22', 500, '11:10:45', '23:59:00');

    expect(result.untaggedCount).toBe(1);
    expect(result.punches).toHaveLength(4);
    expect(result.punches[0]).toMatchObject({ time: '11:10:45', punchType: 'IN' });
    expect(result.punches[3]).toMatchObject({ time: '23:59:00', punchType: 'OUT', isAutoShiftEnd: true });
  });

  it('treats 1900-01-01 00:00:00 sentinel as missing time', () => {
    expect(parseEsslDateTime('1900-01-01 00:00:00')).toBeUndefined();
    expect(parseEsslDateTime('2026-12-22 11:30:45')).toBe('11:30:45');
  });
});

describe('calculateEmployeeKpiReport (matches unified SQL query)', () => {
  it('uses First-IN/Last-OUT boundary punches for Late/Early while counting every punch total', () => {
    const dayRecords: AttendanceDayRecord[] = [
      // Dec 1: multi-punch day — First IN 11:00 (on time), Last OUT 20:00 (9h span -> NOT early)
      {
        date: '2026-12-01',
        inTime: '11:00:00',
        outTime: '20:00:00',
        presentValue: 1,
        absentValue: 0,
        statusText: 'Present',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
      // Dec 2: Late First IN 11:45, Last OUT 18:45 (7h span -> EARLY)
      {
        date: '2026-12-02',
        inTime: '11:45:00',
        outTime: '18:45:00',
        presentValue: 1,
        absentValue: 0,
        statusText: 'Present',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
      // Dec 3: Half day (10:00 -> 14:30 = 270m < 360m) -> 0.5 Present + 0.5 Leave, EARLY
      {
        date: '2026-12-03',
        inTime: '10:00:00',
        outTime: '14:30:00',
        presentValue: 1,
        absentValue: 0,
        statusText: 'Present',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
      // Dec 4: Status = 'Absent' -> DaysAbsent = 1
      {
        date: '2026-12-04',
        presentValue: 0,
        absentValue: 1,
        statusText: 'Absent',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
      // Dec 7 (Mon): missing row -> LeaveDays += 1
    ];
    const punches: AttendancePunch[] = [
      { id: 1, employeeId: 1, date: '2026-12-01', time: '11:00:00', punchType: 'IN' },
      { id: 2, employeeId: 1, date: '2026-12-01', time: '13:00:00', punchType: 'OUT' },
      { id: 3, employeeId: 1, date: '2026-12-01', time: '13:30:00', punchType: 'IN' },
      { id: 4, employeeId: 1, date: '2026-12-01', time: '20:00:00', punchType: 'OUT' },
      { id: 5, employeeId: 1, date: '2026-12-02', time: '11:45:00', punchType: 'IN' },
      { id: 6, employeeId: 1, date: '2026-12-02', time: '18:45:00', punchType: 'OUT' },
      { id: 7, employeeId: 1, date: '2026-12-03', time: '10:00:00', punchType: 'IN' },
      { id: 8, employeeId: 1, date: '2026-12-03', time: '14:30:00', punchType: 'OUT' },
    ];

    const report = calculateEmployeeKpiReport({
      employee: baseEmployee,
      startDate: '2026-12-01',
      endDate: '2026-12-07',
      holidays: [],
      leaves: [],
      punches,
      dayRecords,
      rules: sqlMatchedRules,
      dataSource: 'sqlserver',
      dataSourceNote: 'test',
      asOfDate: '2026-12-07',
    });

    expect(report.metrics.totalWorkingDays).toBe(5);
    expect(report.metrics.daysPresent).toBe(2.5); // 1 + 1 + 0.5
    expect(report.metrics.daysAbsent).toBe(1); // Dec 4 Status='Absent'
    expect(report.metrics.halfDaysCount).toBe(1); // Dec 3
    expect(report.metrics.leaveDays).toBe(1.5); // 0.5 (Dec 3) + 1 (Dec 7 missing row)
    expect(report.metrics.lateCheckInCount).toBe(1); // Dec 2 only (Dec 1 re-entry at 13:30 ignored)
    expect(report.metrics.earlyCheckOutCount).toBe(2); // Dec 2 + Dec 3
    expect(report.metrics.totalCheckInCount).toBe(4); // all 4 IN punches
    expect(report.metrics.totalCheckOutCount).toBe(4); // all 4 OUT punches
  });

  it('excludes WeeklyOff/Holidays and future Absent rows', () => {
    const holidays: Holiday[] = [
      { id: 1, date: '2026-12-25', name: 'Christmas Day', isOptional: false },
    ];
    const dayRecords: AttendanceDayRecord[] = [
      {
        date: '2026-12-23',
        presentValue: 1,
        absentValue: 0,
        statusText: 'Present',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
      {
        date: '2026-12-24',
        presentValue: 0,
        absentValue: 1,
        statusText: 'Absent',
        isWeeklyOffFlag: false,
        isHolidayFlag: false,
        isOnLeaveFlag: false,
      },
    ];

    const report = calculateEmployeeKpiReport({
      employee: baseEmployee,
      startDate: '2026-12-23',
      endDate: '2026-12-27',
      holidays,
      leaves: [],
      punches: [],
      dayRecords,
      rules: sqlMatchedRules,
      dataSource: 'sqlserver',
      dataSourceNote: 'test',
      asOfDate: '2026-12-23',
    });

    expect(report.metrics.totalWorkingDays).toBe(2);
    expect(report.metrics.daysPresent).toBe(1);
    expect(report.metrics.daysAbsent).toBe(0);
    expect(report.metrics.leaveDays).toBe(0);
  });
});
