'use client';

import React, { useMemo, useState } from 'react';
import {
  buildGoogleCalendarUrl,
  buildOutlookCalendarUrl,
  formatChatInvite,
  formatDiscordTimestamps,
  formatMarkdownSchedule,
  generateIcsCalendar,
  isRotationMode,
} from '@/lib/exports';
import type {
  RotationCadence,
  RotationPlan,
  ScheduleMode,
  SlotEvaluation,
  TimezoneGroup,
} from '@/lib/types';

interface ExportPanelProps {
  hangoutTitle: string;
  dateStr: string;
  groups: TimezoneGroup[];
  mode: ScheduleMode;
  cadence: RotationCadence;
  activeSlot: SlotEvaluation;
  rotation: RotationPlan | null;
  use24h: boolean;
  onCopyText: (text: string, label: string) => void;
  onCopyShareLink: () => void;
  onToast: (msg: string) => void;
}

export function ExportPanel({
  hangoutTitle,
  dateStr,
  groups,
  mode,
  cadence,
  activeSlot,
  rotation,
  use24h,
  onCopyText,
  onCopyShareLink,
  onToast,
}: ExportPanelProps) {
  const [format, setFormat] = useState<'chat' | 'discord-ts' | 'markdown'>('chat');

  const previewText = useMemo(() => {
    if (format === 'discord-ts') {
      return formatDiscordTimestamps(
        hangoutTitle,
        dateStr,
        groups,
        mode,
        activeSlot,
        rotation,
        cadence
      );
    }
    if (format === 'markdown') {
      return formatMarkdownSchedule(
        hangoutTitle,
        dateStr,
        groups,
        mode,
        activeSlot,
        rotation,
        use24h
      );
    }
    return formatChatInvite(
      hangoutTitle,
      dateStr,
      groups,
      mode,
      activeSlot,
      rotation,
      use24h,
      cadence
    );
  }, [format, hangoutTitle, dateStr, groups, mode, activeSlot, rotation, use24h, cadence]);

  const googleCalUrl = useMemo(
    () =>
      buildGoogleCalendarUrl(
        hangoutTitle,
        dateStr,
        groups,
        mode,
        activeSlot,
        rotation,
        use24h,
        cadence
      ),
    [hangoutTitle, dateStr, groups, mode, activeSlot, rotation, use24h, cadence]
  );

  const outlookCalUrl = useMemo(
    () =>
      buildOutlookCalendarUrl(
        hangoutTitle,
        dateStr,
        groups,
        mode,
        activeSlot,
        rotation,
        use24h,
        cadence
      ),
    [hangoutTitle, dateStr, groups, mode, activeSlot, rotation, use24h, cadence]
  );

  const handleDownloadIcs = () => {
    const ics = generateIcsCalendar(
      hangoutTitle,
      dateStr,
      groups,
      mode,
      activeSlot,
      rotation,
      use24h,
      cadence
    );
    const slug = (hangoutTitle || 'fairslot-hangout')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const filename = `${slug || 'hangout'}${isRotationMode(mode) ? `-${mode}` : ''}.ics`;
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onToast(`Downloaded ${filename}`);
  };

  return (
    <section className="panel-card" aria-label="Share hangout schedule">
      <div className="panel-header">
        <h2 className="panel-title">Share with Friends</h2>
        <div className="segmented" role="tablist" aria-label="Copy format">
          <button
            id="tab-export-chat"
            type="button"
            role="tab"
            aria-selected={format === 'chat'}
            className={`segmented-item ${
              format === 'chat' ? 'segmented-item--active' : ''
            }`}
            onClick={() => setFormat('chat')}
          >
            Chat
          </button>
          <button
            id="tab-export-discord-ts"
            type="button"
            role="tab"
            aria-selected={format === 'discord-ts'}
            className={`segmented-item mono ${
              format === 'discord-ts' ? 'segmented-item--active' : ''
            }`}
            onClick={() => setFormat('discord-ts')}
            title="Native Discord <t:UNIX:F> dynamic timestamps"
          >
            &lt;t:Discord&gt;
          </button>
          <button
            id="tab-export-markdown"
            type="button"
            role="tab"
            aria-selected={format === 'markdown'}
            className={`segmented-item ${
              format === 'markdown' ? 'segmented-item--active' : ''
            }`}
            onClick={() => setFormat('markdown')}
          >
            Markdown
          </button>
        </div>
      </div>

      <div className="panel-body">
        <pre className="export-preview">{previewText}</pre>

        <div className="export-actions">
          <button
            id="btn-copy-schedule"
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onCopyText(
                previewText,
                format === 'discord-ts'
                  ? 'Discord timestamps'
                  : format === 'chat'
                  ? 'Chat summary'
                  : 'Markdown table'
              )
            }
          >
            Copy{' '}
            {format === 'discord-ts'
              ? '<t:Discord>'
              : format === 'chat'
              ? 'for Chat'
              : 'Markdown'}
          </button>

          <button
            id="btn-download-ics"
            type="button"
            className="btn btn-secondary"
            onClick={handleDownloadIcs}
          >
            Download .ics {isRotationMode(mode) ? 'Rotation' : 'Invite'}
          </button>
        </div>

        <div className="export-actions">
          <a
            id="link-google-cal"
            href={googleCalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-xs"
            style={{ height: 32, textDecoration: 'none' }}
          >
            + Google Calendar
          </a>
          <a
            id="link-outlook-cal"
            href={outlookCalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary btn-xs"
            style={{ height: 32, textDecoration: 'none' }}
          >
            + Outlook Web
          </a>
        </div>

        <button
          id="btn-copy-share-url"
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          onClick={onCopyShareLink}
        >
          Copy Shareable Link (Zero-Database URL)
        </button>
      </div>
    </section>
  );
}
