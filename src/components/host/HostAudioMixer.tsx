'use client';

import React, { useEffect, useState } from 'react';
import {
  Activity,
  Music,
  Pause,
  Play,
  Repeat,
  Trash2,
  Upload,
  Volume2,
  Zap,
} from 'lucide-react';
import type { BgmSceneId, SfxKind } from '@/lib/types';
import { audioEngine, type UploadedBgmTrack } from '@/lib/audio-engine';

interface HostAudioMixerProps {
  roomCode: string;
  backendUrl: string;
  bgmVolume: number;
  sfxVolume: number;
  bgmEnabled: boolean;
  bgmLoop: boolean;
  hostAudioOutputsBgm: boolean;
  onSetVolumes: (bgm: number, sfx: number) => void;
  onSetBgmPlayback: (enabled: boolean, loop?: boolean) => void;
  onSetHostAudioMode: (hostOutputsBgm: boolean) => void;
  onTriggerAudioCue: (kind: SfxKind) => void;
}

const BGM_SLOTS: Array<{ id: BgmSceneId; label: string }> = [
  { id: 'lobby', label: 'Lobby' },
  { id: 'costume', label: 'Costume' },
  { id: 'game', label: 'Game' },
  { id: 'gift', label: 'Gift' },
  { id: 'memory', label: 'Memory' },
];

export function HostAudioMixer({
  roomCode,
  backendUrl,
  bgmVolume,
  sfxVolume,
  bgmEnabled,
  bgmLoop,
  hostAudioOutputsBgm,
  onSetVolumes,
  onSetBgmPlayback,
  onSetHostAudioMode,
  onTriggerAudioCue,
}: HostAudioMixerProps) {
  const [selectedSlot, setSelectedSlot] = useState<BgmSceneId>('lobby');
  const [duckingActive, setDuckingActive] = useState(false);
  const [, setTick] = useState(0);

  useEffect(() => {
    audioEngine.setVolumes(bgmVolume, sfxVolume);
    audioEngine.setLoop(bgmLoop);
  }, [bgmVolume, sfxVolume, bgmLoop]);

  useEffect(() => {
    if (!bgmEnabled || !hostAudioOutputsBgm) {
      audioEngine.stopBgm();
    }
  }, [bgmEnabled, hostAudioOutputsBgm]);

  useEffect(() => {
    return audioEngine.subscribe(() => setTick((t) => t + 1));
  }, []);

  const tracks: UploadedBgmTrack[] = audioEngine.getTracks(selectedSlot);
  const activeTrackId = audioEngine.getActiveTrackId(selectedSlot);

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const token = window.sessionStorage.getItem(
        `cmn26_token_${roomCode.toUpperCase()}_host`
      );
      const fd = new FormData();
      fd.append('file', file);
      fd.append('title', file.name);
      fd.append('track_type', 'bgm');
      fd.append('scene', selectedSlot);
      const res = await fetch(
        `${backendUrl.replace(/\/+$/, '')}/api/rooms/${encodeURIComponent(
          roomCode.toUpperCase()
        )}/audio/tracks`,
        {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: fd,
        }
      );
      if (!res.ok) throw new Error(`upload failed: ${res.status}`);
      const data = (await res.json()) as { track_id: string; title: string; file_url: string };
      audioEngine.registerRemoteTrack(selectedSlot, {
        id: data.track_id,
        name: data.title || file.name,
        url: `${backendUrl.replace(/\/+$/, '')}${data.file_url}`,
      });
      onSetHostAudioMode(true);
    } catch (err) {
      // Fallback to local-only upload if backend rejects.
      audioEngine.uploadCustomTrack(selectedSlot, file);
      onSetHostAudioMode(true);
    }
    e.target.value = '';
  };

  const handleTogglePlay = async () => {
    const next = !bgmEnabled;
    onSetBgmPlayback(next, bgmLoop);
    if (next && hostAudioOutputsBgm) {
      await audioEngine.playBgmForScene(selectedSlot);
    } else if (!next) {
      audioEngine.stopBgm();
    }
  };

  const handleSwitchOutputOwner = async (toHost: boolean) => {
    onSetHostAudioMode(toHost);
    if (toHost && bgmEnabled) {
      await audioEngine.playBgmForScene(selectedSlot);
    } else if (!toHost) {
      audioEngine.stopBgm();
    }
  };

  const handleFireSfx = (kind: SfxKind) => {
    setDuckingActive(true);
    window.setTimeout(() => setDuckingActive(false), 1200);
    if (hostAudioOutputsBgm) {
      void audioEngine.playSfx(kind);
    } else {
      onTriggerAudioCue(kind);
    }
  };

  return (
    <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-aurora-rim/20 pb-3.5">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
            STUDIO AUDIO CONSOLE
          </p>
          <h2 className="font-display text-lg font-extrabold text-aurora-ink flex items-center gap-1.5">
            <Music className="h-5 w-5 text-aurora-gold" />
            Audio Mixer &amp; Ducking
          </h2>
        </div>

        {/* Ducking Status Monitor */}
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider border ${
            duckingActive
              ? 'bg-aurora-crimson text-aurora-gold border-aurora-gold animate-pulse'
              : 'bg-aurora-sky/85 text-aurora-snow border-aurora-rim/25'
          }`}
        >
          <Activity className="h-3 w-3" />
          {duckingActive ? 'DUCKING 20% ACTIVE' : 'DUCKING READY (20%)'}
        </span>
      </div>

      {/* Single Audio Owner Toggle (tv vs host) + Playback Controls */}
      <div className="space-y-2">
        <p className="text-[11px] font-bold uppercase tracking-wider text-aurora-muted">
          audio_owner (กันเสียงซ้อนระหว่าง TV และ Host)
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => void handleSwitchOutputOwner(false)}
            className={`tactile-btn min-h-[48px] rounded-xl px-3 text-xs font-extrabold border transition-colors ${
              !hostAudioOutputsBgm
                ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                : 'bg-aurora-sky/80 text-aurora-muted border-aurora-outline'
            }`}
          >
            📺 TV Stage (tv)
          </button>
          <button
            type="button"
            onClick={() => void handleSwitchOutputOwner(true)}
            className={`tactile-btn min-h-[48px] rounded-xl px-3 text-xs font-extrabold border transition-colors ${
              hostAudioOutputsBgm
                ? 'fairy-gold border-aurora-gold shadow-gold-glow'
                : 'bg-aurora-sky/80 text-aurora-muted border-aurora-outline'
            }`}
          >
            🔊 Host Deck (host)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void handleTogglePlay()}
            className={`tactile-btn flex-1 min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 text-xs font-extrabold transition-colors ${
              bgmEnabled
                ? 'bg-aurora-crimson text-aurora-ink border border-aurora-gold/45'
                : 'aurora-emerald-btn'
            }`}
          >
            {bgmEnabled ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            {bgmEnabled ? 'หยุด BGM' : 'เล่น BGM'}
          </button>

          <button
            type="button"
            onClick={() => onSetBgmPlayback(bgmEnabled, !bgmLoop)}
            className={`tactile-btn min-h-[48px] inline-flex items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold border ${
              bgmLoop
                ? 'bg-aurora-gold-wash border-aurora-gold text-aurora-gold'
                : 'bg-aurora-sky/80 border-aurora-outline text-aurora-muted'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            Loop {bgmLoop ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Independent BGM & SFX Volume Sliders */}
      <div className="grid grid-cols-1 gap-3">
        <div className="rounded-2xl bg-aurora-sky/85 p-3.5 border border-aurora-rim/20">
          <div className="flex items-center justify-between text-xs font-bold text-aurora-emerald mb-2">
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5" />
              BGM Volume
            </span>
            <span className="tabular-nums text-aurora-ink">
              {duckingActive
                ? `${Math.round(bgmVolume * 20)}% (Ducked)`
                : `${Math.round(bgmVolume * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={bgmVolume}
            aria-label="BGM Volume"
            onChange={(e) => onSetVolumes(Number(e.target.value), sfxVolume)}
            className="w-full accent-aurora-emerald"
          />
        </div>

        <div className="rounded-2xl bg-aurora-sky/85 p-3.5 border border-aurora-rim/20">
          <div className="flex items-center justify-between text-xs font-bold text-aurora-gold mb-2">
            <span className="inline-flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5" />
              SFX Volume (Auto-Ducks BGM to 20%)
            </span>
            <span className="tabular-nums text-aurora-ink">
              {Math.round(sfxVolume * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={sfxVolume}
            aria-label="SFX Volume"
            onChange={(e) => onSetVolumes(bgmVolume, Number(e.target.value))}
            className="w-full accent-aurora-gold"
          />
        </div>
      </div>

      {/* Scene Playlist Slots + Custom Local Upload */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {BGM_SLOTS.map((slot) => (
            <button
              key={slot.id}
              type="button"
              onClick={() => {
                setSelectedSlot(slot.id);
                if (bgmEnabled && hostAudioOutputsBgm) {
                  void audioEngine.playBgmForScene(slot.id);
                }
              }}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors ${
                selectedSlot === slot.id
                  ? 'bg-aurora-emerald text-aurora-sky'
                  : 'bg-aurora-navy text-aurora-snow hover:bg-aurora-outline'
              }`}
            >
              {slot.label}
            </button>
          ))}
        </div>

        <label className="tactile-btn w-full min-h-[44px] cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-xl bg-aurora-gold-wash hover:bg-aurora-gold/25 text-aurora-gold border border-aurora-gold/45 px-3 text-xs font-bold">
          <Upload className="h-3.5 w-3.5" />
          อัปโหลดเพลง .mp3 / .ogg / .wav สำหรับฉาก {selectedSlot}
          <input
            type="file"
            accept=".mp3,.ogg,.wav,audio/*"
            onChange={handleUpload}
            className="hidden"
          />
        </label>

        <div className="rounded-2xl bg-aurora-sky/85 p-3 border border-aurora-rim/20 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <button
              type="button"
              onClick={() => audioEngine.selectTrack(selectedSlot, undefined)}
              className={`font-semibold text-left ${
                !activeTrackId ? 'text-aurora-emerald underline' : 'text-aurora-muted'
              }`}
            >
              ❄️ Built-in Aurora Chime Synth ({selectedSlot})
            </button>
            {!activeTrackId && (
              <span className="text-[11px] font-bold text-aurora-emerald">กำลังเลือก</span>
            )}
          </div>

          {tracks.map((track) => (
            <div
              key={track.id}
              className="flex items-center justify-between text-xs pt-1.5 border-t border-aurora-outline/60"
            >
              <button
                type="button"
                onClick={() => audioEngine.selectTrack(selectedSlot, track.id)}
                className={`truncate font-semibold text-left ${
                  activeTrackId === track.id
                    ? 'text-aurora-gold underline'
                    : 'text-aurora-snow'
                }`}
              >
                🎵 {track.name}
              </button>
              <button
                type="button"
                aria-label={`ลบเพลง ${track.name}`}
                onClick={() => audioEngine.removeTrack(selectedSlot, track.id)}
                className="text-aurora-muted hover:text-aurora-crimson ml-2"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Live SFX Trigger Pad */}
      <div className="space-y-2 pt-1">
        <p className="text-xs font-bold text-aurora-muted">Live SFX Trigger Pad:</p>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['fahh', '🎺 Fahh! (Gift)'],
              ['fanfare', '🎉 Fanfare'],
              ['shutter', '📸 Shutter'],
              ['countdown', '⏱️ Beep'],
            ] as const
          ).map(([kind, label]) => (
            <button
              key={kind}
              type="button"
              onClick={() => handleFireSfx(kind)}
              className="tactile-btn min-h-[44px] rounded-xl bg-aurora-crimson-tint hover:bg-aurora-crimson text-aurora-ink border border-aurora-crimson/60 hover:border-aurora-gold/60 px-3 text-xs font-bold transition-colors"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
