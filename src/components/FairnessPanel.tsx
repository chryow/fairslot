'use client';

import React from 'react';
import { formatClock, formatGroupLabel } from '@/lib/timezone-engine';
import type {
  PollVoter,
  RotationCadence,
  RotationPlan,
  ScheduleMode,
  SlotEvaluation,
  TimezoneGroup,
  VoteChoice,
} from '@/lib/types';
import { PollPanel } from './PollPanel';

interface FairnessPanelProps {
  groups: TimezoneGroup[];
  mode: ScheduleMode;
  cadence: RotationCadence;
  use24h: boolean;
  utcStartMinute: number;
  activeSlot: SlotEvaluation;
  topSlots: SlotEvaluation[];
  activeRotation: RotationPlan | null;
  rotation2: RotationPlan;
  hasCustomWeekPins: boolean;
  pollCandidates: SlotEvaluation[];
  pollVoters: PollVoter[];
  livePollId: string | null;
  livePollStorage: 'redis' | 'memory' | null;
  livePollBusy: boolean;
  onSelectUtcMinute: (utcMinute: number) => void;
  onSwitchMode: (mode: ScheduleMode) => void;
  onChangeCadence: (cadence: RotationCadence) => void;
  onNudgeRotationWeek: (weekIdx: number, deltaMinutes: number) => void;
  onResetRotationPins: () => void;
  onAddPollVote: (label: string, votes: Record<number, VoteChoice>) => void;
  onRemovePollVoter: (voterId: string) => void;
  onMergePollLink: (rawLink: string) => void;
  onCopyPollLink: () => void;
  onCreateLivePoll: () => void;
  onRefreshLivePoll: () => void;
}

function barColor(score: number): string {
  if (score >= 82) return 'var(--band-core-bar)';
  if (score >= 60) return 'var(--band-stretch-bar)';
  if (score >= 35) return 'var(--band-edge-bar)';
  return 'var(--band-night-bar)';
}

const WEEK_COLORS = ['var(--week-1)', 'var(--week-2)', 'var(--week-3)', 'var(--week-4)'];

export function FairnessPanel({
  groups,
  mode,
  cadence,
  use24h,
  utcStartMinute,
  activeSlot,
  topSlots,
  activeRotation,
  rotation2,
  hasCustomWeekPins,
  pollCandidates,
  pollVoters,
  livePollId,
  livePollStorage,
  livePollBusy,
  onSelectUtcMinute,
  onSwitchMode,
  onChangeCadence,
  onNudgeRotationWeek,
  onResetRotationPins,
  onAddPollVote,
  onRemovePollVoter,
  onMergePollLink,
  onCopyPollLink,
  onCreateLivePoll,
  onRefreshLivePoll,
}: FairnessPanelProps) {
  const isRotMode = mode === 'rotate-2' || mode === 'rotate-3' || mode === 'rotate-4';

  return (
    <section className="panel-card" aria-label="Fairness, rotation, and squad poll">
      <div className="panel-header">
        <h2 className="panel-title">
          {mode === 'poll'
            ? 'Async Squad Poll'
            : isRotMode && activeRotation
            ? `${activeRotation.cycleWeeks}-Slot Fair Rotation`
            : 'Best Hangout Windows'}
        </h2>
        <div className="segmented" role="tablist" aria-label="Scheduling mode">
          {(
            [
              { id: 'single', label: 'Fixed' },
              { id: 'rotate-2', label: '2-Wk' },
              { id: 'rotate-3', label: '3-Wk' },
              { id: 'rotate-4', label: '4-Wk' },
              { id: 'poll', label: 'Poll' },
            ] as Array<{ id: ScheduleMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              id={`mode-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={mode === tab.id}
              className={`segmented-item ${
                mode === tab.id ? 'segmented-item--active' : ''
              }`}
              onClick={() => onSwitchMode(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <div className="panel-body">
        {mode === 'poll' ? (
          <PollPanel
            groups={groups}
            candidates={pollCandidates}
            voters={pollVoters}
            use24h={use24h}
            livePollId={livePollId}
            livePollStorage={livePollStorage}
            livePollBusy={livePollBusy}
            onAddVote={onAddPollVote}
            onRemoveVoter={onRemovePollVoter}
            onMergePollLink={onMergePollLink}
            onPickWinningSlot={(utcMin) => {
              onSelectUtcMinute(utcMin);
              onSwitchMode('single');
            }}
            onCopyPollLink={onCopyPollLink}
            onCreateLivePoll={onCreateLivePoll}
            onRefreshLivePoll={onRefreshLivePoll}
          />
        ) : mode === 'single' ? (
          <>
            <div className="slot-rank-grid">
              {topSlots.map((slot, idx) => {
                const isSelected = slot.utcStartMinute === utcStartMinute;
                return (
                  <button
                    key={slot.utcStartMinute}
                    id={`btn-top-slot-${idx + 1}`}
                    type="button"
                    className={`slot-choice ${isSelected ? 'slot-choice--active' : ''}`}
                    onClick={() => onSelectUtcMinute(slot.utcStartMinute)}
                  >
                    <div className="slot-choice-top">
                      <span className="slot-rank-label">
                        {idx === 0 ? 'Best Fit' : `Option #${idx + 1}`}
                      </span>
                      <span
                        className="mono"
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          color: barColor(slot.fairnessScore),
                        }}
                      >
                        {slot.fairnessScore}/100
                      </span>
                    </div>
                    <div className="slot-choice-times">
                      {slot.groups.slice(0, 4).map((ev, gIdx) => {
                        const g = groups[gIdx];
                        return (
                          <div
                            key={ev.groupId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              gap: 6,
                            }}
                          >
                            <span className="truncate-label">
                              {g ? formatGroupLabel(g) : ''}
                            </span>
                            <span className="mono">
                              {formatClock(ev.start.hour, ev.start.minute, use24h)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </button>
                );
              })}
            </div>

            {rotation2.equityGainVsBestSingle >= 8 && (
              <div className="nudge-banner">
                <div className="nudge-copy">
                  <span className="nudge-title">
                    Tough time split? Rotate weekly so nobody always stays up late.
                  </span>
                  <span className="nudge-desc">
                    A 2-week rotation lifts the toughest timezone by{' '}
                    <strong>+{rotation2.equityGainVsBestSingle} pts</strong> (
                    {topSlots[0]?.minComfort ?? 0} → {rotation2.minGroupCycleAverage}
                    /100).
                  </span>
                </div>
                <button
                  id="btn-try-rotation-nudge"
                  type="button"
                  className="btn btn-primary btn-xs"
                  style={{ height: 30 }}
                  onClick={() => onSwitchMode('rotate-2')}
                >
                  Try 2-Wk Rotate
                </button>
              </div>
            )}

            <div>
              <div className="section-kicker">Comfort by Timezone</div>
              <div className="balance-list">
                {activeSlot.groups.map((ev, idx) => {
                  const g = groups[idx];
                  return (
                    <div
                      key={ev.groupId}
                      className="balance-item"
                      title={g ? formatGroupLabel(g, true) : undefined}
                    >
                      <span className="balance-name">
                        {g ? formatGroupLabel(g) : ''}
                      </span>
                      <div className="balance-track">
                        <div
                          className="balance-fill"
                          style={{
                            width: `${Math.max(4, ev.comfort)}%`,
                            backgroundColor: barColor(ev.comfort),
                          }}
                        />
                      </div>
                      <span className="balance-score">{ev.comfort}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : activeRotation ? (
          <>
            <div className="rotation-meta-row">
              <div className="segmented" role="group" aria-label="Rotation cadence">
                <button
                  id="btn-cadence-weekly"
                  type="button"
                  className={`segmented-item ${
                    cadence === 'weekly' ? 'segmented-item--active' : ''
                  }`}
                  onClick={() => onChangeCadence('weekly')}
                >
                  Weekly
                </button>
                <button
                  id="btn-cadence-biweekly"
                  type="button"
                  className={`segmented-item ${
                    cadence === 'biweekly' ? 'segmented-item--active' : ''
                  }`}
                  onClick={() => onChangeCadence('biweekly')}
                >
                  Every 2 wks
                </button>
              </div>

              {hasCustomWeekPins && (
                <button
                  id="btn-reset-pins"
                  type="button"
                  className="btn btn-ghost btn-xs"
                  onClick={onResetRotationPins}
                >
                  Reset custom tweaks
                </button>
              )}
            </div>

            <div className="rotation-weeks-grid">
              {activeRotation.slots.map((slot, wIdx) => (
                <div key={`${wIdx}-${slot.utcStartMinute}`} className="week-card">
                  <div className="week-card-head">
                    <span className="week-badge">
                      <span
                        className="week-dot"
                        style={{ backgroundColor: WEEK_COLORS[wIdx % 4] }}
                      />
                      Week {wIdx + 1}
                    </span>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                      <button
                        type="button"
                        className="micro-btn mono"
                        onClick={() => onNudgeRotationWeek(wIdx, -30)}
                        title="Shift this week 30m earlier"
                        aria-label={`Shift week ${wIdx + 1} 30 minutes earlier`}
                      >
                        −
                      </button>
                      <button
                        type="button"
                        className="micro-btn mono"
                        onClick={() => onNudgeRotationWeek(wIdx, 30)}
                        title="Shift this week 30m later"
                        aria-label={`Shift week ${wIdx + 1} 30 minutes later`}
                      >
                        +
                      </button>
                    </div>
                  </div>

                  {slot.groups.map((ev, idx) => {
                    const g = groups[idx];
                    return (
                      <div key={ev.groupId} className="week-member-row">
                        <span className="truncate-label">
                          {g ? formatGroupLabel(g) : ''}
                        </span>
                        <span className="mono" style={{ fontSize: 11 }}>
                          {formatClock(ev.start.hour, ev.start.minute, use24h)}{' '}
                          <span style={{ color: barColor(ev.comfort), fontWeight: 700 }}>
                            ({ev.comfort})
                          </span>
                        </span>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 6,
                }}
              >
                <span className="section-kicker" style={{ marginBottom: 0 }}>
                  Cycle Fairness Balance
                </span>
                <span
                  className="mono"
                  style={{ fontSize: 11, color: 'var(--band-core-ink)' }}
                >
                  Avg {activeRotation.overallCycleAverage}/100
                </span>
              </div>

              <div className="balance-list">
                {groups.map((group) => {
                  const avg = activeRotation.perGroupCycleAverage[group.id] ?? 0;
                  return (
                    <div
                      key={group.id}
                      className="balance-item"
                      title={formatGroupLabel(group, true)}
                    >
                      <span className="balance-name">{formatGroupLabel(group)}</span>
                      <div className="balance-track">
                        <div
                          className="balance-fill"
                          style={{
                            width: `${Math.max(4, avg)}%`,
                            backgroundColor: barColor(avg),
                          }}
                        />
                      </div>
                      <span className="balance-score">{avg}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </section>
  );
}
