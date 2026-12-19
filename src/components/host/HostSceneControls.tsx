'use client';

import React, { useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Clock3,
  Crown,
  Eye,
  EyeOff,
  Gamepad2,
  Gift,
  Heart,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import type { SceneId } from '@/lib/types';
import { usePartyStore } from '@/lib/store';
import { HostGameDeck } from '@/components/host/HostGameDeck';

const SCENES: Array<{
  id: SceneId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'lobby', label: '1. Lobby', icon: Users },
  { id: 'costume', label: '2. แต่งตัว', icon: Crown },
  { id: 'game', label: '3. เกมปาร์ตี้', icon: Gamepad2 },
  { id: 'photobooth', label: '4. โฟโต้บูธ', icon: Camera },
  { id: 'gift', label: '5. ของขวัญ', icon: Gift },
  { id: 'memory', label: '6. Memory Wall', icon: Heart },
];

export function HostSceneControls() {
  const {
    state,
    setScene,
    addParticipant,
    updateParticipant,
    removeParticipant,
    setCostumeRevealed,
    resetCostumeVotes,
    setActiveGame,
    setRoundSeconds,
    startTimer,
    pauseTimer,
    resetTimer,
    setWordCategory,
    drawNextWord,
    rollBlindHitMatch,
    markBlindHitLoser,
    updatePenalties,
    spinPenaltyWheel,
    finishPenaltyWheelSpin,
    setPhotoOnTv,
    setSpotlightPhoto,
    regenerateGiftPairs,
    openGiftBox,
    clearActiveGift,
    revealMemory,
    triggerAudioCue,
  } = usePartyStore();

  const [confirmRegenGifts, setConfirmRegenGifts] = useState(false);

  const { room, participants, giftPairs, photos, memories } = state;
  const votedCount = participants.filter((p) => p.hasVotedCostume).length;
  const nextUnopenedGiftIndex = giftPairs.findIndex((g) => !g.isOpened);
  const anyGiftOpened = giftPairs.some((g) => g.isOpened);
  const derangementValid =
    giftPairs.length >= 2 && giftPairs.every((g) => g.giverId !== g.receiverId);

  const getName = (id: string) =>
    participants.find((p) => p.id === id)?.name ?? id;

  return (
    <div className="space-y-4">
      {/* TV Scene Director Switcher */}
      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-aurora-ink flex items-center gap-2">
            <Tv className="h-5 w-5 text-aurora-emerald" />
            สลับฉากบนจอทีวี (/tv)
          </h2>
          <span className="text-[11px] font-bold uppercase tracking-wider text-aurora-emerald bg-aurora-emerald/15 border border-aurora-emerald/40 px-2.5 py-1 rounded-full">
            LIVE BROADCAST SYNC
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
          {SCENES.map(({ id, label, icon: Icon }) => {
            const active = room.currentScene === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setScene(id)}
                className={`tactile-btn min-h-[48px] flex items-center justify-center gap-1.5 rounded-xl px-3 font-display font-bold text-sm border ${
                  active
                    ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                    : 'bg-aurora-sky/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Active Scene Director Panel */}
      <section className="ice-slab rounded-3xl p-5 space-y-4">
        {room.currentScene === 'lobby' && (
          <div className="space-y-3">
            <h3 className="font-display text-xl font-bold text-aurora-ink">
              Lobby • เช็กรายชื่อเพื่อนที่เข้าร่วม ({participants.length} คน)
            </h3>
            <p className="text-sm text-aurora-muted">
              จอทีวีกำลังแสดง QR Code และรายชื่อผู้เข้าร่วมทั้งหมด พร้อมต้อนรับเข้าสู่งาน “คืนแห่งความทรงจำ 2026”
            </p>
            <div className="flex flex-wrap gap-2">
              {participants.map((p) => (
                <span
                  key={p.id}
                  className="rounded-full bg-aurora-sky/85 border border-aurora-rim/25 px-3.5 py-1.5 text-sm font-semibold text-aurora-snow"
                >
                  <strong className="text-aurora-ink">{p.name}</strong> —{' '}
                  {p.costumeName || 'ยังไม่ลงทะเบียนชุด'}
                </span>
              ))}
            </div>

            <div className="space-y-2 pt-2 border-t border-aurora-rim/20">
              <p className="text-xs font-bold text-aurora-emerald uppercase tracking-wider">
                จัดการรายชื่อ (Admin CRUD)
              </p>
              <div className="flex gap-2">
                <input
                  type="text"
                  placeholder="ชื่อผู้เข้าร่วมใหม่"
                  className="flex-1 rounded-xl border border-aurora-rim/30 px-3 py-2 text-sm"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      const val = (e.target as HTMLInputElement).value.trim();
                      if (val) {
                        addParticipant(val);
                        (e.target as HTMLInputElement).value = '';
                      }
                    }
                  }}
                />
                <button
                  type="button"
                  onClick={(e) => {
                    const input = (e.currentTarget.previousElementSibling as HTMLInputElement);
                    const val = input.value.trim();
                    if (val) {
                      addParticipant(val);
                      input.value = '';
                    }
                  }}
                  className="tactile-btn min-h-[40px] rounded-xl bg-aurora-emerald text-white px-4 text-sm font-bold"
                >
                  เพิ่ม
                </button>
              </div>
              <div className="space-y-2">
                {participants.map((p) => (
                  <div key={p.id} className="flex items-center gap-2">
                    <input
                      type="text"
                      defaultValue={p.name}
                      className="flex-1 rounded-xl border border-aurora-rim/30 px-3 py-2 text-sm"
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== p.name) {
                          updateParticipant(p.id, { name: val });
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => removeParticipant(p.id)}
                      className="tactile-btn min-h-[40px] rounded-xl bg-aurora-crimson text-white px-3 text-sm font-bold"
                    >
                      ลบ
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {room.currentScene === 'costume' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-aurora-ink">
                  ควบคุมประกวดแต่งตัว (โหวตแล้ว {votedCount}/{participants.length} คน)
                </h3>
                <p className="text-xs text-aurora-muted">
                  คะแนนถูกซ่อนหลังน้ำแข็งบน /tv จนกว่าจะกดปุ่มเฉลยผล
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const next = !room.costumeRevealed;
                    setCostumeRevealed(next);
                    if (next) triggerAudioCue('fanfare');
                  }}
                  className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-aurora-crimson hover:bg-aurora-crimson-deep text-aurora-ink border border-aurora-gold/50 px-5 font-display font-bold text-sm shadow-crimson-seal"
                >
                  <Sparkles className="h-4 w-4 text-aurora-gold" />
                  {room.costumeRevealed
                    ? 'ซ่อนผลกลับไปหน้าโหวต'
                    : 'Reveal Results (เฉลยผล + แฟนแฟร์)'}
                </button>
                <button
                  type="button"
                  onClick={resetCostumeVotes}
                  className="tactile-btn min-h-[48px] rounded-xl bg-aurora-sky/80 border border-aurora-rim/25 hover:border-aurora-emerald/50 px-3.5 text-xs font-bold text-aurora-snow"
                >
                  รีเซ็ตคะแนน
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {participants.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl px-3.5 py-2.5 border flex items-center gap-2 text-sm font-semibold ${
                    p.hasVotedCostume
                      ? 'bg-aurora-emerald/15 border-aurora-emerald/60 text-aurora-emerald'
                      : 'bg-aurora-sky/75 border-aurora-outline text-aurora-muted'
                  }`}
                >
                  {p.hasVotedCostume ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <Clock3 className="h-4 w-4 shrink-0" />
                  )}
                  <span className="truncate text-aurora-ink">{p.name}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {room.currentScene === 'game' && (
          <HostGameDeck
            room={room}
            participants={participants}
            onSetActiveGame={setActiveGame}
            onSetRoundSeconds={setRoundSeconds}
            onStartTimer={startTimer}
            onPauseTimer={pauseTimer}
            onResetTimer={resetTimer}
            onSetWordCategory={setWordCategory}
            onDrawNextWord={drawNextWord}
            onRollBlindHitMatch={rollBlindHitMatch}
            onMarkBlindHitLoser={markBlindHitLoser}
            onUpdatePenalties={updatePenalties}
            onSpinWheel={spinPenaltyWheel}
            onResetWheelSpin={() => finishPenaltyWheelSpin('รีเซ็ตสถานะวงล้อแล้ว')}
          />
        )}

        {room.currentScene === 'photobooth' && (
          <div className="space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-xl font-bold text-aurora-ink">
                จัดการแกลเลอรีโฟโต้บูธบนจอทีวี ({photos.length} รูปทั้งหมด)
              </h3>
              <span className="text-xs font-semibold text-aurora-emerald">
                แสดงบน TV: {photos.filter((p) => p.showOnTv).length} รูป
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {photos.map((photo) => (
                <div
                  key={photo.id}
                  className="rounded-2xl bg-aurora-sky/85 border border-aurora-rim/25 p-2.5 space-y-2"
                >
                  <img
                    src={photo.imageUrl}
                    alt="ภาพโฟโต้บูธ"
                    className="h-32 w-full object-contain rounded-xl bg-aurora-navy"
                  />
                  <p className="text-xs font-bold text-aurora-ink truncate">
                    {getName(photo.uploaderId)}{' '}
                    <span className="text-aurora-muted">({photo.mode})</span>
                  </p>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPhotoOnTv(photo.id, !photo.showOnTv)}
                      className={`tactile-btn flex-1 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl text-[11px] font-bold border ${
                        photo.showOnTv
                          ? 'aurora-emerald-btn border-aurora-rim'
                          : 'bg-aurora-navy border-aurora-outline text-aurora-muted'
                      }`}
                    >
                      {photo.showOnTv ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {photo.showOnTv ? 'ขึ้น TV' : 'ซ่อนอยู่'}
                    </button>
                    {photo.showOnTv && (
                      <button
                        type="button"
                        onClick={() => setSpotlightPhoto(photo.id)}
                        className="tactile-btn min-h-[40px] rounded-xl fairy-gold px-2.5 text-[11px] font-extrabold"
                      >
                        เด่น
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {room.currentScene === 'gift' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-xl font-bold text-aurora-ink">
                  ควบคุมจับฉลากของขวัญ (Derangement Queue)
                </h3>
                <p className="text-xs text-aurora-snow flex items-center gap-1.5 mt-1">
                  <ShieldCheck className="h-4 w-4 text-aurora-emerald shrink-0" />
                  {derangementValid
                    ? 'ตรวจสอบแล้ว: ไม่มีใครจับได้ของตัวเอง 100% • ป้องกันการเปิดซ้ำ • ไม่มีคำใบ้'
                    : 'กรุณากดสุ่มจับคู่ใหม่'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={nextUnopenedGiftIndex === -1}
                  onClick={() => openGiftBox(nextUnopenedGiftIndex)}
                  className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:opacity-45 text-aurora-ink border border-aurora-gold/50 px-4 font-display font-bold text-sm shadow-crimson-seal"
                >
                  <Gift className="h-4 w-4 text-aurora-gold" />
                  {nextUnopenedGiftIndex === -1
                    ? 'เปิดครบทุกกล่องแล้ว!'
                    : `เปิดกล่องถัดไป (#${giftPairs[nextUnopenedGiftIndex].boxNumber})`}
                </button>
                <button
                  type="button"
                  onClick={clearActiveGift}
                  className="tactile-btn min-h-[48px] rounded-xl bg-aurora-sky/80 border border-aurora-rim/25 px-3.5 text-xs font-bold text-aurora-snow"
                >
                  ปิดการ์ดป๊อปอัป
                </button>

                {/* Lock-protected batch regeneration when draws are already opened */}
                {confirmRegenGifts ? (
                  <div className="inline-flex items-center gap-1.5 rounded-xl bg-aurora-crimson-tint border border-aurora-crimson px-3 py-1.5 text-xs font-bold text-aurora-ink">
                    <Lock className="h-3.5 w-3.5 text-aurora-gold" />
                    <span>ยืนยันสุ่มชุดใหม่?</span>
                    <button
                      type="button"
                      onClick={() => {
                        regenerateGiftPairs();
                        setConfirmRegenGifts(false);
                      }}
                      className="rounded-lg fairy-gold px-2.5 py-1 text-xs font-extrabold"
                    >
                      สุ่มเลย
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRegenGifts(false)}
                      className="rounded-lg bg-aurora-sky px-2 py-1 text-xs text-aurora-snow"
                    >
                      ยกเลิก
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (anyGiftOpened) {
                        setConfirmRegenGifts(true);
                      } else {
                        regenerateGiftPairs();
                      }
                    }}
                    className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl aurora-emerald-btn px-3.5 text-xs font-extrabold"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    สุ่ม Derangement ใหม่
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {giftPairs.map((pair, idx) => (
                <button
                  key={pair.boxNumber}
                  type="button"
                  onClick={() => openGiftBox(idx)}
                  className={`tactile-btn rounded-2xl p-3.5 border text-left transition-colors ${
                    pair.isOpened
                      ? 'bg-aurora-emerald/15 border-aurora-emerald/60'
                      : 'bg-aurora-sky/85 border-aurora-gold/50 hover:border-aurora-gold'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <p className="font-display text-xl font-extrabold text-aurora-gold">
                      #{pair.boxNumber}
                    </p>
                    {pair.isOpened ? (
                      <CheckCircle2 className="h-4 w-4 text-aurora-emerald" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 text-aurora-muted" />
                    )}
                  </div>
                  <p className="text-[11px] font-semibold text-aurora-snow mt-1.5 truncate">
                    {pair.isOpened
                      ? `${getName(pair.giverId)} → ${getName(pair.receiverId)}`
                      : 'คลิกเพื่อหมุน & เฉลย'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        )}

        {room.currentScene === 'memory' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-xl font-bold text-aurora-ink">
                  คิวการ์ดความทรงจำ (เปิดโชว์ทีละใบ • แสดงชื่อผู้ส่งเสมอ)
                </h3>
                <p className="text-xs text-aurora-muted">
                  กดเลือกการ์ดที่ต้องการเพื่อให้ขึ้นเต็มจอบน /tv
                </p>
              </div>
              <button
                type="button"
                onClick={() => revealMemory(null)}
                className="tactile-btn min-h-[48px] rounded-xl bg-aurora-sky/80 border border-aurora-rim/25 px-3.5 text-xs font-bold text-aurora-snow"
              >
                ซ่อนการ์ดบนทีวี
              </button>
            </div>

            <div className="space-y-2.5">
              {memories.map((card) => {
                const isActive = room.activeMemoryId === card.id;
                return (
                  <div
                    key={card.id}
                    className={`rounded-2xl p-3.5 border flex flex-wrap items-center justify-between gap-3 ${
                      isActive
                        ? 'bg-aurora-gold-wash/90 border-aurora-gold shadow-gold-glow'
                        : 'bg-aurora-sky/80 border-aurora-rim/20'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-bold text-base text-aurora-emerald">
                        {card.authorName}{' '}
                        <span className="text-xs font-normal text-aurora-muted">
                          • {card.isShown ? 'เคยเปิดแล้ว' : 'ยังไม่เคยเปิด'}
                        </span>
                      </p>
                      <p className="text-sm text-aurora-ink line-clamp-2 mt-0.5">
                        “{card.message}”
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => revealMemory(card.id)}
                      className={`tactile-btn min-h-[48px] rounded-xl px-4 font-display font-bold text-xs shrink-0 ${
                        isActive
                          ? 'bg-aurora-crimson text-aurora-ink border border-aurora-gold/60'
                          : 'aurora-emerald-btn'
                      }`}
                    >
                      {isActive ? 'กำลังฉายบน TV' : 'แสดงบน TV'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
