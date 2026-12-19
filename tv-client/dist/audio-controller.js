/* ==========================================================================
   คืนแห่งความทรงจำ 2026 — TV BGM Playlist Controller (audioController)
   Target: TCL 40S5K_N (1 GB RAM). Uses ONLY 2 HTMLAudioElement decks:
     - the deck currently playing + the deck preloading the next track.
   Features:
     - playlist.json loader (with built-in fallback matching playlist.json)
     - Seamless playlist order 01 -> 02 -> 03 -> 04 -> 01
     - Crossfade 2.5–4.0s (default 3.2s, from playlist.crossfadeMs)
     - Scene-based track switching via playlist.sceneMap
     - Auto ducking: duck to 0.20–0.30 (attack 300–500ms), restore (800–1200ms)
     - Missing audio file → tries .mp3 / .ogg fallbacks, then warns once and
       keeps the state machine running without errors.
   Works in the browser (window.XmasAudioController) and in Node tests
   (module.exports = { create, DEFAULT_PLAYLIST, ... }).
   ========================================================================== */

(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.XmasAudioController = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var CROSSFADE_MIN_MS = 2500;
  var CROSSFADE_MAX_MS = 4000;
  var CROSSFADE_DEFAULT_MS = 3200;
  var TRACK_GAIN_BASELINE = 0.7;

  var DEFAULT_PLAYLIST = {
    version: 1,
    name: 'คืนแห่งความทรงจำ 2026 — TV BGM Playlist',
    crossfadeMs: CROSSFADE_DEFAULT_MS,
    ducking: { level: 0.25, attackMs: 400, releaseMs: 1000, minLevel: 0.2, maxLevel: 0.3 },
    order: [
      'bgm_01_winter_morning_glow',
      'bgm_02_hearthside_bells_inst',
      'bgm_03_ribboned_midnight_inst',
      'bgm_04_frost_on_the_window_inst',
    ],
    sceneMap: {
      lobby: 'bgm_01_winter_morning_glow',
      costume_voting: 'bgm_02_hearthside_bells_inst',
      costume_reveal: 'bgm_03_ribboned_midnight_inst',
      game: 'bgm_02_hearthside_bells_inst',
      photobooth: 'bgm_02_hearthside_bells_inst',
      gift: 'bgm_03_ribboned_midnight_inst',
      memory: 'bgm_04_frost_on_the_window_inst',
      closing: 'bgm_03_ribboned_midnight_inst',
    },
    tracks: [
      { id: 'bgm_01_winter_morning_glow', title: 'Winter Morning Glow', file: '/audio/bgm_01_winter_morning_glow.wav', fallbacks: ['/audio/bgm_01_winter_morning_glow.mp3', '/audio/bgm_01_winter_morning_glow.ogg'], mood: 'warm winter morning, gentle festive welcome', sceneTags: ['lobby', 'qr-checkin', 'tv-open'], defaultVolume: 0.7, loopable: true },
      { id: 'bgm_02_hearthside_bells_inst', title: 'Hearthside Bells (Instrumental)', file: '/audio/bgm_02_hearthside_bells_inst.wav', fallbacks: ['/audio/bgm_02_hearthside_bells_inst.mp3', '/audio/bgm_02_hearthside_bells_inst.ogg'], mood: 'cozy fireside bells, light and playful interlude', sceneTags: ['photobooth', 'memory-wall', 'game-interlude'], defaultVolume: 0.7, loopable: true },
      { id: 'bgm_03_ribboned_midnight_inst', title: 'Ribboned Midnight (Instrumental)', file: '/audio/bgm_03_ribboned_midnight_inst.wav', fallbacks: ['/audio/bgm_03_ribboned_midnight_inst.mp3', '/audio/bgm_03_ribboned_midnight_inst.ogg'], mood: 'elegant midnight celebration, reveal and gift suspense', sceneTags: ['announcement', 'gift-exchange', 'closing'], defaultVolume: 0.7, loopable: true },
      { id: 'bgm_04_frost_on_the_window_inst', title: 'Frost on the Window (Instrumental)', file: '/audio/bgm_04_frost_on_the_window_inst.wav', fallbacks: ['/audio/bgm_04_frost_on_the_window_inst.mp3', '/audio/bgm_04_frost_on_the_window_inst.ogg'], mood: 'soft melancholy winter reflection, emotional memory wall', sceneTags: ['memory-wall', 'melancholy', 'closing'], defaultVolume: 0.7, loopable: true },
    ],
  };

  function clamp(v, lo, hi) {
    if (typeof v !== 'number' || Number.isNaN(v)) return lo;
    return Math.max(lo, Math.min(hi, v));
  }

  function clamp01(v) {
    return clamp(v, 0, 1);
  }

  function copy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function normalizePlaylist(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks) || raw.tracks.length === 0) {
      return copy(DEFAULT_PLAYLIST);
    }
    var base = copy(DEFAULT_PLAYLIST);
    var out = {
      version: raw.version || 1,
      name: raw.name || base.name,
      crossfadeMs: typeof raw.crossfadeMs === 'number' ? raw.crossfadeMs : base.crossfadeMs,
      ducking: Object.assign({}, base.ducking, raw.ducking || {}),
      order: Array.isArray(raw.order) && raw.order.length ? raw.order.slice() : raw.tracks.map(function (t) { return t.id; }),
      sceneMap: Object.assign({}, base.sceneMap, raw.sceneMap || {}),
      tracks: raw.tracks.map(function (t) {
        return {
          id: t.id,
          title: t.title || t.id,
          file: t.file,
          fallbacks: Array.isArray(t.fallbacks) ? t.fallbacks : [],
          mood: t.mood || '',
          sceneTags: Array.isArray(t.sceneTags) ? t.sceneTags : [],
          defaultVolume: typeof t.defaultVolume === 'number' ? t.defaultVolume : TRACK_GAIN_BASELINE,
          loopable: t.loopable !== false,
        };
      }).filter(function (t) { return t.id && t.file; }),
    };
    if (!out.tracks.length) return copy(DEFAULT_PLAYLIST);
    // Keep only valid order ids; append any missing tracks in file order.
    var known = {};
    out.tracks.forEach(function (t) { known[t.id] = true; });
    out.order = out.order.filter(function (id) { return known[id]; });
    out.tracks.forEach(function (t) { if (out.order.indexOf(t.id) === -1) out.order.push(t.id); });
    return out;
  }

  function fallbackExt(file) {
    if (!file || !/\.wav$/i.test(file)) return [];
    return [file.replace(/\.wav$/i, '.mp3'), file.replace(/\.wav$/i, '.ogg')];
  }

  /**
   * Create an audioController instance.
   * options:
   *   getContext()        -> AudioContext (AudioEngine owns it)
   *   getOutputNode()     -> GainNode (bgmVolumeGain) where deck gains connect
   *   getDuckGain()       -> GainNode (bgmDuckGain) for auto ducking
   *   resolveUrl(url)     -> absolute/usable URL
   *   playlistUrl         -> default './playlist.json'
   *   playlist            -> optional raw playlist object (skips fetch)
   *   loadPlaylist()      -> optional async () => raw playlist
   *   createAudio()       -> optional () => audio element (default new Audio())
   *   onTrackChange(info) -> callback for HUD updates
   *   onWarning(msg)      -> callback for console warnings
   *   setTimeout / clearTimeout -> injectable timers (tests)
   */
  function create(options) {
    options = options || {};
    var getContext = options.getContext || function () { return null; };
    var getOutputNode = options.getOutputNode || function () { return null; };
    var getDuckGain = options.getDuckGain || function () { return null; };
    var resolveUrl = options.resolveUrl || function (u) { return u; };
    var createAudio = options.createAudio || function () {
      var Ctor = root.Audio;
      if (!Ctor) return null;
      return new Ctor();
    };
    var onTrackChange = options.onTrackChange || function () {};
    var onWarning = options.onWarning || function (msg) {
      if (root.console && typeof root.console.warn === 'function') root.console.warn(msg);
    };
    var timers = {
      set: options.setTimeout || function (fn, ms) { return setTimeout(fn, ms); },
      clear: options.clearTimeout || function (id) { clearTimeout(id); },
    };
    var playlistUrl = options.playlistUrl || './playlist.json';

    var playlist = normalizePlaylist(options.playlist || null);
    var playlistLoaded = Boolean(options.playlist);
    var playlistLoading = null;
    var warnedUnavailable = {};

    var masterVolume = 0.7;
    var currentId = null;
    var activeDeckKey = null;
    var decks = {};
    var playing = false;
    var pendingSceneKey = null;

    var fadeTimer = null;
    var duckTimer = null;
    var duckReleaseTimer = null;
    var ducked = false;
    var sustainedDuck = false;

    // ---------- playlist helpers ----------

    function trackAt(index) {
      return playlist.tracks[index] || null;
    }

    function trackById(id) {
      for (var i = 0; i < playlist.tracks.length; i++) {
        if (playlist.tracks[i].id === id) return playlist.tracks[i];
      }
      return null;
    }

    function orderIndexOf(id) {
      return playlist.order.indexOf(id);
    }

    function nextIdOf(id) {
      var i = orderIndexOf(id);
      if (i === -1) return playlist.order[0] || null;
      return playlist.order[(i + 1) % playlist.order.length];
    }

    function sceneTrackId(sceneKey) {
      if (!sceneKey) return null;
      var mapped = playlist.sceneMap[sceneKey];
      if (mapped && trackById(mapped)) return mapped;
      // Fallback: first track tagged with the scene key.
      for (var i = 0; i < playlist.tracks.length; i++) {
        if (playlist.tracks[i].sceneTags.indexOf(sceneKey) !== -1) return playlist.tracks[i].id;
      }
      return null;
    }

    function ensurePlaylist() {
      if (playlistLoaded) return Promise.resolve(playlist);
      if (playlistLoading) return playlistLoading;
      var loader;
      if (typeof options.loadPlaylist === 'function') {
        loader = options.loadPlaylist;
      } else if (typeof root.fetch === 'function') {
        loader = function () {
          return root.fetch(playlistUrl, { cache: 'no-store' }).then(function (resp) {
            if (!resp.ok) throw new Error('playlist HTTP ' + resp.status);
            return resp.json();
          });
        };
      } else {
        loader = function () { return Promise.resolve(null); };
      }
      playlistLoading = Promise.resolve()
        .then(loader)
        .then(function (raw) {
          if (raw && Array.isArray(raw.tracks) && raw.tracks.length) {
            playlist = normalizePlaylist(raw);
          } else {
            onWarning('[BGM] playlist.json unavailable — using built-in 4-track playlist.');
          }
          playlistLoaded = true;
          playlistLoading = null;
          return playlist;
        })
        .catch(function (err) {
          onWarning('[BGM] failed to load playlist.json (' + (err && err.message ? err.message : err) + ') — using built-in playlist.');
          playlistLoaded = true;
          playlistLoading = null;
          return playlist;
        });
      return playlistLoading;
    }

    // ---------- gain helpers ----------

    function targetDeckGain(track) {
      var trackVol = track && typeof track.defaultVolume === 'number' ? track.defaultVolume : TRACK_GAIN_BASELINE;
      var trim = TRACK_GAIN_BASELINE > 0 ? trackVol / TRACK_GAIN_BASELINE : 1;
      return clamp01(masterVolume * trim);
    }

    function rampParam(param, target, seconds) {
      var ctx = getContext();
      if (!ctx || !param) return;
      var t = ctx.currentTime;
      var sec = Math.max(0.02, Number(seconds) || 0.02);
      try {
        if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(t);
        if (typeof param.setValueAtTime === 'function') param.setValueAtTime(param.value, t);
        if (typeof param.linearRampToValueAtTime === 'function') param.linearRampToValueAtTime(target, t + sec);
      } catch (_err) {
        param.value = target;
      }
    }

    // ---------- deck management (max 2 decks) ----------

    function otherKey(key) {
      return key === 'a' ? 'b' : 'a';
    }

    function ensureDeck(key) {
      if (decks[key]) return decks[key];
      var ctx = getContext();
      var out = getOutputNode();
      if (!ctx || !out) return null;
      var el = createAudio();
      if (!el) return null;
      try {
        el.preload = 'auto';
        el.crossOrigin = 'anonymous';
        el.loop = false;
      } catch (_e) {}
      var gainNode = ctx.createGain();
      gainNode.gain.value = 0;
      var srcNode = null;
      try {
        srcNode = ctx.createMediaElementSource(el);
        srcNode.connect(gainNode);
      } catch (_err) {
        srcNode = null;
      }
      gainNode.connect(out);
      var deck = {
        key: key,
        el: el,
        gain: gainNode,
        srcNode: srcNode,
        trackId: null,
        candidates: [],
        candidateIdx: 0,
        unavailable: false,
      };
      decks[key] = deck;
      bindDeckEvents(deck);
      return deck;
    }

    function bindDeckEvents(deck) {
      var el = deck.el;
      if (!el || typeof el.addEventListener !== 'function') return;
      el.addEventListener('ended', function () {
        if (activeDeckKey === deck.key && playing) {
          next();
        }
      });
      el.addEventListener('error', function () {
        handleDeckError(deck);
      });
    }

    function candidatesFor(track) {
      if (!track) return [];
      var files = [track.file].concat(track.fallbacks && track.fallbacks.length ? track.fallbacks : fallbackExt(track.file));
      var seen = {};
      var out = [];
      files.forEach(function (f) {
        if (!f || seen[f]) return;
        seen[f] = true;
        var resolved = resolveUrl(f);
        if (resolved) out.push(resolved);
      });
      return out;
    }

    function setDeckSrc(deck) {
      var url = deck.candidates[deck.candidateIdx];
      if (!url) {
        markUnavailable(deck);
        return;
      }
      try {
        deck.el.src = url;
        if (typeof deck.el.load === 'function') deck.el.load();
      } catch (_err) {
        markUnavailable(deck);
      }
    }

    function loadDeck(deck, trackId) {
      var track = trackById(trackId);
      if (!deck || !track) return;
      deck.trackId = trackId;
      deck.candidates = candidatesFor(track);
      deck.candidateIdx = 0;
      deck.unavailable = false;
      setDeckSrc(deck);
    }

    function handleDeckError(deck) {
      if (!deck || !deck.trackId || deck.unavailable) return;
      if (deck.candidateIdx + 1 < deck.candidates.length) {
        deck.candidateIdx += 1;
        setDeckSrc(deck);
        return;
      }
      markUnavailable(deck);
    }

    function markUnavailable(deck) {
      var track = trackById(deck.trackId);
      var id = deck.trackId;
      deck.unavailable = true;
      if (track && !warnedUnavailable[id]) {
        warnedUnavailable[id] = true;
        onWarning(
          '[BGM] audio file missing for "' + track.title + '" (' + track.file + ') — tried .wav/.mp3/.ogg. Continuing silently.'
        );
      }
      if (activeDeckKey === deck.key && currentId === id) {
        emitTrack(track);
      }
    }

    function preloadNext() {
      if (!currentId || !activeDeckKey) return;
      var nextId = nextIdOf(currentId);
      if (!nextId) return;
      var deck = ensureDeck(otherKey(activeDeckKey));
      if (!deck) return;
      if (deck.trackId !== nextId) {
        loadDeck(deck, nextId);
      }
    }

    function releaseDeck(deck) {
      if (!deck) return;
      try {
        if (typeof deck.el.pause === 'function') deck.el.pause();
      } catch (_e) {}
      deck.gain.gain.value = 0;
      try {
        deck.el.removeAttribute('src');
        if (typeof deck.el.load === 'function') deck.el.load();
      } catch (_err) {
        try { deck.el.src = ''; } catch (_e2) {}
      }
      deck.trackId = null;
      deck.candidates = [];
      deck.candidateIdx = 0;
      deck.unavailable = false;
    }

    function emitTrack(track) {
      var nextTrack = trackById(nextIdOf(track.id));
      try {
        onTrackChange({
          id: track.id,
          title: track.title,
          mood: track.mood,
          nextId: nextTrack ? nextTrack.id : null,
          nextTitle: nextTrack ? nextTrack.title : null,
          isPlaying: playing,
          unavailable: Boolean(activeDeckKey && decks[activeDeckKey] && decks[activeDeckKey].unavailable),
        });
      } catch (_err) {}
    }

    function startDeckPlayback(deck) {
      try {
        var p = deck.el.play();
        if (p && typeof p.catch === 'function') {
          p.catch(function () {
            // Autoplay policy may still block audio; unlock() handles resume.
          });
        }
      } catch (_err) {}
    }

    // ---------- track switching / crossfade ----------

    function switchTo(trackId, fadeMs) {
      var track = trackById(trackId) || trackAt(0);
      if (!track) return false;
      var ctx = getContext();
      var out = getOutputNode();
      if (!ctx || !out) return false;

      var crossfadeMs = clamp(
        typeof fadeMs === 'number' ? fadeMs : playlist.crossfadeMs || CROSSFADE_DEFAULT_MS,
        CROSSFADE_MIN_MS,
        CROSSFADE_MAX_MS
      );

      var fromKey = activeDeckKey;
      var fromDeck = fromKey ? decks[fromKey] : null;

      // Same track already active: just make sure it is audible and playing.
      if (currentId === track.id && fromDeck && fromDeck.trackId === track.id && !fromDeck.unavailable) {
        rampParam(fromDeck.gain.gain, targetDeckGain(track), 0.08);
        if (fromDeck.el.paused !== false) startDeckPlayback(fromDeck);
        playing = true;
        preloadNext();
        emitTrack(track);
        return true;
      }

      var toKey = fromKey ? otherKey(fromKey) : 'a';
      var toDeck = ensureDeck(toKey);
      if (!toDeck) return false;

      // Reuse preloaded deck when it already holds the target track.
      if (toDeck.trackId !== track.id || toDeck.unavailable) {
        loadDeck(toDeck, track.id);
      }

      var fadeSec = playing ? crossfadeMs / 1000 : 0.08;

      if (fadeTimer) {
        timers.clear(fadeTimer);
        fadeTimer = null;
      }

      // Fade in the new deck.
      toDeck.gain.gain.value = Math.min(toDeck.gain.gain.value || 0, 0.001);
      rampParam(toDeck.gain.gain, targetDeckGain(track), fadeSec);
      startDeckPlayback(toDeck);

      // Fade out the old deck and release it after the crossfade.
      if (fromDeck && fromDeck !== toDeck) {
        rampParam(fromDeck.gain.gain, 0, fadeSec);
        (function (oldDeck, delayMs) {
          fadeTimer = timers.set(function () {
            fadeTimer = null;
            if (activeDeckKey !== oldDeck.key) {
              releaseDeck(oldDeck);
              preloadNext();
            }
          }, delayMs);
        })(fromDeck, playing ? crossfadeMs : 120);
      }

      activeDeckKey = toKey;
      currentId = track.id;
      playing = true;
      preloadNext();
      emitTrack(track);
      if (toDeck.unavailable) {
        // Emit again after the error handler may have flipped the flag (async in real Audio).
        emitTrack(track);
      }
      return true;
    }

    // ---------- ducking ----------

    function duckConfig(overrides) {
      var cfg = playlist.ducking || {};
      overrides = overrides || {};
      var minLevel = typeof cfg.minLevel === 'number' ? cfg.minLevel : 0.2;
      var maxLevel = typeof cfg.maxLevel === 'number' ? cfg.maxLevel : 0.3;
      return {
        level: clamp(typeof overrides.level === 'number' ? overrides.level : typeof cfg.level === 'number' ? cfg.level : 0.25, minLevel, maxLevel),
        attackMs: clamp(typeof overrides.attackMs === 'number' ? overrides.attackMs : typeof cfg.attackMs === 'number' ? cfg.attackMs : 400, 300, 500),
        releaseMs: clamp(typeof overrides.releaseMs === 'number' ? overrides.releaseMs : typeof cfg.releaseMs === 'number' ? cfg.releaseMs : 1000, 800, 1200),
      };
    }

    function applyDuck(level, attackMs) {
      var duckGain = getDuckGain();
      var ctx = getContext();
      if (!duckGain || !ctx) return false;
      rampParam(duckGain.gain, level, attackMs / 1000);
      ducked = true;
      return true;
    }

    function releaseDuckNow(releaseMs) {
      var duckGain = getDuckGain();
      var ctx = getContext();
      if (duckGain && ctx) {
        rampParam(duckGain.gain, 1.0, releaseMs / 1000);
      }
      ducked = false;
    }

    function triggerDuck(durationMs, overrides) {
      var cfg = duckConfig(overrides);
      var holdMs = Math.max(0, Number(durationMs) || 0);

      if (duckTimer) {
        timers.clear(duckTimer);
        duckTimer = null;
      }
      if (duckReleaseTimer) {
        timers.clear(duckReleaseTimer);
        duckReleaseTimer = null;
      }

      applyDuck(cfg.level, cfg.attackMs);

      if (sustainedDuck) return;

      duckTimer = timers.set(function () {
        duckTimer = null;
        if (sustainedDuck) return;
        releaseDuckNow(cfg.releaseMs);
      }, holdMs);
    }

    function setSustainedDuck(active, overrides) {
      var next = Boolean(active);
      if (next === sustainedDuck) return;
      sustainedDuck = next;
      var cfg = duckConfig(overrides);
      if (sustainedDuck) {
        if (duckTimer) {
          timers.clear(duckTimer);
          duckTimer = null;
        }
        applyDuck(cfg.level, cfg.attackMs);
      } else {
        releaseDuckNow(cfg.releaseMs);
      }
    }

    // ---------- public API ----------

    function play() {
      return ensurePlaylist().then(function () {
        var targetId = null;
        if (pendingSceneKey) {
          targetId = sceneTrackId(pendingSceneKey);
          pendingSceneKey = null;
        }
        if (!targetId) targetId = currentId || playlist.order[0] || (trackAt(0) && trackAt(0).id);
        if (!targetId) return false;
        if (activeDeckKey && currentId === targetId) {
          var deck = decks[activeDeckKey];
          var track = trackById(targetId);
          if (deck && track) {
            rampParam(deck.gain.gain, targetDeckGain(track), 0.12);
            if (deck.el.paused !== false) startDeckPlayback(deck);
            playing = true;
            preloadNext();
            emitTrack(track);
            return true;
          }
        }
        var ok = switchTo(targetId, undefined);
        if (ok) {
          var active = decks[activeDeckKey];
          if (active) rampParam(active.gain.gain, targetDeckGain(trackById(currentId)), 0.12);
        }
        return ok;
      });
    }

    function pause() {
      playing = false;
      Object.keys(decks).forEach(function (key) {
        var deck = decks[key];
        rampParam(deck.gain.gain, 0, 0.25);
        try {
          if (typeof deck.el.pause === 'function') deck.el.pause();
        } catch (_e) {}
      });
      return true;
    }

    function next() {
      return ensurePlaylist().then(function () {
        var fromId = currentId || playlist.order[0];
        var nextId = nextIdOf(fromId);
        if (!nextId) return false;
        return switchTo(nextId, undefined);
      });
    }

    function switchByScene(sceneKey, context) {
      var key = sceneKey;
      context = context || {};
      if (key === 'costume') {
        key = context.costumeRevealed ? 'costume_reveal' : 'costume_voting';
      }
      return ensurePlaylist().then(function () {
        var targetId = sceneTrackId(key);
        if (!targetId) return false;
        if (!activeDeckKey && !playing) {
          pendingSceneKey = key;
        }
        return switchTo(targetId, undefined);
      });
    }

    function setMasterVolume(v) {
      var nextVol = clamp01(typeof v === 'number' ? v : masterVolume);
      masterVolume = nextVol;
      if (activeDeckKey && currentId) {
        var deck = decks[activeDeckKey];
        var track = trackById(currentId);
        if (deck && track) rampParam(deck.gain.gain, targetDeckGain(track), 0.2);
      }
      return masterVolume;
    }

    function getState() {
      var track = currentId ? trackById(currentId) : null;
      var nextTrack = currentId ? trackById(nextIdOf(currentId)) : null;
      return {
        currentId: currentId,
        title: track ? track.title : null,
        nextId: nextTrack ? nextTrack.id : null,
        nextTitle: nextTrack ? nextTrack.title : null,
        isPlaying: playing,
        isDucked: ducked,
        sustainedDuck: sustainedDuck,
        masterVolume: masterVolume,
        crossfadeMs: clamp(playlist.crossfadeMs || CROSSFADE_DEFAULT_MS, CROSSFADE_MIN_MS, CROSSFADE_MAX_MS),
        ducking: duckConfig(),
        deckCount: Object.keys(decks).length,
        order: playlist.order.slice(),
        playlistLoaded: playlistLoaded,
      };
    }

    function dispose() {
      playing = false;
      if (fadeTimer) timers.clear(fadeTimer);
      if (duckTimer) timers.clear(duckTimer);
      if (duckReleaseTimer) timers.clear(duckReleaseTimer);
      Object.keys(decks).forEach(function (key) {
        releaseDeck(decks[key]);
      });
      decks = {};
      activeDeckKey = null;
      currentId = null;
      ducked = false;
      sustainedDuck = false;
    }

    return {
      play: play,
      pause: pause,
      next: next,
      switchByScene: switchByScene,
      triggerDuck: triggerDuck,
      setSustainedDuck: setSustainedDuck,
      setMasterVolume: setMasterVolume,
      getState: getState,
      dispose: dispose,
      // exposed for tests/diagnostics
      _ensurePlaylist: ensurePlaylist,
      _getPlaylist: function () { return playlist; },
      _getDecks: function () { return decks; },
    };
  }

  return {
    create: create,
    DEFAULT_PLAYLIST: DEFAULT_PLAYLIST,
    normalizePlaylist: normalizePlaylist,
    CROSSFADE_MIN_MS: CROSSFADE_MIN_MS,
    CROSSFADE_MAX_MS: CROSSFADE_MAX_MS,
    CROSSFADE_DEFAULT_MS: CROSSFADE_DEFAULT_MS,
  };
});
