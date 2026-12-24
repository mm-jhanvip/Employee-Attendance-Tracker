import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getAllEmployeesKpiReport, getEmployeeKpiReport } from '@/lib/attendance-repository';
import { getDefaultKpiRules } from '@/lib/kpi-config';
import { getMonthBoundsISO } from '@/lib/kpi-calculator';

export const dynamic = 'force-dynamic';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format');

const querySchema = z.object({
  employeeId: z.string().optional(),
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
});

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const now = new Date();
  const defaultBounds = getMonthBoundsISO(now.getFullYear(), now.getMonth() + 1);

  const parsed = querySchema.safeParse({
    employeeId: sp.get('employeeId') ?? undefined,
    startDate: sp.get('startDate') ?? undefined,
    endDate: sp.get('endDate') ?? undefined,
    year: sp.get('year') ?? undefined,
    month: sp.get('month') ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Invalid query parameters', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  let startDate = parsed.data.startDate;
  let endDate = parsed.data.endDate;

  if (!startDate || !endDate) {
    const bounds =
      parsed.data.year && parsed.data.month
        ? getMonthBoundsISO(parsed.data.year, parsed.data.month)
        : defaultBounds;
    startDate = startDate ?? bounds.startDate;
    endDate = endDate ?? bounds.endDate;
  }

  if (startDate > endDate) {
    return NextResponse.json(
      { error: 'Start Date must be on or before End Date.' },
      { status: 400 }
    );
  }

  try {
    const rules = getDefaultKpiRules();
    const rawEmpId = parsed.data.employeeId?.trim().toLowerCase();

    if (!rawEmpId || rawEmpId === 'all') {
      const report = await getAllEmployeesKpiReport(startDate, endDate, rules);
      return NextResponse.json(report);
    }

    const numericId = Number(rawEmpId);
    if (!Number.isInteger(numericId) || numericId <= 0) {
      return NextResponse.json({ error: 'Invalid employeeId.' }, { status: 400 });
    }

    const report = await getEmployeeKpiReport(numericId, startDate, endDate, rules);
    return NextResponse.json({ mode: 'single', ...report });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to calculate KPI report';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
