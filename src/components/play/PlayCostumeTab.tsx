'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Lock, Sparkles, Upload } from 'lucide-react';
import type { CostumeVote, Participant } from '@/lib/types';
import { downscaleImageFile } from '@/lib/image-utils';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import { StarRating } from '@/components/ui/StarRating';

interface PlayCostumeTabProps {
  me: Participant;
  participants: Participant[];
  existingVotes: CostumeVote[];
  costumeRevealed: boolean;
  onUpdateCostume: (costumeName: string, photoUrl?: string) => void;
  onSubmitVotes: (ratings: Record<string, 1 | 2 | 3 | 4 | 5>) => void;
}

export function PlayCostumeTab({
  me,
  participants,
  existingVotes,
  costumeRevealed,
  onUpdateCostume,
  onSubmitVotes,
}: PlayCostumeTabProps) {
  const [costumeName, setCostumeName] = useState(me.costumeName ?? '');
  const [photoPreview, setPhotoPreview] = useState(me.costumePhotoUrl ?? '');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [savedBanner, setSavedBanner] = useState(false);

  const [ratings, setRatings] = useState<Record<string, 1 | 2 | 3 | 4 | 5>>({});
  const lastVoterIdRef = React.useRef<string>('');

  useEffect(() => {
    setCostumeName(me.costumeName ?? '');
    setPhotoPreview(me.costumePhotoUrl ?? '');
  }, [me.id, me.costumeName, me.costumePhotoUrl]);

  // Preserve in-progress unsaved star ratings when unrelated cross-tab updates arrive
  useEffect(() => {
    const voterChanged = lastVoterIdRef.current !== me.id;
    const votesCleared = existingVotes.length === 0 && !me.hasVotedCostume;
    lastVoterIdRef.current = me.id;

    setRatings((prev) => {
      if (voterChanged || votesCleared || Object.keys(prev).length === 0) {
        const fresh: Record<string, 1 | 2 | 3 | 4 | 5> = {};
        participants.forEach((p) => {
          const existing = existingVotes.find(
            (v) => v.voterId === me.id && v.targetId === p.id
          );
          fresh[p.id] = existing?.stars ?? 5;
        });
        return fresh;
      }
      let changed = false;
      const merged = { ...prev };
      participants.forEach((p) => {
        if (merged[p.id] === undefined) {
          const existing = existingVotes.find(
            (v) => v.voterId === me.id && v.targetId === p.id
          );
          merged[p.id] = existing?.stars ?? 5;
          changed = true;
        }
      });
      return changed ? merged : prev;
    });
  }, [me.id, me.hasVotedCostume, participants, existingVotes]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setUploadError(null);
    try {
      const downscaled = await downscaleImageFile(file, 1080, 0.78);
      setPhotoPreview(downscaled);
    } catch {
      setUploadError('ไม่สามารถอ่านไฟล์รูปภาพนี้ได้ กรุณาลองเลือกไฟล์ JPG/PNG อื่นครับ');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!costumeName.trim()) return;
    onUpdateCostume(costumeName.trim(), photoPreview || undefined);
    setSavedBanner(true);
    window.setTimeout(() => setSavedBanner(false), 2200);
  };

  const handleVoteSubmit = () => {
    onSubmitVotes(ratings);
  };

  return (
    <div className="space-y-5" data-enter="">
      {/* Costume Registration Ice Slab */}
      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-bold text-aurora-ink flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-aurora-gold" />
            ลงทะเบียนชุด “ตัวละครที่ชอบ”
          </h2>
          {savedBanner && (
            <span className="rounded-full bg-aurora-emerald/20 border border-aurora-emerald/60 px-2.5 py-0.5 text-xs font-bold text-aurora-emerald">
              บันทึกแล้ว!
            </span>
          )}
        </div>

        <form onSubmit={handleSaveProfile} className="space-y-3">
          <div>
            <label
              htmlFor="costume-name-input"
              className="block text-xs font-semibold text-aurora-snow mb-1.5"
            >
              ชื่อตัวละครของคุณ ({me.name})
            </label>
            <input
              id="costume-name-input"
              type="text"
              value={costumeName}
              onChange={(e) => setCostumeName(e.target.value)}
              placeholder="เช่น โกโจ ซาโตรุ ซานต้า"
              className="w-full min-h-[48px] rounded-xl border border-aurora-rim/25 bg-aurora-sky/85 px-3.5 text-sm text-aurora-ink placeholder:text-aurora-muted focus:outline-none focus:ring-2 focus:ring-aurora-emerald"
            />
          </div>

          <div className="flex items-center gap-3">
            {photoPreview && (
              <img
                src={photoPreview}
                alt="ตัวอย่างชุด"
                className="h-16 w-16 rounded-xl object-cover border border-aurora-gold/70 shrink-0"
              />
            )}
            <label className="flex-1 min-h-[48px] cursor-pointer rounded-xl border border-dashed border-aurora-emerald/55 bg-aurora-navy/70 hover:bg-aurora-navy px-3.5 py-2.5 text-center text-xs font-semibold text-aurora-snow transition-colors inline-flex items-center justify-center gap-2">
              <Upload className="h-4 w-4 text-aurora-emerald shrink-0" />
              <span>
                {uploading ? 'กำลังย่อภาพไม่เกิน 1080px...' : 'อัปโหลดรูปชุด (ย่ออัตโนมัติ ≤ 1080px)'}
              </span>
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </label>
          </div>

          {uploadError && (
            <p className="text-xs text-aurora-ink bg-aurora-crimson-tint border border-aurora-crimson rounded-xl px-3 py-2">
              {uploadError}
            </p>
          )}

          <button
            type="submit"
            className="tactile-btn w-full min-h-[48px] rounded-xl aurora-emerald-btn font-display font-bold text-sm shadow-aurora-glow"
          >
            บันทึกข้อมูลชุดแต่งตัว
          </button>
        </form>
      </section>

      {/* Costume 1-5 Star Voting (Self-voting explicitly allowed with "โหวตตัวเอง" badge) */}
      <section
        className={`${costumeRevealed ? 'ice-slab-locked' : 'ice-slab'} rounded-3xl p-4 sm:p-5 space-y-3.5`}
      >
        <div className="relative z-10 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-display text-lg font-bold text-aurora-ink flex items-center gap-1.5">
                {costumeRevealed && <Lock className="h-4 w-4 text-aurora-gold" />}
                ให้คะแนนดาวทุกคน (1–5 ดาว)
              </h2>
              <p className="text-xs text-aurora-muted mt-0.5">
                โหวตให้ตัวเองได้ • คะแนนจะถูกซ่อนบนทีวีจนกว่า Host จะกดเฉลย
              </p>
            </div>
            {me.hasVotedCostume && (
              <span className="inline-flex items-center gap-1 rounded-full bg-aurora-emerald/20 border border-aurora-emerald/60 text-aurora-emerald px-2.5 py-1 text-xs font-bold shrink-0">
                <CheckCircle2 className="h-3.5 w-3.5" />
                โหวตแล้ว
              </span>
            )}
          </div>

          <div className="space-y-3">
            {participants.map((target) => {
              const isSelf = target.id === me.id;
              return (
                <div
                  key={target.id}
                  className={`rounded-2xl p-3.5 border flex flex-col gap-2.5 ${
                    isSelf
                      ? 'bg-aurora-crimson-tint/75 border-aurora-gold/55'
                      : 'bg-aurora-sky/75 border-aurora-rim/20'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <ParticipantAvatar participant={target} size="md" ring={isSelf} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="font-display font-bold text-sm text-aurora-ink truncate">
                          {target.name}
                        </p>
                        {isSelf && (
                          <span className="inline-flex items-center rounded-full bg-aurora-crimson border border-aurora-gold/60 px-2.5 py-0.5 text-[11px] font-extrabold text-aurora-gold">
                            โหวตตัวเอง
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-aurora-muted truncate">
                        {target.costumeName || 'ยังไม่ได้ใส่ชื่อตัวละคร'}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <StarRating
                      value={ratings[target.id] ?? 5}
                      disabled={costumeRevealed}
                      label={`ให้คะแนน ${target.name}`}
                      onChange={(stars) =>
                        setRatings((prev) => ({ ...prev, [target.id]: stars }))
                      }
                    />
                    <span className="font-display font-bold text-sm text-aurora-gold tabular-nums shrink-0">
                      {ratings[target.id] ?? 5} / 5 ดาว
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={costumeRevealed}
            onClick={handleVoteSubmit}
            className="tactile-btn w-full min-h-[52px] rounded-2xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:opacity-50 text-aurora-ink border border-aurora-gold/45 font-display font-bold text-base shadow-crimson-seal"
          >
            {costumeRevealed
              ? 'เฉลยผลคะแนนบนจอทีวีแล้ว'
              : me.hasVotedCostume
                ? 'อัปเดตคะแนนโหวตอีกครั้ง'
                : 'ส่งคะแนนโหวตทั้งหมด'}
          </button>
        </div>
      </section>
    </div>
  );
}
