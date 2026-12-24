-- ============================================================================
-- Reference SQL Server Schema Mapping for Employee Attendance KPIs
-- ============================================================================
-- Existing tables mentioned:
--   1. [dbo].[Employees]
--   2. [dbo].[LeaveEntries]
--   3. [dbo].[Holidays]
-- Pending table (to be mapped once provided):
--   4. [dbo].[AttendanceLogs]  (update column/table names in src/lib/db-schema.ts)
--
-- DO NOT run blindly against production! Inspect your existing column names
-- and update src/lib/db-schema.ts to match your live SQL Server tables.
-- ============================================================================

-- 1. Expected [dbo].[Employees] columns
/*
CREATE TABLE [dbo].[Employees] (
    [EmployeeId]    INT             NOT NULL PRIMARY KEY,
    [EmployeeCode]  NVARCHAR(50)    NOT NULL,
    [FullName]      NVARCHAR(150)   NOT NULL,
    [Email]         NVARCHAR(150)   NULL,
    [Department]    NVARCHAR(100)   NULL,
    [Designation]   NVARCHAR(100)   NULL,
    [IsActive]      BIT             NOT NULL DEFAULT 1
);
*/

-- 2. Expected [dbo].[LeaveEntries] columns
/*
CREATE TABLE [dbo].[LeaveEntries] (
    [LeaveEntryId]  INT             NOT NULL PRIMARY KEY,
    [EmployeeId]    INT             NOT NULL,
    [StartDate]     DATE            NOT NULL,
    [EndDate]       DATE            NOT NULL,
    [LeaveType]     NVARCHAR(50)    NULL,
    [Status]        NVARCHAR(30)    NOT NULL, -- e.g. 'Approved', 'Pending', 'Rejected'
    [Reason]        NVARCHAR(500)   NULL
);
*/

-- 3. Expected [dbo].[Holidays] columns
/*
CREATE TABLE [dbo].[Holidays] (
    [HolidayId]     INT             NOT NULL PRIMARY KEY,
    [HolidayDate]   DATE            NOT NULL,
    [HolidayName]   NVARCHAR(150)   NOT NULL,
    [IsOptional]    BIT             NOT NULL DEFAULT 0
);
*/

-- 4. Placeholder [dbo].[AttendanceLogs] columns (replace once provided)
-- Supports EVERY punch record individually (multiple check-ins / check-outs per day).
/*
CREATE TABLE [dbo].[AttendanceLogs] (
    [LogId]         INT             NOT NULL PRIMARY KEY,
    [EmployeeId]    INT             NOT NULL,
    [PunchTime]     DATETIME2       NOT NULL,
    [PunchType]     NVARCHAR(10)    NOT NULL, -- 'IN' or 'OUT'
    [DeviceName]    NVARCHAR(100)   NULL,
    [Remarks]       NVARCHAR(250)   NULL
);

CREATE INDEX IX_AttendanceLogs_Employee_PunchTime
    ON [dbo].[AttendanceLogs] ([EmployeeId], [PunchTime]);
*/

-- ============================================================================
-- Helper Query: Inspect actual columns in your SQL Server database
-- Run this and share the output to wire up src/lib/db-schema.ts verbatim:
-- ============================================================================
SELECT
    t.name AS TableName,
    c.name AS ColumnName,
    ty.name AS DataType,
    c.max_length,
    c.is_nullable
FROM sys.tables t
INNER JOIN sys.columns c ON t.object_id = c.object_id
INNER JOIN sys.types ty ON c.user_type_id = ty.user_type_id
WHERE t.name IN ('Employees', 'LeaveEntries', 'Holidays')
ORDER BY t.name, c.column_id;
