import type { AttendancePunch } from '@/types/kpi';

export interface ParsedPunchRecordsResult {
  punches: AttendancePunch[];
  untaggedCount: number;
}

const DIRECTED_PUNCH_REGEX = /^(\d{1,2}):(\d{2})(?::(\d{2}))?:(in|out)(?:\(([^)]*)\))?$/i;

/**
 * Extracts a clean HH:mm:ss clock time from eSSL strings like:
 *   - "2026-12-22 11:10:45" -> "11:10:45"
 *   - "1900-01-01 00:00:00" -> undefined (sentinel for missing punch)
 *   - "11:10:45" -> "11:10:45"
 */
export function parseEsslDateTime(value: unknown): string | undefined {
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date) {
    if (value.getUTCFullYear() <= 1900) return undefined;
    const h = String(value.getHours()).padStart(2, '0');
    const m = String(value.getMinutes()).padStart(2, '0');
    const s = String(value.getSeconds()).padStart(2, '0');
    return `${h}:${m}:${s}`;
  }

  const str = String(value).trim();
  if (!str || str.startsWith('1900-01-01') || str.startsWith('0000-00-00')) {
    return undefined;
  }

  const match = str.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!match) return undefined;

  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? 0);
  if (h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59) return undefined;
  if (h === 0 && m === 0 && s === 0) return undefined;

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Parses eSSL PunchRecords string into structured AttendancePunch entries.
 *
 * Example real string:
 *   "11:10:in(x990),13:09:out(x990),13:09:(F22),23:59:out(SE),"
 *
 * - Directed tokens (`:in(...)` / `:out(...)`) are parsed as IN / OUT punches.
 * - Directionless tokens (`13:09:(F22)`) are counted in `untaggedCount` and skipped
 *   so they don't corrupt check-in/check-out totals.
 * - If `firstInExact` / `lastOutExact` share the same HH:mm as the first IN / last OUT,
 *   the exact seconds from `InTime` / `OutTime` are preserved (important for 11:30:01 AM!).
 */
export function parsePunchRecords(
  raw: string | null | undefined,
  employeeId: number,
  dateIso: string,
  baseId: number,
  firstInExact?: string,
  lastOutExact?: string
): ParsedPunchRecordsResult {
  const punches: AttendancePunch[] = [];
  let untaggedCount = 0;

  if (!raw || !raw.trim()) {
    return { punches, untaggedCount };
  }

  const tokens = raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);

  for (let idx = 0; idx < tokens.length; idx++) {
    const token = tokens[idx];
    const match = token.match(DIRECTED_PUNCH_REGEX);
    if (!match) {
      if (/^\d{1,2}:\d{2}/.test(token)) {
        untaggedCount++;
      }
      continue;
    }

    const h = Number(match[1]);
    const m = Number(match[2]);
    const s = Number(match[3] ?? 0);
    if (h > 23 || m > 59 || s > 59) continue;

    const dir = match[4].toUpperCase() === 'OUT' ? 'OUT' : 'IN';
    const device = match[5]?.trim() || undefined;
    const isAutoShiftEnd = device?.toUpperCase() === 'SE';

    let time = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    if (s === 0 && dir === 'IN' && firstInExact && firstInExact.slice(0, 5) === time.slice(0, 5)) {
      time = firstInExact;
    }

    punches.push({
      id: baseId * 100 + idx + 1,
      employeeId,
      date: dateIso,
      time,
      punchType: dir,
      deviceName: device,
      isAutoShiftEnd,
      remarks: isAutoShiftEnd ? 'Auto shift-end out (SE)' : undefined,
    });
  }

  // Apply exact seconds from OutTime to the final OUT punch if HH:mm matches
  if (lastOutExact) {
    for (let i = punches.length - 1; i >= 0; i--) {
      if (punches[i].punchType === 'OUT') {
        if (
          punches[i].time.endsWith(':00') &&
          punches[i].time.slice(0, 5) === lastOutExact.slice(0, 5)
        ) {
          punches[i].time = lastOutExact;
        }
        break;
      }
    }
  }

  return { punches, untaggedCount };
}
