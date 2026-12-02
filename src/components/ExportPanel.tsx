'use client';

import React, { useMemo, useState } from 'react';
import {
  formatChatInvite,
  formatMarkdownSchedule,
  generateIcsCalendar,
} from '@/lib/exports';
import type { RotationPlan, SlotEvaluation, TimezoneGroup } from '@/lib/types';

interface ExportPanelProps {
  hangoutTitle: string;
  dateStr: string;
  groups: TimezoneGroup[];
  mode: 'single' | 'rotate-2' | 'rotate-3';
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
  activeSlot,
  rotation,
  use24h,
  onCopyText,
  onCopyShareLink,
  onToast,
}: ExportPanelProps) {
  const [format, setFormat] = useState<'chat' | 'markdown'>('chat');

  const previewText = useMemo(() => {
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
      use24h
    );
  }, [format, hangoutTitle, dateStr, groups, mode, activeSlot, rotation, use24h]);

  const handleDownloadIcs = () => {
    const ics = generateIcsCalendar(
      hangoutTitle,
      dateStr,
      groups,
      mode,
      activeSlot,
      rotation,
      use24h
    );
    const slug = (hangoutTitle || 'fairslot-hangout')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40);
    const filename = `${slug || 'hangout'}${mode !== 'single' ? `-${mode}` : ''}.ics`;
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
            Discord / WA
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
                format === 'chat' ? 'Discord / WhatsApp summary' : 'Markdown table'
              )
            }
          >
            Copy {format === 'chat' ? 'for Chat' : 'Markdown'}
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
          Copy Shareable Link (Zero-Database URL)
        </button>
      </div>
    </section>
  );
}
