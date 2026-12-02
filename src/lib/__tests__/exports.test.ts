import { describe, expect, it } from 'vitest';
import { TEAM_PRESETS } from '@/lib/cities';
import {
  decodeShareState,
  encodeShareState,
  formatMarkdownSchedule,
  formatSlackInvite,
  generateIcsCalendar,
} from '@/lib/exports';
import {
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { TeamMember } from '@/lib/types';

const sampleMembers: TeamMember[] = TEAM_PRESETS[0].members.map((m, i) => ({
  ...m,
  id: `m-${i + 1}`,
}));

describe('RFC 5545 .ics export & injection protection', () => {
  it('generates valid single-event ICS with CRLF line endings and exact UTC duration', () => {
    const slot = evaluateSlot(sampleMembers, '2026-12-03', 14 * 60 + 30, 45);
    const ics = generateIcsCalendar(
      'Global Product Sync',
      '2026-12-03',
      sampleMembers,
      'single',
      slot,
      null,
      true
    );

    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.trimEnd().endsWith('END:VCALENDAR')).toBe(true);
    expect(ics).toContain('DTSTART:20261203T143000Z\r\n');
    expect(ics).toContain('DTEND:20261203T151500Z\r\n');
    expect(ics).not.toContain('RRULE:');
  });

  it('generates staggered recurring VEVENTs for 3-week Fair Rotation', () => {
    const allSlots = evaluateFullDay(sampleMembers, '2026-12-03', 45);
    const best = findBestSingleSlots(allSlots, 1)[0];
    const rot3 = solveFairRotation(sampleMembers, allSlots, 3);

    const ics = generateIcsCalendar(
      'Global Product Sync',
      '2026-12-03',
      sampleMembers,
      'rotate-3',
      best,
      rot3,
      false
    );

    const vevents = ics.split('\r\n').filter((line) => line === 'BEGIN:VEVENT');
    const rrules = ics.split('\r\n').filter((line) => line === 'RRULE:FREQ=WEEKLY;INTERVAL=3');
    expect(vevents).toHaveLength(3);
    expect(rrules).toHaveLength(3);
    expect(ics).toContain('(Rotation Week 1/3)');
    expect(ics).toContain('(Rotation Week 2/3)');
    expect(ics).toContain('(Rotation Week 3/3)');
  });

  it('prevents CRLF and VEVENT property injection via untrusted titles and member names', () => {
    const hostileMembers: TeamMember[] = [
      {
        id: '1',
        name: 'Alice\r\nBEGIN:VEVENT\r\nSUMMARY:Injected',
        city: 'London;UK,GB\\test',
        tz: 'Europe/London',
        workStart: 9,
        workEnd: 17,
      },
    ];
    const slot = evaluateSlot(hostileMembers, '2026-12-03', 600, 30);
    const ics = generateIcsCalendar(
      'Sync\r\nSUMMARY:Hijacked\x00',
      '2026-12-03',
      hostileMembers,
      'single',
      slot,
      null,
      true
    );

    const lines = ics.split('\r\n');
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(1);
    expect(lines.filter((l) => l.startsWith('SUMMARY:'))).toHaveLength(1);
    expect(lines.some((l) => l === 'SUMMARY:Hijacked')).toBe(false);
    expect(ics).toContain('London\\;UK\\,GB\\\\test');
  });
});

describe('Zero-database URL hash encoding & security validation', () => {
  it('round-trips valid share payloads accurately', () => {
    const payload = {
      title: 'Architecture Review',
      date: '2026-12-10',
      utcMinute: 900,
      duration: 60,
      mode: 'rotate-2' as const,
      members: [
        { n: 'Elena', c: 'New York', t: 'America/New_York', ws: 9, we: 17.5 },
        { n: 'Priya', c: 'Bengaluru', t: 'Asia/Kolkata', ws: 10, we: 18.5 },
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

  it('sanitizes invalid timezones, invalid dates, and out-of-range work hours in untrusted hashes', () => {
    const hostile = encodeShareState({
      title: '  \x07Demo\nTitle  ',
      date: '2026/12/03',
      utcMinute: 733,
      duration: 999,
      mode: 'single',
      members: [
        { n: 'A'.repeat(100), c: 'City', t: 'Not/A_Real_Zone', ws: 99, we: -10 },
      ],
    });

    const decoded = decodeShareState(hostile);
    expect(decoded).not.toBeNull();
    expect(decoded!.title).toBe('DemoTitle');
    expect(decoded!.date).toBe('');
    expect(decoded!.duration).toBe(45);
    expect(decoded!.utcMinute % 30).toBe(0);
    expect(decoded!.members[0].t).toBe('UTC');
    expect(decoded!.members[0].n.length).toBeLessThanOrEqual(40);
    expect(decoded!.members[0].ws).toBeLessThan(decoded!.members[0].we);
  });
});

describe('Slack and Markdown formatting', () => {
  it('formats Markdown table with cycle averages in rotation mode', () => {
    const allSlots = evaluateFullDay(sampleMembers, '2026-12-03', 45);
    const best = findBestSingleSlots(allSlots, 1)[0];
    const rot2 = solveFairRotation(sampleMembers, allSlots, 2);

    const md = formatMarkdownSchedule(
      'Global Product Sync',
      '2026-12-03',
      sampleMembers,
      'rotate-2',
      best,
      rot2,
      true
    );

    expect(md).toContain('### Global Product Sync — 2-Week Fair Rotation');
    expect(md).toContain('| Person | City | Week 1 | Week 2 | Cycle Avg |');
    expect(md).toContain('| Maya | San Francisco |');
    expect(md).toContain('| Kenji | Tokyo |');

    const slack = formatSlackInvite(
      'Global Product Sync',
      '2026-12-03',
      sampleMembers,
      'single',
      best,
      null,
      false
    );
    expect(slack).toContain('*Global Product Sync*');
    expect(slack).toContain('Maya (San Francisco)');
  });
});
