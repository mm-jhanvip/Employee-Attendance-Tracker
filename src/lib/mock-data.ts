import type { AttendancePunch, Employee, Holiday, LeaveEntry } from '@/types/kpi';
import { formatDateISO, getDayOfWeek, getDaysInMonth, isWeekendDay } from './kpi-calculator';

export const MOCK_EMPLOYEES: Employee[] = [
  {
    id: 101,
    employeeCode: 'EMP-101',
    fullName: 'Aarav Sharma',
    email: 'aarav.sharma@company.com',
    department: 'Engineering',
    designation: 'Senior Software Engineer',
    isActive: true,
  },
  {
    id: 102,
    employeeCode: 'EMP-102',
    fullName: 'Priya Nair',
    email: 'priya.nair@company.com',
    department: 'Product',
    designation: 'Product Manager',
    isActive: true,
  },
];

export function getMockHolidays(year: number, month: number): Holiday[] {
  if (month === 12) {
    return [{ id: 1, date: formatDateISO(year, month, 25), name: 'Christmas Day', isOptional: false }];
  }
  return [];
}

export function getMockLeaves(employeeId: number, year: number, month: number): LeaveEntry[] {
  const daysInMonth = getDaysInMonth(year, month);
  const day = Math.min(daysInMonth, 9);
  return [
    {
      id: employeeId * 10 + 1,
      employeeId,
      startDate: formatDateISO(year, month, day),
      endDate: formatDateISO(year, month, day),
      leaveType: 'FullDay',
      status: 'Approved',
      isApproved: true,
      reason: 'Sample leave',
    },
  ];
}

export function getMockPunches(
  employeeId: number,
  year: number,
  month: number,
  asOfDate: string
): AttendancePunch[] {
  const daysInMonth = getDaysInMonth(year, month);
  const punches: AttendancePunch[] = [];
  let id = 1;
  for (let day = 1; day <= daysInMonth; day++) {
    const dateIso = formatDateISO(year, month, day);
    if (dateIso > asOfDate) continue;
    if (isWeekendDay(getDayOfWeek(dateIso))) continue;
    if (month === 12 && day === 25) continue;
    punches.push(
      { id: id++, employeeId, date: dateIso, time: day % 3 === 0 ? '11:45:00' : '10:30:00', punchType: 'IN' },
      { id: id++, employeeId, date: dateIso, time: day % 4 === 0 ? '19:30:00' : '21:15:00', punchType: 'OUT' }
    );
  }
  return punches;
}
