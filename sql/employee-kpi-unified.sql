DECLARE @EmployeeId        INT  = null; -- NULL = all employees
DECLARE @StartDate         DATE = '2026-11-01'; -- NULL = current month start
DECLARE @EndDate           DATE = '2026-11-30'; -- NULL = current month end
DECLARE @LateCutoffSeconds INT  = 11 * 3600 + 30 * 60; -- 11:30:00 AM
DECLARE @ShiftMinutes      INT  = 480;                  -- 8 hours
DECLARE @HalfDayMaxMinutes INT  = 360;                  -- < 6 hours = Half Day
DECLARE @Today             DATE = CAST(GETDATE() AS DATE);

SET @StartDate = ISNULL(@StartDate, DATEFROMPARTS(YEAR(@Today), MONTH(@Today), 1));
SET @EndDate   = ISNULL(@EndDate, EOMONTH(@Today));

;WITH DateSpine AS (
    SELECT @StartDate AS WorkDate
    UNION ALL
    SELECT DATEADD(DAY, 1, WorkDate) FROM DateSpine WHERE WorkDate < @EndDate
),
TargetEmployees AS (
    SELECT EmployeeId, CompanyId, EmployeeName
    FROM [dbo].[Employees] WITH (NOLOCK)
    WHERE @EmployeeId IS NULL OR EmployeeId = @EmployeeId
),
WeekendDays AS (
    SELECT CASE WHEN @@DATEFIRST = 7 THEN 1 ELSE 7 END AS d
    UNION ALL
    SELECT CASE WHEN @@DATEFIRST = 7 THEN 7 ELSE 6 END
),
DayKPIs AS (
    SELECT
        e.EmployeeId,
        e.EmployeeName,
        d.WorkDate,
        a.AttendanceLogId,
        ISNULL(a.Present, 0) AS DbPresent,
        ISNULL(a.Absent, 0)  AS DbAbsent,
        LTRIM(RTRIM(ISNULL(a.Status, ''))) AS AttendanceStatus,
        CAST(ISNULL(a.PunchRecords, '') AS NVARCHAR(MAX)) AS PunchRecords,
        t.ValidInTime,
        t.ValidOutTime,
        wo.IsWeeklyOff,
        hol.IsHoliday,
        lv.HasApprovedLeave,
        CASE WHEN wo.IsWeeklyOff = 0 AND hol.IsHoliday = 0 THEN 1 ELSE 0 END AS IsWorkingDay,
        CASE
            WHEN wo.IsWeeklyOff = 0 AND hol.IsHoliday = 0
                 AND (
                     ISNULL(a.Present, 0) = 0.5
                     OR a.Status LIKE '%Half%'
                     OR (
                         d.WorkDate < @Today
                         AND span.Minutes > 0 AND span.Minutes < @HalfDayMaxMinutes
                         AND (a.AttendanceLogId IS NULL OR ISNULL(a.Present, 0) > 0)
                     )
                 )
            THEN 1 ELSE 0
        END AS IsHalfDay
    FROM TargetEmployees e
    CROSS JOIN DateSpine d
    LEFT JOIN [dbo].[AttendanceLogs] a WITH (NOLOCK)
        ON a.EmployeeId = e.EmployeeId AND CAST(a.AttendanceDate AS DATE) = d.WorkDate
    CROSS APPLY (
        SELECT
            CASE WHEN NULLIF(LTRIM(RTRIM(a.InTime)), '')  IS NULL OR a.InTime  LIKE '1900-01-01%' THEN NULL ELSE TRY_CAST(a.InTime  AS DATETIME) END AS ValidInTime,
            CASE WHEN NULLIF(LTRIM(RTRIM(a.OutTime)), '') IS NULL OR a.OutTime LIKE '1900-01-01%' THEN NULL ELSE TRY_CAST(a.OutTime AS DATETIME) END AS ValidOutTime
    ) t
    CROSS APPLY (
        SELECT CASE
            WHEN t.ValidInTime IS NOT NULL AND t.ValidOutTime >= t.ValidInTime
            THEN DATEDIFF(SECOND, t.ValidInTime, t.ValidOutTime) / 60.0
        END AS Minutes
    ) span
    CROSS APPLY (
        SELECT CASE
            WHEN EXISTS (SELECT 1 FROM WeekendDays w WHERE DATEPART(WEEKDAY, d.WorkDate) = w.d)
              OR a.WeeklyOff = 1
              OR a.Status LIKE '%WeeklyOff%'
              OR a.Status LIKE '%Weekly Off%'
            THEN 1 ELSE 0
        END AS IsWeeklyOff
    ) wo
    CROSS APPLY (
        SELECT CASE
            WHEN a.Holiday = 1
              OR a.Status LIKE '%Holiday%'
              OR EXISTS (
                  SELECT 1 FROM [dbo].[Holidays] h WITH (NOLOCK)
                  WHERE CAST(h.HolidayDate AS DATE) = d.WorkDate
                    AND h.CompanyId IN (0, e.CompanyId)
              )
            THEN 1 ELSE 0
        END AS IsHoliday
    ) hol
    CROSS APPLY (
        SELECT CASE
            WHEN a.IsOnLeave = 1
              OR EXISTS (
                  SELECT 1 FROM [dbo].[LeaveEntries] l WITH (NOLOCK)
                  WHERE l.EmployeeId = e.EmployeeId
                    AND l.IsApproved IN (-1, 1)
                    AND d.WorkDate BETWEEN CAST(l.FromDate AS DATE) AND CAST(l.ToDate AS DATE)
              )
            THEN 1 ELSE 0
        END AS HasApprovedLeave
    ) lv
),
PunchSplit AS (
    SELECT
        k.EmployeeId,
        k.WorkDate,
        k.ValidInTime,
        k.ValidOutTime,
        1 AS Seq,
        LTRIM(RTRIM(LEFT(src.Txt, CHARINDEX(',', src.Txt) - 1))) AS Val,
        STUFF(src.Txt, 1, CHARINDEX(',', src.Txt), '') AS Rest
    FROM DayKPIs k
    CROSS APPLY (SELECT k.PunchRecords + ',' AS Txt) src
    WHERE k.PunchRecords <> ''

    UNION ALL

    SELECT
        EmployeeId,
        WorkDate,
        ValidInTime,
        ValidOutTime,
        Seq + 1,
        LTRIM(RTRIM(LEFT(Rest, CHARINDEX(',', Rest) - 1))),
        STUFF(Rest, 1, CHARINDEX(',', Rest), '')
    FROM PunchSplit
    WHERE Rest <> '' AND CHARINDEX(',', Rest) > 0
),
ValidPunches AS (
    SELECT
        tok.EmployeeId,
        tok.WorkDate,
        p.PunchType,
        p.ExactTime,
        ROW_NUMBER() OVER (PARTITION BY tok.EmployeeId, tok.WorkDate, p.PunchType ORDER BY p.ExactTime, tok.Seq) AS AscSeq,
        ROW_NUMBER() OVER (PARTITION BY tok.EmployeeId, tok.WorkDate, p.PunchType ORDER BY p.ExactTime DESC, tok.Seq DESC) AS DescSeq
    FROM PunchSplit tok
    CROSS APPLY (
        SELECT
            CASE
                WHEN LOWER(tok.Val) LIKE '%:in(%'  OR LOWER(tok.Val) LIKE '%:in'  THEN 'IN'
                WHEN LOWER(tok.Val) LIKE '%:out(%' OR LOWER(tok.Val) LIKE '%:out' THEN 'OUT'
            END AS PunchType,
            TRY_CAST(LEFT(tok.Val, 5) AS TIME) AS ClockHHMM
        WHERE tok.Val LIKE '[0-9][0-9]:[0-9][0-9]:%'
    ) raw_p
    CROSS APPLY (
        SELECT
            raw_p.PunchType,
            CASE
                WHEN raw_p.PunchType = 'IN'  AND tok.ValidInTime  IS NOT NULL AND LEFT(CONVERT(VARCHAR(8), CAST(tok.ValidInTime  AS TIME), 108), 5) = LEFT(CONVERT(VARCHAR(8), raw_p.ClockHHMM, 108), 5) THEN CAST(tok.ValidInTime  AS TIME)
                WHEN raw_p.PunchType = 'OUT' AND tok.ValidOutTime IS NOT NULL AND LEFT(CONVERT(VARCHAR(8), CAST(tok.ValidOutTime AS TIME), 108), 5) = LEFT(CONVERT(VARCHAR(8), raw_p.ClockHHMM, 108), 5) THEN CAST(tok.ValidOutTime AS TIME)
                ELSE raw_p.ClockHHMM
            END AS ExactTime
        WHERE raw_p.PunchType IS NOT NULL AND raw_p.ClockHHMM IS NOT NULL
    ) p
),
DayBoundaryPunches AS (
    SELECT
        COALESCE(fi.EmployeeId, lo.EmployeeId) AS EmployeeId,
        COALESCE(fi.WorkDate,   lo.WorkDate)   AS WorkDate,
        fi.ExactTime AS FirstInTime,
        lo.ExactTime AS LastOutTime
    FROM (SELECT EmployeeId, WorkDate, ExactTime FROM ValidPunches WHERE PunchType = 'IN'  AND AscSeq  = 1) fi
    FULL OUTER JOIN (SELECT EmployeeId, WorkDate, ExactTime FROM ValidPunches WHERE PunchType = 'OUT' AND DescSeq = 1) lo
        ON lo.EmployeeId = fi.EmployeeId AND lo.WorkDate = fi.WorkDate
),
BoundaryStats AS (
    SELECT
        EmployeeId,
        COUNT(CASE WHEN DATEDIFF(SECOND, '00:00:00', FirstInTime) > @LateCutoffSeconds THEN 1 END) AS LateCheckInCount,
        COUNT(CASE
            WHEN FirstInTime IS NOT NULL AND LastOutTime IS NOT NULL AND LastOutTime >= FirstInTime
             AND DATEDIFF(SECOND, FirstInTime, LastOutTime) / 60.0 < @ShiftMinutes
            THEN 1
        END) AS EarlyCheckOutCount
    FROM DayBoundaryPunches
    GROUP BY EmployeeId
),
PunchCounts AS (
    SELECT
        EmployeeId,
        COUNT(CASE WHEN PunchType = 'IN'  THEN 1 END) AS TotalCheckInCount,
        COUNT(CASE WHEN PunchType = 'OUT' THEN 1 END) AS TotalCheckOutCount
    FROM ValidPunches
    GROUP BY EmployeeId
)
SELECT
    k.EmployeeName,
    @StartDate AS StartDate,
    @EndDate   AS EndDate,
    SUM(k.IsWorkingDay) AS TotalWorkingDays,
    CAST(SUM(CASE
        WHEN k.IsWorkingDay = 1 AND k.WorkDate <= @Today AND k.IsHalfDay = 1 THEN 0.5
        WHEN k.IsWorkingDay = 1 AND k.WorkDate <= @Today AND (k.DbPresent > 0 OR k.ValidInTime IS NOT NULL OR k.ValidOutTime IS NOT NULL)
        THEN CASE WHEN k.DbPresent > 0 THEN k.DbPresent ELSE 1 END
        ELSE 0
    END) AS DECIMAL(5,1)) AS DaysPresent,
    CAST(SUM(CASE
        WHEN k.IsWorkingDay = 1
         AND k.WorkDate <= @Today
         AND LOWER(k.AttendanceStatus) LIKE '%absent%'
        THEN CASE WHEN k.IsHalfDay = 1 THEN 0.5 ELSE 1 END
        ELSE 0
    END) AS DECIMAL(5,1)) AS DaysAbsent,
    CAST(SUM(CASE
        WHEN k.IsWorkingDay = 1 AND k.WorkDate <= @Today AND k.IsHalfDay = 1 THEN 0.5
        WHEN k.IsWorkingDay = 1 AND k.WorkDate <= @Today AND k.IsHalfDay = 0
             AND k.ValidInTime IS NULL AND k.ValidOutTime IS NULL
             AND (k.AttendanceLogId IS NULL OR (k.DbPresent <= 0 AND k.HasApprovedLeave = 1))
        THEN 1
        ELSE 0
    END) AS DECIMAL(5,1)) AS LeaveDays,
    SUM(CASE WHEN k.IsHalfDay = 1 AND k.WorkDate <= @Today THEN 1 ELSE 0 END) AS HalfDaysCount,
    SUM(k.IsWeeklyOff) AS WeeklyOffDays,
    SUM(CASE WHEN k.IsWeeklyOff = 0 AND k.IsHoliday = 1 THEN 1 ELSE 0 END) AS HolidayDays,
    ISNULL(MAX(bs.LateCheckInCount), 0)   AS LateCheckInCount,
    ISNULL(MAX(bs.EarlyCheckOutCount), 0) AS EarlyCheckOutCount,
    ISNULL(MAX(pc.TotalCheckInCount), 0)  AS TotalCheckInCount,
    ISNULL(MAX(pc.TotalCheckOutCount), 0) AS TotalCheckOutCount
FROM DayKPIs k
LEFT JOIN BoundaryStats bs ON bs.EmployeeId = k.EmployeeId
LEFT JOIN PunchCounts   pc ON pc.EmployeeId = k.EmployeeId
WHERE EmployeeName NOT IN ('119', '16', '34', '9999')
  AND EmployeeName NOT LIKE 'del[_]%'
GROUP BY k.EmployeeId, k.EmployeeName
OPTION (MAXRECURSION 400);
