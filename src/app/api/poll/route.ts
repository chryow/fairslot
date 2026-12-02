import { NextRequest, NextResponse } from 'next/server';
import {
  generatePollId,
  saveLivePoll,
} from '@/lib/poll-store';
import { isValidIanaTimeZone } from '@/lib/timezone-engine';
import type {
  LivePollRecord,
  PlaceEntry,
  PollVoter,
  ScheduleVibe,
  VoteChoice,
  ZoneWeight,
} from '@/lib/types';

const ALLOWED_DURATIONS = [30, 60, 120, 180];
const ALLOWED_WEIGHTS: ZoneWeight[] = ['must', 'core', 'optional'];
const ALLOWED_VOTES: VoteChoice[] = ['yes', 'stretch', 'no'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeText(val: unknown, fallback: string, maxLen: number): string {
  if (typeof val !== 'string') return fallback;
  const clean = val.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, maxLen);
  return clean || fallback;
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    const raw = (await request.text()).slice(0, 16_000);
    body = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawPlaces = Array.isArray(body.places) ? body.places : [];
  const places: PlaceEntry[] = rawPlaces
    .slice(0, 16)
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, idx) => {
      const tz = typeof p.tz === 'string' && isValidIanaTimeZone(p.tz) ? p.tz : 'UTC';
      const rawFs = typeof p.freeStart === 'number' && Number.isFinite(p.freeStart) ? p.freeStart : 10;
      const rawFe = typeof p.freeEnd === 'number' && Number.isFinite(p.freeEnd) ? p.freeEnd : 23;
      const freeStart = Math.max(0, Math.min(22, Math.round(rawFs * 2) / 2));
      const freeEnd = Math.max(freeStart + 1, Math.min(24, Math.round(rawFe * 2) / 2));
      const weight =
        typeof p.weight === 'string' && ALLOWED_WEIGHTS.includes(p.weight as ZoneWeight)
          ? (p.weight as ZoneWeight)
          : 'core';

      return {
        id: `lp-${idx + 1}`,
        city: sanitizeText(p.city, tz.split('/').pop()?.replace(/_/g, ' ') || 'UTC', 48),
        tz,
        freeStart,
        freeEnd,
        weight,
        noSleepGuardrail: p.noSleepGuardrail === true,
      };
    });

  if (places.length < 2) {
    return NextResponse.json(
      { error: 'At least 2 places are required to create a live poll.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawCandidates = Array.isArray(body.candidates) ? body.candidates : [];
  const candidates = rawCandidates
    .slice(0, 4)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n))
    .map((n) => ((Math.round(n / 30) * 30) % 1440 + 1440) % 1440);

  if (candidates.length === 0) {
    return NextResponse.json(
      { error: 'At least 1 candidate time slot is required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const rawVoters = Array.isArray(body.voters) ? body.voters : [];
  const voters: PollVoter[] = rawVoters
    .slice(0, 30)
    .filter((v): v is Record<string, unknown> => Boolean(v && typeof v === 'object'))
    .map((v, idx) => {
      const cleanVotes: Record<number, VoteChoice> = {};
      if (v.votes && typeof v.votes === 'object') {
        for (const [k, choice] of Object.entries(v.votes as Record<string, unknown>)) {
          const min = Number(k);
          if (
            Number.isInteger(min) &&
            min >= 0 &&
            min < 1440 &&
            typeof choice === 'string' &&
            ALLOWED_VOTES.includes(choice as VoteChoice)
          ) {
            cleanVotes[min] = choice as VoteChoice;
          }
        }
      }
      return {
        id: `lv-${idx + 1}`,
        label: sanitizeText(v.label, `Friend ${idx + 1}`, 32),
        votes: cleanVotes,
      };
    });

  const vibe: ScheduleVibe =
    body.vibe === 'auto' || body.vibe === 'weekdays' ? body.vibe : 'weekends';
  const duration =
    typeof body.duration === 'number' && ALLOWED_DURATIONS.includes(body.duration)
      ? body.duration
      : 60;
  const date =
    typeof body.date === 'string' && DATE_RE.test(body.date)
      ? body.date
      : new Date().toISOString().slice(0, 10);

  const id = generatePollId();
  const record: LivePollRecord = {
    id,
    createdAt: Date.now(),
    title: sanitizeText(body.title, 'Squad Hangout', 80),
    date,
    duration,
    vibe,
    candidates,
    places,
    voters,
  };

  try {
    const { storage } = await saveLivePoll(record);
    return NextResponse.json(
      { id, poll: record, storage, ttlDays: 7 },
      { status: 201, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create live poll.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
