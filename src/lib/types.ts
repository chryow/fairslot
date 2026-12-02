export type CircadianBand =
  | 'core'
  | 'stretch-early'
  | 'stretch-late'
  | 'early'
  | 'evening'
  | 'night';

export type ScheduleVibe = 'weekend' | 'weeknight';

export interface CityOption {
  id: string;
  name: string;
  country: string;
  region: 'Americas' | 'Europe & Africa' | 'Middle East & Asia' | 'Oceania';
  tz: string;
}

export interface PlaceEntry {
  id: string;
  city: string;
  tz: string;
  freeStart: number; // hour in 0..23 (e.g. 10 or 18)
  freeEnd: number; // hour in 1..24 (e.g. 23 or 23.5)
}

export interface TimezoneGroup {
  id: string;
  primaryCity: string;
  extraCities: string[];
  placeIds: string[];
  tz: string;
  utcOffsetMinutes: number;
  freeStart: number;
  freeEnd: number;
}

export interface LocalTimeInfo {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  hourFloat: number;
  weekday: string;
  tzAbbr: string;
  utcOffsetMinutes: number;
  dayDelta: number; // -1, 0, +1 relative to UTC base date
}

export interface GroupSlotEvaluation {
  groupId: string;
  start: LocalTimeInfo;
  end: LocalTimeInfo;
  band: CircadianBand;
  comfort: number; // 0..100
  label: string;
}

export interface SlotEvaluation {
  utcStartMinute: number; // 0..1410 in 30-min steps
  durationMinutes: number;
  groups: GroupSlotEvaluation[];
  averageComfort: number;
  minComfort: number;
  maxComfort: number;
  fairnessScore: number; // 0..100 composite score factoring equity
  verdict: 'Golden Hangout' | 'Balanced Stretch' | 'Tough Split' | 'Sleep Zone';
}

export interface RotationPlan {
  cycleWeeks: 2 | 3;
  slots: SlotEvaluation[];
  perGroupCycleAverage: Record<string, number>;
  minGroupCycleAverage: number;
  overallCycleAverage: number;
  equityGainVsBestSingle: number;
}

export interface SquadPreset {
  id: string;
  label: string;
  tagline: string;
  hangoutTitle: string;
  durationMinutes: number;
  vibe: ScheduleVibe;
  places: Array<{ city: string; tz: string }>;
}

export interface SharePayload {
  title: string;
  date: string;
  utcMinute: number;
  duration: number;
  vibe: ScheduleVibe;
  mode: 'single' | 'rotate-2' | 'rotate-3';
  places: Array<{
    c: string;
    t: string;
    fs: number;
    fe: number;
  }>;
}
