'use client';

import React, { useState } from 'react';
import { Gamepad2, PlusCircle, Tv } from 'lucide-react';
import type { GameId } from '@/lib/types';

interface PlayGameTabProps {
  isGameSceneActive: boolean;
  activeGame: GameId | null;
  customWords: string[];
  onAddCustomWord: (word: string) => void;
}

const GAME_TITLES: Record<GameId, string> = {
  headbanz: 'ทายคำบนหัว',
  lipread: 'ปิดหูดูปาก',
  blindhit: 'ปิดตาตีหัวพ่อง',
  wheel: 'วงล้อลงโทษคริสต์มาส',
};

export function PlayGameTab({
  isGameSceneActive,
  activeGame,
  customWords,
  onAddCustomWord,
}: PlayGameTabProps) {
  const [wordInput, setWordInput] = useState('');
  const [justAdded, setJustAdded] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = wordInput.trim();
    if (!cleaned) return;
    onAddCustomWord(cleaned);
    setWordInput('');
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1800);
  };

  // SPEC.md §5.2 & PlayGameStandby.html: Focused frozen standby slab while game is active
  if (isGameSceneActive && activeGame) {
    return (
      <div className="space-y-4" data-enter="">
        <div className="ice-slab-locked rounded-3xl p-7 sm:p-8 text-center shadow-ice-slab-lg">
          <div className="relative z-10 space-y-4">
            <div className="h-16 w-16 rounded-2xl bg-aurora-sky/90 border border-aurora-emerald/55 mx-auto flex items-center justify-center shadow-aurora-glow">
              <Tv className="h-9 w-9 text-aurora-emerald" />
            </div>
            <p className="text-[11px] uppercase tracking-widest text-aurora-emerald font-extrabold">
              FOCUS ON THE TV STAGE
            </p>
            <h2 className="font-display text-3xl font-extrabold text-aurora-ink aurora-title-glow">
              กำลังเล่นเกม...
            </h2>
            <div className="inline-block rounded-full bg-aurora-crimson border border-aurora-gold/60 px-5 py-2 font-display text-lg font-bold text-aurora-ink shadow-crimson-seal">
              {GAME_TITLES[activeGame]}
            </div>
            <p className="text-xs text-aurora-snow pt-2 leading-relaxed">
              หน้าจอมือถือพักไว้ชั่วคราวเพื่อให้ทุกคนโฟกัสความสนุกที่จอทีวีพร้อมกัน
            </p>
          </div>
        </div>

        {/* Pre-round custom Thai word submission drawer */}
        <details className="ice-slab rounded-2xl p-4">
          <summary className="cursor-pointer font-display font-bold text-sm text-aurora-emerald min-h-[44px] flex items-center">
            + แอบเพิ่มคำศัพท์สำหรับรอบถัดไป ({customWords.length} คำ)
          </summary>
          <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
            <input
              type="text"
              value={wordInput}
              onChange={(e) => setWordInput(e.target.value)}
              placeholder="พิมพ์คำฮาๆ หรือมุกในแก๊ง..."
              className="flex-1 min-h-[48px] rounded-xl border border-aurora-rim/25 bg-aurora-sky/85 px-3.5 text-sm text-aurora-ink placeholder:text-aurora-muted focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
            />
            <button
              type="submit"
              className="tactile-btn min-h-[48px] rounded-xl bg-aurora-crimson text-aurora-ink border border-aurora-gold/45 px-4 text-sm font-bold"
            >
              ส่งคำ
            </button>
          </form>
        </details>
      </div>
    );
  }

  return (
    <div className="space-y-4" data-enter="">
      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center gap-2">
          <Gamepad2 className="h-5 w-5 text-aurora-emerald" />
          <h2 className="font-display text-lg font-bold text-aurora-ink">
            ส่งคำศัพท์เข้าคลังเกม (Custom Words)
          </h2>
        </div>
        <p className="text-xs text-aurora-muted leading-relaxed">
          ส่งคำฮาๆ หรือมุกเฉพาะในกลุ่มไว้ให้ Host สุ่มตอนเล่นเกม “ทายคำบนหัว” หรือ “ปิดหูดูปาก”
        </p>

        <form onSubmit={handleSubmit} className="flex gap-2">
          <input
            type="text"
            value={wordInput}
            onChange={(e) => setWordInput(e.target.value)}
            placeholder="เช่น พี่เจมส์หลับคาหมูกระทะ..."
            aria-label="เพิ่มคำศัพท์เกม"
            className="flex-1 min-h-[48px] rounded-xl border border-aurora-rim/25 bg-aurora-sky/85 px-3.5 text-sm text-aurora-ink placeholder:text-aurora-muted focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
          />
          <button
            type="submit"
            className="tactile-btn inline-flex items-center gap-1.5 min-h-[48px] rounded-xl aurora-emerald-btn px-4 text-sm font-bold shrink-0"
          >
            <PlusCircle className="h-4 w-4" />
            เพิ่ม
          </button>
        </form>

        {justAdded && (
          <p className="text-xs font-bold text-aurora-emerald">
            เพิ่มคำศัพท์เข้าคลังเกมเรียบร้อย!
          </p>
        )}
      </section>

      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-2.5">
        <h3 className="font-display font-bold text-sm text-aurora-snow">
          คำที่เพื่อนๆ ส่งเข้ามาแล้ว ({customWords.length} คำ)
        </h3>
        {customWords.length === 0 ? (
          <p className="text-xs text-aurora-muted">ยังไม่มีคำที่ส่งเข้ามา</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {customWords.map((w) => (
              <span
                key={w}
                className="rounded-full bg-aurora-navy/90 border border-aurora-emerald/45 px-3.5 py-1.5 text-xs font-semibold text-aurora-ink"
              >
                {w}
              </span>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
