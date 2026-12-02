import type {
  CircadianBand,
  LocalTimeInfo,
  MemberSlotEvaluation,
  RotationPlan,
  SlotEvaluation,
  TeamMember,
} from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that a string is a recognized IANA timezone identifier.
 */
export function isValidIanaTimeZone(tz: string): boolean {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) {
    return false;
  }
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/**
 * Parses YYYY-MM-DD + UTC minute offset [0..1439] into an epoch timestamp (ms).
 */
export function getUtcTimestamp(dateStr: string, utcMinutes: number): number {
  const safeDate = ISO_DATE_RE.test(dateStr) ? dateStr : '2026-12-01';
  const [y, m, d] = safeDate.split('-').map(Number);
  const year = Number.isFinite(y) && y >= 1970 && y <= 2100 ? y : 2026;
  const month = Number.isFinite(m) && m >= 1 && m <= 12 ? m : 12;
  const day = Number.isFinite(d) && d >= 1 && d <= 31 ? d : 1;
  const safeMinutes = Number.isFinite(utcMinutes) ? utcMinutes : 0;
  return Date.UTC(year, month - 1, day, 0, 0, 0) + safeMinutes * 60_000;
}

/**
 * Converts a UTC epoch timestamp into exact DST-accurate local calendar & clock parts
 * for any IANA timezone using native Intl.DateTimeFormat.
 */
export function getLocalTimeInfo(
  utcMs: number,
  tz: string,
  baseDateStr: string
): LocalTimeInfo {
  const safeTz = isValidIanaTimeZone(tz) ? tz : 'UTC';
  const safeBaseDate = ISO_DATE_RE.test(baseDateStr) ? baseDateStr : '2026-12-01';
  const date = new Date(utcMs);

  const partsFormatter = new Intl.DateTimeFormat('en-US', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = partsFormatter.formatToParts(date);
  const map: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }

  const year = Number(map.year);
  const month = Number(map.month);
  const day = Number(map.day);
  const hour = Number(map.hour) % 24;
  const minute = Number(map.minute);
  const weekday = map.weekday || '';

  // Compute exact UTC offset in minutes for this timestamp
  const asUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const utcOffsetMinutes = Math.round((asUtcMs - utcMs) / 60_000);

  // Day delta relative to the base UTC date (e.g. -1, 0, +1)
  const [baseY, baseM, baseD] = safeBaseDate.split('-').map(Number);
  const baseMidnight = Date.UTC(baseY, baseM - 1, baseD);
  const localMidnight = Date.UTC(year, month - 1, day);
  const dayDelta = Math.round((localMidnight - baseMidnight) / 86_400_000);

  // Extract concise timezone abbreviation (e.g. PST, GMT, JST, IST)
  let tzAbbr = formatUtcOffset(utcOffsetMinutes);
  try {
    const tzFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: safeTz,
      timeZoneName: 'short',
    });
    const tzPart = tzFormatter
      .formatToParts(date)
      .find((p) => p.type === 'timeZoneName')?.value;
    if (tzPart) {
      tzAbbr = tzPart;
    }
  } catch {
    // Fallback to UTC offset string
  }

  return {
    year,
    month,
    day,
    hour,
    minute,
    hourFloat: hour + minute / 60,
    weekday,
    tzAbbr,
    utcOffsetMinutes,
    dayDelta,
  };
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0 ? `UTC${sign}${hrs}` : `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}`;
}

export function formatClock(
  hour: number,
  minute: number,
  use24h: boolean
): string {
  const minStr = String(minute).padStart(2, '0');
  if (use24h) {
    return `${String(hour).padStart(2, '0')}:${minStr}`;
  }
  const period = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${minStr} ${period}`;
}

export function formatHourShort(hourFloat: number, use24h: boolean): string {
  const h = ((Math.floor(hourFloat) % 24) + 24) % 24;
  if (use24h) {
    return `${String(h).padStart(2, '0')}`;
  }
  if (h === 0) return '12a';
  if (h === 12) return '12p';
  return h < 12 ? `${h}a` : `${h - 12}p`;
}

/**
 * Evaluates circadian comfort (0..100) for a given local hour float against a person's work window.
 */
export function evaluateLocalInstant(
  hourFloat: number,
  workStart: number,
  workEnd: number
): { band: CircadianBand; comfort: number; label: string } {
  const h = ((hourFloat % 24) + 24) % 24;

  // Core working hours
  if (h >= workStart && h <= workEnd) {
    return { band: 'core', comfort: 100, label: 'Core hours' };
  }

  // Mild early stretch (up to 1.5h before workStart)
  if (h >= workStart - 1.5 && h < workStart) {
    const ratio = (h - (workStart - 1.5)) / 1.5;
    return {
      band: 'stretch-early',
      comfort: Math.round(68 + ratio * 22),
      label: 'Early start',
    };
  }

  // Mild late stretch (up to 1.5h after workEnd)
  if (h > workEnd && h <= workEnd + 1.5) {
    const ratio = 1 - (h - workEnd) / 1.5;
    return {
      band: 'stretch-late',
      comfort: Math.round(66 + ratio * 24),
      label: 'Late wrap',
    };
  }

  // Dawn / early morning (06:00 to stretch-early)
  if (h >= 6 && h < workStart - 1.5) {
    const span = Math.max(0.5, workStart - 1.5 - 6);
    const ratio = (h - 6) / span;
    return {
      band: 'early',
      comfort: Math.round(28 + ratio * 30),
      label: 'Early morning',
    };
  }

  // Evening / dinner hours (stretch-late to 22:00)
  if (h > workEnd + 1.5 && h <= 22) {
    const span = Math.max(0.5, 22 - (workEnd + 1.5));
    const ratio = 1 - (h - (workEnd + 1.5)) / span;
    return {
      band: 'evening',
      comfort: Math.round(24 + ratio * 34),
      label: 'Evening',
    };
  }

  // Night / sleeping hours
  if (h > 22 && h <= 23.25) {
    return { band: 'night', comfort: 12, label: 'Late night' };
  }
  return { band: 'night', comfort: 0, label: 'Asleep' };
}

/**
 * Scores a single meeting slot across all team members.
 * Evaluates start, midpoint, and end of the meeting so meetings spilling into late night are penalized accurately.
 */
export function evaluateSlot(
  members: TeamMember[],
  dateStr: string,
  utcStartMinute: number,
  durationMinutes: number
): SlotEvaluation {
  const startUtcMs = getUtcTimestamp(dateStr, utcStartMinute);
  const midUtcMs = startUtcMs + (durationMinutes / 2) * 60_000;
  const endUtcMs = startUtcMs + durationMinutes * 60_000;

  const evaluations: MemberSlotEvaluation[] = members.map((member) => {
    const start = getLocalTimeInfo(startUtcMs, member.tz, dateStr);
    const mid = getLocalTimeInfo(midUtcMs, member.tz, dateStr);
    const end = getLocalTimeInfo(endUtcMs, member.tz, dateStr);

    const sEval = evaluateLocalInstant(start.hourFloat, member.workStart, member.workEnd);
    const mEval = evaluateLocalInstant(mid.hourFloat, member.workStart, member.workEnd);
    const eEval = evaluateLocalInstant(
      Math.max(0, end.hourFloat - 0.01),
      member.workStart,
      member.workEnd
    );

    // Worst point dominates so spilling into sleep hurts the score, weighted slightly toward start
    const worst = [sEval, mEval, eEval].reduce((a, b) =>
      b.comfort < a.comfort ? b : a
    );
    const weightedComfort = Math.round(
      worst.comfort * 0.72 + ((sEval.comfort + mEval.comfort + eEval.comfort) / 3) * 0.28
    );

    return {
      memberId: member.id,
      start,
      end,
      band: worst.band,
      comfort: Math.max(0, Math.min(100, weightedComfort)),
      label: worst.label,
    };
  });

  if (evaluations.length === 0) {
    return {
      utcStartMinute,
      durationMinutes,
      members: [],
      teamAverage: 0,
      minComfort: 0,
      maxComfort: 0,
      fairnessScore: 0,
      verdict: 'Night Burden',
    };
  }

  const comforts = evaluations.map((e) => e.comfort);
  const teamAverage = Math.round(
    comforts.reduce((sum, c) => sum + c, 0) / comforts.length
  );
  const minComfort = Math.min(...comforts);
  const maxComfort = Math.max(...comforts);
  const spread = maxComfort - minComfort;

  // Fairness combines overall comfort, protects the most-burdened teammate, and penalizes lopsided splits
  const fairnessScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(teamAverage * 0.55 + minComfort * 0.45 - spread * 0.08)
    )
  );

  let verdict: SlotEvaluation['verdict'] = 'Night Burden';
  if (minComfort >= 85) {
    verdict = 'Golden Overlap';
  } else if (minComfort >= 55 && teamAverage >= 72) {
    verdict = 'Balanced Stretch';
  } else if (minComfort >= 25) {
    verdict = 'Tough Split';
  }

  return {
    utcStartMinute,
    durationMinutes,
    members: evaluations,
    teamAverage,
    minComfort,
    maxComfort,
    fairnessScore,
    verdict,
  };
}

/**
 * Evaluates all 48 half-hour slots across the 24-hour UTC day.
 */
export function evaluateFullDay(
  members: TeamMember[],
  dateStr: string,
  durationMinutes: number
): SlotEvaluation[] {
  const slots: SlotEvaluation[] = [];
  for (let m = 0; m < 1440; m += 30) {
    slots.push(evaluateSlot(members, dateStr, m, durationMinutes));
  }
  return slots;
}

/**
 * Finds the top distinct meeting slots ranked by Fairness Score.
 */
export function findBestSingleSlots(
  allSlots: SlotEvaluation[],
  count = 3
): SlotEvaluation[] {
  const sorted = [...allSlots].sort((a, b) => {
    if (b.fairnessScore !== a.fairnessScore) return b.fairnessScore - a.fairnessScore;
    if (b.minComfort !== a.minComfort) return b.minComfort - a.minComfort;
    return b.teamAverage - a.teamAverage;
  });

  const picked: SlotEvaluation[] = [];
  for (const candidate of sorted) {
    const tooClose = picked.some((p) => {
      const diff = Math.abs(p.utcStartMinute - candidate.utcStartMinute);
      const wrapDiff = Math.min(diff, 1440 - diff);
      return wrapDiff < 90;
    });
    if (!tooClose) {
      picked.push(candidate);
      if (picked.length >= count) break;
    }
  }
  return picked;
}

/**
 * Original Fair Rotation Optimizer:
 * Finds a 2-week or 3-week rotating set of meeting times that maximizes the
 * minimum per-person cycle average comfort (sharing awkward hours equally).
 */
export function solveFairRotation(
  members: TeamMember[],
  allSlots: SlotEvaluation[],
  cycleWeeks: 2 | 3
): RotationPlan {
  const bestSingle = findBestSingleSlots(allSlots, 1)[0];
  const bestSingleMin = bestSingle?.minComfort ?? 0;

  // Keep candidate slots with decent team average to make 3-week search instant (<5ms)
  const candidates = [...allSlots]
    .sort((a, b) => b.teamAverage - a.teamAverage)
    .slice(0, cycleWeeks === 3 ? 22 : 36);

  const memberIds = members.map((m) => m.id);

  let bestCombo: SlotEvaluation[] = [];
  let bestObjective = -Infinity;

  const evaluateCombo = (combo: SlotEvaluation[]) => {
    let minAvg = Infinity;
    let totalAvg = 0;
    let maxAvg = -Infinity;

    for (let idx = 0; idx < memberIds.length; idx++) {
      let sum = 0;
      for (const slot of combo) {
        sum += slot.members[idx]?.comfort ?? 0;
      }
      const avg = sum / combo.length;
      if (avg < minAvg) minAvg = avg;
      if (avg > maxAvg) maxAvg = avg;
      totalAvg += avg;
    }

    const overallAvg = memberIds.length > 0 ? totalAvg / memberIds.length : 0;
    const spread = maxAvg - minAvg;

    // Maximize worst-off teammate's cycle average first, then overall comfort, penalize inequity
    return minAvg * 1.55 + overallAvg * 0.75 - spread * 0.35;
  };

  const isDistinctEnough = (a: SlotEvaluation, b: SlotEvaluation) => {
    const diff = Math.abs(a.utcStartMinute - b.utcStartMinute);
    const wrapDiff = Math.min(diff, 1440 - diff);
    return wrapDiff >= 120;
  };

  if (cycleWeeks === 2) {
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        if (!isDistinctEnough(candidates[i], candidates[j])) continue;
        const combo = [candidates[i], candidates[j]];
        const obj = evaluateCombo(combo);
        if (obj > bestObjective) {
          bestObjective = obj;
          bestCombo = combo;
        }
      }
    }
  } else {
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) {
        if (!isDistinctEnough(candidates[i], candidates[j])) continue;
        for (let k = j + 1; k < candidates.length; k++) {
          if (
            !isDistinctEnough(candidates[i], candidates[k]) ||
            !isDistinctEnough(candidates[j], candidates[k])
          ) {
            continue;
          }
          const combo = [candidates[i], candidates[j], candidates[k]];
          const obj = evaluateCombo(combo);
          if (obj > bestObjective) {
            bestObjective = obj;
            bestCombo = combo;
          }
        }
      }
    }
  }

  if (bestCombo.length === 0 && bestSingle) {
    bestCombo = Array.from({ length: cycleWeeks }, () => bestSingle);
  }

  // Order weeks chronologically by UTC hour for intuitive reading
  const ordered = [...bestCombo].sort((a, b) => a.utcStartMinute - b.utcStartMinute);

  const perMemberCycleAverage: Record<string, number> = {};
  let minMemberCycleAverage = 100;
  let sumAll = 0;

  members.forEach((member, idx) => {
    const avg = Math.round(
      ordered.reduce((acc, s) => acc + (s.members[idx]?.comfort ?? 0), 0) /
        Math.max(ordered.length, 1)
    );
    perMemberCycleAverage[member.id] = avg;
    if (avg < minMemberCycleAverage) minMemberCycleAverage = avg;
    sumAll += avg;
  });

  const overallCycleAverage =
    members.length > 0 ? Math.round(sumAll / members.length) : 0;

  return {
    cycleWeeks,
    slots: ordered,
    perMemberCycleAverage,
    minMemberCycleAverage: members.length > 0 ? minMemberCycleAverage : 0,
    overallCycleAverage,
    equityGainVsBestSingle: Math.max(0, minMemberCycleAverage - bestSingleMin),
  };
}
