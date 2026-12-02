'use client';

import React, { useMemo, useRef, useState } from 'react';
import { GLOBAL_CITIES } from '@/lib/cities';
import {
  evaluateLocalInstant,
  formatClock,
  formatHourShort,
  getLocalTimeInfo,
  getUtcTimestamp,
  resolveLocalFreeWindow,
} from '@/lib/timezone-engine';
import type {
  BusyInterval,
  CircadianBand,
  CityOption,
  PlaceEntry,
  RotationPlan,
  ScheduleMode,
  SlotEvaluation,
  TimezoneGroup,
  ZoneWeight,
} from '@/lib/types';

interface CircadianTimelineProps {
  places: PlaceEntry[];
  groups: TimezoneGroup[];
  dateStr: string;
  durationMinutes: number;
  utcStartMinute: number;
  use24h: boolean;
  autoLocalDay: boolean;
  nowUtcMinute: number | null;
  mode: ScheduleMode;
  allSlots: SlotEvaluation[];
  activeSlot: SlotEvaluation;
  rotation: RotationPlan | null;
  busyIntervals: BusyInterval[];
  onChangeUtcMinute: (utcMinute: number) => void;
  onUpdateGroupConfig: (
    group: TimezoneGroup,
    patch: { freeStart?: number; freeEnd?: number; weight?: ZoneWeight; noSleepGuardrail?: boolean }
  ) => void;
  onRemovePlace: (placeId: string) => void;
  onRemoveGroup: (group: TimezoneGroup) => void;
  onAddPlace: (city: CityOption) => void;
  onAddLocalTimezone: () => void;
  onImportIcsFile: (file: File, targetGroup: TimezoneGroup) => void;
  onClearBusyIntervals: () => void;
  onSnapToBest: () => void;
}

const FREE_HOUR_OPTIONS = [
  6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 22.5, 23, 23.5, 24,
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
  places,
  groups,
  dateStr,
  durationMinutes,
  utcStartMinute,
  use24h,
  autoLocalDay,
  nowUtcMinute,
  mode,
  allSlots,
  activeSlot,
  rotation,
  busyIntervals,
  onChangeUtcMinute,
  onUpdateGroupConfig,
  onRemovePlace,
  onRemoveGroup,
  onAddPlace,
  onAddLocalTimezone,
  onImportIcsFile,
  onClearBusyIntervals,
  onSnapToBest,
}: CircadianTimelineProps) {
  const [editingHoursId, setEditingHoursId] = useState<string | null>(null);
  const [expandedGroupId, setExpandedGroupId] = useState<string | null>(null);
  const [cityQuery, setCityQuery] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const draggingTrackRef = useRef<HTMLDivElement | null>(null);
  const icsInputRef = useRef<HTMLInputElement | null>(null);
  const icsTargetGroupRef = useRef<TimezoneGroup | null>(null);

  const isRotMode = mode === 'rotate-2' || mode === 'rotate-3' || mode === 'rotate-4';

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
    if (isRotMode) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingTrackRef.current = e.currentTarget;
    updateUtcFromPointer(e.clientX, e.currentTarget);
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isRotMode) return;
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

  const groupRibbons = useMemo(() => {
    return groups.map((group) => {
      const hours = [];
      for (let h = 0; h < 24; h++) {
        const utcMs = getUtcTimestamp(dateStr, h * 60 + 30);
        const hourStartMs = getUtcTimestamp(dateStr, h * 60);
        const hourEndMs = hourStartMs + 3_600_000;
        const local = getLocalTimeInfo(utcMs, group.tz, dateStr);
        const win = resolveLocalFreeWindow(
          local.weekday,
          autoLocalDay,
          group.freeStart,
          group.freeEnd
        );
        const evalRes = evaluateLocalInstant(local.hourFloat, win.start, win.end);
        const isBusy = busyIntervals.some(
          (b) =>
            b.groupId === group.id &&
            b.startUtcMs < hourEndMs &&
            b.endUtcMs > hourStartMs
        );
        hours.push({
          utcHour: h,
          localHour: local.hour,
          band: bandClass(evalRes.band),
          isMidnight: local.hour === 0,
          isBusy,
        });
      }
      return hours;
    });
  }, [groups, dateStr, busyIntervals, autoLocalDay]);

  const overlayWindows = useMemo(() => {
    if (isRotMode && rotation) {
      return rotation.slots.map((slot, idx) => ({
        key: `w-${idx + 1}`,
        label: `W${idx + 1}`,
        variant: `w${(idx % 4) + 1}` as 'w1' | 'w2' | 'w3' | 'w4',
        startMin: slot.utcStartMinute,
        duration: slot.durationMinutes,
      }));
    }
    const durLabel =
      durationMinutes < 60
        ? `${durationMinutes}m`
        : `${durationMinutes / 60}h`;
    return [
      {
        key: 'single',
        label: durLabel,
        variant: 'w1' as const,
        startMin: utcStartMinute,
        duration: durationMinutes,
      },
    ];
  }, [isRotMode, rotation, utcStartMinute, durationMinutes]);

  const headlineScore =
    isRotMode && rotation
      ? rotation.minGroupCycleAverage
      : activeSlot.fairnessScore;
  const headlineTone = scoreTone(headlineScore);

  const handlePickCity = (city: CityOption) => {
    onAddPlace(city);
    setCityQuery('');
    setDropdownOpen(false);
  };

  const triggerIcsUpload = (targetGroup: TimezoneGroup) => {
    icsTargetGroupRef.current = targetGroup;
    icsInputRef.current?.click();
  };

  const handleIcsFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = icsTargetGroupRef.current ?? groups[0];
    if (file && target) {
      onImportIcsFile(file, target);
    }
    e.target.value = '';
  };

  return (
    <section className="instrument-card" aria-label="Circadian timezone timeline">
      <input
        ref={icsInputRef}
        id="input-ics-overlay"
        type="file"
        accept=".ics,text/calendar"
        onChange={handleIcsFileChange}
        hidden
      />

      <div className="instrument-header">
        <div className="score-headline">
          <span className={`score-pill score-pill--${headlineTone}`}>
            {headlineScore}
            <span style={{ fontSize: 10.5, opacity: 0.72 }}>/100</span>
          </span>
          <div>
            <div className="verdict-title">
              {isRotMode && rotation
                ? `${rotation.cycleWeeks}-Week Fair Rotation Active`
                : activeSlot.verdict}
            </div>
            <div className="verdict-sub">
              {isRotMode && rotation
                ? `Every required zone averages ≥${rotation.minGroupCycleAverage}/100${
                    rotation.equityGainVsBestSingle > 0
                      ? ` (+${rotation.equityGainVsBestSingle} pts fairer than fixed)`
                      : ''
                  }`
                : `${places.length} places → ${groups.length} timezone${
                    groups.length === 1 ? '' : 's'
                  }${
                    activeSlot.busyConflicts > 0
                      ? ` · ${activeSlot.busyConflicts} .ics busy conflict`
                      : activeSlot.guardrailViolations > 0
                      ? ` · ${activeSlot.guardrailViolations} sleep guardrail hit`
                      : ' · Drag ribbon or use ← →'
                  }`}
            </div>
          </div>
        </div>

        <div className="legend-row" aria-label="Hangout comfort legend">
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-core-bar)' }} />
            Prime
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-stretch-bar)' }} />
            Stretch
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-edge-bar)' }} />
            Late/Busy
          </span>
          <span className="legend-item">
            <span className="legend-swatch" style={{ background: 'var(--band-night-bg)' }} />
            Asleep
          </span>
          {!isRotMode && (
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
          {/* 24-hour Squad Fairness Heat-Strip */}
          <div className="heatstrip-row">
            <div className="heatstrip-label">
              <span>24h Hangout Heat-Strip</span>
              <span className="mono" style={{ opacity: 0.7 }}>
                UTC
              </span>
            </div>
            <div
              className="heatstrip-track"
              onPointerDown={handleTrackPointerDown}
              onPointerMove={handleTrackPointerMove}
              onPointerUp={handleTrackPointerUp}
            >
              {allSlots.map((slot) => {
                const isSelected = !isRotMode && slot.utcStartMinute === utcStartMinute;
                return (
                  <button
                    key={slot.utcStartMinute}
                    type="button"
                    className="heat-cell"
                    style={{
                      backgroundColor: scoreColorVar(slot.fairnessScore),
                      opacity: isSelected ? 1 : 0.8,
                      outline: isSelected ? '2px solid var(--ink-primary)' : 'none',
                    }}
                    onClick={() => {
                      if (!isRotMode) {
                        onChangeUtcMinute(slot.utcStartMinute);
                      }
                    }}
                    aria-label={`UTC ${Math.floor(slot.utcStartMinute / 60)}:${String(
                      slot.utcStartMinute % 60
                    ).padStart(2, '0')} — Fairness ${slot.fairnessScore}`}
                  />
                );
              })}
              {nowUtcMinute !== null && (
                <>
                  <span
                    className="now-pill"
                    style={{ left: `${(nowUtcMinute / 1440) * 100}%` }}
                  >
                    NOW
                  </span>
                  <div
                    className="now-hairline"
                    style={{ left: `${(nowUtcMinute / 1440) * 100}%` }}
                  />
                </>
              )}
            </div>
          </div>

          {/* Deduplicated Timezone Rows */}
          {groups.map((group, gIdx) => {
            const evalRow = activeSlot.groups[gIdx];
            const ribbon = groupRibbons[gIdx] ?? [];
            const isEditingHours = editingHoursId === group.id;
            const isExpanded = expandedGroupId === group.id;
            const cycleAvg = rotation?.perGroupCycleAverage[group.id];
            const groupPlaces = places.filter((p) => group.placeIds.includes(p.id));
            const allNamesTooltip = [group.primaryCity, ...group.extraCities].join(' · ');

            return (
              <div key={group.id} className="member-row">
                <div className="member-info">
                  <div className="member-top">
                    <div className="place-title-group" title={allNamesTooltip}>
                      <span className="place-name">{group.primaryCity}</span>
                      {group.extraCities.length > 0 && (
                        <button
                          type="button"
                          className={`group-count-pill ${
                            isExpanded ? 'group-count-pill--active' : ''
                          }`}
                          onClick={() =>
                            setExpandedGroupId(isExpanded ? null : group.id)
                          }
                          title={`Same timezone: ${group.extraCities.join(', ')} (click to expand)`}
                          aria-expanded={isExpanded}
                        >
                          +{group.extraCities.length}
                        </button>
                      )}
                      {group.weight === 'must' && (
                        <span className="weight-badge weight-badge--must" title="Must-Attend (1.5× weight)">
                          ★
                        </span>
                      )}
                      {group.weight === 'optional' && (
                        <span className="weight-badge" title="Optional (0.5× weight)">
                          opt
                        </span>
                      )}
                      {group.noSleepGuardrail && (
                        <span className="weight-badge" title="Hard sleep guardrail active (avoids 1a–7a)">
                          🛡
                        </span>
                      )}
                      <span className="tz-abbr mono">
                        {evalRow?.start.tzAbbr ?? ''}
                      </span>
                    </div>

                    <div className="member-mini-actions">
                      <button
                        type="button"
                        className="micro-btn"
                        onClick={() =>
                          setEditingHoursId(isEditingHours ? null : group.id)
                        }
                        title="Customize free hours, priority, and sleep guardrail"
                        aria-label={`Zone settings for ${group.primaryCity}`}
                      >
                        ⚙
                      </button>
                      {groups.length > 1 && places.length - group.placeIds.length >= 2 && (
                        <button
                          type="button"
                          className="micro-btn micro-btn--danger"
                          onClick={() => onRemoveGroup(group)}
                          title={`Remove ${group.primaryCity} timezone`}
                          aria-label={`Remove ${group.primaryCity}`}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  </div>

                  {!isRotMode && evalRow ? (
                    <div className="member-time-line">
                      <span className="member-clock">
                        <span className="weekday-prefix">{evalRow.start.weekday}</span>{' '}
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
                      <span
                        className="mono"
                        style={{ fontSize: 11, color: 'var(--ink-secondary)' }}
                      >
                        Cycle avg
                      </span>
                      <span
                        className={`comfort-tag comfort-tag--${scoreTone(cycleAvg ?? 0)}`}
                      >
                        {cycleAvg ?? 0}/100
                      </span>
                    </div>
                  )}

                  {isExpanded && groupPlaces.length > 1 && (
                    <div className="shared-places-list">
                      {groupPlaces.map((p) => (
                        <span key={p.id} className="place-chip">
                          <span>{p.city}</span>
                          {places.length > 2 && (
                            <button
                              type="button"
                              className="place-chip-rm"
                              onClick={() => onRemovePlace(p.id)}
                              aria-label={`Remove ${p.city}`}
                            >
                              ×
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}

                  {isEditingHours && (
                    <div className="zone-settings-box">
                      <div className="work-hours-editor" style={{ borderTop: 'none', paddingTop: 0, marginTop: 0 }}>
                        <span>Free:</span>
                        <select
                          className="work-hours-select"
                          value={group.freeStart}
                          onChange={(e) =>
                            onUpdateGroupConfig(group, { freeStart: Number(e.target.value) })
                          }
                          aria-label="Free start hour"
                        >
                          {FREE_HOUR_OPTIONS.filter((h) => h < group.freeEnd).map((h) => (
                            <option key={h} value={h}>
                              {formatClock(Math.floor(h), (h % 1) * 60, use24h)}
                            </option>
                          ))}
                        </select>
                        <span>–</span>
                        <select
                          className="work-hours-select"
                          value={group.freeEnd}
                          onChange={(e) =>
                            onUpdateGroupConfig(group, { freeEnd: Number(e.target.value) })
                          }
                          aria-label="Free end hour"
                        >
                          {FREE_HOUR_OPTIONS.filter((h) => h > group.freeStart).map((h) => (
                            <option key={h} value={h}>
                              {h === 24
                                ? use24h
                                  ? '24:00'
                                  : '12:00 AM'
                                : formatClock(Math.floor(h), (h % 1) * 60, use24h)}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="zone-settings-row">
                        <select
                          className="work-hours-select"
                          value={group.weight}
                          onChange={(e) =>
                            onUpdateGroupConfig(group, {
                              weight: e.target.value as ZoneWeight,
                            })
                          }
                          aria-label={`Priority for ${group.primaryCity}`}
                        >
                          <option value="core">Normal (1×)</option>
                          <option value="must">Must-Attend (1.5×)</option>
                          <option value="optional">Optional (0.5×)</option>
                        </select>

                        <label className="guardrail-check">
                          <input
                            type="checkbox"
                            checked={group.noSleepGuardrail}
                            onChange={(e) =>
                              onUpdateGroupConfig(group, {
                                noSleepGuardrail: e.target.checked,
                              })
                            }
                          />
                          No 1a–7a
                        </label>
                      </div>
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
                      } ${cell.isBusy ? 'hour-cell--busy' : ''}`}
                      title={cell.isBusy ? 'Busy block from local .ics calendar' : undefined}
                    >
                      <span className="hour-tick-label">
                        {cell.localHour % 2 === 0
                          ? formatHourShort(cell.localHour, use24h)
                          : ''}
                      </span>
                    </div>
                  ))}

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
                          {gIdx === 0 && (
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

                  {nowUtcMinute !== null && (
                    <div
                      className="now-hairline"
                      style={{ left: `${(nowUtcMinute / 1440) * 100}%` }}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Compact Footer: Add Place + My Location + Local .ics Busy Overlay */}
      <div className="timeline-footer">
        <div className="add-member-bar">
          <div className="city-search-wrap">
            <input
              id="input-city-search"
              type="text"
              className="field-input"
              style={{ width: 225, height: 32 }}
              placeholder={
                places.length >= 16
                  ? 'Max 16 places reached'
                  : '+ Add a place (auto-groups TZ)…'
              }
              value={cityQuery}
              onFocus={() => setDropdownOpen(true)}
              onBlur={() => setTimeout(() => setDropdownOpen(false), 160)}
              onChange={(e) => {
                setCityQuery(e.target.value);
                setDropdownOpen(true);
              }}
              disabled={places.length >= 16}
            />

            {dropdownOpen && places.length < 16 && (
              <div className="city-dropdown" role="listbox" aria-label="Select city">
                {filteredCities.length === 0 ? (
                  <div
                    style={{
                      padding: '8px 10px',
                      fontSize: 12,
                      color: 'var(--ink-muted)',
                    }}
                  >
                    No matching places found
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
                      <span className="city-option-sub mono">
                        {city.tz.split('/')[1]?.replace(/_/g, ' ')}
                      </span>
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
            style={{ height: 32 }}
            onClick={onAddLocalTimezone}
            disabled={places.length >= 16}
          >
            + My Location
          </button>

          {groups[0] && (
            <button
              id="btn-overlay-ics"
              type="button"
              className="btn btn-secondary btn-xs"
              style={{ height: 32 }}
              onClick={() => triggerIcsUpload(groups[0])}
              title="Overlay busy times from a local .ics file (stays 100% in your browser)"
            >
              + Overlay .ics Busy
            </button>
          )}

          {busyIntervals.length > 0 && (
            <button
              id="btn-clear-ics"
              type="button"
              className="btn btn-ghost btn-xs"
              style={{ height: 32 }}
              onClick={onClearBusyIntervals}
            >
              Clear .ics ({busyIntervals.length})
            </button>
          )}
        </div>

        <span className="mono" style={{ fontSize: 11, color: 'var(--ink-muted)' }}>
          Click +N to expand · ⚙ for priority &amp; sleep guardrails
        </span>
      </div>
    </section>
  );
}
