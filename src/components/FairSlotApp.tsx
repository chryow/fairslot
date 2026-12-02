'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SQUAD_PRESETS, VIBE_WINDOWS } from '@/lib/cities';
import { decodeShareState, encodeShareState } from '@/lib/exports';
import {
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  groupPlacesByTimezone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type {
  CityOption,
  PlaceEntry,
  ScheduleVibe,
  SquadPreset,
  TimezoneGroup,
} from '@/lib/types';
import { CircadianTimeline } from './CircadianTimeline';
import { ExportPanel } from './ExportPanel';
import { FairnessPanel } from './FairnessPanel';

const DEFAULT_PRESET = SQUAD_PRESETS[0];

function defaultDateString(): string {
  return '2026-12-05';
}

function buildPlacesFromPreset(preset: SquadPreset): PlaceEntry[] {
  const win = VIBE_WINDOWS[preset.vibe];
  return preset.places.map((p, idx) => ({
    id: `${preset.id}-${idx + 1}`,
    city: p.city,
    tz: p.tz,
    freeStart: win.start,
    freeEnd: win.end,
  }));
}

export function FairSlotApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [use24h, setUse24h] = useState(false);

  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [hangoutTitle, setHangoutTitle] = useState(DEFAULT_PRESET.hangoutTitle);
  const [dateStr, setDateStr] = useState(defaultDateString);
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_PRESET.durationMinutes);
  const [vibe, setVibe] = useState<ScheduleVibe>(DEFAULT_PRESET.vibe);
  const [mode, setMode] = useState<'single' | 'rotate-2' | 'rotate-3'>('single');
  const [places, setPlaces] = useState<PlaceEntry[]>(() =>
    buildPlacesFromPreset(DEFAULT_PRESET)
  );
  // 04:00 UTC -> 11:00 AM WIB (Tangerang/Bandung/HCMC), 12:00 PM MYT/CST (Negeri Sembilan/Taipei), 8:00 PM PST (Pasadena)
  const [utcStartMinute, setUtcStartMinute] = useState<number>(240);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  // Hydrate theme, today's date, and optional shared URL hash (#s=...)
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      await Promise.resolve();
      if (!mounted) return;

      const curTheme =
        document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      setTheme(curTheme);

      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(now.getDate()).padStart(2, '0')}`;

      const hash = window.location.hash;
      if (hash.startsWith('#s=')) {
        const decoded = decodeShareState(hash.slice(3));
        if (decoded) {
          setActivePresetId(null);
          setHangoutTitle(decoded.title);
          setDateStr(decoded.date || todayIso);
          setDurationMinutes(decoded.duration);
          setVibe(decoded.vibe);
          setMode(decoded.mode);
          setUtcStartMinute(decoded.utcMinute);
          setPlaces(
            decoded.places.map((p, idx) => ({
              id: `shared-${idx + 1}`,
              city: p.c,
              tz: p.t,
              freeStart: p.fs,
              freeEnd: p.fe,
            }))
          );
          return;
        }
      }

      setDateStr(todayIso);
    };

    void init();
    return () => {
      mounted = false;
    };
  }, []);

  // Automatically collapse places sharing the same DST-aware UTC offset into compact rows
  const groups = useMemo(
    () => groupPlacesByTimezone(places, dateStr),
    [places, dateStr]
  );

  const allSlots = useMemo(
    () => evaluateFullDay(groups, dateStr, durationMinutes),
    [groups, dateStr, durationMinutes]
  );

  const topSlots = useMemo(() => findBestSingleSlots(allSlots, 3), [allSlots]);

  const activeSlot = useMemo(
    () => evaluateSlot(groups, dateStr, utcStartMinute, durationMinutes),
    [groups, dateStr, utcStartMinute, durationMinutes]
  );

  const rotation2 = useMemo(
    () => solveFairRotation(groups, allSlots, 2),
    [groups, allSlots]
  );

  const rotation3 = useMemo(
    () => solveFairRotation(groups, allSlots, 3),
    [groups, allSlots]
  );

  const activeRotation =
    mode === 'rotate-2' ? rotation2 : mode === 'rotate-3' ? rotation3 : null;

  // Keyboard arrow scrubbing (Left / Right shifts by 30 minutes in Fixed Time mode)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (mode !== 'single') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setUtcStartMinute((prev) => (prev + 30) % 1440);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setUtcStartMinute((prev) => (prev - 30 + 1440) % 1440);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'light' ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('fairslot:theme', next);
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleChangeVibe = (nextVibe: ScheduleVibe) => {
    const win = VIBE_WINDOWS[nextVibe];
    setVibe(nextVibe);
    const updated = places.map((p) => ({
      ...p,
      freeStart: win.start,
      freeEnd: win.end,
    }));
    setPlaces(updated);

    const nextGroups = groupPlacesByTimezone(updated, dateStr);
    const nextSlots = evaluateFullDay(nextGroups, dateStr, durationMinutes);
    const best = findBestSingleSlots(nextSlots, 1)[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
    }
    showToast(`Switched to ${win.label}`);
  };

  const applyPreset = (preset: SquadPreset) => {
    const nextPlaces = buildPlacesFromPreset(preset);
    setActivePresetId(preset.id);
    setHangoutTitle(preset.hangoutTitle);
    setDurationMinutes(preset.durationMinutes);
    setVibe(preset.vibe);
    setPlaces(nextPlaces);

    const nextGroups = groupPlacesByTimezone(nextPlaces, dateStr);
    const slots = evaluateFullDay(nextGroups, dateStr, preset.durationMinutes);
    const best = findBestSingleSlots(slots, 1)[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
    }
    showToast(`Loaded "${preset.label}"`);
  };

  const handleSnapToBest = () => {
    const best = topSlots[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
      showToast(`Snapped to best hangout (${best.fairnessScore}/100)`);
    }
  };

  const handleUpdateGroupHours = (
    group: TimezoneGroup,
    freeStart: number,
    freeEnd: number
  ) => {
    setActivePresetId(null);
    setPlaces((prev) =>
      prev.map((p) =>
        group.placeIds.includes(p.id) ? { ...p, freeStart, freeEnd } : p
      )
    );
  };

  const handleRemovePlace = (placeId: string) => {
    setActivePresetId(null);
    setPlaces((prev) => prev.filter((p) => p.id !== placeId));
  };

  const handleRemoveGroup = (group: TimezoneGroup) => {
    setActivePresetId(null);
    setPlaces((prev) => prev.filter((p) => !group.placeIds.includes(p.id)));
  };

  const handleAddPlace = (city: CityOption) => {
    const win = VIBE_WINDOWS[vibe];
    setActivePresetId(null);
    setPlaces((prev) => {
      if (prev.some((p) => p.city.toLowerCase() === city.name.toLowerCase())) {
        showToast(`${city.name} is already added`);
        return prev;
      }
      showToast(`Added ${city.name}`);
      return [
        ...prev,
        {
          id: `p-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          city: city.name,
          tz: city.tz,
          freeStart: win.start,
          freeEnd: win.end,
        },
      ];
    });
  };

  const handleAddLocalTimezone = () => {
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const cityLabel = localTz.split('/').pop()?.replace(/_/g, ' ') || 'My Location';
      const win = VIBE_WINDOWS[vibe];
      setActivePresetId(null);
      setPlaces((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          city: cityLabel,
          tz: localTz,
          freeStart: win.start,
          freeEnd: win.end,
        },
      ]);
      showToast(`Added your timezone (${cityLabel})`);
    } catch {
      showToast('Could not detect browser timezone');
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}`);
    } catch {
      showToast('Clipboard blocked — copy from preview box');
    }
  };

  const handleCopyShareLink = async () => {
    const encoded = encodeShareState({
      title: hangoutTitle,
      date: dateStr,
      utcMinute: utcStartMinute,
      duration: durationMinutes,
      vibe,
      mode,
      places: places.map((p) => ({
        c: p.city,
        t: p.tz,
        fs: p.freeStart,
        fe: p.freeEnd,
      })),
    });

    const url = `${window.location.origin}${window.location.pathname}#s=${encoded}`;
    window.history.replaceState(null, '', `#s=${encoded}`);
    try {
      await navigator.clipboard.writeText(url);
      showToast('Copied zero-database share link!');
    } catch {
      showToast('Updated URL hash — copy from address bar');
    }
  };

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-dial" aria-hidden="true">
            <svg
              width="17"
              height="17"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9" />
              <polyline points="12 7 12 12 16 14" />
            </svg>
          </div>
          <div className="brand-text">
            <h1 className="brand-name">FairSlot</h1>
            <span className="brand-sub">
              Friend hangout overlap &amp; fair timezone rotation
            </span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            id="btn-toggle-clock"
            type="button"
            className="btn btn-secondary btn-xs mono"
            style={{ height: 32 }}
            onClick={() => setUse24h((prev) => !prev)}
            title="Toggle 12-hour / 24-hour clocks"
          >
            {use24h ? '24H' : '12H'}
          </button>

          <button
            id="btn-toggle-theme"
            type="button"
            className="btn btn-secondary btn-icon"
            style={{ height: 32, width: 32 }}
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? '☾' : '☀'}
          </button>
        </div>
      </header>

      <main className="main-wrap">
        {/* Compact Presets + Hangout Controls Row */}
        <div className="config-bar">
          <div className="config-group">
            <input
              id="input-hangout-title"
              type="text"
              className="field-input meeting-title-input"
              value={hangoutTitle}
              onChange={(e) => setHangoutTitle(e.target.value)}
              placeholder="Hangout name"
              aria-label="Hangout title"
            />
            <input
              id="input-hangout-date"
              type="date"
              className="field-input mono"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              aria-label="Hangout date (DST aware)"
            />

            <div className="segmented" role="group" aria-label="Hangout schedule vibe">
              <button
                id="btn-vibe-weekend"
                type="button"
                className={`segmented-item ${
                  vibe === 'weekend' ? 'segmented-item--active' : ''
                }`}
                onClick={() => handleChangeVibe('weekend')}
                title="Free 10:00 AM – 11:00 PM"
              >
                Weekend
              </button>
              <button
                id="btn-vibe-weeknight"
                type="button"
                className={`segmented-item ${
                  vibe === 'weeknight' ? 'segmented-item--active' : ''
                }`}
                onClick={() => handleChangeVibe('weeknight')}
                title="Free 6:00 PM – 11:30 PM"
              >
                Weeknight
              </button>
            </div>
          </div>

          <div className="config-group">
            <div className="segmented" role="group" aria-label="Hangout duration">
              {[
                { mins: 30, label: '30m' },
                { mins: 60, label: '1h' },
                { mins: 120, label: '2h' },
                { mins: 180, label: '3h' },
              ].map((d) => (
                <button
                  key={d.mins}
                  id={`btn-dur-${d.mins}`}
                  type="button"
                  className={`segmented-item mono ${
                    durationMinutes === d.mins ? 'segmented-item--active' : ''
                  }`}
                  onClick={() => setDurationMinutes(d.mins)}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Squad Presets Strip */}
        <div className="preset-strip">
          <div className="preset-pills">
            <span className="preset-label">Squads</span>
            {SQUAD_PRESETS.map((preset) => (
              <button
                key={preset.id}
                id={`btn-preset-${preset.id}`}
                type="button"
                className={`preset-btn ${
                  activePresetId === preset.id ? 'preset-btn--active' : ''
                }`}
                onClick={() => applyPreset(preset)}
                title={preset.tagline}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compact Circadian Timeline */}
        <CircadianTimeline
          places={places}
          groups={groups}
          dateStr={dateStr}
          durationMinutes={durationMinutes}
          utcStartMinute={utcStartMinute}
          use24h={use24h}
          mode={mode}
          allSlots={allSlots}
          activeSlot={activeSlot}
          rotation={activeRotation}
          onChangeUtcMinute={setUtcStartMinute}
          onUpdateGroupHours={handleUpdateGroupHours}
          onRemovePlace={handleRemovePlace}
          onRemoveGroup={handleRemoveGroup}
          onAddPlace={handleAddPlace}
          onAddLocalTimezone={handleAddLocalTimezone}
          onSnapToBest={handleSnapToBest}
        />

        {/* Compact Bottom Analysis & Share */}
        <div className="bottom-grid">
          <FairnessPanel
            groups={groups}
            mode={mode}
            use24h={use24h}
            utcStartMinute={utcStartMinute}
            activeSlot={activeSlot}
            topSlots={topSlots}
            rotation2={rotation2}
            rotation3={rotation3}
            onSelectUtcMinute={setUtcStartMinute}
            onSwitchMode={setMode}
          />

          <ExportPanel
            hangoutTitle={hangoutTitle}
            dateStr={dateStr}
            groups={groups}
            mode={mode}
            activeSlot={activeSlot}
            rotation={activeRotation}
            use24h={use24h}
            onCopyText={handleCopyText}
            onCopyShareLink={handleCopyShareLink}
            onToast={showToast}
          />
        </div>
      </main>

      <footer className="app-footer">
        <span>
          Zero database · Places sharing a timezone auto-group into one compact row.
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Nudge: <span className="kbd">←</span> <span className="kbd">→</span> (30m)
        </span>
      </footer>

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
