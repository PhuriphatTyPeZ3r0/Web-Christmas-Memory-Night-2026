'use client';

import React from 'react';
import { Cloud, Cpu } from 'lucide-react';

interface SyncStatusPillProps {
  syncMode: 'live' | 'local';
  transport?: 'ws' | 'sse' | 'local';
  compact?: boolean;
}

export function SyncStatusPill({
  syncMode,
  transport = 'local',
  compact = false,
}: SyncStatusPillProps) {
  if (syncMode === 'live') {
    const label = compact
      ? 'LIVE NEON'
      : `LIVE NEON SYNC${transport === 'sse' ? ' (SSE)' : transport === 'ws' ? ' (WS)' : ''}`;
    return (
      <span
        data-testid="sync-status-pill"
        className="inline-flex items-center gap-1.5 rounded-full bg-aurora-emerald/15 border border-aurora-emerald/55 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-aurora-emerald shrink-0"
      >
        <span className="h-2 w-2 rounded-full bg-aurora-emerald animate-pulse" />
        <Cloud className="h-3 w-3" />
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      data-testid="sync-status-pill"
      className="inline-flex items-center gap-1.5 rounded-full bg-aurora-gold-wash/90 border border-aurora-gold/45 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-aurora-gold shrink-0"
    >
      <Cpu className="h-3 w-3" />
      <span>{compact ? 'LOCAL MOCK' : 'LOCAL MOCK MODE'}</span>
    </span>
  );
}
