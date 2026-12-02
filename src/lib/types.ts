export type CircadianBand =
  | 'core'
  | 'stretch-early'
  | 'stretch-late'
  | 'early'
  | 'evening'
  | 'night';

export type ScheduleVibe = 'auto' | 'weekends' | 'weekdays';

export type ScheduleMode = 'single' | 'rotate-2' | 'rotate-3' | 'rotate-4' | 'poll';

export type ZoneWeight = 'must' | 'core' | 'optional';

export type RotationCadence = 'weekly' | 'biweekly';

export type VoteChoice = 'yes' | 'stretch' | 'no';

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
  freeStart: number; // hour in 0..23
  freeEnd: number; // hour in 1..24
  weight?: ZoneWeight;
  noSleepGuardrail?: boolean; // hard avoid 01:00..07:00 local time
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
  weight: ZoneWeight;
  noSleepGuardrail: boolean;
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

export interface BusyInterval {
  id: string;
  summary: string;
  startUtcMs: number;
  endUtcMs: number;
  groupId: string;
}

export interface GroupSlotEvaluation {
  groupId: string;
  start: LocalTimeInfo;
  end: LocalTimeInfo;
  band: CircadianBand;
  comfort: number; // 0..100
  label: string;
  guardrailViolated: boolean;
  hasBusyConflict: boolean;
}

export interface SlotEvaluation {
  utcStartMinute: number; // 0..1410 in 30-min steps
  durationMinutes: number;
  groups: GroupSlotEvaluation[];
  averageComfort: number;
  minComfort: number;
  maxComfort: number;
  fairnessScore: number; // 0..100 composite score factoring equity & weights
  guardrailViolations: number;
  busyConflicts: number;
  verdict: 'Golden Hangout' | 'Balanced Stretch' | 'Tough Split' | 'Sleep Zone';
}

export interface RotationPlan {
  cycleWeeks: 2 | 3 | 4;
  slots: SlotEvaluation[];
  perGroupCycleAverage: Record<string, number>;
  minGroupCycleAverage: number;
  overallCycleAverage: number;
  equityGainVsBestSingle: number;
}

export interface DstDriftAlert {
  groupId: string;
  placeLabel: string;
  tz: string;
  shiftDateStr: string;
  weekOffset: number;
  oldOffsetMinutes: number;
  newOffsetMinutes: number;
  deltaMinutes: number;
  oldAbbr: string;
  newAbbr: string;
}

export interface PollVoter {
  id: string;
  label: string; // place or nickname
  votes: Record<number, VoteChoice>; // utcStartMinute -> choice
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
  mode: ScheduleMode;
  cadence?: RotationCadence;
  customRotationMinutes?: number[];
  pollCandidates?: number[];
  pollVoters?: Array<{ l: string; v: Record<string, VoteChoice> }>;
  places: Array<{
    c: string;
    t: string;
    fs: number;
    fe: number;
    w?: ZoneWeight;
    g?: boolean;
  }>;
}

export interface SavedSquad {
  id: string;
  label: string;
  hangoutTitle: string;
  durationMinutes: number;
  vibe: ScheduleVibe;
  places: PlaceEntry[];
}

export interface LivePollRecord {
  id: string;
  createdAt: number;
  title: string;
  date: string;
  duration: number;
  vibe: ScheduleVibe;
  candidates: number[];
  places: PlaceEntry[];
  voters: PollVoter[];
}
