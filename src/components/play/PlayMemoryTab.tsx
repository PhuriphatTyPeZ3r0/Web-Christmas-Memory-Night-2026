'use client';

import React, { useState } from 'react';
import { CheckCircle2, Heart, Image as ImageIcon, Send, UserCheck } from 'lucide-react';
import type { MemoryCard, Participant, PhotoItem } from '@/lib/types';

interface PlayMemoryTabProps {
  me: Participant;
  photos: PhotoItem[];
  myMemories: MemoryCard[];
  activeMemoryId?: string | null;
  onSubmitMemory: (message: string, photoId?: string) => void;
}

export function PlayMemoryTab({
  me,
  photos,
  myMemories,
  activeMemoryId = null,
  onSubmitMemory,
}: PlayMemoryTabProps) {
  const [message, setMessage] = useState('');
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>('');
  const [submittedBanner, setSubmittedBanner] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = message.trim();
    if (!cleaned) return;
    onSubmitMemory(cleaned, selectedPhotoId || undefined);
    setMessage('');
    setSelectedPhotoId('');
    setSubmittedBanner(true);
    window.setTimeout(() => setSubmittedBanner(false), 2600);
  };

  return (
    <div className="space-y-4" data-enter="">
      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-aurora-ink flex items-center gap-2">
            <Heart className="h-5 w-5 fill-aurora-crimson text-aurora-crimson" />
            โปสการ์ดความทรงจำ 2026
          </h2>
          <span className="rounded-full bg-aurora-emerald/15 text-aurora-emerald border border-aurora-emerald/45 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide">
            ระบุชื่อผู้ส่งเสมอ
          </span>
        </div>

        {/* Mandatory Author Attribution Badge (No Anonymous Mode) */}
        <div className="rounded-2xl bg-aurora-sky/85 px-3.5 py-2.5 text-xs text-aurora-snow border border-aurora-rim/25 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5">
            <UserCheck className="h-4 w-4 text-aurora-emerald shrink-0" />
            ผู้ส่งความทรงจำ:{' '}
            <strong className="font-display text-sm text-aurora-gold">{me.name}</strong>
          </span>
          <span className="text-[11px] text-aurora-muted shrink-0">ไม่มีโหมดไม่ระบุตัวตน</span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <textarea
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="เขียนสิ่งที่อยากบอกเพื่อนๆ ในคืนแห่งความทรงจำปี 2026..."
            aria-label="ข้อความความรู้สึก"
            className="w-full rounded-2xl border border-aurora-rim/25 bg-aurora-sky/85 p-3.5 text-sm text-aurora-ink placeholder:text-aurora-muted focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
          />

          {/* Optional Photobooth Photo Attachment */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-aurora-snow flex items-center gap-1.5">
              <ImageIcon className="h-3.5 w-3.5 text-aurora-emerald" />
              แนบรูปจาก Photobooth (ไม่บังคับ)
            </p>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setSelectedPhotoId('')}
                className={`min-h-[56px] px-3.5 rounded-xl border text-xs font-bold shrink-0 ${
                  selectedPhotoId === ''
                    ? 'border-aurora-emerald bg-aurora-emerald/20 text-aurora-emerald'
                    : 'border-aurora-rim/25 bg-aurora-sky/80 text-aurora-muted'
                }`}
              >
                ไม่แนบรูป
              </button>
              {photos.map((photo) => (
                <button
                  key={photo.id}
                  type="button"
                  onClick={() => setSelectedPhotoId(photo.id)}
                  className={`h-16 w-16 rounded-xl overflow-hidden border-2 shrink-0 bg-aurora-navy ${
                    selectedPhotoId === photo.id
                      ? 'border-aurora-gold ring-2 ring-aurora-emerald'
                      : 'border-aurora-rim/25'
                  }`}
                >
                  <img
                    src={photo.imageUrl}
                    alt="เลือกแนบรูปโฟโต้บูธ"
                    className="h-full w-full object-cover"
                  />
                </button>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={!message.trim()}
            className="tactile-btn w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:opacity-45 text-aurora-ink border border-aurora-gold/45 font-display font-bold text-sm shadow-crimson-seal"
          >
            <Send className="h-4 w-4 text-aurora-gold" />
            ส่งการ์ดความทรงจำ (รอโฮสต์เปิดบนจอทีวี)
          </button>
        </form>

        {submittedBanner && (
          <p className="text-xs font-bold text-aurora-emerald flex items-center gap-1.5 bg-aurora-emerald/15 border border-aurora-emerald/50 rounded-xl px-3.5 py-2.5">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            ส่งข้อความเรียบร้อยแล้ว! รอโฮสต์เปิดบนจอทีวีได้เลย
          </p>
        )}
      </section>

      {myMemories.length > 0 && (
        <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-2.5">
          <h3 className="font-display font-bold text-sm text-aurora-emerald">
            การ์ดที่คุณส่งไปแล้ว ({myMemories.length} ใบ)
          </h3>
          {myMemories.map((card) => {
            const isSpotlight = activeMemoryId === card.id;
            return (
              <div
                key={card.id}
                className={`rounded-2xl p-3.5 border space-y-1.5 ${
                  isSpotlight
                    ? 'bg-aurora-gold-wash/80 border-aurora-gold'
                    : 'bg-aurora-sky/80 border-aurora-rim/20'
                }`}
              >
                <p className="text-sm text-aurora-ink leading-relaxed">{card.message}</p>
                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                  <span className="text-aurora-muted">ผู้ส่ง: {card.authorName}</span>
                  <span
                    className={
                      isSpotlight
                        ? 'text-aurora-gold font-extrabold'
                        : card.isShown
                          ? 'text-aurora-emerald'
                          : 'text-aurora-snow/80'
                    }
                  >
                    {isSpotlight
                      ? 'กำลังฉายบนจอทีวี ★'
                      : card.isShown
                        ? 'เปิดแสดงบนทีวีแล้ว ✓'
                        : 'รอโฮสต์เปิดบนจอทีวี'}
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
