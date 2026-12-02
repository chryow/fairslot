'use client';

import React, { useMemo, useState } from 'react';
import {
  formatMarkdownSchedule,
  formatSlackInvite,
  generateIcsCalendar,
} from '@/lib/exports';
import type { RotationPlan, SlotEvaluation, TeamMember } from '@/lib/types';

interface ExportPanelProps {
  meetingTitle: string;
  dateStr: string;
  members: TeamMember[];
  mode: 'single' | 'rotate-2' | 'rotate-3';
  activeSlot: SlotEvaluation;
  rotation: RotationPlan | null;
  use24h: boolean;
  onCopyText: (text: string, label: string) => void;
  onCopyShareLink: () => void;
  onToast: (msg: string) => void;
}

export function ExportPanel({
  meetingTitle,
  dateStr,
  members,
  mode,
  activeSlot,
  rotation,
  use24h,
  onCopyText,
  onCopyShareLink,
  onToast,
}: ExportPanelProps) {
  const [format, setFormat] = useState<'slack' | 'markdown'>('slack');

  const previewText = useMemo(() => {
    if (format === 'markdown') {
      return formatMarkdownSchedule(
        meetingTitle,
        dateStr,
        members,
        mode,
        activeSlot,
        rotation,
        use24h
      );
    }
    return formatSlackInvite(
      meetingTitle,
      dateStr,
      members,
      mode,
      activeSlot,
      rotation,
      use24h
    );
  }, [format, meetingTitle, dateStr, members, mode, activeSlot, rotation, use24h]);

  const handleDownloadIcs = () => {
    const ics = generateIcsCalendar(
      meetingTitle,
      dateStr,
      members,
      mode,
      activeSlot,
      rotation,
      use24h
    );
    const slug = (meetingTitle || 'fairslot-meeting')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const filename = `${slug || 'meeting'}${mode !== 'single' ? `-${mode}` : ''}.ics`;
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
    <section className="panel-card" aria-label="Export and share schedule">
      <div className="panel-header">
        <h2 className="panel-title">Share &amp; Export</h2>
        <div className="segmented" role="tablist" aria-label="Copy format">
          <button
            id="tab-export-slack"
            type="button"
            role="tab"
            aria-selected={format === 'slack'}
            className={`segmented-item ${
              format === 'slack' ? 'segmented-item--active' : ''
            }`}
            onClick={() => setFormat('slack')}
          >
            Slack / Email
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
                format === 'slack' ? 'Slack invite' : 'Markdown table'
              )
            }
          >
            Copy {format === 'slack' ? 'Slack Summary' : 'Markdown'}
          </button>

          <button
            id="btn-download-ics"
            type="button"
            className="btn btn-secondary"
            onClick={handleDownloadIcs}
          >
            Download .ics {mode !== 'single' ? 'Rotation' : 'Invite'}
          </button>
        </div>

        <button
          id="btn-copy-share-url"
          type="button"
          className="btn btn-secondary"
          style={{ width: '100%' }}
          onClick={onCopyShareLink}
        >
          Copy Shareable Permalink (Zero-Database URL)
        </button>
      </div>
    </section>
  );
}
