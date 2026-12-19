import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(__dirname, '../../..');
const AudioController = require(path.join(ROOT, 'tv-client/dist/audio-controller.js'));
const playlistJson = require(path.join(ROOT, 'tv-client/dist/playlist.json'));

// ---------------- test doubles ----------------

function makeParam() {
  const p: any = {
    value: 1,
    events: [] as any[],
    cancelScheduledValues(t: number) {
      p.events.push({ kind: 'cancel', t });
    },
    setValueAtTime(v: number, t: number) {
      p.value = v;
      p.events.push({ kind: 'set', v, t });
    },
    linearRampToValueAtTime(v: number, t: number) {
      p.value = v;
      p.events.push({ kind: 'ramp', v, t });
    },
  };
  return p;
}

function makeGain() {
  const g: any = { gain: makeParam(), connect() {}, disconnect() {} };
  return g;
}

function makeFakeContext() {
  const ctx: any = {
    currentTime: 10,
    state: 'running',
    destination: {},
    createGain: () => makeGain(),
    createMediaElementSource: () => ({ connect() {}, disconnect() {} }),
  };
  return ctx;
}

class FakeAudio {
  src = '';
  preload = '';
  crossOrigin = '';
  loop = false;
  paused = true;
  playCalls = 0;
  pauseCalls = 0;
  loadCalls = 0;
  listeners: Record<string, Array<() => void>> = {};
  addEventListener(name: string, fn: () => void) {
    (this.listeners[name] ||= []).push(fn);
  }
  removeEventListener() {}
  play() {
    this.playCalls += 1;
    this.paused = false;
    return Promise.resolve();
  }
  pause() {
    this.pauseCalls += 1;
    this.paused = true;
  }
  load() {
    this.loadCalls += 1;
  }
  removeAttribute(attr: string) {
    if (attr === 'src') this.src = '';
  }
  emit(name: string) {
    (this.listeners[name] || []).forEach((fn) => fn());
  }
}

function makeHarness(overrides: Record<string, unknown> = {}) {
  const ctx = makeFakeContext();
  const out = makeGain();
  const duckGain = makeGain();
  const warnings: string[] = [];
  const changes: any[] = [];
  const audios: FakeAudio[] = [];
  const ctrl = AudioController.create({
    playlist: playlistJson,
    getContext: () => ctx,
    getOutputNode: () => out,
    getDuckGain: () => duckGain,
    resolveUrl: (u: string) => u,
    createAudio: () => {
      const a = new FakeAudio();
      audios.push(a);
      return a;
    },
    onWarning: (m: string) => warnings.push(m),
    onTrackChange: (info: any) => changes.push(info),
    ...overrides,
  });
  return { ctrl, ctx, out, duckGain, warnings, changes, audios };
}

// ---------------- playlist.json contract ----------------

describe('tv-client playlist.json (SPEC contract)', () => {
  it('has the exact 4 tracks in playlist order with required metadata', () => {
    expect(playlistJson.tracks).toHaveLength(4);
    expect(playlistJson.order).toEqual([
      'bgm_01_winter_morning_glow',
      'bgm_02_hearthside_bells_inst',
      'bgm_03_ribboned_midnight_inst',
      'bgm_04_frost_on_the_window_inst',
    ]);
    const titles = playlistJson.tracks.map((t: any) => t.title);
    expect(titles).toEqual([
      'Winter Morning Glow',
      'Hearthside Bells (Instrumental)',
      'Ribboned Midnight (Instrumental)',
      'Frost on the Window (Instrumental)',
    ]);
    for (const t of playlistJson.tracks) {
      expect(t.file).toMatch(/^\/audio\/bgm_0[1-4]_.*\.wav$/);
      expect(t.fallbacks).toEqual([t.file.replace(/\.wav$/, '.mp3'), t.file.replace(/\.wav$/, '.ogg')]);
      expect(typeof t.mood).toBe('string');
      expect(t.mood.length).toBeGreaterThan(0);
      expect(Array.isArray(t.sceneTags)).toBe(true);
      expect(t.sceneTags.length).toBeGreaterThan(0);
      expect(t.defaultVolume).toBeGreaterThanOrEqual(0.5);
      expect(t.defaultVolume).toBeLessThanOrEqual(1);
      expect(t.loopable).toBe(true);
      expect(playlistJson.order).toContain(t.id);
    }
  });

  it('keeps crossfade in 2.5–4.0s and ducking in the SPEC ranges', () => {
    expect(playlistJson.crossfadeMs).toBeGreaterThanOrEqual(2500);
    expect(playlistJson.crossfadeMs).toBeLessThanOrEqual(4000);
    expect(playlistJson.ducking.level).toBeGreaterThanOrEqual(0.2);
    expect(playlistJson.ducking.level).toBeLessThanOrEqual(0.3);
    expect(playlistJson.ducking.attackMs).toBeGreaterThanOrEqual(300);
    expect(playlistJson.ducking.attackMs).toBeLessThanOrEqual(500);
    expect(playlistJson.ducking.releaseMs).toBeGreaterThanOrEqual(800);
    expect(playlistJson.ducking.releaseMs).toBeLessThanOrEqual(1200);
  });

  it('maps every scene to a known track', () => {
    const ids = playlistJson.tracks.map((t: any) => t.id);
    for (const scene of ['lobby', 'costume_voting', 'costume_reveal', 'game', 'photobooth', 'gift', 'memory']) {
      expect(ids).toContain(playlistJson.sceneMap[scene]);
    }
  });
});

// ---------------- controller behavior ----------------

describe('audioController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('plays track 01 for lobby and preloads ONLY the next track (2 decks total)', async () => {
    const h = makeHarness();
    await h.ctrl.play();

    const state = h.ctrl.getState();
    expect(state.currentId).toBe('bgm_01_winter_morning_glow');
    expect(state.nextId).toBe('bgm_02_hearthside_bells_inst');
    expect(state.isPlaying).toBe(true);
    expect(state.deckCount).toBe(2);
    expect(h.audios).toHaveLength(2);

    const decks = h.ctrl._getDecks();
    expect(decks.a.el.src).toBe('/audio/bgm_01_winter_morning_glow.wav');
    expect(decks.b.el.src).toBe('/audio/bgm_02_hearthside_bells_inst.wav');
    expect(decks.a.gain.gain.value).toBeCloseTo(0.7, 5); // master 0.7 × (0.7 / 0.7)
    expect(decks.b.gain.gain.value).toBe(0);
    expect(h.changes.at(-1).title).toBe('Winter Morning Glow');
  });

  it('crossfades between tracks (2.5–4.0s) and repurposes the old deck for preload', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    const decks = h.ctrl._getDecks();
    h.ctx.currentTime = 20;

    await h.ctrl.switchByScene('memory');
    expect(h.ctrl.getState().currentId).toBe('bgm_04_frost_on_the_window_inst');
    expect(decks.b.el.src).toBe('/audio/bgm_04_frost_on_the_window_inst.wav');
    expect(decks.b.gain.gain.events.at(-1)).toMatchObject({ kind: 'ramp', v: 0.7 });
    const fadeRamp = decks.b.gain.gain.events.at(-1);
    expect(fadeRamp.t - 20).toBeCloseTo(3.2, 5); // crossfade 3200ms
    expect(decks.a.gain.gain.events.at(-1)).toMatchObject({ kind: 'ramp', v: 0 });
    expect(h.audios).toHaveLength(2);

    // After fade completes, old deck is released and preloads the wrapped next track (01).
    vi.advanceTimersByTime(3300);
    expect(decks.a.el.src).toBe('/audio/bgm_01_winter_morning_glow.wav');
    // Assert the observable media state instead of a test-double implementation detail.
    expect(decks.a.el.paused).toBe(true);
    expect(h.ctrl.getState().nextId).toBe('bgm_01_winter_morning_glow');
  });

  it('cycles next() in the order 01 → 02 → 03 → 04 → 01', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    const visited = [h.ctrl.getState().currentId];
    for (let i = 0; i < 4; i++) {
      await h.ctrl.next();
      visited.push(h.ctrl.getState().currentId);
    }
    expect(visited).toEqual([
      'bgm_01_winter_morning_glow',
      'bgm_02_hearthside_bells_inst',
      'bgm_03_ribboned_midnight_inst',
      'bgm_04_frost_on_the_window_inst',
      'bgm_01_winter_morning_glow',
    ]);
    expect(h.audios).toHaveLength(2);
  });

  it('switches costume track on reveal state', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    await h.ctrl.switchByScene('costume', { costumeRevealed: false });
    expect(h.ctrl.getState().currentId).toBe('bgm_02_hearthside_bells_inst');
    await h.ctrl.switchByScene('costume', { costumeRevealed: true });
    expect(h.ctrl.getState().currentId).toBe('bgm_03_ribboned_midnight_inst');
  });

  it('auto-advances on ended (seamless loop)', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    const decks = h.ctrl._getDecks();
    decks.a.el.emit('ended');
    await Promise.resolve();
    await Promise.resolve();
    expect(h.ctrl.getState().currentId).toBe('bgm_02_hearthside_bells_inst');
  });

  it('triggerDuck lowers to 0.25 in 400ms then restores over 1000ms after hold', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    h.ctx.currentTime = 30;

    h.ctrl.triggerDuck(2000);
    const duckEvents = h.duckGain.gain.events;
    const attack = duckEvents.find((e: any) => e.kind === 'ramp' && e.v === 0.25);
    expect(attack).toBeTruthy();
    expect(attack.t - 30).toBeCloseTo(0.4, 5); // 400ms attack
    expect(h.ctrl.getState().isDucked).toBe(true);

    vi.advanceTimersByTime(1999);
    expect(h.ctrl.getState().isDucked).toBe(true);

    h.ctx.currentTime = 32;
    vi.advanceTimersByTime(2);
    const restore = h.duckGain.gain.events.at(-1);
    expect(restore).toMatchObject({ kind: 'ramp', v: 1 });
    expect(restore.t - 32).toBeCloseTo(1.0, 5); // 1000ms release
  });

  it('clamps out-of-range duck values to SPEC limits', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    h.ctrl.triggerDuck(1000, { level: 0.9, attackMs: 5000, releaseMs: 10 });
    const events = h.duckGain.gain.events;
    expect(events.find((e: any) => e.kind === 'ramp' && e.v === 0.3)).toBeTruthy();
  });

  it('holds ducking while a game is active, then releases', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    h.ctrl.setSustainedDuck(true);
    expect(h.ctrl.getState().sustainedDuck).toBe(true);
    expect(h.ctrl.getState().isDucked).toBe(true);

    // A short timed duck does not release the sustained duck.
    h.ctrl.triggerDuck(500);
    vi.advanceTimersByTime(2000);
    expect(h.ctrl.getState().isDucked).toBe(true);

    h.ctx.currentTime = 40;
    h.ctrl.setSustainedDuck(false);
    expect(h.ctrl.getState().isDucked).toBe(false);
    expect(h.duckGain.gain.events.at(-1)).toMatchObject({ kind: 'ramp', v: 1 });
  });

  it('setMasterVolume scales the active deck gain', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    h.ctrl.setMasterVolume(0.5);
    expect(h.ctrl.getState().masterVolume).toBe(0.5);
    const decks = h.ctrl._getDecks();
    expect(decks.a.gain.gain.value).toBeCloseTo(0.5, 5);
  });

  it('falls back .wav → .mp3 → .ogg, then warns once and does not crash', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    const decks = h.ctrl._getDecks();
    const el = decks.a.el;

    el.emit('error');
    expect(el.src).toBe('/audio/bgm_01_winter_morning_glow.mp3');
    el.emit('error');
    expect(el.src).toBe('/audio/bgm_01_winter_morning_glow.ogg');
    el.emit('error');
    expect(h.warnings).toHaveLength(1);
    expect(h.warnings[0]).toContain('Winter Morning Glow');
    expect(h.ctrl.getState().currentId).toBe('bgm_01_winter_morning_glow');

    // Extra error events do not spam warnings or throw.
    el.emit('error');
    expect(h.warnings).toHaveLength(1);
  });

  it('pause() fades both decks down and keeps the current track for resume', async () => {
    const h = makeHarness();
    await h.ctrl.play();
    h.ctrl.pause();
    expect(h.ctrl.getState().isPlaying).toBe(false);
    expect(h.audios.every((a) => a.paused)).toBe(true);
    expect(h.ctrl.getState().currentId).toBe('bgm_01_winter_morning_glow');

    await h.ctrl.play();
    expect(h.ctrl.getState().isPlaying).toBe(true);
    expect(h.audios[0].paused).toBe(false);
  });

  it('loads playlist.json via loader and falls back to built-in playlist on failure', async () => {
    const h1 = makeHarness({ playlist: undefined, loadPlaylist: async () => playlistJson });
    await h1.ctrl.play();
    expect(h1.ctrl.getState().playlistLoaded).toBe(true);
    expect(h1.ctrl.getState().order).toHaveLength(4);

    const h2 = makeHarness({
      playlist: undefined,
      loadPlaylist: async () => {
        throw new Error('offline');
      },
    });
    await h2.ctrl.play();
    expect(h2.ctrl.getState().playlistLoaded).toBe(true);
    expect(h2.ctrl.getState().currentId).toBe('bgm_01_winter_morning_glow');
    expect(h2.warnings.some((w) => w.includes('playlist.json'))).toBe(true);
  });
});
