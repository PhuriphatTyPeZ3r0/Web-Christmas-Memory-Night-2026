'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

interface CountdownTimerProps {
  timerEndAt: number | null;
  pausedRemaining: number | null;
  fallbackSeconds: number;
  onWarningSecond?: (remainingSec: number) => void;
  size?: 'md' | 'tv';
}

export function CountdownTimer({
  timerEndAt,
  pausedRemaining,
  fallbackSeconds,
  onWarningSecond,
  size = 'md',
}: CountdownTimerProps) {
  const [remainingSec, setRemainingSec] = useState<number>(fallbackSeconds);
  const lastWarnedRef = useRef<number | null>(null);
  const onWarnRef = useRef(onWarningSecond);
  onWarnRef.current = onWarningSecond;

  useEffect(() => {
    const compute = () => {
      if (timerEndAt !== null) {
        const diff = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
        setRemainingSec(diff);
        if (diff > 0 && diff <= 10 && lastWarnedRef.current !== diff) {
          lastWarnedRef.current = diff;
          onWarnRef.current?.(diff);
        }
      } else if (pausedRemaining !== null) {
        setRemainingSec(Math.max(0, Math.ceil(pausedRemaining)));
      } else {
        lastWarnedRef.current = null;
        setRemainingSec(fallbackSeconds);
      }
    };

    compute();
    if (timerEndAt === null) return;
    const id = window.setInterval(compute, 200);
    return () => window.clearInterval(id);
  }, [timerEndAt, pausedRemaining, fallbackSeconds]);

  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const formatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  const isDanger = remainingSec <= 10 && timerEndAt !== null;
  const isDone = remainingSec === 0 && timerEndAt !== null;
  const progressPct = Math.max(
    0,
    Math.min(100, (remainingSec / Math.max(1, fallbackSeconds)) * 100)
  );

  if (size === 'tv') {
    return (
      <div className="flex flex-col items-center gap-3 w-full max-w-md">
        <div
          className={`inline-flex items-center gap-4 px-9 py-3.5 rounded-2xl border font-display font-extrabold tracking-wider transition-colors ${
            isDone
              ? 'bg-aurora-crimson text-aurora-ink border-aurora-gold animate-pulse'
              : isDanger
                ? 'bg-aurora-crimson-tint text-aurora-gold border-aurora-crimson animate-pulse'
                : 'ice-slab-tv text-aurora-ink border-aurora-rim/40'
          }`}
        >
          <Clock className={`h-9 w-9 ${isDanger || isDone ? 'text-aurora-gold' : 'text-aurora-emerald'}`} />
          <span className="text-5xl tabular-nums aurora-title-glow">
            {isDone ? 'หมดเวลา!' : formatted}
          </span>
        </div>

        {/* Broadcast-style linear progress rail */}
        <div className="w-full h-2.5 rounded-full bg-aurora-navy/90 overflow-hidden border border-aurora-rim/25">
          <div
            className={`h-full rounded-full transition-all duration-200 ${
              isDanger || isDone ? 'bg-aurora-crimson' : 'bg-aurora-emerald'
            }`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[48px] rounded-xl border font-display font-bold tabular-nums ${
        isDanger
          ? 'bg-aurora-crimson-tint text-aurora-gold border-aurora-crimson'
          : 'bg-aurora-navy/85 text-aurora-emerald border-aurora-rim/30'
      }`}
    >
      <Clock className="h-4 w-4" />
      <span className="text-lg">{isDone ? '00:00 (หมดเวลา)' : formatted}</span>
    </div>
  );
}
