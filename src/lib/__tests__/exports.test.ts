import { describe, expect, it } from 'vitest';
import { SQUAD_PRESETS, VIBE_WINDOWS } from '@/lib/cities';
import {
  decodeShareState,
  encodeShareState,
  formatChatInvite,
  formatMarkdownSchedule,
  generateIcsCalendar,
} from '@/lib/exports';
import {
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  groupPlacesByTimezone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { PlaceEntry, TimezoneGroup } from '@/lib/types';

const squadPlaces: PlaceEntry[] = SQUAD_PRESETS[0].places.map((p, i) => ({
  id: `p-${i + 1}`,
  city: p.city,
  tz: p.tz,
  freeStart: VIBE_WINDOWS.weekends.start,
  freeEnd: VIBE_WINDOWS.weekends.end,
}));
const squadGroups = groupPlacesByTimezone(squadPlaces, '2026-12-05');

describe('RFC 5545 .ics export & injection protection', () => {
  it('generates valid single-event ICS with CRLF line endings and exact UTC duration', () => {
    const slot = evaluateSlot(squadGroups, '2026-12-05', 4 * 60, 60);
    const ics = generateIcsCalendar(
      'Squad Hangout',
      '2026-12-05',
      squadGroups,
      'single',
      slot,
      null,
      true
    );

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).toContain('DTSTART:20261205T040000Z\r\n');
    expect(ics).toContain('DTEND:20261205T050000Z\r\n');
    expect(ics).not.toContain('RRULE:');
  });

  it('generates staggered recurring VEVENTs for 3-week Fair Rotation', () => {
    const allSlots = evaluateFullDay(squadGroups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];
    const rot3 = solveFairRotation(squadGroups, allSlots, 3);

    const ics = generateIcsCalendar(
      'Squad Hangout',
      '2026-12-05',
      squadGroups,
      'rotate-3',
      best,
      rot3,
      false
    );

    const vevents = ics.split('\r\n').filter((line) => line === 'BEGIN:VEVENT');
    const rrules = ics.split('\r\n').filter((line) => line === 'RRULE:FREQ=WEEKLY;INTERVAL=3');
    expect(vevents).toHaveLength(3);
    expect(rrules).toHaveLength(3);
    expect(ics).toContain('(Rotation 1/3)');
    expect(ics).toContain('(Rotation 2/3)');
    expect(ics).toContain('(Rotation 3/3)');
  });

  it('prevents CRLF and VEVENT property injection via untrusted titles and place names', () => {
    const hostileGroups: TimezoneGroup[] = [
      {
        id: 'tz:0',
        primaryCity: 'London\r\nBEGIN:VEVENT\r\nSUMMARY:Injected',
        extraCities: ['Dublin;IE,UK\\test'],
        placeIds: ['1', '2'],
        tz: 'Europe/London',
        utcOffsetMinutes: 0,
        freeStart: 10,
        freeEnd: 23,
        weight: 'core',
        noSleepGuardrail: false,
      },
    ];
    const slot = evaluateSlot(hostileGroups, '2026-12-05', 600, 60);
    const ics = generateIcsCalendar(
      'Hangout\r\nSUMMARY:Hijacked\x00',
      '2026-12-05',
      hostileGroups,
      'single',
      slot,
      null,
      true
    );

    const lines = ics.split('\r\n');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines.filter((l) => l.startsWith('SUMMARY:'))).toHaveLength(1);
    expect(lines.some((l) => l === 'SUMMARY:Hijacked')).toBe(false);
    expect(ics).toContain('Dublin\\;IE\\,UK\\\\test');
  });
});

describe('Zero-database URL hash encoding & security validation', () => {
  it('round-trips valid place-based share payloads accurately', () => {
    const payload = {
      title: 'Squad Hangout',
      date: '2026-12-05',
      utcMinute: 240,
      duration: 60,
      vibe: 'weekends' as const,
      mode: 'rotate-2' as const,
      cadence: 'weekly' as const,
      places: [
        { c: 'Tangerang', t: 'Asia/Jakarta', fs: 10, fe: 23 },
        { c: 'Pasadena, CA', t: 'America/Los_Angeles', fs: 10, fe: 23 },
      ],
    };

    const encoded = encodeShareState(payload);
    const decoded = decodeShareState(encoded);
    expect(decoded).toEqual(payload);
  });

  it('rejects oversized, empty, or corrupted hashes', () => {
    expect(decodeShareState('')).toBeNull();
    expect(decodeShareState('a'.repeat(5000))).toBeNull();
    expect(decodeShareState('%%%not-base64%%%')).toBeNull();
  });

  it('sanitizes invalid timezones, invalid dates, and out-of-range free hours in untrusted hashes', () => {
    const hostile = encodeShareState({
      title: '  \x07Chill\nCall  ',
      date: '2026/12/05',
      utcMinute: 733,
      duration: 999,
      vibe: 'weekends',
      mode: 'single',
      places: [
        { c: 'A'.repeat(100), t: 'Not/A_Real_Zone', fs: 99, fe: -10 },
      ],
    });

    const decoded = decodeShareState(hostile);
    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe('ChillCall');
    expect(decoded!.date).toBe('');
    expect(decoded!.duration).toBe(60);
    expect(decoded!.utcMinute % 30).toBe(0);
    expect(decoded!.places[0].t).toBe('UTC');
    expect(decoded!.places[0].c.length).toBeLessThanOrEqual(48);
    expect(decoded!.places[0].fs).toBeLessThan(decoded!.places[0].fe);
  });
});

describe('Compact Discord/WhatsApp & Markdown formatting', () => {
  it('groups shared timezones cleanly without spamming duplicate clock rows', () => {
    const allSlots = evaluateFullDay(squadGroups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];
    const rot2 = solveFairRotation(squadGroups, allSlots, 2);

    const chat = formatChatInvite(
      'Squad Hangout',
      '2026-12-05',
      squadGroups,
      'single',
      best,
      null,
      false
    );
    expect(chat).toContain('Tangerang (+2: Bandung, Ho Chi Minh)');
    expect(chat).toContain('Negeri Sembilan (+1: Taipei)');
    expect(chat).toContain('Pasadena, CA');

    const md = formatMarkdownSchedule(
      'Squad Hangout',
      '2026-12-05',
      squadGroups,
      'rotate-2',
      best,
      rot2,
      true
    );
    expect(md).toContain('| Place | Week 1 | Week 2 | Cycle Avg |');
    expect(md).toContain('| Tangerang +2 |');
    expect(md).toContain('| Negeri Sembilan +1 |');
    expect(md).toContain('| Pasadena, CA |');
  });
});
