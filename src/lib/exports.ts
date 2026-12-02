import {
  formatClock,
  formatGroupLabel,
  getUtcTimestamp,
  isValidIanaTimeZone,
} from './timezone-engine';
import type {
  RotationCadence,
  RotationPlan,
  ScheduleMode,
  SharePayload,
  SlotEvaluation,
  TimezoneGroup,
  VoteChoice,
  ZoneWeight,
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

export function isRotationMode(mode: ScheduleMode): boolean {
  return mode === 'rotate-2' || mode === 'rotate-3' || mode === 'rotate-4';
}

export function formatChatInvite(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean,
  cadence: RotationCadence = 'weekly'
): string {
  const title = hangoutTitle.trim() || 'Squad Hangout';
  const dur = formatDurationHuman(activeSlot.durationMinutes);

  if (!isRotationMode(mode) || !rotation) {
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

  const cadenceTag = cadence === 'biweekly' ? 'Bi-Weekly' : 'Weekly';
  const lines = [
    `**${title}** — ${rotation.cycleWeeks}-Slot ${cadenceTag} Rotation (${dur} · Min Fairness ${rotation.minGroupCycleAverage}/100)`,
  ];

  rotation.slots.forEach((slot, wIdx) => {
    lines.push('', `**Slot ${wIdx + 1}** (Avg ${slot.averageComfort}/100):`);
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

/**
 * Generates native Discord dynamic timestamps (<t:UNIX:F> and <t:UNIX:R>)
 * that Discord renders automatically in every user's own local timezone.
 */
export function formatDiscordTimestamps(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  cadence: RotationCadence = 'weekly'
): string {
  const title = hangoutTitle.trim() || 'Squad Hangout';
  const dur = formatDurationHuman(activeSlot.durationMinutes);
  const zonesLine = groups.map((g) => formatGroupLabel(g)).join(' · ');

  if (!isRotationMode(mode) || !rotation) {
    const startSec = Math.floor(
      getUtcTimestamp(dateStr, activeSlot.utcStartMinute) / 1000
    );
    const endSec = startSec + activeSlot.durationMinutes * 60;
    return [
      `**${title}** (${dur} · Fairness ${activeSlot.fairnessScore}/100)`,
      `<t:${startSec}:F> – <t:${endSec}:t> (<t:${startSec}:R>)`,
      `Zones: ${zonesLine}`,
    ].join('\n');
  }

  const weekStepDays = cadence === 'biweekly' ? 14 : 7;
  const cadenceTag = cadence === 'biweekly' ? 'Bi-Weekly' : 'Weekly';
  const lines = [
    `**${title}** — ${rotation.cycleWeeks}-Slot ${cadenceTag} Rotation (${dur} · Min Fairness ${rotation.minGroupCycleAverage}/100)`,
  ];

  rotation.slots.forEach((slot, wIdx) => {
    const startMs =
      getUtcTimestamp(dateStr, slot.utcStartMinute) +
      wIdx * weekStepDays * 86_400_000;
    const startSec = Math.floor(startMs / 1000);
    lines.push(`• **Slot ${wIdx + 1}:** <t:${startSec}:F> (<t:${startSec}:R>)`);
  });

  lines.push(`Zones: ${zonesLine}`);
  return lines.join('\n');
}

export function formatMarkdownSchedule(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean
): string {
  const title = hangoutTitle.trim() || 'Squad Hangout';
  const dur = formatDurationHuman(activeSlot.durationMinutes);

  if (!isRotationMode(mode) || !rotation) {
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

function toIsoUtcStamp(ms: number): string {
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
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
 * Supports Single hangouts and 2/3/4-week rotations with Weekly or Bi-Weekly cadence.
 */
export function generateIcsCalendar(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean,
  cadence: RotationCadence = 'weekly'
): string {
  const stripBreaks = (s: string) => s.replace(/[\r\n]+/g, ' ').trim();
  const title = (stripBreaks(hangoutTitle) || 'Squad Hangout').slice(0, 100);
  const nowStamp = toIcsUtcStamp(Date.now());
  const isRotating = isRotationMode(mode) && rotation !== null;
  const slotsToExport = isRotating ? rotation.slots : [activeSlot];
  const weekStepDays = cadence === 'biweekly' ? 14 : 7;
  const rruleInterval = slotsToExport.length * (cadence === 'biweekly' ? 2 : 1);

  const events = slotsToExport.map((slot, weekIdx) => {
    const weekOffsetMs = weekIdx * weekStepDays * 86_400_000;
    const startMs = getUtcTimestamp(dateStr, slot.utcStartMinute) + weekOffsetMs;
    const endMs = startMs + slot.durationMinutes * 60_000;

    const summary = isRotating
      ? `${title} (Rotation ${weekIdx + 1}/${slotsToExport.length})`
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
      ...(isRotating ? [`RRULE:FREQ=WEEKLY;INTERVAL=${rruleInterval}`] : []),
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

/**
 * Builds a 1-click Google Calendar event template deep link.
 */
export function buildGoogleCalendarUrl(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean,
  cadence: RotationCadence = 'weekly'
): string {
  const targetSlot = isRotationMode(mode) && rotation?.slots[0] ? rotation.slots[0] : activeSlot;
  const startMs = getUtcTimestamp(dateStr, targetSlot.utcStartMinute);
  const endMs = startMs + targetSlot.durationMinutes * 60_000;
  const title = (hangoutTitle.trim() || 'Squad Hangout').slice(0, 100);
  const details = formatChatInvite(
    title,
    dateStr,
    groups,
    mode,
    activeSlot,
    rotation,
    use24h,
    cadence
  ).replace(/\*\*/g, '');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${toIcsUtcStamp(startMs)}/${toIcsUtcStamp(endMs)}`,
    details,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/**
 * Builds a 1-click Outlook Web calendar compose deep link.
 */
export function buildOutlookCalendarUrl(
  hangoutTitle: string,
  dateStr: string,
  groups: TimezoneGroup[],
  mode: ScheduleMode,
  activeSlot: SlotEvaluation,
  rotation: RotationPlan | null,
  use24h: boolean,
  cadence: RotationCadence = 'weekly'
): string {
  const targetSlot = isRotationMode(mode) && rotation?.slots[0] ? rotation.slots[0] : activeSlot;
  const startMs = getUtcTimestamp(dateStr, targetSlot.utcStartMinute);
  const endMs = startMs + targetSlot.durationMinutes * 60_000;
  const title = (hangoutTitle.trim() || 'Squad Hangout').slice(0, 100);
  const body = formatChatInvite(
    title,
    dateStr,
    groups,
    mode,
    activeSlot,
    rotation,
    use24h,
    cadence
  ).replace(/\*\*/g, '');

  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: title,
    startdt: toIsoUtcStamp(startMs),
    enddt: toIsoUtcStamp(endMs),
    body,
  });

  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}

function sanitizeLabel(input: unknown, fallback: string, maxLen: number): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

const MAX_SHARE_HASH_LENGTH = 8192;
const SHARE_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_DURATIONS = [30, 60, 120, 180];
const ALLOWED_MODES: ScheduleMode[] = ['single', 'rotate-2', 'rotate-3', 'rotate-4', 'poll'];
const ALLOWED_WEIGHTS: ZoneWeight[] = ['must', 'core', 'optional'];
const ALLOWED_VOTES: VoteChoice[] = ['yes', 'stretch', 'no'];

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
        const w =
          typeof p.w === 'string' && ALLOWED_WEIGHTS.includes(p.w as ZoneWeight)
            ? (p.w as ZoneWeight)
            : undefined;

        return {
          c: sanitizeLabel(p.c, tz.split('/').pop()?.replace(/_/g, ' ') || 'UTC', 48),
          t: tz,
          fs,
          fe,
          ...(w ? { w } : {}),
          ...(p.g === true ? { g: true } : {}),
        };
      });

    if (validatedPlaces.length === 0) {
      return null;
    }

    const customRotationMinutes = Array.isArray(parsed.customRotationMinutes)
      ? parsed.customRotationMinutes
          .slice(0, 4)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          .map((n) => ((Math.round(n / 30) * 30) % 1440 + 1440) % 1440)
      : undefined;

    const pollCandidates = Array.isArray(parsed.pollCandidates)
      ? parsed.pollCandidates
          .slice(0, 4)
          .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
          .map((n) => ((Math.round(n / 30) * 30) % 1440 + 1440) % 1440)
      : undefined;

    const pollVoters = Array.isArray(parsed.pollVoters)
      ? parsed.pollVoters
          .slice(0, 20)
          .filter((v): v is { l: string; v: Record<string, VoteChoice> } => Boolean(v && typeof v === 'object'))
          .map((voter, idx) => {
            const cleanVotes: Record<string, VoteChoice> = {};
            if (voter.v && typeof voter.v === 'object') {
              for (const [k, choice] of Object.entries(voter.v)) {
                if (/^\d{1,4}$/.test(k) && ALLOWED_VOTES.includes(choice)) {
                  cleanVotes[k] = choice;
                }
              }
            }
            return {
              l: sanitizeLabel(voter.l, `Friend ${idx + 1}`, 32),
              v: cleanVotes,
            };
          })
      : undefined;

    return {
      title: sanitizeLabel(parsed.title, 'Squad Hangout', 80),
      date: typeof parsed.date === 'string' && SHARE_DATE_RE.test(parsed.date) ? parsed.date : '',
      utcMinute:
        typeof parsed.utcMinute === 'number' && Number.isFinite(parsed.utcMinute)
          ? ((Math.round(parsed.utcMinute / 30) * 30) % 1440 + 1440) % 1440
          : 240,
      duration:
        typeof parsed.duration === 'number' && ALLOWED_DURATIONS.includes(parsed.duration)
          ? parsed.duration
          : 60,
      vibe:
        parsed.vibe === 'auto'
          ? 'auto'
          : parsed.vibe === 'weekdays' || (parsed.vibe as string) === 'weeknight'
          ? 'weekdays'
          : 'weekends',
      mode:
        typeof parsed.mode === 'string' && ALLOWED_MODES.includes(parsed.mode as ScheduleMode)
          ? (parsed.mode as ScheduleMode)
          : 'single',
      cadence: parsed.cadence === 'biweekly' ? 'biweekly' : 'weekly',
      ...(customRotationMinutes && customRotationMinutes.length > 0
        ? { customRotationMinutes }
        : {}),
      ...(pollCandidates && pollCandidates.length > 0 ? { pollCandidates } : {}),
      ...(pollVoters && pollVoters.length > 0 ? { pollVoters } : {}),
      places: validatedPlaces,
    };
  } catch {
    return null;
  }
}
