'use client';

import React, { useMemo, useState } from 'react';
import { formatClock, formatGroupLabel } from '@/lib/timezone-engine';
import type {
  PollVoter,
  SlotEvaluation,
  TimezoneGroup,
  VoteChoice,
} from '@/lib/types';

interface PollPanelProps {
  groups: TimezoneGroup[];
  candidates: SlotEvaluation[];
  voters: PollVoter[];
  use24h: boolean;
  livePollId: string | null;
  livePollStorage: 'redis' | 'memory' | null;
  livePollBusy: boolean;
  onAddVote: (label: string, votes: Record<number, VoteChoice>) => void;
  onRemoveVoter: (voterId: string) => void;
  onMergePollLink: (rawLink: string) => void;
  onPickWinningSlot: (utcMinute: number) => void;
  onCopyPollLink: () => void;
  onCreateLivePoll: () => void;
  onRefreshLivePoll: () => void;
}

const VOTE_POINTS: Record<VoteChoice, number> = {
  yes: 2,
  stretch: 1,
  no: -2,
};

export function PollPanel({
  groups,
  candidates,
  voters,
  use24h,
  livePollId,
  livePollStorage,
  livePollBusy,
  onAddVote,
  onRemoveVoter,
  onMergePollLink,
  onPickWinningSlot,
  onCopyPollLink,
  onCreateLivePoll,
  onRefreshLivePoll,
}: PollPanelProps) {
  const [voterLabel, setVoterLabel] = useState(groups[0]?.primaryCity ?? 'Me');
  const [draftVotes, setDraftVotes] = useState<Record<number, VoteChoice>>({});
  const [mergeInput, setMergeInput] = useState('');

  const tallies = useMemo(() => {
    return candidates.map((slot) => {
      let yes = 0;
      let stretch = 0;
      let no = 0;
      let points = 0;
      for (const voter of voters) {
        const choice = voter.votes[slot.utcStartMinute];
        if (choice === 'yes') yes++;
        else if (choice === 'stretch') stretch++;
        else if (choice === 'no') no++;
        if (choice) points += VOTE_POINTS[choice];
      }
      return {
        utcStartMinute: slot.utcStartMinute,
        yes,
        stretch,
        no,
        points,
      };
    });
  }, [candidates, voters]);

  const bestTally = useMemo(() => {
    if (voters.length === 0 || tallies.length === 0) return null;
    return [...tallies].sort((a, b) => b.points - a.points || b.yes - a.yes)[0];
  }, [tallies, voters.length]);

  const setChoice = (utcMin: number, choice: VoteChoice) => {
    setDraftVotes((prev) => ({ ...prev, [utcMin]: choice }));
  };

  const handleSubmitVote = (e: React.FormEvent) => {
    e.preventDefault();
    const resolvedVotes: Record<number, VoteChoice> = {};
    candidates.forEach((c) => {
      resolvedVotes[c.utcStartMinute] = draftVotes[c.utcStartMinute] ?? 'yes';
    });
    onAddVote(voterLabel.trim() || 'Friend', resolvedVotes);
    setDraftVotes({});
  };

  const handleMergeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!mergeInput.trim()) return;
    onMergePollLink(mergeInput.trim());
    setMergeInput('');
  };

  return (
    <div className="poll-wrap">
      {livePollId && (
        <div className="live-poll-bar">
          <span>
            <strong>Live Poll #{livePollId}</strong>{' '}
            <span className="mono" style={{ fontSize: 11, opacity: 0.8 }}>
              ({livePollStorage === 'redis' ? 'Redis · 7d TTL' : 'Live session · 7d TTL'})
            </span>
          </span>
          <button
            id="btn-refresh-live-poll"
            type="button"
            className="btn btn-secondary btn-xs"
            disabled={livePollBusy}
            onClick={onRefreshLivePoll}
          >
            {livePollBusy ? 'Syncing…' : 'Refresh Votes'}
          </button>
        </div>
      )}

      <div className="poll-candidates-grid">
        {candidates.map((slot, idx) => {
          const tally = tallies[idx];
          const isWinner =
            bestTally !== null &&
            bestTally.utcStartMinute === slot.utcStartMinute &&
            bestTally.points > 0;
          const activeChoice = draftVotes[slot.utcStartMinute] ?? 'yes';

          return (
            <div
              key={slot.utcStartMinute}
              className={`poll-card ${isWinner ? 'poll-card--winner' : ''}`}
            >
              <div className="week-card-head">
                <span className="week-badge">
                  Option {idx + 1}
                  {isWinner && <span className="winner-pill">Leading</span>}
                </span>
                <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
                  {slot.fairnessScore}/100
                </span>
              </div>

              <div className="slot-choice-times">
                {slot.groups.map((ev, gIdx) => (
                  <div
                    key={ev.groupId}
                    style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}
                  >
                    <span className="truncate-label">
                      {groups[gIdx] ? formatGroupLabel(groups[gIdx]) : ''}
                    </span>
                    <span className="mono">
                      {ev.start.weekday} {formatClock(ev.start.hour, ev.start.minute, use24h)}
                    </span>
                  </div>
                ))}
              </div>

              <div className="vote-btn-row" role="group" aria-label={`Vote for option ${idx + 1}`}>
                {(
                  [
                    { id: 'yes', label: '✓ Works' },
                    { id: 'stretch', label: '~ Stretch' },
                    { id: 'no', label: '✕ Nope' },
                  ] as Array<{ id: VoteChoice; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    className={`vote-btn vote-btn--${opt.id} ${
                      activeChoice === opt.id ? 'vote-btn--selected' : ''
                    }`}
                    onClick={() => setChoice(slot.utcStartMinute, opt.id)}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {voters.length > 0 && tally && (
                <div className="poll-tally-line mono">
                  <span>✓ {tally.yes}</span>
                  <span>~ {tally.stretch}</span>
                  <span>✕ {tally.no}</span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs"
                    style={{ height: 22, padding: '0 6px', marginLeft: 'auto' }}
                    onClick={() => onPickWinningSlot(slot.utcStartMinute)}
                  >
                    Lock
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <form className="poll-submit-bar" onSubmit={handleSubmitVote}>
        <input
          id="input-poll-voter"
          type="text"
          className="field-input"
          style={{ width: 145, height: 32 }}
          placeholder="Your place / tag"
          value={voterLabel}
          onChange={(e) => setVoterLabel(e.target.value)}
        />
        <button
          id="btn-submit-vote"
          type="submit"
          className="btn btn-primary btn-xs"
          style={{ height: 32 }}
          disabled={livePollBusy}
        >
          {livePollId ? 'Submit Live Vote' : 'Record Vote'}
        </button>
        <button
          id="btn-create-live-poll"
          type="button"
          className="btn btn-secondary btn-xs"
          style={{ height: 32 }}
          disabled={livePollBusy}
          onClick={onCreateLivePoll}
          title="Creates a short /?poll=ID link synced via /api/poll (7-day TTL)"
        >
          {livePollId ? 'Copy Live Link' : 'Create Live Link'}
        </button>
        <button
          id="btn-copy-poll-link"
          type="button"
          className="btn btn-ghost btn-xs"
          style={{ height: 32 }}
          onClick={onCopyPollLink}
          title="Zero-database #s= hash link"
        >
          #Hash Link
        </button>
      </form>

      {voters.length > 0 && (
        <div className="voter-chips">
          {voters.map((v) => (
            <span key={v.id} className="place-chip">
              <strong>{v.label}</strong>
              {!livePollId && (
                <button
                  type="button"
                  className="place-chip-rm"
                  onClick={() => onRemoveVoter(v.id)}
                  aria-label={`Remove vote from ${v.label}`}
                >
                  ×
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      {!livePollId && (
        <form className="poll-merge-bar" onSubmit={handleMergeSubmit}>
          <input
            id="input-merge-poll"
            type="text"
            className="field-input"
            style={{ flex: 1, height: 30, fontSize: 12 }}
            placeholder="Paste a friend’s #s=... poll link to merge their votes locally…"
            value={mergeInput}
            onChange={(e) => setMergeInput(e.target.value)}
          />
          <button type="submit" className="btn btn-secondary btn-xs" style={{ height: 30 }}>
            Merge Votes
          </button>
        </form>
      )}
    </div>
  );
}
