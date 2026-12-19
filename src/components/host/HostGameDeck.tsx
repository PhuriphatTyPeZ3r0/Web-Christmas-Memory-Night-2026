'use client';

import React, { useState } from 'react';
import {
  Disc3,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Shuffle,
  Swords,
  Trash2,
} from 'lucide-react';
import type { GameId, Participant, PenaltyItem, RoomState, WordCategory } from '@/lib/types';
import { CountdownTimer } from '@/components/ui/CountdownTimer';

interface HostGameDeckProps {
  room: RoomState;
  participants: Participant[];
  onSetActiveGame: (game: GameId) => void;
  onSetRoundSeconds: (seconds: number) => void;
  onStartTimer: () => void;
  onPauseTimer: () => void;
  onResetTimer: () => void;
  onSetWordCategory: (cat: WordCategory | 'all' | 'custom') => void;
  onDrawNextWord: () => void;
  onRollBlindHitMatch: () => void;
  onMarkBlindHitLoser: (loserId: string, sendToWheel?: boolean) => void;
  onUpdatePenalties: (items: PenaltyItem[]) => void;
  onSpinWheel: (loserId?: string | null) => void;
  onResetWheelSpin: () => void;
}

const GAME_OPTIONS: Array<{ id: GameId; label: string }> = [
  { id: 'headbanz', label: 'ทายคำบนหัว' },
  { id: 'lipread', label: 'ปิดหูดูปาก' },
  { id: 'blindhit', label: 'ปิดตาตีหัวพ่อง' },
  { id: 'wheel', label: 'วงล้อลงโทษ' },
];

const WHEEL_COLORS = ['#B71C2B', '#145C50', '#C48A18', '#7F121D', '#1B4B72', '#266E5F'];

export function HostGameDeck({
  room,
  participants,
  onSetActiveGame,
  onSetRoundSeconds,
  onStartTimer,
  onPauseTimer,
  onResetTimer,
  onSetWordCategory,
  onDrawNextWord,
  onRollBlindHitMatch,
  onMarkBlindHitLoser,
  onUpdatePenalties,
  onSpinWheel,
  onResetWheelSpin,
}: HostGameDeckProps) {
  const [newPenalty, setNewPenalty] = useState('');
  const activeGame = room.activeGame ?? 'headbanz';
  const isTimerRunning = room.timerEndAt !== null;

  const handleAddPenalty = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newPenalty.trim();
    if (!label) return;
    onUpdatePenalties([
      ...room.penalties,
      {
        id: `pen-${Date.now()}`,
        label,
        color: WHEEL_COLORS[room.penalties.length % WHEEL_COLORS.length],
      },
    ]);
    setNewPenalty('');
  };

  const handleRemovePenalty = (id: string) => {
    if (room.penalties.length <= 2) return;
    onUpdatePenalties(room.penalties.filter((p) => p.id !== id));
  };

  const match = room.blindHitMatch;
  const playerA = participants.find((p) => p.id === match?.playerAId);
  const playerB = participants.find((p) => p.id === match?.playerBId);

  return (
    <div className="space-y-4">
      {/* Game Mode Selector */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {GAME_OPTIONS.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => onSetActiveGame(g.id)}
            className={`tactile-btn min-h-[48px] rounded-xl px-3 font-display font-bold text-sm border transition-colors ${
              activeGame === g.id
                ? 'bg-aurora-crimson text-aurora-ink border-aurora-gold shadow-crimson-seal'
                : 'bg-aurora-sky/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
            }`}
          >
            {g.label}
          </button>
        ))}
      </div>

      {/* Timer Controls */}
      {activeGame !== 'wheel' && (
        <div className="rounded-2xl bg-aurora-sky/85 border border-aurora-rim/25 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <CountdownTimer
              timerEndAt={room.timerEndAt}
              pausedRemaining={room.timerRemainingPaused}
              fallbackSeconds={room.roundSeconds}
            />
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="round-sec-input" className="text-aurora-muted font-semibold">
                เวลา/รอบ (วิ):
              </label>
              <input
                id="round-sec-input"
                type="number"
                min={10}
                max={300}
                step={5}
                value={room.roundSeconds}
                onChange={(e) =>
                  onSetRoundSeconds(Math.max(10, Math.min(300, Number(e.target.value) || 60)))
                }
                className="w-20 min-h-[44px] rounded-xl border border-aurora-rim/30 bg-aurora-navy px-2.5 font-bold text-center text-aurora-ink"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isTimerRunning ? (
              <button
                type="button"
                onClick={onPauseTimer}
                className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl fairy-gold px-4 text-sm font-extrabold"
              >
                <Pause className="h-4 w-4" />
                พักเวลา
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartTimer}
                className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl aurora-emerald-btn px-4 text-sm font-extrabold"
              >
                <Play className="h-4 w-4" />
                เริ่มจับเวลา
              </button>
            )}
            <button
              type="button"
              onClick={onResetTimer}
              className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy border border-aurora-rim/25 text-aurora-snow px-3.5 text-sm font-semibold"
            >
              <RotateCcw className="h-4 w-4" />
              รีเซ็ต
            </button>
          </div>
        </div>
      )}

      {/* Word Bank Controls */}
      {(activeGame === 'headbanz' || activeGame === 'lipread') && (
        <div className="rounded-2xl bg-aurora-sky/85 border border-aurora-rim/25 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs text-aurora-muted font-semibold">คำปัจจุบันบนจอทีวี</p>
              <p className="font-display text-2xl font-extrabold text-aurora-emerald">
                {room.activeWord || 'ยังไม่ได้สุ่มคำ'}
              </p>
            </div>
            <button
              type="button"
              onClick={onDrawNextWord}
              className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-aurora-crimson hover:bg-aurora-crimson-deep text-aurora-ink border border-aurora-gold/45 px-5 font-display font-bold text-sm"
            >
              <Shuffle className="h-4 w-4 text-aurora-gold" />
              สุ่มคำถัดไป
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', 'รวมทุกหมวด (Hybrid)'],
                ['general', 'ทั่วไป'],
                ['funny', 'สายฮา'],
                ['inside', 'มุกในแก๊ง'],
                ['custom', `คำจากเพื่อน (${room.customWords.length})`],
              ] as const
            ).map(([cat, label]) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSetWordCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold border transition-colors ${
                  room.wordCategory === cat
                    ? 'bg-aurora-emerald text-aurora-sky border-aurora-emerald'
                    : 'bg-aurora-navy/80 text-aurora-snow border-aurora-outline'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Blind-Hit Matchup Controls */}
      {activeGame === 'blindhit' && (
        <div className="rounded-2xl bg-aurora-sky/85 border border-aurora-rim/25 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-aurora-ink flex items-center gap-1.5">
              <Swords className="h-4 w-4 text-aurora-gold" />
              สุ่มคู่ดวลปิดตาตีหัวพ่อง
            </h3>
            <button
              type="button"
              onClick={onRollBlindHitMatch}
              className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl aurora-emerald-btn px-3.5 text-xs font-extrabold"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              สุ่มคู่ใหม่
            </button>
          </div>

          {playerA && playerB && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[playerA, playerB].map((player) => (
                <div
                  key={player.id}
                  className="rounded-xl bg-aurora-navy/80 border border-aurora-rim/25 p-3 flex items-center justify-between gap-2"
                >
                  <span className="font-display font-bold text-base text-aurora-ink">
                    {player.name}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onMarkBlindHitLoser(player.id, false)}
                      className="min-h-[40px] rounded-lg bg-aurora-crimson-tint text-aurora-gold border border-aurora-crimson/60 px-2.5 text-xs font-bold hover:bg-aurora-crimson hover:text-aurora-ink transition-colors"
                    >
                      แพ้
                    </button>
                    <button
                      type="button"
                      onClick={() => onMarkBlindHitLoser(player.id, true)}
                      className="min-h-[40px] rounded-lg bg-aurora-crimson text-aurora-ink px-2.5 text-xs font-bold hover:bg-aurora-crimson-deep"
                    >
                      แพ้ → วงล้อ!
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Penalty Wheel Controls */}
      {activeGame === 'wheel' && (
        <div className="rounded-2xl bg-aurora-sky/85 border border-aurora-gold/45 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <label htmlFor="wheel-loser-select" className="text-xs font-bold text-aurora-muted">
                ผู้รับบทลงโทษ:
              </label>
              <select
                id="wheel-loser-select"
                value={room.wheel.targetLoserId ?? ''}
                onChange={(e) => onMarkBlindHitLoser(e.target.value, true)}
                className="min-h-[44px] rounded-xl border border-aurora-rim/30 bg-aurora-navy px-3 text-sm font-semibold text-aurora-ink"
              >
                <option value="">— ไม่ระบุคน —</option>
                {participants.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={room.wheel.spinning}
                onClick={() => onSpinWheel(room.wheel.targetLoserId)}
                className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:opacity-50 text-aurora-ink border border-aurora-gold/50 px-5 font-display font-bold text-sm shadow-crimson-seal"
              >
                <Disc3 className={`h-4 w-4 text-aurora-gold ${room.wheel.spinning ? 'animate-spin' : ''}`} />
                {room.wheel.spinning ? 'กำลังหมุนวงล้อบนทีวี...' : 'หมุนวงล้อลงโทษบนทีวี!'}
              </button>
              {room.wheel.spinning && (
                <button
                  type="button"
                  onClick={onResetWheelSpin}
                  className="min-h-[48px] rounded-xl bg-aurora-navy border border-aurora-crimson/60 text-aurora-gold px-3 text-xs font-bold"
                  title="กดปลดล็อกหากไม่ได้เปิดแท็บ /tv ค้างไว้"
                >
                  ปลดล็อกวงล้อ
                </button>
              )}
            </div>
          </div>

          <form onSubmit={handleAddPenalty} className="flex gap-2">
            <input
              type="text"
              value={newPenalty}
              onChange={(e) => setNewPenalty(e.target.value)}
              placeholder="เพิ่มบทลงโทษใหม่ลงวงล้อ..."
              className="flex-1 min-h-[48px] rounded-xl border border-aurora-rim/25 bg-aurora-navy px-3.5 text-sm text-aurora-ink placeholder:text-aurora-muted"
            />
            <button
              type="submit"
              className="tactile-btn min-h-[48px] inline-flex items-center gap-1 rounded-xl aurora-emerald-btn px-4 text-xs font-extrabold"
            >
              <Plus className="h-4 w-4" />
              เพิ่มช่อง
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {room.penalties.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-aurora-navy border border-aurora-rim/25 px-3 py-1.5 text-xs font-semibold text-aurora-snow"
              >
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label}
                {room.penalties.length > 2 && (
                  <button
                    type="button"
                    aria-label={`ลบบทลงโทษ ${item.label}`}
                    onClick={() => handleRemovePenalty(item.id)}
                    className="text-aurora-muted hover:text-aurora-crimson"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
