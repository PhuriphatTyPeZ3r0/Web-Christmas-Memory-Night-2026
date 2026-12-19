'use client';

import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Heart, Quote } from 'lucide-react';
import type { MemoryCard, Participant, PhotoItem } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';

interface TvMemorySceneProps {
  memories: MemoryCard[];
  participants: Participant[];
  photos: PhotoItem[];
  activeMemoryId: string | null;
}

export function TvMemoryScene({
  memories,
  participants,
  photos,
  activeMemoryId,
}: TvMemorySceneProps) {
  const activeCard =
    memories.find((m) => m.id === activeMemoryId && m.isShown) ?? null;
  const authorParticipant = activeCard
    ? participants.find((p) => p.id === activeCard.authorId)
    : null;
  const resolvedPhotoUrl = activeCard
    ? (activeCard.photoId
        ? photos.find((p) => p.id === activeCard.photoId)?.imageUrl
        : undefined) ?? activeCard.photoUrl
    : undefined;

  return (
    <div className="flex flex-col items-center justify-center py-4" data-enter="">
      <div className="mb-6 text-center">
        <span className="inline-flex items-center gap-2 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-gold/40 px-5 py-1.5 font-display font-bold text-xs tracking-widest uppercase">
          <Heart className="h-4 w-4 fill-aurora-gold text-aurora-gold" />
          MEMORY WALL • กำลังฉาย • 2026
        </span>
      </div>

      <AnimatePresence mode="wait">
        {activeCard ? (
          <motion.article
            key={activeCard.id}
            initial={{ opacity: 0, y: 18, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -12, scale: 0.97 }}
            transition={{ duration: 0.42, ease: [0.2, 0, 0, 1] }}
            className="ice-slab-tv w-full max-w-5xl rounded-[32px] p-9 md:p-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative border-aurora-rim/40"
          >
            {/* Velvet Crimson Wax Seal Crest */}
            <div className="crimson-seal absolute -top-5 left-1/2 -translate-x-1/2 h-11 w-11 rounded-full flex items-center justify-center text-aurora-gold border border-aurora-gold/60">
              <Heart className="h-5 w-5 fill-aurora-gold" />
            </div>

            <div
              className={
                resolvedPhotoUrl
                  ? 'lg:col-span-7 space-y-6'
                  : 'lg:col-span-12 space-y-6 text-center max-w-3xl mx-auto'
              }
            >
              <Quote className="h-11 w-11 text-aurora-emerald opacity-80 inline-block" />
              <p className="font-display text-3xl md:text-4xl font-semibold text-aurora-ink leading-relaxed aurora-title-glow">
                “{activeCard.message}”
              </p>

              {/* Mandatory Author Attribution (No Anonymous Mode) */}
              <div
                className={`pt-5 border-t border-aurora-rim/25 flex items-center gap-4 ${
                  resolvedPhotoUrl ? 'justify-start' : 'justify-center'
                }`}
              >
                {authorParticipant && (
                  <ParticipantAvatar participant={authorParticipant} size="lg" ring />
                )}
                <div className="text-left">
                  <p className="text-[11px] font-extrabold uppercase tracking-widest text-aurora-gold">
                    ผู้ส่งความทรงจำ
                  </p>
                  <p className="font-display text-3xl font-extrabold text-aurora-emerald">
                    {activeCard.authorName}
                  </p>
                </div>
              </div>
            </div>

            {resolvedPhotoUrl && (
              <div className="lg:col-span-5 flex justify-center">
                <div className="bg-aurora-sky/90 p-3 rounded-2xl border border-aurora-gold/50 rotate-[1deg]">
                  <img
                    src={resolvedPhotoUrl}
                    alt={`ภาพประกอบความทรงจำของ ${activeCard.authorName}`}
                    className="max-h-[410px] w-auto rounded-xl object-contain"
                  />
                </div>
              </div>
            )}
          </motion.article>
        ) : (
          <motion.div
            key="waiting"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="ice-slab-locked w-full max-w-3xl rounded-3xl p-12 text-center space-y-3"
          >
            <div className="relative z-10 space-y-3">
              <div className="crimson-seal mx-auto h-14 w-14 rounded-full flex items-center justify-center text-aurora-gold border border-aurora-gold/50">
                <Heart className="h-6 w-6 fill-aurora-gold" />
              </div>
              <h2 className="font-display text-3xl font-extrabold text-aurora-ink">
                รอ Host กดเปิดการ์ดความทรงจำทีละใบ
              </h2>
              <p className="text-lg text-aurora-snow">
                ข้อความที่ทุกคนส่งเข้ามาจะถูกซ่อนไว้ก่อน จนกว่า Host จะเลือกแสดงบนจอทีวี
              </p>
              <p className="text-sm font-bold text-aurora-emerald">
                ส่งเข้ามาแล้วทั้งหมด {memories.length} ใบ
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
