'use client';

import React from 'react';
import { Star } from 'lucide-react';

interface StarRatingProps {
  value: number;
  onChange: (stars: 1 | 2 | 3 | 4 | 5) => void;
  disabled?: boolean;
  label: string;
}

export function StarRating({
  value,
  onChange,
  disabled = false,
  label,
}: StarRatingProps) {
  const levels: (1 | 2 | 3 | 4 | 5)[] = [1, 2, 3, 4, 5];

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex items-center gap-0.5 sm:gap-1"
    >
      {levels.map((star) => {
        const active = star <= value;
        return (
          <button
            key={star}
            type="button"
            role="radio"
            aria-checked={value === star}
            aria-label={`ให้ ${star} ดาว`}
            disabled={disabled}
            onClick={() => onChange(star)}
            className={`min-h-[48px] min-w-[44px] sm:min-w-[48px] inline-flex items-center justify-center rounded-xl transition-transform focus:outline-none focus:ring-2 focus:ring-aurora-emerald ${
              disabled
                ? 'opacity-45 cursor-not-allowed'
                : 'hover:scale-110 active:scale-95 hover:bg-aurora-navy/60'
            }`}
          >
            <Star
              className={`h-7 w-7 transition-colors ${
                active
                  ? 'fill-aurora-gold text-aurora-gold drop-shadow-[0_0_8px_rgba(246,196,83,0.45)]'
                  : 'fill-transparent text-aurora-muted/45'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
