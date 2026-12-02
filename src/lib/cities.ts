import type { CityOption, ScheduleVibe, SquadPreset } from './types';

export const VIBE_WINDOWS: Record<ScheduleVibe, { start: number; end: number; label: string }> = {
  auto: { start: 10, end: 23, label: 'Auto (Local Day)' },
  weekends: { start: 10, end: 23, label: 'Weekends (10a–11p)' },
  weekdays: { start: 18, end: 23.5, label: 'Weekdays (6p–11:30p)' },
};

export const GLOBAL_CITIES: CityOption[] = [
  // Southeast & East Asia (User's region + neighbors)
  { id: 'tangerang', name: 'Tangerang', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Jakarta' },
  { id: 'bandung', name: 'Bandung', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Jakarta' },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Jakarta' },
  { id: 'surabaya', name: 'Surabaya', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Jakarta' },
  { id: 'bali', name: 'Bali (Denpasar)', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Makassar' },
  { id: 'ho-chi-minh', name: 'Ho Chi Minh', country: 'Vietnam', region: 'Middle East & Asia', tz: 'Asia/Ho_Chi_Minh' },
  { id: 'hanoi', name: 'Hanoi', country: 'Vietnam', region: 'Middle East & Asia', tz: 'Asia/Ho_Chi_Minh' },
  { id: 'negeri-sembilan', name: 'Negeri Sembilan', country: 'Malaysia', region: 'Middle East & Asia', tz: 'Asia/Kuala_Lumpur' },
  { id: 'kuala-lumpur', name: 'Kuala Lumpur', country: 'Malaysia', region: 'Middle East & Asia', tz: 'Asia/Kuala_Lumpur' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', region: 'Middle East & Asia', tz: 'Asia/Singapore' },
  { id: 'taipei', name: 'Taipei', country: 'Taiwan', region: 'Middle East & Asia', tz: 'Asia/Taipei' },
  { id: 'hong-kong', name: 'Hong Kong', country: 'China', region: 'Middle East & Asia', tz: 'Asia/Hong_Kong' },
  { id: 'manila', name: 'Manila', country: 'Philippines', region: 'Middle East & Asia', tz: 'Asia/Manila' },
  { id: 'bangkok', name: 'Bangkok', country: 'Thailand', region: 'Middle East & Asia', tz: 'Asia/Bangkok' },
  { id: 'seoul', name: 'Seoul', country: 'South Korea', region: 'Middle East & Asia', tz: 'Asia/Seoul' },
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', region: 'Middle East & Asia', tz: 'Asia/Tokyo' },
  { id: 'bengaluru', name: 'Bengaluru', country: 'India', region: 'Middle East & Asia', tz: 'Asia/Kolkata' },
  { id: 'mumbai', name: 'Mumbai', country: 'India', region: 'Middle East & Asia', tz: 'Asia/Kolkata' },
  { id: 'kathmandu', name: 'Kathmandu', country: 'Nepal', region: 'Middle East & Asia', tz: 'Asia/Kathmandu' },
  { id: 'dubai', name: 'Dubai', country: 'UAE', region: 'Middle East & Asia', tz: 'Asia/Dubai' },

  // Americas
  { id: 'pasadena', name: 'Pasadena, CA', country: 'USA', region: 'Americas', tz: 'America/Los_Angeles' },
  { id: 'los-angeles', name: 'Los Angeles', country: 'USA', region: 'Americas', tz: 'America/Los_Angeles' },
  { id: 'san-francisco', name: 'San Francisco', country: 'USA', region: 'Americas', tz: 'America/Los_Angeles' },
  { id: 'seattle', name: 'Seattle', country: 'USA', region: 'Americas', tz: 'America/Los_Angeles' },
  { id: 'vancouver', name: 'Vancouver', country: 'Canada', region: 'Americas', tz: 'America/Vancouver' },
  { id: 'denver', name: 'Denver', country: 'USA', region: 'Americas', tz: 'America/Denver' },
  { id: 'austin', name: 'Austin', country: 'USA', region: 'Americas', tz: 'America/Chicago' },
  { id: 'chicago', name: 'Chicago', country: 'USA', region: 'Americas', tz: 'America/Chicago' },
  { id: 'mexico-city', name: 'Mexico City', country: 'Mexico', region: 'Americas', tz: 'America/Mexico_City' },
  { id: 'new-york', name: 'New York', country: 'USA', region: 'Americas', tz: 'America/New_York' },
  { id: 'toronto', name: 'Toronto', country: 'Canada', region: 'Americas', tz: 'America/Toronto' },
  { id: 'bogota', name: 'Bogotá', country: 'Colombia', region: 'Americas', tz: 'America/Bogota' },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazil', region: 'Americas', tz: 'America/Sao_Paulo' },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', region: 'Americas', tz: 'America/Argentina/Buenos_Aires' },
  { id: 'st-johns', name: 'St. John’s', country: 'Canada', region: 'Americas', tz: 'America/St_Johns' },

  // Europe & Africa
  { id: 'london', name: 'London', country: 'UK', region: 'Europe & Africa', tz: 'Europe/London' },
  { id: 'dublin', name: 'Dublin', country: 'Ireland', region: 'Europe & Africa', tz: 'Europe/Dublin' },
  { id: 'lisbon', name: 'Lisbon', country: 'Portugal', region: 'Europe & Africa', tz: 'Europe/Lisbon' },
  { id: 'paris', name: 'Paris', country: 'France', region: 'Europe & Africa', tz: 'Europe/Paris' },
  { id: 'amsterdam', name: 'Amsterdam', country: 'Netherlands', region: 'Europe & Africa', tz: 'Europe/Amsterdam' },
  { id: 'berlin', name: 'Berlin', country: 'Germany', region: 'Europe & Africa', tz: 'Europe/Berlin' },
  { id: 'zurich', name: 'Zurich', country: 'Switzerland', region: 'Europe & Africa', tz: 'Europe/Zurich' },
  { id: 'madrid', name: 'Madrid', country: 'Spain', region: 'Europe & Africa', tz: 'Europe/Madrid' },
  { id: 'stockholm', name: 'Stockholm', country: 'Sweden', region: 'Europe & Africa', tz: 'Europe/Stockholm' },
  { id: 'warsaw', name: 'Warsaw', country: 'Poland', region: 'Europe & Africa', tz: 'Europe/Warsaw' },
  { id: 'istanbul', name: 'Istanbul', country: 'Turkey', region: 'Europe & Africa', tz: 'Europe/Istanbul' },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', region: 'Europe & Africa', tz: 'Africa/Cairo' },
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', region: 'Europe & Africa', tz: 'Africa/Lagos' },
  { id: 'cape-town', name: 'Cape Town', country: 'South Africa', region: 'Europe & Africa', tz: 'Africa/Johannesburg' },

  // Oceania
  { id: 'adelaide', name: 'Adelaide', country: 'Australia', region: 'Oceania', tz: 'Australia/Adelaide' },
  { id: 'sydney', name: 'Sydney', country: 'Australia', region: 'Oceania', tz: 'Australia/Sydney' },
  { id: 'melbourne', name: 'Melbourne', country: 'Australia', region: 'Oceania', tz: 'Australia/Melbourne' },
  { id: 'auckland', name: 'Auckland', country: 'New Zealand', region: 'Oceania', tz: 'Pacific/Auckland' },
  { id: 'honolulu', name: 'Honolulu', country: 'USA', region: 'Oceania', tz: 'Pacific/Honolulu' },
];

export const SQUAD_PRESETS: SquadPreset[] = [
  {
    id: 'my-squad',
    label: 'My Squad (Tangerang · Pasadena · +4)',
    tagline: '6 friends grouped cleanly into 3 timezones (UTC+7, UTC+8, California)',
    hangoutTitle: 'Squad Hangout',
    durationMinutes: 60,
    vibe: 'weekends',
    places: [
      { city: 'Tangerang', tz: 'Asia/Jakarta' },
      { city: 'Bandung', tz: 'Asia/Jakarta' },
      { city: 'Ho Chi Minh', tz: 'Asia/Ho_Chi_Minh' },
      { city: 'Negeri Sembilan', tz: 'Asia/Kuala_Lumpur' },
      { city: 'Taipei', tz: 'Asia/Taipei' },
      { city: 'Pasadena, CA', tz: 'America/Los_Angeles' },
    ],
  },
  {
    id: 'global-triangle',
    label: 'SF · London · Tokyo',
    tagline: '3-continent friend group — try Fair Rotation on weekdays',
    hangoutTitle: 'Global Catch-Up',
    durationMinutes: 60,
    vibe: 'weekdays',
    places: [
      { city: 'San Francisco', tz: 'America/Los_Angeles' },
      { city: 'London', tz: 'Europe/London' },
      { city: 'Tokyo', tz: 'Asia/Tokyo' },
    ],
  },
  {
    id: 'apac-east',
    label: 'New York · Berlin · Bengaluru',
    tagline: 'Transatlantic + India gaming & call squad',
    hangoutTitle: 'Weekend Call',
    durationMinutes: 60,
    vibe: 'weekends',
    places: [
      { city: 'New York', tz: 'America/New_York' },
      { city: 'Berlin', tz: 'Europe/Berlin' },
      { city: 'Bengaluru', tz: 'Asia/Kolkata' },
    ],
  },
];
