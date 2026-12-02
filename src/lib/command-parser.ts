import { GLOBAL_CITIES, VIBE_WINDOWS } from './cities';
import type { CityOption, PlaceEntry, ScheduleMode, ScheduleVibe } from './types';

export interface ParsedSlashCommand {
  places: PlaceEntry[];
  durationMinutes: number;
  vibe: ScheduleVibe;
  mode: ScheduleMode;
  unmatchedTokens: string[];
}

const ALIAS_MAP: Record<string, string> = {
  sf: 'san-francisco',
  la: 'los-angeles',
  pasadena: 'pasadena',
  cali: 'pasadena',
  ny: 'new-york',
  nyc: 'new-york',
  hcmc: 'ho-chi-minh',
  saigon: 'ho-chi-minh',
  hochiminh: 'ho-chi-minh',
  kl: 'kuala-lumpur',
  ns: 'negeri-sembilan',
  negerisembilan: 'negeri-sembilan',
  tangerang: 'tangerang',
  tangernag: 'tangerang',
  bandung: 'bandung',
  bdg: 'bandung',
  jkt: 'jakarta',
  sg: 'singapore',
  hk: 'hong-kong',
  tpe: 'taipei',
  taipei: 'taipei',
  tokyo: 'tokyo',
  london: 'london',
  berlin: 'berlin',
  sydney: 'sydney',
  seoul: 'seoul',
  bangalore: 'bengaluru',
  bengaluru: 'bengaluru',
};

function findCityByToken(phrase: string): CityOption | null {
  const norm = phrase.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!norm) return null;

  const aliasId = ALIAS_MAP[norm];
  if (aliasId) {
    return GLOBAL_CITIES.find((c) => c.id === aliasId) ?? null;
  }

  return (
    GLOBAL_CITIES.find(
      (c) =>
        c.name.toLowerCase().replace(/[^a-z0-9]/g, '') === norm ||
        c.id.replace(/-/g, '') === norm
    ) ??
    GLOBAL_CITIES.find((c) =>
      c.name.toLowerCase().startsWith(phrase.toLowerCase())
    ) ??
    null
  );
}

/**
 * Parses a quick /fairslot command string like:
 * `/fairslot Tangerang Bandung HCMC "Negeri Sembilan" Taipei Pasadena 2h weeknight rotate-3`
 */
export function parseFairSlotCommand(rawInput: string): ParsedSlashCommand {
  const cleaned = rawInput
    .trim()
    .slice(0, 500)
    .replace(/^\/fairslot\b/i, '')
    .trim();

  let durationMinutes = 60;
  let vibe: ScheduleVibe = 'weekends';
  let mode: ScheduleMode = 'single';

  // Split by spaces while respecting quoted multi-word place names
  const rawTokens: string[] = [];
  const tokenRegex = /"([^"]+)"|([^,\s]+)/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(cleaned)) !== null) {
    const val = (match[1] ?? match[2] ?? '').trim();
    if (val) rawTokens.push(val);
  }

  const remainingForPlaces: string[] = [];

  for (const tok of rawTokens) {
    const low = tok.toLowerCase();
    if (low === '30m' || low === '30min') {
      durationMinutes = 30;
    } else if (low === '1h' || low === '60m') {
      durationMinutes = 60;
    } else if (low === '2h' || low === '120m') {
      durationMinutes = 120;
    } else if (low === '3h' || low === '180m') {
      durationMinutes = 180;
    } else if (
      low === 'weekdays' ||
      low === 'weekday' ||
      low === 'weeknight' ||
      low === 'evening'
    ) {
      vibe = 'weekdays';
    } else if (low === 'auto' || low === 'localday') {
      vibe = 'auto';
    } else if (low === 'weekends' || low === 'weekend' || low === 'anytime') {
      vibe = 'weekends';
    } else if (low === 'rotate-2' || low === '2wk' || low === '2-wk') {
      mode = 'rotate-2';
    } else if (low === 'rotate-3' || low === '3wk' || low === '3-wk') {
      mode = 'rotate-3';
    } else if (low === 'rotate-4' || low === '4wk' || low === '4-wk') {
      mode = 'rotate-4';
    } else if (low === 'poll') {
      mode = 'poll';
    } else if (low === 'fixed' || low === 'single') {
      mode = 'single';
    } else {
      remainingForPlaces.push(tok);
    }
  }

  const win = VIBE_WINDOWS[vibe];
  const matchedCities: CityOption[] = [];
  const unmatchedTokens: string[] = [];

  // Greedy multi-word matching (tries 3-word, 2-word, then 1-word phrases like "Ho Chi Minh" or "Negeri Sembilan")
  let i = 0;
  while (i < remainingForPlaces.length) {
    let found: CityOption | null = null;
    let consumed = 1;

    for (let len = Math.min(3, remainingForPlaces.length - i); len >= 1; len--) {
      const candidatePhrase = remainingForPlaces.slice(i, i + len).join(' ');
      const hit = findCityByToken(candidatePhrase);
      if (hit) {
        found = hit;
        consumed = len;
        break;
      }
    }

    if (found) {
      if (!matchedCities.some((c) => c.id === found!.id)) {
        matchedCities.push(found);
      }
      i += consumed;
    } else {
      unmatchedTokens.push(remainingForPlaces[i]);
      i += 1;
    }
  }

  const places: PlaceEntry[] = matchedCities.slice(0, 16).map((c, idx) => ({
    id: `cmd-${idx + 1}-${c.id}`,
    city: c.name,
    tz: c.tz,
    freeStart: win.start,
    freeEnd: win.end,
  }));

  return {
    places,
    durationMinutes,
    vibe,
    mode,
    unmatchedTokens,
  };
}
