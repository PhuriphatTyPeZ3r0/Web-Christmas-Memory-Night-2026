'use client';

import React from 'react';
import { Gift, Lock, Sparkles } from 'lucide-react';
import type { GiftPair, Participant } from '@/lib/types';

interface PlayGiftTabProps {
  me: Participant;
  giftPairs: GiftPair[];
  participants: Participant[];
}

export function PlayGiftTab({ me, giftPairs, participants }: PlayGiftTabProps) {
  const myGivingBox = giftPairs.find((g) => g.giverId === me.id);
  const myReceivedBox = giftPairs.find(
    (g) => g.receiverId === me.id && g.isOpened
  );
  const giverOfMyReceived = myReceivedBox
    ? participants.find((p) => p.id === myReceivedBox.giverId)
    : null;

  return (
    <div className="space-y-4" data-enter="">
      {/* Frozen Aurora Gift Ticket Slab with Crimson Seal #N & Zero Hints */}
      <section className="ice-slab-locked rounded-3xl p-6 text-center shadow-ice-slab-lg">
        <div className="relative z-10 space-y-4">
          <div className="inline-flex items-center gap-1.5 rounded-full bg-aurora-gold-wash/95 text-aurora-gold px-3.5 py-1 text-[11px] font-extrabold tracking-wide border border-aurora-gold/50">
            <Sparkles className="h-3.5 w-3.5" />
            งบ 300 บาท • ของใช้ได้จริง • ไม่มีคำใบ้
          </div>

          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-aurora-emerald">
              PERSONAL GIFT TICKET
            </p>
            <h2 className="font-display text-2xl font-extrabold text-aurora-ink mt-0.5 aurora-title-glow">
              หมายเลขกล่องของ {me.name}
            </h2>
          </div>

          {myGivingBox ? (
            <div className="py-2 space-y-3">
              <div className="crimson-seal mx-auto h-28 w-28 rounded-full flex flex-col items-center justify-center border-4 border-aurora-gold shadow-crimson-seal">
                <Gift className="h-5 w-5 text-aurora-gold mb-0.5" />
                <span className="font-display text-4xl font-extrabold text-aurora-ink leading-none">
                  #{myGivingBox.boxNumber}
                </span>
              </div>
              <p className="text-xs text-aurora-snow/85 leading-relaxed max-w-xs mx-auto pt-3 border-t border-dashed border-aurora-rim/25">
                แปะหมายเลขนี้ไว้หน้ากล่องของขวัญของคุณ • สุ่มด้วย Derangement Algorithm การันตีไม่มีใครจับได้ของตัวเอง (ไม่มีคำใบ้)
              </p>
            </div>
          ) : (
            <p className="text-sm text-aurora-muted py-4">
              รอ Host กดสุ่มจับคู่กล่องของขวัญใหม่
            </p>
          )}
        </div>
      </section>

      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-2.5">
        <h3 className="font-display font-bold text-sm text-aurora-emerald flex items-center gap-1.5">
          <Lock className="h-4 w-4 text-aurora-gold" />
          สถานะของขวัญที่คุณจะได้รับ
        </h3>
        {myReceivedBox && giverOfMyReceived ? (
          <p className="text-sm font-semibold text-aurora-ink bg-aurora-crimson-tint rounded-2xl px-4 py-3 border border-aurora-gold/50">
            เปิดเฉลยแล้ว! คุณได้รับกล่องหมายเลข{' '}
            <strong className="text-aurora-gold">#{myReceivedBox.boxNumber}</strong> จาก{' '}
            <strong className="text-aurora-emerald">{giverOfMyReceived.name}</strong>
          </p>
        ) : (
          <p className="text-xs text-aurora-muted leading-relaxed">
            ยังไม่ถึงคิวเปิดกล่องของคุณ — รอลุ้นกล่องน้ำแข็งหมุนพร้อมเสียง “Fahh!” บนจอทีวีได้เลยครับ
          </p>
        )}
      </section>
    </div>
  );
}
