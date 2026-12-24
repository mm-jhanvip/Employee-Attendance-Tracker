'use client';

import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { EmployeeKpiSummaryRow } from '@/types/kpi';
import { formatDayNumber } from '@/lib/kpi-config';
import { cn } from '@/lib/utils';

export type PctBandFilter = 'any' | 'lte_50' | '51_75' | '76_90' | '91_100';

interface AnalyticsWidgetsProps {
  baseRows: EmployeeKpiSummaryRow[];
  filteredRows: EmployeeKpiSummaryRow[];
  activeBand: PctBandFilter;
  onSelectBand: (band: PctBandFilter) => void;
  sumPresent: number;
  sumAbsent: number;
  sumLeave: number;
  sumLate: number;
  sumShortShifts: number;
  sumCheckIns: number;
  sumCheckOuts: number;
  sumHalfDays: number;
}

const BAND_META: Array<{
  key: PctBandFilter;
  label: string;
  color: string;
}> = [
  { key: 'lte_50', label: '≤ 50%', color: '#f97316' },
  { key: '51_75', label: '51–75%', color: '#f59e0b' },
  { key: '76_90', label: '76–90%', color: '#0ea5e9' },
  { key: '91_100', label: '91–100%', color: '#1d66d2' },
];

export function matchesPctBand(pctRaw: number, band: PctBandFilter): boolean {
  const pct = Math.min(100, Math.max(0, Math.round(pctRaw)));
  if (band === 'any') return true;
  if (band === 'lte_50') return pct <= 50;
  if (band === '51_75') return pct >= 51 && pct <= 75;
  if (band === '76_90') return pct >= 76 && pct <= 90;
  return pct >= 91 && pct <= 100;
}

export function AnalyticsWidgets({
  baseRows,
  filteredRows,
  activeBand,
  onSelectBand,
  sumPresent,
  sumAbsent,
  sumLeave,
  sumLate,
  sumShortShifts,
  sumCheckIns,
  sumCheckOuts,
  sumHalfDays,
}: AnalyticsWidgetsProps) {
  const bandData = BAND_META.map((meta) => ({
    ...meta,
    count: baseRows.filter(({ metrics }) =>
      matchesPctBand(metrics.attendanceRatePercent, meta.key)
    ).length,
  }));

  const totalRaw = sumPresent + sumAbsent + sumLeave;
  const pPct = totalRaw > 0 ? Math.round((sumPresent / totalRaw) * 1000) / 10 : 0;
  const aPct = totalRaw > 0 ? Math.round((sumAbsent / totalRaw) * 1000) / 10 : 0;
  const lPct = totalRaw > 0 ? Math.max(0, Math.round((100 - pPct - aPct) * 10) / 10) : 0;

  const totalPresentDaysRounded = Math.max(Math.round(sumPresent), 1);
  const onTimeEst = Math.max(0, Math.round(sumPresent) - sumLate);
  const onTimePct = Math.max(0, Math.min(100, Math.round((onTimeEst / totalPresentDaysRounded) * 100)));
  const fullShiftEst = Math.max(0, Math.round(sumPresent) - sumShortShifts);
  const fullShiftPct = Math.max(0, Math.min(100, Math.round((fullShiftEst / totalPresentDaysRounded) * 100)));
  const punchBalancePct =
    sumCheckIns > 0 ? Math.min(100, Math.round((sumCheckOuts / sumCheckIns) * 100)) : 0;

  return (
    <section className="grid gap-4 lg:grid-cols-12">
      {/* Widget 1: Interactive Attendance Bands Bar Chart */}
      <div className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-[13px] font-semibold text-slate-900">Attendance Distribution</h2>
            <p className="text-[11px] text-slate-500">4 bands (≤ 50% to 100%) · click to filter</p>
          </div>
          {activeBand !== 'any' ? (
            <button
              type="button"
              onClick={() => onSelectBand('any')}
              className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-slate-200"
            >
              Show all
            </button>
          ) : null}
        </div>

        <div className="mt-3 h-[155px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={bandData}
              margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
              onClick={(state) => {
                const payload = (
                  state as { activePayload?: Array<{ payload: { key: PctBandFilter } }> }
                )?.activePayload?.[0]?.payload;
                if (payload?.key) {
                  onSelectBand(activeBand === payload.key ? 'any' : payload.key);
                }
              }}
            >
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const d = payload[0].payload as (typeof bandData)[number];
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs shadow-md">
                      <span className="font-semibold text-slate-900">{d.label}:</span>{' '}
                      <span className="tabular-nums text-slate-700">{d.count} employee(s)</span>
                    </div>
                  );
                }}
              />
              <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={48} className="cursor-pointer">
                {bandData.map((entry) => (
                  <Cell
                    key={entry.key}
                    fill={entry.color}
                    fillOpacity={activeBand === 'any' || activeBand === entry.key ? 0.92 : 0.28}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-2 flex flex-wrap gap-1.5">
          {bandData.map((entry) => (
            <button
              key={entry.key}
              type="button"
              onClick={() => onSelectBand(activeBand === entry.key ? 'any' : entry.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors',
                activeBand === entry.key
                  ? 'border-slate-900 bg-slate-900 text-white'
                  : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:bg-slate-100'
              )}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: activeBand === entry.key ? '#fff' : entry.color }}
              />
              {entry.label}: {entry.count}
            </button>
          ))}
        </div>
      </div>

      {/* Widget 2: Workforce Day Breakdown */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-4">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-900">Workforce Day Breakdown</h2>
          <p className="text-[11px] text-slate-500">
            Elapsed working days across {filteredRows.length} employee(s)
          </p>

          <div className="mt-4 flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
            {pPct > 0 ? (
              <div
                className="h-full bg-[#1d66d2] transition-all duration-300"
                style={{ width: `${pPct}%` }}
                title={`Present: ${pPct}%`}
              />
            ) : null}
            {aPct > 0 ? (
              <div
                className="h-full bg-[#f97316] transition-all duration-300"
                style={{ width: `${aPct}%` }}
                title={`Absent: ${aPct}%`}
              />
            ) : null}
            {lPct > 0 ? (
              <div
                className="h-full bg-[#10b981] transition-all duration-300"
                style={{ width: `${lPct}%` }}
                title={`Leave / half day off: ${lPct}%`}
              />
            ) : null}
          </div>

          <dl className="mt-4 space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <dt className="inline-flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#1d66d2]" />
                Present days
              </dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatDayNumber(sumPresent)}{' '}
                <span className="font-normal text-slate-400">({pPct}%)</span>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="inline-flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#f97316]" />
                Absent days
              </dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatDayNumber(sumAbsent)}{' '}
                <span className="font-normal text-slate-400">({aPct}%)</span>
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="inline-flex items-center gap-2 text-slate-600">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" />
                Leave / half day off
              </dt>
              <dd className="font-semibold tabular-nums text-slate-900">
                {formatDayNumber(sumLeave)}{' '}
                <span className="font-normal text-slate-400">({lPct}%)</span>
              </dd>
            </div>
          </dl>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-[11px] tabular-nums text-slate-600">
          Includes <strong className="text-slate-900">{sumHalfDays}</strong> half day(s) (&lt; 6h)
        </div>
      </div>

      {/* Widget 3: Punctuality & Punch Health */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] lg:col-span-3">
        <div>
          <h2 className="text-[13px] font-semibold text-slate-900">Punctuality & Shifts</h2>
          <p className="text-[11px] text-slate-500">11:30 AM cutoff · 8h shift target</p>

          <div className="mt-4 space-y-3.5 text-xs">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-slate-600">On-time check-ins</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {filteredRows.length > 0 && sumPresent > 0 ? `${onTimePct}%` : '—'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all duration-300"
                  style={{ width: `${sumPresent > 0 ? onTimePct : 0}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] tabular-nums text-slate-400">
                {sumLate} late arrival(s)
              </p>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-slate-600">Full shifts (≥ 8h)</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {filteredRows.length > 0 && sumPresent > 0 ? `${fullShiftPct}%` : '—'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-[#1d66d2] transition-all duration-300"
                  style={{ width: `${sumPresent > 0 ? fullShiftPct : 0}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] tabular-nums text-slate-400">
                {sumShortShifts} short shift(s)
              </p>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="text-slate-600">Check-out / In ratio</span>
                <span className="font-semibold tabular-nums text-slate-900">
                  {sumCheckIns > 0 ? `${punchBalancePct}%` : '—'}
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-sky-500 transition-all duration-300"
                  style={{ width: `${punchBalancePct}%` }}
                />
              </div>
              <p className="mt-1 text-[10px] tabular-nums text-slate-400">
                {sumCheckOuts} out / {sumCheckIns} in
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
