'use client';

import React, { useEffect, useState } from 'react';
import { LogOut, Settings, UserPlus, Check } from 'lucide-react';
import type { Participant } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import {
  getGoogleStartUrl,
  getMe,
  logoutSession,
  updateMyProfile,
  type MeResponse,
} from '@/lib/api-client';

interface PlayParticipantBarProps {
  participants: Participant[];
  activeParticipantId: string;
  onSelect: (id: string) => void;
  onAddParticipant: (name: string) => void;
}

export function PlayParticipantBar({
  participants,
  activeParticipantId,
  onSelect,
  onAddParticipant,
}: PlayParticipantBarProps) {
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const [me, setMe] = useState<MeResponse | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [saving, setSaving] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [pronouns, setPronouns] = useState('');
  const [costumeTitle, setCostumeTitle] = useState('');
  const [giftBox, setGiftBox] = useState('');
  const [defaultShowOnTv, setDefaultShowOnTv] = useState(false);
  const [audioMuted, setAudioMuted] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((data) => {
        if (cancelled) return;
        setMe(data);
        setDisplayName(data.display_name);
        setPronouns(data.pronouns_or_tag ?? '');
        setCostumeTitle(data.costume_title ?? '');
        setGiftBox(data.gift_box_number?.toString() ?? '');
        setDefaultShowOnTv(data.default_show_on_tv);
        setAudioMuted(data.audio_pref_muted);
      })
      .catch(() => {
        if (!cancelled) window.location.href = getGoogleStartUrl();
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onAddParticipant(trimmed);
    setNewName('');
    setAdding(false);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateMyProfile({
        display_name: displayName.trim(),
        pronouns_or_tag: pronouns.trim() || undefined,
        costume_title: costumeTitle.trim() || undefined,
        gift_box_number: giftBox ? Number(giftBox) : undefined,
        default_show_on_tv: defaultShowOnTv,
        audio_pref_muted: audioMuted,
      });
      const updated = await getMe();
      setMe(updated);
      setShowProfile(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSignOut = async () => {
    await logoutSession();
    window.location.href = getGoogleStartUrl();
  };

  return (
    <div className="aurora-masthead text-aurora-ink px-4 py-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-3">
          {me ? (
            <>
              <div className="h-10 w-10 rounded-full bg-aurora-navy/90 flex items-center justify-center text-aurora-snow font-bold">
                {me.display_name.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] uppercase tracking-widest text-aurora-emerald font-extrabold">
                  SIGNED IN
                </p>
                <p className="font-display text-lg font-extrabold leading-tight truncate">
                  {me.display_name}
                  {me.costume_title ? ` • ${me.costume_title}` : ''}
                </p>
              </div>
            </>
          ) : (
            <p className="font-display text-lg font-extrabold leading-tight truncate">
              กำลังโหลดโปรไฟล์...
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowProfile(true)}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/30 px-3.5 min-h-[48px] text-xs font-bold text-aurora-snow"
          >
            <Settings className="h-4 w-4 text-aurora-emerald" />
            โปรไฟล์
          </button>
          <button
            type="button"
            onClick={handleSignOut}
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/30 px-3.5 min-h-[48px] text-xs font-bold text-aurora-snow"
          >
            <LogOut className="h-4 w-4 text-aurora-emerald" />
            ออก
          </button>
        </div>
      </div>

      {/* Quick horizontal participant pills (>= 48dp height) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {participants.map((p) => {
          const active = p.id === activeParticipantId;
          return (
            <button
              key={p.id}
              type="button"
              onClick={() => onSelect(p.id)}
              className={`tactile-btn inline-flex items-center gap-2 rounded-full pl-1.5 pr-3.5 min-h-[48px] text-xs font-bold shrink-0 border ${
                active
                  ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                  : 'bg-aurora-slab/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
              }`}
            >
              <ParticipantAvatar participant={p} size="sm" />
              <span>{p.name}</span>
            </button>
          );
        })}
      </div>

      {adding && (
        <form onSubmit={handleSubmit} className="flex items-center gap-2 pt-1">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="flex-1 rounded-xl bg-aurora-slab/80 border border-aurora-rim/30 px-3 min-h-[44px] text-sm text-aurora-ink"
            placeholder="ชื่อเพื่อนใหม่"
          />
          <button
            type="submit"
            className="tactile-btn inline-flex items-center justify-center rounded-xl aurora-emerald-btn min-h-[44px] px-3"
          >
            <Check className="h-4 w-4" />
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => setAdding((v) => !v)}
        className="tactile-btn inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/30 px-3.5 min-h-[48px] text-xs font-bold text-aurora-snow shrink-0"
      >
        <UserPlus className="h-4 w-4 text-aurora-emerald" />
        เพิ่มเพื่อน
      </button>

      {showProfile && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-md rounded-2xl bg-aurora-sky p-5 space-y-3"
          >
            <h2 className="font-display text-lg font-extrabold">โปรไฟล์</h2>
            <input
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="ชื่อที่แสดง"
              className="w-full rounded-xl border border-aurora-rim/30 px-3 min-h-[44px] text-sm"
            />
            <input
              value={pronouns}
              onChange={(e) => setPronouns(e.target.value)}
              placeholder="คำเรียก/แท็ก"
              className="w-full rounded-xl border border-aurora-rim/30 px-3 min-h-[44px] text-sm"
            />
            <input
              value={costumeTitle}
              onChange={(e) => setCostumeTitle(e.target.value)}
              placeholder="ชื่อชุด"
              className="w-full rounded-xl border border-aurora-rim/30 px-3 min-h-[44px] text-sm"
            />
            <input
              value={giftBox}
              onChange={(e) => setGiftBox(e.target.value)}
              placeholder="หมายเลขกล่องของขวัญ"
              type="number"
              className="w-full rounded-xl border border-aurora-rim/30 px-3 min-h-[44px] text-sm"
            />
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={defaultShowOnTv}
                onChange={(e) => setDefaultShowOnTv(e.target.checked)}
              />
              แสดงบน TV โดยค่าเริ่มต้น
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={audioMuted}
                onChange={(e) => setAudioMuted(e.target.checked)}
              />
              ปิดเสียง (เฉพาะเครื่องนี้)
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowProfile(false)}
                className="px-4 min-h-[44px] rounded-xl border border-aurora-rim/30"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 min-h-[44px] rounded-xl aurora-emerald-btn"
              >
                {saving ? 'กำลังบันทึก...' : 'บันทึก'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
