import { describe, expect, it } from 'vitest';
import { parseFairSlotCommand } from '@/lib/command-parser';
import { parseIcsBusyIntervals } from '@/lib/ics-parser';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  decodeShareState,
  encodeShareState,
  generateIcsCalendar,
} from '@/lib/exports';
import {
  detectDstDrift,
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  groupPlacesByTimezone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { PlaceEntry, TimezoneGroup } from '@/lib/types';

describe('Phase 2: DST drift alerts, priority weights, guardrails & 4-week rotation', () => {
  it('detects upcoming Pasadena DST shift while Asia zones stay steady', () => {
    const places: PlaceEntry[] = [
      { id: '1', city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
      { id: '2', city: 'Negeri Sembilan', tz: 'Asia/Kuala_Lumpur', freeStart: 10, freeEnd: 23 },
      { id: '3', city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
    ];
    const groups = groupPlacesByTimezone(places, '2026-02-20');
    const alerts = detectDstDrift(groups, '2026-02-20', 40);

    expect(alerts).toHaveLength(1);
    expect(alerts[0].placeLabel).toBe('Pasadena, CA');
    expect(alerts[0].shiftDateStr).toBe('2026-03-08');
    expect(alerts[0].deltaMinutes).toBe(60);
  });

  it('honors optional zone weighting and hard sleep guardrails (no 1a–7a)', () => {
    const groups: TimezoneGroup[] = [
      {
        id: 'g-tng',
        primaryCity: 'Tangerang',
        extraCities: [],
        placeIds: ['1'],
        tz: 'Asia/Jakarta',
        utcOffsetMinutes: 420,
        freeStart: 10,
        freeEnd: 23,
        weight: 'must',
        noSleepGuardrail: true,
      },
      {
        id: 'g-opt',
        primaryCity: 'Pasadena, CA',
        extraCities: [],
        placeIds: ['2'],
        tz: 'America/Los_Angeles',
        utcOffsetMinutes: -480,
        freeStart: 10,
        freeEnd: 23,
        weight: 'optional',
        noSleepGuardrail: false,
      },
    ];

    // 20:00 UTC -> 03:00 AM WIB in Tangerang (violates 1a–7a guardrail)
    const sleepViolation = evaluateSlot(groups, '2026-12-05', 20 * 60, 60);
    expect(sleepViolation.guardrailViolations).toBe(1);
    expect(sleepViolation.groups[0].guardrailViolated).toBe(true);

    // Best single slot must avoid Tangerang's sleep guardrail
    const allSlots = evaluateFullDay(groups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];
    expect(best.guardrailViolations).toBe(0);

    // Optional zone asleep does not drag down required minComfort
    // 10:00 UTC -> 17:00 WIB (Tangerang = 100), 02:00 PST (Pasadena optional = 0)
    const optionalAsleep = evaluateSlot(groups, '2026-12-05', 10 * 60, 60);
    expect(optionalAsleep.minComfort).toBe(100);
  });

  it('solves 4-week Fair Rotation with 4 distinct chronologically ordered slots', () => {
    const places: PlaceEntry[] = [
      { id: '1', city: 'San Francisco', tz: 'America/Los_Angeles', freeStart: 18, freeEnd: 23.5 },
      { id: '2', city: 'London', tz: 'Europe/London', freeStart: 18, freeEnd: 23.5 },
      { id: '3', city: 'Tokyo', tz: 'Asia/Tokyo', freeStart: 18, freeEnd: 23.5 },
    ];
    const groups = groupPlacesByTimezone(places, '2026-12-05');
    const allSlots = evaluateFullDay(groups, '2026-12-05', 60);
    const rot4 = solveFairRotation(groups, allSlots, 4);

    expect(rot4.cycleWeeks).toBe(4);
    expect(rot4.slots).toHaveLength(4);
    for (let i = 1; i < rot4.slots.length; i++) {
      expect(rot4.slots[i].utcStartMinute).toBeGreaterThan(rot4.slots[i - 1].utcStartMinute);
    }
  });
});

describe('Phase 3: Local .ics busy parser & Google/Outlook deep links', () => {
  it('parses UTC and TZID busy blocks while ignoring transparent & full-day events', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'BEGIN:VEVENT',
      'DTSTART:20261205T040000Z',
      'DTEND:20261205T053000Z',
      'SUMMARY:Dentist',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART:20261205T080000Z',
      'DTEND:20261205T090000Z',
      'TRANSP:TRANSPARENT',
      'SUMMARY:Free reminder',
      'END:VEVENT',
      'BEGIN:VEVENT',
      'DTSTART:20261205',
      'DTEND:20261206',
      'SUMMARY:All-day Holiday',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n');

    const busy = parseIcsBusyIntervals(ics, '2026-12-05', 'g1', 'Asia/Jakarta');
    expect(busy).toHaveLength(1);
    expect(busy[0].summary).toBe('Dentist');

    // Verify busy conflict lowers slot comfort & increments busyConflicts
    const group: TimezoneGroup = {
      id: 'g1',
      primaryCity: 'Tangerang',
      extraCities: [],
      placeIds: ['1'],
      tz: 'Asia/Jakarta',
      utcOffsetMinutes: 420,
      freeStart: 10,
      freeEnd: 23,
      weight: 'core',
      noSleepGuardrail: false,
    };
    const conflicting = evaluateSlot([group], '2026-12-05', 4 * 60, 60, busy);
    expect(conflicting.busyConflicts).toBe(1);
    expect(conflicting.groups[0].hasBusyConflict).toBe(true);
    expect(conflicting.groups[0].label).toBe('Busy (.ics)');
  });

  it('builds valid Google Calendar, Outlook Web, and bi-weekly RRULE .ics exports', () => {
    const groups = groupPlacesByTimezone(
      [
        { id: '1', city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
        { id: '2', city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
      ],
      '2026-12-05'
    );
    const allSlots = evaluateFullDay(groups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];
    const rot2 = solveFairRotation(groups, allSlots, 2);

    const gcal = buildGoogleCalendarUrl('Squad Call', '2026-12-05', groups, 'single', best, null, false);
    expect(gcal).toContain('https://calendar.google.com/calendar/render?');
    expect(gcal).toContain('action=TEMPLATE');

    const outlook = buildOutlookCalendarUrl('Squad Call', '2026-12-05', groups, 'single', best, null, false);
    expect(outlook).toContain('https://outlook.live.com/calendar/0/deeplink/compose?');
    expect(outlook).toContain('subject=Squad+Call');

    // Bi-weekly 2-slot rotation -> RRULE:FREQ=WEEKLY;INTERVAL=4
    const ics = generateIcsCalendar('Squad Call', '2026-12-05', groups, 'rotate-2', best, rot2, true, 'biweekly');
    expect(ics).toContain('RRULE:FREQ=WEEKLY;INTERVAL=4');
  });
});

describe('Phase 4: /fairslot command parser & poll share-hash round-trip', () => {
  it('parses multi-word cities, typos, durations, vibes, and 4-week rotation from /fairslot syntax', () => {
    const parsed = parseFairSlotCommand(
      '/fairslot tangernag bandung hochiminh "Negeri Sembilan" taipei pasadena 2h weeknight rotate-4'
    );

    expect(parsed.places.map((p) => p.city)).toEqual([
      'Tangerang',
      'Bandung',
      'Ho Chi Minh',
      'Negeri Sembilan',
      'Taipei',
      'Pasadena, CA',
    ]);
    expect(parsed.durationMinutes).toBe(120);
    expect(parsed.vibe).toBe('weekdays');
    expect(parsed.mode).toBe('rotate-4');
    expect(parsed.unmatchedTokens).toEqual([]);
  });

  it('round-trips poll votes, cadence, weights, guardrails, and custom rotation pins in share hash', () => {
    const encoded = encodeShareState({
      title: 'Gaming Night',
      date: '2026-12-05',
      utcMinute: 240,
      duration: 120,
      vibe: 'weekdays',
      mode: 'poll',
      cadence: 'biweekly',
      customRotationMinutes: [180, 600],
      pollCandidates: [180, 240, 300],
      pollVoters: [
        { l: 'Tangerang', v: { '180': 'yes', '240': 'yes', '300': 'stretch' } },
        { l: 'Pasadena', v: { '180': 'stretch', '240': 'yes', '300': 'no' } },
      ],
      places: [
        { c: 'Tangerang', t: 'Asia/Jakarta', fs: 18, fe: 23.5, w: 'must', g: true },
        { c: 'Pasadena, CA', t: 'America/Los_Angeles', fs: 18, fe: 23.5, w: 'core' },
      ],
    });

    const decoded = decodeShareState(encoded);
    expect(decoded).not.toBeNull();
    expect(decoded!.vibe).toBe('weekdays');
    expect(decoded!.mode).toBe('poll');
    expect(decoded!.cadence).toBe('biweekly');
    expect(decoded!.customRotationMinutes).toEqual([180, 600]);
    expect(decoded!.pollVoters).toHaveLength(2);
    expect(decoded!.places[0].w).toBe('must');
    expect(decoded!.places[0].g).toBe(true);
  });
});
