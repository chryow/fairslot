'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SQUAD_PRESETS, VIBE_WINDOWS } from '@/lib/cities';
import { parseFairSlotCommand } from '@/lib/command-parser';
import { decodeShareState, encodeShareState } from '@/lib/exports';
import { parseIcsBusyIntervals } from '@/lib/ics-parser';
import {
  buildRotationPlanFromSlots,
  detectDstDrift,
  evaluateFullDay,
  evaluateSlot,
  findBestSingleSlots,
  groupPlacesByTimezone,
  solveFairRotation,
} from '@/lib/timezone-engine';
import type {
  BusyInterval,
  CityOption,
  LivePollRecord,
  PlaceEntry,
  PollVoter,
  RotationCadence,
  SavedSquad,
  ScheduleMode,
  ScheduleVibe,
  SquadPreset,
  TimezoneGroup,
  VoteChoice,
  ZoneWeight,
} from '@/lib/types';
import { CircadianTimeline } from './CircadianTimeline';
import { ExportPanel } from './ExportPanel';
import { FairnessPanel } from './FairnessPanel';

const DEFAULT_PRESET = SQUAD_PRESETS[0];
const SAVED_SQUADS_KEY = 'fairslot:saved-squads:v1';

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
    weight: 'core',
    noSleepGuardrail: false,
  }));
}

export function FairSlotApp() {
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [use24h, setUse24h] = useState(false);
  const [nowUtcMinute, setNowUtcMinute] = useState<number | null>(null);

  const [activePresetId, setActivePresetId] = useState<string | null>(DEFAULT_PRESET.id);
  const [hangoutTitle, setHangoutTitle] = useState(DEFAULT_PRESET.hangoutTitle);
  const [dateStr, setDateStr] = useState(defaultDateString);
  const [durationMinutes, setDurationMinutes] = useState(DEFAULT_PRESET.durationMinutes);
  const [vibe, setVibe] = useState<ScheduleVibe>(DEFAULT_PRESET.vibe);
  const [mode, setMode] = useState<ScheduleMode>('single');
  const [cadence, setCadence] = useState<RotationCadence>('weekly');
  const [places, setPlaces] = useState<PlaceEntry[]>(() =>
    buildPlacesFromPreset(DEFAULT_PRESET)
  );
  const [utcStartMinute, setUtcStartMinute] = useState<number>(240);

  // Saved custom squads in browser localStorage
  const [savedSquads, setSavedSquads] = useState<SavedSquad[]>([]);
  const [savingSquadOpen, setSavingSquadOpen] = useState(false);
  const [savingSquadName, setSavingSquadName] = useState('');

  // Manual pinned/nudged rotation week overrides
  const [customRotationMinutes, setCustomRotationMinutes] = useState<number[] | null>(
    null
  );

  // Local privacy-first .ics busy intervals (never uploaded)
  const [busyIntervals, setBusyIntervals] = useState<BusyInterval[]>([]);

  // Async Squad Poll state + Optional Real-Time Live Poll (/api/poll)
  const [pollCandidateMinutes, setPollCandidateMinutes] = useState<number[] | null>(null);
  const [pollVoters, setPollVoters] = useState<PollVoter[]>([]);
  const [livePollId, setLivePollId] = useState<string | null>(null);
  const [livePollStorage, setLivePollStorage] = useState<'redis' | 'memory' | null>(null);
  const [livePollBusy, setLivePollBusy] = useState(false);

  // Quick /fairslot command bar
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandInput, setCommandInput] = useState('');
  const commandInputRef = useRef<HTMLInputElement | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);

  const applyLivePollRecord = useCallback(
    (record: LivePollRecord, storage: 'redis' | 'memory') => {
      setActivePresetId(null);
      setLivePollId(record.id);
      setLivePollStorage(storage);
      setHangoutTitle(record.title);
      setDateStr(record.date);
      setDurationMinutes(record.duration);
      setVibe(record.vibe);
      setPlaces(record.places);
      setPollCandidateMinutes(record.candidates);
      setPollVoters(record.voters);
      setMode('poll');
      if (record.candidates[0] !== undefined) {
        setUtcStartMinute(record.candidates[0]);
      }
    },
    []
  );

  // Hydrate theme, live NOW hairline, saved squads, live ?poll=ID, or shared #s= hash
  useEffect(() => {
    let mounted = true;

    const updateNow = () => {
      const d = new Date();
      setNowUtcMinute(d.getUTCHours() * 60 + d.getUTCMinutes());
    };

    const init = async () => {
      await Promise.resolve();
      if (!mounted) return;

      updateNow();

      const curTheme =
        document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
      setTheme(curTheme);

      try {
        const rawSaved = localStorage.getItem(SAVED_SQUADS_KEY);
        if (rawSaved) {
          const parsed = JSON.parse(rawSaved) as SavedSquad[];
          if (Array.isArray(parsed)) {
            setSavedSquads(parsed.slice(0, 10));
          }
        }
      } catch {
        // Ignore storage read errors
      }

      const now = new Date();
      const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
        2,
        '0'
      )}-${String(now.getDate()).padStart(2, '0')}`;

      // Check for live short-link poll (?poll=...)
      const params = new URLSearchParams(window.location.search);
      const pollId = params.get('poll')?.trim();
      if (pollId) {
        try {
          const res = await fetch(`/api/poll/${encodeURIComponent(pollId)}`);
          if (res.ok && mounted) {
            const data = (await res.json()) as {
              poll: LivePollRecord;
              storage: 'redis' | 'memory';
            };
            applyLivePollRecord(data.poll, data.storage);
            return;
          }
        } catch {
          // Fall through to default state if poll expired
        }
      }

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
          setCadence(decoded.cadence ?? 'weekly');
          setUtcStartMinute(decoded.utcMinute);
          setCustomRotationMinutes(decoded.customRotationMinutes ?? null);
          setPollCandidateMinutes(decoded.pollCandidates ?? null);
          if (decoded.pollVoters) {
            setPollVoters(
              decoded.pollVoters.map((v, idx) => {
                const numericVotes: Record<number, VoteChoice> = {};
                for (const [k, choice] of Object.entries(v.v)) {
                  numericVotes[Number(k)] = choice;
                }
                return { id: `shared-v-${idx + 1}`, label: v.l, votes: numericVotes };
              })
            );
          }
          setPlaces(
            decoded.places.map((p, idx) => ({
              id: `shared-${idx + 1}`,
              city: p.c,
              tz: p.t,
              freeStart: p.fs,
              freeEnd: p.fe,
              weight: p.w ?? 'core',
              noSleepGuardrail: Boolean(p.g),
            }))
          );
          return;
        }
      }

      setDateStr(todayIso);
    };

    void init();
    const timer = setInterval(updateNow, 60_000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [applyLivePollRecord]);

  const autoLocalDay = vibe === 'auto';

  const groups = useMemo(
    () => groupPlacesByTimezone(places, dateStr),
    [places, dateStr]
  );

  const dstAlerts = useMemo(
    () => detectDstDrift(groups, dateStr, 56),
    [groups, dateStr]
  );

  const allSlots = useMemo(
    () =>
      evaluateFullDay(groups, dateStr, durationMinutes, busyIntervals, autoLocalDay),
    [groups, dateStr, durationMinutes, busyIntervals, autoLocalDay]
  );

  const topSlots = useMemo(() => findBestSingleSlots(allSlots, 3), [allSlots]);

  const activeSlot = useMemo(
    () =>
      evaluateSlot(
        groups,
        dateStr,
        utcStartMinute,
        durationMinutes,
        busyIntervals,
        autoLocalDay
      ),
    [groups, dateStr, utcStartMinute, durationMinutes, busyIntervals, autoLocalDay]
  );

  const rotation2 = useMemo(
    () => solveFairRotation(groups, allSlots, 2),
    [groups, allSlots]
  );
  const rotation3 = useMemo(
    () => solveFairRotation(groups, allSlots, 3),
    [groups, allSlots]
  );
  const rotation4 = useMemo(
    () => solveFairRotation(groups, allSlots, 4),
    [groups, allSlots]
  );

  const baseRotation =
    mode === 'rotate-2'
      ? rotation2
      : mode === 'rotate-3'
      ? rotation3
      : mode === 'rotate-4'
      ? rotation4
      : null;

  const activeRotation = useMemo(() => {
    if (!baseRotation) return null;
    if (
      !customRotationMinutes ||
      customRotationMinutes.length !== baseRotation.cycleWeeks
    ) {
      return baseRotation;
    }
    const customSlots = customRotationMinutes.map((min) =>
      evaluateSlot(groups, dateStr, min, durationMinutes, busyIntervals, autoLocalDay)
    );
    const bestSingleMin = topSlots[0]?.minComfort ?? 0;
    return buildRotationPlanFromSlots(
      groups,
      customSlots,
      bestSingleMin,
      baseRotation.cycleWeeks
    );
  }, [
    baseRotation,
    customRotationMinutes,
    groups,
    dateStr,
    durationMinutes,
    busyIntervals,
    autoLocalDay,
    topSlots,
  ]);

  const pollCandidates = useMemo(() => {
    if (pollCandidateMinutes && pollCandidateMinutes.length > 0) {
      return pollCandidateMinutes.map((min) =>
        evaluateSlot(groups, dateStr, min, durationMinutes, busyIntervals, autoLocalDay)
      );
    }
    return topSlots;
  }, [
    pollCandidateMinutes,
    groups,
    dateStr,
    durationMinutes,
    busyIntervals,
    autoLocalDay,
    topSlots,
  ]);

  const vibeScores = useMemo(() => {
    const scoreForVibe = (targetVibe: ScheduleVibe) => {
      const win = VIBE_WINDOWS[targetVibe];
      const tempPlaces = places.map((p) => ({
        ...p,
        freeStart: win.start,
        freeEnd: win.end,
      }));
      const tempGroups = groupPlacesByTimezone(tempPlaces, dateStr);
      const slots = evaluateFullDay(
        tempGroups,
        dateStr,
        durationMinutes,
        busyIntervals,
        targetVibe === 'auto'
      );
      return findBestSingleSlots(slots, 1)[0]?.fairnessScore ?? 0;
    };
    return {
      auto: scoreForVibe('auto'),
      weekends: scoreForVibe('weekends'),
      weekdays: scoreForVibe('weekdays'),
    };
  }, [places, dateStr, durationMinutes, busyIntervals]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (e.key === 'Escape' && commandOpen) {
        setCommandOpen(false);
        return;
      }

      if (!inField && e.key === '/') {
        e.preventDefault();
        setCommandOpen(true);
        setTimeout(() => commandInputRef.current?.focus(), 20);
        return;
      }

      if (inField || mode === 'rotate-2' || mode === 'rotate-3' || mode === 'rotate-4') {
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
  }, [mode, commandOpen]);

  const persistSavedSquads = (next: SavedSquad[]) => {
    setSavedSquads(next);
    try {
      localStorage.setItem(SAVED_SQUADS_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  };

  const handleSaveCurrentSquad = (e: React.FormEvent) => {
    e.preventDefault();
    const label = savingSquadName.trim().slice(0, 32) || hangoutTitle.trim() || 'My Squad';
    const entry: SavedSquad = {
      id: `saved-${Date.now()}`,
      label,
      hangoutTitle,
      durationMinutes,
      vibe,
      places,
    };
    const next = [entry, ...savedSquads.filter((s) => s.label.toLowerCase() !== label.toLowerCase())].slice(0, 10);
    persistSavedSquads(next);
    setActivePresetId(entry.id);
    setSavingSquadOpen(false);
    setSavingSquadName('');
    showToast(`Saved "${label}" locally`);
  };

  const handleLoadSavedSquad = (squad: SavedSquad) => {
    setActivePresetId(squad.id);
    setHangoutTitle(squad.hangoutTitle);
    setDurationMinutes(squad.durationMinutes);
    setVibe(squad.vibe);
    setPlaces(squad.places);
    setCustomRotationMinutes(null);
    setLivePollId(null);

    const nextGroups = groupPlacesByTimezone(squad.places, dateStr);
    const slots = evaluateFullDay(
      nextGroups,
      dateStr,
      squad.durationMinutes,
      busyIntervals,
      squad.vibe === 'auto'
    );
    const best = findBestSingleSlots(slots, 1)[0];
    if (best) setUtcStartMinute(best.utcStartMinute);
    showToast(`Loaded "${squad.label}"`);
  };

  const handleDeleteSavedSquad = (id: string) => {
    const next = savedSquads.filter((s) => s.id !== id);
    persistSavedSquads(next);
    if (activePresetId === id) setActivePresetId(null);
    showToast('Removed saved squad');
  };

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
    setCustomRotationMinutes(null);
    const updated = places.map((p) => ({
      ...p,
      freeStart: win.start,
      freeEnd: win.end,
    }));
    setPlaces(updated);

    const nextGroups = groupPlacesByTimezone(updated, dateStr);
    const nextSlots = evaluateFullDay(
      nextGroups,
      dateStr,
      durationMinutes,
      busyIntervals,
      nextVibe === 'auto'
    );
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
    setCustomRotationMinutes(null);
    setPollCandidateMinutes(null);
    setPollVoters([]);
    setLivePollId(null);
    setBusyIntervals([]);

    const nextGroups = groupPlacesByTimezone(nextPlaces, dateStr);
    const slots = evaluateFullDay(
      nextGroups,
      dateStr,
      preset.durationMinutes,
      [],
      preset.vibe === 'auto'
    );
    const best = findBestSingleSlots(slots, 1)[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
    }
    showToast(`Loaded "${preset.label}"`);
  };

  const handleRunCommand = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commandInput.trim()) return;
    const parsed = parseFairSlotCommand(commandInput);
    if (parsed.places.length < 2) {
      showToast('Enter at least 2 places, e.g. /fairslot Tangerang Pasadena Taipei 2h auto');
      return;
    }

    setActivePresetId(null);
    setPlaces(parsed.places);
    setDurationMinutes(parsed.durationMinutes);
    setVibe(parsed.vibe);
    setMode(parsed.mode);
    setCustomRotationMinutes(null);
    setPollCandidateMinutes(null);
    setPollVoters([]);
    setLivePollId(null);

    const nextGroups = groupPlacesByTimezone(parsed.places, dateStr);
    const nextSlots = evaluateFullDay(
      nextGroups,
      dateStr,
      parsed.durationMinutes,
      [],
      parsed.vibe === 'auto'
    );
    const best = findBestSingleSlots(nextSlots, 1)[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
    }

    setCommandOpen(false);
    setCommandInput('');
    showToast(
      `Applied /fairslot (${parsed.places.length} places → ${nextGroups.length} zones)`
    );
  };

  const handleSnapToBest = () => {
    const best = topSlots[0];
    if (best) {
      setUtcStartMinute(best.utcStartMinute);
      showToast(`Snapped to best hangout (${best.fairnessScore}/100)`);
    }
  };

  const handleUpdateGroupConfig = (
    group: TimezoneGroup,
    patch: {
      freeStart?: number;
      freeEnd?: number;
      weight?: ZoneWeight;
      noSleepGuardrail?: boolean;
    }
  ) => {
    setActivePresetId(null);
    setCustomRotationMinutes(null);
    setPlaces((prev) =>
      prev.map((p) =>
        group.placeIds.includes(p.id)
          ? {
              ...p,
              ...(patch.freeStart !== undefined ? { freeStart: patch.freeStart } : {}),
              ...(patch.freeEnd !== undefined ? { freeEnd: patch.freeEnd } : {}),
              ...(patch.weight !== undefined ? { weight: patch.weight } : {}),
              ...(patch.noSleepGuardrail !== undefined
                ? { noSleepGuardrail: patch.noSleepGuardrail }
                : {}),
            }
          : p
      )
    );
  };

  const handleRemovePlace = (placeId: string) => {
    setActivePresetId(null);
    setCustomRotationMinutes(null);
    setPlaces((prev) => prev.filter((p) => p.id !== placeId));
  };

  const handleRemoveGroup = (group: TimezoneGroup) => {
    setActivePresetId(null);
    setCustomRotationMinutes(null);
    setPlaces((prev) => prev.filter((p) => !group.placeIds.includes(p.id)));
  };

  const handleAddPlace = (city: CityOption) => {
    const win = VIBE_WINDOWS[vibe];
    setActivePresetId(null);
    setCustomRotationMinutes(null);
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
          weight: 'core',
          noSleepGuardrail: false,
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
      setCustomRotationMinutes(null);
      setPlaces((prev) => [
        ...prev,
        {
          id: `local-${Date.now()}`,
          city: cityLabel,
          tz: localTz,
          freeStart: win.start,
          freeEnd: win.end,
          weight: 'core',
          noSleepGuardrail: false,
        },
      ]);
      showToast(`Added your timezone (${cityLabel})`);
    } catch {
      showToast('Could not detect browser timezone');
    }
  };

  const handleImportIcsFile = async (file: File, targetGroup: TimezoneGroup) => {
    try {
      const text = await file.text();
      const parsed = parseIcsBusyIntervals(text, dateStr, targetGroup.id, targetGroup.tz);
      setBusyIntervals((prev) => [
        ...prev.filter((b) => b.groupId !== targetGroup.id),
        ...parsed,
      ]);
      showToast(
        parsed.length > 0
          ? `Overlaid ${parsed.length} busy block${parsed.length === 1 ? '' : 's'} onto ${targetGroup.primaryCity} (local only)`
          : `No busy events found around ${dateStr} in ${file.name}`
      );
    } catch {
      showToast('Could not parse .ics file');
    }
  };

  const handleNudgeRotationWeek = (weekIdx: number, deltaMinutes: number) => {
    if (!activeRotation) return;
    const baseMins = activeRotation.slots.map((s) => s.utcStartMinute);
    baseMins[weekIdx] = (baseMins[weekIdx] + deltaMinutes + 1440) % 1440;
    setCustomRotationMinutes(baseMins);
  };

  const handleSwitchMode = (nextMode: ScheduleMode) => {
    setMode(nextMode);
    setCustomRotationMinutes(null);
    if (nextMode === 'poll' && !pollCandidateMinutes) {
      setPollCandidateMinutes(topSlots.map((s) => s.utcStartMinute));
    }
  };

  const handleCreateOrCopyLivePoll = async () => {
    if (livePollId) {
      const url = `${window.location.origin}${window.location.pathname}?poll=${livePollId}`;
      try {
        await navigator.clipboard.writeText(url);
        showToast('Copied Live Poll link!');
      } catch {
        showToast('Live Poll URL is in your address bar');
      }
      return;
    }

    setLivePollBusy(true);
    try {
      const res = await fetch('/api/poll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: hangoutTitle,
          date: dateStr,
          duration: durationMinutes,
          vibe,
          candidates: pollCandidates.map((c) => c.utcStartMinute),
          places,
          voters: pollVoters,
        }),
      });
      if (!res.ok) {
        showToast('Could not create live poll');
        return;
      }
      const data = (await res.json()) as {
        id: string;
        poll: LivePollRecord;
        storage: 'redis' | 'memory';
      };
      setLivePollId(data.id);
      setLivePollStorage(data.storage);
      const url = `${window.location.origin}${window.location.pathname}?poll=${data.id}`;
      window.history.replaceState(null, '', `?poll=${data.id}`);
      try {
        await navigator.clipboard.writeText(url);
        showToast('Created & copied Live Poll link (7d TTL)!');
      } catch {
        showToast('Live Poll created — copy URL from address bar');
      }
    } catch {
      showToast('Network error creating live poll');
    } finally {
      setLivePollBusy(false);
    }
  };

  const handleRefreshLivePoll = async () => {
    if (!livePollId) return;
    setLivePollBusy(true);
    try {
      const res = await fetch(`/api/poll/${encodeURIComponent(livePollId)}`);
      if (!res.ok) {
        showToast('Poll expired or not found');
        return;
      }
      const data = (await res.json()) as {
        poll: LivePollRecord;
        storage: 'redis' | 'memory';
      };
      setPollVoters(data.poll.voters);
      setLivePollStorage(data.storage);
      showToast(`Synced ${data.poll.voters.length} vote${data.poll.voters.length === 1 ? '' : 's'}`);
    } catch {
      showToast('Failed to refresh live poll');
    } finally {
      setLivePollBusy(false);
    }
  };

  const handleAddPollVote = async (label: string, votes: Record<number, VoteChoice>) => {
    if (livePollId) {
      setLivePollBusy(true);
      try {
        const res = await fetch(`/api/poll/${encodeURIComponent(livePollId)}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ label, votes }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            poll: LivePollRecord;
            storage: 'redis' | 'memory';
          };
          setPollVoters(data.poll.voters);
          setLivePollStorage(data.storage);
          showToast(`Submitted live vote for ${label}`);
          return;
        }
      } catch {
        // Fallback to local update if network fails
      } finally {
        setLivePollBusy(false);
      }
    }

    setPollVoters((prev) => {
      const existingIdx = prev.findIndex(
        (v) => v.label.toLowerCase() === label.toLowerCase()
      );
      const nextVoter: PollVoter = {
        id: `v-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        label,
        votes,
      };
      if (existingIdx >= 0) {
        return prev.map((v, i) => (i === existingIdx ? nextVoter : v));
      }
      return [...prev, nextVoter];
    });
    showToast(`Recorded vote for ${label}`);
  };

  const handleMergePollLink = (rawLink: string) => {
    const hashIdx = rawLink.indexOf('#s=');
    const token = hashIdx >= 0 ? rawLink.slice(hashIdx + 3).trim() : rawLink.trim();
    const decoded = decodeShareState(token);
    if (!decoded || !decoded.pollVoters || decoded.pollVoters.length === 0) {
      showToast('No poll votes found in that link');
      return;
    }

    let mergedCount = 0;
    setPollVoters((prev) => {
      const next = [...prev];
      for (const incoming of decoded.pollVoters ?? []) {
        const numericVotes: Record<number, VoteChoice> = {};
        for (const [k, choice] of Object.entries(incoming.v)) {
          numericVotes[Number(k)] = choice;
        }
        const idx = next.findIndex(
          (v) => v.label.toLowerCase() === incoming.l.toLowerCase()
        );
        const entry: PollVoter = {
          id: `merged-${Date.now()}-${mergedCount}`,
          label: incoming.l,
          votes: numericVotes,
        };
        if (idx >= 0) {
          next[idx] = entry;
        } else {
          next.push(entry);
        }
        mergedCount++;
      }
      return next;
    });

    showToast(`Merged ${mergedCount} friend vote${mergedCount === 1 ? '' : 's'}!`);
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${label}`);
    } catch {
      showToast('Clipboard blocked — copy from preview box');
    }
  };

  const buildShareUrl = (forceMode?: ScheduleMode) => {
    const effectiveMode = forceMode ?? mode;
    const encoded = encodeShareState({
      title: hangoutTitle,
      date: dateStr,
      utcMinute: utcStartMinute,
      duration: durationMinutes,
      vibe,
      mode: effectiveMode,
      cadence,
      ...(customRotationMinutes ? { customRotationMinutes } : {}),
      ...(effectiveMode === 'poll' || pollVoters.length > 0
        ? {
            pollCandidates: pollCandidates.map((c) => c.utcStartMinute),
            pollVoters: pollVoters.map((v) => ({
              l: v.label,
              v: Object.fromEntries(
                Object.entries(v.votes).map(([k, val]) => [String(k), val])
              ),
            })),
          }
        : {}),
      places: places.map((p) => ({
        c: p.city,
        t: p.tz,
        fs: p.freeStart,
        fe: p.freeEnd,
        ...(p.weight && p.weight !== 'core' ? { w: p.weight } : {}),
        ...(p.noSleepGuardrail ? { g: true } : {}),
      })),
    });

    window.history.replaceState(null, '', `${window.location.pathname}#s=${encoded}`);
    return `${window.location.origin}${window.location.pathname}#s=${encoded}`;
  };

  const handleCopyShareLink = async (forceMode?: ScheduleMode) => {
    const url = buildShareUrl(forceMode);
    try {
      await navigator.clipboard.writeText(url);
      showToast(
        forceMode === 'poll'
          ? 'Copied zero-database #Hash Poll Link!'
          : 'Copied zero-database share link!'
      );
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
            id="btn-toggle-command"
            type="button"
            className="btn btn-secondary btn-xs mono"
            style={{ height: 32 }}
            onClick={() => {
              setCommandOpen((prev) => !prev);
              setTimeout(() => commandInputRef.current?.focus(), 20);
            }}
            title="Quick /fairslot command bar (Shortcut: /)"
          >
            /fairslot
          </button>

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
        {/* Quick /fairslot Command Bar */}
        {commandOpen && (
          <form className="command-bar" onSubmit={handleRunCommand}>
            <span className="mono command-prefix">/fairslot</span>
            <input
              ref={commandInputRef}
              id="input-slash-command"
              type="text"
              className="command-input mono"
              placeholder='Tangerang Bandung HCMC "Negeri Sembilan" Taipei Pasadena 2h auto rotate-3'
              value={commandInput}
              onChange={(e) => setCommandInput(e.target.value)}
            />
            <button type="submit" className="btn btn-primary btn-xs" style={{ height: 30 }}>
              Run
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-xs"
              style={{ height: 30 }}
              onClick={() => setCommandOpen(false)}
            >
              Esc
            </button>
          </form>
        )}

        {/* Compact Hangout Controls Row */}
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

            <div className="segmented" role="group" aria-label="Auto vs Weekends vs Weekdays hangout split">
              <button
                id="btn-vibe-auto"
                type="button"
                className={`segmented-item ${
                  vibe === 'auto' ? 'segmented-item--active' : ''
                }`}
                onClick={() => handleChangeVibe('auto')}
                title="Auto by local day: Sat/Sun use 10a–11p, Mon–Fri use 6p–11:30p (great for Pasadena Fri night = Asia Sat morning)"
              >
                Auto
                <span className="vibe-score-chip">{vibeScores.auto}</span>
              </button>
              <button
                id="btn-vibe-weekends"
                type="button"
                className={`segmented-item ${
                  vibe === 'weekends' ? 'segmented-item--active' : ''
                }`}
                onClick={() => handleChangeVibe('weekends')}
                title="Weekends hangout hours: 10:00 AM – 11:00 PM"
              >
                Weekends
                <span className="vibe-score-chip">{vibeScores.weekends}</span>
              </button>
              <button
                id="btn-vibe-weekdays"
                type="button"
                className={`segmented-item ${
                  vibe === 'weekdays' ? 'segmented-item--active' : ''
                }`}
                onClick={() => handleChangeVibe('weekdays')}
                title="Weekdays after work/school: 6:00 PM – 11:30 PM"
              >
                Weekdays
                <span className="vibe-score-chip">{vibeScores.weekdays}</span>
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

        {/* Squad Presets + Local Saved Squads Strip */}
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

            {savedSquads.map((sq) => (
              <span key={sq.id} className="saved-squad-pill">
                <button
                  type="button"
                  className={`preset-btn ${
                    activePresetId === sq.id ? 'preset-btn--active' : ''
                  }`}
                  onClick={() => handleLoadSavedSquad(sq)}
                >
                  ★ {sq.label}
                </button>
                <button
                  type="button"
                  className="micro-btn micro-btn--danger"
                  onClick={() => handleDeleteSavedSquad(sq.id)}
                  aria-label={`Delete saved squad ${sq.label}`}
                  title="Delete saved squad"
                >
                  ×
                </button>
              </span>
            ))}

            {!savingSquadOpen ? (
              <button
                id="btn-open-save-squad"
                type="button"
                className="preset-btn"
                onClick={() => setSavingSquadOpen(true)}
                title="Save current squad locally in your browser"
              >
                + Save Squad
              </button>
            ) : (
              <form className="save-squad-form" onSubmit={handleSaveCurrentSquad}>
                <input
                  id="input-save-squad-name"
                  type="text"
                  className="field-input"
                  style={{ height: 27, width: 140, fontSize: 12 }}
                  placeholder="Squad name…"
                  value={savingSquadName}
                  onChange={(e) => setSavingSquadName(e.target.value)}
                  autoFocus
                />
                <button
                  id="btn-confirm-save-squad"
                  type="submit"
                  className="btn btn-primary btn-xs"
                  style={{ height: 27 }}
                >
                  Save
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-xs"
                  style={{ height: 27 }}
                  onClick={() => setSavingSquadOpen(false)}
                >
                  Cancel
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Upcoming DST Drift Alert Banner */}
        {dstAlerts.length > 0 && (
          <div className="dst-banner" role="status">
            <span>
              <strong>DST Drift Alert:</strong>{' '}
              {dstAlerts
                .map(
                  (a) =>
                    `${a.placeLabel} shifts ${a.deltaMinutes > 0 ? '+' : ''}${
                      a.deltaMinutes / 60
                    }h on ${a.shiftDateStr} (${a.oldAbbr} → ${a.newAbbr})`
                )
                .join(' · ')}
            </span>
            <button
              id="btn-preview-dst-date"
              type="button"
              className="btn btn-secondary btn-xs"
              onClick={() => {
                setDateStr(dstAlerts[0].shiftDateStr);
                showToast(`Previewing post-DST date (${dstAlerts[0].shiftDateStr})`);
              }}
            >
              Preview {dstAlerts[0].shiftDateStr}
            </button>
          </div>
        )}

        {/* Compact Circadian Timeline */}
        <CircadianTimeline
          places={places}
          groups={groups}
          dateStr={dateStr}
          durationMinutes={durationMinutes}
          utcStartMinute={utcStartMinute}
          use24h={use24h}
          autoLocalDay={autoLocalDay}
          nowUtcMinute={nowUtcMinute}
          mode={mode}
          allSlots={allSlots}
          activeSlot={activeSlot}
          rotation={activeRotation}
          busyIntervals={busyIntervals}
          onChangeUtcMinute={setUtcStartMinute}
          onUpdateGroupConfig={handleUpdateGroupConfig}
          onRemovePlace={handleRemovePlace}
          onRemoveGroup={handleRemoveGroup}
          onAddPlace={handleAddPlace}
          onAddLocalTimezone={handleAddLocalTimezone}
          onImportIcsFile={handleImportIcsFile}
          onClearBusyIntervals={() => {
            setBusyIntervals([]);
            showToast('Cleared local .ics busy overlay');
          }}
          onSnapToBest={handleSnapToBest}
        />

        {/* Compact Bottom Analysis / Rotation / Poll + Share */}
        <div className="bottom-grid">
          <FairnessPanel
            groups={groups}
            mode={mode}
            cadence={cadence}
            use24h={use24h}
            utcStartMinute={utcStartMinute}
            activeSlot={activeSlot}
            topSlots={topSlots}
            activeRotation={activeRotation}
            rotation2={rotation2}
            hasCustomWeekPins={Boolean(customRotationMinutes)}
            pollCandidates={pollCandidates}
            pollVoters={pollVoters}
            livePollId={livePollId}
            livePollStorage={livePollStorage}
            livePollBusy={livePollBusy}
            onSelectUtcMinute={setUtcStartMinute}
            onSwitchMode={handleSwitchMode}
            onChangeCadence={setCadence}
            onNudgeRotationWeek={handleNudgeRotationWeek}
            onResetRotationPins={() => {
              setCustomRotationMinutes(null);
              showToast('Reset rotation to auto-optimal');
            }}
            onAddPollVote={(lbl, v) => void handleAddPollVote(lbl, v)}
            onRemovePollVoter={(id) =>
              setPollVoters((prev) => prev.filter((v) => v.id !== id))
            }
            onMergePollLink={handleMergePollLink}
            onCopyPollLink={() => void handleCopyShareLink('poll')}
            onCreateLivePoll={() => void handleCreateOrCopyLivePoll()}
            onRefreshLivePoll={() => void handleRefreshLivePoll()}
          />

          <ExportPanel
            hangoutTitle={hangoutTitle}
            dateStr={dateStr}
            groups={groups}
            mode={mode}
            cadence={cadence}
            activeSlot={activeSlot}
            rotation={activeRotation}
            use24h={use24h}
            onCopyText={handleCopyText}
            onCopyShareLink={() => void handleCopyShareLink()}
            onToast={showToast}
          />
        </div>
      </main>

      <footer className="app-footer">
        <span>
          Zero-setup default · Optional Upstash Redis for 7-day live polls · Slash API at{' '}
          <code className="mono">/api/slash</code>.
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span className="kbd">/</span> Command · <span className="kbd">←</span>{' '}
          <span className="kbd">→</span> Nudge 30m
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
