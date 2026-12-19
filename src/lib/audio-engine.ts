import type { BgmSceneId, SfxKind } from '@/lib/types';

export interface UploadedBgmTrack {
  id: string;
  scene: BgmSceneId;
  name: string;
  objectUrl: string;
}

const SCENE_CHIME_PATTERNS: Record<BgmSceneId, number[]> = {
  // Warm festive pentatonic & holiday chime progressions (Hz)
  lobby: [523.25, 659.25, 783.99, 659.25, 587.33, 659.25, 523.25, 392.0],
  costume: [587.33, 739.99, 880.0, 739.99, 659.25, 783.99, 880.0, 1174.66],
  game: [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33],
  gift: [659.25, 659.25, 659.25, 659.25, 659.25, 659.25, 659.25, 783.99, 523.25, 587.33, 659.25],
  memory: [392.0, 493.88, 587.33, 659.25, 587.33, 493.88, 440.0, 392.0],
};

/**
 * Web Audio API + HTMLAudioElement engine supporting:
 * - Scene-based BGM slots (lobby, costume, game, gift, memory)
 * - Custom local .mp3/.ogg/.wav uploads via URL.createObjectURL
 * - Built-in gentle Christmas chime synth fallback when no track is uploaded
 * - Local /audio/fahh.mp3 auto-detect with rich synthesized "Fahh!" fallback
 * - Smooth Audio Ducking (fades BGM to 20% during major SFX, restores smoothly)
 */
class ChristmasAudioEngine {
  private ctx: AudioContext | null = null;
  private bgmMasterGain: GainNode | null = null;
  private sfxMasterGain: GainNode | null = null;
  private duckGain: GainNode | null = null;
  private htmlAudio: HTMLAudioElement | null = null;
  private htmlAudioSource: MediaElementAudioSourceNode | null = null;

  private bgmVolume = 0.65;
  private sfxVolume = 0.85;
  private loop = true;
  private activeScene: BgmSceneId = 'lobby';
  private isPlaying = false;
  private synthInterval: number | null = null;
  private synthStep = 0;
  private duckRestoreTimer: number | null = null;

  private tracksByScene: Record<BgmSceneId, UploadedBgmTrack[]> = {
    lobby: [],
    costume: [],
    game: [],
    gift: [],
    memory: [],
  };
  private activeTrackIdByScene: Partial<Record<BgmSceneId, string>> = {};
  private listeners = new Set<() => void>();

  public isUnlocked(): boolean {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    this.listeners.forEach((fn) => fn());
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;

      this.ctx = new AudioCtx();
      this.bgmMasterGain = this.ctx.createGain();
      this.duckGain = this.ctx.createGain();
      this.sfxMasterGain = this.ctx.createGain();

      this.bgmMasterGain.gain.value = this.bgmVolume;
      this.duckGain.gain.value = 1;
      this.sfxMasterGain.gain.value = this.sfxVolume;

      this.bgmMasterGain.connect(this.duckGain);
      this.duckGain.connect(this.ctx.destination);
      this.sfxMasterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  public async unlock(): Promise<boolean> {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }
    this.emit();
    return ctx.state === 'running';
  }

  public setVolumes(bgmVolume: number, sfxVolume: number) {
    this.bgmVolume = Math.max(0, Math.min(1, bgmVolume));
    this.sfxVolume = Math.max(0, Math.min(1, sfxVolume));
    const ctx = this.ctx;
    if (ctx && this.bgmMasterGain && this.sfxMasterGain) {
      const now = ctx.currentTime;
      this.bgmMasterGain.gain.setTargetAtTime(this.bgmVolume, now, 0.05);
      this.sfxMasterGain.gain.setTargetAtTime(this.sfxVolume, now, 0.05);
    }
    if (this.htmlAudio && !this.htmlAudioSource) {
      this.htmlAudio.volume = this.bgmVolume;
    }
  }

  public setLoop(loop: boolean) {
    this.loop = loop;
    if (this.htmlAudio) {
      this.htmlAudio.loop = loop;
    }
    this.emit();
  }

  public getTracks(scene: BgmSceneId): UploadedBgmTrack[] {
    return this.tracksByScene[scene];
  }

  public getActiveTrackId(scene: BgmSceneId): string | undefined {
    return this.activeTrackIdByScene[scene];
  }

  public uploadCustomTrack(scene: BgmSceneId, file: File): UploadedBgmTrack {
    const objectUrl = URL.createObjectURL(file);
    const track: UploadedBgmTrack = {
      id: `track-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      scene,
      name: file.name,
      objectUrl,
    };
    this.tracksByScene[scene] = [...this.tracksByScene[scene], track];
    this.activeTrackIdByScene[scene] = track.id;
    if (this.isPlaying && this.activeScene === scene) {
      void this.playBgmForScene(scene);
    }
    this.emit();
    return track;
  }

  public registerRemoteTrack(
    scene: BgmSceneId,
    track: { id: string; name: string; url: string }
  ): UploadedBgmTrack {
    const remote: UploadedBgmTrack = {
      id: track.id,
      scene,
      name: track.name,
      objectUrl: track.url,
    };
    this.tracksByScene[scene] = [
      ...this.tracksByScene[scene].filter((t) => t.id !== track.id),
      remote,
    ];
    this.activeTrackIdByScene[scene] = track.id;
    if (this.isPlaying && this.activeScene === scene) {
      void this.playBgmForScene(scene);
    }
    this.emit();
    return remote;
  }

  public selectTrack(scene: BgmSceneId, trackId: string | undefined) {
    this.activeTrackIdByScene[scene] = trackId;
    if (this.isPlaying && this.activeScene === scene) {
      void this.playBgmForScene(scene);
    }
    this.emit();
  }

  public removeTrack(scene: BgmSceneId, trackId: string) {
    const target = this.tracksByScene[scene].find((t) => t.id === trackId);
    if (target) {
      URL.revokeObjectURL(target.objectUrl);
    }
    this.tracksByScene[scene] = this.tracksByScene[scene].filter((t) => t.id !== trackId);
    if (this.activeTrackIdByScene[scene] === trackId) {
      this.activeTrackIdByScene[scene] = this.tracksByScene[scene][0]?.id;
      if (this.isPlaying && this.activeScene === scene) {
        void this.playBgmForScene(scene);
      }
    }
    this.emit();
  }

  private stopSynthLoop() {
    if (this.synthInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.synthInterval);
      this.synthInterval = null;
    }
  }

  private stopHtmlAudio() {
    if (this.htmlAudio) {
      this.htmlAudio.pause();
    }
  }

  public stopBgm() {
    this.isPlaying = false;
    this.stopSynthLoop();
    this.stopHtmlAudio();
    this.emit();
  }

  public async playBgmForScene(scene: BgmSceneId) {
    this.activeScene = scene;
    this.isPlaying = true;
    const unlocked = await this.unlock();
    if (!unlocked) {
      this.emit();
      return;
    }

    const activeTrackId = this.activeTrackIdByScene[scene];
    const customTrack = this.tracksByScene[scene].find((t) => t.id === activeTrackId);

    this.stopSynthLoop();

    if (customTrack) {
      const ctx = this.ensureContext();
      if (!this.htmlAudio) {
        this.htmlAudio = new Audio();
        this.htmlAudio.crossOrigin = 'anonymous';
        if (ctx && this.bgmMasterGain) {
          this.htmlAudioSource = ctx.createMediaElementSource(this.htmlAudio);
          this.htmlAudioSource.connect(this.bgmMasterGain);
        }
      }
      this.htmlAudio.src = customTrack.objectUrl;
      this.htmlAudio.loop = this.loop;
      try {
        await this.htmlAudio.play();
      } catch {
        // Autoplay restriction handled gracefully
      }
    } else {
      this.stopHtmlAudio();
      this.startSynthChimeLoop(scene);
    }

    this.emit();
  }

  private startSynthChimeLoop(scene: BgmSceneId) {
    if (typeof window === 'undefined') return;
    const notes = SCENE_CHIME_PATTERNS[scene];
    this.synthStep = 0;

    const playNote = () => {
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running' || !this.bgmMasterGain) return;
      const freq = notes[this.synthStep % notes.length];
      this.synthStep += 1;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const harmonic = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      harmonic.type = 'triangle';
      harmonic.frequency.setValueAtTime(freq * 2, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.11, now + 0.04);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);

      const harmGain = ctx.createGain();
      harmGain.gain.value = 0.035;

      osc.connect(env);
      harmonic.connect(harmGain);
      harmGain.connect(env);
      env.connect(this.bgmMasterGain);

      osc.start(now);
      harmonic.start(now);
      osc.stop(now + 0.78);
      harmonic.stop(now + 0.78);
    };

    playNote();
    const tempoMs = scene === 'game' ? 420 : scene === 'memory' ? 880 : 620;
    this.synthInterval = window.setInterval(playNote, tempoMs);
  }

  /**
   * Audio Ducking (SPEC.md §6):
   * Smoothly attenuate BGM down to 20% while a major SFX plays, then ramp back up.
   */
  public duckBgm(durationMs = 1100) {
    const ctx = this.ctx;
    if (!ctx || !this.duckGain) return;
    const now = ctx.currentTime;
    this.duckGain.gain.cancelScheduledValues(now);
    this.duckGain.gain.setTargetAtTime(0.2, now, 0.04);

    if (this.duckRestoreTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(this.duckRestoreTimer);
    }

    if (typeof window !== 'undefined') {
      this.duckRestoreTimer = window.setTimeout(() => {
        if (!this.ctx || !this.duckGain) return;
        this.duckGain.gain.setTargetAtTime(1.0, this.ctx.currentTime, 0.18);
      }, durationMs);
    }
  }

  public async playSfx(kind: SfxKind): Promise<void> {
    const unlocked = await this.unlock();
    if (!unlocked || !this.ctx || !this.sfxMasterGain) return;

    const majorSfx: SfxKind[] = ['fahh', 'shutter', 'countdown', 'fanfare'];
    if (majorSfx.includes(kind)) {
      this.duckBgm(kind === 'fanfare' || kind === 'fahh' ? 1400 : 750);
    }

    if (kind === 'fahh') {
      const playedFile = await this.tryPlayLocalFile('/audio/fahh.mp3');
      if (playedFile) return;
      this.playSynthFahh();
      return;
    }

    switch (kind) {
      case 'shutter':
        this.playSynthShutter();
        break;
      case 'countdown':
        this.playSynthCountdown();
        break;
      case 'wheelTick':
        this.playSynthWheelTick();
        break;
      case 'fanfare':
        this.playSynthFanfare();
        break;
    }
  }

  private async tryPlayLocalFile(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, { method: 'HEAD' });
      if (!res.ok) return false;
      const audio = new Audio(url);
      audio.volume = this.sfxVolume;
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  private playSynthFahh() {
    const ctx = this.ctx;
    const dest = this.sfxMasterGain;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    // Dramatic festive reveal brass/chime chord + "FAHH!" sweep
    const freqs = [293.66, 440.0, 587.33, 880.0];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f * 0.92, now);
      osc.frequency.exponentialRampToValueAtTime(f, now + 0.08);
      osc.frequency.exponentialRampToValueAtTime(f * 1.03, now + 0.95);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2800, now);
      filter.frequency.exponentialRampToValueAtTime(900, now + 1.05);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.18, now + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(now);
      osc.stop(now + 1.2);
    });
  }

  private playSynthShutter() {
    const ctx = this.ctx;
    const dest = this.sfxMasterGain;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    // Crisp camera shutter noise burst + mechanical click
    const bufferSize = Math.floor(ctx.sampleRate * 0.09);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.28));
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.6, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.09);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    noise.start(now);
  }

  private playSynthCountdown() {
    const ctx = this.ctx;
    const dest = this.sfxMasterGain;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  private playSynthWheelTick() {
    const ctx = this.ctx;
    const dest = this.sfxMasterGain;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1250, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  private playSynthFanfare() {
    const ctx = this.ctx;
    const dest = this.sfxMasterGain;
    if (!ctx || !dest) return;
    const now = ctx.currentTime;
    const arpeggio = [523.25, 659.25, 783.99, 1046.5];

    arpeggio.forEach((freq, i) => {
      const t = now + i * 0.11;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.26, t + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.72);
    });
  }
}

export const audioEngine = new ChristmasAudioEngine();
