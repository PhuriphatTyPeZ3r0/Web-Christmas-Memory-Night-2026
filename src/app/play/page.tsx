'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Camera,
  Crown,
  Gamepad2,
  Gift,
  Heart,
  Home,
  Radio,
} from 'lucide-react';
import { usePartyStore } from '@/lib/store';
import { getMe } from '@/lib/api-client';
import type { SceneId } from '@/lib/types';
import { DevicePreviewWrapper } from '@/components/ui/DevicePreviewWrapper';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { PlayParticipantBar } from '@/components/play/PlayParticipantBar';
import { PlayCostumeTab } from '@/components/play/PlayCostumeTab';
import { PlayGameTab } from '@/components/play/PlayGameTab';
import { PlayPhotoboothTab } from '@/components/play/PlayPhotoboothTab';
import { PlayGiftTab } from '@/components/play/PlayGiftTab';
import { PlayMemoryTab } from '@/components/play/PlayMemoryTab';

type PlayTabId = 'costume' | 'game' | 'photobooth' | 'gift' | 'memory';

function sceneToPlayTab(scene: SceneId): PlayTabId {
  if (scene === 'lobby') return 'costume';
  return scene;
}

const TABS: Array<{
  id: PlayTabId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'costume', label: 'แต่งตัว', icon: Crown },
  { id: 'game', label: 'เกม', icon: Gamepad2 },
  { id: 'photobooth', label: 'ถ่ายรูป', icon: Camera },
  { id: 'gift', label: 'ของขวัญ', icon: Gift },
  { id: 'memory', label: 'ความรู้สึก', icon: Heart },
];

function PlayPageInner() {
  const searchParams = useSearchParams();
  const {
    state,
    syncMode,
    realtimeTransport,
    storageWarning,
    dismissStorageWarning,
    ensurePlayerSession,
    addParticipant,
    updateCostume,
    submitCostumeVotes,
    addCustomWord,
    addPhoto,
    setPhotoOnTv,
    submitMemory,
  } = usePartyStore();

  const [activeParticipantId, setActiveParticipantId] = useState<string>(
    state.participants[0]?.id ?? 'arm'
  );
  const [followTvScene, setFollowTvScene] = useState(true);
  const [manualTab, setManualTab] = useState<PlayTabId>('costume');
  const appliedAsParamRef = React.useRef<string | null>(null);

  // Auto-select the signed-in participant once /api/me resolves
  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((data) => {
        if (cancelled) return;
        if (data.participant_id && state.participants.some((p) => p.id === data.participant_id)) {
          setActiveParticipantId(data.participant_id);
        }
      })
      .catch(() => {
        // Not signed in; keep current selection
      });
    return () => {
      cancelled = true;
    };
  }, [state.participants]);

  // Apply `?as=arm` only once per query param value so manual switching never snaps back
  const asParam = searchParams.get('as');
  useEffect(() => {
    if (
      asParam &&
      appliedAsParamRef.current !== asParam &&
      state.participants.some((p) => p.id === asParam)
    ) {
      appliedAsParamRef.current = asParam;
      setActiveParticipantId(asParam);
    }
  }, [asParam, state.participants]);

  // Keep valid participant selected even after Reset Mock Data or live hydration
  useEffect(() => {
    if (!state.participants.some((p) => p.id === activeParticipantId)) {
      setActiveParticipantId(state.participants[0]?.id ?? 'arm');
    }
  }, [state.participants, activeParticipantId]);

  // Issue/refresh scoped player bearer token when live backend is connected
  useEffect(() => {
    if (syncMode === 'live' && activeParticipantId) {
      void ensurePlayerSession(activeParticipantId);
    }
  }, [syncMode, activeParticipantId, ensurePlayerSession]);

  const activeTab: PlayTabId = followTvScene
    ? sceneToPlayTab(state.room.currentScene)
    : manualTab;

  const me =
    state.participants.find((p) => p.id === activeParticipantId) ??
    state.participants[0];

  if (!me) return null;

  return (
    <DevicePreviewWrapper routeLabel="/play (Mobile Companion)" defaultPreset="full">
      <div className="aurora-stage-bg min-h-screen flex flex-col">
        <div className="w-full max-w-2xl mx-auto flex-1 flex flex-col">
          {/* Top Frozen Aurora App Bar */}
          <header className="bg-aurora-sky/90 text-aurora-ink px-3 sm:px-4 py-2 flex items-center justify-between gap-2 border-b border-aurora-rim/20">
            <div className="flex items-center gap-2 min-w-0">
              <Link
                href="/"
                aria-label="กลับหน้า Launcher"
                className="tactile-btn min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-aurora-navy/85 border border-aurora-rim/25 hover:border-aurora-emerald/60 shrink-0"
              >
                <Home className="h-4 w-4 text-aurora-emerald" />
              </Link>
              <div className="min-w-0">
                <span className="font-display font-bold text-sm tracking-wide block truncate">
                  คืนแห่งความทรงจำ • /play
                </span>
                <div className="mt-0.5">
                  <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} compact />
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setFollowTvScene((v) => !v)}
              className={`tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-full px-3.5 text-xs font-extrabold shrink-0 border ${
                followTvScene
                  ? 'fairy-gold border-aurora-gold shadow-gold-glow'
                  : 'bg-aurora-navy/85 text-aurora-snow border-aurora-rim/25'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              {followTvScene ? 'ตามจอ TV' : 'เลือกเอง'}
            </button>
          </header>

          <PlayParticipantBar
            participants={state.participants}
            activeParticipantId={me.id}
            onSelect={setActiveParticipantId}
            onAddParticipant={(name) => {
              const added = addParticipant(name);
              setActiveParticipantId(added.id);
            }}
          />

          {storageWarning && (
            <div
              role="alert"
              className="mx-3 sm:mx-4 mt-3 rounded-xl bg-aurora-crimson-tint border border-aurora-crimson px-3.5 py-2.5 text-xs text-aurora-ink flex items-center justify-between gap-2"
            >
              <span>{storageWarning}</span>
              <button
                type="button"
                onClick={dismissStorageWarning}
                className="font-bold underline shrink-0 min-h-[36px] px-2 text-aurora-gold"
              >
                ปิด
              </button>
            </div>
          )}

          {/* Responsive Navigation Tabs (>= 48dp touch targets across Compact / Standard / Wide) */}
          <nav
            aria-label="เมนูผู้ร่วมงาน"
            className="grid grid-cols-5 gap-1 bg-aurora-sky/95 border-b border-aurora-rim/20 px-2 py-2 sticky top-0 z-20"
          >
            {TABS.map(({ id, label, icon: Icon }) => {
              const selected = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setFollowTvScene(false);
                    setManualTab(id);
                  }}
                  className={`min-h-[52px] flex flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold transition-colors border ${
                    selected
                      ? 'bg-aurora-crimson text-aurora-ink border-aurora-gold/55 shadow-crimson-seal'
                      : 'bg-aurora-slab/70 text-aurora-muted border-transparent hover:text-aurora-ink hover:border-aurora-rim/25'
                  }`}
                >
                  <Icon className={`h-4 w-4 ${selected ? 'text-aurora-gold' : ''}`} />
                  <span className="truncate max-w-full">{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Active Module Content */}
          <main className="p-3 sm:p-4 flex-1">
            {activeTab === 'costume' && (
              <PlayCostumeTab
                me={me}
                participants={state.participants}
                existingVotes={state.costumeVotes}
                costumeRevealed={state.room.costumeRevealed}
                onUpdateCostume={(name, photo) => updateCostume(me.id, name, photo)}
                onSubmitVotes={(ratings) => submitCostumeVotes(me.id, ratings)}
              />
            )}

            {activeTab === 'game' && (
              <PlayGameTab
                isGameSceneActive={state.room.currentScene === 'game'}
                activeGame={state.room.activeGame}
                customWords={state.room.customWords}
                onAddCustomWord={addCustomWord}
              />
            )}

            {activeTab === 'photobooth' && (
              <PlayPhotoboothTab
                me={me}
                onSavePhoto={(mode, imageUrl) =>
                  addPhoto({
                    uploaderId: me.id,
                    mode,
                    imageUrl,
                    showOnTv: false,
                  })
                }
                onSendPhotoToTv={(photoId) => setPhotoOnTv(photoId, true)}
              />
            )}

            {activeTab === 'gift' && (
              <PlayGiftTab
                me={me}
                giftPairs={state.giftPairs}
                participants={state.participants}
              />
            )}

            {activeTab === 'memory' && (
              <PlayMemoryTab
                me={me}
                photos={state.photos}
                myMemories={state.memories.filter((m) => m.authorId === me.id)}
                activeMemoryId={state.room.activeMemoryId}
                onSubmitMemory={(msg, photoUrl) => submitMemory(me.id, msg, photoUrl)}
              />
            )}
          </main>
        </div>
      </div>
    </DevicePreviewWrapper>
  );
}

export default function PlayPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-aurora-sky flex items-center justify-center font-display text-aurora-emerald">
          กำลังโหลดหน้าผู้ร่วมงาน...
        </div>
      }
    >
      <PlayPageInner />
    </Suspense>
  );
}
