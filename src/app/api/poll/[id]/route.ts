import { NextRequest, NextResponse } from 'next/server';
import {
  isValidPollId,
  loadLivePoll,
  saveLivePoll,
} from '@/lib/poll-store';
import type { PollVoter, VoteChoice } from '@/lib/types';

const ALLOWED_VOTES: VoteChoice[] = ['yes', 'stretch', 'no'];
const MAX_VOTERS = 40;

function sanitizeLabel(val: unknown): string {
  if (typeof val !== 'string') return 'Friend';
  const clean = val.replace(/[\x00-\x1F\x7F]/g, '').trim().slice(0, 32);
  return clean || 'Friend';
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidPollId(id)) {
    return NextResponse.json(
      { error: 'Invalid poll ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const { record, storage } = await loadLivePoll(id);
    if (!record) {
      return NextResponse.json(
        { error: 'Poll not found or expired (polls expire after 7 days).' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }
    return NextResponse.json(
      { poll: record, storage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to load poll.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!isValidPollId(id)) {
    return NextResponse.json(
      { error: 'Invalid poll ID.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  let body: { label?: unknown; votes?: Record<string, unknown> };
  try {
    const raw = (await request.text()).slice(0, 4096);
    body = JSON.parse(raw) as { label?: unknown; votes?: Record<string, unknown> };
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON payload.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  const label = sanitizeLabel(body.label);
  const cleanVotes: Record<number, VoteChoice> = {};
  if (body.votes && typeof body.votes === 'object') {
    for (const [k, choice] of Object.entries(body.votes)) {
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

  if (Object.keys(cleanVotes).length === 0) {
    return NextResponse.json(
      { error: 'At least one valid vote choice is required.' },
      { status: 400, headers: { 'Cache-Control': 'no-store' } }
    );
  }

  try {
    const { record } = await loadLivePoll(id);
    if (!record) {
      return NextResponse.json(
        { error: 'Poll not found or expired.' },
        { status: 404, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const existingIdx = record.voters.findIndex(
      (v) => v.label.toLowerCase() === label.toLowerCase()
    );
    const updatedVoter: PollVoter = {
      id: existingIdx >= 0 ? record.voters[existingIdx].id : `v-${Date.now()}`,
      label,
      votes: cleanVotes,
    };

    const nextVoters =
      existingIdx >= 0
        ? record.voters.map((v, idx) => (idx === existingIdx ? updatedVoter : v))
        : [...record.voters, updatedVoter].slice(-MAX_VOTERS);

    const updatedRecord = { ...record, voters: nextVoters };
    const { storage } = await saveLivePoll(updatedRecord);

    return NextResponse.json(
      { poll: updatedRecord, storage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to save vote.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
