import {
  formatClock,
  formatGroupLabel,
  getUtcTimestamp,
  isValidIanaTimeZone,
} from './timezone-engine';
import type {
  RotationPlan,
  SharePayload,
  SlotEvaluation,
  TimezoneGroup,
} from './types';

function formatDayBadge(delta: number): string {
  if (delta > 0) return ` (+${delta}d)`;
  if (delta < 0) return ` (${delta}d)`;
  return '';
}

function formatDurationHuman(mins: number): string {
  if (mins < 60) return `${mins}m`;
  const hrs = mins / 60;
  return Number.isInteger(hrs) ? `${hrs}h` : `${mins}m`;
}

function formatHumanDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 12) - 1, d || 1, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatChatInvite(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const title = hangoutTitle.trim() || 'Squad Hangout';
  const dur = formatDurationHuman(activeSlot.durationMinutes);

  if (mode === 'single' || !rotation) {
    const lines = [
      `**${title}** — ${formatHumanDate(dateStr)} (${dur} · Fairness ${activeSlot.fairnessScore}/100)`,
    ];
    activeSlot.groups.forEach((ev, idx) => {
      const g = groups[idx];
      if (!g) return;
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      const endStr = formatClock(ev.end.hour, ev.end.minute, use24h);
      lines.push(
        `• ${formatGroupLabel(g, true)}: ${startStr}–${endStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} (${ev.label})`
      );
    });
    return lines.join('\n');
  }

  const lines = [
    `**${title}** — ${rotation.cycleWeeks}-Week Fair Rotation (${dur} · Min Fairness ${rotation.minGroupCycleAverage}/100)`,
  ];

  rotation.slots.forEach((slot, wIdx) => {
    lines.push('', `**Week ${wIdx + 1}** (Avg ${slot.averageComfort}/100):`);
    slot.groups.forEach((ev, idx) => {
      const g = groups[idx];
      if (!g) return;
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      lines.push(
        `  • ${formatGroupLabel(g)}: ${startStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} (${ev.label})`
      );
    });
  });

  return lines.join('\n');
}

export function formatMarkdownSchedule(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const title = hangoutTitle.trim() || 'Squad Hangout';
  const dur = formatDurationHuman(activeSlot.durationMinutes);

  if (mode === 'single' || !rotation) {
    const rows = activeSlot.groups.map((ev, idx) => {
      const g = groups[idx];
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      const endStr = formatClock(ev.end.hour, ev.end.minute, use24h);
      return `| ${g ? formatGroupLabel(g, true) : ''} | ${startStr}–${endStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} | ${ev.label} (${ev.comfort}) |`;
    });

    return [
      `### ${title} (${formatHumanDate(dateStr)}, ${dur})`,
      '',
      '| Place | Local Time | Vibe |',
      '| ----- | ---------- | ---- |',
      ...rows,
    ].join('\n');
  }

  const weekHeaders = rotation.slots.map((_, i) => `Week ${i + 1}`);
  const header = `| Place | ${weekHeaders.join(' | ')} | Cycle Avg |`;
  const sep = `| ----- | ${weekHeaders.map(() => '------').join(' | ')} | --------: |`;

  const body = groups.map((g, idx) => {
    const cells = rotation.slots.map((slot) => {
      const ev = slot.groups[idx];
      if (!ev) return '—';
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      return `${startStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)}`;
    });
    const avg = rotation.perGroupCycleAverage[g.id] ?? 0;
    return `| ${formatGroupLabel(g)} | ${cells.join(' | ')} | ${avg}/100 |`;
  });

  return [
    `### ${title} — ${rotation.cycleWeeks}-Week Fair Rotation`,
    '',
    header,
    sep,
    ...body,
  ].join('\n');
}

function toIcsUtcStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(
    d.getUTCHours()
  )}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\r/g, '')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

/**
 * Generates an RFC 5545 .ics calendar file.
 * In Fair Rotation mode, creates distinct recurring events spaced 7 days apart with INTERVAL=2 or 3.
 */
export function generateIcsCalendar(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const stripBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const title = (stripBreaks(hangoutTitle) || 'Squad Hangout').slice(0, 100);
  const nowStamp = toIcsUtcStamp(Date.now());
  const slotsToExport =
    mode === 'single' || !rotation ? [activeSlot] : rotation.slots;
  const isRotating = mode !== 'single' && rotation !== null;

  const events = slotsToExport.map((slot, weekIdx) => {
    const weekOffsetMs = weekIdx * 7 * 86_400_000;
    const startMs = getUtcTimestamp(dateStr, slot.utcStartMinute) + weekOffsetMs;
    const endMs = startMs + slot.durationMinutes * 60_000;

    const summary = isRotating
      ? `${title} (Rotation Week ${weekIdx + 1}/${slotsToExport.length})`
      : title;

    const descLines = [
      `Planned with FairSlot (Fairness ${slot.fairnessScore}/100)`,
      '',
      ...slot.groups.map((ev, idx) => {
        const g = groups[idx];
        const s = formatClock(ev.start.hour, ev.start.minute, use24h);
        const safePlace = stripBreaks(g ? formatGroupLabel(g, true) : 'Place').slice(0, 96);
        return `${safePlace}: ${s} ${ev.start.tzAbbr}`;
      }),
    ];

    const lines = [
      'BEGIN:VEVENT',
      `UID:fairslot-${startMs}-${weekIdx}@fairslot.app`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${toIcsUtcStamp(startMs)}`,
      `DTEND:${toIcsUtcStamp(endMs)}`,
      ...(isRotating
        ? [`RRULE:FREQ=WEEKLY;INTERVAL=${slotsToExport.length}`]
        : []),
      `SUMMARY:${escapeIcsText(summary)}`,
      `DESCRIPTION:${escapeIcsText(descLines.join('\n'))}`,
      'END:VEVENT',
    ];
    return lines.join('\r\n');
  });

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//FairSlot//Friend Hangout Scheduler//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...events,
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

function sanitizeLabel(input: unknown, fallback: string, maxLen: number): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

const MAX_SHARE_HASH_LENGTH = 4096;
const SHARE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_DURATIONS = [30, 60, 120, 180];

export function encodeShareState(payload: SharePayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeShareState(encoded: string): SharePayload | null {
  if (!encoded || encoded.length > MAX_SHARE_HASH_LENGTH) {
    return null;
  }

  try {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Partial<SharePayload>;
    if (!Array.isArray(parsed.places) || parsed.places.length === 0) {
      return null;
    }

    const validatedPlaces = parsed.places
      .slice(0, 16)
      .filter((p): p is SharePayload['places'][number] => Boolean(p && typeof p === 'object'))
      .map((p) => {
        const tz = typeof p.t === 'string' && isValidIanaTimeZone(p.t) ? p.t : 'UTC';
        const rawFs = typeof p.fs === 'number' && Number.isFinite(p.fs) ? p.fs : 10;
        const rawFe = typeof p.fe === 'number' && Number.isFinite(p.fe) ? p.fe : 23;
        const fs = Math.max(0, Math.min(22, Math.round(rawFs * 2) / 2));
        const fe = Math.max(fs + 1, Math.min(24, Math.round(rawFe * 2) / 2));

        return {
          c: sanitizeLabel(p.c, tz.split('/').pop()?.replace(/_/g, ' ') || 'UTC', 48),
          t: tz,
          fs,
          fe,
        };
      });

    if (validatedPlaces.length === 0) {
      return null;
    }

    return {
      title: sanitizeLabel(parsed.title, 'Squad Hangout', 80),
      date: typeof parsed.date === 'string' && SHARE_DATE_RE.test(parsed.date) ? parsed.date : '',
      utcMinute:
        typeof parsed.utcMinute === 'number' && Number.isFinite(parsed.utcMinute)
          ? ((Math.round(parsed.utcMinute / 30) * 30) % 1440 + 1440) % 1440
          : 180,
      duration:
        typeof parsed.duration === 'number' && ALLOWED_DURATIONS.includes(parsed.duration)
          ? parsed.duration
          : 60,
      vibe: parsed.vibe === 'weeknight' ? 'weeknight' : 'weekend',
      mode:
        parsed.mode === 'rotate-2' || parsed.mode === 'rotate-3'
          ? parsed.mode
          : 'single',
      places: validatedPlaces,
    };
  } catch {
    return null;
  }
}
