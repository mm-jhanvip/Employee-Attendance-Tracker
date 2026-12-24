/**
 * Live SQL Server schema mapping for eSSL / eTimeTrackLite tables.
 */
export const DB_SCHEMA = {
  employees: {
    table: '[dbo].[Employees]',
    columns: {
      id: 'EmployeeId',
      employeeCode: 'EmployeeCode',
      employeeName: 'EmployeeName',
      email: 'Email',
      team: 'Team',
      designation: 'Designation',
      companyId: 'CompanyId',
      status: 'Status',
      recordStatus: 'RecordStatus',
    },
  },
  attendanceLogs: {
    table: '[dbo].[AttendanceLogs]',
    columns: {
      id: 'AttendanceLogId',
      attendanceDate: 'AttendanceDate',
      employeeId: 'EmployeeId',
      inTime: 'InTime',
      outTime: 'OutTime',
      duration: 'Duration',
      lateBy: 'LateBy',
      earlyBy: 'EarlyBy',
      isOnLeave: 'IsOnLeave',
      leaveType: 'LeaveType',
      punchRecords: 'PunchRecords',
      present: 'Present',
      absent: 'Absent',
      weeklyOff: 'WeeklyOff',
      holiday: 'Holiday',
      status: 'Status',
      statusCode: 'StatusCode',
      missedInPunch: 'MissedInPunch',
      missedOutPunch: 'MissedOutPunch',
    },
  },
  holidays: {
    table: '[dbo].[Holidays]',
    columns: {
      id: 'HolidayId',
      name: 'HolidayName',
      companyId: 'CompanyId',
      date: 'HolidayDate',
      description: 'Description',
      holidayGroups: 'HolidayGroups',
    },
  },
  leaveEntries: {
    table: '[dbo].[LeaveEntries]',
    columns: {
      id: 'LeaveEntryId',
      leaveTypeId: 'LeaveTypeId',
      leaveStatus: 'LeaveStatus',
      employeeId: 'EmployeeId',
      fromDate: 'FromDate',
      toDate: 'ToDate',
      isApproved: 'IsApproved',
      remarks: 'Remarks',
    },
  },
} as const;
