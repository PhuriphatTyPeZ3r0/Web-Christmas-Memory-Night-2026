'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AnimatePresence, motion } from 'framer-motion';
import { Home, Radio, Volume2, VolumeX } from 'lucide-react';
import { usePartyStore } from '@/lib/store';
import { audioEngine } from '@/lib/audio-engine';
import type { BgmSceneId, SceneId } from '@/lib/types';
import { SnowfallAmbient } from '@/components/ui/SnowfallAmbient';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { TvLobbyScene } from '@/components/tv/TvLobbyScene';
import { TvCostumeScene } from '@/components/tv/TvCostumeScene';
import { TvGameScene } from '@/components/tv/TvGameScene';
import { TvPhotoboothScene } from '@/components/tv/TvPhotoboothScene';
import { TvGiftScene } from '@/components/tv/TvGiftScene';
import { TvMemoryScene } from '@/components/tv/TvMemoryScene';

const SCENE_LABELS: Record<SceneId, string> = {
  lobby: '01 • LOBBY ต้อนรับ',
  costume: '02 • ประกวดแต่งตัว',
  game: '03 • เกมปาร์ตี้',
  photobooth: '04 • โฟโต้บูธ 2026',
  gift: '05 • จับฉลากของขวัญ',
  memory: '06 • MEMORY WALL',
};

function toBgmScene(scene: SceneId): BgmSceneId {
  return scene === 'photobooth' ? 'lobby' : scene;
}

export default function TvStagePage() {
  const { state, syncMode, realtimeTransport, finishPenaltyWheelSpin } = usePartyStore();
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [tvMuted, setTvMuted] = useState(false);
  const [playUrl, setPlayUrl] = useState('http://localhost:3000/play');
  const lastCueNonceRef = useRef<number>(0);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setPlayUrl(`${window.location.origin}/play`);
    }
  }, []);

  useEffect(() => {
    audioEngine.setVolumes(
      tvMuted ? 0 : state.room.bgmVolume,
      tvMuted ? 0 : state.room.sfxVolume
    );
    audioEngine.setLoop(state.room.bgmLoop);
  }, [state.room.bgmVolume, state.room.sfxVolume, state.room.bgmLoop, tvMuted]);

  useEffect(() => {
    if (!audioUnlocked || tvMuted) {
      audioEngine.stopBgm();
      return;
    }
    if (state.room.bgmEnabled && !state.room.hostAudioOutputsBgm) {
      void audioEngine.playBgmForScene(toBgmScene(state.room.currentScene));
    } else {
      audioEngine.stopBgm();
    }
  }, [
    state.room.bgmEnabled,
    state.room.hostAudioOutputsBgm,
    state.room.currentScene,
    audioUnlocked,
    tvMuted,
  ]);

  useEffect(() => {
    const cue = state.lastAudioCue;
    if (!cue) {
      lastCueNonceRef.current = 0;
      return;
    }
    if (cue.nonce === lastCueNonceRef.current) return;
    lastCueNonceRef.current = cue.nonce;
    if (audioUnlocked && !tvMuted) {
      void audioEngine.playSfx(cue.kind);
    }
  }, [state.lastAudioCue, audioUnlocked, tvMuted]);

  const handleAudioButton = async () => {
    if (!audioUnlocked) {
      const ok = await audioEngine.unlock();
      setAudioUnlocked(ok);
      if (ok && state.room.bgmEnabled && !state.room.hostAudioOutputsBgm) {
        void audioEngine.playBgmForScene(toBgmScene(state.room.currentScene));
      }
      return;
    }
    setTvMuted((m) => !m);
  };

  return (
    <main
      onClick={() => {
        if (!audioUnlocked) {
          void handleAudioButton();
        }
      }}
      className="aurora-stage-bg-full relative min-h-screen w-full text-aurora-ink overflow-hidden flex flex-col"
    >
      <SnowfallAmbient snowflakeCount={28} />

      {/* Broadcast Stage Top Chrome (Zero live blur on /tv) */}
      <header className="relative z-10 px-6 lg:px-12 pt-6 pb-2 flex flex-wrap items-center justify-between gap-4 max-w-[1600px] w-full mx-auto">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/"
            className="tactile-btn inline-flex items-center gap-1.5 rounded-full ice-slab-tv hover:border-aurora-emerald px-3.5 py-1.5 text-xs font-bold text-aurora-snow"
            title="กลับหน้า Launcher"
          >
            <Home className="h-3.5 w-3.5 text-aurora-emerald" />
            Launcher
          </Link>

          <div className="inline-flex items-center gap-2 rounded-full ice-slab-tv text-aurora-ink px-4 py-1.5 text-xs font-bold tracking-wider border-aurora-emerald/45">
            <Radio className="h-3.5 w-3.5 text-aurora-emerald animate-pulse" />
            <span>{SCENE_LABELS[state.room.currentScene]}</span>
          </div>

          <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} compact />
        </div>

        <div className="flex items-center gap-2.5">
          <span className="hidden md:inline-block text-xs font-semibold tracking-widest uppercase text-aurora-snow/80">
            คืนแห่งความทรงจำ • 25 DEC 2026
          </span>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              void handleAudioButton();
            }}
            className={`tactile-btn inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold border ${
              !audioUnlocked
                ? 'fairy-gold border-aurora-gold animate-pulse'
                : tvMuted
                  ? 'bg-aurora-crimson-tint text-aurora-gold border-aurora-crimson'
                  : 'ice-slab-tv text-aurora-emerald border-aurora-emerald/50'
            }`}
          >
            {!audioUnlocked ? (
              <>
                <VolumeX className="h-4 w-4" />
                แตะเพื่อเปิดเสียง TV
              </>
            ) : tvMuted ? (
              <>
                <VolumeX className="h-4 w-4" />
                ปิดเสียง TV อยู่ (แตะเพื่อเปิด)
              </>
            ) : (
              <>
                <Volume2 className="h-4 w-4" />
                เสียง TV พร้อมทำงาน
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main 16:9 Broadcast Stage Content */}
      <section className="relative z-10 flex-1 px-6 lg:px-12 py-4 flex flex-col justify-center max-w-[1600px] w-full mx-auto">
        <AnimatePresence mode="wait">
          <motion.div
            key={state.room.currentScene}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.32, ease: [0.2, 0, 0, 1] }}
            className="w-full h-full flex flex-col justify-center"
          >
            {state.room.currentScene === 'lobby' && (
              <TvLobbyScene participants={state.participants} playUrl={playUrl} />
            )}
            {state.room.currentScene === 'costume' && (
              <TvCostumeScene
                participants={state.participants}
                votes={state.costumeVotes}
                revealed={state.room.costumeRevealed}
              />
            )}
            {state.room.currentScene === 'game' && (
              <TvGameScene
                room={state.room}
                participants={state.participants}
                onFinishWheelSpin={finishPenaltyWheelSpin}
              />
            )}
            {state.room.currentScene === 'photobooth' && (
              <TvPhotoboothScene
                photos={state.photos}
                participants={state.participants}
                spotlightPhotoId={state.room.spotlightPhotoId}
              />
            )}
            {state.room.currentScene === 'gift' && (
              <TvGiftScene
                giftPairs={state.giftPairs}
                participants={state.participants}
                activeGiftIndex={state.room.activeGiftIndex}
                giftSpinNonce={state.room.giftSpinNonce}
              />
            )}
            {state.room.currentScene === 'memory' && (
              <TvMemoryScene
                memories={state.memories}
                participants={state.participants}
                photos={state.photos}
                activeMemoryId={state.room.activeMemoryId}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </section>
    </main>
  );
}
