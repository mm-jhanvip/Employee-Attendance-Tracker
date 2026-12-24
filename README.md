# Employee Attendance Tracker

A full-width **Next.js + TypeScript + SQL Server** dashboard for tracking employee attendance KPIs directly against eSSL / eTimeTrackLite SQL Server tables (`Employees`, `AttendanceLogs`, `Holidays`, `LeaveEntries`).

## Features
- **All Employees Default View**: Loads all active employees on initial load with aggregated company KPIs, fast bulk SQL Server queries, and click-to-drill-down daily/punch logs.
- **KPI Metrics**:
  - Total Working Days (excluding Sat/Sun, `WeeklyOff`, and `Holiday` statuses / `Holidays` table)
  - Days Present & Average Attendance %
  - Days Absent (`Status = 'Absent'`)
  - Leave Days (approved leaves, half days, and missing logs)
  - Half Days (completed past days with `< 6h` span)
  - Late Arrivals (first check-in strictly after `11:30:00 AM`)
  - Short Shifts / Early Check-Out (daily span `< 8h 00m`)
  - Total Check-In & Check-Out Counts (all directed `:in` / `:out` punches from `PunchRecords`)
- **Analytics Widgets**:
  - Interactive **Attendance Distribution** bar chart (`≤ 50%`, `51–75%`, `76–90%`, `91–100%`)
  - **Workforce Day Breakdown** bar & percentages
  - **Punctuality & Shifts** health bars
  - Leaderboards for **Most late arrivals**, **Most absent days**, and **Most short shifts**
- **Filters & Export**:
  - Date range (`From` / `To`) with quick presets (`Last 7 days`, `This month`, `Last month`)
  - Employee dropdown (`All employees` or individual)
  - `Show` filter + unified **`Filter by metric`** + 4-band **`Percentage`** dropdown
  - **Download CSV** & **Save copy to share** (standalone HTML snapshot)
- **SQL Reference Scripts** (`sql/`):
  - `sql/employee-kpi-unified.sql` – Unified KPI query matching the dashboard
  - `sql/late-arrivals.sql` – Day-by-day and per-employee late arrivals query
  - `sql/schema-reference.sql` – Schema inspection helper

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure your SQL Server connection (`DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`). `DB_SERVER` supports SSMS `HOST,PORT` and `HOST\INSTANCE` formats.
3. Run locally:
   ```bash
   npm run build
   npm run start
   ```
4. Run unit tests & typecheck:
   ```bash
   npm test
   npm run typecheck
   ```
