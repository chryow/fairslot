import type {
  CircadianBand,
  GroupSlotEvaluation,
  LocalTimeInfo,
  PlaceEntry,
  RotationPlan,
  SlotEvaluation,
  TimezoneGroup,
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

  // Extract concise timezone abbreviation (e.g. PST, GMT, WIB, JST)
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

/**
 * Dynamically collapses places that share the exact same DST-aware UTC offset
 * and hangout window into compact TimezoneGroup rows so identical clocks never spam the UI.
 */
export function groupPlacesByTimezone(
  places: PlaceEntry[],
  dateStr: string
): TimezoneGroup[] {
  const refUtcMs = getUtcTimestamp(dateStr, 12 * 60);
  const byKey = new Map<string, TimezoneGroup>();
  const ordered: TimezoneGroup[] = [];

  for (const place of places) {
    const safeTz = isValidIanaTimeZone(place.tz) ? place.tz : 'UTC';
    const info = getLocalTimeInfo(refUtcMs, safeTz, dateStr);
    const key = `tz:${info.utcOffsetMinutes}:${place.freeStart}-${place.freeEnd}`;

    const existing = byKey.get(key);
    if (existing) {
      if (
        place.city.toLowerCase() !== existing.primaryCity.toLowerCase() &&
        !existing.extraCities.some((c) => c.toLowerCase() === place.city.toLowerCase())
      ) {
        existing.extraCities.push(place.city);
      }
      existing.placeIds.push(place.id);
    } else {
      const group: TimezoneGroup = {
        id: key,
        primaryCity: place.city,
        extraCities: [],
        placeIds: [place.id],
        tz: safeTz,
        utcOffsetMinutes: info.utcOffsetMinutes,
        freeStart: place.freeStart,
        freeEnd: place.freeEnd,
      };
      byKey.set(key, group);
      ordered.push(group);
    }
  }

  return ordered;
}

export function formatGroupLabel(group: TimezoneGroup, expanded = false): string {
  if (group.extraCities.length === 0) return group.primaryCity;
  if (expanded) {
    return `${group.primaryCity} (+${group.extraCities.length}: ${group.extraCities.join(', ')})`;
  }
  return `${group.primaryCity} +${group.extraCities.length}`;
}

export function formatUtcOffset(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hrs = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0
    ? `UTC${sign}${hrs}`
    : `UTC${sign}${hrs}:${String(mins).padStart(2, '0')}`;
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
 * Evaluates hangout comfort (0..100) for a given local hour float against a place's free window.
 */
export function evaluateLocalInstant(
  hourFloat: number,
  freeStart: number,
  freeEnd: number
): { band: CircadianBand; comfort: number; label: string } {
  const h = ((hourFloat % 24) + 24) % 24;

  // Prime hangout hours
  if (h >= freeStart && h <= freeEnd) {
    return { band: 'core', comfort: 100, label: 'Prime hangout' };
  }

  // Mild early stretch (up to 1.5h before freeStart, but not during deep sleep)
  if (h >= Math.max(7, freeStart - 1.5) && h < freeStart) {
    const span = Math.max(0.5, freeStart - Math.max(7, freeStart - 1.5));
    const ratio = (h - Math.max(7, freeStart - 1.5)) / span;
    return {
      band: 'stretch-early',
      comfort: Math.round(68 + ratio * 22),
      label: 'Early bird',
    };
  }

  // Mild late stretch (up to 1h after freeEnd, up to 24:00)
  const lateStretchEnd = Math.min(24, freeEnd + 1);
  if (h > freeEnd && h <= lateStretchEnd) {
    const span = Math.max(0.5, lateStretchEnd - freeEnd);
    const ratio = 1 - (h - freeEnd) / span;
    return {
      band: 'stretch-late',
      comfort: Math.round(64 + ratio * 24),
      label: 'Night owl',
    };
  }

  // Daytime / early morning outside free window (07:00 to stretch-early)
  if (h >= 7 && h < Math.max(7, freeStart - 1.5)) {
    const span = Math.max(0.5, Math.max(7, freeStart - 1.5) - 7);
    const ratio = (h - 7) / span;
    return {
      band: 'early',
      comfort: Math.round(34 + ratio * 26),
      label: h < 10 ? 'Early morning' : 'Busy daytime',
    };
  }

  // Late night (after freeEnd+1 up to 01:00)
  if (h > lateStretchEnd || h < 1) {
    return { band: 'evening', comfort: 22, label: 'Late night' };
  }

  // Deep sleep (01:00 to 07:00)
  if (h >= 6 && h < 7) {
    return { band: 'night', comfort: 14, label: 'Crack of dawn' };
  }
  return { band: 'night', comfort: 0, label: 'Asleep' };
}

/**
 * Scores a single hangout slot across all deduplicated timezone groups.
 */
export function evaluateSlot(
  groups: TimezoneGroup[],
  dateStr: string,
  utcStartMinute: number,
  durationMinutes: number
): SlotEvaluation {
  const startUtcMs = getUtcTimestamp(dateStr, utcStartMinute);
  const midUtcMs = startUtcMs + (durationMinutes / 2) * 60_000;
  const endUtcMs = startUtcMs + durationMinutes * 60_000;

  const evaluations: GroupSlotEvaluation[] = groups.map((group) => {
    const start = getLocalTimeInfo(startUtcMs, group.tz, dateStr);
    const mid = getLocalTimeInfo(midUtcMs, group.tz, dateStr);
    const end = getLocalTimeInfo(endUtcMs, group.tz, dateStr);

    const sEval = evaluateLocalInstant(start.hourFloat, group.freeStart, group.freeEnd);
    const mEval = evaluateLocalInstant(mid.hourFloat, group.freeStart, group.freeEnd);
    const eEval = evaluateLocalInstant(
      Math.max(0, end.hourFloat - 0.01),
      group.freeStart,
      group.freeEnd
    );

    const worst = [sEval, mEval, eEval].reduce((a, b) =>
      b.comfort < a.comfort ? b : a
    );
    const weightedComfort = Math.round(
      worst.comfort * 0.72 + ((sEval.comfort + mEval.comfort + eEval.comfort) / 3) * 0.28
    );

    return {
      groupId: group.id,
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
      groups: [],
      averageComfort: 0,
      minComfort: 0,
      maxComfort: 0,
      fairnessScore: 0,
      verdict: 'Sleep Zone',
    };
  }

  const comforts = evaluations.map((e) => e.comfort);
  const averageComfort = Math.round(
    comforts.reduce((sum, c) => sum + c, 0) / comforts.length
  );
  const minComfort = Math.min(...comforts);
  const maxComfort = Math.max(...comforts);
  const spread = maxComfort - minComfort;

  const fairnessScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(averageComfort * 0.55 + minComfort * 0.45 - spread * 0.08)
    )
  );

  let verdict: SlotEvaluation['verdict'] = 'Sleep Zone';
  if (minComfort >= 85) {
    verdict = 'Golden Hangout';
  } else if (minComfort >= 55 && averageComfort >= 72) {
    verdict = 'Balanced Stretch';
  } else if (minComfort >= 25) {
    verdict = 'Tough Split';
  }

  return {
    utcStartMinute,
    durationMinutes,
    groups: evaluations,
    averageComfort,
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
  groups: TimezoneGroup[],
  dateStr: string,
  durationMinutes: number
): SlotEvaluation[] {
  const slots: SlotEvaluation[] = [];
  for (let m = 0; m < 1440; m += 30) {
    slots.push(evaluateSlot(groups, dateStr, m, durationMinutes));
  }
  return slots;
}

/**
 * Finds the top distinct hangout slots ranked by Fairness Score.
 */
export function findBestSingleSlots(
  allSlots: SlotEvaluation[],
  count = 3
): SlotEvaluation[] {
  const sorted = [...allSlots].sort((a, b) => {
    if (b.fairnessScore !== a.fairnessScore) return b.fairnessScore - a.fairnessScore;
    if (b.minComfort !== a.minComfort) return b.minComfort - a.minComfort;
    return b.averageComfort - a.averageComfort;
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
 * Fair Rotation Optimizer:
 * Finds a 2-week or 3-week rotating set of hangout times that maximizes the
 * minimum per-timezone-group cycle average comfort.
 */
export function solveFairRotation(
  groups: TimezoneGroup[],
  allSlots: SlotEvaluation[],
  cycleWeeks: 2 | 3
): RotationPlan {
  const bestSingle = findBestSingleSlots(allSlots, 1)[0];
  const bestSingleMin = bestSingle?.minComfort ?? 0;

  const candidates = [...allSlots]
    .sort((a, b) => b.averageComfort - a.averageComfort)
    .slice(0, cycleWeeks === 3 ? 22 : 36);

  let bestCombo: SlotEvaluation[] = [];
  let bestObjective = -Infinity;

  const evaluateCombo = (combo: SlotEvaluation[]) => {
    let minAvg = Infinity;
    let totalAvg = 0;
    let maxAvg = -Infinity;

    for (let idx = 0; idx < groups.length; idx++) {
      let sum = 0;
      for (const slot of combo) {
        sum += slot.groups[idx]?.comfort ?? 0;
      }
      const avg = sum / combo.length;
      if (avg < minAvg) minAvg = avg;
      if (avg > maxAvg) maxAvg = avg;
      totalAvg += avg;
    }

    const overallAvg = groups.length > 0 ? totalAvg / groups.length : 0;
    const spread = maxAvg - minAvg;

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

  const ordered = [...bestCombo].sort((a, b) => a.utcStartMinute - b.utcStartMinute);

  const perGroupCycleAverage: Record<string, number> = {};
  let minGroupCycleAverage = 100;
  let sumAll = 0;

  groups.forEach((group, idx) => {
    const avg = Math.round(
      ordered.reduce((acc, s) => acc + (s.groups[idx]?.comfort ?? 0), 0) /
        Math.max(ordered.length, 1)
    );
    perGroupCycleAverage[group.id] = avg;
    if (avg < minGroupCycleAverage) minGroupCycleAverage = avg;
    sumAll += avg;
  });

  const overallCycleAverage =
    groups.length > 0 ? Math.round(sumAll / groups.length) : 0;

  return {
    cycleWeeks,
    slots: ordered,
    perGroupCycleAverage,
    minGroupCycleAverage: groups.length > 0 ? minGroupCycleAverage : 0,
    overallCycleAverage,
    equityGainVsBestSingle: Math.max(0, minGroupCycleAverage - bestSingleMin),
  };
}
