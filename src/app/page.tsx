import { getAllEmployeesKpiReport, listEmployees } from '@/lib/attendance-repository';
import { getDefaultKpiRules } from '@/lib/kpi-config';
import { getMonthBoundsISO } from '@/lib/kpi-calculator';
import { AttendanceKpiDashboard } from '@/components/AttendanceKpiDashboard';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const now = new Date();
  const { startDate, endDate } = getMonthBoundsISO(now.getFullYear(), now.getMonth() + 1);
  const rules = getDefaultKpiRules();

  const [{ employees }, allReport] = await Promise.all([
    listEmployees(),
    getAllEmployeesKpiReport(startDate, endDate, rules),
  ]);

  return <AttendanceKpiDashboard initialEmployees={employees} initialAllReport={allReport} />;
}
