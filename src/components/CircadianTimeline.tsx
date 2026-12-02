'use client';

import React, { useMemo, useRef, useState } from 'react';
import { GLOBAL_CITIES } from '@/lib/cities';
import {
  evaluateLocalInstant,
  formatClock,
  formatHourShort,
  getLocalTimeInfo,
  getUtcTimestamp,
} from '@/lib/timezone-engine';
import type {
  CircadianBand,
  CityOption,
  RotationPlan,
  SlotEvaluation,
  TeamMember,
} from '@/lib/types';

interface CircadianTimelineProps {
  members: TeamMember[];
  dateStr: string;
  durationMinutes: number;
  utcStartMinute: number;
  use24h: boolean;
  mode: 'single' | 'rotate-2' | 'rotate-3';
  allSlots: SlotEvaluation[];
  activeSlot: SlotEvaluation;
  rotation: RotationPlan | null;
  onChangeUtcMinute: (utcMinute: number) => void;
  onUpdateMember: (id: string, patch: Partial<TeamMember>) => void;
  onRemoveMember: (id: string) => void;
  onAddMember: (name: string, city: CityOption) => void;
  onAddLocalTimezone: () => void;
  onSnapToBest: () => void;
}

const WORK_HOUR_OPTIONS = [
  6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13, 14, 15, 16, 16.5, 17, 17.5,
  18, 18.5, 19, 19.5, 20, 21,
];

function bandClass(band: CircadianBand): string {
  if (band === 'core') return 'core';
  if (band === 'stretch-early' || band === 'stretch-late') return 'stretch';
  if (band === 'early' || band === 'evening') return 'edge';
  return 'night';
}

function scoreColorVar(score: number): string {
  if (score >= 82) return 'var(--band-core-bar)';
  if (score >= 60) return 'var(--band-stretch-bar)';
  if (score >= 35) return 'var(--band-edge-bar)';
  return 'var(--band-night-bar)';
}

function scoreTone(score: number): 'core' | 'stretch' | 'edge' | 'night' {
  if (score >= 82) return 'core';
  if (score >= 60) return 'stretch';
  if (score >= 35) return 'edge';
  return 'night';
}

export function CircadianTimeline({
  members,
  dateStr,
  durationMinutes,
  utcStartMinute,
  use24h,
  mode,
  allSlots,
  activeSlot,
  rotation,
  onChangeUtcMinute,
  onUpdateMember,
  onRemoveMember,
  onAddMember,
  onAddLocalTimezone,
  onSnapToBest,
}: CircadianTimelineProps) {
  const [editingHoursId, setEditingHoursId] = useState<string | null>(null);
  const [cityQuery, setCityQuery] = useState('');
  const [newMemberName, setNewMemberName] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const draggingTrackRef = useRef<HTMLDivElement | null>(null);

  const filteredCities = useMemo(() => {
    const q = cityQuery.trim().toLowerCase();
    if (!q) return GLOBAL_CITIES.slice(0, 14);
    return GLOBAL_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.country.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q) ||
        c.tz.toLowerCase().includes(q)
    ).slice(0, 12);
  }, [cityQuery]);

  const updateUtcFromPointer = (clientX: number, trackEl: HTMLElement) => {
    const rect = trackEl.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
    const snapped = Math.floor(ratio * 48) * 30;
    onChangeUtcMinute(snapped);
  };

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'single') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingTrackRef.current = e.currentTarget;
    updateUtcFromPointer(e.clientX, e.currentTarget);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (mode !== 'single') return;
    if (draggingTrackRef.current !== e.currentTarget) return;
    updateUtcFromPointer(e.clientX, e.currentTarget);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (draggingTrackRef.current === e.currentTarget) {
      draggingTrackRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  // Precompute 24 hourly bands per member for the selected date
  const memberRibbons = useMemo(() => {
    return members.map((member) => {
      const hours = [];
      for (let h = 0; h < 24; h++) {
        const utcMs = getUtcTimestamp(dateStr, h * 60 + 30);
        const local = getLocalTimeInfo(utcMs, member.tz, dateStr);
        const evalRes = evaluateLocalInstant(
          local.hourFloat,
          member.workStart,
          member.workEnd
        );
        hours.push({
          utcHour: h,
          localHour: local.hour,
          band: bandClass(evalRes.band),
          isMidnight: local.hour === 0,
        });
      }
      return hours;
    });
  }, [members, dateStr]);

  // Windows to overlay on the 24-hour tracks (1 window in single mode, 2 or 3 in rotation mode)
  const overlayWindows = useMemo(() => {
    if (mode !== 'single' && rotation) {
      return rotation.slots.map((slot, idx) => ({
        key: `w-${idx + 1}`,
        label: `W${idx + 1}`,
        variant: `w${idx + 1}` as 'w1' | 'w2' | 'w3',
        startMin: slot.utcStartMinute,
        duration: slot.durationMinutes,
      }));
    }
    return [
      {
        key: 'single',
        label: `${durationMinutes}m`,
        variant: 'w1' as const,
        startMin: utcStartMinute,
        duration: durationMinutes,
      },
    ];
  }, [mode, rotation, utcStartMinute, durationMinutes]);

  const headlineScore =
    mode !== 'single' && rotation
      ? rotation.minMemberCycleAverage
      : activeSlot.fairnessScore;
  const headlineTone = scoreTone(headlineScore);

  const handlePickCity = (city: CityOption) => {
    const labelName = newMemberName.trim() || city.name;
    onAddMember(labelName, city);
    setNewMemberName('');
    setCityQuery('');
    setDropdownOpen(false);
  };

  return (
    <section className="instrument-card" aria-label="Circadian timezone timeline">
      <div className="instrument-header">
        <div className="score-headline">
          <span className={`score-pill score-pill--${headlineTone}`}>
            {headlineScore}
            <span style={{ fontSize: 11, opacity: 0.72 }}>/100</span>
          </span>
          <div>
            <div className="verdict-title">
              {mode !== 'single' && rotation
                ? `${rotation.cycleWeeks}-Week Fair Rotation Active`
                : activeSlot.verdict}
            </div>
            <div className="verdict-sub">
              {mode !== 'single' && rotation
                ? `Every teammate averages at least ${rotation.minMemberCycleAverage}/100 across the cycle${
                    rotation.equityGainVsBestSingle > 0
                      ? ` (+${rotation.equityGainVsBestSingle} pts fairer than any fixed time)`
                      : ''
                  }`
                : `Team avg ${activeSlot.teamAverage} · Lowest person ${activeSlot.minComfort} · Drag anywhere on the ribbon to scrub`}
            </div>
          </div>
        </div>

        <div className="legend-row" aria-label="Circadian legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-core-bar)' }} />
            Core hours
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-stretch-bar)' }} />
            Mild stretch
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-edge-bar)' }} />
            Early / Evening
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-night-bg)' }} />
            Night
          </span>
          {mode === 'single' && (
            <button
              id="btn-snap-best"
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={onSnapToBest}
            >
              Snap to Best
            </button>
          )}
        </div>
      </div>

      <div className="timeline-scroll">
        <div className="timeline-grid">
          {/* 24-hour Team Fairness Heat-Strip */}
          <div className="heatstrip-row">
            <div className="heatstrip-label">
              <span>24h Fairness Heat-Strip</span>
              <span className="mono" style={{ opacity: 0.7 }}>
                UTC
              </span>
            </div>
            <div
              className="heatstrip-track"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
              title={
                mode === 'single'
                  ? 'Click or drag to scrub meeting time across all 48 half-hour slots'
                  : 'Switch to Single Time to manually scrub'
              }
            >
              {allSlots.map((slot) => {
                const isSelected =
                  mode === 'single' && slot.utcStartMinute === utcStartMinute;
                return (
                  <button
                    key={slot.utcStartMinute}
                    type="button"
                    className="heat-cell"
                    style={{
                      backgroundColor: scoreColorVar(slot.fairnessScore),
                      opacity: isSelected ? 1 : 0.78,
                      outline: isSelected ? '2px solid var(--ink-primary)' : 'none',
                    }}
                    onClick={() => {
                      if (mode === 'single') {
                        onChangeUtcMinute(slot.utcStartMinute);
                      }
                    }}
                    aria-label={`UTC ${Math.floor(slot.utcStartMinute / 60)}:${String(
                      slot.utcStartMinute % 60
                    ).padStart(2, '0')} — Fairness ${slot.fairnessScore}`}
                  />
                );
              })}
            </div>
          </div>

          {/* Per-Teammate Circadian Solar Rows */}
          {members.map((member, mIdx) => {
            const evalRow = activeSlot.members[mIdx];
            const ribbon = memberRibbons[mIdx] ?? [];
            const isEditingHours = editingHoursId === member.id;
            const cycleAvg = rotation?.perMemberCycleAverage[member.id];

            return (
              <div key={member.id} className="member-row">
                <div className="member-info">
                  <div className="member-top">
                    <input
                      type="text"
                      className="member-name-input"
                      value={member.name}
                      onChange={(e) =>
                        onUpdateMember(member.id, { name: e.target.value })
                      }
                      aria-label={`Teammate name for ${member.city}`}
                    />
                    <div className="member-mini-actions">
                      <button
                        type="button"
                        className="micro-btn"
                        onClick={() =>
                          setEditingHoursId(isEditingHours ? null : member.id)
                        }
                        title="Customize working hours"
                        aria-label={`Edit working hours for ${member.name}`}
                      >
                        ⚙
                      </button>
                      {members.length > 2 && (
                        <button
                          type="button"
                          className="micro-btn micro-btn--danger"
                          onClick={() => onRemoveMember(member.id)}
                          title="Remove teammate"
                          aria-label={`Remove ${member.name}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="member-city-line">
                    <span>{member.city}</span>
                    <span className="mono" style={{ fontSize: 11 }}>
                      {evalRow?.start.tzAbbr ?? ''}
                    </span>
                  </div>

                  {mode === 'single' && evalRow ? (
                    <div className="member-time-line">
                      <span className="member-clock">
                        {formatClock(evalRow.start.hour, evalRow.start.minute, use24h)}
                        {evalRow.start.dayDelta !== 0 && (
                          <span className="day-delta">
                            {evalRow.start.dayDelta > 0
                              ? `+${evalRow.start.dayDelta}d`
                              : `${evalRow.start.dayDelta}d`}
                          </span>
                        )}
                      </span>
                      <span
                        className={`comfort-tag comfort-tag--${bandClass(evalRow.band)}`}
                      >
                        {evalRow.label}
                      </span>
                    </div>
                  ) : (
                    <div className="member-time-line">
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-secondary)' }}>
                        Cycle avg
                      </span>
                      <span
                        className={`comfort-tag comfort-tag--${scoreTone(cycleAvg ?? 0)}`}
                      >
                        {cycleAvg ?? 0}/100
                      </span>
                    </div>
                  )}

                  {isEditingHours && (
                    <div className="work-hours-editor">
                      <span>Work:</span>
                      <select
                        className="work-hours-select"
                        value={member.workStart}
                        onChange={(e) =>
                          onUpdateMember(member.id, {
                            workStart: Number(e.target.value),
                          })
                        }
                        aria-label="Work start hour"
                      >
                        {WORK_HOUR_OPTIONS.filter((h) => h < member.workEnd).map((h) => (
                          <option key={h} value={h}>
                            {formatClock(Math.floor(h), (h % 1) * 60, use24h)}
                          </option>
                        ))}
                      </select>
                      <span>–</span>
                      <select
                        className="work-hours-select"
                        value={member.workEnd}
                        onChange={(e) =>
                          onUpdateMember(member.id, {
                            workEnd: Number(e.target.value),
                          })
                        }
                        aria-label="Work end hour"
                      >
                        {WORK_HOUR_OPTIONS.filter((h) => h > member.workStart).map((h) => (
                          <option key={h} value={h}>
                            {formatClock(Math.floor(h), (h % 1) * 60, use24h)}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                <div
                  className="ribbon-track"
                  onPointerDown={handleTrackPointerDown}
                  onPointerMove={handleTrackPointerMove}
                  onPointerUp={handleTrackPointerUp}
                >
                  {ribbon.map((cell) => (
                    <div
                      key={cell.utcHour}
                      className={`hour-cell hour-cell--${cell.band} ${
                        cell.isMidnight ? 'hour-cell--midnight' : ''
                      }`}
                    >
                      <span className="hour-tick-label">
                        {cell.localHour % 2 === 0
                          ? formatHourShort(cell.localHour, use24h)
                          : ''}
                      </span>
                    </div>
                  ))}

                  {/* Overlay meeting window(s), splitting cleanly if a window wraps past UTC midnight */}
                  {overlayWindows.map((win) => {
                    const leftPct = (win.startMin / 1440) * 100;
                    const totalWidthPct = (win.duration / 1440) * 100;
                    const wraps = win.startMin + win.duration > 1440;
                    const primaryWidthPct = wraps ? 100 - leftPct : totalWidthPct;
                    const overflowWidthPct = wraps ? totalWidthPct - primaryWidthPct : 0;

                    return (
                      <React.Fragment key={win.key}>
                        <div
                          className={`scrubber-window scrubber-window--${win.variant}`}
                          style={{
                            left: `${leftPct}%`,
                            width: `${primaryWidthPct}%`,
                          }}
                        >
                          {mIdx === 0 && (
                            <span
                              className={`scrubber-tag scrubber-tag--${win.variant}`}
                            >
                              {win.label}
                            </span>
                          )}
                        </div>
                        {wraps && overflowWidthPct > 0 && (
                          <div
                            className={`scrubber-window scrubber-window--${win.variant}`}
                            style={{
                              left: '0%',
                              width: `${overflowWidthPct}%`,
                            }}
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Add Teammate / City Footer */}
      <div className="timeline-footer">
        <div className="add-member-bar">
          <input
            id="input-member-name"
            type="text"
            className="field-input"
            style={{ width: 135 }}
            placeholder="Name (optional)"
            value={newMemberName}
            onChange={(e) => setNewMemberName(e.target.value)}
            disabled={members.length >= 8}
          />

          <div className="city-search-wrap">
            <input
              id="input-city-search"
              type="text"
              className="field-input"
              style={{ width: 220 }}
              placeholder={
                members.length >= 8
                  ? 'Max 8 teammates reached'
                  : '+ Add city (e.g. Tokyo, Berlin, IST)…'
              }
              value={cityQuery}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 160)}
              onChange={(e) => {
                setCityQuery(e.target.value);
                setDropdownOpen(true);
              }}
              disabled={members.length >= 8}
            />

            {dropdownOpen && members.length < 8 && (
              <div className="city-dropdown" role="listbox" aria-label="Select city">
                {filteredCities.length === 0 ? (
                  <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--ink-muted)' }}>
                    No matching cities found
                  </div>
                ) : (
                  filteredCities.map((city) => (
                    <button
                      key={city.id}
                      type="button"
                      className="city-option"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handlePickCity(city);
                      }}
                    >
                      <span>
                        <strong>{city.name}</strong>, {city.country}
                      </span>
                      <span className="city-option-sub mono">{city.tz.split('/')[1]?.replace(/_/g, ' ')}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <button
            id="btn-add-my-tz"
            type="button"
            className="btn btn-secondary btn-xs"
            style={{ height: 34 }}
            onClick={onAddLocalTimezone}
            disabled={members.length >= 8}
          >
            + My Local Timezone
          </button>
        </div>

        <span className="mono" style={{ fontSize: 11.5, color: 'var(--ink-muted)' }}>
          {members.length}/8 teammates · Click ⚙ on any person to adjust work hours
        </span>
      </div>
    </section>
  );
}
