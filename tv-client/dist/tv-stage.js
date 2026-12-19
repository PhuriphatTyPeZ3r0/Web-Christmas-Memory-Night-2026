/* ==========================================================================
   คืนแห่งความทรงจำ 2026 — Smart TV Stage Controller
   Target: TCL 40S5K_N (1920x1080 @ 60Hz, 1 GB RAM, ARM Mali-G31)
   Zero external runtime dependencies; offline-resilient WS + SSE + Replay.
   ========================================================================== */

(function () {
  'use strict';

  const SCENES = ['lobby', 'costume', 'game', 'photobooth', 'gift', 'memory'];
  const SNOW_PARTICLE_COUNT = 30;
  const WHEEL_SPIN_MS = 5200;
  const GIFT_OVERLAY_MS = 12000;
  const PHOTO_CYCLE_MS = 7500;

  const GAME_LABELS = {
    headbanz: '🎮 ใบ้คำหน้าผาก (Headbanz)',
    lipread: '👄 อ่านปากทายคำ (Lip Read)',
    blindhit: '⚔ ศึกปิดตาตี 1v1 (Blind-Hit)',
    wheel: '🎡 วงล้อบทลงโทษคริสต์มาส',
  };

  const DEFAULT_PENALTIES = [
    { penalty_id: 'p1', title: 'เต้น Jingle Bells 15 วิ', slice_color: '#B71C2B' },
    { penalty_id: 'p2', title: 'ร้องเพลงคริสต์มาสเสียงโอเปร่า', slice_color: '#125B50' },
    { penalty_id: 'p3', title: 'ชมคนข้างขวา 3 ข้อแบบจริงจัง', slice_color: '#1D4E89' },
    { penalty_id: 'p4', title: 'ทำหน้าซานต้าค้างไว้ 10 วิ', slice_color: '#B88318' },
    { penalty_id: 'p5', title: 'เล่าเรื่องตลกที่สุดในปีนี้', slice_color: '#6A2C70' },
    { penalty_id: 'p6', title: 'รอดตัว! ดื่มน้ำหวานฉลองฟรี', slice_color: '#2ED8A3' },
  ];

  // ==================== CONFIG FROM QUERY PARAMS ====================

  const params = new URLSearchParams(window.location.search);
  const ROOM_CODE = (params.get('room') || 'XMAS26').trim().toUpperCase();
  const API_BASE = resolveApiBase(params.get('api'));
  const PLAY_JOIN_URL = resolvePlayJoinUrl(params.get('playUrl'), API_BASE, ROOM_CODE);
  const DEV_KEYS_ENABLED = params.get('devKeys') === '1';

  function resolveApiBase(rawApi) {
    if (rawApi && rawApi.trim()) {
      return rawApi.trim().replace(/\/+$/, '');
    }
    if (window.location.origin && window.location.origin !== 'null' && window.location.protocol.startsWith('http')) {
      return window.location.origin.replace(/\/+$/, '');
    }
    return 'http://localhost:8080';
  }

  function resolvePlayJoinUrl(rawPlayUrl, apiBase, roomCode) {
    if (rawPlayUrl && rawPlayUrl.trim()) {
      const cleaned = rawPlayUrl.trim();
      return cleaned.includes('room=') ? cleaned : `${cleaned}${cleaned.includes('?') ? '&' : '?'}room=${encodeURIComponent(roomCode)}`;
    }
    try {
      const u = new URL(apiBase);
      if (u.port === '8080') {
        return `${u.protocol}//${u.hostname}:3000/play?room=${encodeURIComponent(roomCode)}`;
      }
      return `${u.origin}/play?room=${encodeURIComponent(roomCode)}`;
    } catch (_err) {
      return `http://localhost:3000/play?room=${encodeURIComponent(roomCode)}`;
    }
  }

  function toWsBase(httpBase) {
    if (httpBase.startsWith('https://')) {
      return 'wss://' + httpBase.slice('https://'.length);
    }
    if (httpBase.startsWith('http://')) {
      return 'ws://' + httpBase.slice('http://'.length);
    }
    return 'ws://localhost:8080';
  }

  function resolveMediaUrl(url) {
    if (!url) return '';
    const trimmed = String(url).trim();
    if (!trimmed) return '';
    if (/^(https?:|data:|blob:)/i.test(trimmed)) return trimmed;
    if (trimmed.startsWith('/')) return `${API_BASE}${trimmed}`;
    return `${API_BASE}/${trimmed}`;
  }

  // ==================== DOM CACHE ====================

  const dom = {
    root: document.getElementById('tv-stage-root'),
    snowLayer: document.getElementById('snow-layer'),
    crimsonPulse: document.getElementById('crimson-frost-pulse'),
    hudEventTitle: document.getElementById('hud-event-title'),
    hudRoomCode: document.getElementById('hud-room-code'),
    hudScenePills: Array.from(document.querySelectorAll('.hud-scene-pill')),
    hudAudioPill: document.getElementById('hud-audio-pill'),
    hudAudioLabel: document.getElementById('hud-audio-label'),
    hudTrackPill: document.getElementById('hud-track-pill'),
    hudTrackLabel: document.getElementById('hud-track-label'),
    hudSyncPill: document.getElementById('hud-sync-pill'),
    hudSyncLabel: document.getElementById('hud-sync-label'),
    hudClock: document.getElementById('hud-clock'),
    offlineBanner: document.getElementById('offline-frost-banner'),
    offlineText: document.getElementById('offline-frost-text'),
    offlineRetryMeta: document.getElementById('offline-retry-meta'),
    sceneTrack: document.getElementById('scene-track'),
    audioUnlockBanner: document.getElementById('audio-unlock-banner'),

    // Lobby
    lobbyQrBox: document.getElementById('lobby-qr-box'),
    lobbyRoomCode: document.getElementById('lobby-room-code'),
    lobbyJoinUrl: document.getElementById('lobby-join-url'),
    lobbyCount: document.getElementById('lobby-participant-count'),
    lobbyRosterGrid: document.getElementById('lobby-roster-grid'),

    // Costume
    costumeStateBadge: document.getElementById('costume-state-badge'),
    costumeEntryCount: document.getElementById('costume-entry-count'),
    costumeTotalVotesLabel: document.getElementById('costume-total-votes-label'),
    costumeLockedView: document.getElementById('costume-locked-view'),
    costumeChecklistGrid: document.getElementById('costume-checklist-grid'),
    costumeRevealedView: document.getElementById('costume-revealed-view'),
    costumeWinnerSlab: document.getElementById('costume-winner-slab'),
    costumeBarList: document.getElementById('costume-bar-list'),

    // Game & Wheel
    gameArenaView: document.getElementById('game-arena-view'),
    gameWheelView: document.getElementById('game-wheel-view'),
    gameModeBadge: document.getElementById('game-mode-badge'),
    gameRoundMeta: document.getElementById('game-round-meta'),
    gameTimerSlab: document.getElementById('game-timer-slab'),
    gameTimerValue: document.getElementById('game-timer-value'),
    gameWordStage: document.getElementById('game-word-stage'),
    gameWordFrost: document.getElementById('game-word-frost'),
    gameWordCategory: document.getElementById('game-word-category'),
    gameActiveWord: document.getElementById('game-active-word'),
    gameWordHelper: document.getElementById('game-word-helper'),
    gameBlindhitStage: document.getElementById('game-blindhit-stage'),
    blindhitP1: document.getElementById('blindhit-p1-name'),
    blindhitP2: document.getElementById('blindhit-p2-name'),
    wheelRotor: document.getElementById('penalty-wheel-rotor'),
    wheelSvg: document.getElementById('penalty-wheel-svg'),
    wheelLoserRow: document.getElementById('wheel-loser-row'),
    wheelLoserName: document.getElementById('wheel-loser-name'),
    wheelResultCard: document.getElementById('wheel-result-card'),
    wheelResultStatus: document.getElementById('wheel-result-status'),
    wheelResultTitle: document.getElementById('wheel-result-title'),
    wheelLegend: document.getElementById('wheel-penalty-legend'),

    // Photobooth
    photoConsentedCount: document.getElementById('photo-consented-count'),
    photoEmptyState: document.getElementById('photo-empty-state'),
    photoWallContent: document.getElementById('photo-wall-content'),
    photoSpotlightWrap: document.getElementById('photo-spotlight-wrap'),
    photoSpotlightImg: document.getElementById('photo-spotlight-img'),
    photoSpotlightFrame: document.getElementById('photo-spotlight-frame'),
    photoSpotlightUploader: document.getElementById('photo-spotlight-uploader'),
    photoSpotlightMode: document.getElementById('photo-spotlight-mode'),
    photoGalleryGrid: document.getElementById('photo-gallery-grid'),

    // Gift
    giftBudgetLabel: document.getElementById('gift-budget-label'),
    giftOpenedCount: document.getElementById('gift-opened-count'),
    giftTotalCount: document.getElementById('gift-total-count'),
    giftCarouselTrack: document.getElementById('gift-carousel-track'),
    giftCarouselCaption: document.getElementById('gift-carousel-caption'),
    giftRevealOverlay: document.getElementById('gift-reveal-overlay'),
    giftRevealBoxNum: document.getElementById('gift-reveal-box-num'),
    giftRevealGiver: document.getElementById('gift-reveal-giver'),
    giftRevealReceiver: document.getElementById('gift-reveal-receiver'),
    giftRevealOrder: document.getElementById('gift-reveal-order'),

    // Memory
    memoryShownCount: document.getElementById('memory-shown-count'),
    memoryTotalCount: document.getElementById('memory-total-count'),
    memoryEmptyState: document.getElementById('memory-empty-state'),
    memorySpotlightCard: document.getElementById('memory-spotlight-card'),
    memorySpotlightBody: document.getElementById('memory-spotlight-body'),
    memoryQuoteText: document.getElementById('memory-quote-text'),
    memoryAuthorAvatar: document.getElementById('memory-author-avatar'),
    memoryAuthorName: document.getElementById('memory-author-name'),
    memoryAttachmentCol: document.getElementById('memory-attachment-col'),
    memoryAttachmentImg: document.getElementById('memory-attachment-img'),
    memoryStrip: document.getElementById('memory-strip'),
  };

  // ==================== APPLICATION STATE ====================

  const appState = {
    tvToken: null,
    lastEventSeq: 0,
    room: {
      room_code: ROOM_CODE,
      event_title: 'คืนแห่งความทรงจำ',
    },
    state: {
      current_scene: 'lobby',
      costume_revealed: false,
      active_game: 'headbanz',
      active_word: 'อ้ายมาสี่คน',
      round_seconds: 60,
      timer_end_at: null,
      state_version: 0,
    },
    settings: {
      allow_self_vote: true,
      enable_photobooth_countdown: true,
      enable_gift_hint: false,
      allow_anonymous_memory: false,
      gift_budget_thb: 300,
    },
    participants: [],
    costumeEntries: [],
    costumeLeaderboard: null,
    totalCostumeVotes: 0,
    game: {
      words: [],
      penalties: DEFAULT_PENALTIES.slice(),
      recent_rounds: [],
      activeWordCategory: null,
    },
    photos: [],
    spotlightPhotoId: null,
    giftBoxes: [],
    giftBatch: null,
    focusedGiftDrawId: null,
    memories: [],
    activeMemoryId: null,
    audioSettings: {
      bgm_volume: 0.7,
      sfx_volume: 0.9,
      audio_owner: 'tv',
    },
    audioTracks: [],
    sceneBgmMap: [],

    // Transient UI state
    wheelCumulativeDeg: 0,
    wheelLandingTimer: null,
    wheelTickTimers: [],
    giftOverlayTimer: null,
    lastCountdownTickSec: null,
    expiredTriggeredForEndAt: null,
  };

  // ==================== SAFE HTML HELPERS ====================

  function escHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function initialChar(name) {
    const clean = (name || '?').trim();
    return clean ? Array.from(clean)[0].toUpperCase() : '?';
  }

  function findParticipantName(participantId) {
    if (!participantId) return '';
    const found = appState.participants.find((p) => p.participant_id === participantId);
    return found ? found.display_name : '';
  }

  // ==================== AMBIENT SNOW PARTICLES (30 SPRITES) ====================

  function initSnowParticles() {
    if (!dom.snowLayer) return;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < SNOW_PARTICLE_COUNT; i++) {
      const el = document.createElement('div');
      el.className = 'snow-particle';
      const spriteIdx = i % 4;
      const leftPct = ((i * 37 + 11) % 98) + 1;
      const durationSec = 11 + ((i * 7) % 12);
      const delaySec = -((i * 1.37) % durationSec);
      const scale = (0.38 + ((i * 13) % 45) / 100).toFixed(2);
      const driftPx = ((i % 2 === 0 ? 1 : -1) * (18 + ((i * 11) % 38))).toFixed(0);
      const opacity = (spriteIdx >= 2 ? 0.56 : 0.76).toFixed(2);

      el.style.left = `${leftPct}%`;
      el.style.backgroundPosition = `${-spriteIdx * 64}px 0px`;
      el.style.animationDuration = `${durationSec}s`;
      el.style.animationDelay = `${delaySec.toFixed(2)}s`;
      el.style.setProperty('--p-scale', scale);
      el.style.setProperty('--p-drift', `${driftPx}px`);
      el.style.setProperty('--p-opacity', opacity);
      frag.appendChild(el);
    }
    dom.snowLayer.innerHTML = '';
    dom.snowLayer.appendChild(frag);
  }

  // ==================== PURE-SVG OFFLINE QR CODE ENCODER (ISO/IEC 18004, ECC-L) ====================

  const QRCodeSvg = (function () {
    // GF(256) with primitive polynomial 0x11d
    const EXP = new Uint8Array(512);
    const LOG = new Uint8Array(256);
    let x = 1;
    for (let i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 256) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

    function gfMul(a, b) {
      if (a === 0 || b === 0) return 0;
      return EXP[LOG[a] + LOG[b]];
    }

    function rsGenerator(degree) {
      let poly = [1];
      for (let i = 0; i < degree; i++) {
        const next = new Array(poly.length + 1).fill(0);
        const factor = EXP[i];
        for (let j = 0; j < poly.length; j++) {
          next[j] ^= poly[j];
          next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
      }
      return poly;
    }

    function rsRemainder(data, ecCount) {
      const gen = rsGenerator(ecCount);
      const rem = new Uint8Array(ecCount);
      for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
        rem[ecCount - 1] = 0;
        if (factor !== 0) {
          for (let j = 0; j < ecCount; j++) {
            rem[j] ^= gfMul(gen[j + 1], factor);
          }
        }
      }
      return rem;
    }

    // Versions 1..6 ECC-L tables: [totalDataCodewords, ecPerBlock, numBlocks, alignmentCenters]
    const VERSIONS = {
      1: [19, 7, 1, []],
      2: [34, 10, 1, [6, 18]],
      3: [55, 15, 1, [6, 22]],
      4: [80, 20, 1, [6, 26]],
      5: [108, 26, 1, [6, 30]],
      6: [136, 18, 2, [6, 34]],
    };

    function encodeUtf8Bytes(text) {
      if (typeof TextEncoder !== 'undefined') {
        return Array.from(new TextEncoder().encode(text));
      }
      const bytes = [];
      for (let i = 0; i < text.length; i++) {
        bytes.push(text.charCodeAt(i) & 0xff);
      }
      return bytes;
    }

    function buildMatrix(text) {
      const bytes = encodeUtf8Bytes(text);
      let version = 1;
      while (version <= 6) {
        const cap = VERSIONS[version][0];
        // Byte mode header: 4-bit mode (0100) + 8-bit length = 12 bits + 4 terminator = 2 bytes overhead
        if (bytes.length + 2 <= cap) break;
        version++;
      }
      if (version > 6) {
        version = 6;
      }

      const [dataCwTotal, ecPerBlock, numBlocks, align] = VERSIONS[version];
      const maxPayload = dataCwTotal - 2;
      const payload = bytes.slice(0, maxPayload);

      // Build bit stream
      const bits = [];
      const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
      };
      pushBits(0b0100, 4); // Byte mode
      pushBits(payload.length, 8);
      for (let i = 0; i < payload.length; i++) pushBits(payload[i], 8);
      pushBits(0, Math.min(4, dataCwTotal * 8 - bits.length));
      while (bits.length % 8 !== 0) bits.push(0);

      const dataCw = [];
      for (let i = 0; i < bits.length; i += 8) {
        let b = 0;
        for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
        dataCw.push(b);
      }
      const padBytes = [0xec, 0x11];
      let padIdx = 0;
      while (dataCw.length < dataCwTotal) {
        dataCw.push(padBytes[padIdx % 2]);
        padIdx++;
      }

      // Split into blocks & compute Reed-Solomon EC
      const blockSize = Math.floor(dataCwTotal / numBlocks);
      const dataBlocks = [];
      const ecBlocks = [];
      for (let b = 0; b < numBlocks; b++) {
        const slice = dataCw.slice(b * blockSize, (b + 1) * blockSize);
        dataBlocks.push(slice);
        ecBlocks.push(Array.from(rsRemainder(slice, ecPerBlock)));
      }

      const finalCw = [];
      for (let i = 0; i < blockSize; i++) {
        for (let b = 0; b < numBlocks; b++) finalCw.push(dataBlocks[b][i]);
      }
      for (let i = 0; i < ecPerBlock; i++) {
        for (let b = 0; b < numBlocks; b++) finalCw.push(ecBlocks[b][i]);
      }

      const size = version * 4 + 17;
      const mat = Array.from({ length: size }, () => new Uint8Array(size));
      const reserved = Array.from({ length: size }, () => new Uint8Array(size));

      function setModule(r, c, dark) {
        if (r < 0 || c < 0 || r >= size || c >= size) return;
        mat[r][c] = dark ? 1 : 0;
        reserved[r][c] = 1;
      }

      function drawFinder(r0, c0) {
        for (let dr = -1; dr <= 7; dr++) {
          for (let dc = -1; dc <= 7; dc++) {
            const r = r0 + dr;
            const c = c0 + dc;
            if (r < 0 || c < 0 || r >= size || c >= size) continue;
            const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
            const isBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
            const isCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
            setModule(r, c, inOuter && (isBorder || isCenter));
          }
        }
      }

      function drawAlignment(cr, cc) {
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setModule(cr + dr, cc + dc, dist !== 1);
          }
        }
      }

      drawFinder(0, 0);
      drawFinder(0, size - 7);
      drawFinder(size - 7, 0);

      // Alignment patterns
      for (let i = 0; i < align.length; i++) {
        for (let j = 0; j < align.length; j++) {
          const r = align[i];
          const c = align[j];
          if (reserved[r][c]) continue;
          drawAlignment(r, c);
        }
      }

      // Timing patterns
      for (let i = 8; i < size - 8; i++) {
        if (!reserved[6][i]) setModule(6, i, i % 2 === 0);
        if (!reserved[i][6]) setModule(i, 6, i % 2 === 0);
      }

      // Dark module + reserve format info areas
      setModule(4 * version + 9, 8, true);
      for (let i = 0; i < 9; i++) {
        if (!reserved[8][i]) reserved[8][i] = 1;
        if (!reserved[i][8]) reserved[i][8] = 1;
      }
      for (let i = size - 8; i < size; i++) {
        reserved[8][i] = 1;
        reserved[i][8] = 1;
      }

      // Place data bits in zigzag columns + apply mask 0 ((r + c) % 2 === 0)
      let bitIndex = 0;
      const totalBits = finalCw.length * 8;
      let upward = true;
      for (let col = size - 1; col > 0; col -= 2) {
        if (col === 6) col--;
        for (let step = 0; step < size; step++) {
          const r = upward ? size - 1 - step : step;
          for (let dx = 0; dx < 2; dx++) {
            const c = col - dx;
            if (reserved[r][c]) continue;
            let bit = 0;
            if (bitIndex < totalBits) {
              const cw = finalCw[bitIndex >>> 3];
              bit = (cw >>> (7 - (bitIndex & 7))) & 1;
              bitIndex++;
            }
            if ((r + c) % 2 === 0) bit ^= 1;
            mat[r][c] = bit;
          }
        }
        upward = !upward;
      }

      // Format info for ECC-L (01) + Mask 0 (000) => 15-bit BCH + XOR 0x5412 = 0x77C4 (111011111000100)
      const fmtBits = 0x77c4;
      const getFmtBit = (idx) => (fmtBits >>> (14 - idx)) & 1;

      const fmtCoordsA = [
        [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
        [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
      ];
      const fmtCoordsB = [
        [size - 1, 8], [size - 2, 8], [size - 3, 8], [size - 4, 8],
        [size - 5, 8], [size - 6, 8], [size - 7, 8], [8, size - 8],
        [8, size - 7], [8, size - 6], [8, size - 5], [8, size - 4],
        [8, size - 3], [8, size - 2], [8, size - 1],
      ];

      for (let i = 0; i < 15; i++) {
        const b = getFmtBit(i);
        mat[fmtCoordsA[i][0]][fmtCoordsA[i][1]] = b;
        mat[fmtCoordsB[i][0]][fmtCoordsB[i][1]] = b;
      }

      return mat;
    }

    function renderSvg(text) {
      const mat = buildMatrix(text);
      const n = mat.length;
      const quiet = 2;
      const full = n + quiet * 2;
      const paths = [];
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          if (mat[r][c]) {
            paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
          }
        }
      }
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="${full}" height="${full}" fill="#F7FBFF"/><path d="${paths.join('')}" fill="#051326"/></svg>`;
    }

    return { renderSvg };
  })();

  // ==================== WEB AUDIO ENGINE (AUDIO_OWNER + DUCKING + SYNTH FALLBACK) ====================

  const AudioEngine = (function () {
    let ctx = null;
    let masterGain = null;
    let bgmVolumeGain = null;
    let bgmDuckGain = null;
    let sfxVolumeGain = null;
    let unlocked = false;

    // Playlist controller (playlist.json + 2-deck crossfade + ducking).
    const bgm = window.XmasAudioController
      ? window.XmasAudioController.create({
          playlistUrl: './playlist.json',
          getContext: () => ctx,
          getOutputNode: () => bgmVolumeGain,
          getDuckGain: () => bgmDuckGain,
          resolveUrl: resolveMediaUrl,
          onTrackChange: updateTrackHud,
        })
      : null;

    function updateTrackHud(info) {
      const label = info && info.title ? info.title : '—';
      if (dom.hudTrackLabel) dom.hudTrackLabel.textContent = label;
      if (dom.hudTrackPill) {
        dom.hudTrackPill.hidden = !info || !info.title;
        if (info && info.id) dom.hudTrackPill.setAttribute('data-track', info.id);
        dom.hudTrackPill.setAttribute('data-playing', info && info.isPlaying ? 'true' : 'false');
        dom.hudTrackPill.setAttribute('data-unavailable', info && info.unavailable ? 'true' : 'false');
        dom.hudTrackPill.setAttribute('title', info && info.nextTitle ? `ถัดไป: ${info.nextTitle}` : 'BGM');
      }
    }

    function ensureContext() {
      if (ctx) return ctx;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
      masterGain = ctx.createGain();
      bgmVolumeGain = ctx.createGain();
      bgmDuckGain = ctx.createGain();
      sfxVolumeGain = ctx.createGain();

      bgmVolumeGain.connect(bgmDuckGain);
      bgmDuckGain.connect(masterGain);
      sfxVolumeGain.connect(masterGain);
      masterGain.connect(ctx.destination);

      applySettings(appState.audioSettings);
      updateUnlockBanner();
      return ctx;
    }

    function isTvOwner() {
      return (appState.audioSettings.audio_owner || 'tv') === 'tv';
    }

    function applySettings(settings) {
      const owner = (settings && settings.audio_owner) || 'tv';
      const bgmVol = clamp01(settings && typeof settings.bgm_volume === 'number' ? settings.bgm_volume : 0.7);
      const sfxVol = clamp01(settings && typeof settings.sfx_volume === 'number' ? settings.sfx_volume : 0.9);

      appState.audioSettings = {
        bgm_volume: bgmVol,
        sfx_volume: sfxVol,
        audio_owner: owner,
      };

      if (dom.hudAudioPill && dom.hudAudioLabel) {
        dom.hudAudioPill.setAttribute('data-owner', owner);
        dom.hudAudioLabel.textContent = owner === 'tv' ? 'เสียง: TV' : 'เสียง: Host (TV ปิดเสียง)';
      }

      if (ctx && masterGain && bgmVolumeGain && sfxVolumeGain) {
        const now = ctx.currentTime;
        const targetMaster = owner === 'tv' ? 1.0 : 0.0;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setValueAtTime(masterGain.gain.value, now);
        masterGain.gain.linearRampToValueAtTime(targetMaster, now + 0.18);

        // BGM level is applied by the playlist controller on each deck gain node.
        bgmVolumeGain.gain.cancelScheduledValues(now);
        bgmVolumeGain.gain.setValueAtTime(1.0, now);

        sfxVolumeGain.gain.cancelScheduledValues(now);
        sfxVolumeGain.gain.setValueAtTime(sfxVolumeGain.gain.value, now);
        sfxVolumeGain.gain.linearRampToValueAtTime(sfxVol, now + 0.18);
      }

      if (bgm) {
        bgm.setMasterVolume(bgmVol);
        if (owner !== 'tv') {
          bgm.pause();
        } else if (unlocked) {
          bgm.play();
        }
      }

      updateUnlockBanner();
    }

    function updateUnlockBanner() {
      if (!dom.audioUnlockBanner) return;
      const needsUnlock = isTvOwner() && (!ctx || ctx.state === 'suspended');
      dom.audioUnlockBanner.hidden = !needsUnlock;
    }

    function unlock() {
      const c = ensureContext();
      if (!c) {
        if (dom.audioUnlockBanner) dom.audioUnlockBanner.hidden = true;
        return Promise.resolve(false);
      }
      return c
        .resume()
        .then(function () {
          unlocked = c.state === 'running';
          updateUnlockBanner();
          if (unlocked && isTvOwner()) {
            syncSceneBgm(appState.state.current_scene);
          }
          return unlocked;
        })
        .catch(function () {
          updateUnlockBanner();
          return false;
        });
    }

    function syncSceneBgm(sceneId) {
      if (!bgm) return;
      if (!isTvOwner() || !unlocked) return;
      const scene = SCENES.indexOf(sceneId) >= 0 ? sceneId : appState.state.current_scene || 'lobby';
      const key = scene === 'costume' ? (appState.state.costume_revealed ? 'costume_reveal' : 'costume_voting') : scene;
      bgm
        .switchByScene(key, { costumeRevealed: Boolean(appState.state.costume_revealed) })
        .then(function () {
          if (unlocked && isTvOwner()) bgm.play();
        })
        .catch(function () {});
    }

    function refreshGameDuck() {
      if (!bgm) return;
      const scene = appState.state.current_scene;
      const gameActive = scene === 'game' && Boolean(appState.state.active_game);
      bgm.setSustainedDuck(gameActive);
    }

    function triggerDuckCue(durationMs, overrides) {
      if (!bgm) return;
      bgm.triggerDuck(durationMs, overrides);
    }

    function duckBgm(duckLevel, fadeMs, holdMs) {
      if (!bgm) return;
      bgm.triggerDuck(Math.max(0, holdMs || 0), { level: duckLevel });
    }

    function playSynthSfx(kind) {
      const c = ensureContext();
      if (!c || c.state !== 'running' || !isTvOwner()) return;
      const now = c.currentTime;
      const key = String(kind || '').toLowerCase();

      if (key.includes('fahh') || key.includes('gift')) {
        // Dramatic Christmas horn + shimmering winter chord ("Fahh!")
        const freqs = [261.63, 329.63, 392.0, 523.25, 659.25];
        freqs.forEach(function (f, idx) {
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = idx < 2 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(f * 0.96, now);
          osc.frequency.exponentialRampToValueAtTime(f, now + 0.09);
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.14 / (idx * 0.35 + 1), now + 0.06);
          gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);
          osc.connect(gain);
          gain.connect(sfxVolumeGain);
          osc.start(now);
          osc.stop(now + 1.5);
        });
        return;
      }

      if (key.includes('fanfare') || key.includes('reveal') || key.includes('win')) {
        const notes = [523.25, 659.25, 783.99, 1046.5];
        notes.forEach(function (freq, idx) {
          const t0 = now + idx * 0.11;
          const osc = c.createOscillator();
          const gain = c.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, t0);
          gain.gain.setValueAtTime(0.001, t0);
          gain.gain.linearRampToValueAtTime(0.18, t0 + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.65);
          osc.connect(gain);
          gain.connect(sfxVolumeGain);
          osc.start(t0);
          osc.stop(t0 + 0.7);
        });
        return;
      }

      if (key.includes('wheel') || key.includes('tick')) {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(980, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.connect(gain);
        gain.connect(sfxVolumeGain);
        osc.start(now);
        osc.stop(now + 0.055);
        return;
      }

      if (key.includes('countdown') || key.includes('buzz')) {
        const isBuzz = key.includes('buzz');
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = isBuzz ? 'sawtooth' : 'sine';
        osc.frequency.setValueAtTime(isBuzz ? 210 : 880, now);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + (isBuzz ? 0.55 : 0.14));
        osc.connect(gain);
        gain.connect(sfxVolumeGain);
        osc.start(now);
        osc.stop(now + (isBuzz ? 0.58 : 0.16));
        return;
      }

      // Default crystalline winter chime
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(784, now);
      osc.frequency.exponentialRampToValueAtTime(1174.66, now + 0.2);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.connect(gain);
      gain.connect(sfxVolumeGain);
      osc.start(now);
      osc.stop(now + 0.48);
    }

    function handleAudioEvent(payload) {
      if (!payload || !isTvOwner()) return;
      const c = ensureContext();
      if (!c) return;
      if (c.state === 'suspended') {
        updateUnlockBanner();
        return;
      }

      const shouldDuck = payload.duck_bgm !== false;
      const duckLevel = typeof payload.duck_level === 'number' ? payload.duck_level : 0.2;
      const fadeMs = typeof payload.fade_ms === 'number' ? payload.fade_ms : 250;
      const title = payload.title || payload.trigger_source || 'chime';

      if (shouldDuck) {
        duckBgm(duckLevel, fadeMs, 1900);
      }

      if (payload.file_url) {
        const url = resolveMediaUrl(payload.file_url);
        fetch(url)
          .then(function (resp) {
            if (!resp.ok) throw new Error('Audio fetch ' + resp.status);
            return resp.arrayBuffer();
          })
          .then(function (buf) {
            return c.decodeAudioData(buf);
          })
          .then(function (decoded) {
            if (!isTvOwner()) return;
            const src = c.createBufferSource();
            src.buffer = decoded;
            src.connect(sfxVolumeGain);
            if (shouldDuck && decoded.duration > 0) {
              duckBgm(duckLevel, fadeMs, Math.ceil(decoded.duration * 1000) + 150);
            }
            src.start(0);
          })
          .catch(function () {
            playSynthSfx(title);
          });
      } else {
        playSynthSfx(title);
      }
    }

    function clamp01(v) {
      if (Number.isNaN(v)) return 0;
      return Math.max(0, Math.min(1, v));
    }

    return {
      unlock,
      applySettings,
      syncSceneBgm,
      refreshGameDuck,
      triggerDuckCue,
      handleAudioEvent,
      playSynthSfx,
      updateUnlockBanner,
      getBgController: function () {
        return bgm;
      },
    };
  })();

  window.__tvStageUnlockAudio = function () {
    return AudioEngine.unlock();
  };
  window.__tvAudioController = AudioEngine.getBgController();

  // ==================== SCENE RENDERING ====================

  function setActiveScene(sceneId) {
    const idx = SCENES.indexOf(sceneId);
    const safeIdx = idx >= 0 ? idx : 0;
    const canonicalScene = SCENES[safeIdx];
    const prevScene = appState.state.current_scene;
    appState.state.current_scene = canonicalScene;

    if (dom.root) dom.root.setAttribute('data-scene', canonicalScene);
    if (dom.sceneTrack) dom.sceneTrack.style.setProperty('--scene-index', String(safeIdx));

    dom.hudScenePills.forEach(function (pill) {
      pill.classList.toggle('active', pill.getAttribute('data-pill') === canonicalScene);
    });

    // Clear off-scene crimson pulse & gift overlay when switching scenes
    if (canonicalScene !== 'game' && dom.crimsonPulse) {
      dom.crimsonPulse.classList.remove('active');
    }
    if (canonicalScene !== 'gift' && dom.giftRevealOverlay) {
      dom.giftRevealOverlay.hidden = true;
    }

    // RAM hygiene on TCL 40S5K_N (1 GB): release off-scene large spotlight image textures
    if (prevScene === 'photobooth' && canonicalScene !== 'photobooth' && dom.photoSpotlightImg) {
      dom.photoSpotlightImg.removeAttribute('src');
    }
    if (prevScene === 'memory' && canonicalScene !== 'memory' && dom.memoryAttachmentImg) {
      dom.memoryAttachmentImg.removeAttribute('src');
    }

    if (canonicalScene === 'photobooth') renderPhotobooth();
    if (canonicalScene === 'memory') renderMemory();
    if (canonicalScene === 'gift') renderGift();

    AudioEngine.syncSceneBgm(canonicalScene);
    AudioEngine.refreshGameDuck();
  }

  function renderLobby() {
    if (dom.hudEventTitle) dom.hudEventTitle.textContent = appState.room.event_title || 'คืนแห่งความทรงจำ';
    if (dom.hudRoomCode) dom.hudRoomCode.textContent = appState.room.room_code || ROOM_CODE;
    if (dom.lobbyRoomCode) dom.lobbyRoomCode.textContent = appState.room.room_code || ROOM_CODE;
    if (dom.lobbyJoinUrl) dom.lobbyJoinUrl.textContent = PLAY_JOIN_URL;

    if (dom.lobbyQrBox && !dom.lobbyQrBox.dataset.renderedUrl) {
      dom.lobbyQrBox.innerHTML = QRCodeSvg.renderSvg(PLAY_JOIN_URL);
      dom.lobbyQrBox.dataset.renderedUrl = PLAY_JOIN_URL;
    }

    const list = appState.participants || [];
    if (dom.lobbyCount) dom.lobbyCount.textContent = String(list.length);

    if (!dom.lobbyRosterGrid) return;
    if (list.length === 0) {
      dom.lobbyRosterGrid.innerHTML =
        '<div class="roster-chip"><div class="roster-avatar">❄</div><div class="roster-info"><span class="roster-name">รอผู้ร่วมงานสแกน QR...</span><span class="roster-role">พร้อมเช็กอิน</span></div></div>';
      return;
    }

    dom.lobbyRosterGrid.innerHTML = list
      .slice(0, 16)
      .map(function (p) {
        const isHost = p.role === 'host';
        const roleLabel = isHost ? '★ โฮสต์ผู้จัดงาน' : '● เชื่อมต่อแล้ว';
        return (
          '<div class="roster-chip">' +
          `<div class="roster-avatar${isHost ? ' is-host' : ''}">${escHtml(initialChar(p.display_name))}</div>` +
          '<div class="roster-info">' +
          `<span class="roster-name">${escHtml(p.display_name)}</span>` +
          `<span class="roster-role${isHost ? ' is-host' : ''}">${roleLabel}</span>` +
          '</div>' +
          '</div>'
        );
      })
      .join('');
  }

  function renderCostume() {
    const revealed = Boolean(appState.state.costume_revealed);
    const entries = appState.costumeEntries || [];
    const leaderboard = Array.isArray(appState.costumeLeaderboard) ? appState.costumeLeaderboard : [];

    if (dom.costumeEntryCount) dom.costumeEntryCount.textContent = String(entries.length);

    if (!revealed) {
      // HARD RULE: NEVER display star scores, averages, or rankings when costume_revealed === false
      if (dom.costumeStateBadge) {
        dom.costumeStateBadge.className = 'slab-badge badge-ice';
        dom.costumeStateBadge.textContent = '❄ กำลังลงคะแนน • ปิดผนึกคะแนน';
      }
      if (dom.costumeTotalVotesLabel) {
        const votesSum = appState.totalCostumeVotes || entries.reduce((acc, e) => acc + (Number(e.vote_count) || 0), 0);
        dom.costumeTotalVotesLabel.textContent = `โหวตสะสม ${votesSum} ครั้ง (ซ่อนคะแนนดาว)`;
      }
      if (dom.costumeLockedView) dom.costumeLockedView.hidden = false;
      if (dom.costumeRevealedView) dom.costumeRevealedView.hidden = true;

      if (!dom.costumeChecklistGrid) return;
      if (entries.length === 0) {
        dom.costumeChecklistGrid.innerHTML =
          '<div class="costume-locked-card"><div class="costume-card-left"><div class="costume-thumb-badge">🎭</div><div><div class="costume-entry-name">รอส่งรายชื่อชุดแฟนซี</div><div class="costume-entry-owner">เปิดมือถือแล้วลงทะเบียนชุดของคุณได้เลย</div></div></div></div>';
        return;
      }

      dom.costumeChecklistGrid.innerHTML = entries
        .map(function (entry) {
          const vCount = Number(entry.vote_count) || 0;
          const badge = entry.image_url
            ? `<img src="${escHtml(resolveMediaUrl(entry.image_url))}" alt="" decoding="async" />`
            : escHtml(initialChar(entry.participant_name));
          return (
            '<div class="costume-locked-card">' +
            '<div class="costume-card-left">' +
            `<div class="costume-thumb-badge">${badge}</div>` +
            '<div style="min-width:0">' +
            `<div class="costume-entry-name">${escHtml(entry.costume_name)}</div>` +
            `<div class="costume-entry-owner">${escHtml(entry.participant_name)}</div>` +
            '</div>' +
            '</div>' +
            `<div class="costume-vote-progress-pill">${vCount > 0 ? '✓ โหวตแล้ว ' + vCount + ' คน' : 'รอรับโหวต'}</div>` +
            '</div>'
          );
        })
        .join('');
      return;
    }

    // Revealed state: fractured-ice podium + bar chart
    if (dom.costumeStateBadge) {
      dom.costumeStateBadge.className = 'slab-badge badge-gold';
      dom.costumeStateBadge.textContent = '★ เฉลยผลโหวตชุดแฟนซีอย่างเป็นทางการ';
    }
    if (dom.costumeTotalVotesLabel) {
      dom.costumeTotalVotesLabel.textContent = 'ปลดผนึกน้ำแข็งแล้ว • จัดอันดับตามคะแนนเฉลี่ย';
    }
    if (dom.costumeLockedView) dom.costumeLockedView.hidden = true;
    if (dom.costumeRevealedView) dom.costumeRevealedView.hidden = false;

    const sorted = leaderboard.slice().sort((a, b) => (a.rank || 99) - (b.rank || 99));
    const winner = sorted[0];

    if (dom.costumeWinnerSlab) {
      if (winner) {
        const avatarInner = winner.image_url
          ? `<img src="${escHtml(resolveMediaUrl(winner.image_url))}" alt="" decoding="async" />`
          : escHtml(initialChar(winner.participant_name));
        dom.costumeWinnerSlab.innerHTML =
          '<div class="winner-crown" aria-hidden="true">👑</div>' +
          '<div class="slab-badge badge-gold">อันดับ 1 • Best Costume 2026</div>' +
          `<div class="winner-avatar-ring">${avatarInner}</div>` +
          `<div class="winner-name">${escHtml(winner.participant_name)}</div>` +
          `<div class="winner-costume">${escHtml(winner.costume_name)}</div>` +
          `<div class="winner-score-badge">★ ${Number(winner.avg_stars || 0).toFixed(2)} / 5.00</div>`;
      } else {
        dom.costumeWinnerSlab.innerHTML = '<div class="headline-lg">ยังไม่มีผลคะแนน</div>';
      }
    }

    if (dom.costumeBarList) {
      dom.costumeBarList.innerHTML = sorted
        .slice(0, 6)
        .map(function (item, idx) {
          const avg = Number(item.avg_stars || 0);
          const ratio = Math.max(0.06, Math.min(1, avg / 5)).toFixed(3);
          const rank = item.rank || idx + 1;
          return (
            '<div class="costume-bar-row">' +
            '<div class="costume-bar-header">' +
            `<div class="costume-bar-title"><span class="rank-num">#${rank}</span>${escHtml(item.participant_name)} — ${escHtml(item.costume_name)}</div>` +
            `<div class="costume-bar-score">★ ${avg.toFixed(2)} (${Number(item.vote_count || 0)} โหวต)</div>` +
            '</div>' +
            '<div class="costume-bar-track">' +
            `<div class="costume-bar-fill${rank === 1 ? ' is-first' : ''}" style="--bar-ratio:${ratio}"></div>` +
            '</div>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  function renderGame(animateWord) {
    const activeGame = appState.state.active_game || 'headbanz';
    const isWheel = activeGame === 'wheel';
    const isBlindhit = activeGame === 'blindhit';

    if (dom.gameArenaView) dom.gameArenaView.hidden = isWheel;
    if (dom.gameWheelView) dom.gameWheelView.hidden = !isWheel;

    if (isWheel) {
      renderWheelSvg();
      return;
    }

    if (dom.gameModeBadge) {
      dom.gameModeBadge.textContent = GAME_LABELS[activeGame] || GAME_LABELS.headbanz;
    }
    if (dom.gameRoundMeta) {
      dom.gameRoundMeta.textContent = `เวลาต่อรอบ ${appState.state.round_seconds || 60} วินาที`;
    }

    if (dom.gameWordStage) dom.gameWordStage.hidden = isBlindhit;
    if (dom.gameBlindhitStage) dom.gameBlindhitStage.hidden = !isBlindhit;

    if (isBlindhit) {
      const p1 = (appState.participants[0] && appState.participants[0].display_name) || 'ผู้ท้าชิง A';
      const p2 = (appState.participants[1] && appState.participants[1].display_name) || 'ผู้ท้าชิง B';
      if (dom.blindhitP1) dom.blindhitP1.textContent = p1;
      if (dom.blindhitP2) dom.blindhitP2.textContent = p2;
    } else {
      const wordText = appState.state.active_word || 'รอโฮสต์สุ่มคำถัดไป...';
      if (dom.gameActiveWord) {
        dom.gameActiveWord.textContent = wordText;
        if (animateWord) {
          dom.gameActiveWord.classList.remove('pop-in');
          void dom.gameActiveWord.offsetWidth;
          dom.gameActiveWord.classList.add('pop-in');
        }
      }
      if (dom.gameWordCategory) {
        dom.gameWordCategory.textContent = appState.game.activeWordCategory
          ? `หมวดหมู่: ${appState.game.activeWordCategory}`
          : activeGame === 'lipread'
          ? 'โหมดอ่านปาก • ห้ามออกเสียง!'
          : 'คำใบ้บนเวที • ใบ้ให้เพื่อนทายถูก!';
      }
      if (dom.gameWordHelper) {
        dom.gameWordHelper.textContent =
          activeGame === 'lipread'
            ? 'ใส่หูฟังเปิดเพลงดังๆ แล้วอ่านปากเพื่อนให้ทันก่อนหมดเวลา!'
            : 'ช่วยกันใบ้ห้ามพูดคำต้องห้าม • ใครแพ้เตรียมหมุนวงล้อบทลงโทษ!';
      }
    }

    updateGameTimerDisplay();
  }

  function updateGameTimerDisplay() {
    if (!dom.gameTimerValue || !dom.gameTimerSlab) return;
    const isGameScene = appState.state.current_scene === 'game';
    const activeGame = appState.state.active_game || 'headbanz';
    const endAtStr = appState.state.timer_end_at;

    if (!endAtStr || activeGame === 'wheel') {
      const sec = Math.max(0, Number(appState.state.round_seconds || 60));
      dom.gameTimerValue.textContent = formatMmSs(sec);
      dom.gameTimerSlab.setAttribute('data-urgency', 'normal');
      if (dom.crimsonPulse) dom.crimsonPulse.classList.remove('active');
      if (dom.gameWordFrost) dom.gameWordFrost.classList.remove('frost-heavy');
      appState.lastCountdownTickSec = null;
      return;
    }

    const endMs = Date.parse(endAtStr);
    if (Number.isNaN(endMs)) return;

    const remainingMs = endMs - Date.now();
    const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
    dom.gameTimerValue.textContent = formatMmSs(remainingSec);

    if (remainingMs <= 0) {
      dom.gameTimerSlab.setAttribute('data-urgency', 'expired');
      if (dom.crimsonPulse) dom.crimsonPulse.classList.remove('active');
      if (dom.gameWordFrost) dom.gameWordFrost.classList.add('frost-heavy');
      if (isGameScene && appState.expiredTriggeredForEndAt !== endAtStr) {
        appState.expiredTriggeredForEndAt = endAtStr;
        AudioEngine.playSynthSfx('buzz');
      }
    } else if (remainingSec <= 10) {
      dom.gameTimerSlab.setAttribute('data-urgency', 'warning');
      if (dom.crimsonPulse) dom.crimsonPulse.classList.toggle('active', isGameScene);
      if (dom.gameWordFrost) dom.gameWordFrost.classList.remove('frost-heavy');
      if (isGameScene && remainingSec <= 5 && appState.lastCountdownTickSec !== remainingSec) {
        appState.lastCountdownTickSec = remainingSec;
        AudioEngine.playSynthSfx('countdown');
      }
    } else {
      dom.gameTimerSlab.setAttribute('data-urgency', 'normal');
      if (dom.crimsonPulse) dom.crimsonPulse.classList.remove('active');
      if (dom.gameWordFrost) dom.gameWordFrost.classList.remove('frost-heavy');
      appState.lastCountdownTickSec = null;
    }
  }

  function formatMmSs(totalSec) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function renderWheelSvg() {
    if (!dom.wheelSvg) return;
    const activePenalties = (appState.game.penalties || []).filter((p) => p.is_active !== false);
    const slices = activePenalties.length > 0 ? activePenalties : DEFAULT_PENALTIES;
    const count = slices.length;
    const cx = 250;
    const cy = 250;
    const r = 240;
    const sliceAngle = 360 / count;

    const svgParts = [];
    for (let i = 0; i < count; i++) {
      const startDeg = i * sliceAngle - 90;
      const endDeg = (i + 1) * sliceAngle - 90;
      const startRad = (startDeg * Math.PI) / 180;
      const endRad = (endDeg * Math.PI) / 180;

      const x1 = cx + r * Math.cos(startRad);
      const y1 = cy + r * Math.sin(startRad);
      const x2 = cx + r * Math.cos(endRad);
      const y2 = cy + r * Math.sin(endRad);
      const largeArc = sliceAngle > 180 ? 1 : 0;
      const color = slices[i].slice_color || DEFAULT_PENALTIES[i % DEFAULT_PENALTIES.length].slice_color;

      svgParts.push(
        `<path d="M${cx},${cy} L${x1.toFixed(2)},${y1.toFixed(2)} A${r},${r} 0 ${largeArc},1 ${x2.toFixed(2)},${y2.toFixed(2)} Z" fill="${escHtml(color)}" stroke="#E6F7FF" stroke-width="2.5"/>`
      );

      const midDeg = startDeg + sliceAngle / 2;
      const label = slices[i].title.length > 18 ? slices[i].title.slice(0, 17) + '…' : slices[i].title;
      svgParts.push(
        `<g transform="rotate(${midDeg.toFixed(2)} ${cx} ${cy})">` +
        `<text x="${cx + 138}" y="${cy + 7}" fill="#F7FBFF" font-family="Kanit, sans-serif" font-size="18" font-weight="600" text-anchor="middle">${escHtml(label)}</text>` +
        '</g>'
      );
    }

    dom.wheelSvg.innerHTML = svgParts.join('');

    if (dom.wheelLegend) {
      dom.wheelLegend.innerHTML = slices
        .map(function (s, i) {
          const color = s.slice_color || DEFAULT_PENALTIES[i % DEFAULT_PENALTIES.length].slice_color;
          return `<div class="legend-item"><span class="legend-swatch" style="background:${escHtml(color)}"></span><span>${escHtml(s.title)}</span></div>`;
        })
        .join('');
    }
  }

  function triggerWheelSpin(payload) {
    appState.state.active_game = 'wheel';
    renderGame(false);
    AudioEngine.refreshGameDuck();

    if (appState.wheelLandingTimer) clearTimeout(appState.wheelLandingTimer);
    appState.wheelTickTimers.forEach(clearTimeout);
    appState.wheelTickTimers = [];

    const totalSlices = Math.max(1, Number(payload.total_slices) || (appState.game.penalties || DEFAULT_PENALTIES).length);
    const sliceIndex = Number(payload.slice_index) || 0;
    const sliceDeg = 360 / totalSlices;
    // Align selected slice center with top pointer (0 deg) when rotating clockwise
    const targetMod = (360 - (sliceIndex * sliceDeg + sliceDeg / 2) + 360) % 360;
    const baseTurns = Math.floor(appState.wheelCumulativeDeg / 360) * 360;
    const extraTurns = 6 * 360;
    const nextAngle = baseTurns + extraTurns + targetMod;
    appState.wheelCumulativeDeg = nextAngle;

    const loserName = findParticipantName(payload.loser_participant_id);
    if (dom.wheelLoserRow && dom.wheelLoserName) {
      if (loserName) {
        dom.wheelLoserName.textContent = loserName;
        dom.wheelLoserRow.hidden = false;
      } else {
        dom.wheelLoserRow.hidden = true;
      }
    }

    if (dom.wheelResultCard && dom.wheelResultStatus && dom.wheelResultTitle) {
      dom.wheelResultCard.setAttribute('data-state', 'spinning');
      dom.wheelResultStatus.textContent = '❄ กำลังหมุนวงล้อชะตากรรม...';
      dom.wheelResultTitle.textContent = 'ลุ้นบทลงโทษคริสต์มาส!';
    }

    if (dom.wheelRotor) {
      dom.wheelRotor.style.transform = `rotate(${nextAngle.toFixed(2)}deg)`;
    }

    // Decelerating tick SFX cues during spin
    const tickScheduleMs = [120, 260, 420, 620, 860, 1140, 1480, 1880, 2360, 2940, 3620, 4380];
    tickScheduleMs.forEach(function (ms) {
      const tid = setTimeout(function () {
        if (appState.state.current_scene === 'game') {
          AudioEngine.playSynthSfx('wheelTick');
        }
      }, ms);
      appState.wheelTickTimers.push(tid);
    });

    appState.wheelLandingTimer = setTimeout(function () {
      if (dom.wheelResultCard && dom.wheelResultStatus && dom.wheelResultTitle) {
        dom.wheelResultCard.setAttribute('data-state', 'landed');
        dom.wheelResultStatus.textContent = '🎯 บทลงโทษที่ได้รับคือ...';
        dom.wheelResultTitle.textContent = payload.title || 'บทลงโทษพิเศษ!';
      }
      if (appState.state.current_scene === 'game') {
        AudioEngine.playSynthSfx('fanfare');
      }
    }, WHEEL_SPIN_MS);
  }

  function renderPhotobooth() {
    // HARD CONSENT GATE: Strictly show ONLY show_on_tv === true photos
    const consented = (appState.photos || []).filter(function (p) {
      return p && p.show_on_tv === true && Boolean(p.object_url);
    });

    if (dom.photoConsentedCount) dom.photoConsentedCount.textContent = String(consented.length);

    if (consented.length === 0) {
      if (dom.photoEmptyState) dom.photoEmptyState.hidden = false;
      if (dom.photoWallContent) dom.photoWallContent.hidden = true;
      if (dom.photoSpotlightImg) dom.photoSpotlightImg.removeAttribute('src');
      return;
    }

    if (dom.photoEmptyState) dom.photoEmptyState.hidden = true;
    if (dom.photoWallContent) dom.photoWallContent.hidden = false;

    let spotlight = consented.find((p) => p.photo_id === appState.spotlightPhotoId) || consented[0];
    appState.spotlightPhotoId = spotlight.photo_id;

    const is4Cut = spotlight.mode === '4cut';
    if (dom.photoSpotlightWrap) {
      dom.photoSpotlightWrap.setAttribute('data-mode', is4Cut ? '4cut' : 'single');
    }
    if (dom.photoSpotlightFrame) {
      dom.photoSpotlightFrame.src = is4Cut
        ? '/assets-baked/photobooth-frame-4cut.png'
        : '/assets-baked/photobooth-frame-single.png';
    }
    if (dom.photoSpotlightImg && appState.state.current_scene === 'photobooth') {
      dom.photoSpotlightImg.src = resolveMediaUrl(spotlight.object_url);
    }
    if (dom.photoSpotlightUploader) {
      dom.photoSpotlightUploader.textContent = `โดย ${spotlight.uploader_name || 'ผู้ร่วมงาน'}`;
    }
    if (dom.photoSpotlightMode) {
      dom.photoSpotlightMode.textContent = is4Cut ? '4-Cut Strip' : 'Single Polaroid';
    }

    if (dom.photoGalleryGrid) {
      dom.photoGalleryGrid.innerHTML = consented
        .slice(0, 6)
        .map(function (photo) {
          const isCurrent = photo.photo_id === spotlight.photo_id;
          const thumbSrc = resolveMediaUrl(photo.thumb_url || photo.object_url);
          return (
            `<div class="polaroid-tile${isCurrent ? ' is-spotlight' : ''}">` +
            `<img src="${escHtml(thumbSrc)}" alt="" decoding="async" loading="lazy" />` +
            '<div class="polaroid-caption">' +
            `<span>${escHtml(photo.uploader_name || 'ผู้ร่วมงาน')}</span>` +
            `<span>${photo.mode === '4cut' ? '4-Cut' : 'Single'}</span>` +
            '</div>' +
            '</div>'
          );
        })
        .join('');
    }
  }

  function cyclePhotoboothSpotlight() {
    if (appState.state.current_scene !== 'photobooth') return;
    const consented = (appState.photos || []).filter((p) => p && p.show_on_tv === true && Boolean(p.object_url));
    if (consented.length <= 1) return;
    const curIdx = consented.findIndex((p) => p.photo_id === appState.spotlightPhotoId);
    const nextIdx = (curIdx + 1) % consented.length;
    appState.spotlightPhotoId = consented[nextIdx].photo_id;
    renderPhotobooth();
  }

  function renderGift() {
    const budget = Number(appState.settings.gift_budget_thb || 300);
    const hintsEnabled = Boolean(appState.settings.enable_gift_hint);

    if (dom.giftBudgetLabel) {
      dom.giftBudgetLabel.textContent = hintsEnabled
        ? `งบ ${budget} บาท`
        : `งบ ${budget} บาท • ปิดผนึกไร้คำใบ้`;
    }

    const draws = (appState.giftBatch && Array.isArray(appState.giftBatch.draws) && appState.giftBatch.draws.length > 0)
      ? appState.giftBatch.draws
      : (appState.giftBoxes || []).map(function (b, idx) {
          return {
            draw_id: b.box_id || `box-${idx + 1}`,
            box_id: b.box_id,
            box_number: b.box_number || idx + 1,
            open_order: idx + 1,
            reveal_state: 'pending',
            giver_name: null,
            receiver_name: null,
          };
        });

    const openedCount = draws.filter((d) => d.reveal_state === 'opened').length;
    if (dom.giftOpenedCount) dom.giftOpenedCount.textContent = String(openedCount);
    if (dom.giftTotalCount) dom.giftTotalCount.textContent = String(draws.length);

    if (!dom.giftCarouselTrack) return;
    if (draws.length === 0) {
      dom.giftCarouselTrack.innerHTML =
        '<div class="gift-box-card"><div class="gift-box-number">#?</div><div class="gift-box-emblem">🎁</div><div class="gift-box-status">รอโฮสต์สุ่มจับฉลาก</div></div>';
      dom.giftCarouselTrack.style.setProperty('--gift-offset', '0px');
      return;
    }

    let focusIdx = draws.findIndex((d) => d.draw_id === appState.focusedGiftDrawId);
    if (focusIdx < 0) {
      const nextPending = draws.findIndex((d) => d.reveal_state !== 'opened');
      focusIdx = nextPending >= 0 ? nextPending : draws.length - 1;
    }

    dom.giftCarouselTrack.innerHTML = draws
      .map(function (d, idx) {
        const isOpened = d.reveal_state === 'opened';
        const isActive = idx === focusIdx;
        // HARD HINT GATE: Never render hint_text when enable_gift_hint === false
        const pairHtml = isOpened
          ? `<div class="gift-box-pair">${escHtml(d.giver_name || '—')} ➔ <strong style="color:var(--gold)">${escHtml(d.receiver_name || '—')}</strong></div>`
          : '<div class="gift-box-pair" style="color:var(--ink-muted)">ปริศนาใต้น้ำแข็ง</div>';
        return (
          `<div class="gift-box-card${isOpened ? ' is-opened' : ''}${isActive ? ' is-active' : ''}">` +
          '<div class="ice-frost-corner" aria-hidden="true"></div>' +
          `<div class="gift-box-number">#${escHtml(d.box_number)}</div>` +
          `<div class="gift-box-emblem" aria-hidden="true">${isOpened ? '✨' : '🎁'}</div>` +
          `<div class="gift-box-status">${isOpened ? 'เปิดผนึกแล้ว' : 'ปิดผนึกน้ำแข็ง'}</div>` +
          pairHtml +
          '</div>'
        );
      })
      .join('');

    // Smooth GPU horizontal carousel centering
    const cardPitch = 344;
    const viewportWidth = dom.giftCarouselTrack.parentElement ? dom.giftCarouselTrack.parentElement.clientWidth : 1700;
    const totalWidth = draws.length * cardPitch;
    let offsetPx = 0;
    if (totalWidth > viewportWidth) {
      const centerTarget = focusIdx * cardPitch - (viewportWidth / 2 - 160);
      const maxScroll = Math.max(0, totalWidth - viewportWidth + 24);
      offsetPx = -Math.max(0, Math.min(maxScroll, centerTarget));
    }
    dom.giftCarouselTrack.style.setProperty('--gift-offset', `${offsetPx.toFixed(0)}px`);

    if (dom.giftCarouselCaption) {
      if (openedCount === draws.length && draws.length > 0) {
        dom.giftCarouselCaption.textContent = '✨ เปิดของขวัญครบทุกกล่องแล้ว! สุขสันต์วันคริสต์มาสทุกคน';
      } else if (openedCount > 0) {
        dom.giftCarouselCaption.textContent = `เปิดไปแล้ว ${openedCount} จาก ${draws.length} กล่อง • เตรียมลุ้นกล่องถัดไป!`;
      } else {
        dom.giftCarouselCaption.textContent = 'กล่องของขวัญทั้งหมดถูกปิดผนึกไร้คำใบ้ • รอโฮสต์กดเปิดทีละกล่อง';
      }
    }
  }

  function showGiftRevealOverlay(payload) {
    if (!dom.giftRevealOverlay) return;
    if (dom.giftRevealBoxNum) dom.giftRevealBoxNum.textContent = String(payload.box_number || '?');
    if (dom.giftRevealGiver) dom.giftRevealGiver.textContent = payload.giver_name || 'ผู้มอบของขวัญ';
    if (dom.giftRevealReceiver) dom.giftRevealReceiver.textContent = payload.receiver_name || 'ผู้โชคดี';
    if (dom.giftRevealOrder) dom.giftRevealOrder.textContent = String(payload.open_order || 1);

    dom.giftRevealOverlay.hidden = false;

    if (appState.giftOverlayTimer) clearTimeout(appState.giftOverlayTimer);
    appState.giftOverlayTimer = setTimeout(function () {
      if (dom.giftRevealOverlay) dom.giftRevealOverlay.hidden = true;
    }, GIFT_OVERLAY_MS);
  }

  function renderMemory() {
    const all = appState.memories || [];
    const shown = all.filter((m) => m && m.is_shown === true);

    if (dom.memoryShownCount) dom.memoryShownCount.textContent = String(shown.length);
    if (dom.memoryTotalCount) dom.memoryTotalCount.textContent = String(all.length);

    if (shown.length === 0) {
      if (dom.memoryEmptyState) dom.memoryEmptyState.hidden = false;
      if (dom.memorySpotlightCard) dom.memorySpotlightCard.hidden = true;
      if (dom.memoryAttachmentImg) dom.memoryAttachmentImg.removeAttribute('src');
      if (dom.memoryStrip) dom.memoryStrip.innerHTML = '';
      return;
    }

    if (dom.memoryEmptyState) dom.memoryEmptyState.hidden = true;
    if (dom.memorySpotlightCard) dom.memorySpotlightCard.hidden = false;

    let current = shown.find((m) => m.memory_id === appState.activeMemoryId);
    if (!current) {
      // Pick the most recently shown memory
      const byShownAt = shown.slice().sort(function (a, b) {
        const ta = a.shown_at ? Date.parse(a.shown_at) : 0;
        const tb = b.shown_at ? Date.parse(b.shown_at) : 0;
        return tb - ta || (b.display_order || 0) - (a.display_order || 0);
      });
      current = byShownAt[0];
      appState.activeMemoryId = current.memory_id;
    }

    // HARD ATTRIBUTION RULE: Mandatory author name on every Memory Wall card
    const authorName = (current.author_name && String(current.author_name).trim()) || 'สมาชิกในงาน';
    if (dom.memoryQuoteText) dom.memoryQuoteText.textContent = current.message || '';
    if (dom.memoryAuthorName) dom.memoryAuthorName.textContent = authorName;
    if (dom.memoryAuthorAvatar) dom.memoryAuthorAvatar.textContent = initialChar(authorName);

    const firstAtt =
      Array.isArray(current.attachments) && current.attachments.length > 0 && current.attachments[0].object_url
        ? current.attachments[0]
        : null;

    if (dom.memorySpotlightBody && dom.memoryAttachmentCol && dom.memoryAttachmentImg) {
      if (firstAtt && appState.state.current_scene === 'memory') {
        dom.memorySpotlightBody.setAttribute('data-has-photo', 'true');
        dom.memoryAttachmentCol.hidden = false;
        dom.memoryAttachmentImg.src = resolveMediaUrl(firstAtt.object_url);
      } else if (firstAtt) {
        dom.memorySpotlightBody.setAttribute('data-has-photo', 'true');
        dom.memoryAttachmentCol.hidden = false;
      } else {
        dom.memorySpotlightBody.setAttribute('data-has-photo', 'false');
        dom.memoryAttachmentCol.hidden = true;
        dom.memoryAttachmentImg.removeAttribute('src');
      }
    }

    if (dom.memoryStrip) {
      dom.memoryStrip.innerHTML = shown
        .slice(-8)
        .map(function (m) {
          const isCur = m.memory_id === current.memory_id;
          const who = (m.author_name && String(m.author_name).trim()) || 'สมาชิก';
          return `<span class="memory-chip${isCur ? ' is-current' : ''}">❄ ${escHtml(who)}</span>`;
        })
        .join('');
    }
  }

  function renderAll() {
    renderLobby();
    renderCostume();
    renderGame(false);
    renderPhotobooth();
    renderGift();
    renderMemory();
    setActiveScene(appState.state.current_scene || 'lobby');
  }

  // ==================== SNAPSHOT & EVENT APPLICATION ====================

  function hydrateSnapshot(snap) {
    if (!snap || typeof snap !== 'object') return;

    if (snap.room) appState.room = snap.room;
    if (snap.state) appState.state = Object.assign({}, appState.state, snap.state);
    if (snap.settings) appState.settings = Object.assign({}, appState.settings, snap.settings);
    if (Array.isArray(snap.participants)) appState.participants = snap.participants;
    if (Array.isArray(snap.costume_entries)) appState.costumeEntries = snap.costume_entries;
    appState.costumeLeaderboard = snap.state && snap.state.costume_revealed ? snap.costume_leaderboard || [] : null;

    if (snap.game) {
      appState.game.words = Array.isArray(snap.game.words) ? snap.game.words : [];
      if (Array.isArray(snap.game.penalties) && snap.game.penalties.length > 0) {
        appState.game.penalties = snap.game.penalties;
      }
      appState.game.recent_rounds = Array.isArray(snap.game.recent_rounds) ? snap.game.recent_rounds : [];
    }

    if (Array.isArray(snap.photos)) {
      appState.photos = snap.photos.filter((p) => p && p.show_on_tv === true);
    }
    if (Array.isArray(snap.gift_boxes)) appState.giftBoxes = snap.gift_boxes;
    appState.giftBatch = snap.gift_batch || null;
    if (Array.isArray(snap.memories)) appState.memories = snap.memories;
    if (Array.isArray(snap.audio_tracks)) appState.audioTracks = snap.audio_tracks;
    if (Array.isArray(snap.scene_bgm_map)) appState.sceneBgmMap = snap.scene_bgm_map;
    if (snap.audio_settings) AudioEngine.applySettings(snap.audio_settings);

    if (typeof snap.latest_event_seq === 'number' && snap.latest_event_seq > appState.lastEventSeq) {
      appState.lastEventSeq = snap.latest_event_seq;
    }

    renderAll();
  }

  function applyRoomEvent(envelope, isReplay) {
    if (!envelope || typeof envelope !== 'object') return;
    const seq = Number(envelope.event_seq || 0);
    const type = envelope.event_type;
    const payload = envelope.payload || {};

    if (type === 'hello') {
      const serverSeq = Number(payload.latest_event_seq || seq || 0);
      if (serverSeq > appState.lastEventSeq) {
        SyncClient.catchUpAfterSeq();
      }
      return;
    }
    if (type === 'pong') {
      return;
    }
    if (type === 'resync_required') {
      SyncClient.catchUpAfterSeq(true);
      return;
    }

    // Strictly monotonic event deduplication
    if (seq > 0) {
      if (seq <= appState.lastEventSeq) return;
      appState.lastEventSeq = seq;
    }

    switch (type) {
      case 'participant_joined': {
        const exists = appState.participants.some((p) => p.participant_id === payload.participant_id);
        if (!exists && payload.participant_id) {
          appState.participants.push({
            participant_id: payload.participant_id,
            display_name: payload.display_name || 'ผู้ร่วมงาน',
            role: payload.role || 'player',
            avatar_url: payload.avatar_url || null,
          });
          renderLobby();
        }
        break;
      }

      case 'participant_updated': {
        const p = appState.participants.find((x) => x.participant_id === payload.participant_id);
        if (p) {
          if (payload.display_name) p.display_name = payload.display_name;
          renderLobby();
        }
        break;
      }

      case 'participant_removed': {
        const idx = appState.participants.findIndex((x) => x.participant_id === payload.participant_id);
        if (idx >= 0) {
          appState.participants.splice(idx, 1);
          renderLobby();
        }
        break;
      }

      case 'scene_changed': {
        if (payload.current_scene) {
          appState.state.state_version = payload.state_version || appState.state.state_version;
          setActiveScene(payload.current_scene);
        }
        break;
      }

      case 'costume_entry_updated': {
        const idx = appState.costumeEntries.findIndex((e) => e.entry_id === payload.entry_id || e.participant_id === payload.participant_id);
        const updated = {
          entry_id: payload.entry_id,
          participant_id: payload.participant_id,
          participant_name: payload.participant_name || findParticipantName(payload.participant_id) || 'ผู้เข้าประกวด',
          costume_name: payload.costume_name || '',
          asset_id: payload.asset_id || null,
          image_url: payload.image_url || null,
          submitted_at: payload.submitted_at || null,
          vote_count: idx >= 0 ? appState.costumeEntries[idx].vote_count || 0 : 0,
        };
        if (idx >= 0) appState.costumeEntries[idx] = updated;
        else appState.costumeEntries.push(updated);
        renderCostume();
        break;
      }

      case 'costume_vote_updated': {
        // Only vote counts are broadcast — zero stars/scores!
        const entry = appState.costumeEntries.find((e) => e.entry_id === payload.entry_id);
        if (entry && typeof payload.entry_vote_count === 'number') {
          entry.vote_count = payload.entry_vote_count;
        }
        if (typeof payload.total_votes_in_room === 'number') {
          appState.totalCostumeVotes = payload.total_votes_in_room;
        }
        renderCostume();
        break;
      }

      case 'costume_revealed': {
        appState.state.costume_revealed = Boolean(payload.costume_revealed);
        appState.costumeLeaderboard = appState.state.costume_revealed ? payload.costume_leaderboard || [] : null;
        renderCostume();
        AudioEngine.syncSceneBgm('costume');
        if (!isReplay && appState.state.costume_revealed) {
          AudioEngine.triggerDuckCue(2400);
          AudioEngine.playSynthSfx('fanfare');
        }
        break;
      }

      case 'game_config_updated': {
        if ('active_game' in payload) appState.state.active_game = payload.active_game;
        if ('active_word' in payload) appState.state.active_word = payload.active_word;
        if (typeof payload.round_seconds === 'number') appState.state.round_seconds = payload.round_seconds;
        if ('timer_end_at' in payload) appState.state.timer_end_at = payload.timer_end_at;
        renderGame(false);
        AudioEngine.refreshGameDuck();
        break;
      }

      case 'game_word_added': {
        if (payload.word_id) {
          appState.game.words.push(payload);
        }
        break;
      }

      case 'game_word_changed': {
        if (payload.word_text) appState.state.active_word = payload.word_text;
        if (payload.active_game) appState.state.active_game = payload.active_game;
        appState.game.activeWordCategory = payload.category || null;
        renderGame(true);
        if (!isReplay) AudioEngine.playSynthSfx('chime');
        break;
      }

      case 'wheel_spin': {
        if (isReplay) {
          appState.state.active_game = 'wheel';
          renderGame(false);
          if (dom.wheelResultCard && dom.wheelResultStatus && dom.wheelResultTitle) {
            dom.wheelResultCard.setAttribute('data-state', 'landed');
            dom.wheelResultStatus.textContent = '🎯 บทลงโทษล่าสุด';
            dom.wheelResultTitle.textContent = payload.title || 'บทลงโทษพิเศษ!';
          }
        } else {
          triggerWheelSpin(payload);
        }
        break;
      }

      case 'photo_consent_updated': {
        const pid = payload.photo_id;
        if (!pid) break;
        if (payload.show_on_tv === true && payload.object_url) {
          const item = {
            photo_id: pid,
            uploader_id: payload.uploader_id,
            uploader_name: payload.uploader_name || findParticipantName(payload.uploader_id) || 'ผู้ร่วมงาน',
            mode: payload.mode || 'single',
            show_on_tv: true,
            object_url: payload.object_url,
            thumb_url: payload.thumb_url || null,
            created_at: payload.recorded_at || envelope.created_at,
          };
          const idx = appState.photos.findIndex((p) => p.photo_id === pid);
          if (idx >= 0) appState.photos[idx] = item;
          else appState.photos.unshift(item);
          appState.spotlightPhotoId = pid;
        } else {
          appState.photos = appState.photos.filter((p) => p.photo_id !== pid);
          if (appState.spotlightPhotoId === pid) appState.spotlightPhotoId = null;
        }
        renderPhotobooth();
        break;
      }

      case 'gift_batch_created': {
        appState.giftBatch = {
          batch_id: payload.batch_id,
          is_active: true,
          draws: Array.isArray(payload.draws) ? payload.draws : [],
        };
        appState.focusedGiftDrawId = null;
        if (dom.giftRevealOverlay) dom.giftRevealOverlay.hidden = true;
        renderGift();
        break;
      }

      case 'gift_opened': {
        if (!appState.giftBatch) {
          appState.giftBatch = { batch_id: payload.batch_id, is_active: true, draws: [] };
        }
        const draws = appState.giftBatch.draws;
        const idx = draws.findIndex((d) => d.draw_id === payload.draw_id);
        const updatedDraw = {
          draw_id: payload.draw_id,
          box_id: payload.box_id,
          box_number: payload.box_number,
          open_order: payload.open_order,
          reveal_state: 'opened',
          opened_at: payload.opened_at,
          giver_id: payload.giver_id,
          giver_name: payload.giver_name,
          receiver_id: payload.receiver_id,
          receiver_name: payload.receiver_name,
        };
        if (idx >= 0) draws[idx] = updatedDraw;
        else draws.push(updatedDraw);

        appState.focusedGiftDrawId = payload.draw_id;
        renderGift();
        if (!isReplay) {
          showGiftRevealOverlay(payload);
          AudioEngine.triggerDuckCue(2600);
        }
        break;
      }

      case 'memory_created': {
        const exists = appState.memories.some((m) => m.memory_id === payload.memory_id);
        if (!exists && payload.memory_id) {
          appState.memories.push({
            memory_id: payload.memory_id,
            author_id: payload.author_id,
            author_name: payload.author_name || 'สมาชิกในงาน',
            author_avatar_url: payload.author_avatar_url || null,
            message: payload.message || '',
            is_shown: Boolean(payload.is_shown),
            display_order: payload.display_order || appState.memories.length + 1,
            shown_at: null,
            created_at: payload.created_at || envelope.created_at,
            attachments: [],
          });
          renderMemory();
        }
        break;
      }

      case 'memory_spotlight': {
        const idx = appState.memories.findIndex((m) => m.memory_id === payload.memory_id);
        const mem = {
          memory_id: payload.memory_id,
          author_id: payload.author_id,
          author_name: payload.author_name || 'สมาชิกในงาน',
          author_avatar_url: payload.author_avatar_url || null,
          message: payload.message || '',
          is_shown: true,
          display_order: payload.display_order || idx + 1,
          shown_at: payload.shown_at || envelope.created_at,
          created_at: payload.created_at || envelope.created_at,
          attachments: Array.isArray(payload.attachments) ? payload.attachments : [],
        };
        if (idx >= 0) appState.memories[idx] = mem;
        else appState.memories.push(mem);

        appState.activeMemoryId = mem.memory_id;
        renderMemory();
        if (!isReplay && appState.state.current_scene === 'memory') {
          AudioEngine.playSynthSfx('chime');
        }
        break;
      }

      case 'audio_settings_updated': {
        AudioEngine.applySettings(payload);
        break;
      }

      case 'audio_event': {
        if (!isReplay) {
          AudioEngine.handleAudioEvent(payload);
        }
        break;
      }

      default:
        break;
    }
  }

  // ==================== RESILIENT SYNC CLIENT (WS -> SSE FALLBACK + OFFLINE LOOP + REPLAY) ====================

  const SyncClient = (function () {
    let ws = null;
    let sse = null;
    let pingTimer = null;
    let reconnectTimer = null;
    let retryAttempt = 0;
    let consecutiveWsFailures = 0;
    let hasLoadedSnapshot = false;
    let catchingUp = false;

    function setConnectionStatus(mode, metaText) {
      if (dom.hudSyncPill) dom.hudSyncPill.setAttribute('data-status', mode);
      if (dom.root) dom.root.setAttribute('data-offline', mode === 'offline' ? 'true' : 'false');

      if (dom.hudSyncLabel) {
        if (mode === 'ws') dom.hudSyncLabel.textContent = 'LIVE WS';
        else if (mode === 'sse') dom.hudSyncLabel.textContent = 'LIVE SSE';
        else if (mode === 'connecting') dom.hudSyncLabel.textContent = 'กำลังเชื่อมต่อ...';
        else dom.hudSyncLabel.textContent = 'ออฟไลน์';
      }

      if (dom.offlineBanner) {
        dom.offlineBanner.hidden = mode !== 'offline';
      }
      if (dom.offlineRetryMeta) {
        dom.offlineRetryMeta.textContent = metaText || '';
      }
    }

    function authHeaders() {
      const headers = { Accept: 'application/json' };
      if (appState.tvToken) headers.Authorization = `Bearer ${appState.tvToken}`;
      return headers;
    }

    async function joinAsTvStage() {
      const resp = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(ROOM_CODE)}/auth/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          role: 'tv_stage',
          device_label: 'TCL 40S5K_N TV Stage',
        }),
      });
      if (!resp.ok) throw new Error('Join failed: HTTP ' + resp.status);
      const data = await resp.json();
      if (data && data.token) {
        appState.tvToken = data.token;
      }
    }

    async function fetchSnapshot() {
      const resp = await fetch(`${API_BASE}/api/rooms/${encodeURIComponent(ROOM_CODE)}/snapshot`, {
        headers: authHeaders(),
        cache: 'no-store',
      });
      if (!resp.ok) throw new Error('Snapshot failed: HTTP ' + resp.status);
      const snap = await resp.json();
      hydrateSnapshot(snap);
      hasLoadedSnapshot = true;
    }

    async function catchUpAfterSeq(forceSnapshot) {
      if (catchingUp) return;
      catchingUp = true;
      try {
        if (!hasLoadedSnapshot) {
          await fetchSnapshot();
          return;
        }
        const afterSeq = appState.lastEventSeq || 0;
        const resp = await fetch(
          `${API_BASE}/api/rooms/${encodeURIComponent(ROOM_CODE)}/events?after_seq=${encodeURIComponent(afterSeq)}`,
          { headers: authHeaders(), cache: 'no-store' }
        );
        if (!resp.ok) throw new Error('Replay failed: HTTP ' + resp.status);
        const data = await resp.json();
        const events = Array.isArray(data.events) ? data.events : [];
        for (let i = 0; i < events.length; i++) {
          applyRoomEvent(events[i], true);
        }
        if (forceSnapshot || events.length >= 100 || (typeof data.latest_event_seq === 'number' && data.latest_event_seq > appState.lastEventSeq)) {
          await fetchSnapshot();
        }
      } catch (_err) {
        // Stay gracefully in current state; reconnect loop will retry
      } finally {
        catchingUp = false;
      }
    }

    function teardownTransports() {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      if (ws) {
        try {
          ws.onopen = null;
          ws.onmessage = null;
          ws.onerror = null;
          ws.onclose = null;
          ws.close();
        } catch (_e) {}
        ws = null;
      }
      if (sse) {
        try {
          sse.onopen = null;
          sse.onmessage = null;
          sse.onerror = null;
          sse.close();
        } catch (_e) {}
        sse = null;
      }
    }

    function scheduleReconnect() {
      teardownTransports();
      if (reconnectTimer) return;

      retryAttempt++;
      const delaySec = Math.min(15, Math.pow(2, Math.min(4, retryAttempt - 1)));
      setConnectionStatus('offline', `ลองใหม่ใน ${delaySec} วิ`);

      reconnectTimer = setTimeout(function () {
        reconnectTimer = null;
        connect();
      }, delaySec * 1000);
    }

    function connectWebSocket() {
      const wsUrl = `${toWsBase(API_BASE)}/ws/rooms/${encodeURIComponent(ROOM_CODE)}`;
      let opened = false;

      try {
        ws = new WebSocket(wsUrl);
      } catch (_err) {
        consecutiveWsFailures++;
        scheduleReconnect();
        return;
      }

      ws.onopen = function () {
        opened = true;
        retryAttempt = 0;
        consecutiveWsFailures = 0;
        setConnectionStatus('ws');
        catchUpAfterSeq(false);

        pingTimer = setInterval(function () {
          if (ws && ws.readyState === WebSocket.OPEN) {
            try {
              ws.send('ping');
            } catch (_e) {}
          }
        }, 20000);
      };

      ws.onmessage = function (ev) {
        if (!ev || !ev.data) return;
        try {
          const envelope = JSON.parse(ev.data);
          applyRoomEvent(envelope, false);
        } catch (_e) {}
      };

      ws.onerror = function () {
        // onclose handles backoff
      };

      ws.onclose = function () {
        if (!opened) consecutiveWsFailures++;
        scheduleReconnect();
      };
    }

    function connectSseFallback() {
      if (typeof EventSource === 'undefined') {
        consecutiveWsFailures = 0;
        connectWebSocket();
        return;
      }
      const sseUrl = `${API_BASE}/api/rooms/${encodeURIComponent(ROOM_CODE)}/stream`;
      try {
        sse = new EventSource(sseUrl);
      } catch (_err) {
        scheduleReconnect();
        return;
      }

      sse.onopen = function () {
        retryAttempt = 0;
        setConnectionStatus('sse');
        catchUpAfterSeq(false);
      };

      sse.onmessage = function (ev) {
        if (!ev || !ev.data) return;
        try {
          const envelope = JSON.parse(ev.data);
          applyRoomEvent(envelope, false);
        } catch (_e) {}
      };

      sse.onerror = function () {
        // Next retry can try WS again
        consecutiveWsFailures = 0;
        scheduleReconnect();
      };
    }

    async function connect() {
      teardownTransports();
      setConnectionStatus(retryAttempt > 0 ? 'offline' : 'connecting', retryAttempt > 0 ? 'กำลังเชื่อมต่อ...' : '');

      try {
        if (!appState.tvToken) {
          await joinAsTvStage();
        }
        if (!hasLoadedSnapshot) {
          await fetchSnapshot();
        } else {
          await catchUpAfterSeq(false);
        }
      } catch (_err) {
        // Wi-Fi offline fallback loop: keep aurora stage alive with zero crash/blank screen
        scheduleReconnect();
        return;
      }

      if (consecutiveWsFailures >= 2) {
        connectSseFallback();
      } else {
        connectWebSocket();
      }
    }

    return {
      start: connect,
      catchUpAfterSeq,
    };
  })();

  // ==================== CLOCK & INPUT LISTENERS ====================

  function updateClock() {
    if (!dom.hudClock) return;
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    dom.hudClock.textContent = `${hh}:${mm}`;
  }

  function bindGlobalListeners() {
    if (dom.audioUnlockBanner) {
      dom.audioUnlockBanner.addEventListener('click', function () {
        AudioEngine.unlock();
      });
    }

    const gestureUnlock = function () {
      AudioEngine.unlock();
    };
    window.addEventListener('pointerdown', gestureUnlock, { passive: true });
    window.addEventListener('touchstart', gestureUnlock, { passive: true });

    window.addEventListener('keydown', function (ev) {
      const code = ev.keyCode || ev.which;
      // Android TV D-Pad Center (23), Enter (13/66), Space (32) unlocks Web Audio
      if (ev.key === 'Enter' || ev.key === ' ' || code === 13 || code === 23 || code === 66) {
        AudioEngine.unlock();
      }
      if (DEV_KEYS_ENABLED) {
        const curIdx = SCENES.indexOf(appState.state.current_scene);
        if (ev.key === 'ArrowRight') {
          setActiveScene(SCENES[(curIdx + 1) % SCENES.length]);
        } else if (ev.key === 'ArrowLeft') {
          setActiveScene(SCENES[(curIdx - 1 + SCENES.length) % SCENES.length]);
        }
      }
    });

    window.addEventListener('online', function () {
      SyncClient.catchUpAfterSeq(true);
    });
  }

  // ==================== BOOTSTRAP ====================

  function boot() {
    initSnowParticles();
    renderAll();
    updateClock();
    bindGlobalListeners();
    AudioEngine.updateUnlockBanner();

    setInterval(updateClock, 10000);
    setInterval(updateGameTimerDisplay, 200);
    setInterval(cyclePhotoboothSpotlight, PHOTO_CYCLE_MS);

    SyncClient.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
