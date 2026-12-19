/**
 * Typed Backend API + Realtime Sync Client for "คืนแห่งความทรงจำ 2026"
 * Targets Rust/Axum + Neon PostgreSQL (`backend-axum`), room default `XMAS26`.
 * - Unique `Idempotency-Key` UUID per mutation
 * - Scoped opaque bearer token persistence in `sessionStorage` (`host` | `play` | `tv`)
 * - WebSocket `/ws/rooms/:code` with automatic SSE `/api/rooms/:code/stream` fallback
 * - 1.2s `/health` probe for instant fallback to Local Mock Mode when offline
 */

import type {
  GameId,
  GiftPair,
  MemoryCard,
  Participant,
  PartyStoreState,
  PenaltyItem,
  PhotoItem,
  SceneId,
  SfxKind,
  WordCategory,
} from '@/lib/types';

export type AuthScope = 'host' | 'play' | 'tv';

export const DEFAULT_ROOM_CODE = 'XMAS26';

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, '');
  }
  return 'http://localhost:8080';
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const rand = () =>
    Math.floor((1 + Math.random()) * 0x10000)
      .toString(16)
      .slice(1);
  return `${rand()}${rand()}-${rand()}-4${rand().slice(1)}-a${rand().slice(1)}-${rand()}${rand()}${rand()}`;
}

function tokenStorageKey(roomCode: string, scope: AuthScope): string {
  return `cmn26_token_${roomCode.toUpperCase()}_${scope}`;
}

function participantStorageKey(roomCode: string, scope: AuthScope): string {
  return `cmn26_participant_${roomCode.toUpperCase()}_${scope}`;
}

export function getStoredToken(
  scope: AuthScope,
  roomCode: string = DEFAULT_ROOM_CODE
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(tokenStorageKey(roomCode, scope));
  } catch {
    return null;
  }
}

export function setStoredSession(
  scope: AuthScope,
  token: string,
  participantId?: string | null,
  roomCode: string = DEFAULT_ROOM_CODE
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(tokenStorageKey(roomCode, scope), token);
    if (participantId) {
      window.sessionStorage.setItem(
        participantStorageKey(roomCode, scope),
        participantId
      );
    }
  } catch {
    // Ignore storage restriction errors in sandboxed iframes
  }
}

export function clearStoredSession(
  scope: AuthScope,
  roomCode: string = DEFAULT_ROOM_CODE
): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(tokenStorageKey(roomCode, scope));
    window.sessionStorage.removeItem(participantStorageKey(roomCode, scope));
  } catch {
    // Ignore
  }
}

export function getStoredParticipantId(
  scope: AuthScope,
  roomCode: string = DEFAULT_ROOM_CODE
): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(participantStorageKey(roomCode, scope));
  } catch {
    return null;
  }
}

// ============================================================================
// Backend DTO Contracts (aligned 1:1 with backend-axum/src/models.rs & routes)
// ============================================================================

export interface HealthProbeResult {
  online: boolean;
  status?: string;
  db?: string;
  service?: string;
}

export interface AuthSessionResponse {
  token: string;
  role: string;
  membership_id: string;
  participant_id: string | null;
  scope: string;
}

export interface MeResponse {
  participant_id: string | null;
  membership_id: string;
  role: string;
  scope: string;
  display_name: string;
  email: string | null;
  email_verified: boolean;
  avatar_url: string | null;
  pronouns_or_tag: string | null;
  costume_title: string | null;
  gift_box_number: number | null;
  default_show_on_tv: boolean;
  audio_pref_muted: boolean;
}

export interface RoomInfoDto {
  room_id: string;
  room_code: string;
  event_title: string;
  created_at: string;
}

export interface RoomStateDto {
  current_scene: string;
  costume_revealed: boolean;
  active_game: string | null;
  active_word: string | null;
  round_seconds: number;
  timer_end_at: string | null;
  state_version: number;
  updated_at: string;
}

export interface RoomSettingsDto {
  allow_self_vote: boolean;
  enable_photobooth_countdown: boolean;
  enable_gift_hint: boolean;
  allow_anonymous_memory: boolean;
  gift_budget_thb: number;
}

export interface ParticipantDto {
  participant_id: string;
  display_name: string;
  avatar_url: string | null;
  role: string;
  joined_at: string;
}

export interface CostumeEntryDto {
  entry_id: string;
  participant_id: string;
  participant_name: string;
  costume_name: string;
  asset_id: string | null;
  image_url: string | null;
  submitted_at: string;
  vote_count: number;
}

export interface CostumeLeaderboardItemDto {
  rank: number;
  entry_id: string;
  participant_id: string;
  participant_name: string;
  costume_name: string;
  image_url: string | null;
  avg_stars: number;
  total_stars: number;
  vote_count: number;
}

export interface GameWordDto {
  word_id: string;
  game_type: string;
  category: string;
  word_text: string;
  is_custom: boolean;
  submitted_by: string | null;
  is_used: boolean;
}

export interface PenaltyDto {
  penalty_id: string;
  title: string;
  slice_color: string;
  is_active: boolean;
}

export interface GameRoundDto {
  round_id: string;
  game_type: string;
  word_id: string | null;
  penalty_id: string | null;
  duration_sec: number | null;
  played_at: string;
}

export interface GameSnapshotDto {
  active_game: string | null;
  active_word: string | null;
  round_seconds: number;
  timer_end_at: string | null;
  words: GameWordDto[];
  penalties: PenaltyDto[];
  recent_rounds: GameRoundDto[];
}

export interface PhotoDto {
  photo_id: string;
  uploader_id: string;
  uploader_name: string;
  asset_id: string | null;
  mode: string;
  show_on_tv: boolean;
  object_url: string | null;
  thumb_url: string | null;
  created_at: string;
}

export interface GiftBoxDto {
  box_id: string;
  box_number: number;
  giver_id: string;
  giver_name: string;
  hint_text: string | null;
}

export interface GiftDrawDto {
  draw_id: string;
  box_id: string;
  box_number: number;
  open_order: number;
  reveal_state: string;
  opened_at: string | null;
  giver_id: string | null;
  giver_name: string | null;
  receiver_id: string | null;
  receiver_name: string | null;
}

export interface GiftBatchDto {
  batch_id: string;
  is_active: boolean;
  created_at: string;
  draws: GiftDrawDto[];
}

export interface MemoryAttachmentDto {
  photo_id: string;
  object_url: string | null;
  thumb_url: string | null;
  sort_order: number;
}

export interface MemoryDto {
  memory_id: string;
  author_id: string;
  author_name: string;
  author_avatar_url: string | null;
  message: string;
  is_shown: boolean;
  display_order: number;
  shown_at: string | null;
  created_at: string;
  attachments: MemoryAttachmentDto[];
}

export interface AudioSettingsDto {
  bgm_volume: number;
  sfx_volume: number;
  audio_owner: string;
  updated_at: string;
}

export interface AudioTrackDto {
  track_id: string;
  title: string;
  track_type: string;
  file_url: string;
  duration_sec: number | null;
  is_custom: boolean;
}

export interface SceneBgmMapDto {
  scene_id: string;
  track_id: string;
  play_order: number;
  is_loop: boolean;
}

export interface SnapshotResponse {
  room: RoomInfoDto;
  state: RoomStateDto;
  settings: RoomSettingsDto;
  participants: ParticipantDto[];
  costume_entries: CostumeEntryDto[];
  costume_voted_ids: string[];
  costume_leaderboard: CostumeLeaderboardItemDto[] | null;
  game: GameSnapshotDto;
  photos: PhotoDto[];
  gift_boxes: GiftBoxDto[];
  gift_batch: GiftBatchDto | null;
  memories: MemoryDto[];
  audio_settings: AudioSettingsDto;
  audio_tracks: AudioTrackDto[];
  scene_bgm_map: SceneBgmMapDto[];
  latest_event_seq: number;
}

export interface RoomEventEnvelope {
  event_seq: number;
  event_type: string;
  room_code: string;
  created_at: string;
  payload: Record<string, unknown>;
}

export interface ReplayResponse {
  room_code: string;
  after_seq: number;
  latest_event_seq: number;
  events: RoomEventEnvelope[];
}

export class ApiError extends Error {
  status: number;
  body: unknown;

  constructor(status: number, message: string, body?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.body = body;
  }
}

// ============================================================================
// Health Check & Core HTTP Transport
// ============================================================================

export async function checkBackendHealth(
  baseUrl: string = getApiBaseUrl(),
  timeoutMs = 1200,
  fetchImpl: typeof fetch = fetch
): Promise<HealthProbeResult> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(`${baseUrl.replace(/\/+$/, '')}/health`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return { online: false };
    const data = (await res.json()) as {
      status?: string;
      db?: string;
      service?: string;
    };
    return {
      online: data.status === 'ok',
      status: data.status,
      db: data.db,
      service: data.service,
    };
  } catch {
    return { online: false };
  } finally {
    clearTimeout(timer);
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
  scope?: AuthScope;
  token?: string | null;
  idempotent?: boolean;
  idempotencyKey?: string;
  roomCode?: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    formData,
    scope,
    token,
    idempotent = method !== 'GET',
    idempotencyKey,
    roomCode = DEFAULT_ROOM_CODE,
    baseUrl = getApiBaseUrl(),
    fetchImpl = fetch,
  } = options;

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };

  if (body !== undefined && formData === undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const resolvedToken =
    token !== undefined
      ? token
      : scope
        ? getStoredToken(scope, roomCode)
        : null;
  if (resolvedToken) {
    headers['Authorization'] = `Bearer ${resolvedToken}`;
  }

  if (idempotent && method !== 'GET') {
    headers['Idempotency-Key'] = idempotencyKey ?? generateIdempotencyKey();
  }

  const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
  const res = await fetchImpl(url, {
    method,
    headers,
    credentials: 'include',
    body: formData !== undefined ? formData : body !== undefined ? JSON.stringify(body) : undefined,
  });

  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }

  if (!res.ok) {
    const errMsg =
      typeof parsed === 'object' &&
      parsed !== null &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `HTTP ${res.status}`;
    throw new ApiError(res.status, errMsg, parsed);
  }

  return parsed as T;
}

// ============================================================================
// Typed Room API Methods
// ============================================================================

export function createRoomApiClient(
  roomCode: string = DEFAULT_ROOM_CODE,
  baseUrl: string = getApiBaseUrl(),
  fetchImpl: typeof fetch = fetch
) {
  const code = encodeURIComponent(roomCode.toUpperCase());
  const req = <T,>(path: string, opts: Omit<RequestOptions, 'roomCode' | 'baseUrl' | 'fetchImpl'> = {}) =>
    apiRequest<T>(path, { ...opts, roomCode, baseUrl, fetchImpl });

  return {
    roomCode,
    baseUrl,

    health: (timeoutMs = 1200) => checkBackendHealth(baseUrl, timeoutMs, fetchImpl),

    authPin: async (pin: string, deviceLabel?: string): Promise<AuthSessionResponse> => {
      const session = await req<AuthSessionResponse>(`/api/rooms/${code}/auth/pin`, {
        method: 'POST',
        idempotent: false,
        body: { pin, device_label: deviceLabel ?? 'Web Host Console' },
      });
      setStoredSession('host', session.token, session.participant_id, roomCode);
      return session;
    },

    authJoin: async (payload: {
      display_name?: string;
      participant_id?: string;
      role?: 'player' | 'tv_stage';
      device_label?: string;
    }): Promise<AuthSessionResponse> => {
      const session = await req<AuthSessionResponse>(`/api/rooms/${code}/auth/join`, {
        method: 'POST',
        idempotent: false,
        body: payload,
      });
      const scope: AuthScope = session.scope === 'tv' ? 'tv' : 'play';
      setStoredSession(scope, session.token, session.participant_id, roomCode);
      return session;
    },

    getSnapshot: (scope?: AuthScope, includeOwnPrivate = false) => {
      const qs = includeOwnPrivate ? '?include_own_private=true' : '';
      return req<SnapshotResponse>(`/api/rooms/${code}/snapshot${qs}`, {
        method: 'GET',
        scope,
      });
    },

    getEvents: (afterSeq: number, limit = 500) =>
      req<ReplayResponse>(
        `/api/rooms/${code}/events?after_seq=${Math.max(0, afterSeq)}&limit=${limit}`,
        { method: 'GET' }
      ),

    setScene: (scene: SceneId, idempotencyKey?: string) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/scene`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        idempotencyKey,
        body: { scene },
      }),

    upsertCostumeEntry: (
      payload: {
        costume_name: string;
        participant_id?: string;
        asset_id?: string;
        image_url?: string;
      },
      scope: AuthScope = 'play'
    ) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/costume/entries`, {
        method: 'POST',
        scope,
        idempotent: true,
        body: payload,
      }),

    submitCostumeVote: (
      entryId: string,
      stars: 1 | 2 | 3 | 4 | 5,
      scope: AuthScope = 'play',
      idempotencyKey?: string
    ) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/costume/votes`, {
        method: 'POST',
        scope,
        idempotent: true,
        idempotencyKey,
        body: { entry_id: entryId, stars },
      }),

    revealCostume: (revealed: boolean, idempotencyKey?: string) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/costume/reveal`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        idempotencyKey,
        body: { revealed },
      }),

    updateGameConfig: (payload: {
      active_game?: GameId | null;
      round_seconds?: number;
      timer_end_at?: string | null;
      start_timer?: boolean;
      clear_timer?: boolean;
      active_word?: string | null;
    }) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/game/config`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        body: payload,
      }),

    submitGameWord: (
      wordText: string,
      opts?: { game_type?: string; category?: string; scope?: AuthScope }
    ) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/game/words`, {
        method: 'POST',
        scope: opts?.scope ?? 'play',
        idempotent: true,
        body: {
          word_text: wordText,
          game_type: opts?.game_type ?? 'both',
          category: opts?.category ?? 'custom',
        },
      }),

    drawNextGameWord: (payload?: {
      game_type?: string;
      category?: string;
      reset_if_exhausted?: boolean;
    }) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/game/next-word`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        body: payload ?? { reset_if_exhausted: true },
      }),

    spinPenaltyWheel: (loserParticipantId?: string | null) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/game/wheel/spin`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        body: loserParticipantId
          ? { loser_participant_id: loserParticipantId }
          : {},
      }),

    createPhoto: (
      payload: {
        mode: 'single' | '4cut';
        object_url: string;
        thumb_url?: string;
        mime_type?: string;
      },
      scope: AuthScope = 'play'
    ) =>
      req<{ photo_id: string; show_on_tv: boolean }>(`/api/rooms/${code}/photos`, {
        method: 'POST',
        scope,
        idempotent: true,
        body: payload,
      }),

    setPhotoConsent: (
      photoId: string,
      allowTv: boolean,
      scope: AuthScope = 'play',
      idempotencyKey?: string
    ) =>
      req<Record<string, unknown>>(
        `/api/rooms/${code}/photos/${encodeURIComponent(photoId)}/consent`,
        {
          method: 'POST',
          scope,
          idempotent: true,
          idempotencyKey,
          body: { allow_tv: allowTv },
        }
      ),

    drawGiftBatch: (idempotencyKey?: string) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/gifts/draw-batch`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        idempotencyKey,
        body: {},
      }),

    openGiftDraw: (drawId: string, lockToken?: string, idempotencyKey?: string) =>
      req<Record<string, unknown>>(
        `/api/rooms/${code}/gifts/${encodeURIComponent(drawId)}/open`,
        {
          method: 'POST',
          scope: 'host',
          idempotent: true,
          idempotencyKey,
          body: lockToken ? { lock_token: lockToken } : {},
        }
      ),

    createMemory: (
      payload: { message: string; photo_id?: string },
      scope: AuthScope = 'play',
      idempotencyKey?: string
    ) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/memories`, {
        method: 'POST',
        scope,
        idempotent: true,
        idempotencyKey,
        body: { ...payload, anonymous: false },
      }),

    spotlightMemory: (memoryId: string, idempotencyKey?: string) =>
      req<Record<string, unknown>>(
        `/api/rooms/${code}/memories/${encodeURIComponent(memoryId)}/spotlight`,
        {
          method: 'POST',
          scope: 'host',
          idempotent: true,
          idempotencyKey,
          body: {},
        }
      ),

    updateParticipant: (
      participantId: string,
      payload: { display_name?: string },
      scope: AuthScope = 'host'
    ) =>
      req<Record<string, unknown>>(
        `/api/rooms/${code}/participants/${encodeURIComponent(participantId)}`,
        {
          method: 'PATCH',
          scope,
          idempotent: true,
          body: payload,
        }
      ),

    deleteParticipant: (participantId: string, scope: AuthScope = 'host') =>
      req<Record<string, unknown>>(
        `/api/rooms/${code}/participants/${encodeURIComponent(participantId)}`,
        {
          method: 'DELETE',
          scope,
          idempotent: false,
        }
      ),

    updateAudioSettings: (payload: {
      bgm_volume?: number;
      sfx_volume?: number;
      audio_owner?: 'tv' | 'host';
    }) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/audio/settings`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        body: payload,
      }),

    uploadAudioTrack: (payload: {
      file: File;
      title?: string;
      trackType?: 'bgm' | 'sfx';
      scene?: string;
    }) => {
      const fd = new FormData();
      fd.append('file', payload.file);
      if (payload.title) fd.append('title', payload.title);
      if (payload.trackType) fd.append('track_type', payload.trackType);
      if (payload.scene) fd.append('scene', payload.scene);
      return req<Record<string, unknown>>(`/api/rooms/${code}/audio/tracks`, {
        method: 'POST',
        scope: 'host',
        idempotent: false,
        formData: fd,
      });
    },

    triggerAudioEvent: (payload: {
      track_title?: string;
      trigger_source?: string;
      duck_bgm?: boolean;
      duck_level?: number;
      fade_ms?: number;
    }) =>
      req<Record<string, unknown>>(`/api/rooms/${code}/audio/events`, {
        method: 'POST',
        scope: 'host',
        idempotent: true,
        body: payload,
      }),
  };
}

// ============================================================================
// Realtime WebSocket + SSE Fallback Connector
// ============================================================================

export interface RealtimeConnectionCallbacks {
  onEvent: (envelope: RoomEventEnvelope) => void;
  onResyncRequired: () => void;
  onTransportChange?: (transport: 'ws' | 'sse' | 'disconnected') => void;
}

export function buildWsUrl(baseUrl: string, roomCode: string): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  const wsBase = trimmed.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  return `${wsBase}/ws/rooms/${encodeURIComponent(roomCode.toUpperCase())}`;
}

export function connectRoomRealtime(
  roomCode: string,
  callbacks: RealtimeConnectionCallbacks,
  baseUrl: string = getApiBaseUrl()
): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let closed = false;
  let ws: WebSocket | null = null;
  let sse: EventSource | null = null;
  let fallbackTimer: number | null = null;
  let wsOpened = false;

  const cleanupTimers = () => {
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  const startSseFallback = () => {
    if (closed || sse || typeof EventSource === 'undefined') return;
    const sseUrl = `${baseUrl.replace(/\/+$/, '')}/api/rooms/${encodeURIComponent(roomCode.toUpperCase())}/stream`;
    try {
      const source = new EventSource(sseUrl);
      sse = source;
      source.onopen = () => {
        callbacks.onTransportChange?.('sse');
      };
      const handleMsg = (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as RoomEventEnvelope;
          if (parsed.event_type === 'resync_required') {
            callbacks.onResyncRequired();
          } else {
            callbacks.onEvent(parsed);
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };
      source.onmessage = handleMsg;
      const knownEvents = [
        'hello',
        'scene_changed',
        'participant_joined',
        'participant_updated',
        'participant_removed',
        'profile_updated',
        'costume_entry_updated',
        'costume_vote_updated',
        'costume_revealed',
        'game_config_updated',
        'game_word_added',
        'game_word_drawn',
        'wheel_spin',
        'photo_created',
        'photo_consent_updated',
        'gift_batch_created',
        'gift_draw_opened',
        'memory_created',
        'memory_spotlighted',
        'audio_settings_updated',
        'audio_event_triggered',
        'resync_required',
      ];
      knownEvents.forEach((name) => source.addEventListener(name, handleMsg));
      source.onerror = () => {
        callbacks.onTransportChange?.('disconnected');
      };
    } catch {
      callbacks.onTransportChange?.('disconnected');
    }
  };

  if (typeof WebSocket !== 'undefined') {
    try {
      const socket = new WebSocket(buildWsUrl(baseUrl, roomCode));
      ws = socket;
      fallbackTimer = window.setTimeout(() => {
        if (!wsOpened && !closed) {
          socket.close();
          startSseFallback();
        }
      }, 2500);

      socket.onopen = () => {
        wsOpened = true;
        cleanupTimers();
        callbacks.onTransportChange?.('ws');
      };

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(String(ev.data)) as RoomEventEnvelope;
          if (parsed.event_type === 'resync_required') {
            callbacks.onResyncRequired();
          } else {
            callbacks.onEvent(parsed);
          }
        } catch {
          // Ignore malformed WS frame
        }
      };

      socket.onerror = () => {
        if (!wsOpened && !closed) {
          cleanupTimers();
          startSseFallback();
        }
      };

      socket.onclose = () => {
        if (!closed && !sse) {
          callbacks.onTransportChange?.('disconnected');
          startSseFallback();
        }
      };
    } catch {
      startSseFallback();
    }
  } else {
    startSseFallback();
  }

  return () => {
    closed = true;
    cleanupTimers();
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      ws.close();
      ws = null;
    }
    if (sse) {
      sse.close();
      sse = null;
    }
  };
}

// ============================================================================
// Snapshot -> PartyStoreState Mapper (Pure, Unit-Tested)
// ============================================================================

const VALID_SCENES = new Set<SceneId>([
  'lobby',
  'costume',
  'game',
  'photobooth',
  'gift',
  'memory',
]);

const VALID_GAMES = new Set<GameId>(['headbanz', 'lipread', 'blindhit', 'wheel']);

function fallbackAvatarSvg(name: string): string {
  const initial = (name.trim().charAt(0) || '★')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect width="120" height="120" rx="60" fill="#0C233F"/><circle cx="60" cy="60" r="56" fill="none" stroke="#2ED8A3" stroke-width="4"/><text x="60" y="74" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="42" fill="#F7FBFF">${initial}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export interface LiveMappingMeta {
  costumeEntryIdByParticipant: Record<string, string>;
  giftDrawIdByBoxNumber: Record<number, string>;
  latestEventSeq: number;
}

export function mapSnapshotToPartyState(
  snapshot: SnapshotResponse,
  prevState: PartyStoreState
): { state: PartyStoreState; meta: LiveMappingMeta } {
  const entryByParticipant = new Map<string, CostumeEntryDto>();
  const costumeEntryIdByParticipant: Record<string, string> = {};
  for (const entry of snapshot.costume_entries) {
    entryByParticipant.set(entry.participant_id, entry);
    costumeEntryIdByParticipant[entry.participant_id] = entry.entry_id;
  }

  const participants: Participant[] = snapshot.participants.map((p) => {
    const entry = entryByParticipant.get(p.participant_id);
    const prevMatch = prevState.participants.find(
      (old) => old.id === p.participant_id
    );
    return {
      id: p.participant_id,
      name: p.display_name,
      avatarUrl: p.avatar_url || prevMatch?.avatarUrl || fallbackAvatarSvg(p.display_name),
      costumeName: entry?.costume_name ?? prevMatch?.costumeName,
      costumePhotoUrl: entry?.image_url ?? prevMatch?.costumePhotoUrl,
      hasVotedCostume:
        (entry ? entry.vote_count > 0 : false) ||
        Boolean(prevMatch?.hasVotedCostume),
    };
  });

  // Preserve leaderboard-derived synthetic votes when revealed so TvCostumeScene renders exact averages
  const costumeVotes =
    snapshot.state.costume_revealed && snapshot.costume_leaderboard
      ? snapshot.costume_leaderboard.flatMap((item) => {
          const clamped = Math.max(
            1,
            Math.min(5, Math.round(item.avg_stars || 0))
          ) as 1 | 2 | 3 | 4 | 5;
          if (item.vote_count <= 0) return [];
          return Array.from({ length: item.vote_count }, (_, idx) => ({
            voterId: `lb-${item.entry_id}-${idx}`,
            targetId: item.participant_id,
            stars: clamped,
          }));
        })
      : prevState.costumeVotes;

  const giftDrawIdByBoxNumber: Record<number, string> = {};
  const boxByNumber = new Map<number, GiftBoxDto>();
  for (const b of snapshot.gift_boxes) {
    boxByNumber.set(b.box_number, b);
  }

  const giftPairs: GiftPair[] = snapshot.gift_batch
    ? snapshot.gift_batch.draws.map((d) => {
        giftDrawIdByBoxNumber[d.box_number] = d.draw_id;
        const box = boxByNumber.get(d.box_number);
        return {
          boxNumber: d.box_number,
          giverId: d.giver_id ?? box?.giver_id ?? '',
          receiverId: d.receiver_id ?? '',
          isOpened: d.reveal_state === 'opened',
        };
      })
    : prevState.giftPairs;

  const photos: PhotoItem[] = snapshot.photos.map((ph) => ({
    id: ph.photo_id,
    uploaderId: ph.uploader_id,
    mode: ph.mode === '4cut' ? '4cut' : 'single',
    imageUrl: ph.object_url || ph.thumb_url || '',
    showOnTv: ph.show_on_tv,
    createdAt: ph.created_at,
  }));

  const memories: MemoryCard[] = snapshot.memories.map((m) => ({
    id: m.memory_id,
    authorId: m.author_id,
    authorName: m.author_name,
    message: m.message,
    photoId: m.attachments[0]?.photo_id,
    photoUrl: m.attachments[0]?.object_url ?? m.attachments[0]?.thumb_url ?? undefined,
    isShown: m.is_shown,
    createdAt: m.created_at,
  }));

  const penalties: PenaltyItem[] =
    snapshot.game.penalties.length > 0
      ? snapshot.game.penalties
          .filter((p) => p.is_active)
          .map((p) => ({
            id: p.penalty_id,
            label: p.title,
            color: p.slice_color,
          }))
      : prevState.room.penalties;

  const customWords = snapshot.game.words
    .filter((w) => w.is_custom)
    .map((w) => w.word_text);

  const usedWords = snapshot.game.words
    .filter((w) => w.is_used)
    .map((w) => w.word_text);

  const sceneCandidate = snapshot.state.current_scene as SceneId;
  const currentScene: SceneId = VALID_SCENES.has(sceneCandidate)
    ? sceneCandidate
    : prevState.room.currentScene;

  const gameCandidate = snapshot.state.active_game as GameId | null;
  const activeGame: GameId | null =
    gameCandidate && VALID_GAMES.has(gameCandidate) ? gameCandidate : null;

  const timerEndAt = snapshot.state.timer_end_at
    ? Date.parse(snapshot.state.timer_end_at)
    : null;

  // Latest shown memory becomes activeMemoryId if none set
  const latestShownMemory = [...memories]
    .filter((m) => m.isShown)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];

  const mappedState: PartyStoreState = {
    revision: Math.max(prevState.revision + 1, snapshot.state.state_version),
    updatedAt: Date.parse(snapshot.state.updated_at) || Date.now(),
    participants,
    costumeVotes,
    giftPairs,
    photos,
    memories,
    room: {
      ...prevState.room,
      currentScene,
      costumeRevealed: snapshot.state.costume_revealed,
      activeGame,
      activeWord: snapshot.state.active_word,
      roundSeconds: snapshot.state.round_seconds || 60,
      timerEndAt: Number.isFinite(timerEndAt) ? timerEndAt : null,
      timerRemainingPaused: null,
      customWords: customWords.length > 0 ? customWords : prevState.room.customWords,
      usedWords,
      penalties,
      activeMemoryId:
        prevState.room.activeMemoryId &&
        memories.some(
          (m) => m.id === prevState.room.activeMemoryId && m.isShown
        )
          ? prevState.room.activeMemoryId
          : latestShownMemory?.id ?? null,
      bgmVolume: snapshot.audio_settings.bgm_volume,
      sfxVolume: snapshot.audio_settings.sfx_volume,
      hostAudioOutputsBgm: snapshot.audio_settings.audio_owner === 'host',
      wordCategory: prevState.room.wordCategory as WordCategory | 'all' | 'custom',
    },
    lastAudioCue: prevState.lastAudioCue,
  };

  return {
    state: mappedState,
    meta: {
      costumeEntryIdByParticipant,
      giftDrawIdByBoxNumber,
      latestEventSeq: snapshot.latest_event_seq,
    },
  };
}

export function mapSfxKindToTrackTitle(kind: SfxKind): string {
  switch (kind) {
    case 'fahh':
      return 'fahh';
    case 'fanfare':
      return 'fanfare';
    case 'shutter':
      return 'shutter';
    case 'countdown':
      return 'countdown';
    case 'wheelTick':
      return 'wheel_tick';
  }
}

// ============================================================================
// Google OAuth / Profile helpers
// ============================================================================

export function getGoogleStartUrl(roomCode: string = DEFAULT_ROOM_CODE, next = '/play'): string {
  const base = getApiBaseUrl().replace(/\/+$/, '');
  return `${base}/api/auth/google/start?room=${encodeURIComponent(roomCode.toUpperCase())}&next=${encodeURIComponent(next)}`;
}

export async function getMe(baseUrl: string = getApiBaseUrl()): Promise<MeResponse> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/me`, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json' },
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, (parsed as any)?.error ?? `HTTP ${res.status}`, parsed);
  return parsed as MeResponse;
}

export async function updateMyProfile(
  payload: Partial<{
    display_name: string;
    pronouns_or_tag: string;
    costume_title: string;
    gift_box_number: number;
    default_show_on_tv: boolean;
    audio_pref_muted: boolean;
  }>,
  baseUrl: string = getApiBaseUrl(),
  idempotencyKey?: string
): Promise<Record<string, unknown>> {
  const res = await fetch(`${baseUrl.replace(/\/+$/, '')}/api/me/profile`, {
    method: 'PATCH',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey ?? generateIdempotencyKey(),
    },
    body: JSON.stringify(payload),
  });
  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, (parsed as any)?.error ?? `HTTP ${res.status}`, parsed);
  return parsed as Record<string, unknown>;
}

export async function logoutSession(baseUrl: string = getApiBaseUrl()): Promise<void> {
  await fetch(`${baseUrl.replace(/\/+$/, '')}/api/auth/logout`, {
    method: 'POST',
    credentials: 'include',
  });
}
