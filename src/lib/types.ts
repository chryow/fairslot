export type CircadianBand =
  | 'core'
  | 'stretch-early'
  | 'stretch-late'
  | 'early'
  | 'evening'
  | 'night';

export interface CityOption {
  id: string;
  name: string;
  country: string;
  region: 'Americas' | 'Europe & Africa' | 'Middle East & Asia' | 'Oceania';
  tz: string;
}

export interface TeamMember {
  id: string;
  name: string;
  city: string;
  tz: string;
  workStart: number; // hour in 0..23 (e.g. 9)
  workEnd: number; // hour in 1..24 (e.g. 17.5)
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

export interface MemberSlotEvaluation {
  memberId: string;
  start: LocalTimeInfo;
  end: LocalTimeInfo;
  band: CircadianBand;
  comfort: number; // 0..100
  label: string;
}

export interface SlotEvaluation {
  utcStartMinute: number; // 0..1410 in 30-min steps
  durationMinutes: number;
  members: MemberSlotEvaluation[];
  teamAverage: number;
  minComfort: number;
  maxComfort: number;
  fairnessScore: number; // 0..100 composite score factoring equity
  verdict: 'Golden Overlap' | 'Balanced Stretch' | 'Tough Split' | 'Night Burden';
}

export interface RotationPlan {
  cycleWeeks: 2 | 3;
  slots: SlotEvaluation[];
  perMemberCycleAverage: Record<string, number>;
  minMemberCycleAverage: number;
  overallCycleAverage: number;
  equityGainVsBestSingle: number;
}

export interface TeamPreset {
  id: string;
  label: string;
  tagline: string;
  meetingTitle: string;
  durationMinutes: number;
  members: Omit<TeamMember, 'id'>[];
}

export interface SharePayload {
  title: string;
  date: string;
  utcMinute: number;
  duration: number;
  mode: 'single' | 'rotate-2' | 'rotate-3';
  members: Array<{
    n: string;
    c: string;
    t: string;
    ws: number;
    we: number;
  }>;
}
