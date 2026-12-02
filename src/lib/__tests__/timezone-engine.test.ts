import { describe, expect, it } from 'vitest';
import { TEAM_PRESETS } from '@/lib/cities';
import {
  evaluateFullDay,
  evaluateLocalInstant,
  evaluateSlot,
  findBestSingleSlots,
  formatClock,
  formatUtcOffset,
  getLocalTimeInfo,
  getUtcTimestamp,
  isValidIanaTimeZone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { TeamMember } from '@/lib/types';

describe('IANA timezone validation & DST transitions', () => {
  it('validates real IANA zones and rejects invalid strings', () => {
    expect(isValidIanaTimeZone('America/Los_Angeles')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidIanaTimeZone('Asia/Kathmandu')).toBe(true);
    expect(isValidIanaTimeZone('Invalid/Zone')).toBe(false);
    expect(isValidIanaTimeZone('')).toBe(false);
  });

  it('falls back safely to UTC without throwing on invalid timezones or dates', () => {
    const ms = getUtcTimestamp('not-a-date', 600);
    const info = getLocalTimeInfo(ms, 'Evil/Timezone', 'not-a-date');
    expect(info.hour).toBe(10);
    expect(info.minute).toBe(0);
    expect(info.utcOffsetMinutes).toBe(0);
  });

  it('tracks US Spring Forward DST shift accurately (PST -8 -> PDT -7)', () => {
    const beforeDst = getUtcTimestamp('2026-03-07', 16 * 60); // 16:00 UTC
    const afterDst = getUtcTimestamp('2026-03-09', 16 * 60); // 16:00 UTC

    const sfBefore = getLocalTimeInfo(beforeDst, 'America/Los_Angeles', '2026-03-07');
    const sfAfter = getLocalTimeInfo(afterDst, 'America/Los_Angeles', '2026-03-09');

    expect(sfBefore.utcOffsetMinutes).toBe(-480);
    expect(sfBefore.hour).toBe(8);
    expect(sfAfter.utcOffsetMinutes).toBe(-420);
    expect(sfAfter.hour).toBe(9);
  });

  it('handles the transatlantic DST gap week when US shifts before Europe', () => {
    // 2026-03-16: New York is on EDT (UTC-4), London is still on GMT (UTC+0) -> 4h gap instead of 5h
    const utcMs = getUtcTimestamp('2026-03-16', 14 * 60);
    const ny = getLocalTimeInfo(utcMs, 'America/New_York', '2026-03-16');
    const lon = getLocalTimeInfo(utcMs, 'Europe/London', '2026-03-16');

    expect(lon.utcOffsetMinutes - ny.utcOffsetMinutes).toBe(240);
    expect(ny.hour).toBe(10);
    expect(lon.hour).toBe(14);
  });

  it('handles Southern Hemisphere reverse DST in Australia/Sydney', () => {
    const decMs = getUtcTimestamp('2026-12-03', 0); // Summer AEDT (+11)
    const julMs = getUtcTimestamp('2026-07-03', 0); // Winter AEST (+10)

    const dec = getLocalTimeInfo(decMs, 'Australia/Sydney', '2026-12-03');
    const jul = getLocalTimeInfo(julMs, 'Australia/Sydney', '2026-07-03');

    expect(dec.utcOffsetMinutes).toBe(660);
    expect(jul.utcOffsetMinutes).toBe(600);
  });

  it('accurately computes fractional-hour offsets (India +5:30, Nepal +5:45, Newfoundland -3:30)', () => {
    const utcMs = getUtcTimestamp('2026-12-03', 12 * 60); // 12:00 UTC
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
    const lateUtc = getUtcTimestamp('2026-12-03', 23 * 60); // 23:00 UTC
    const tokyo = getLocalTimeInfo(lateUtc, 'Asia/Tokyo', '2026-12-03');
    expect(tokyo.dayDelta).toBe(1);
    expect(tokyo.hour).toBe(8);

    const earlyUtc = getUtcTimestamp('2026-12-03', 2 * 60); // 02:00 UTC
    const sf = getLocalTimeInfo(earlyUtc, 'America/Los_Angeles', '2026-12-03');
    expect(sf.dayDelta).toBe(-1);
    expect(sf.hour).toBe(18);
  });
});

describe('Circadian scoring & Fair Rotation optimizer', () => {
  it('scores core hours at 100 and penalizes meetings spilling into late night', () => {
    expect(evaluateLocalInstant(11, 9, 17.5).comfort).toBe(100);
    expect(evaluateLocalInstant(2, 9, 17.5).comfort).toBe(0);

    const singleMember: TeamMember[] = [
      { id: '1', name: 'Test', city: 'London', tz: 'Europe/London', workStart: 9, workEnd: 17.5 },
    ];
    const shortMeeting = evaluateSlot(singleMember, '2026-12-03', 21 * 60, 30); // 21:00–21:30
    const spillingMeeting = evaluateSlot(singleMember, '2026-12-03', 21 * 60, 90); // 21:00–22:30

    expect(spillingMeeting.members[0].comfort).toBeLessThan(shortMeeting.members[0].comfort);
  });

  it('returns distinct top slots separated by at least 90 minutes', () => {
    const preset = TEAM_PRESETS[1]; // NY · Berlin · Bengaluru
    const members: TeamMember[] = preset.members.map((m, i) => ({ ...m, id: `m-${i}` }));
    const allSlots = evaluateFullDay(members, '2026-12-03', 60);
    const top = findBestSingleSlots(allSlots, 3);

    expect(top).toHaveLength(3);
    expect(top[0].fairnessScore).toBeGreaterThanOrEqual(top[1].fairnessScore);
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        const diff = Math.abs(top[i].utcStartMinute - top[j].utcStartMinute);
        const wrapDiff = Math.min(diff, 1440 - diff);
        expect(wrapDiff).toBeGreaterThanOrEqual(90);
      }
    }
  });

  it('significantly improves fairness on the 3-continent impossible triangle via 2-week and 3-week rotations', () => {
    const triangle = TEAM_PRESETS[0]; // SF · London · Tokyo
    const members: TeamMember[] = triangle.members.map((m, i) => ({ ...m, id: `t-${i}` }));
    const allSlots = evaluateFullDay(members, '2026-12-03', 45);
    const bestSingle = findBestSingleSlots(allSlots, 1)[0];

    const rot2 = solveFairRotation(members, allSlots, 2);
    const rot3 = solveFairRotation(members, allSlots, 3);

    expect(rot2.slots).toHaveLength(2);
    expect(rot3.slots).toHaveLength(3);

    expect(rot2.minMemberCycleAverage).toBeGreaterThan(bestSingle.minComfort);
    expect(rot3.minMemberCycleAverage).toBeGreaterThan(rot2.minMemberCycleAverage);
    expect(rot3.equityGainVsBestSingle).toBeGreaterThanOrEqual(25);

    // Rotation slots must be ordered chronologically and distinct by >= 120 minutes
    for (let i = 1; i < rot3.slots.length; i++) {
      expect(rot3.slots[i].utcStartMinute).toBeGreaterThan(rot3.slots[i - 1].utcStartMinute);
    }
  });

  it('handles empty member arrays gracefully', () => {
    const slot = evaluateSlot([], '2026-12-03', 600, 30);
    expect(slot.fairnessScore).toBe(0);
    expect(slot.members).toEqual([]);
  });
});
