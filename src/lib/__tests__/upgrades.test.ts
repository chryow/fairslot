import { describe, expect, it } from 'vitest';
import { parseFairSlotCommand } from '@/lib/command-parser';
import { formatDiscordTimestamps } from '@/lib/exports';
import {
  generatePollId,
  isValidPollId,
  loadLivePoll,
  saveLivePoll,
} from '@/lib/poll-store';
import {
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  groupPlacesByTimezone,
  resolveLocalFreeWindow,
} from '@/lib/timezone-engine';
import type { LivePollRecord, PlaceEntry } from '@/lib/types';

describe('Cross-dateline Auto (Local Day) mode', () => {
  it('resolves Sat/Sun to weekend hours and Mon–Fri to weekday hours per local timezone', () => {
    expect(resolveLocalFreeWindow('Sat', true, 18, 23.5)).toEqual({ start: 10, end: 23 });
    expect(resolveLocalFreeWindow('Sun', true, 18, 23.5)).toEqual({ start: 10, end: 23 });
    expect(resolveLocalFreeWindow('Fri', true, 10, 23)).toEqual({ start: 18, end: 23.5 });
    expect(resolveLocalFreeWindow('Fri', false, 10, 23)).toEqual({ start: 10, end: 23 });
  });

  it('scores Pasadena Friday night + Tangerang Saturday morning as a 100/100 Golden Hangout in Auto mode', () => {
    const places: PlaceEntry[] = [
      { id: '1', city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
      { id: '2', city: 'Negeri Sembilan', tz: 'Asia/Kuala_Lumpur', freeStart: 10, freeEnd: 23 },
      { id: '3', city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
    ];
    // 2026-12-05 is Saturday UTC; 03:00 UTC is Fri 7:00 PM PST (Pasadena weekday evening!)
    // and Sat 10:00 AM WIB (Tangerang weekend!) + Sat 11:00 AM MYT (Negeri Sembilan weekend!)
    const groups = groupPlacesByTimezone(places, '2026-12-05');
    const slot = evaluateSlot(groups, '2026-12-05', 3 * 60, 60, [], true);

    expect(slot.groups[0].start.weekday).toBe('Sat');
    expect(slot.groups[2].start.weekday).toBe('Fri');
    expect(slot.fairnessScore).toBe(100);
    expect(slot.verdict).toBe('Golden Hangout');

    // Verify /fairslot command parses auto mode cleanly
    const parsed = parseFairSlotCommand('/fairslot Tangerang Pasadena 1h auto');
    expect(parsed.vibe).toBe('auto');
  });
});

describe('Native Discord dynamic timestamps (<t:UNIX:F>)', () => {
  it('formats single and rotating schedules with valid Discord unix timestamp tags', () => {
    const places: PlaceEntry[] = [
      { id: '1', city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
      { id: '2', city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
    ];
    const groups = groupPlacesByTimezone(places, '2026-12-05');
    const allSlots = evaluateFullDay(groups, '2026-12-05', 60);
    const best = findBestSingleSlots(allSlots, 1)[0];

    const out = formatDiscordTimestamps('Squad Hangout', '2026-12-05', groups, 'single', best, null);
    expect(out).toMatch(/<t:\d+:F> – <t:\d+:t> \(<t:\d+:R>\)/);
    expect(out).toContain('Zones: Tangerang · Pasadena, CA');
  });
});

describe('Live Poll TTL store (memory fallback)', () => {
  it('generates valid base64url poll IDs and persists/loads poll records', async () => {
    const id = generatePollId();
    expect(isValidPollId(id)).toBe(true);
    expect(isValidPollId('../etc/passwd')).toBe(false);

    const record: LivePollRecord = {
      id,
      createdAt: Date.now(),
      title: 'Friday Night Game',
      date: '2026-12-05',
      duration: 120,
      vibe: 'auto',
      candidates: [180, 240],
      places: [
        { id: '1', city: 'Tangerang', tz: 'Asia/Jakarta', freeStart: 10, freeEnd: 23 },
        { id: '2', city: 'Pasadena, CA', tz: 'America/Los_Angeles', freeStart: 10, freeEnd: 23 },
      ],
      voters: [{ id: 'v1', label: 'Tangerang', votes: { 180: 'yes', 240: 'stretch' } }],
    };

    const saved = await saveLivePoll(record);
    expect(saved.storage).toBe('memory');

    const loaded = await loadLivePoll(id);
    expect(loaded.record).toEqual(record);
  });
});
