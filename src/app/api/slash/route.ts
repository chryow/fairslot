import { NextRequest, NextResponse } from 'next/server';
import { parseFairSlotCommand } from '@/lib/command-parser';
import { formatChatInvite } from '@/lib/exports';
import {
  evaluateFullDay,
  findBestSingleSlots,
  groupPlacesByTimezone,
  solveFairRotation,
} from '@/lib/timezone-engine';

const MAX_BODY_CHARS = 2000;

function todayUtcIso(): string {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(
    2,
    '0'
  )}-${String(now.getUTCDate()).padStart(2, '0')}`;
}

function runSlashQuery(rawText: string, dateParam?: string | null) {
  const text = rawText.trim().slice(0, 500);
  if (!text) {
    return {
      status: 200,
      payload: {
        response_type: 'ephemeral',
        text: 'Usage: `/fairslot Tangerang Bandung HCMC Negeri Sembilan Taipei Pasadena 1h weekdays rotate-2`',
      },
    };
  }

  const parsed = parseFairSlotCommand(text);
  if (parsed.places.length < 2) {
    return {
      status: 400,
      payload: {
        response_type: 'ephemeral',
        text: `Need at least 2 recognized places (matched ${parsed.places.length}). Example: \`/fairslot Tangerang Pasadena Taipei 1h weekends\``,
        unmatchedTokens: parsed.unmatchedTokens,
      },
    };
  }

  const dateStr =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayUtcIso();
  const groups = groupPlacesByTimezone(parsed.places, dateStr);
  const allSlots = evaluateFullDay(
    groups,
    dateStr,
    parsed.durationMinutes,
    [],
    parsed.vibe === 'auto'
  );
  const bestSlot = findBestSingleSlots(allSlots, 1)[0];

  const cycleWeeks =
    parsed.mode === 'rotate-4'
      ? 4
      : parsed.mode === 'rotate-3'
      ? 3
      : parsed.mode === 'rotate-2'
      ? 2
      : null;

  const rotation = cycleWeeks ? solveFairRotation(groups, allSlots, cycleWeeks) : null;

  const summary = formatChatInvite(
    'Squad Hangout',
    dateStr,
    groups,
    parsed.mode,
    bestSlot,
    rotation,
    false
  );

  return {
    status: 200,
    payload: {
      response_type: 'in_channel',
      text: summary,
      meta: {
        date: dateStr,
        durationMinutes: parsed.durationMinutes,
        vibe: parsed.vibe,
        mode: parsed.mode,
        timezoneGroups: groups.length,
        fairnessScore: rotation ? rotation.minGroupCycleAverage : bestSlot.fairnessScore,
        unmatchedTokens: parsed.unmatchedTokens,
      },
    },
  };
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q') ?? '';
  const date = request.nextUrl.searchParams.get('date');
  const { status, payload } = runSlashQuery(q, date);
  return NextResponse.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function POST(request: NextRequest) {
  const contentType = request.headers.get('content-type') || '';
  let text = '';
  let date: string | null = null;

  try {
    const rawBody = (await request.text()).slice(0, MAX_BODY_CHARS);
    if (contentType.includes('application/x-www-form-urlencoded')) {
      const form = new URLSearchParams(rawBody);
      text = form.get('text') ?? '';
      date = form.get('date');
    } else {
      const json = JSON.parse(rawBody) as { text?: string; date?: string };
      text = typeof json.text === 'string' ? json.text : '';
      date = typeof json.date === 'string' ? json.date : null;
    }
  } catch {
    return NextResponse.json(
      { response_type: 'ephemeral', text: 'Invalid request payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const { status, payload } = runSlashQuery(text, date);
  return NextResponse.json(payload, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}
