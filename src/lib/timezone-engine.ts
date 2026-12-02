import type {
  BusyInterval,
  CircadianBand,
  DstDriftAlert,
  GroupSlotEvaluation,
  LocalTimeInfo,
  PlaceEntry,
  RotationPlan,
  SlotEvaluation,
  TimezoneGroup,
  ZoneWeight,
} from './types';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const WEIGHT_MULTIPLIER: Record<ZoneWeight, number> = {
  must: 1.5,
  core: 1.0,
  optional: 0.5,
};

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

export function addDaysToDateStr(dateStr: string, days: number): string {
  const ms = getUtcTimestamp(dateStr, 12 * 60) + days * 86_400_000;
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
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

  const asUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  const utcOffsetMinutes = Math.round((asUtcMs - utcMs) / 60_000);

  const [baseY, baseM, baseD] = safeBaseDate.split('-').map(Number);
  const baseMidnight = Date.UTC(baseY, baseM - 1, baseD);
  const localMidnight = Date.UTC(year, month - 1, day);
  const dayDelta = Math.round((localMidnight - baseMidnight) / 86_400_000);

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
    const weight: ZoneWeight = place.weight ?? 'core';
    const guardrail = Boolean(place.noSleepGuardrail);
    const key = `tz:${info.utcOffsetMinutes}:${place.freeStart}-${place.freeEnd}:${weight}:${guardrail ? 1 : 0}`;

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
        weight,
        noSleepGuardrail: guardrail,
      };
      byKey.set(key, group);
      ordered.push(group);
    }
  }

  return ordered;
}

/**
 * Scans forward day-by-day over the upcoming lookahead window (default 56 days / 8 weeks)
 * to detect DST clock shifts that will cause recurring hangouts to drift between zones.
 */
export function detectDstDrift(
  groups: TimezoneGroup[],
  dateStr: string,
  lookaheadDays = 56
): DstDriftAlert[] {
  const alerts: DstDriftAlert[] = [];

  for (const group of groups) {
    const baseMs = getUtcTimestamp(dateStr, 12 * 60);
    const baseInfo = getLocalTimeInfo(baseMs, group.tz, dateStr);

    for (let dayOffset = 1; dayOffset <= lookaheadDays; dayOffset++) {
      const candidateDate = addDaysToDateStr(dateStr, dayOffset);
      const candidateMs = getUtcTimestamp(candidateDate, 12 * 60);
      const candidateInfo = getLocalTimeInfo(candidateMs, group.tz, candidateDate);

      if (candidateInfo.utcOffsetMinutes !== baseInfo.utcOffsetMinutes) {
        alerts.push({
          groupId: group.id,
          placeLabel: formatGroupLabel(group),
          tz: group.tz,
          shiftDateStr: candidateDate,
          weekOffset: Math.max(1, Math.ceil(dayOffset / 7)),
          oldOffsetMinutes: baseInfo.utcOffsetMinutes,
          newOffsetMinutes: candidateInfo.utcOffsetMinutes,
          deltaMinutes: candidateInfo.utcOffsetMinutes - baseInfo.utcOffsetMinutes,
          oldAbbr: baseInfo.tzAbbr,
          newAbbr: candidateInfo.tzAbbr,
        });
        break;
      }
    }
  }

  return alerts.sort((a, b) => a.shiftDateStr.localeCompare(b.shiftDateStr));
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

export function isDeepSleepHour(hourFloat: number): boolean {
  const h = ((hourFloat % 24) + 24) % 24;
  return h >= 1 && h < 7;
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

  if (h >= freeStart && h <= freeEnd) {
    return { band: 'core', comfort: 100, label: 'Prime hangout' };
  }

  if (h >= Math.max(7, freeStart - 1.5) && h < freeStart) {
    const span = Math.max(0.5, freeStart - Math.max(7, freeStart - 1.5));
    const ratio = (h - Math.max(7, freeStart - 1.5)) / span;
    return {
      band: 'stretch-early',
      comfort: Math.round(68 + ratio * 22),
      label: 'Early bird',
    };
  }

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

  if (h >= 7 && h < Math.max(7, freeStart - 1.5)) {
    const span = Math.max(0.5, Math.max(7, freeStart - 1.5) - 7);
    const ratio = (h - 7) / span;
    return {
      band: 'early',
      comfort: Math.round(34 + ratio * 26),
      label: h < 10 ? 'Early morning' : 'Busy daytime',
    };
  }

  if (h > lateStretchEnd || h < 1) {
    return { band: 'evening', comfort: 22, label: 'Late night' };
  }

  if (h >= 6 && h < 7) {
    return { band: 'night', comfort: 14, label: 'Crack of dawn' };
  }
  return { band: 'night', comfort: 0, label: 'Asleep' };
}

/**
 * Resolves the active free hangout window for a local instant.
 * When autoLocalDay is enabled, Saturday/Sunday use Weekend hours (10a–11p)
 * and Monday–Friday use Weekday hours (6p–11:30p) based on each city's own local day.
 */
export function resolveLocalFreeWindow(
  weekday: string,
  autoLocalDay: boolean,
  fallbackStart: number,
  fallbackEnd: number
): { start: number; end: number } {
  if (!autoLocalDay) {
    return { start: fallbackStart, end: fallbackEnd };
  }
  const isLocalWeekend = weekday === 'Sat' || weekday === 'Sun';
  return isLocalWeekend ? { start: 10, end: 23 } : { start: 18, end: 23.5 };
}

/**
 * Scores a single hangout slot across all deduplicated timezone groups,
 * respecting zone priority weights, hard sleep guardrails, local .ics busy overlays,
 * and optional cross-dateline Auto (Local Day) weekend/weekday detection.
 */
export function evaluateSlot(
  groups: TimezoneGroup[],
  dateStr: string,
  utcStartMinute: number,
  durationMinutes: number,
  busyIntervals: BusyInterval[] = [],
  autoLocalDay = false
): SlotEvaluation {
  const startUtcMs = getUtcTimestamp(dateStr, utcStartMinute);
  const midUtcMs = startUtcMs + (durationMinutes / 2) * 60_000;
  const endUtcMs = startUtcMs + durationMinutes * 60_000;

  const evaluations: GroupSlotEvaluation[] = groups.map((group) => {
    const start = getLocalTimeInfo(startUtcMs, group.tz, dateStr);
    const mid = getLocalTimeInfo(midUtcMs, group.tz, dateStr);
    const end = getLocalTimeInfo(endUtcMs, group.tz, dateStr);

    const endCheckHour = ((end.hourFloat - 0.01) % 24 + 24) % 24;
    const sWin = resolveLocalFreeWindow(start.weekday, autoLocalDay, group.freeStart, group.freeEnd);
    const mWin = resolveLocalFreeWindow(mid.weekday, autoLocalDay, group.freeStart, group.freeEnd);
    const eWin = resolveLocalFreeWindow(end.weekday, autoLocalDay, group.freeStart, group.freeEnd);

    const sEval = evaluateLocalInstant(start.hourFloat, sWin.start, sWin.end);
    const mEval = evaluateLocalInstant(mid.hourFloat, mWin.start, mWin.end);
    const eEval = evaluateLocalInstant(endCheckHour, eWin.start, eWin.end);

    const worst = [sEval, mEval, eEval].reduce((a, b) =>
      b.comfort < a.comfort ? b : a
    );
    let weightedComfort = Math.round(
      worst.comfort * 0.72 + ((sEval.comfort + mEval.comfort + eEval.comfort) / 3) * 0.28
    );

    const guardrailViolated =
      group.noSleepGuardrail &&
      (isDeepSleepHour(start.hourFloat) ||
        isDeepSleepHour(mid.hourFloat) ||
        isDeepSleepHour(endCheckHour));

    const hasBusyConflict = busyIntervals.some(
      (b) =>
        b.groupId === group.id &&
        b.startUtcMs < endUtcMs &&
        b.endUtcMs > startUtcMs
    );

    if (hasBusyConflict) {
      weightedComfort = Math.min(weightedComfort, 28);
    }

    return {
      groupId: group.id,
      start,
      end,
      band: hasBusyConflict ? 'evening' : worst.band,
      comfort: Math.max(0, Math.min(100, weightedComfort)),
      label: hasBusyConflict
        ? 'Busy (.ics)'
        : guardrailViolated
        ? 'Guardrail hit'
        : worst.label,
      guardrailViolated,
      hasBusyConflict,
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
      guardrailViolations: 0,
      busyConflicts: 0,
      verdict: 'Sleep Zone',
    };
  }

  let weightSum = 0;
  let weightedTotal = 0;
  const requiredComforts: number[] = [];
  const allComforts: number[] = [];

  evaluations.forEach((ev, idx) => {
    const w = WEIGHT_MULTIPLIER[groups[idx]?.weight ?? 'core'];
    weightSum += w;
    weightedTotal += ev.comfort * w;
    allComforts.push(ev.comfort);
    if ((groups[idx]?.weight ?? 'core') !== 'optional') {
      requiredComforts.push(ev.comfort);
    }
  });

  const activePool = requiredComforts.length > 0 ? requiredComforts : allComforts;
  const averageComfort = Math.round(weightedTotal / Math.max(weightSum, 0.1));
  const minComfort = Math.min(...activePool);
  const maxComfort = Math.max(...activePool);
  const spread = maxComfort - minComfort;

  const guardrailViolations = evaluations.filter((e) => e.guardrailViolated).length;
  const busyConflicts = evaluations.filter((e) => e.hasBusyConflict).length;

  const rawFairness = Math.round(
    averageComfort * 0.55 +
      minComfort * 0.45 -
      spread * 0.08 -
      guardrailViolations * 35 -
      busyConflicts * 15
  );
  const fairnessScore = Math.max(0, Math.min(100, rawFairness));

  let verdict: SlotEvaluation['verdict'] = 'Sleep Zone';
  if (guardrailViolations > 0) {
    verdict = 'Sleep Zone';
  } else if (minComfort >= 85 && busyConflicts === 0) {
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
    guardrailViolations,
    busyConflicts,
    verdict,
  };
}

/**
 * Evaluates all 48 half-hour slots across the 24-hour UTC day.
 */
export function evaluateFullDay(
  groups: TimezoneGroup[],
  dateStr: string,
  durationMinutes: number,
  busyIntervals: BusyInterval[] = [],
  autoLocalDay = false
): SlotEvaluation[] {
  const slots: SlotEvaluation[] = [];
  for (let m = 0; m < 1440; m += 30) {
    slots.push(
      evaluateSlot(groups, dateStr, m, durationMinutes, busyIntervals, autoLocalDay)
    );
  }
  return slots;
}

/**
 * Finds the top distinct hangout slots ranked by Fairness Score (preferring zero guardrail violations).
 */
export function findBestSingleSlots(
  allSlots: SlotEvaluation[],
  count = 3
): SlotEvaluation[] {
  const sorted = [...allSlots].sort((a, b) => {
    if (a.guardrailViolations !== b.guardrailViolations) {
      return a.guardrailViolations - b.guardrailViolations;
    }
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
 * Builds a RotationPlan summary from an explicit list of SlotEvaluations (used for both
 * auto-solved rotations and user-pinned / manually nudged weeks).
 */
export function buildRotationPlanFromSlots(
  groups: TimezoneGroup[],
  orderedSlots: SlotEvaluation[],
  bestSingleMin: number,
  cycleWeeks: 2 | 3 | 4
): RotationPlan {
  const perGroupCycleAverage: Record<string, number> = {};
  let minGroupCycleAverage = 100;
  let sumAll = 0;
  let requiredCount = 0;

  groups.forEach((group, idx) => {
    const avg = Math.round(
      orderedSlots.reduce((acc, s) => acc + (s.groups[idx]?.comfort ?? 0), 0) /
        Math.max(orderedSlots.length, 1)
    );
    perGroupCycleAverage[group.id] = avg;
    if (group.weight !== 'optional') {
      if (avg < minGroupCycleAverage) minGroupCycleAverage = avg;
      requiredCount++;
    }
    sumAll += avg;
  });

  if (requiredCount === 0 && groups.length > 0) {
    minGroupCycleAverage = Math.min(...Object.values(perGroupCycleAverage));
  }

  const overallCycleAverage =
    groups.length > 0 ? Math.round(sumAll / groups.length) : 0;

  return {
    cycleWeeks,
    slots: orderedSlots,
    perGroupCycleAverage,
    minGroupCycleAverage: groups.length > 0 ? minGroupCycleAverage : 0,
    overallCycleAverage,
    equityGainVsBestSingle: Math.max(0, minGroupCycleAverage - bestSingleMin),
  };
}

/**
 * Fair Rotation Optimizer (supports 2-week, 3-week, and 4-week cycles):
 * Maximizes the minimum per-timezone-group cycle average comfort while honoring
 * zone weights and hard sleep guardrails.
 */
export function solveFairRotation(
  groups: TimezoneGroup[],
  allSlots: SlotEvaluation[],
  cycleWeeks: 2 | 3 | 4
): RotationPlan {
  const bestSingle = findBestSingleSlots(allSlots, 1)[0];
  const bestSingleMin = bestSingle?.minComfort ?? 0;

  // Prefer slots with 0 guardrail violations; fall back to full pool if none exist
  const cleanSlots = allSlots.filter((s) => s.guardrailViolations === 0);
  const pool = cleanSlots.length >= cycleWeeks ? cleanSlots : allSlots;

  const limit = cycleWeeks === 4 ? 14 : cycleWeeks === 3 ? 20 : 32;
  const candidates = [...pool]
    .sort((a, b) => b.averageComfort - a.averageComfort)
    .slice(0, limit);

  const requiredIndices = groups
    .map((g, i) => (g.weight !== 'optional' ? i : -1))
    .filter((i) => i >= 0);
  const evalIndices =
    requiredIndices.length > 0 ? requiredIndices : groups.map((_, i) => i);

  const evaluateCombo = (combo: SlotEvaluation[]) => {
    let minAvg = Infinity;
    let totalAvg = 0;
    let maxAvg = -Infinity;
    let guardrailPenalty = 0;

    for (const slot of combo) {
      guardrailPenalty += slot.guardrailViolations * 40;
    }

    for (const idx of evalIndices) {
      let sum = 0;
      for (const slot of combo) {
        sum += slot.groups[idx]?.comfort ?? 0;
      }
      const avg = sum / combo.length;
      if (avg < minAvg) minAvg = avg;
      if (avg > maxAvg) maxAvg = avg;
      totalAvg += avg;
    }

    const overallAvg = evalIndices.length > 0 ? totalAvg / evalIndices.length : 0;
    const spread = maxAvg - minAvg;

    return minAvg * 1.55 + overallAvg * 0.75 - spread * 0.35 - guardrailPenalty;
  };

  const isDistinctEnough = (a: SlotEvaluation, b: SlotEvaluation, minGap: number) => {
    const diff = Math.abs(a.utcStartMinute - b.utcStartMinute);
    const wrapDiff = Math.min(diff, 1440 - diff);
    return wrapDiff >= minGap;
  };

  const minGap = cycleWeeks === 4 ? 90 : 120;
  let bestCombo: SlotEvaluation[] = [];
  let bestObjective = -Infinity;

  const search = (startIdx: number, chosen: SlotEvaluation[]) => {
    if (chosen.length === cycleWeeks) {
      const obj = evaluateCombo(chosen);
      if (obj > bestObjective) {
        bestObjective = obj;
        bestCombo = [...chosen];
      }
      return;
    }

    const remaining = cycleWeeks - chosen.length;
    for (let i = startIdx; i <= candidates.length - remaining; i++) {
      const cand = candidates[i];
      if (chosen.every((prev) => isDistinctEnough(prev, cand, minGap))) {
        chosen.push(cand);
        search(i + 1, chosen);
        chosen.pop();
      }
    }
  };

  search(0, []);

  if (bestCombo.length === 0 && bestSingle) {
    bestCombo = Array.from({ length: cycleWeeks }, () => bestSingle);
  }

  const ordered = [...bestCombo].sort((a, b) => a.utcStartMinute - b.utcStartMinute);
  return buildRotationPlanFromSlots(groups, ordered, bestSingleMin, cycleWeeks);
}
