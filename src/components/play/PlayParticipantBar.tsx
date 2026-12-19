'use client';

import React, { useState } from 'react';
import { UserPlus, Check } from 'lucide-react';
import type { Participant } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';

interface PlayParticipantBarProps {
  participants: Participant[];
  activeParticipantId: string;
  onSelect: (id: string) => void;
  onAddParticipant: (name: string) => void;
}

export function PlayParticipantBar({
  participants,
  activeParticipantId,
  onSelect,
  onAddParticipant,
}: PlayParticipantBarProps) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddParticipant(trimmed);
    setNewName('');
    setAdding(false);
  };

  return (
    <div className="aurora-masthead text-aurora-ink px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-widest text-aurora-emerald font-extrabold">
            GUEST PROFILE • PLAYER SWITCHER
          </p>
          <p className="font-display text-lg font-extrabold leading-tight truncate">
            {participants.find((p) => p.id === activeParticipantId)?.name ?? 'เลือกผู้เล่น'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/30 px-3.5 min-h-[48px] text-xs font-bold text-aurora-snow shrink-0"
        >
          <UserPlus className="h-4 w-4 text-aurora-emerald" />
          เพิ่มเพื่อน
        </button>
      </div>

      {/* Quick horizontal participant pills (>= 48dp height) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {participants.map((p) => {
          const active = p.id === activeParticipantId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              className={`tactile-btn inline-flex items-center gap-2 rounded-full pl-1.5 pr-3.5 min-h-[48px] text-xs font-bold shrink-0 border ${
                active
                  ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                  : 'bg-aurora-slab/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
              }`}
            >
              <ParticipantAvatar participant={p} size="sm" />
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>

      {adding && (
        <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="พิมพ์ชื่อเพื่อนใหม่..."
            aria-label="ชื่อเพื่อนใหม่"
            className="flex-1 min-h-[48px] rounded-xl bg-aurora-sky/90 text-aurora-ink placeholder:text-aurora-muted border border-aurora-rim/30 px-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
          />
          <button
            type="submit"
            className="tactile-btn inline-flex items-center gap-1 rounded-xl fairy-gold px-4 min-h-[48px] text-sm font-extrabold"
          >
            <Check className="h-4 w-4" />
            เพิ่ม
          </button>
        </form>
      )}
    </div>
  );
}
