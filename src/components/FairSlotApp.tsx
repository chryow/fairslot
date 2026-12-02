'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TEAM_PRESETS } from '@/lib/cities';
import { decodeShareState, encodeShareState } from '@/lib/exports';
import {
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type { CityOption, TeamMember, TeamPreset } from '@/lib/types';
import { CircadianTimeline } from './CircadianTimeline';
import { ExportPanel } from './ExportPanel';
import { FairnessPanel } from './FairnessPanel';

const DEFAULT_PRESET = TEAM_PRESETS[0];

function defaultDateString(): string {
  // Deterministic initial YYYY-MM-DD (next Thursday or current date hydrated on client)
  return '2026-12-03';
}

function buildMembersFromPreset(preset: TeamPreset): TeamMember[] {
  return preset.members.map((m, idx) => ({
    ...m,
    id: `${preset.id}-${idx + 1}`,
  }));
}

export function FairSlotApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [use24h, setUse24h] = useState(false);

  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [meetingTitle, setMeetingTitle] = useState(DEFAULT_PRESET.meetingTitle);
  const [dateStr, setDateStr] = useState(defaultDateString);
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_PRESET.durationMinutes);
  const [mode, setMode] = useState<'single' | 'rotate-2' | 'rotate-3'>('single');
  const [members, setMembers] = useState<TeamMember[]>(() =>
    buildMembersFromPreset(DEFAULT_PRESET)
  );
  const [utcStartMinute, setUtcStartMinute] = useState<number>(870); // 14:30 UTC

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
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
          setMeetingTitle(decoded.title);
          setDateStr(decoded.date || todayIso);
          setDurationMinutes(decoded.duration);
          setMode(decoded.mode);
          setUtcStartMinute(decoded.utcMinute);
          setMembers(
            decoded.members.map((m, idx) => ({
              id: `shared-${idx + 1}`,
              name: m.n,
              city: m.c,
              tz: m.t,
              workStart: m.ws,
              workEnd: m.we,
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

  // Compute all 48 half-hour slots + top single slots + 2-week and 3-week fair rotations
  const allSlots = useMemo(
    () => evaluateFullDay(members, dateStr, durationMinutes),
    [members, dateStr, durationMinutes]
  );

  const topSlots = useMemo(() => findBestSingleSlots(allSlots, 3), [allSlots]);

  const activeSlot = useMemo(
    () => evaluateSlot(members, dateStr, utcStartMinute, durationMinutes),
    [members, dateStr, utcStartMinute, durationMinutes]
  );

  const rotation2 = useMemo(
    () => solveFairRotation(members, allSlots, 2),
    [members, allSlots]
  );

  const rotation3 = useMemo(
    () => solveFairRotation(members, allSlots, 3),
    [members, allSlots]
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

  const applyPreset = (preset: TeamPreset) => {
    const nextMembers = buildMembersFromPreset(preset);
    setActivePresetId(preset.id);
    setMeetingTitle(preset.meetingTitle);
    setDurationMinutes(preset.durationMinutes);
    setMembers(nextMembers);

    const slots = evaluateFullDay(nextMembers, dateStr, preset.durationMinutes);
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
      showToast(`Snapped to best overlap (${best.fairnessScore}/100)`);
    }
  };

  const handleUpdateMember = (id: string, patch: Partial<TeamMember>) => {
    setActivePresetId(null);
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  };

  const handleRemoveMember = (id: string) => {
    setActivePresetId(null);
    setMembers((prev) => prev.filter((m) => m.id !== id));
  };

  const handleAddMember = (name: string, city: CityOption) => {
    setActivePresetId(null);
    setMembers((prev) => [
      ...prev,
      {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        city: city.name,
        tz: city.tz,
        workStart: 9,
        workEnd: 17.5,
      },
    ]);
    showToast(`Added ${name} (${city.name})`);
  };

  const handleAddLocalTimezone = () => {
    try {
      const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      const cityLabel = localTz.split('/').pop()?.replace(/_/g, ' ') || 'Local';
      setActivePresetId(null);
      setMembers((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          name: 'You',
          city: cityLabel,
          tz: localTz,
          workStart: 9,
          workEnd: 17.5,
        },
      ]);
      showToast(`Added your local timezone (${cityLabel})`);
    } catch {
      showToast('Could not detect browser timezone');
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label} to clipboard`);
    } catch {
      showToast('Clipboard blocked — copy from preview box');
    }
  };

  const handleCopyShareLink = async () => {
    const encoded = encodeShareState({
      title: meetingTitle,
      date: dateStr,
      utcMinute: utcStartMinute,
      duration: durationMinutes,
      mode,
      members: members.map((m) => ({
        n: m.name,
        c: m.city,
        t: m.tz,
        ws: m.workStart,
        we: m.workEnd,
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
              width="18"
              height="18"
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
              Circadian overlap &amp; fair multi-week rotation scheduler
            </span>
          </div>
        </div>

        <div className="topbar-actions">
          <button
            id="btn-toggle-clock"
            type="button"
            className="btn btn-secondary btn-xs mono"
            style={{ height: 34 }}
            onClick={() => setUse24h((prev) => !prev)}
            title="Toggle 12-hour / 24-hour clocks"
          >
            {use24h ? '24H' : '12H'}
          </button>

          <button
            id="btn-toggle-theme"
            type="button"
            className="btn btn-secondary btn-icon"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
          >
            {theme === 'light' ? '☾' : '☀'}
          </button>
        </div>
      </header>

      <main className="main-wrap">
        {/* Realistic Global Team Presets */}
        <div className="preset-strip">
          <div className="preset-pills">
            <span className="preset-label">Presets</span>
            {TEAM_PRESETS.map((preset) => (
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

        {/* Meeting Configuration Strip */}
        <div className="config-bar">
          <div className="config-group">
            <input
              id="input-meeting-title"
              type="text"
              className="field-input meeting-title-input"
              value={meetingTitle}
              onChange={(e) => setMeetingTitle(e.target.value)}
              placeholder="Meeting name"
              aria-label="Meeting title"
            />
            <input
              id="input-meeting-date"
              type="date"
              className="field-input mono"
              value={dateStr}
              onChange={(e) => setDateStr(e.target.value)}
              aria-label="Meeting date (DST aware)"
            />
          </div>

          <div className="config-group">
            <div className="segmented" role="group" aria-label="Meeting duration">
              {[30, 45, 60, 90].map((mins) => (
                <button
                  key={mins}
                  id={`btn-dur-${mins}`}
                  type="button"
                  className={`segmented-item mono ${
                    durationMinutes === mins ? 'segmented-item--active' : ''
                  }`}
                  onClick={() => setDurationMinutes(mins)}
                >
                  {mins}m
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Interactive 24-Hour Circadian Timeline & Fairness Scrubber */}
        <CircadianTimeline
          members={members}
          dateStr={dateStr}
          durationMinutes={durationMinutes}
          utcStartMinute={utcStartMinute}
          use24h={use24h}
          mode={mode}
          allSlots={allSlots}
          activeSlot={activeSlot}
          rotation={activeRotation}
          onChangeUtcMinute={setUtcStartMinute}
          onUpdateMember={handleUpdateMember}
          onRemoveMember={handleRemoveMember}
          onAddMember={handleAddMember}
          onAddLocalTimezone={handleAddLocalTimezone}
          onSnapToBest={handleSnapToBest}
        />

        {/* Bottom Analysis & Export Studio */}
        <div className="bottom-grid">
          <FairnessPanel
            members={members}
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
            meetingTitle={meetingTitle}
            dateStr={dateStr}
            members={members}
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
          Zero database · Real IANA DST timezone math · Entire schedule fits inside the
          shareable URL hash.
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          Nudge time: <span className="kbd">←</span> <span className="kbd">→</span> (30m
          steps)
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
