'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { ArrowRight, Gift, Sparkles } from 'lucide-react';
import type { GiftPair, Participant } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import { audioEngine } from '@/lib/audio-engine';

interface TvGiftSceneProps {
  giftPairs: GiftPair[];
  participants: Participant[];
  activeGiftIndex: number | null;
  giftSpinNonce: number;
}

export function TvGiftScene({
  giftPairs,
  participants,
  activeGiftIndex,
  giftSpinNonce,
}: TvGiftSceneProps) {
  const [phase, setPhase] = useState<'idle' | 'spinning' | 'revealed'>('idle');
  const [carouselOffset, setCarouselOffset] = useState(0);
  const lastNonceRef = useRef(0);
  const pairCountRef = useRef(giftPairs.length);
  pairCountRef.current = giftPairs.length;

  const activePair =
    activeGiftIndex !== null ? giftPairs[activeGiftIndex] ?? null : null;

  const carouselCards = useMemo(() => {
    if (giftPairs.length === 0) return [];
    const repeated: Array<{ key: string; boxNumber: number; index: number }> = [];
    for (let loop = 0; loop < 6; loop++) {
      giftPairs.forEach((pair, index) => {
        repeated.push({
          key: `${loop}-${pair.boxNumber}`,
          boxNumber: pair.boxNumber,
          index,
        });
      });
    }
    return repeated;
  }, [giftPairs]);

  useEffect(() => {
    if (giftSpinNonce === 0) {
      lastNonceRef.current = 0;
    }
    if (activeGiftIndex === null || giftSpinNonce === 0) {
      setPhase('idle');
      return;
    }
    if (giftSpinNonce === lastNonceRef.current) return;
    lastNonceRef.current = giftSpinNonce;

    setPhase('spinning');
    const cardStep = 196;
    const targetCardSlot = pairCountRef.current * 4 + activeGiftIndex;
    setCarouselOffset(targetCardSlot * cardStep);

    const timer = window.setTimeout(() => {
      setPhase('revealed');
      void audioEngine.playSfx('fahh');
      confetti({
        particleCount: 110,
        spread: 90,
        origin: { y: 0.55 },
        colors: ['#F6C453', '#B71C2B', '#2ED8A3', '#E6F7FF'],
      });
    }, 2650);

    return () => window.clearTimeout(timer);
  }, [activeGiftIndex, giftSpinNonce]);

  const getPerson = (id: string) => participants.find((p) => p.id === id);
  const giver = activePair ? getPerson(activePair.giverId) : null;
  const receiver = activePair ? getPerson(activePair.receiverId) : null;

  return (
    <div className="space-y-6 relative flex flex-col" data-enter="">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-rim/25 px-4 py-1 text-xs font-bold uppercase tracking-widest">
            <Gift className="h-4 w-4 text-aurora-gold" />
            GIFT EXCHANGE • งบ 300 บาท เน้นของใช้ได้จริง • ไม่มีคำใบ้
          </span>
          <h1 className="font-display text-4xl xl:text-5xl font-extrabold text-aurora-ink mt-1.5 aurora-title-glow">
            จับฉลากของขวัญคืนแห่งความทรงจำ
          </h1>
        </div>
        <div className="ice-slab-tv rounded-2xl px-5 py-2.5 font-display font-bold text-aurora-snow">
          เปิดแล้ว{' '}
          <span className="text-2xl text-aurora-gold tabular-nums">
            {giftPairs.filter((g) => g.isOpened).length}
          </span>{' '}
          / {giftPairs.length} กล่อง
        </div>
      </div>

      {/* Horizontal Ice-Box Carousel (GPU translateX only) */}
      <div className="ice-slab-tv rounded-[28px] border-aurora-gold/45 p-6 relative overflow-hidden">
        <div className="flex items-center justify-between text-xs uppercase tracking-widest text-aurora-emerald font-bold mb-4">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-aurora-gold" />
            FROZEN GIFT CAROUSEL
          </span>
          <span className="text-aurora-snow">
            {phase === 'spinning'
              ? 'กำลังสุ่มหมุนกล่องลุ้นระทึก...'
              : activePair
                ? `กล่องหมายเลข #${activePair.boxNumber}`
                : 'รอ Host เลือกกล่องที่จะเปิด'}
          </span>
        </div>

        {/* Center Fairy-Gold Selector Frame */}
        <div className="pointer-events-none absolute top-12 bottom-5 left-1/2 -translate-x-1/2 w-[192px] rounded-2xl border-2 border-aurora-gold bg-aurora-gold/10 z-10" />

        <div className="overflow-hidden relative py-2">
          <motion.div
            key={giftSpinNonce}
            initial={{ x: 0 }}
            animate={{ x: phase === 'idle' ? 0 : -carouselOffset }}
            transition={{
              duration: phase === 'spinning' ? 2.55 : 0.4,
              ease: [0.12, 0.85, 0.2, 1],
            }}
            className="flex items-center gap-4 pl-[calc(50%-90px)]"
          >
            {carouselCards.map((card) => (
              <div
                key={card.key}
                className="w-[180px] h-[140px] shrink-0 rounded-2xl bg-aurora-navy/90 text-aurora-ink border border-aurora-rim/35 flex flex-col items-center justify-center gap-1.5 relative"
              >
                <div className="crimson-seal h-9 w-9 rounded-full flex items-center justify-center text-aurora-gold border border-aurora-gold/50">
                  <Gift className="h-4 w-4" />
                </div>
                <span className="font-display text-3xl font-extrabold text-aurora-ink">
                  #{card.boxNumber}
                </span>
                <span className="text-[10px] tracking-widest uppercase text-aurora-snow/80 font-bold">
                  MYSTERY BOX
                </span>
              </div>
            ))}
          </motion.div>
        </div>
      </div>

      {/* Numbered Sealed Gift Boxes — Strictly NO Hints */}
      <div className="grid grid-cols-3 md:grid-cols-6 gap-4">
        {giftPairs.map((pair, idx) => {
          const isCurrent = idx === activeGiftIndex;
          const pairGiver = getPerson(pair.giverId);
          const pairReceiver = getPerson(pair.receiverId);

          return (
            <div
              key={pair.boxNumber}
              className={`rounded-2xl p-4 border text-center transition-all ${
                pair.isOpened
                  ? 'bg-aurora-emerald/15 border-aurora-emerald/60'
                  : isCurrent
                    ? 'bg-aurora-gold-wash border-aurora-gold shadow-gold-glow scale-[1.03]'
                    : 'ice-slab-locked'
              }`}
            >
              <div className="relative z-10">
                <div
                  className={`mx-auto mb-2 h-11 w-11 rounded-full font-display text-xl font-extrabold flex items-center justify-center ${
                    pair.isOpened
                      ? 'bg-aurora-emerald text-aurora-sky'
                      : 'crimson-seal text-aurora-gold border border-aurora-gold/50'
                  }`}
                >
                  #{pair.boxNumber}
                </div>
                {pair.isOpened ? (
                  <p className="text-xs font-bold text-aurora-emerald">
                    {pairGiver?.name} → {pairReceiver?.name}
                  </p>
                ) : (
                  <p className="text-xs font-semibold text-aurora-muted">ยังไม่เปิด</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Crystal Pop-up Reveal + Fahh SFX (Zero live backdrop-filter on /tv) */}
      <AnimatePresence>
        {phase === 'revealed' && activePair && giver && receiver && (
          <motion.div
            initial={{ opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.94 }}
            transition={{ type: 'spring', stiffness: 220, damping: 20 }}
            className="fixed inset-0 z-40 bg-aurora-sky/90 flex items-center justify-center p-6"
          >
            <div className="ice-slab-tv w-full max-w-3xl rounded-[32px] border-aurora-gold/70 p-9 text-center space-y-6 relative shadow-gold-glow">
              <div className="crimson-seal mx-auto h-16 w-16 rounded-full flex items-center justify-center font-display text-2xl font-extrabold text-aurora-gold border-2 border-aurora-gold">
                #{activePair.boxNumber}
              </div>

              <div className="space-y-1">
                <p className="text-xs font-extrabold uppercase tracking-widest text-aurora-gold">
                  GIFT BOX REVEALED • FAHH!
                </p>
                <h2 className="font-display text-3xl font-extrabold text-aurora-ink aurora-title-glow">
                  กล่องหมายเลข #{activePair.boxNumber} เปิดแล้ว!
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 items-center gap-6 py-5 rounded-3xl bg-aurora-sky/80 border border-aurora-rim/25 px-6">
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-aurora-muted">
                    เจ้าของกล่อง (ผู้ให้)
                  </span>
                  <ParticipantAvatar participant={giver} size="xl" ring />
                  <p className="font-display text-3xl font-extrabold text-aurora-emerald">
                    {giver.name}
                  </p>
                </div>

                <div className="flex flex-col items-center gap-1.5">
                  <div className="h-14 w-14 rounded-full fairy-gold flex items-center justify-center">
                    <ArrowRight className="h-8 w-8 text-aurora-crimson" />
                  </div>
                  <span className="text-xs font-extrabold text-aurora-gold">
                    มอบของขวัญให้
                  </span>
                </div>

                <div className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-aurora-muted">
                    ผู้โชคดี (ผู้รับ)
                  </span>
                  <ParticipantAvatar participant={receiver} size="xl" ring />
                  <p className="font-display text-3xl font-extrabold text-aurora-gold">
                    {receiver.name}
                  </p>
                </div>
              </div>

              <p className="text-xs font-medium text-aurora-muted">
                Host สามารถกดเปิดกล่องถัดไปหรือปิดการ์ดได้จากหน้า /host
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
