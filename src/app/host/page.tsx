'use client';

import React from 'react';
import Link from 'next/link';
import {
  ExternalLink,
  Home,
  Lock,
  Radio,
  RotateCcw,
  Sliders,
  Tv,
  Users,
} from 'lucide-react';
import { usePartyStore } from '@/lib/store';
import { DevicePreviewWrapper } from '@/components/ui/DevicePreviewWrapper';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { HostPinLock } from '@/components/host/HostPinLock';
import { HostSceneControls } from '@/components/host/HostSceneControls';
import { HostAudioMixer } from '@/components/host/HostAudioMixer';

export default function HostPage() {
  const {
    state,
    hydrated,
    syncMode,
    realtimeTransport,
    backendUrl,
    roomCode,
    hostAuthenticated,
    authenticateHostPin,
    lockHostSession,
    storageWarning,
    dismissStorageWarning,
    setVolumes,
    setBgmPlayback,
    setHostAudioMode,
    triggerAudioCue,
    resetMockData,
  } = usePartyStore();

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-aurora-sky flex items-center justify-center font-display text-aurora-emerald">
        กำลังตรวจสอบสิทธิ์ Host...
      </div>
    );
  }

  // Enforce Host PIN Lock Gate (HostPinLock parity)
  if (!hostAuthenticated) {
    return (
      <HostPinLock
        roomCode={roomCode}
        syncMode={syncMode}
        realtimeTransport={realtimeTransport}
        onVerifyPin={authenticateHostPin}
      />
    );
  }

  return (
    <DevicePreviewWrapper routeLabel="/host (Director Console)" defaultPreset="full">
      <div className="aurora-stage-bg min-h-screen text-aurora-ink">
        {/* Frozen Aurora Broadcast Director Masthead */}
        <header className="aurora-masthead text-aurora-ink px-4 sm:px-5 py-4">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/"
                className="tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy/90 hover:bg-aurora-navy border border-aurora-rim/25 px-3.5 text-xs font-bold text-aurora-snow"
              >
                <Home className="h-4 w-4 text-aurora-emerald" />
                Launcher
              </Link>
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
                  BROADCAST DIRECTOR CONSOLE • ROOM {roomCode}
                </p>
                <h1 className="font-display text-xl font-extrabold flex items-center gap-2 leading-tight aurora-title-glow">
                  <Sliders className="h-5 w-5 text-aurora-gold" />
                  Host Control • คืนแห่งความทรงจำ 2026
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} />

              <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-sky/90 border border-aurora-gold/45 px-3 py-1.5 text-xs font-bold">
                <Radio className="h-3.5 w-3.5 text-aurora-emerald animate-pulse" />
                ON AIR: <span className="uppercase text-aurora-gold">{state.room.currentScene}</span>
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-sky/90 border border-aurora-rim/20 px-3 py-1.5 text-xs font-bold text-aurora-snow">
                <Users className="h-3.5 w-3.5 text-aurora-emerald" />
                {state.participants.length} คน
              </span>

              <Link
                href="/tv"
                target="_blank"
                className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl fairy-gold px-3.5 text-xs font-extrabold shadow-gold-glow"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                เปิดจอ /tv
              </Link>

              {syncMode === 'live' && (
                <a
                  href={`${backendUrl}/tv-stage`}
                  target="_blank"
                  rel="noreferrer"
                  className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl aurora-emerald-btn px-3.5 text-xs font-extrabold"
                >
                  <Tv className="h-3.5 w-3.5" />
                  TCL TV Stage
                </a>
              )}

              <button
                type="button"
                onClick={lockHostSession}
                className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-aurora-navy border border-aurora-rim/25 hover:border-aurora-gold px-3 text-xs font-bold text-aurora-snow"
                title="ล็อกคอนโซลกลับไปหน้า PIN"
              >
                <Lock className="h-3.5 w-3.5 text-aurora-gold" />
                ล็อก PIN
              </button>

              {syncMode === 'local' && (
                <button
                  type="button"
                  onClick={resetMockData}
                  className="tactile-btn min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-aurora-crimson-tint hover:bg-aurora-crimson border border-aurora-crimson/60 px-3 text-xs font-bold text-aurora-ink"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto p-4 sm:p-5 space-y-5" data-enter="">
          {storageWarning && (
            <div
              role="alert"
              className="rounded-2xl bg-aurora-crimson-tint border border-aurora-crimson px-4 py-2.5 text-xs text-aurora-ink flex items-center justify-between gap-2"
            >
              <span>{storageWarning}</span>
              <button
                type="button"
                onClick={dismissStorageWarning}
                className="font-bold underline shrink-0 text-aurora-gold"
              >
                ปิด
              </button>
            </div>
          )}

          {/* 2-Column Broadcast Command Deck: Left = Scene Director, Right = Persistent Audio Mixer */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
            <div className="xl:col-span-8">
              <HostSceneControls />
            </div>
            <div className="xl:col-span-4 xl:sticky xl:top-5">
              <HostAudioMixer
                roomCode={roomCode}
                backendUrl={backendUrl}
                bgmVolume={state.room.bgmVolume}
                sfxVolume={state.room.sfxVolume}
                bgmEnabled={state.room.bgmEnabled}
                bgmLoop={state.room.bgmLoop}
                hostAudioOutputsBgm={state.room.hostAudioOutputsBgm}
                onSetVolumes={setVolumes}
                onSetBgmPlayback={setBgmPlayback}
                onSetHostAudioMode={setHostAudioMode}
                onTriggerAudioCue={triggerAudioCue}
              />
            </div>
          </div>
        </main>
      </div>
    </DevicePreviewWrapper>
  );
}
