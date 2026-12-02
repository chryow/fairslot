import { getUtcTimestamp, isValidIanaTimeZone } from './timezone-engine';
import type { BusyInterval } from './types';

const MAX_ICS_BYTES = 2 * 1024 * 1024; // 2MB cap for safe client-side parsing

/**
 * Unfolds RFC 5545 folded lines (CRLF + single space/tab continuation).
 */
function unfoldLines(raw: string): string[] {
  return raw
    .replace(/\r\n[ \t]/g, '')
    .replace(/\n[ \t]/g, '')
    .split(/\r?\n/);
}

/**
 * Parses an ICS date-time value (UTC `YYYYMMDDTHHMMSSZ`, TZID local, or floating) into UTC epoch ms.
 */
function parseIcsDateToUtcMs(value: string, tzid: string | null, fallbackTz: string): number | null {
  const clean = value.trim();
  const match = clean.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hasTime = match[4] !== undefined;
  const hour = hasTime ? Number(match[4]) : 0;
  const minute = hasTime ? Number(match[5]) : 0;
  const second = hasTime && match[6] ? Number(match[6]) : 0;
  const isUtc = match[7] === 'Z';

  if (isUtc || !hasTime) {
    return Date.UTC(year, month - 1, day, hour, minute, second);
  }

  // Convert local wall time in tzid/fallbackTz into UTC ms via iterative offset calculation
  const tz = tzid && isValidIanaTimeZone(tzid) ? tzid : isValidIanaTimeZone(fallbackTz) ? fallbackTz : 'UTC';
  const approxUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    const parts = formatter.formatToParts(new Date(approxUtc));
    const m: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== 'literal') m[p.type] = p.value;
    }
    const localAtApprox = Date.UTC(
      Number(m.year),
      Number(m.month) - 1,
      Number(m.day),
      Number(m.hour) % 24,
      Number(m.minute),
      Number(m.second)
    );
    const offsetMs = localAtApprox - approxUtc;
    return approxUtc - offsetMs;
  } catch {
    return approxUtc;
  }
}

/**
 * Privacy-first client-side RFC 5545 .ics parser.
 * Extracts VEVENT busy windows overlapping the selected date (±24h buffer for timezone shifts).
 */
export function parseIcsBusyIntervals(
  icsText: string,
  targetDateStr: string,
  groupId: string,
  groupTz: string
): BusyInterval[] {
  if (!icsText || icsText.length > MAX_ICS_BYTES) {
    return [];
  }

  const windowStart = getUtcTimestamp(targetDateStr, 0) - 86_400_000;
  const windowEnd = getUtcTimestamp(targetDateStr, 1440) + 86_400_000;

  const lines = unfoldLines(icsText);
  const intervals: BusyInterval[] = [];

  let inEvent = false;
  let startMs: number | null = null;
  let endMs: number | null = null;
  let summary = 'Busy';
  let isTransparent = false;

  for (const line of lines) {
    if (line === 'BEGIN:VEVENT') {
      inEvent = true;
      startMs = null;
      endMs = null;
      summary = 'Busy';
      isTransparent = false;
      continue;
    }

    if (line === 'END:VEVENT') {
      if (inEvent && !isTransparent && startMs !== null) {
        const resolvedEnd = endMs !== null && endMs > startMs ? endMs : startMs + 3_600_000;
        // Skip full-day background events (>= 23h) so holidays don't block the entire day
        const durationHrs = (resolvedEnd - startMs) / 3_600_000;
        if (durationHrs < 23 && resolvedEnd > windowStart && startMs < windowEnd) {
          intervals.push({
            id: `busy-${intervals.length + 1}-${startMs}`,
            summary: summary.slice(0, 48),
            startUtcMs: startMs,
            endUtcMs: resolvedEnd,
            groupId,
          });
        }
      }
      inEvent = false;
      continue;
    }

    if (!inEvent) continue;

    const colonIdx = line.indexOf(':');
    if (colonIdx < 0) continue;
    const rawKey = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);
    const [propName, ...params] = rawKey.split(';');
    const upperProp = propName.toUpperCase();

    const tzParam = params.find((p) => p.toUpperCase().startsWith('TZID='));
    const tzid = tzParam ? tzParam.slice(5).replace(/^"|"$/g, '') : null;

    if (upperProp === 'DTSTART') {
      startMs = parseIcsDateToUtcMs(value, tzid, groupTz);
    } else if (upperProp === 'DTEND') {
      endMs = parseIcsDateToUtcMs(value, tzid, groupTz);
    } else if (upperProp === 'SUMMARY') {
      summary = value.replace(/\\([,;\\])/g, '$1').trim() || 'Busy';
    } else if (upperProp === 'TRANSP' && value.trim().toUpperCase() === 'TRANSPARENT') {
      isTransparent = true;
    }
  }

  return intervals.slice(0, 64);
}
