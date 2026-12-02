import { describe, expect, it } from 'vitest';
import { SQUAD_PRESETS, VIBE_WINDOWS } from '@/lib/cities';
import {
  evaluateFullDay,
  evaluateLocalInstant,
  evaluateSlot,
  findBestSingleSlots,
  formatClock,
  formatGroupLabel,
  formatUtcOffset,
  getLocalTimeInfo,
  getUtcTimestamp,
  groupPlacesByTimezone,
  isValidIanaTimeZone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { PlaceEntry, TimezoneGroup } from '@/lib/types';

describe('IANA timezone validation, DST transitions & offset grouping', () => {
  it('validates real IANA zones and rejects invalid strings', () => {
    expect(isValidIanaTimeZone('Asia/Jakarta')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Kuala_Lumpur')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Ho_Chi_Minh')).toBe(true);
    expect(isValidIanaTimeZone('America/Los_Angeles')).toBe(true);
    expect(isValidIanaTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimeZone('')).toBe(false);
  });

  it('collapses 6 friend places across Tangerang, Bandung, Ho Chi Minh, Negeri Sembilan, Taipei, and Pasadena into 3 compact timezone groups', () => {
    const preset = SQUAD_PRESETS[0];
    const win = VIBE_WINDOWS[preset.vibe];
    const places: PlaceEntry[] = preset.places.map((p, i) => ({
      id: `p-${i}`,
      city: p.city,
      tz: p.tz,
      freeStart: win.start,
      freeEnd: win.end,
    }));

    const groups = groupPlacesByTimezone(places, '2026-12-05');
    expect(groups).toHaveLength(3);

    // UTC+7: Tangerang + Bandung + Ho Chi Minh
    expect(groups[0].primaryCity).toBe('Tangerang');
    expect(groups[0].extraCities).toEqual(['Bandung', 'Ho Chi Minh']);
    expect(groups[0].utcOffsetMinutes).toBe(420);
    expect(formatGroupLabel(groups[0])).toBe('Tangerang +2');

    // UTC+8: Negeri Sembilan + Taipei
    expect(groups[1].primaryCity).toBe('Negeri Sembilan');
    expect(groups[1].extraCities).toEqual(['Taipei']);
    expect(groups[1].utcOffsetMinutes).toBe(480);
    expect(formatGroupLabel(groups[1])).toBe('Negeri Sembilan +1');

    // UTC-8: Pasadena, CA
    expect(groups[2].primaryCity).toBe('Pasadena, CA');
    expect(groups[2].extraCities).toEqual([]);
    expect(groups[2].utcOffsetMinutes).toBe(-480);
    expect(formatGroupLabel(groups[2])).toBe('Pasadena, CA');
  });

  it('falls back safely to UTC without throwing on invalid timezones or dates', () => {
    const ms = getUtcTimestamp('not-a-date', 600);
    const info = getLocalTimeInfo(ms, 'Evil/Timezone', 'not-a-date');
    expect(info.hour).toBe(10);
    expect(info.minute).toBe(0);
    expect(info.utcOffsetMinutes).toBe(0);
  });

  it('tracks US Spring Forward DST shift accurately for Pasadena, CA (PST -8 -> PDT -7)', () => {
    const beforeDst = getUtcTimestamp('2026-03-07', 16 * 60);
    const afterDst = getUtcTimestamp('2026-03-09', 16 * 60);

    const before = getLocalTimeInfo(beforeDst, 'America/Los_Angeles', '2026-03-07');
    const after = getLocalTimeInfo(afterDst, 'America/Los_Angeles', '2026-03-09');

    expect(before.utcOffsetMinutes).toBe(-480);
    expect(before.hour).toBe(8);
    expect(after.utcOffsetMinutes).toBe(-420);
    expect(after.hour).toBe(9);
  });

  it('handles the transatlantic DST gap week when US shifts before Europe', () => {
    const utcMs = getUtcTimestamp('2026-03-16', 14 * 60);
    const ny = getLocalTimeInfo(utcMs, 'America/New_York', '2026-03-16');
    const lon = getLocalTimeInfo(utcMs, 'Europe/London', '2026-03-16');

    expect(lon.utcOffsetMinutes - ny.utcOffsetMinutes).toBe(240);
    expect(ny.hour).toBe(10);
    expect(lon.hour).toBe(14);
  });

  it('handles Southern Hemisphere reverse DST in Australia/Sydney', () => {
    const decMs = getUtcTimestamp('2026-12-03', 0);
    const julMs = getUtcTimestamp('2026-07-03', 0);

    expect(getLocalTimeInfo(decMs, 'Australia/Sydney', '2026-12-03').utcOffsetMinutes).toBe(660);
    expect(getLocalTimeInfo(julMs, 'Australia/Sydney', '2026-07-03').utcOffsetMinutes).toBe(600);
  });

  it('accurately computes fractional-hour offsets (India +5:30, Nepal +5:45, Newfoundland -3:30)', () => {
    const utcMs = getUtcTimestamp('2026-12-03', 12 * 60);
    const india = getLocalTimeInfo(utcMs, 'Asia/Kolkata', '2026-12-03');
    const nepal = getLocalTimeInfo(utcMs, 'Asia/Kathmandu', '2026-12-03');
    const stJohns = getLocalTimeInfo(utcMs, 'America/St_Johns', '2026-12-03');

    expect(india.utcOffsetMinutes).toBe(330);
    expect(formatClock(india.hour, india.minute, true)).toBe('17:30');
    expect(formatUtcOffset(india.utcOffsetMinutes)).toBe('UTC+5:30');

    expect(nepal.utcOffsetMinutes).toBe(345);
    expect(formatClock(nepal.hour, nepal.minute, true)).toBe('17:45');

    expect(stJohns.utcOffsetMinutes).toBe(-210);
    expect(formatClock(stJohns.hour, stJohns.minute, true)).toBe('08:30');
  });

  it('computes +1d and -1d day deltas across UTC midnight boundaries', () => {
    const lateUtc = getUtcTimestamp('2026-12-03', 23 * 60);
    const tokyo = getLocalTimeInfo(lateUtc, 'Asia/Tokyo', '2026-12-03');
    expect(tokyo.dayDelta).toBe(1);
    expect(tokyo.hour).toBe(8);

    const earlyUtc = getUtcTimestamp('2026-12-03', 2 * 60);
    const pasadena = getLocalTimeInfo(earlyUtc, 'America/Los_Angeles', '2026-12-03');
    expect(pasadena.dayDelta).toBe(-1);
    expect(pasadena.hour).toBe(18);
  });
});

describe('Hangout comfort scoring & Fair Rotation optimizer', () => {
  it('finds a 100/100 Golden Hangout on weekends for My Squad (Tangerang/Negeri Sembilan/Pasadena)', () => {
    const preset = SQUAD_PRESETS[0];
    const win = VIBE_WINDOWS.weekends;
    const places: PlaceEntry[] = preset.places.map((p, i) => ({
      id: `p-${i}`,
      city: p.city,
      tz: p.tz,
      freeStart: win.start,
      freeEnd: win.end,
    }));
    const groups = groupPlacesByTimezone(places, '2026-12-05');
    const allSlots = evaluateFullDay(groups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];

    expect(best.fairnessScore).toBe(100);
    expect(best.verdict).toBe('Golden Hangout');
  });

  it('scores prime hangout hours at 100 and penalizes late-night spillover', () => {
    expect(evaluateLocalInstant(20, 10, 23).comfort).toBe(100);
    expect(evaluateLocalInstant(3, 10, 23).comfort).toBe(0);

    const singleGroup: TimezoneGroup[] = [
      {
        id: 'tz:0',
        primaryCity: 'London',
        extraCities: [],
        placeIds: ['1'],
        tz: 'Europe/London',
        utcOffsetMinutes: 0,
        freeStart: 10,
        freeEnd: 22,
        weight: 'core',
        noSleepGuardrail: false,
      },
    ];
    const shortCall = evaluateSlot(singleGroup, '2026-12-03', 21 * 60, 60);
    const lateSpill = evaluateSlot(singleGroup, '2026-12-03', 21 * 60, 180);

    expect(lateSpill.groups[0].comfort).toBeLessThan(shortCall.groups[0].comfort);
  });

  it('improves fairness on weeknight 3-continent triangle via 2-week and 3-week rotations', () => {
    const triangle = SQUAD_PRESETS[1]; // SF · London · Tokyo (weeknight 6p-11:30p)
    const win = VIBE_WINDOWS[triangle.vibe];
    const places: PlaceEntry[] = triangle.places.map((p, i) => ({
      id: `t-${i}`,
      city: p.city,
      tz: p.tz,
      freeStart: win.start,
      freeEnd: win.end,
    }));
    const groups = groupPlacesByTimezone(places, '2026-12-03');
    const allSlots = evaluateFullDay(groups, '2026-12-03', 60);
    const bestSingle = findBestSingleSlots(allSlots, 1)[0];

    const rot2 = solveFairRotation(groups, allSlots, 2);
    const rot3 = solveFairRotation(groups, allSlots, 3);

    expect(rot2.slots).toHaveLength(2);
    expect(rot3.slots).toHaveLength(3);
    expect(rot3.minGroupCycleAverage).toBeGreaterThan(bestSingle.minComfort);

    for (let i = 1; i < rot3.slots.length; i++) {
      expect(rot3.slots[i].utcStartMinute).toBeGreaterThan(rot3.slots[i - 1].utcStartMinute);
    }
  });

  it('handles empty group lists gracefully', () => {
    const slot = evaluateSlot([], '2026-12-03', 600, 60);
    expect(slot.fairnessScore).toBe(0);
    expect(slot.groups).toEqual([]);
  });
});
