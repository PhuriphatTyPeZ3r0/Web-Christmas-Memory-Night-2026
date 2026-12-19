'use client';

import React, { useMemo } from 'react';

interface SnowfallAmbientProps {
  /** Hardware budget: 24-32 simultaneous GPU transform-only snow particles for TCL 40S5K_N 1 GB RAM */
  snowflakeCount?: number;
}

export function SnowfallAmbient({ snowflakeCount = 28 }: SnowfallAmbientProps) {
  const count = Math.min(32, Math.max(20, snowflakeCount));

  // Deterministic layout prevents SSR/CSR hydration mismatch
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => {
        const left = ((i * 37 + 11) % 98) + 1;
        const size = 3.5 + (i % 4) * 1.6;
        const duration = 10 + ((i * 7) % 10);
        const delay = -((i * 1.37) % 14);
        const drift = (i % 2 === 0 ? 1 : -1) * (12 + (i % 4) * 8);
        const opacity = i % 3 === 0 ? 0.85 : 0.55;
        const isEmerald = i % 7 === 0;
        const isGold = i % 11 === 0;
        return { id: i, left, size, duration, delay, drift, opacity, isEmerald, isGold };
      }),
    [count]
  );

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden z-0"
    >
      {/* Subtle Frost Specular Edge Frame (Zero live blur — Mali-G31 safe) */}
      <div className="absolute inset-3 rounded-[24px] border border-aurora-rim/15" />

      {/* Lightweight GPU-only snow & aurora bokeh particles (transform: translate3d + opacity only) */}
      {flakes.map((flake) => (
        <span
          key={flake.id}
          className={`animate-snowfall absolute top-0 rounded-full ${
            flake.isGold
              ? 'bg-aurora-gold'
              : flake.isEmerald
                ? 'bg-aurora-emerald'
                : 'bg-aurora-rim'
          }`}
          style={
            {
              left: `${flake.left}%`,
              width: `${flake.size}px`,
              height: `${flake.size}px`,
              opacity: flake.opacity,
              '--fall-duration': `${flake.duration}s`,
              '--fall-delay': `${flake.delay}s`,
              '--drift': `${flake.drift}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
