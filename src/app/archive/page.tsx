'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  Camera,
  Download,
  Heart,
  Home,
  X,
} from 'lucide-react';
import { usePartyStore } from '@/lib/store';
import type { PhotoItem } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';

export default function ArchivePage() {
  const { state, syncMode, realtimeTransport } = usePartyStore();
  const [tab, setTab] = useState<'photos' | 'memories'>('photos');
  const [photoFilter, setPhotoFilter] = useState<'all' | 'single' | '4cut'>('all');
  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoItem | null>(null);

  const getParticipant = (id: string) =>
    state.participants.find((p) => p.id === id);

  // Strict Consent Gate: Only photos explicitly sent via "ส่งขึ้นจอทีวี" (show_on_tv = true)
  const publicPhotos = state.photos.filter((p) => p.showOnTv);
  const filteredPhotos = publicPhotos.filter((p) =>
    photoFilter === 'all' ? true : p.mode === photoFilter
  );

  // Only revealed Memory Wall cards (is_shown = true) with mandatory author attribution
  const revealedMemories = state.memories.filter((m) => m.isShown);

  const handleDownloadPhoto = (photo: PhotoItem) => {
    const ext = photo.imageUrl.startsWith('data:image/svg+xml')
      ? 'svg'
      : photo.imageUrl.startsWith('data:image/png')
        ? 'png'
        : 'jpg';
    const link = document.createElement('a');
    link.href = photo.imageUrl;
    link.download = `christmas-memory-2026_${photo.mode}_${photo.id}.${ext}`;
    link.click();
  };

  return (
    <div className="aurora-stage-bg-full min-h-screen text-aurora-ink">
      {/* Frozen Aurora Keepsake Album Masthead */}
      <header className="aurora-masthead text-aurora-ink">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <Link
              href="/"
              className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/25 px-3.5 text-xs font-bold text-aurora-snow"
            >
              <Home className="h-4 w-4 text-aurora-emerald" />
              Launcher
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
                  POST-EVENT KEEPSAKE ALBUM • 25 DEC 2026
                </p>
                <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} compact />
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold flex items-center gap-2 leading-tight aurora-title-glow mt-0.5">
                <Archive className="h-6 w-6 text-aurora-gold" />
                คลังความทรงจำ • คืนแห่งความทรงจำ 2026
              </h1>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setTab('photos')}
              className={`tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl px-4 font-display font-bold text-sm border ${
                tab === 'photos'
                  ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                  : 'bg-aurora-navy/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
              }`}
            >
              <Camera className="h-4 w-4" />
              Photobooth ({publicPhotos.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('memories')}
              className={`tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl px-4 font-display font-bold text-sm border ${
                tab === 'memories'
                  ? 'fairy-gold border-aurora-gold shadow-gold-glow'
                  : 'bg-aurora-navy/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-gold/50'
              }`}
            >
              <Heart className="h-4 w-4" />
              Memory Wall ({revealedMemories.length})
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6" data-enter="">
        {tab === 'photos' && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['all', 'ทั้งหมด'],
                    ['single', 'Single Print'],
                    ['4cut', '4-Cut Strip'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPhotoFilter(key)}
                    className={`tactile-btn min-h-[44px] rounded-full px-4 text-xs font-extrabold border ${
                      photoFilter === key
                        ? 'bg-aurora-crimson text-aurora-ink border-aurora-gold'
                        : 'ice-slab text-aurora-snow hover:border-aurora-emerald/50'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="text-xs font-semibold text-aurora-snow">
                แสดงเฉพาะภาพที่ได้รับอนุญาตขึ้นจอทีวี (show_on_tv = true) • {filteredPhotos.length} ภาพ
              </p>
            </div>

            {filteredPhotos.length === 0 ? (
              <div className="ice-slab-locked rounded-3xl p-12 text-center">
                <p className="relative z-10 text-aurora-snow">
                  ยังไม่มีภาพในหมวดนี้ — ถ่ายภาพจากหน้า /play แล้วกด “ส่งขึ้นจอทีวี” เพื่อเก็บไว้ในสมุดภาพ!
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredPhotos.map((photo) => {
                  const uploader = getParticipant(photo.uploaderId);
                  return (
                    <article
                      key={photo.id}
                      className="group tactile-card ice-slab rounded-3xl p-3.5 flex flex-col gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => setLightboxPhoto(photo)}
                        className="aspect-[4/3] rounded-2xl bg-aurora-sky/90 border border-aurora-rim/20 overflow-hidden flex items-center justify-center focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
                      >
                        <img
                          src={photo.imageUrl}
                          alt={`ภาพโฟโต้บูธโดย ${uploader?.name ?? 'เพื่อน'}`}
                          className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </button>

                      <div className="flex items-center justify-between gap-2 px-1">
                        <div className="min-w-0">
                          <p className="font-display font-extrabold text-sm text-aurora-ink truncate">
                            ถ่ายโดย {uploader?.name ?? 'เพื่อนในงาน'}
                          </p>
                          <p className="text-[11px] font-semibold text-aurora-emerald">
                            {photo.mode === '4cut' ? '4-Cut Strip' : 'Single Print'} • แสดงบนจอทีวีแล้ว
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDownloadPhoto(photo)}
                          className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl aurora-emerald-btn px-3.5 text-xs font-extrabold shrink-0"
                        >
                          <Download className="h-3.5 w-3.5" />
                          ดาวน์โหลด
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {tab === 'memories' && (
          <div className="space-y-5">
            <p className="text-sm font-medium text-aurora-snow">
              การ์ดความทรงจำที่ Host เปิดเฉลยบนจอทีวีแล้ว ({revealedMemories.length} /{' '}
              {state.memories.length} ใบ • ระบุชื่อผู้ส่งทุกใบ)
            </p>
            {revealedMemories.length === 0 ? (
              <div className="ice-slab-locked rounded-3xl p-12 text-center">
                <p className="relative z-10 text-aurora-snow">
                  ยังไม่มีการ์ดความทรงจำที่เปิดเผย — ให้ Host กดเปิดการ์ดในหน้า /host ก่อนครับ
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {revealedMemories.map((card) => {
                  const author = getParticipant(card.authorId);
                  const resolvedPhotoUrl =
                    (card.photoId
                      ? state.photos.find((p) => p.id === card.photoId)?.imageUrl
                      : undefined) ?? card.photoUrl;
                  return (
                    <article
                      key={card.id}
                      className="tactile-card ice-slab rounded-3xl p-6 space-y-4 relative"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          {author && <ParticipantAvatar participant={author} size="md" ring />}
                          <div>
                            <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-gold">
                              ผู้ส่งความทรงจำ
                            </p>
                            <p className="font-display text-lg font-extrabold text-aurora-emerald">
                              {card.authorName}
                            </p>
                            <p className="text-[11px] text-aurora-muted">
                              {new Date(card.createdAt).toLocaleString('th-TH')}
                            </p>
                          </div>
                        </div>
                        <span className="crimson-seal h-9 w-9 rounded-full flex items-center justify-center text-aurora-gold border border-aurora-gold/55 shrink-0">
                          <Heart className="h-4 w-4 fill-aurora-gold" />
                        </span>
                      </div>

                      <p className="text-base text-aurora-ink leading-relaxed border-t border-aurora-rim/20 pt-4">
                        “{card.message}”
                      </p>

                      {resolvedPhotoUrl && (
                        <div className="bg-aurora-sky/90 p-2 rounded-2xl border border-aurora-gold/45 inline-block">
                          <img
                            src={resolvedPhotoUrl}
                            alt={`ภาพแนบจาก ${card.authorName}`}
                            className="max-h-64 w-auto rounded-xl object-contain"
                          />
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Photo Lightbox */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxPhoto(null)}
          className="fixed inset-0 z-50 bg-aurora-sky/92 flex items-center justify-center p-4 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-4xl max-h-[90vh] flex flex-col items-center gap-3"
          >
            <div className="self-end flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleDownloadPhoto(lightboxPhoto)}
                className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-full aurora-emerald-btn px-4 text-xs font-extrabold"
              >
                <Download className="h-4 w-4" />
                ดาวน์โหลดภาพนี้
              </button>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="ปิดภาพขยาย"
                className="tactile-btn h-12 w-12 rounded-full ice-slab text-aurora-ink border-aurora-gold/60 flex items-center justify-center"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <img
              src={lightboxPhoto.imageUrl}
              alt="ภาพโฟโต้บูธขนาดเต็ม"
              className="max-h-[78vh] w-auto rounded-2xl border-2 border-aurora-gold shadow-ice-slab-lg"
            />
          </div>
        </div>
      )}
    </div>
  );
}
