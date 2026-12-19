'use client';

import React, { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { Disc3, Gamepad2, Sparkles, Swords, Volume2 } from 'lucide-react';
import type { Participant, RoomState } from '@/lib/types';
import { CountdownTimer } from '@/components/ui/CountdownTimer';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import { audioEngine } from '@/lib/audio-engine';

interface TvGameSceneProps {
  room: RoomState;
  participants: Participant[];
  onFinishWheelSpin: (resultLabel: string) => void;
}

const GAME_LABELS = {
  headbanz: {
    badge: 'GAME 01 • HEADBANZ',
    title: 'ทายคำบนหัว',
    subtitle: 'ห้ามคนทายหันมามองจอทีวี! เพื่อนๆ ช่วยกันใบ้ให้ทันเวลา',
  },
  lipread: {
    badge: 'GAME 02 • LIP READ',
    title: 'ปิดหูดูปาก',
    subtitle: 'ใส่หูฟังเปิดเพลงดังๆ แล้วอ่านปากเพื่อนให้ถูกก่อนหมดเวลา!',
  },
  blindhit: {
    badge: 'GAME 03 • SHOWDOWN',
    title: 'ปิดตาตีหัวพ่อง',
    subtitle: 'ศึกดวลปิดตาสุดฮา — ใครแพ้ส่งตรงเข้าวงล้อลงโทษ!',
  },
  wheel: {
    badge: 'PENALTY WHEEL',
    title: 'วงล้อลงโทษคริสต์มาส',
    subtitle: 'หมุนวงล้อรับบทลงโทษสุดฮาประจำคืนแห่งความทรงจำ!',
  },
} as const;

export function TvGameScene({
  room,
  participants,
  onFinishWheelSpin,
}: TvGameSceneProps) {
  const activeGame = room.activeGame ?? 'headbanz';
  const [wheelRotation, setWheelRotation] = useState(0);
  const wheelRotationRef = useRef(0);
  const lastSpinNonceRef = useRef(0);
  const penaltiesRef = useRef(room.penalties);
  penaltiesRef.current = room.penalties;
  const onFinishRef = useRef(onFinishWheelSpin);
  onFinishRef.current = onFinishWheelSpin;

  useEffect(() => {
    const spinNonce = room.wheel.spinNonce;
    const targetIndex = room.wheel.targetIndex;
    if (spinNonce === 0) {
      lastSpinNonceRef.current = 0;
      return;
    }
    const penalties = penaltiesRef.current;
    const count = penalties.length;
    if (
      spinNonce === lastSpinNonceRef.current ||
      targetIndex === null ||
      count === 0
    ) {
      return;
    }
    lastSpinNonceRef.current = spinNonce;

    const sliceAngle = 360 / count;
    const targetSliceCenter = targetIndex * sliceAngle + sliceAngle / 2;
    const desiredMod = (360 - targetSliceCenter + 360) % 360;
    const baseTurns = Math.ceil(wheelRotationRef.current / 360) * 360 + 360 * 6;
    const finalAngle = baseTurns + desiredMod;
    wheelRotationRef.current = finalAngle;
    setWheelRotation(finalAngle);

    const tickTimes = [150, 320, 520, 760, 1060, 1420, 1850, 2360, 2950, 3600];
    const timers = tickTimes.map((ms) =>
      window.setTimeout(() => {
        void audioEngine.playSfx('wheelTick');
      }, ms)
    );

    const winnerLabel = penalties[targetIndex]?.label;
    const doneTimer = window.setTimeout(() => {
      if (winnerLabel) {
        onFinishRef.current(winnerLabel);
        void audioEngine.playSfx('fanfare');
        confetti({
          particleCount: 90,
          spread: 76,
          origin: { y: 0.6 },
          colors: ['#2ED8A3', '#F6C453', '#B71C2B', '#E6F7FF'],
        });
      }
    }, 4300);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
      window.clearTimeout(doneTimer);
    };
  }, [room.wheel.spinNonce, room.wheel.targetIndex]);

  const info = GAME_LABELS[activeGame];

  if (activeGame === 'headbanz' || activeGame === 'lipread') {
    const isPausedOrIdle = room.timerEndAt === null;
    return (
      <div
        className="flex flex-col items-center justify-center text-center gap-7 py-3"
        data-enter=""
      >
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-rim/30 px-5 py-1.5 font-display font-bold text-sm tracking-widest uppercase">
            <Gamepad2 className="h-4 w-4 text-aurora-gold" />
            {info.badge} • {info.title}
          </div>
          <p className="text-xl text-aurora-snow">{info.subtitle}</p>
        </div>

        {/* Giant 3m-Legible Broadcast Word Ice Slab */}
        <motion.div
          key={room.activeWord ?? 'empty'}
          initial={{ scale: 0.94, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}
          className={`${isPausedOrIdle ? 'ice-slab-locked' : 'ice-slab-tv'} w-full max-w-4xl rounded-[32px] px-10 py-14`}
        >
          <div className="relative z-10">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-aurora-sky/80 border border-aurora-emerald/45 px-4 py-1 text-xs font-bold uppercase tracking-widest text-aurora-emerald mb-5">
              <Sparkles className="h-3.5 w-3.5" />
              คำศัพท์รอบนี้
            </div>
            <h1 className="font-display text-6xl md:text-7xl xl:text-8xl font-extrabold text-aurora-ink leading-[1.12] break-words aurora-title-glow">
              {room.activeWord || 'รอ Host สุ่มคำ...'}
            </h1>
          </div>
        </motion.div>

        <CountdownTimer
          timerEndAt={room.timerEndAt}
          pausedRemaining={room.timerRemainingPaused}
          fallbackSeconds={room.roundSeconds}
          size="tv"
          onWarningSecond={() => {
            void audioEngine.playSfx('countdown');
          }}
        />
      </div>
    );
  }

  if (activeGame === 'blindhit') {
    const match = room.blindHitMatch;
    const playerA = participants.find((p) => p.id === match?.playerAId);
    const playerB = participants.find((p) => p.id === match?.playerBId);
    const loser = participants.find((p) => p.id === match?.loserId);

    return (
      <div
        className="flex flex-col items-center justify-center text-center gap-7"
        data-enter=""
      >
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-rim/30 px-5 py-1.5 font-display font-bold text-sm tracking-widest">
            <Swords className="h-4 w-4 text-aurora-gold" />
            {info.badge} • {info.title}
          </div>
          <p className="text-lg text-aurora-snow">{info.subtitle}</p>
        </div>

        <div className="ice-slab-tv rounded-[32px] p-8 grid grid-cols-1 md:grid-cols-3 items-center gap-6 w-full max-w-5xl">
          {[playerA, playerB].map((player, idx) => {
            const isLoser = Boolean(player && loser?.id === player.id);
            return (
              <React.Fragment key={idx}>
                {idx === 1 && (
                  <div className="flex flex-col items-center gap-4">
                    <div className="crimson-seal h-20 w-20 rounded-full flex items-center justify-center font-display text-4xl font-extrabold text-aurora-gold border-2 border-aurora-gold/70">
                      VS
                    </div>
                    <CountdownTimer
                      timerEndAt={room.timerEndAt}
                      pausedRemaining={room.timerRemainingPaused}
                      fallbackSeconds={room.roundSeconds}
                      size="tv"
                      onWarningSecond={() => {
                        void audioEngine.playSfx('countdown');
                      }}
                    />
                  </div>
                )}
                <div
                  className={`rounded-3xl p-7 border-2 flex flex-col items-center gap-3.5 transition-all ${
                    isLoser
                      ? 'bg-aurora-crimson-tint border-aurora-crimson scale-[0.98]'
                      : 'bg-aurora-navy/85 border-aurora-rim/30'
                  }`}
                >
                  {player ? (
                    <>
                      <ParticipantAvatar participant={player} size="xl" ring />
                      <p className="font-display text-3xl font-extrabold text-aurora-ink">
                        {player.name}
                      </p>
                      {isLoser ? (
                        <span className="rounded-full bg-aurora-crimson text-aurora-ink px-4 py-1 font-display font-bold text-sm border border-aurora-gold/50">
                          ผู้แพ้รอบนี้ → เตรียมหมุนวงล้อ!
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-aurora-emerald">
                          ผู้ท้าชิง #{idx + 1}
                        </span>
                      )}
                    </>
                  ) : (
                    <p className="text-aurora-muted">รอ Host สุ่มคู่ดวล...</p>
                  )}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
    );
  }

  // Frozen Aurora Penalty Wheel SVG (GPU transform: rotate only)
  const penalties = room.penalties;
  const targetLoser = participants.find((p) => p.id === room.wheel.targetLoserId);
  const count = Math.max(1, penalties.length);
  const sliceDeg = 360 / count;

  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
      data-enter=""
    >
      <div className="lg:col-span-7 flex flex-col items-center justify-center relative">
        {/* Top Fairy-Gold Pointer */}
        <div className="z-20 -mb-5 flex flex-col items-center">
          <div className="h-4 w-4 rounded-full bg-aurora-crimson border-2 border-aurora-gold -mb-1" />
          <div className="w-0 h-0 border-l-[18px] border-l-transparent border-r-[18px] border-r-transparent border-t-[34px] border-t-aurora-gold" />
        </div>

        {/* Outer Ice-Rim Housing */}
        <div className="p-3 rounded-full bg-aurora-slab border-4 border-aurora-rim/55 shadow-ice-slab-lg">
          <div
            className="relative h-[370px] w-[370px] md:h-[430px] md:w-[430px] rounded-full border-4 border-aurora-gold/90 overflow-hidden bg-aurora-sky"
            style={{
              transform: `rotate(${wheelRotation}deg)`,
              transition: 'transform 4.2s cubic-bezier(0.14, 0.85, 0.22, 1)',
            }}
          >
            <svg viewBox="0 0 400 400" className="h-full w-full">
              {penalties.map((item, idx) => {
                const startAngle = (idx * sliceDeg - 90) * (Math.PI / 180);
                const endAngle = ((idx + 1) * sliceDeg - 90) * (Math.PI / 180);
                const x1 = 200 + 200 * Math.cos(startAngle);
                const y1 = 200 + 200 * Math.sin(startAngle);
                const x2 = 200 + 200 * Math.cos(endAngle);
                const y2 = 200 + 200 * Math.sin(endAngle);
                const largeArc = sliceDeg > 180 ? 1 : 0;
                const pathData = `M 200 200 L ${x1} ${y1} A 200 200 0 ${largeArc} 1 ${x2} ${y2} Z`;
                const midDeg = idx * sliceDeg + sliceDeg / 2 - 90;
                const pinX = 200 + 188 * Math.cos(startAngle);
                const pinY = 200 + 188 * Math.sin(startAngle);

                return (
                  <g key={item.id}>
                    <path
                      d={pathData}
                      fill={item.color}
                      stroke="#E6F7FF"
                      strokeOpacity="0.6"
                      strokeWidth="2"
                    />
                    <g transform={`translate(200, 200) rotate(${midDeg})`}>
                      <text
                        x="120"
                        y="5"
                        textAnchor="middle"
                        fill="#F7FBFF"
                        fontSize="14"
                        fontWeight="700"
                        fontFamily="sans-serif"
                      >
                        {item.label.length > 16
                          ? `${item.label.slice(0, 15)}…`
                          : item.label}
                      </text>
                    </g>
                    <circle cx={pinX} cy={pinY} r="4.5" fill="#F6C453" stroke="#051326" strokeWidth="1" />
                  </g>
                );
              })}
              <circle
                cx="200"
                cy="200"
                r="38"
                fill="#051326"
                stroke="#F6C453"
                strokeWidth="6"
              />
              <circle cx="200" cy="200" r="24" fill="#B71C2B" />
              <text
                x="200"
                y="206"
                textAnchor="middle"
                fill="#F6C453"
                fontSize="15"
                fontWeight="800"
                fontFamily="sans-serif"
              >
                2026
              </text>
            </svg>
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 space-y-5 text-center lg:text-left">
        <span className="inline-flex items-center gap-2 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-rim/25 px-4 py-1.5 font-display font-bold text-xs tracking-widest uppercase">
          <Disc3 className="h-4 w-4 text-aurora-gold" />
          CHRISTMAS PENALTY WHEEL
        </span>
        <h1 className="font-display text-4xl xl:text-5xl font-extrabold text-aurora-ink leading-tight aurora-title-glow">
          วงล้อลงโทษคริสต์มาส
        </h1>

        {targetLoser && (
          <div className="ice-slab-tv rounded-2xl p-4 flex items-center gap-4 border-aurora-crimson">
            <ParticipantAvatar participant={targetLoser} size="lg" ring />
            <div className="text-left">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-aurora-gold">
                ผู้รับบทลงโทษรอบนี้
              </p>
              <p className="font-display text-3xl font-extrabold text-aurora-ink">
                {targetLoser.name}
              </p>
            </div>
          </div>
        )}

        <div className="ice-slab-tv rounded-3xl p-6 space-y-2 border-aurora-gold/45">
          <p className="text-xs font-bold uppercase tracking-widest text-aurora-emerald flex items-center justify-center lg:justify-start gap-2">
            <Volume2 className="h-4 w-4" />
            ผลวงล้อล่าสุด
          </p>
          <p className="font-display text-3xl font-extrabold text-aurora-gold leading-snug">
            {room.wheel.spinning
              ? 'กำลังหมุนลุ้นระทึก...'
              : room.wheel.lastResultLabel || 'รอ Host กดหมุนวงล้อ!'}
          </p>
        </div>
      </div>
    </div>
  );
}
