'use client';

import React from 'react';
import { formatClock } from '@/lib/timezone-engine';
import type { RotationPlan, SlotEvaluation, TeamMember } from '@/lib/types';

interface FairnessPanelProps {
  members: TeamMember[];
  mode: 'single' | 'rotate-2' | 'rotate-3';
  use24h: boolean;
  utcStartMinute: number;
  activeSlot: SlotEvaluation;
  topSlots: SlotEvaluation[];
  rotation2: RotationPlan;
  rotation3: RotationPlan;
  onSelectUtcMinute: (utcMinute: number) => void;
  onSwitchMode: (mode: 'single' | 'rotate-2' | 'rotate-3') => void;
}

function barColor(score: number): string {
  if (score >= 82) return 'var(--band-core-bar)';
  if (score >= 60) return 'var(--band-stretch-bar)';
  if (score >= 35) return 'var(--band-edge-bar)';
  return 'var(--band-night-bar)';
}

const WEEK_COLORS = ['var(--week-1)', 'var(--week-2)', 'var(--week-3)'];

export function FairnessPanel({
  members,
  mode,
  use24h,
  utcStartMinute,
  activeSlot,
  topSlots,
  rotation2,
  rotation3,
  onSelectUtcMinute,
  onSwitchMode,
}: FairnessPanelProps) {
  const activeRotation =
    mode === 'rotate-2' ? rotation2 : mode === 'rotate-3' ? rotation3 : null;

  return (
    <section className="panel-card" aria-label="Fairness and rotation analysis">
      <div className="panel-header">
        <h2 className="panel-title">
          {activeRotation
            ? `${activeRotation.cycleWeeks}-Week Fair Rotation Plan`
            : 'Top Overlap Windows & Equity Check'}
        </h2>
        <div className="segmented" role="tablist" aria-label="Scheduling mode">
          <button
            id="mode-single"
            type="button"
            role="tab"
            aria-selected={mode === 'single'}
            className={`segmented-item ${
              mode === 'single' ? 'segmented-item--active' : ''
            }`}
            onClick={() => onSwitchMode('single')}
          >
            Fixed Time
          </button>
          <button
            id="mode-rotate-2"
            type="button"
            role="tab"
            aria-selected={mode === 'rotate-2'}
            className={`segmented-item ${
              mode === 'rotate-2' ? 'segmented-item--active' : ''
            }`}
            onClick={() => onSwitchMode('rotate-2')}
          >
            2-Wk Rotate
          </button>
          <button
            id="mode-rotate-3"
            type="button"
            role="tab"
            aria-selected={mode === 'rotate-3'}
            className={`segmented-item ${
              mode === 'rotate-3' ? 'segmented-item--active' : ''
            }`}
            onClick={() => onSwitchMode('rotate-3')}
          >
            3-Wk Rotate
          </button>
        </div>
      </div>

      <div className="panel-body">
        {mode === 'single' ? (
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
                          fontSize: 12,
                          fontWeight: 700,
                          color: barColor(slot.fairnessScore),
                        }}
                      >
                        {slot.fairnessScore}/100
                      </span>
                    </div>
                    <div className="slot-choice-times">
                      {slot.members.slice(0, 4).map((ev, mIdx) => (
                        <div
                          key={ev.memberId}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <span>{members[mIdx]?.city}</span>
                          <span className="mono">
                            {formatClock(ev.start.hour, ev.start.minute, use24h)}
                          </span>
                        </div>
                      ))}
                      {slot.members.length > 4 && (
                        <span style={{ color: 'var(--ink-muted)', fontSize: 11 }}>
                          +{slot.members.length - 4} more cities
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {rotation2.equityGainVsBestSingle >= 8 && (
              <div className="nudge-banner">
                <div className="nudge-copy">
                  <span className="nudge-title">
                    Impossible triangle? Share the awkward hour fairly.
                  </span>
                  <span className="nudge-desc">
                    Switching to a 2-week rotation lifts your most-burdened teammate by{' '}
                    <strong>+{rotation2.equityGainVsBestSingle} pts</strong> (from{' '}
                    {topSlots[0]?.minComfort ?? 0} → {rotation2.minMemberCycleAverage}
                    /100).
                  </span>
                </div>
                <button
                  id="btn-try-rotation-nudge"
                  type="button"
                  className="btn btn-primary btn-xs"
                  style={{ height: 32 }}
                  onClick={() => onSwitchMode('rotate-2')}
                >
                  Preview 2-Week Rotation
                </button>
              </div>
            )}

            <div>
              <div
                style={{
                  fontSize: 11.5,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  color: 'var(--ink-muted)',
                  marginBottom: 8,
                }}
              >
                Selected Slot Comfort Breakdown
              </div>
              <div className="balance-list">
                {activeSlot.members.map((ev, idx) => (
                  <div key={ev.memberId} className="balance-item">
                    <span className="balance-name">
                      {members[idx]?.name}{' '}
                      <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                        · {members[idx]?.city}
                      </span>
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
                ))}
              </div>
            </div>
          </>
        ) : activeRotation ? (
          <>
            <div className="rotation-weeks-grid">
              {activeRotation.slots.map((slot, wIdx) => (
                <div key={slot.utcStartMinute} className="week-card">
                  <div className="week-card-head">
                    <span className="week-badge">
                      <span
                        className="week-dot"
                        style={{ backgroundColor: WEEK_COLORS[wIdx] }}
                      />
                      Week {wIdx + 1}
                    </span>
                    <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
                      Avg {slot.teamAverage}
                    </span>
                  </div>

                  {slot.members.map((ev, idx) => (
                    <div key={ev.memberId} className="week-member-row">
                      <span>{members[idx]?.name}</span>
                      <span className="mono" style={{ fontSize: 11.5 }}>
                        {formatClock(ev.start.hour, ev.start.minute, use24h)}{' '}
                        <span style={{ color: barColor(ev.comfort), fontWeight: 700 }}>
                          ({ev.comfort})
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              ))}
            </div>

            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 8,
                }}
              >
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    color: 'var(--ink-muted)',
                  }}
                >
                  Per-Person Cycle Fairness Balance
                </span>
                <span className="mono" style={{ fontSize: 11.5, color: 'var(--band-core-ink)' }}>
                  Cycle avg {activeRotation.overallCycleAverage}/100
                </span>
              </div>

              <div className="balance-list">
                {members.map((member) => {
                  const avg = activeRotation.perMemberCycleAverage[member.id] ?? 0;
                  return (
                    <div key={member.id} className="balance-item">
                      <span className="balance-name">
                        {member.name}{' '}
                        <span style={{ fontWeight: 400, color: 'var(--ink-muted)' }}>
                          · {member.city}
                        </span>
                      </span>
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
