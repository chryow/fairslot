import { formatClock, getUtcTimestamp, isValidIanaTimeZone } from './timezone-engine';
import type {
  RotationPlan,
  SharePayload,
  SlotEvaluation,
  TeamMember,
} from './types';

function formatDayBadge(delta: number): string {
  if (delta > 0) return ` (+${delta}d)`;
  if (delta < 0) return ` (${delta}d)`;
  return '';
}

function formatHumanDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatSlackInvite(
  meetingTitle: string,
  dateStr: string,
  members: TeamMember[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const title = meetingTitle.trim() || 'Team Sync';

  if (mode === 'single' || !rotation) {
    const lines = [
      `*${title}* — ${formatHumanDate(dateStr)} (${activeSlot.durationMinutes} min · Fairness ${activeSlot.fairnessScore}/100)`,
    ];
    activeSlot.members.forEach((ev, idx) => {
      const m = members[idx];
      if (!m) return;
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      const endStr = formatClock(ev.end.hour, ev.end.minute, use24h);
      lines.push(
        `• ${m.name} (${m.city}): ${startStr}–${endStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} — ${ev.label}`
      );
    });
    return lines.join('\n');
  }

  const lines = [
    `*${title}* — ${rotation.cycleWeeks}-Week Fair Rotation (${activeSlot.durationMinutes} min · Min Fairness ${rotation.minMemberCycleAverage}/100)`,
  ];

  rotation.slots.forEach((slot, wIdx) => {
    lines.push('', `*Week ${wIdx + 1}* (Team avg ${slot.teamAverage}/100):`);
    slot.members.forEach((ev, idx) => {
      const m = members[idx];
      if (!m) return;
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      lines.push(
        `  • ${m.name} (${m.city}): ${startStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} (${ev.label})`
      );
    });
  });

  return lines.join('\n');
}

export function formatMarkdownSchedule(
  meetingTitle: string,
  dateStr: string,
  members: TeamMember[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const title = meetingTitle.trim() || 'Team Sync';

  if (mode === 'single' || !rotation) {
    const rows = activeSlot.members.map((ev, idx) => {
      const m = members[idx];
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      const endStr = formatClock(ev.end.hour, ev.end.minute, use24h);
      return `| ${m?.name ?? ''} | ${m?.city ?? ''} | ${startStr}–${endStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)} | ${ev.label} (${ev.comfort}) |`;
    });

    return [
      `### ${title} (${formatHumanDate(dateStr)}, ${activeSlot.durationMinutes}m)`,
      '',
      '| Person | City | Local Time | Comfort |',
      '| ------ | ---- | ---------- | ------- |',
      ...rows,
    ].join('\n');
  }

  const weekHeaders = rotation.slots.map((_, i) => `Week ${i + 1}`);
  const header = `| Person | City | ${weekHeaders.join(' | ')} | Cycle Avg |`;
  const sep = `| ------ | ---- | ${weekHeaders.map(() => '------').join(' | ')} | --------: |`;

  const body = members.map((m, idx) => {
    const cells = rotation.slots.map((slot) => {
      const ev = slot.members[idx];
      if (!ev) return '—';
      const startStr = formatClock(ev.start.hour, ev.start.minute, use24h);
      return `${startStr} ${ev.start.tzAbbr}${formatDayBadge(ev.start.dayDelta)}`;
    });
    const avg = rotation.perMemberCycleAverage[m.id] ?? 0;
    return `| ${m.name} | ${m.city} | ${cells.join(' | ')} | ${avg}/100 |`;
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
  meetingTitle: string,
  dateStr: string,
  members: TeamMember[],
  mode: 'single' | 'rotate-2' | 'rotate-3',
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const stripBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const title = (stripBreaks(meetingTitle) || 'Team Sync').slice(0, 100);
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
      `Scheduled with FairSlot (Fairness ${slot.fairnessScore}/100)`,
      '',
      ...slot.members.map((ev, idx) => {
        const m = members[idx];
        const s = formatClock(ev.start.hour, ev.start.minute, use24h);
        const safeName = stripBreaks(m?.name ?? 'Member').slice(0, 40);
        const safeCity = stripBreaks(m?.city ?? '').slice(0, 48);
        return `${safeName} (${safeCity}): ${s} ${ev.start.tzAbbr}`;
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
    'PRODID:-//FairSlot//Global Fairness Scheduler//EN',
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
    if (!Array.isArray(parsed.members) || parsed.members.length === 0) {
      return null;
    }

    const validatedMembers = parsed.members
      .slice(0, 8)
      .filter((m): m is SharePayload['members'][number] => Boolean(m && typeof m === 'object'))
      .map((m, idx) => {
        const tz = typeof m.t === 'string' && isValidIanaTimeZone(m.t) ? m.t : 'UTC';
        const rawWs = typeof m.ws === 'number' && Number.isFinite(m.ws) ? m.ws : 9;
        const rawWe = typeof m.we === 'number' && Number.isFinite(m.we) ? m.we : 17.5;
        const ws = Math.max(0, Math.min(22, Math.round(rawWs * 2) / 2));
        const we = Math.max(ws + 1, Math.min(24, Math.round(rawWe * 2) / 2));

        return {
          n: sanitizeLabel(m.n, `Member ${idx + 1}`, 40),
          c: sanitizeLabel(m.c, tz.split('/').pop()?.replace(/_/g, ' ') || 'UTC', 48),
          t: tz,
          ws,
          we,
        };
      });

    if (validatedMembers.length === 0) {
      return null;
    }

    return {
      title: sanitizeLabel(parsed.title, 'Global Product Sync', 80),
      date: typeof parsed.date === 'string' && SHARE_DATE_RE.test(parsed.date) ? parsed.date : '',
      utcMinute:
        typeof parsed.utcMinute === 'number' && Number.isFinite(parsed.utcMinute)
          ? ((Math.round(parsed.utcMinute / 30) * 30) % 1440 + 1440) % 1440
          : 900,
      duration:
        typeof parsed.duration === 'number' && [30, 45, 60, 90].includes(parsed.duration)
          ? parsed.duration
          : 45,
      mode:
        parsed.mode === 'rotate-2' || parsed.mode === 'rotate-3'
          ? parsed.mode
          : 'single',
      members: validatedMembers,
    };
  } catch {
    return null;
  }
}
