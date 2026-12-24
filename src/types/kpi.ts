export type EarlyCheckoutMode = 'net_required' | 'span_required';

export type PunchEvaluationMode = 'every_punch' | 'daily';

export type DataSourceMode = 'mock' | 'sqlserver';

export type PunchType = 'IN' | 'OUT';

export interface KpiRules {
  lateCutoff: string; // HH:mm:ss, e.g. "11:30:00"
  requiredShiftMinutes: number; // 480 (8h 00m)
  halfDayMaxMinutes: number; // 360 (6h 00m) - completed day below this counts as Half Day
  breakMinutes: number; // e.g. 45
  earlyCheckoutMode: EarlyCheckoutMode;
  evaluationMode: PunchEvaluationMode;
}

export interface Employee {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  department: string;
  designation: string;
  companyId?: number;
  isActive: boolean;
}

export interface Holiday {
  id: number;
  date: string; // YYYY-MM-DD
  name: string;
  description?: string;
  isOptional: boolean;
}

export interface LeaveEntry {
  id: number;
  employeeId: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  leaveType: string;
  status: string;
  isApproved: boolean;
  reason?: string;
}

export interface AttendancePunch {
  id: number;
  employeeId: number;
  date: string; // YYYY-MM-DD
  time: string; // HH:mm:ss (local clock time)
  punchType: PunchType;
  deviceName?: string;
  isAutoShiftEnd?: boolean;
  remarks?: string;
}

export interface AttendanceDayRecord {
  date: string; // YYYY-MM-DD
  inTime?: string; // HH:mm:ss (actual first in from InTime column)
  outTime?: string; // HH:mm:ss (actual last out from OutTime column)
  durationMinutes?: number;
  presentValue: number; // float from DB (0, 0.5, 1)
  absentValue: number; // float from DB (0, 0.5, 1)
  isWeeklyOffFlag: boolean;
  isHolidayFlag: boolean;
  isOnLeaveFlag: boolean;
  leaveType?: string;
  statusText?: string;
  statusCode?: string;
  missedInPunch?: boolean;
  missedOutPunch?: boolean;
  punchRecordsRaw?: string;
}

export interface EvaluatedPunchSession {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: number; // 0=Sun..6=Sat
  dayName: string;
  isWorkingDay: boolean;
  holidayName?: string;
  checkInId?: number;
  checkInTime?: string; // HH:mm:ss
  checkInDevice?: string;
  isLateCheckIn: boolean;
  lateBySeconds: number;
  checkOutId?: number;
  checkOutTime?: string; // HH:mm:ss
  checkOutDevice?: string;
  isAutoShiftEnd?: boolean;
  spanMinutes: number | null;
  netWorkMinutes: number | null;
  requiredSpanMinutes: number;
  isEarlyCheckOut: boolean;
  isHalfDaySession: boolean;
  shortByMinutes: number;
  pairStatus: 'paired' | 'missing_checkout' | 'missing_checkin';
  remarks?: string;
}

export type DayStatus =
  | 'present'
  | 'half_day'
  | 'present_flagged'
  | 'absent'
  | 'leave'
  | 'holiday'
  | 'weekend'
  | 'future';

export interface DailyAttendanceSummary {
  date: string; // YYYY-MM-DD
  dayNumber: number;
  dayOfWeek: number;
  dayName: string;
  isWeekend: boolean;
  holidayName?: string;
  leaveType?: string;
  leaveStatus?: string;
  leaveReasonNote?: string;
  dbStatus?: string;
  presentValue: number;
  absentValue: number;
  leaveValue: number;
  isHalfDay: boolean;
  firstInTime?: string;
  lastOutTime?: string;
  dailyLateBySeconds: number;
  dailyIsLate: boolean;
  dailySpanMinutes: number | null;
  dailyNetMinutes: number | null;
  dailyIsEarly: boolean;
  dailyShortByMinutes: number;
  isWorkingDay: boolean;
  isFuture: boolean;
  status: DayStatus;
  checkInCount: number;
  checkOutCount: number;
  lateCheckInCount: number;
  earlyCheckOutCount: number;
  totalSpanMinutes: number;
  totalNetWorkMinutes: number;
  untaggedPunchesCount: number;
  sessions: EvaluatedPunchSession[];
}

export interface AttendanceKpiMetrics {
  totalWorkingDays: number;
  totalCalendarDays: number;
  weekendDays: number;
  holidayDaysOnWorkdays: number;
  holidaysTotal: number;
  elapsedWorkingDays: number;
  futureWorkingDays: number;
  lateCheckInCount: number;
  earlyCheckOutCount: number;
  totalCheckOutCount: number;
  totalCheckInCount: number;
  daysAbsent: number;
  leaveDays: number;
  approvedLeaveDays: number;
  missingLogLeaveDays: number;
  halfDaysCount: number;
  unexcusedAbsentDays: number;
  daysPresent: number;
  weekendOrHolidayWorkDays: number;
  attendanceRatePercent: number;
  averageWorkMinutes: number;
  totalWorkMinutes: number;
  unpairedPunchesCount: number;
  untaggedPunchesCount: number;
}

export interface EmployeeKpiReport {
  employee: Employee;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  rangeLabel: string;
  dataSource: DataSourceMode;
  dataSourceNote: string;
  rules: KpiRules;
  metrics: AttendanceKpiMetrics;
  holidays: Holiday[];
  leaves: LeaveEntry[];
  dailySummaries: DailyAttendanceSummary[];
  punchSessions: EvaluatedPunchSession[];
  asOfDate: string; // YYYY-MM-DD
}

export interface EmployeeKpiSummaryRow {
  employee: Employee;
  metrics: AttendanceKpiMetrics;
}

export interface AllEmployeesKpiReport {
  mode: 'all';
  employeeCount: number;
  startDate: string;
  endDate: string;
  rangeLabel: string;
  dataSource: DataSourceMode;
  dataSourceNote: string;
  rules: KpiRules;
  totals: AttendanceKpiMetrics;
  rows: EmployeeKpiSummaryRow[];
  asOfDate: string;
}

