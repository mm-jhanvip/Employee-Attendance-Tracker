-- ============================================================================
-- Late Arrivals Query (Matches Live Attendance Dashboard)
-- ============================================================================
-- Rule: First directed :in(...) punch of the day (from PunchRecords, using
--       exact seconds from InTime when HH:mm matches) strictly after 11:30:00 AM.
-- Set @EmployeeId = NULL for all 79 employees, or a specific ID (e.g. 6999).
-- ============================================================================

DECLARE @EmployeeId        INT  = NULL;          -- NULL = all employees, e.g. 6999 for single
DECLARE @StartDate         DATE = '2026-11-01';
DECLARE @EndDate           DATE = '2026-11-30';
DECLARE @LateCutoffSeconds INT  = 11 * 3600 + 30 * 60; -- 11:30:00 AM

;WITH TargetEmployees AS (
    SELECT EmployeeId, EmployeeCode, EmployeeName
    FROM [dbo].[Employees] WITH (NOLOCK)
    WHERE RecordStatus = 1
      AND EmployeeCode NOT LIKE 'del_%'
      AND EmployeeName NOT IN ('119', '16', '34', '9999')
      AND EmployeeName NOT LIKE 'del[_]%'
      AND (@EmployeeId IS NULL OR EmployeeId = @EmployeeId)
),
Logs AS (
    SELECT
        e.EmployeeId,
        e.EmployeeCode,
        e.EmployeeName,
        CAST(a.AttendanceDate AS DATE) AS WorkDate,
        CASE
            WHEN NULLIF(LTRIM(RTRIM(a.InTime)), '') IS NULL OR a.InTime LIKE '1900-01-01%'
            THEN NULL
            ELSE TRY_CAST(a.InTime AS DATETIME)
        END AS ValidInTime,
        CAST(ISNULL(a.PunchRecords, '') AS NVARCHAR(MAX)) AS PunchRecords
    FROM TargetEmployees e
    INNER JOIN [dbo].[AttendanceLogs] a WITH (NOLOCK)
        ON a.EmployeeId = e.EmployeeId
       AND CAST(a.AttendanceDate AS DATE) BETWEEN @StartDate AND @EndDate
    WHERE LTRIM(RTRIM(ISNULL(CAST(a.PunchRecords AS NVARCHAR(MAX)), ''))) <> ''
),
PunchSplit AS (
    SELECT
        l.EmployeeId,
        l.EmployeeCode,
        l.EmployeeName,
        l.WorkDate,
        l.ValidInTime,
        1 AS Seq,
        LTRIM(RTRIM(LEFT(src.Txt, CHARINDEX(',', src.Txt) - 1))) AS Val,
        STUFF(src.Txt, 1, CHARINDEX(',', src.Txt), '') AS Rest
    FROM Logs l
    CROSS APPLY (SELECT l.PunchRecords + ',' AS Txt) src

    UNION ALL

    SELECT
        EmployeeId,
        EmployeeCode,
        EmployeeName,
        WorkDate,
        ValidInTime,
        Seq + 1,
        LTRIM(RTRIM(LEFT(Rest, CHARINDEX(',', Rest) - 1))),
        STUFF(Rest, 1, CHARINDEX(',', Rest), '')
    FROM PunchSplit
    WHERE Rest <> '' AND CHARINDEX(',', Rest) > 0
),
FirstInPerDay AS (
    SELECT
        tok.EmployeeId,
        tok.EmployeeCode,
        tok.EmployeeName,
        tok.WorkDate,
        p.ExactInTime,
        ROW_NUMBER() OVER (
            PARTITION BY tok.EmployeeId, tok.WorkDate
            ORDER BY p.ExactInTime ASC, tok.Seq ASC
        ) AS Rn
    FROM PunchSplit tok
    CROSS APPLY (
        SELECT
            CASE
                WHEN LOWER(tok.Val) LIKE '%:in(%' OR LOWER(tok.Val) LIKE '%:in' THEN 'IN'
            END AS PunchType,
            TRY_CAST(LEFT(tok.Val, 5) AS TIME) AS ClockHHMM
        WHERE tok.Val LIKE '[0-9][0-9]:[0-9][0-9]:%'
    ) raw_p
    CROSS APPLY (
        SELECT
            CASE
                WHEN tok.ValidInTime IS NOT NULL
                 AND LEFT(CONVERT(VARCHAR(8), CAST(tok.ValidInTime AS TIME), 108), 5)
                   = LEFT(CONVERT(VARCHAR(8), raw_p.ClockHHMM, 108), 5)
                THEN CAST(tok.ValidInTime AS TIME)
                ELSE raw_p.ClockHHMM
            END AS ExactInTime
        WHERE raw_p.PunchType = 'IN' AND raw_p.ClockHHMM IS NOT NULL
    ) p
)
-- 1) Day-by-day Late Arrivals list
SELECT
    EmployeeId,
    EmployeeCode,
    EmployeeName,
    WorkDate,
    CONVERT(VARCHAR(8), ExactInTime, 108) AS FirstInTime,
    CAST((DATEDIFF(SECOND, '00:00:00', ExactInTime) - @LateCutoffSeconds) / 60.0 AS DECIMAL(6,1)) AS LateByMinutes
FROM FirstInPerDay
WHERE Rn = 1
  AND DATEDIFF(SECOND, '00:00:00', ExactInTime) > @LateCutoffSeconds
ORDER BY EmployeeName ASC, WorkDate ASC
OPTION (MAXRECURSION 400);

/*
-- 2) To get Late Arrival COUNT per employee instead, replace the final SELECT above with:
SELECT
    EmployeeId,
    EmployeeCode,
    EmployeeName,
    COUNT(*) AS LateCheckInCount
FROM FirstInPerDay
WHERE Rn = 1
  AND DATEDIFF(SECOND, '00:00:00', ExactInTime) > @LateCutoffSeconds
GROUP BY EmployeeId, EmployeeCode, EmployeeName
ORDER BY LateCheckInCount DESC, EmployeeName ASC
OPTION (MAXRECURSION 400);
*/
