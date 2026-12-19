'use client';

import React from 'react';
import { motion } from 'framer-motion';
import { Camera, Sparkles } from 'lucide-react';
import type { Participant, PhotoItem } from '@/lib/types';

interface TvPhotoboothSceneProps {
  photos: PhotoItem[];
  participants: Participant[];
  spotlightPhotoId: string | null;
}

export function TvPhotoboothScene({
  photos,
  participants,
  spotlightPhotoId,
}: TvPhotoboothSceneProps) {
  const tvPhotos = photos.filter((p) => p.showOnTv);
  const spotlight =
    tvPhotos.find((p) => p.id === spotlightPhotoId) ?? tvPhotos[0] ?? null;

  const getUploaderName = (id: string) =>
    participants.find((p) => p.id === id)?.name ?? 'เพื่อนในงาน';

  return (
    <div className="space-y-6 flex flex-col" data-enter="">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-emerald/15 border border-aurora-emerald/50 text-aurora-emerald px-4 py-1 text-xs font-bold uppercase tracking-widest">
            <Camera className="h-4 w-4" />
            PHOTOBOOTH LIVE GALLERY • แสดงบนจอทีวี
          </span>
          <h1 className="font-display text-4xl xl:text-5xl font-extrabold text-aurora-ink mt-1.5 aurora-title-glow">
            คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน
          </h1>
        </div>
        <div className="ice-slab-tv rounded-2xl px-5 py-2.5 font-display font-bold text-aurora-snow">
          รูปบนจอทีวี <span className="text-2xl text-aurora-emerald ml-1">{tvPhotos.length}</span> รูป
        </div>
      </div>

      {tvPhotos.length === 0 ? (
        <div className="ice-slab-locked rounded-3xl flex flex-col items-center justify-center p-14 text-center gap-3">
          <div className="relative z-10 flex flex-col items-center gap-3">
            <Sparkles className="h-12 w-12 text-aurora-gold" />
            <p className="font-display text-2xl font-extrabold text-aurora-ink">
              ยังไม่มีรูปที่ส่งขึ้นจอทีวี
            </p>
            <p className="text-aurora-snow max-w-md">
              ถ่ายรูปในหน้า /play แล้วกดปุ่ม “ส่งขึ้นจอทีวี” รูปสตูดิโอใส่กรอบจะเด้งขึ้นมาโชว์ที่นี่ทันที!
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Featured Gallery Spotlight Slab */}
          {spotlight && (
            <motion.div
              key={spotlight.id}
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.35 }}
              className="lg:col-span-6 ice-slab-tv rounded-[28px] border-aurora-gold/60 p-6 flex flex-col items-center justify-center gap-4"
            >
              <img
                src={spotlight.imageUrl}
                alt={`ภาพจาก ${getUploaderName(spotlight.uploaderId)}`}
                className="max-h-[450px] w-auto rounded-2xl object-contain border border-aurora-rim/40"
              />
              <div className="flex items-center gap-2.5 text-sm font-bold text-aurora-ink">
                <span className="rounded-full fairy-gold px-3 py-0.5 text-xs font-extrabold">
                  {spotlight.mode === '4cut' ? '4-CUT STRIP' : 'SINGLE PRINT'}
                </span>
                <span>ถ่ายโดย {getUploaderName(spotlight.uploaderId)}</span>
              </div>
            </motion.div>
          )}

          {/* Polaroid & 4-Cut Wall */}
          <div className="lg:col-span-6 ice-slab-tv rounded-[28px] p-5 grid grid-cols-2 sm:grid-cols-3 gap-4 content-start max-h-[540px] overflow-y-auto">
            {tvPhotos.map((item) => (
              <div
                key={item.id}
                className={`rounded-2xl p-2.5 border flex flex-col gap-2 bg-aurora-sky/80 ${
                  item.id === spotlight?.id
                    ? 'border-aurora-gold shadow-gold-glow'
                    : 'border-aurora-rim/25'
                }`}
              >
                <div className="aspect-square bg-aurora-navy rounded-xl overflow-hidden flex items-center justify-center">
                  <img
                    src={item.imageUrl}
                    alt={`ภาพโดย ${getUploaderName(item.uploaderId)}`}
                    className="h-full w-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between text-xs px-1">
                  <span className="font-display font-bold text-aurora-ink truncate">
                    {getUploaderName(item.uploaderId)}
                  </span>
                  <span className="text-[10px] font-bold text-aurora-emerald uppercase">
                    {item.mode}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
