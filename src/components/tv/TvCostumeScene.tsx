'use client';

import React, { useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import confetti from 'canvas-confetti';
import { CheckCircle2, Clock3, Crown, Lock, Star, Trophy } from 'lucide-react';
import type { CostumeVote, Participant } from '@/lib/types';
import { computeCostumeLeaderboard } from '@/lib/algorithms';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';

interface TvCostumeSceneProps {
  participants: Participant[];
  votes: CostumeVote[];
  revealed: boolean;
}

export function TvCostumeScene({
  participants,
  votes,
  revealed,
}: TvCostumeSceneProps) {
  const firedRef = useRef(false);
  const rankings = computeCostumeLeaderboard(participants, votes);
  const votedCount = participants.filter((p) => p.hasVotedCostume).length;

  useEffect(() => {
    if (revealed && !firedRef.current) {
      firedRef.current = true;
      confetti({
        particleCount: 90,
        spread: 80,
        origin: { y: 0.6 },
        colors: ['#2ED8A3', '#F6C453', '#E6F7FF', '#B71C2B'],
      });
    } else if (!revealed) {
      firedRef.current = false;
    }
  }, [revealed]);

  if (!revealed) {
    return (
      <div className="space-y-6" data-enter="">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-navy border border-aurora-rim/35 text-aurora-snow px-4 py-1 text-xs font-extrabold uppercase tracking-wider">
              <Lock className="h-3.5 w-3.5 text-aurora-gold" />
              FROSTED LOCK • ซ่อนคะแนนจนกว่าจะเฉลย
            </span>
            <h1 className="font-display text-4xl xl:text-5xl font-extrabold text-aurora-ink mt-2 aurora-title-glow">
              ประกวดแต่งตัวธีม “ตัวละครที่ชอบ”
            </h1>
          </div>
          <div className="ice-slab-tv rounded-2xl px-6 py-3 flex items-center gap-3">
            <span className="text-xs uppercase tracking-widest text-aurora-emerald font-bold">
              VOTED
            </span>
            <span className="font-display text-2xl font-extrabold tabular-nums text-aurora-ink">
              {votedCount} / {participants.length} คน
            </span>
          </div>
        </div>

        {/* Lookbook Gallery Cards with Frosted Lock Overlay */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {participants.map((p) => (
            <div
              key={p.id}
              className="ice-slab-locked rounded-2xl overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/5] bg-aurora-sky/70 relative overflow-hidden">
                {p.costumePhotoUrl ? (
                  <img
                    src={p.costumePhotoUrl}
                    alt={`${p.name} - ${p.costumeName ?? ''}`}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center">
                    <ParticipantAvatar participant={p} size="xl" />
                  </div>
                )}
              </div>
              <div className="p-3 text-center bg-aurora-slab/90 border-t border-aurora-rim/20 relative z-10">
                <p className="font-display text-lg font-extrabold text-aurora-ink truncate">
                  {p.name}
                </p>
                <p className="text-xs text-aurora-gold font-semibold truncate">
                  {p.costumeName || 'ยังไม่ได้ลงทะเบียนชุด'}
                </p>
              </div>
            </div>
          ))}
        </div>

        {/* Live Voting Checklist (SPEC.md §5.1 — hide scores, show checklist only) */}
        <div className="ice-slab-locked rounded-3xl p-5">
          <div className="relative z-10">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-xl font-extrabold text-aurora-ink">
                เช็กลิสต์ผู้ส่งคะแนนโหวต (1–5 ดาว • โหวตตัวเองได้)
              </h2>
              <span className="text-xs font-semibold text-aurora-snow">
                รอ Host กด “Reveal Results” เพื่อทำลายน้ำแข็งและเปิดผลคะแนนเฉลี่ย
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {participants.map((p) => (
                <div
                  key={p.id}
                  className={`rounded-xl px-3.5 py-2.5 border flex items-center gap-2.5 transition-colors ${
                    p.hasVotedCostume
                      ? 'bg-aurora-emerald/15 border-aurora-emerald/60 text-aurora-emerald'
                      : 'bg-aurora-sky/75 border-aurora-outline text-aurora-muted'
                  }`}
                >
                  {p.hasVotedCostume ? (
                    <CheckCircle2 className="h-5 w-5 shrink-0 text-aurora-emerald" />
                  ) : (
                    <Clock3 className="h-5 w-5 shrink-0 text-aurora-muted" />
                  )}
                  <div className="min-w-0">
                    <p className="font-display font-bold text-base truncate text-aurora-ink">
                      {p.name}
                    </p>
                    <p className="text-[11px]">
                      {p.hasVotedCostume ? 'โหวตเสร็จแล้ว' : 'กำลังให้คะแนน...'}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const winner = rankings[0];

  return (
    <div className="space-y-6" data-enter="">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-gold/40 px-4 py-1 text-xs font-bold uppercase tracking-widest">
            <Trophy className="h-4 w-4 text-aurora-gold" />
            OFFICIAL RESULTS • คะแนนเฉลี่ยสูงสุด
          </span>
          <h1 className="font-display text-4xl xl:text-5xl font-extrabold text-aurora-ink mt-2 aurora-title-glow">
            ผลประกวดแต่งตัวธีม “ตัวละครที่ชอบ”
          </h1>
        </div>

        {winner && winner.voteCount > 0 && (
          <div className="ice-slab-tv rounded-3xl border-aurora-gold/70 px-6 py-3.5 shadow-gold-glow flex items-center gap-4">
            <div className="h-12 w-12 rounded-2xl fairy-gold flex items-center justify-center shrink-0">
              <Crown className="h-7 w-7 text-aurora-crimson" />
            </div>
            <div>
              <p className="text-[11px] font-bold tracking-widest uppercase text-aurora-gold">
                แชมป์แต่งตัวคืนนี้
              </p>
              <p className="font-display text-2xl font-extrabold text-aurora-ink">
                {winner.participant.name}{' '}
                <span className="text-aurora-gold">({winner.averageScore.toFixed(2)} ★)</span>
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Animated Average Score Podium Chart */}
      <div className="ice-slab-tv rounded-[28px] p-6 space-y-3.5">
        {rankings.map((entry, idx) => {
          const widthPct = Math.max(8, (entry.averageScore / 5) * 100);
          const isWinner = entry.rank === 1 && entry.averageScore > 0;

          return (
            <div
              key={entry.participant.id}
              className={`rounded-2xl p-3.5 border transition-colors ${
                isWinner
                  ? 'bg-aurora-gold-wash/90 border-aurora-gold shadow-gold-glow'
                  : 'bg-aurora-navy/70 border-aurora-rim/20'
              }`}
            >
              <div className="flex items-center gap-4">
                <div
                  className={`h-11 w-11 rounded-xl font-display text-xl font-extrabold flex items-center justify-center shrink-0 ${
                    isWinner
                      ? 'crimson-seal text-aurora-gold border border-aurora-gold/60'
                      : 'bg-aurora-sky text-aurora-emerald border border-aurora-emerald/35'
                  }`}
                >
                  #{entry.rank}
                </div>

                <ParticipantAvatar
                  participant={entry.participant}
                  size="md"
                  ring={isWinner}
                />

                <div className="w-44 shrink-0">
                  <p className="font-display text-xl font-extrabold text-aurora-ink truncate">
                    {entry.participant.name}
                  </p>
                  <p className="text-xs text-aurora-snow/80 truncate">
                    {entry.participant.costumeName || 'ไม่ระบุชุด'}
                  </p>
                </div>

                <div className="flex-1 h-10 rounded-xl bg-aurora-sky/90 overflow-hidden p-1 border border-aurora-rim/20">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${widthPct}%` }}
                    transition={{
                      duration: 0.9,
                      delay: idx * 0.12,
                      ease: [0.2, 0, 0, 1],
                    }}
                    className={`h-full rounded-lg flex items-center justify-end pr-3.5 font-display font-bold text-sm ${
                      isWinner
                        ? 'bg-gradient-to-r from-aurora-crimson via-[#D96B27] to-aurora-gold text-aurora-ink'
                        : 'bg-gradient-to-r from-[#137963] to-aurora-emerald text-aurora-sky'
                    }`}
                  >
                    {entry.averageScore.toFixed(2)}
                  </motion.div>
                </div>

                <div className="w-28 text-right shrink-0">
                  <div className="inline-flex items-center gap-1 font-display text-2xl font-extrabold text-aurora-ink tabular-nums">
                    <Star className="h-5 w-5 fill-aurora-gold text-aurora-gold" />
                    {entry.averageScore.toFixed(2)}
                  </div>
                  <p className="text-xs text-aurora-muted">
                    จาก {entry.voteCount} โหวต
                  </p>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
