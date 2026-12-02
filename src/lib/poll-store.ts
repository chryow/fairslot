import crypto from 'node:crypto';
import type { LivePollRecord } from './types';

const POLL_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days auto-expiry
const MAX_MEMORY_POLLS = 300;
const POLL_ID_RE = /^[A-Za-z0-9_-]{6,16}$/;

interface MemoryEntry {
  record: LivePollRecord;
  expiresAt: number;
}

// Persist across Next.js dev HMR reloads in single-instance memory fallback
const globalStore = globalThis as unknown as {
  __fairslotPollCache?: Map<string, MemoryEntry>;
};
const memoryPolls = globalStore.__fairslotPollCache ?? new Map<string, MemoryEntry>();
globalStore.__fairslotPollCache = memoryPolls;

function getRedisCredentials(): { url: string; token: string } | null {
  const url =
    process.env.UPSTASH_REDIS_REST_URL?.trim() ||
    process.env.KV_REST_API_URL?.trim() ||
    '';
  const token =
    process.env.UPSTASH_REDIS_REST_TOKEN?.trim() ||
    process.env.KV_REST_API_TOKEN?.trim() ||
    '';
  if (!url || !token) return null;
  return { url: url.replace(/\/+$/, ''), token };
}

export function getPollStorageMode(): 'redis' | 'memory' {
  return getRedisCredentials() ? 'redis' : 'memory';
}

export function isValidPollId(id: string): boolean {
  return POLL_ID_RE.test(id);
}

export function generatePollId(): string {
  return crypto.randomBytes(6).toString('base64url');
}

function pollKey(id: string): string {
  return `fairslot:poll:${id}`;
}

function pruneMemoryCache() {
  const now = Date.now();
  for (const [key, entry] of memoryPolls.entries()) {
    if (entry.expiresAt <= now) {
      memoryPolls.delete(key);
    }
  }
  while (memoryPolls.size >= MAX_MEMORY_POLLS) {
    const oldestKey = memoryPolls.keys().next().value;
    if (!oldestKey) break;
    memoryPolls.delete(oldestKey);
  }
}

export async function saveLivePoll(
  record: LivePollRecord
): Promise<{ storage: 'redis' | 'memory' }> {
  const creds = getRedisCredentials();
  const serialized = JSON.stringify(record);

  if (creds) {
    const res = await fetch(`${creds.url}/pipeline`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${creds.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify([['SET', pollKey(record.id), serialized, 'EX', POLL_TTL_SECONDS]]),
    });
    if (!res.ok) {
      throw new Error(`Redis save failed (${res.status})`);
    }
    return { storage: 'redis' };
  }

  pruneMemoryCache();
  memoryPolls.set(record.id, {
    record,
    expiresAt: Date.now() + POLL_TTL_SECONDS * 1000,
  });
  return { storage: 'memory' };
}

export async function loadLivePoll(
  id: string
): Promise<{ record: LivePollRecord | null; storage: 'redis' | 'memory' }> {
  if (!isValidPollId(id)) {
    return { record: null, storage: getPollStorageMode() };
  }

  const creds = getRedisCredentials();
  if (creds) {
    const res = await fetch(`${creds.url}/get/${encodeURIComponent(pollKey(id))}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${creds.token}`,
      },
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new Error(`Redis read failed (${res.status})`);
    }
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return { record: null, storage: 'redis' };
    return {
      record: JSON.parse(data.result) as LivePollRecord,
      storage: 'redis',
    };
  }

  const entry = memoryPolls.get(id);
  if (!entry || entry.expiresAt <= Date.now()) {
    memoryPolls.delete(id);
    return { record: null, storage: 'memory' };
  }
  return { record: entry.record, storage: 'memory' };
}
