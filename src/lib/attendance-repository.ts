import type {
  AllEmployeesKpiReport,
  AttendanceDayRecord,
  AttendanceKpiMetrics,
  AttendancePunch,
  Employee,
  EmployeeKpiReport,
  EmployeeKpiSummaryRow,
  Holiday,
  KpiRules,
  LeaveEntry,
} from '@/types/kpi';
import { getConfiguredDataSource, getSqlPool, isSqlServerConfigured, sql } from './db';
import { DB_SCHEMA } from './db-schema';
import {
  calculateEmployeeKpiReport,
  getTodayISO,
} from './kpi-calculator';
import { getMockHolidays, getMockLeaves, getMockPunches, MOCK_EMPLOYEES } from './mock-data';
import { parseEsslDateTime, parsePunchRecords } from './punch-parser';

function toSqlDateISO(value: Date | string): string {
  if (value instanceof Date) {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
  }
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = new Date(str);
  if (!Number.isNaN(parsed.getTime())) {
    return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, '0')}-${String(parsed.getUTCDate()).padStart(2, '0')}`;
  }
  return str;
}

export async function listEmployees(): Promise<{
  employees: Employee[];
  dataSource: 'mock' | 'sqlserver';
  note: string;
}> {
  const mode = getConfiguredDataSource();

  if (mode === 'sqlserver' && isSqlServerConfigured()) {
    const pool = await getSqlPool();
    const { table, columns: c } = DB_SCHEMA.employees;

    const result = await pool.request().query(`
      SELECT
        [${c.id}] AS id,
        [${c.employeeCode}] AS employeeCode,
        [${c.employeeName}] AS employeeName,
        [${c.email}] AS email,
        [${c.team}] AS team,
        [${c.designation}] AS designation,
        [${c.companyId}] AS companyId
      FROM ${table} WITH (NOLOCK)
      WHERE [${c.recordStatus}] = 1
        AND [${c.employeeCode}] NOT LIKE 'del_%'
        AND [${c.employeeName}] NOT IN ('119', '16', '34', '9999')
        AND [${c.employeeName}] NOT LIKE 'del[_]%'
      ORDER BY [${c.employeeName}] ASC
    `);

    const employees: Employee[] = result.recordset.map((row) => ({
      id: Number(row.id),
      employeeCode: String(row.employeeCode ?? '').trim(),
      fullName: String(row.employeeName ?? '').trim(),
      email: String(row.email ?? '').trim(),
      department: String(row.team ?? '').trim(),
      designation: String(row.designation ?? '').trim(),
      companyId: row.companyId !== null ? Number(row.companyId) : undefined,
      isActive: true,
    }));

    return {
      employees,
      dataSource: 'sqlserver',
      note: `Connected to ${process.env.DB_NAME}`,
    };
  }

  return {
    employees: MOCK_EMPLOYEES,
    dataSource: 'mock',
    note: 'Sample preview mode (SQL Server not configured)',
  };
}

async function fetchSqlHolidays(
  startDate: string,
  endDate: string,
  companyId?: number
): Promise<Holiday[]> {
  const pool = await getSqlPool();
  const { table, columns: c } = DB_SCHEMA.holidays;

  const req = pool
    .request()
    .input('startDate', sql.DateTime, new Date(`${startDate}T00:00:00Z`))
    .input('endDate', sql.DateTime, new Date(`${endDate}T23:59:59Z`));

  let companyFilter = '';
  if (companyId !== undefined && companyId > 0) {
    req.input('companyId', sql.Int, companyId);
    companyFilter = `AND ([${c.companyId}] = 0 OR [${c.companyId}] = @companyId)`;
  }

  const result = await req.query(`
    SELECT
      [${c.id}] AS id,
      [${c.name}] AS name,
      [${c.date}] AS holidayDate,
      [${c.description}] AS description
    FROM ${table} WITH (NOLOCK)
    WHERE [${c.date}] >= @startDate AND [${c.date}] <= @endDate
      ${companyFilter}
    ORDER BY [${c.date}] ASC
  `);

  return result.recordset.map((row) => ({
    id: Number(row.id),
    date: toSqlDateISO(row.holidayDate),
    name: String(row.name ?? '').trim(),
    description: row.description ? String(row.description).trim() : undefined,
    isOptional: false,
  }));
}

async function fetchSqlLeaves(
  employeeId: number,
  startDate: string,
  endDate: string
): Promise<LeaveEntry[]> {
  const pool = await getSqlPool();
  const { table, columns: c } = DB_SCHEMA.leaveEntries;

  const result = await pool
    .request()
    .input('employeeId', sql.Int, employeeId)
    .input('startDate', sql.DateTime, new Date(`${startDate}T00:00:00Z`))
    .input('endDate', sql.DateTime, new Date(`${endDate}T23:59:59Z`))
    .query(`
      SELECT
        [${c.id}] AS id,
        [${c.employeeId}] AS employeeId,
        [${c.fromDate}] AS fromDate,
        [${c.toDate}] AS toDate,
        [${c.leaveStatus}] AS leaveStatus,
        [${c.isApproved}] AS isApproved,
        [${c.remarks}] AS remarks
      FROM ${table} WITH (NOLOCK)
      WHERE [${c.employeeId}] = @employeeId
        AND [${c.fromDate}] <= @endDate
        AND [${c.toDate}] >= @startDate
      ORDER BY [${c.fromDate}] ASC
    `);

  return result.recordset.map((row) => {
    const approvedVal = Number(row.isApproved ?? 0);
    const isApproved = approvedVal === -1 || approvedVal === 1;
    return {
      id: Number(row.id),
      employeeId: Number(row.employeeId),
      startDate: toSqlDateISO(row.fromDate),
      endDate: toSqlDateISO(row.toDate),
      leaveType: String(row.leaveStatus ?? 'Leave').trim() || 'Leave',
      status: isApproved ? 'Approved' : 'Pending',
      isApproved,
      reason: row.remarks ? String(row.remarks).trim() : undefined,
    };
  });
}

async function fetchSqlAttendance(
  employeeId: number,
  startDate: string,
  endDate: string
): Promise<{
  dayRecords: AttendanceDayRecord[];
  punches: AttendancePunch[];
  untaggedPunchesByDate: Map<string, number>;
}> {
  const pool = await getSqlPool();
  const { table, columns: c } = DB_SCHEMA.attendanceLogs;

  const result = await pool
    .request()
    .input('employeeId', sql.Int, employeeId)
    .input('startDate', sql.DateTime, new Date(`${startDate}T00:00:00Z`))
    .input('endDate', sql.DateTime, new Date(`${endDate}T23:59:59Z`))
    .query(`
      SELECT
        [${c.id}] AS id,
        [${c.attendanceDate}] AS attendanceDate,
        [${c.inTime}] AS inTime,
        [${c.outTime}] AS outTime,
        [${c.duration}] AS duration,
        [${c.present}] AS present,
        [${c.absent}] AS absent,
        [${c.weeklyOff}] AS weeklyOff,
        [${c.holiday}] AS holiday,
        [${c.isOnLeave}] AS isOnLeave,
        [${c.leaveType}] AS leaveType,
        [${c.status}] AS status,
        [${c.statusCode}] AS statusCode,
        [${c.missedInPunch}] AS missedInPunch,
        [${c.missedOutPunch}] AS missedOutPunch,
        [${c.punchRecords}] AS punchRecords
      FROM ${table} WITH (NOLOCK)
      WHERE [${c.employeeId}] = @employeeId
        AND [${c.attendanceDate}] >= @startDate
        AND [${c.attendanceDate}] <= @endDate
      ORDER BY [${c.attendanceDate}] ASC, [${c.id}] ASC
    `);

  const dayRecords: AttendanceDayRecord[] = [];
  const punches: AttendancePunch[] = [];
  const untaggedPunchesByDate = new Map<string, number>();

  for (const row of result.recordset) {
    const logId = Number(row.id);
    const dateIso = toSqlDateISO(row.attendanceDate);
    const inTime = parseEsslDateTime(row.inTime);
    const outTime = parseEsslDateTime(row.outTime);
    const rawPunchRecords = row.punchRecords ? String(row.punchRecords) : '';

    dayRecords.push({
      date: dateIso,
      inTime,
      outTime,
      durationMinutes: row.duration !== null ? Number(row.duration) : undefined,
      presentValue: Number(row.present ?? 0),
      absentValue: Number(row.absent ?? 0),
      isWeeklyOffFlag: Number(row.weeklyOff ?? 0) === 1,
      isHolidayFlag: Number(row.holiday ?? 0) === 1,
      isOnLeaveFlag: Number(row.isOnLeave ?? 0) === 1,
      leaveType: row.leaveType ? String(row.leaveType).trim() : undefined,
      statusText: row.status ? String(row.status).trim() : undefined,
      statusCode: row.statusCode ? String(row.statusCode).trim() : undefined,
      missedInPunch: Number(row.missedInPunch ?? 0) === 1,
      missedOutPunch: Number(row.missedOutPunch ?? 0) === 1,
      punchRecordsRaw: rawPunchRecords || undefined,
    });

    if (rawPunchRecords.trim()) {
      const parsed = parsePunchRecords(
        rawPunchRecords,
        employeeId,
        dateIso,
        logId,
        inTime,
        outTime
      );
      punches.push(...parsed.punches);
      if (parsed.untaggedCount > 0) {
        untaggedPunchesByDate.set(
          dateIso,
          (untaggedPunchesByDate.get(dateIso) ?? 0) + parsed.untaggedCount
        );
      }
    } else if (inTime || outTime) {
      if (inTime) {
        punches.push({
          id: logId * 100 + 1,
          employeeId,
          date: dateIso,
          time: inTime,
          punchType: 'IN',
        });
      }
      if (outTime) {
        punches.push({
          id: logId * 100 + 2,
          employeeId,
          date: dateIso,
          time: outTime,
          punchType: 'OUT',
        });
      }
    }
  }

  return { dayRecords, punches, untaggedPunchesByDate };
}

export async function getEmployeeKpiReport(
  employeeId: number,
  startDate: string,
  endDate: string,
  rules: KpiRules
): Promise<EmployeeKpiReport> {
  const { employees, dataSource, note } = await listEmployees();
  const employee = employees.find((e) => e.id === employeeId) ?? employees[0];
  if (!employee) {
    throw new Error('No active employees found in [dbo].[Employees].');
  }

  const asOfDate = getTodayISO();

  if (dataSource === 'sqlserver') {
    const [holidays, leaves, attendance] = await Promise.all([
      fetchSqlHolidays(startDate, endDate, employee.companyId),
      fetchSqlLeaves(employee.id, startDate, endDate),
      fetchSqlAttendance(employee.id, startDate, endDate),
    ]);

    return calculateEmployeeKpiReport({
      employee,
      startDate,
      endDate,
      holidays,
      leaves,
      punches: attendance.punches,
      dayRecords: attendance.dayRecords,
      untaggedPunchesByDate: attendance.untaggedPunchesByDate,
      rules,
      dataSource: 'sqlserver',
      dataSourceNote: note,
      asOfDate,
    });
  }

  const [sy, sm] = startDate.split('-').map(Number);
  const holidays = getMockHolidays(sy, sm);
  const leaves = getMockLeaves(employee.id, sy, sm);
  const punches = getMockPunches(employee.id, sy, sm, asOfDate);

  return calculateEmployeeKpiReport({
    employee,
    startDate,
    endDate,
    holidays,
    leaves,
    punches,
    rules,
    dataSource: 'mock',
    dataSourceNote: note,
    asOfDate,
  });
}

function roundHalf(value: number): number {
  return Math.round(value * 100) / 100;
}

export async function getAllEmployeesKpiReport(
  startDate: string,
  endDate: string,
  rules: KpiRules
): Promise<AllEmployeesKpiReport> {
  const { employees, dataSource, note } = await listEmployees();
  const asOfDate = getTodayISO();
  const rows: EmployeeKpiSummaryRow[] = [];

  if (dataSource === 'sqlserver' && employees.length > 0) {
    const pool = await getSqlPool();
    const startDt = new Date(`${startDate}T00:00:00Z`);
    const endDt = new Date(`${endDate}T23:59:59Z`);

    const hCols = DB_SCHEMA.holidays.columns;
    const lCols = DB_SCHEMA.leaveEntries.columns;
    const aCols = DB_SCHEMA.attendanceLogs.columns;

    // 3 fast bulk queries instead of N*3 per-employee round-trips
    const [holRes, leaveRes, attRes] = await Promise.all([
      pool
        .request()
        .input('startDate', sql.DateTime, startDt)
        .input('endDate', sql.DateTime, endDt)
        .query(`
          SELECT
            [${hCols.id}] AS id,
            [${hCols.name}] AS name,
            [${hCols.date}] AS holidayDate,
            [${hCols.companyId}] AS companyId,
            [${hCols.description}] AS description
          FROM ${DB_SCHEMA.holidays.table} WITH (NOLOCK)
          WHERE [${hCols.date}] >= @startDate AND [${hCols.date}] <= @endDate
          ORDER BY [${hCols.date}] ASC
        `),
      pool
        .request()
        .input('startDate', sql.DateTime, startDt)
        .input('endDate', sql.DateTime, endDt)
        .query(`
          SELECT
            [${lCols.id}] AS id,
            [${lCols.employeeId}] AS employeeId,
            [${lCols.fromDate}] AS fromDate,
            [${lCols.toDate}] AS toDate,
            [${lCols.leaveStatus}] AS leaveStatus,
            [${lCols.isApproved}] AS isApproved,
            [${lCols.remarks}] AS remarks
          FROM ${DB_SCHEMA.leaveEntries.table} WITH (NOLOCK)
          WHERE [${lCols.fromDate}] <= @endDate AND [${lCols.toDate}] >= @startDate
          ORDER BY [${lCols.fromDate}] ASC
        `),
      pool
        .request()
        .input('startDate', sql.DateTime, startDt)
        .input('endDate', sql.DateTime, endDt)
        .query(`
          SELECT
            [${aCols.id}] AS id,
            [${aCols.employeeId}] AS employeeId,
            [${aCols.attendanceDate}] AS attendanceDate,
            [${aCols.inTime}] AS inTime,
            [${aCols.outTime}] AS outTime,
            [${aCols.duration}] AS duration,
            [${aCols.present}] AS present,
            [${aCols.absent}] AS absent,
            [${aCols.weeklyOff}] AS weeklyOff,
            [${aCols.holiday}] AS holiday,
            [${aCols.isOnLeave}] AS isOnLeave,
            [${aCols.leaveType}] AS leaveType,
            [${aCols.status}] AS status,
            [${aCols.statusCode}] AS statusCode,
            [${aCols.missedInPunch}] AS missedInPunch,
            [${aCols.missedOutPunch}] AS missedOutPunch,
            [${aCols.punchRecords}] AS punchRecords
          FROM ${DB_SCHEMA.attendanceLogs.table} WITH (NOLOCK)
          WHERE [${aCols.attendanceDate}] >= @startDate AND [${aCols.attendanceDate}] <= @endDate
          ORDER BY [${aCols.employeeId}] ASC, [${aCols.attendanceDate}] ASC, [${aCols.id}] ASC
        `),
    ]);

    const allHolidays = holRes.recordset.map((r) => ({
      id: Number(r.id),
      date: toSqlDateISO(r.holidayDate),
      name: String(r.name ?? '').trim(),
      companyId: Number(r.companyId ?? 0),
      description: r.description ? String(r.description).trim() : undefined,
      isOptional: false,
    }));

    const leavesByEmp = new Map<number, LeaveEntry[]>();
    for (const r of leaveRes.recordset) {
      const empId = Number(r.employeeId);
      const approvedVal = Number(r.isApproved ?? 0);
      const isApproved = approvedVal === -1 || approvedVal === 1;
      const list = leavesByEmp.get(empId) ?? [];
      list.push({
        id: Number(r.id),
        employeeId: empId,
        startDate: toSqlDateISO(r.fromDate),
        endDate: toSqlDateISO(r.toDate),
        leaveType: String(r.leaveStatus ?? 'Leave').trim() || 'Leave',
        status: isApproved ? 'Approved' : 'Pending',
        isApproved,
        reason: r.remarks ? String(r.remarks).trim() : undefined,
      });
      leavesByEmp.set(empId, list);
    }

    const activeIds = new Set(employees.map((e) => e.id));
    const recordsByEmp = new Map<number, AttendanceDayRecord[]>();
    const punchesByEmp = new Map<number, AttendancePunch[]>();
    const untaggedByEmp = new Map<number, Map<string, number>>();

    for (const r of attRes.recordset) {
      const empId = Number(r.employeeId);
      if (!activeIds.has(empId)) continue;
      const logId = Number(r.id);
      const dateIso = toSqlDateISO(r.attendanceDate);
      const inTime = parseEsslDateTime(r.inTime);
      const outTime = parseEsslDateTime(r.outTime);
      const rawPunchRecords = r.punchRecords ? String(r.punchRecords) : '';

      const recList = recordsByEmp.get(empId) ?? [];
      recList.push({
        date: dateIso,
        inTime,
        outTime,
        durationMinutes: r.duration !== null ? Number(r.duration) : undefined,
        presentValue: Number(r.present ?? 0),
        absentValue: Number(r.absent ?? 0),
        isWeeklyOffFlag: Number(r.weeklyOff ?? 0) === 1,
        isHolidayFlag: Number(r.holiday ?? 0) === 1,
        isOnLeaveFlag: Number(r.isOnLeave ?? 0) === 1,
        leaveType: r.leaveType ? String(r.leaveType).trim() : undefined,
        statusText: r.status ? String(r.status).trim() : undefined,
        statusCode: r.statusCode ? String(r.statusCode).trim() : undefined,
        missedInPunch: Number(r.missedInPunch ?? 0) === 1,
        missedOutPunch: Number(r.missedOutPunch ?? 0) === 1,
        punchRecordsRaw: rawPunchRecords || undefined,
      });
      recordsByEmp.set(empId, recList);

      const pList = punchesByEmp.get(empId) ?? [];
      if (rawPunchRecords.trim()) {
        const parsed = parsePunchRecords(
          rawPunchRecords,
          empId,
          dateIso,
          logId,
          inTime,
          outTime
        );
        pList.push(...parsed.punches);
        if (parsed.untaggedCount > 0) {
          const map = untaggedByEmp.get(empId) ?? new Map<string, number>();
          map.set(dateIso, (map.get(dateIso) ?? 0) + parsed.untaggedCount);
          untaggedByEmp.set(empId, map);
        }
      } else if (inTime || outTime) {
        if (inTime) {
          pList.push({ id: logId * 100 + 1, employeeId: empId, date: dateIso, time: inTime, punchType: 'IN' });
        }
        if (outTime) {
          pList.push({ id: logId * 100 + 2, employeeId: empId, date: dateIso, time: outTime, punchType: 'OUT' });
        }
      }
      punchesByEmp.set(empId, pList);
    }

    for (const emp of employees) {
      const empHolidays = allHolidays
        .filter((h) => h.companyId === 0 || (emp.companyId && h.companyId === emp.companyId))
        .map(({ companyId: _cid, ...rest }) => rest);

      const report = calculateEmployeeKpiReport({
        employee: emp,
        startDate,
        endDate,
        holidays: empHolidays,
        leaves: leavesByEmp.get(emp.id) ?? [],
        punches: punchesByEmp.get(emp.id) ?? [],
        dayRecords: recordsByEmp.get(emp.id) ?? [],
        untaggedPunchesByDate: untaggedByEmp.get(emp.id) ?? new Map<string, number>(),
        rules,
        dataSource: 'sqlserver',
        dataSourceNote: note,
        asOfDate,
      });

      rows.push({ employee: emp, metrics: report.metrics });
    }
  } else {
    const [sy, sm] = startDate.split('-').map(Number);
    const holidays = getMockHolidays(sy, sm);
    for (const emp of employees) {
      const report = calculateEmployeeKpiReport({
        employee: emp,
        startDate,
        endDate,
        holidays,
        leaves: getMockLeaves(emp.id, sy, sm),
        punches: getMockPunches(emp.id, sy, sm, asOfDate),
        rules,
        dataSource: 'mock',
        dataSourceNote: note,
        asOfDate,
      });
      rows.push({ employee: emp, metrics: report.metrics });
    }
  }

  const ref = rows[0]?.metrics;
  const totalElapsedEmpDays = rows.reduce((s, r) => s + r.metrics.elapsedWorkingDays, 0);
  const sumPresent = roundHalf(rows.reduce((s, r) => s + r.metrics.daysPresent, 0));
  const sumWorkMinutes = rows.reduce((s, r) => s + r.metrics.totalWorkMinutes, 0);

  const totals: AttendanceKpiMetrics = {
    totalWorkingDays: ref?.totalWorkingDays ?? 0,
    totalCalendarDays: ref?.totalCalendarDays ?? 0,
    weekendDays: ref?.weekendDays ?? 0,
    holidayDaysOnWorkdays: ref?.holidayDaysOnWorkdays ?? 0,
    holidaysTotal: ref?.holidaysTotal ?? 0,
    elapsedWorkingDays: ref?.elapsedWorkingDays ?? 0,
    futureWorkingDays: ref?.futureWorkingDays ?? 0,
    lateCheckInCount: rows.reduce((s, r) => s + r.metrics.lateCheckInCount, 0),
    earlyCheckOutCount: rows.reduce((s, r) => s + r.metrics.earlyCheckOutCount, 0),
    totalCheckOutCount: rows.reduce((s, r) => s + r.metrics.totalCheckOutCount, 0),
    totalCheckInCount: rows.reduce((s, r) => s + r.metrics.totalCheckInCount, 0),
    daysAbsent: roundHalf(rows.reduce((s, r) => s + r.metrics.daysAbsent, 0)),
    leaveDays: roundHalf(rows.reduce((s, r) => s + r.metrics.leaveDays, 0)),
    approvedLeaveDays: roundHalf(rows.reduce((s, r) => s + r.metrics.approvedLeaveDays, 0)),
    missingLogLeaveDays: roundHalf(rows.reduce((s, r) => s + r.metrics.missingLogLeaveDays, 0)),
    halfDaysCount: rows.reduce((s, r) => s + r.metrics.halfDaysCount, 0),
    unexcusedAbsentDays: roundHalf(rows.reduce((s, r) => s + r.metrics.unexcusedAbsentDays, 0)),
    daysPresent: sumPresent,
    weekendOrHolidayWorkDays: roundHalf(
      rows.reduce((s, r) => s + r.metrics.weekendOrHolidayWorkDays, 0)
    ),
    attendanceRatePercent:
      totalElapsedEmpDays > 0
        ? Math.round((sumPresent / totalElapsedEmpDays) * 1000) / 10
        : 0,
    averageWorkMinutes: sumPresent > 0 ? Math.round(sumWorkMinutes / sumPresent) : 0,
    totalWorkMinutes: Math.round(sumWorkMinutes),
    unpairedPunchesCount: rows.reduce((s, r) => s + r.metrics.unpairedPunchesCount, 0),
    untaggedPunchesCount: rows.reduce((s, r) => s + r.metrics.untaggedPunchesCount, 0),
  };

  return {
    mode: 'all',
    employeeCount: employees.length,
    startDate,
    endDate,
    rangeLabel: `${startDate} to ${endDate}`,
    dataSource,
    dataSourceNote: note,
    rules,
    totals,
    rows,
    asOfDate,
  };
}
