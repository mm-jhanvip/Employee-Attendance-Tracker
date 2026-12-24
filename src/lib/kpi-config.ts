import type { EarlyCheckoutMode, KpiRules, PunchEvaluationMode } from '@/types/kpi';

export function getDefaultKpiRules(): KpiRules {
  const modeEnv = process.env.KPI_EARLY_CHECKOUT_MODE;
  const earlyCheckoutMode: EarlyCheckoutMode =
    modeEnv === 'net_required' ? 'net_required' : 'span_required';

  const evalEnv = process.env.KPI_EVALUATION_MODE;
  const evaluationMode: PunchEvaluationMode =
    evalEnv === 'every_punch' ? 'every_punch' : 'daily';

  // Total working hours = 8 hours (480 minutes)
  const shiftMinutes = Number(process.env.KPI_REQUIRED_SHIFT_MINUTES ?? 480);
  // Half day = completed day shorter than 6 hours (360 minutes)
  const halfDayMaxMinutes = Number(process.env.KPI_HALF_DAY_MAX_MINUTES ?? 360);
  const breakMinutes = Number(process.env.KPI_BREAK_MINUTES ?? 45);
  const lateCutoff = process.env.KPI_LATE_CUTOFF?.trim() || '11:30:00';

  return {
    lateCutoff: /^\d{2}:\d{2}:\d{2}$/.test(lateCutoff) ? lateCutoff : '11:30:00',
    requiredShiftMinutes: Number.isFinite(shiftMinutes) && shiftMinutes > 0 ? shiftMinutes : 480,
    halfDayMaxMinutes:
      Number.isFinite(halfDayMaxMinutes) && halfDayMaxMinutes > 0 ? halfDayMaxMinutes : 360,
    breakMinutes: Number.isFinite(breakMinutes) && breakMinutes >= 0 ? breakMinutes : 45,
    earlyCheckoutMode,
    evaluationMode,
  };
}

export function getRequiredSpanMinutes(rules: KpiRules): number {
  return rules.earlyCheckoutMode === 'net_required'
    ? rules.requiredShiftMinutes + rules.breakMinutes
    : rules.requiredShiftMinutes;
}

export function formatMinutesAsDuration(totalMinutes: number | null): string {
  if (totalMinutes === null || !Number.isFinite(totalMinutes)) return '—';
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const minutes = rounded % 60;
  return `${hours}h ${String(minutes).padStart(2, '0')}m`;
}

export function formatSecondsAsDelay(totalSeconds: number): string {
  if (totalSeconds <= 0) return 'On time';
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `+${hours}h ${String(minutes).padStart(2, '0')}m`;
  if (minutes > 0) return `+${minutes}m${seconds > 0 ? ` ${seconds}s` : ''}`;
  return `+${seconds}s`;
}

export function formatClockTime12h(time24: string | undefined): string {
  if (!time24) return '—';
  const [hStr, mStr, sStr] = time24.split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  const s = Number(sStr ?? 0);
  if (Number.isNaN(h) || Number.isNaN(m)) return time24;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  const secPart = s > 0 ? `:${String(s).padStart(2, '0')}` : '';
  return `${String(hour12).padStart(2, '0')}:${String(m).padStart(2, '0')}${secPart} ${suffix}`;
}

export function formatDayNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}
