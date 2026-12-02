import type { CityOption, TeamPreset } from './types';

export const GLOBAL_CITIES: CityOption[] = [
  // Americas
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
  { id: 'santiago', name: 'Santiago', country: 'Chile', region: 'Americas', tz: 'America/Santiago' },
  { id: 'sao-paulo', name: 'São Paulo', country: 'Brazil', region: 'Americas', tz: 'America/Sao_Paulo' },
  { id: 'buenos-aires', name: 'Buenos Aires', country: 'Argentina', region: 'Americas', tz: 'America/Argentina/Buenos_Aires' },
  { id: 'st-johns', name: 'St. John’s', country: 'Canada', region: 'Americas', tz: 'America/St_Johns' },

  // Europe & Africa
  { id: 'reykjavik', name: 'Reykjavík', country: 'Iceland', region: 'Europe & Africa', tz: 'Atlantic/Reykjavik' },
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
  { id: 'lagos', name: 'Lagos', country: 'Nigeria', region: 'Europe & Africa', tz: 'Africa/Lagos' },
  { id: 'cape-town', name: 'Cape Town', country: 'South Africa', region: 'Europe & Africa', tz: 'Africa/Johannesburg' },
  { id: 'cairo', name: 'Cairo', country: 'Egypt', region: 'Europe & Africa', tz: 'Africa/Cairo' },
  { id: 'helsinki', name: 'Helsinki', country: 'Finland', region: 'Europe & Africa', tz: 'Europe/Helsinki' },
  { id: 'istanbul', name: 'Istanbul', country: 'Turkey', region: 'Europe & Africa', tz: 'Europe/Istanbul' },
  { id: 'nairobi', name: 'Nairobi', country: 'Kenya', region: 'Europe & Africa', tz: 'Africa/Nairobi' },

  // Middle East & Asia
  { id: 'dubai', name: 'Dubai', country: 'UAE', region: 'Middle East & Asia', tz: 'Asia/Dubai' },
  { id: 'karachi', name: 'Karachi', country: 'Pakistan', region: 'Middle East & Asia', tz: 'Asia/Karachi' },
  { id: 'bengaluru', name: 'Bengaluru', country: 'India', region: 'Middle East & Asia', tz: 'Asia/Kolkata' },
  { id: 'mumbai', name: 'Mumbai', country: 'India', region: 'Middle East & Asia', tz: 'Asia/Kolkata' },
  { id: 'kathmandu', name: 'Kathmandu', country: 'Nepal', region: 'Middle East & Asia', tz: 'Asia/Kathmandu' },
  { id: 'bangkok', name: 'Bangkok', country: 'Thailand', region: 'Middle East & Asia', tz: 'Asia/Bangkok' },
  { id: 'jakarta', name: 'Jakarta', country: 'Indonesia', region: 'Middle East & Asia', tz: 'Asia/Jakarta' },
  { id: 'singapore', name: 'Singapore', country: 'Singapore', region: 'Middle East & Asia', tz: 'Asia/Singapore' },
  { id: 'hong-kong', name: 'Hong Kong', country: 'China', region: 'Middle East & Asia', tz: 'Asia/Hong_Kong' },
  { id: 'taipei', name: 'Taipei', country: 'Taiwan', region: 'Middle East & Asia', tz: 'Asia/Taipei' },
  { id: 'manila', name: 'Manila', country: 'Philippines', region: 'Middle East & Asia', tz: 'Asia/Manila' },
  { id: 'seoul', name: 'Seoul', country: 'South Korea', region: 'Middle East & Asia', tz: 'Asia/Seoul' },
  { id: 'tokyo', name: 'Tokyo', country: 'Japan', region: 'Middle East & Asia', tz: 'Asia/Tokyo' },

  // Oceania
  { id: 'adelaide', name: 'Adelaide', country: 'Australia', region: 'Oceania', tz: 'Australia/Adelaide' },
  { id: 'sydney', name: 'Sydney', country: 'Australia', region: 'Oceania', tz: 'Australia/Sydney' },
  { id: 'melbourne', name: 'Melbourne', country: 'Australia', region: 'Oceania', tz: 'Australia/Melbourne' },
  { id: 'auckland', name: 'Auckland', country: 'New Zealand', region: 'Oceania', tz: 'Pacific/Auckland' },
  { id: 'honolulu', name: 'Honolulu', country: 'USA', region: 'Oceania', tz: 'Pacific/Honolulu' },
];

export const TEAM_PRESETS: TeamPreset[] = [
  {
    id: 'impossible-triangle',
    label: 'SF · London · Tokyo',
    tagline: 'The 3-continent triangle — try Fair Rotation!',
    meetingTitle: 'Global Product Sync',
    durationMinutes: 45,
    members: [
      { name: 'Maya', city: 'San Francisco', tz: 'America/Los_Angeles', workStart: 9, workEnd: 17.5 },
      { name: 'Liam', city: 'London', tz: 'Europe/London', workStart: 9, workEnd: 17.5 },
      { name: 'Kenji', city: 'Tokyo', tz: 'Asia/Tokyo', workStart: 9.5, workEnd: 18 },
    ],
  },
  {
    id: 'eng-triad',
    label: 'NY · Berlin · Bengaluru',
    tagline: 'Transatlantic + India engineering standup',
    meetingTitle: 'Architecture Review',
    durationMinutes: 60,
    members: [
      { name: 'Elena', city: 'New York', tz: 'America/New_York', workStart: 9, workEnd: 17.5 },
      { name: 'Lukas', city: 'Berlin', tz: 'Europe/Berlin', workStart: 9, workEnd: 17.5 },
      { name: 'Priya', city: 'Bengaluru', tz: 'Asia/Kolkata', workStart: 10, workEnd: 18.5 },
    ],
  },
  {
    id: 'pacific-rim',
    label: 'Seattle · Singapore · Sydney',
    tagline: 'APAC & West Coast design critique',
    meetingTitle: 'Design Critique',
    durationMinutes: 45,
    members: [
      { name: 'Devon', city: 'Seattle', tz: 'America/Los_Angeles', workStart: 9, workEnd: 17.5 },
      { name: 'Wei', city: 'Singapore', tz: 'Asia/Singapore', workStart: 9, workEnd: 18 },
      { name: 'Chloe', city: 'Sydney', tz: 'Australia/Sydney', workStart: 9, workEnd: 17.5 },
      { name: 'Min-ji', city: 'Seoul', tz: 'Asia/Seoul', workStart: 9.5, workEnd: 18 },
    ],
  },
  {
    id: 'americas-eu',
    label: 'Austin · São Paulo · Dublin · Warsaw',
    tagline: '4-city Atlantic overlap',
    meetingTitle: 'Weekly All-Hands',
    durationMinutes: 30,
    members: [
      { name: 'Jordan', city: 'Austin', tz: 'America/Chicago', workStart: 9, workEnd: 17.5 },
      { name: 'Camila', city: 'São Paulo', tz: 'America/Sao_Paulo', workStart: 9, workEnd: 18 },
      { name: 'Cormac', city: 'Dublin', tz: 'Europe/Dublin', workStart: 9, workEnd: 17.5 },
      { name: 'Zofia', city: 'Warsaw', tz: 'Europe/Warsaw', workStart: 9, workEnd: 17.5 },
    ],
  },
];
