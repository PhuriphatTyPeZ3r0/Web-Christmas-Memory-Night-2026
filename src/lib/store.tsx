'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  CostumeVote,
  GameId,
  MemoryCard,
  Participant,
  PartyStoreState,
  PenaltyItem,
  PhotoItem,
  SceneId,
  SfxKind,
  WordCategory,
} from '@/lib/types';
import {
  createBlindHitMatchup,
  generateDerangementPairs,
  pickNextWord,
} from '@/lib/algorithms';
import { createInitialPartyState, PRESET_WORDS } from '@/lib/seed';
import {
  checkBackendHealth,
  clearStoredSession,
  connectRoomRealtime,
  createRoomApiClient,
  DEFAULT_ROOM_CODE,
  getApiBaseUrl,
  getMe,
  getStoredToken,
  mapSfxKindToTrackTitle,
  mapSnapshotToPartyState,
  setStoredSession,
  type LiveMappingMeta,
} from '@/lib/api-client';

const DEV_LOCAL_HOST_PIN = '2026';
const LOCAL_HOST_UNLOCK_KEY = 'cmn26_local_host_unlocked';

const STORAGE_KEY = 'christmas-memory-night-2026-state-v2';
const LEGACY_MOCK_STORAGE_KEY = 'christmas-memory-night-2026-state-v1';
const BROADCAST_CHANNEL_NAME = 'christmas-memory-sync';

export type PartyAction =
  | { type: 'HYDRATE'; state: PartyStoreState }
  | { type: 'SET_SCENE'; scene: SceneId }
  | {
      type: 'ADD_PARTICIPANT';
      participant: Participant;
    }
  | {
      type: 'UPDATE_PARTICIPANT';
      participantId: string;
      name?: string;
      costumeName?: string;
      avatarUrl?: string;
    }
  | {
      type: 'REMOVE_PARTICIPANT';
      participantId: string;
    }
  | {
      type: 'UPDATE_COSTUME';
      participantId: string;
      costumeName: string;
      costumePhotoUrl?: string;
    }
  | {
      type: 'SUBMIT_COSTUME_VOTES';
      voterId: string;
      ratings: Record<string, 1 | 2 | 3 | 4 | 5>;
    }
  | { type: 'SET_COSTUME_REVEALED'; revealed: boolean }
  | { type: 'RESET_COSTUME_VOTES' }
  | { type: 'SET_ACTIVE_GAME'; game: GameId | null }
  | { type: 'SET_ROUND_SECONDS'; seconds: number }
  | { type: 'START_TIMER'; now: number }
  | { type: 'PAUSE_TIMER'; now: number }
  | { type: 'RESET_TIMER' }
  | { type: 'SET_WORD_CATEGORY'; category: WordCategory | 'all' | 'custom' }
  | { type: 'DRAW_NEXT_WORD' }
  | { type: 'ADD_CUSTOM_WORD'; word: string }
  | { type: 'ROLL_BLIND_HIT_MATCH' }
  | { type: 'MARK_BLIND_HIT_LOSER'; loserId: string; sendToWheel?: boolean }
  | { type: 'UPDATE_PENALTIES'; penalties: PenaltyItem[] }
  | { type: 'SPIN_PENALTY_WHEEL'; loserId?: string | null }
  | { type: 'FINISH_PENALTY_WHEEL'; resultLabel: string }
  | { type: 'ADD_PHOTO'; photo: PhotoItem }
  | { type: 'SET_PHOTO_ON_TV'; photoId: string; showOnTv: boolean }
  | { type: 'SET_SPOTLIGHT_PHOTO'; photoId: string | null }
  | { type: 'REGENERATE_GIFT_PAIRS' }
  | { type: 'OPEN_GIFT_BOX'; boxIndex: number }
  | { type: 'CLEAR_ACTIVE_GIFT' }
  | {
      type: 'SUBMIT_MEMORY';
      authorId: string;
      message: string;
      photoId?: string;
      photoUrl?: string;
      id?: string;
      createdAt?: string;
    }
  | { type: 'REVEAL_MEMORY'; memoryId: string | null }
  | { type: 'SET_VOLUMES'; bgmVolume: number; sfxVolume: number }
  | { type: 'SET_BGM_PLAYBACK'; enabled: boolean; loop?: boolean }
  | { type: 'SET_HOST_AUDIO_MODE'; hostOutputsBgm: boolean }
  | { type: 'TRIGGER_AUDIO_CUE'; kind: SfxKind }
  | { type: 'RESET_MOCK_DATA' };

function escapeXmlChar(ch: string): string {
  switch (ch) {
    case '&':
      return '&amp;';
    case '<':
      return '&lt;';
    case '>':
      return '&gt;';
    case '"':
      return '&quot;';
    case "'":
      return '&apos;';
    default:
      return ch;
  }
}

function makeAvatarForNewParticipant(name: string): string {
  const initial = escapeXmlChar(name.trim().charAt(0) || '★');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
    <rect width="120" height="120" rx="60" fill="#1B5E20"/>
    <path d="M30 42 C42 16, 78 16, 92 42 Z" fill="#C62828"/>
    <circle cx="88" cy="22" r="8" fill="#FFF8F0"/>
    <rect x="26" y="38" width="68" height="11" rx="5.5" fill="#FFF8F0"/>
    <text x="60" y="88" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="38" fill="#FFF8F0">${initial}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function bump(state: PartyStoreState, partial: Partial<PartyStoreState>): PartyStoreState {
  return {
    ...state,
    ...partial,
    revision: state.revision + 1,
    updatedAt: Date.now(),
  };
}

export function partyReducer(
  state: PartyStoreState,
  action: PartyAction
): PartyStoreState {
  switch (action.type) {
    case 'HYDRATE':
      return action.state;

    case 'SET_SCENE':
      return bump(state, {
        room: {
          ...state.room,
          currentScene: action.scene,
        },
      });

    case 'ADD_PARTICIPANT': {
      const nextParticipants = [...state.participants, action.participant];
      const anyGiftOpened = state.giftPairs.some((g) => g.isOpened);
      // Only auto-regenerate derangement before any gift box has been revealed
      const nextGiftPairs = anyGiftOpened
        ? state.giftPairs
        : generateDerangementPairs(nextParticipants.map((p) => p.id));
      return bump(state, {
        participants: nextParticipants,
        giftPairs: nextGiftPairs,
        room: {
          ...state.room,
          activeGiftIndex: anyGiftOpened ? state.room.activeGiftIndex : null,
        },
      });
    }

    case 'UPDATE_PARTICIPANT': {
      return bump(state, {
        participants: state.participants.map((p) =>
          p.id === action.participantId
            ? {
                ...p,
                name: action.name?.trim() || p.name,
                costumeName: action.costumeName ?? p.costumeName,
                avatarUrl: action.avatarUrl ?? p.avatarUrl,
              }
            : p
        ),
      });
    }

    case 'REMOVE_PARTICIPANT': {
      const nextParticipants = state.participants.filter(
        (p) => p.id !== action.participantId
      );
      const anyGiftOpened = state.giftPairs.some((g) => g.isOpened);
      const nextGiftPairs = anyGiftOpened
        ? state.giftPairs.filter(
            (g) =>
              g.giverId !== action.participantId &&
              g.receiverId !== action.participantId
          )
        : generateDerangementPairs(nextParticipants.map((p) => p.id));
      return bump(state, {
        participants: nextParticipants,
        costumeVotes: state.costumeVotes.filter(
          (v) => v.voterId !== action.participantId && v.targetId !== action.participantId
        ),
        giftPairs: nextGiftPairs,
        photos: state.photos.filter((ph) => ph.uploaderId !== action.participantId),
        memories: state.memories.filter((m) => m.authorId !== action.participantId),
        room: {
          ...state.room,
          activeGiftIndex: anyGiftOpened ? state.room.activeGiftIndex : null,
        },
      });
    }

    case 'UPDATE_COSTUME':
      return bump(state, {
        participants: state.participants.map((p) =>
          p.id === action.participantId
            ? {
                ...p,
                costumeName: action.costumeName,
                costumePhotoUrl: action.costumePhotoUrl ?? p.costumePhotoUrl,
              }
            : p
        ),
      });

    case 'SUBMIT_COSTUME_VOTES': {
      const remainingVotes = state.costumeVotes.filter(
        (v) => v.voterId !== action.voterId
      );
      const addedVotes: CostumeVote[] = Object.entries(action.ratings).map(
        ([targetId, stars]) => ({
          voterId: action.voterId,
          targetId,
          stars,
        })
      );

      return bump(state, {
        costumeVotes: [...remainingVotes, ...addedVotes],
        participants: state.participants.map((p) =>
          p.id === action.voterId ? { ...p, hasVotedCostume: true } : p
        ),
      });
    }

    case 'SET_COSTUME_REVEALED':
      return bump(state, {
        room: {
          ...state.room,
          costumeRevealed: action.revealed,
        },
      });

    case 'RESET_COSTUME_VOTES':
      return bump(state, {
        costumeVotes: [],
        participants: state.participants.map((p) => ({
          ...p,
          hasVotedCostume: false,
        })),
        room: {
          ...state.room,
          costumeRevealed: false,
        },
      });

    case 'SET_ACTIVE_GAME':
      return bump(state, {
        room: {
          ...state.room,
          activeGame: action.game,
          timerEndAt: null,
          timerRemainingPaused: null,
        },
      });

    case 'SET_ROUND_SECONDS':
      return bump(state, {
        room: {
          ...state.room,
          roundSeconds: action.seconds,
          timerEndAt: null,
          timerRemainingPaused: null,
        },
      });

    case 'START_TIMER': {
      const baseSec =
        state.room.timerRemainingPaused !== null && state.room.timerRemainingPaused > 0
          ? state.room.timerRemainingPaused
          : state.room.roundSeconds;
      return bump(state, {
        room: {
          ...state.room,
          timerEndAt: action.now + baseSec * 1000,
          timerRemainingPaused: null,
        },
      });
    }

    case 'PAUSE_TIMER': {
      if (state.room.timerEndAt === null) return state;
      const remaining = Math.max(
        0,
        Math.ceil((state.room.timerEndAt - action.now) / 1000)
      );
      return bump(state, {
        room: {
          ...state.room,
          timerEndAt: null,
          timerRemainingPaused: remaining,
        },
      });
    }

    case 'RESET_TIMER':
      return bump(state, {
        room: {
          ...state.room,
          timerEndAt: null,
          timerRemainingPaused: null,
        },
      });

    case 'SET_WORD_CATEGORY':
      return bump(state, {
        room: {
          ...state.room,
          wordCategory: action.category,
        },
      });

    case 'DRAW_NEXT_WORD': {
      let next = pickNextWord(
        PRESET_WORDS,
        state.room.customWords,
        state.room.usedWords,
        state.room.wordCategory
      );
      let usedWords = state.room.usedWords;
      // If category exhausted, recycle word pool cleanly
      if (next === null) {
        usedWords = [];
        next = pickNextWord(
          PRESET_WORDS,
          state.room.customWords,
          [],
          state.room.wordCategory
        );
      }
      return bump(state, {
        room: {
          ...state.room,
          activeWord: next,
          usedWords: next ? [...usedWords, next] : usedWords,
        },
      });
    }

    case 'ADD_CUSTOM_WORD': {
      const cleaned = action.word.trim();
      if (!cleaned || state.room.customWords.includes(cleaned)) return state;
      return bump(state, {
        room: {
          ...state.room,
          customWords: [...state.room.customWords, cleaned],
        },
      });
    }

    case 'ROLL_BLIND_HIT_MATCH': {
      const prev = state.room.blindHitMatch;
      const lastPair: [string, string] | undefined = prev
        ? [prev.playerAId, prev.playerBId]
        : undefined;
      const pair = createBlindHitMatchup(
        state.participants.map((p) => p.id),
        lastPair
      );
      if (!pair) return state;
      return bump(state, {
        room: {
          ...state.room,
          blindHitMatch: {
            playerAId: pair[0],
            playerBId: pair[1],
            loserId: null,
          },
          timerEndAt: null,
          timerRemainingPaused: null,
        },
      });
    }

    case 'MARK_BLIND_HIT_LOSER': {
      const loserId = action.loserId || null;
      return bump(state, {
        room: {
          ...state.room,
          activeGame: action.sendToWheel ? 'wheel' : state.room.activeGame,
          blindHitMatch: state.room.blindHitMatch
            ? { ...state.room.blindHitMatch, loserId }
            : null,
          wheel: {
            ...state.room.wheel,
            targetLoserId: loserId,
          },
        },
      });
    }

    case 'UPDATE_PENALTIES':
      return bump(state, {
        room: {
          ...state.room,
          penalties: action.penalties,
        },
      });

    case 'SPIN_PENALTY_WHEEL': {
      const count = state.room.penalties.length;
      if (count === 0) return state;
      const targetIndex = Math.floor(Math.random() * count);
      return bump(state, {
        room: {
          ...state.room,
          activeGame: 'wheel',
          wheel: {
            targetLoserId:
              action.loserId !== undefined
                ? action.loserId
                : state.room.wheel.targetLoserId,
            spinning: true,
            spinNonce: state.room.wheel.spinNonce + 1,
            targetIndex,
            lastResultLabel: null,
          },
        },
      });
    }

    case 'FINISH_PENALTY_WHEEL':
      return bump(state, {
        room: {
          ...state.room,
          wheel: {
            ...state.room.wheel,
            spinning: false,
            lastResultLabel: action.resultLabel,
          },
        },
      });

    case 'ADD_PHOTO':
      return bump(state, {
        photos: [action.photo, ...state.photos],
      });

    case 'SET_PHOTO_ON_TV':
      return bump(state, {
        photos: state.photos.map((p) =>
          p.id === action.photoId ? { ...p, showOnTv: action.showOnTv } : p
        ),
        room: {
          ...state.room,
          spotlightPhotoId: action.showOnTv
            ? action.photoId
            : state.room.spotlightPhotoId === action.photoId
              ? null
              : state.room.spotlightPhotoId,
        },
      });

    case 'SET_SPOTLIGHT_PHOTO':
      return bump(state, {
        room: {
          ...state.room,
          spotlightPhotoId: action.photoId,
        },
      });

    case 'REGENERATE_GIFT_PAIRS':
      return bump(state, {
        giftPairs: generateDerangementPairs(state.participants.map((p) => p.id)),
        room: {
          ...state.room,
          activeGiftIndex: null,
          // Keep monotonic nonce so TV refs never ignore subsequent spins
          giftSpinNonce: state.room.giftSpinNonce,
        },
      });

    case 'OPEN_GIFT_BOX': {
      if (action.boxIndex < 0 || action.boxIndex >= state.giftPairs.length) {
        return state;
      }
      return bump(state, {
        giftPairs: state.giftPairs.map((pair, idx) =>
          idx === action.boxIndex ? { ...pair, isOpened: true } : pair
        ),
        room: {
          ...state.room,
          activeGiftIndex: action.boxIndex,
          giftSpinNonce: state.room.giftSpinNonce + 1,
        },
      });
    }

    case 'CLEAR_ACTIVE_GIFT':
      return bump(state, {
        room: {
          ...state.room,
          activeGiftIndex: null,
        },
      });

    case 'SUBMIT_MEMORY': {
      const author = state.participants.find((p) => p.id === action.authorId);
      const cleaned = action.message.trim();
      if (!author || !cleaned) return state;

      // SPEC.md §5.5: Author Identity required (no anonymous mode), hidden until revealed
      const card: MemoryCard = {
        id: action.id ?? `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        authorId: author.id,
        authorName: author.name,
        message: cleaned,
        photoId: action.photoId,
        photoUrl: action.photoUrl,
        isShown: false,
        createdAt: action.createdAt ?? new Date().toISOString(),
      };

      return bump(state, {
        memories: [...state.memories, card],
      });
    }

    case 'REVEAL_MEMORY':
      return bump(state, {
        memories: action.memoryId
          ? state.memories.map((m) =>
              m.id === action.memoryId ? { ...m, isShown: true } : m
            )
          : state.memories,
        room: {
          ...state.room,
          activeMemoryId: action.memoryId,
        },
      });

    case 'SET_VOLUMES':
      return bump(state, {
        room: {
          ...state.room,
          bgmVolume: Math.max(0, Math.min(1, action.bgmVolume)),
          sfxVolume: Math.max(0, Math.min(1, action.sfxVolume)),
        },
      });

    case 'SET_BGM_PLAYBACK':
      return bump(state, {
        room: {
          ...state.room,
          bgmEnabled: action.enabled,
          bgmLoop: action.loop !== undefined ? action.loop : state.room.bgmLoop,
        },
      });

    case 'SET_HOST_AUDIO_MODE':
      return bump(state, {
        room: {
          ...state.room,
          hostAudioOutputsBgm: action.hostOutputsBgm,
        },
      });

    case 'TRIGGER_AUDIO_CUE':
      return bump(state, {
        lastAudioCue: {
          kind: action.kind,
          nonce: (state.lastAudioCue?.nonce ?? 0) + 1,
          triggeredAt: Date.now(),
        },
      });

    case 'RESET_MOCK_DATA': {
      const fresh = createInitialPartyState();
      return {
        ...fresh,
        revision: state.revision + 1,
        updatedAt: Date.now(),
        room: {
          ...fresh.room,
          // Preserve monotonic spin nonces so already-mounted TV tabs react after reset
          giftSpinNonce: state.room.giftSpinNonce,
          wheel: {
            ...fresh.room.wheel,
            spinNonce: state.room.wheel.spinNonce,
          },
        },
      };
    }

    default:
      return state;
  }
}

export interface PartyContextValue {
  state: PartyStoreState;
  hydrated: boolean;
  syncMode: 'live' | 'local';
  realtimeTransport: 'ws' | 'sse' | 'local';
  backendUrl: string;
  roomCode: string;
  hostAuthenticated: boolean;
  authenticateHostPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
  lockHostSession: () => void;
  ensurePlayerSession: (participantId: string) => Promise<void>;
  refreshFromBackend: () => Promise<void>;
  storageWarning: string | null;
  dismissStorageWarning: () => void;
  setScene: (scene: SceneId) => void;
  addParticipant: (
    name: string,
    costumeName?: string,
    costumePhotoUrl?: string
  ) => Participant;
  updateParticipant: (
    participantId: string,
    updates: { name?: string; costumeName?: string; avatarUrl?: string }
  ) => void;
  removeParticipant: (participantId: string) => void;
  updateCostume: (
    participantId: string,
    costumeName: string,
    costumePhotoUrl?: string
  ) => void;
  submitCostumeVotes: (
    voterId: string,
    ratings: Record<string, 1 | 2 | 3 | 4 | 5>
  ) => void;
  setCostumeRevealed: (revealed: boolean) => void;
  resetCostumeVotes: () => void;
  setActiveGame: (game: GameId | null) => void;
  setRoundSeconds: (seconds: number) => void;
  startTimer: () => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  setWordCategory: (category: WordCategory | 'all' | 'custom') => void;
  drawNextWord: () => void;
  addCustomWord: (word: string) => void;
  rollBlindHitMatch: () => void;
  markBlindHitLoser: (loserId: string, sendToWheel?: boolean) => void;
  updatePenalties: (penalties: PenaltyItem[]) => void;
  spinPenaltyWheel: (loserId?: string | null) => void;
  finishPenaltyWheelSpin: (resultLabel: string) => void;
  addPhoto: (photo: Omit<PhotoItem, 'id' | 'createdAt'>) => PhotoItem;
  setPhotoOnTv: (photoId: string, showOnTv: boolean) => void;
  setSpotlightPhoto: (photoId: string | null) => void;
  regenerateGiftPairs: () => void;
  openGiftBox: (boxIndex: number) => void;
  clearActiveGift: () => void;
  submitMemory: (
    authorId: string,
    message: string,
    photoId?: string
  ) => MemoryCard | null;
  revealMemory: (memoryId: string | null) => void;
  setVolumes: (bgmVolume: number, sfxVolume: number) => void;
  setBgmPlayback: (enabled: boolean, loop?: boolean) => void;
  setHostAudioMode: (hostOutputsBgm: boolean) => void;
  triggerAudioCue: (kind: SfxKind) => void;
  resetMockData: () => void;
}

const PartyContext = createContext<PartyContextValue | null>(null);

interface SyncMessage {
  senderId: string;
  payload: PartyStoreState;
}

function isValidPartyStoreState(value: unknown): value is PartyStoreState {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<PartyStoreState>;
  return (
    typeof candidate.revision === 'number' &&
    typeof candidate.updatedAt === 'number' &&
    Array.isArray(candidate.participants) &&
    Boolean(candidate.room && typeof candidate.room === 'object')
  );
}

function isNewerState(incoming: PartyStoreState, current: PartyStoreState): boolean {
  if (incoming.revision !== current.revision) {
    return incoming.revision > current.revision;
  }
  return incoming.updatedAt > current.updatedAt;
}

export function PartyProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<PartyStoreState>(() =>
    createInitialPartyState()
  );
  const [hydrated, setHydrated] = useState(false);
  const [syncMode, setSyncMode] = useState<'live' | 'local'>('local');
  const [realtimeTransport, setRealtimeTransport] = useState<'ws' | 'sse' | 'local'>('local');
  const [hostAuthenticated, setHostAuthenticated] = useState(false);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  const backendUrl = useMemo(() => getApiBaseUrl(), []);
  const roomCode = DEFAULT_ROOM_CODE;
  const api = useMemo(
    () => createRoomApiClient(roomCode, backendUrl),
    [roomCode, backendUrl]
  );

  const stateRef = useRef<PartyStoreState>(state);
  stateRef.current = state;

  const syncModeRef = useRef<'live' | 'local'>(syncMode);
  syncModeRef.current = syncMode;

  const liveMetaRef = useRef<LiveMappingMeta>({
    costumeEntryIdByParticipant: {},
    giftDrawIdByBoxNumber: {},
    latestEventSeq: 0,
  });

  const senderIdRef = useRef<string>(
    `tab-${Math.random().toString(36).slice(2, 10)}`
  );
  const channelRef = useRef<BroadcastChannel | null>(null);

  const persistAndBroadcast = useCallback((next: PartyStoreState) => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      setStorageWarning(null);
    } catch {
      // Handle QuotaExceededError gracefully without crashing cross-tab sync
      setStorageWarning(
        'พื้นที่ localStorage ใกล้เต็ม (อาจเกิดจากรูปภาพจำนวนมาก) — กด Reset Mock Data หรือดาวน์โหลดรูปเก็บไว้ก่อนครับ'
      );
    }

    try {
      const msg: SyncMessage = {
        senderId: senderIdRef.current,
        payload: next,
      };
      channelRef.current?.postMessage(msg);
    } catch {
      // BroadcastChannel unavailable in restricted browser context; storage event covers fallback
    }
  }, []);

  // Compute next state outside setState updater so React 19 StrictMode never double-broadcasts
  const dispatchLocal = useCallback(
    (action: PartyAction) => {
      const prev = stateRef.current;
      const next = partyReducer(prev, action);
      if (next === prev) return;
      stateRef.current = next;
      setState(next);
      persistAndBroadcast(next);
    },
    [persistAndBroadcast]
  );

  const refreshFromBackend = useCallback(async () => {
    try {
      let preferredScope = getStoredToken('host', roomCode)
        ? 'host'
        : getStoredToken('play', roomCode)
          ? 'play'
          : undefined;
      if (!preferredScope) {
        try {
          const me = await getMe(backendUrl);
          if (me.role === 'host') {
            preferredScope = 'host';
            setHostAuthenticated(true);
          } else if (me.participant_id) {
            preferredScope = 'play';
          }
        } catch {
          // Keep undefined when no session cookie is available.
        }
      } else if (preferredScope === 'host') {
        setHostAuthenticated(true);
      }
      const snapshot = await api.getSnapshot(preferredScope as 'host' | 'play' | 'tv' | undefined, preferredScope === 'play');
      const { state: mapped, meta } = mapSnapshotToPartyState(snapshot, stateRef.current);
      liveMetaRef.current = meta;
      stateRef.current = mapped;
      setState(mapped);
    } catch {
      // Keep current state intact if a transient snapshot request fails
    }
  }, [api, roomCode]);

  const authenticateHostPin = useCallback(
    async (pin: string): Promise<{ ok: boolean; error?: string }> => {
      const cleaned = pin.trim();
      if (!cleaned) {
        return { ok: false, error: 'กรุณากรอกรหัส PIN 4 หลัก' };
      }

      if (syncModeRef.current === 'live') {
        try {
          await api.authPin(cleaned, 'Next.js Host Console');
          setHostAuthenticated(true);
          void refreshFromBackend();
          return { ok: true };
        } catch (err) {
          const msg =
            err instanceof Error && err.message.includes('Invalid')
              ? 'รหัส PIN ไม่ถูกต้อง (ลอง Dev PIN: 2026)'
              : 'ไม่สามารถยืนยัน PIN กับเซิร์ฟเวอร์ได้';
          return { ok: false, error: msg };
        }
      }

      // Local Mock Mode verification
      if (cleaned === DEV_LOCAL_HOST_PIN) {
        try {
          window.sessionStorage.setItem(LOCAL_HOST_UNLOCK_KEY, '1');
        } catch {
          // Ignore storage restriction
        }
        setHostAuthenticated(true);
        return { ok: true };
      }

      return { ok: false, error: 'รหัส PIN ไม่ถูกต้อง (Dev PIN: 2026)' };
    },
    [api, refreshFromBackend]
  );

  const lockHostSession = useCallback(() => {
    clearStoredSession('host', roomCode);
    try {
      window.sessionStorage.removeItem(LOCAL_HOST_UNLOCK_KEY);
    } catch {
      // Ignore
    }
    setHostAuthenticated(false);
  }, [roomCode]);

  const ensurePlayerSession = useCallback(
    async (participantId: string) => {
      if (syncModeRef.current !== 'live') return;
      try {
        await api.authJoin({
          participant_id: participantId,
          role: 'player',
          device_label: 'Web Mobile Companion',
        });
      } catch {
        // Ignore if participant ID is local-only mock ID
      }
    },
    [api]
  );

  // Hydrate from localStorage + connect BroadcastChannel + probe live Rust/Axum backend
  useEffect(() => {
    try {
      // Discard the old prototype fixtures instead of hydrating them into the
      // now-empty local state. This removal is local to this browser profile.
      window.localStorage.removeItem(LEGACY_MOCK_STORAGE_KEY);
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (isValidPartyStoreState(parsed)) {
          stateRef.current = parsed;
          setState(parsed);
        }
      } else {
        const seed = createInitialPartyState();
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
        stateRef.current = seed;
        setState(seed);
      }

      if (
        getStoredToken('host', roomCode) ||
        window.sessionStorage.getItem(LOCAL_HOST_UNLOCK_KEY) === '1'
      ) {
        setHostAuthenticated(true);
      }
    } catch {
      // Fall back safely to initial seed
    }
    setHydrated(true);

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      channelRef.current = channel;
      channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        const data = event.data;
        if (
          !data ||
          data.senderId === senderIdRef.current ||
          !isValidPartyStoreState(data.payload)
        ) {
          return;
        }
        if (isNewerState(data.payload, stateRef.current)) {
          stateRef.current = data.payload;
          setState(data.payload);
        }
      };
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        const incoming: unknown = JSON.parse(e.newValue);
        if (
          isValidPartyStoreState(incoming) &&
          isNewerState(incoming, stateRef.current)
        ) {
          stateRef.current = incoming;
          setState(incoming);
        }
      } catch {
        // Ignore malformed storage payload
      }
    };
    window.addEventListener('storage', onStorage);

    let cancelled = false;
    let disconnectRealtime: (() => void) | null = null;

    void (async () => {
      const health = await checkBackendHealth(backendUrl, 1200);
      if (cancelled || !health.online) {
        return;
      }

      setSyncMode('live');
      syncModeRef.current = 'live';
      // In live mode, require real bearer token or Google OAuth cookie session for host authentication
      let hostAuthed = Boolean(getStoredToken('host', roomCode));
      try {
        const me = await getMe(backendUrl);
        if (me.role === 'host') hostAuthed = true;
      } catch {
        // Not signed in via Google; fall back to PIN token check.
      }
      setHostAuthenticated(hostAuthed);

      await refreshFromBackend();
      if (cancelled) return;

      disconnectRealtime = connectRoomRealtime(
        roomCode,
        {
          onTransportChange: (t) => {
            if (!cancelled) {
              setRealtimeTransport(t === 'disconnected' ? 'local' : t);
            }
          },
          onResyncRequired: () => {
            void refreshFromBackend();
          },
          onEvent: (envelope) => {
            if (envelope.event_type === 'hello') {
              const latestSeq = Number(
                (envelope.payload as { latest_event_seq?: number })?.latest_event_seq ?? 0
              );
              if (latestSeq > liveMetaRef.current.latestEventSeq) {
                void refreshFromBackend();
              }
              return;
            }
            if (envelope.event_seq > liveMetaRef.current.latestEventSeq) {
              liveMetaRef.current.latestEventSeq = envelope.event_seq;
              void refreshFromBackend();
            }
          },
        },
        backendUrl
      );
    })();

    return () => {
      cancelled = true;
      disconnectRealtime?.();
      window.removeEventListener('storage', onStorage);
      channel?.close();
      channelRef.current = null;
    };
  }, [backendUrl, roomCode, refreshFromBackend]);

  const syncLiveMutation = useCallback(
    (task: () => Promise<unknown>) => {
      if (syncModeRef.current !== 'live') return;
      void task().catch(() => {
        // Never crash optimistic UI if backend rejects or drops temporarily
      });
    },
    []
  );

  const value = useMemo<PartyContextValue>(
    () => ({
      state,
      hydrated,
      syncMode,
      realtimeTransport,
      backendUrl,
      roomCode,
      hostAuthenticated,
      authenticateHostPin,
      lockHostSession,
      ensurePlayerSession,
      refreshFromBackend,
      storageWarning,
      dismissStorageWarning: () => setStorageWarning(null),
      setScene: (scene) => {
        dispatchLocal({ type: 'SET_SCENE', scene });
        syncLiveMutation(() => api.setScene(scene));
      },
      addParticipant: (name, costumeName, costumePhotoUrl) => {
        const participant: Participant = {
          id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          name: name.trim(),
          avatarUrl: makeAvatarForNewParticipant(name),
          costumeName,
          costumePhotoUrl,
          hasVotedCostume: false,
        };
        dispatchLocal({ type: 'ADD_PARTICIPANT', participant });
        syncLiveMutation(async () => {
          const session = await api.authJoin({
            display_name: name.trim(),
            role: 'player',
            device_label: 'Web Mobile Companion',
          });
          setStoredSession('play', session.token, session.participant_id, roomCode);
          await refreshFromBackend();
        });
        return participant;
      },
      updateParticipant: (participantId, updates) => {
        dispatchLocal({
          type: 'UPDATE_PARTICIPANT',
          participantId,
          name: updates.name,
          costumeName: updates.costumeName,
          avatarUrl: updates.avatarUrl,
        });
        syncLiveMutation(async () => {
          if (updates.name) {
            await api.updateParticipant(
              participantId,
              { display_name: updates.name },
              'host'
            );
          }
          await refreshFromBackend();
        });
      },
      removeParticipant: (participantId) => {
        dispatchLocal({ type: 'REMOVE_PARTICIPANT', participantId });
        syncLiveMutation(async () => {
          await api.deleteParticipant(participantId, 'host');
          await refreshFromBackend();
        });
      },
      updateCostume: (participantId, costumeName, costumePhotoUrl) => {
        dispatchLocal({
          type: 'UPDATE_COSTUME',
          participantId,
          costumeName,
          costumePhotoUrl,
        });
        syncLiveMutation(() =>
          api.upsertCostumeEntry(
            {
              costume_name: costumeName,
              participant_id: participantId,
              image_url: costumePhotoUrl,
            },
            getStoredToken('host', roomCode) ? 'host' : 'play'
          )
        );
      },
      submitCostumeVotes: (voterId, ratings) => {
        dispatchLocal({ type: 'SUBMIT_COSTUME_VOTES', voterId, ratings });
        syncLiveMutation(async () => {
          const scope = getStoredToken('play', roomCode) ? 'play' : 'host';
          const map = liveMetaRef.current.costumeEntryIdByParticipant;
          for (const [targetPid, stars] of Object.entries(ratings)) {
            const entryId = map[targetPid];
            if (entryId) {
              await api.submitCostumeVote(entryId, stars, scope);
            }
          }
        });
      },
      setCostumeRevealed: (revealed) => {
        dispatchLocal({ type: 'SET_COSTUME_REVEALED', revealed });
        syncLiveMutation(() => api.revealCostume(revealed));
      },
      resetCostumeVotes: () => {
        dispatchLocal({ type: 'RESET_COSTUME_VOTES' });
        syncLiveMutation(() => api.revealCostume(false));
      },
      setActiveGame: (game) => {
        dispatchLocal({ type: 'SET_ACTIVE_GAME', game });
        syncLiveMutation(() =>
          api.updateGameConfig({ active_game: game, clear_timer: true })
        );
      },
      setRoundSeconds: (seconds) => {
        dispatchLocal({ type: 'SET_ROUND_SECONDS', seconds });
        syncLiveMutation(() =>
          api.updateGameConfig({ round_seconds: seconds, clear_timer: true })
        );
      },
      startTimer: () => {
        dispatchLocal({ type: 'START_TIMER', now: Date.now() });
        syncLiveMutation(() => api.updateGameConfig({ start_timer: true }));
      },
      pauseTimer: () => {
        dispatchLocal({ type: 'PAUSE_TIMER', now: Date.now() });
        syncLiveMutation(() => api.updateGameConfig({ clear_timer: true }));
      },
      resetTimer: () => {
        dispatchLocal({ type: 'RESET_TIMER' });
        syncLiveMutation(() => api.updateGameConfig({ clear_timer: true }));
      },
      setWordCategory: (category) =>
        dispatchLocal({ type: 'SET_WORD_CATEGORY', category }),
      drawNextWord: () => {
        dispatchLocal({ type: 'DRAW_NEXT_WORD' });
        syncLiveMutation(() =>
          api.drawNextGameWord({
            game_type:
              stateRef.current.room.activeGame === 'lipread'
                ? 'lipread'
                : 'headbanz',
            category:
              stateRef.current.room.wordCategory === 'all'
                ? undefined
                : stateRef.current.room.wordCategory,
            reset_if_exhausted: true,
          })
        );
      },
      addCustomWord: (word) => {
        dispatchLocal({ type: 'ADD_CUSTOM_WORD', word });
        syncLiveMutation(() =>
          api.submitGameWord(word, {
            category: 'custom',
            scope: getStoredToken('play', roomCode) ? 'play' : 'host',
          })
        );
      },
      rollBlindHitMatch: () => dispatchLocal({ type: 'ROLL_BLIND_HIT_MATCH' }),
      markBlindHitLoser: (loserId, sendToWheel) =>
        dispatchLocal({ type: 'MARK_BLIND_HIT_LOSER', loserId, sendToWheel }),
      updatePenalties: (penalties) =>
        dispatchLocal({ type: 'UPDATE_PENALTIES', penalties }),
      spinPenaltyWheel: (loserId) => {
        dispatchLocal({ type: 'SPIN_PENALTY_WHEEL', loserId });
        syncLiveMutation(() => api.spinPenaltyWheel(loserId));
      },
      finishPenaltyWheelSpin: (resultLabel) =>
        dispatchLocal({ type: 'FINISH_PENALTY_WHEEL', resultLabel }),
      addPhoto: (photoInput) => {
        const photo: PhotoItem = {
          ...photoInput,
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: new Date().toISOString(),
        };
        dispatchLocal({ type: 'ADD_PHOTO', photo });
        syncLiveMutation(async () => {
          const scope = getStoredToken('play', roomCode) ? 'play' : 'host';
          await api.createPhoto(
            {
              mode: photo.mode,
              object_url: photo.imageUrl,
              mime_type: 'image/jpeg',
            },
            scope
          );
          await refreshFromBackend();
        });
        return photo;
      },
      setPhotoOnTv: (photoId, showOnTv) => {
        dispatchLocal({ type: 'SET_PHOTO_ON_TV', photoId, showOnTv });
        syncLiveMutation(() =>
          api.setPhotoConsent(
            photoId,
            showOnTv,
            getStoredToken('host', roomCode) ? 'host' : 'play'
          )
        );
      },
      setSpotlightPhoto: (photoId) =>
        dispatchLocal({ type: 'SET_SPOTLIGHT_PHOTO', photoId }),
      regenerateGiftPairs: () => {
        dispatchLocal({ type: 'REGENERATE_GIFT_PAIRS' });
        syncLiveMutation(async () => {
          await api.drawGiftBatch();
          await refreshFromBackend();
        });
      },
      openGiftBox: (boxIndex) => {
        const pair = stateRef.current.giftPairs[boxIndex];
        dispatchLocal({ type: 'OPEN_GIFT_BOX', boxIndex });
        if (pair) {
          syncLiveMutation(async () => {
            const drawId = liveMetaRef.current.giftDrawIdByBoxNumber[pair.boxNumber];
            if (drawId) {
              await api.openGiftDraw(drawId);
            }
          });
        }
      },
      clearActiveGift: () => dispatchLocal({ type: 'CLEAR_ACTIVE_GIFT' }),
      submitMemory: (authorId, message, photoId) => {
        const author = stateRef.current.participants.find(
          (p) => p.id === authorId
        );
        const cleaned = message.trim();
        if (!author || !cleaned) return null;
        const id = `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const createdAt = new Date().toISOString();
        dispatchLocal({
          type: 'SUBMIT_MEMORY',
          authorId,
          message: cleaned,
          photoId,
          id,
          createdAt,
        });
        syncLiveMutation(() =>
          api.createMemory(
            { message: cleaned, photo_id: photoId },
            getStoredToken('play', roomCode) ? 'play' : 'host'
          )
        );
        return {
          id,
          authorId: author.id,
          authorName: author.name,
          message: cleaned,
          photoId,
          isShown: false,
          createdAt,
        };
      },
      revealMemory: (memoryId) => {
        dispatchLocal({ type: 'REVEAL_MEMORY', memoryId });
        if (memoryId) {
          syncLiveMutation(() => api.spotlightMemory(memoryId));
        }
      },
      setVolumes: (bgmVolume, sfxVolume) => {
        dispatchLocal({ type: 'SET_VOLUMES', bgmVolume, sfxVolume });
        syncLiveMutation(() =>
          api.updateAudioSettings({
            bgm_volume: Number(bgmVolume.toFixed(2)),
            sfx_volume: Number(sfxVolume.toFixed(2)),
          })
        );
      },
      setBgmPlayback: (enabled, loop) =>
        dispatchLocal({ type: 'SET_BGM_PLAYBACK', enabled, loop }),
      setHostAudioMode: (hostOutputsBgm) => {
        dispatchLocal({ type: 'SET_HOST_AUDIO_MODE', hostOutputsBgm });
        syncLiveMutation(() =>
          api.updateAudioSettings({
            audio_owner: hostOutputsBgm ? 'host' : 'tv',
          })
        );
      },
      triggerAudioCue: (kind) => {
        dispatchLocal({ type: 'TRIGGER_AUDIO_CUE', kind });
        syncLiveMutation(() =>
          api.triggerAudioEvent({
            track_title: mapSfxKindToTrackTitle(kind),
            trigger_source: 'host_console',
            duck_bgm: true,
            duck_level: 0.2,
            fade_ms: 150,
          })
        );
      },
      resetMockData: () => dispatchLocal({ type: 'RESET_MOCK_DATA' }),
    }),
    [
      state,
      hydrated,
      syncMode,
      realtimeTransport,
      backendUrl,
      roomCode,
      hostAuthenticated,
      authenticateHostPin,
      lockHostSession,
      ensurePlayerSession,
      refreshFromBackend,
      storageWarning,
      dispatchLocal,
      syncLiveMutation,
      api,
    ]
  );

  return (
    <PartyContext.Provider value={value}>{children}</PartyContext.Provider>
  );
}

export function usePartyStore(): PartyContextValue {
  const ctx = useContext(PartyContext);
  if (!ctx) {
    throw new Error('usePartyStore must be used inside PartyProvider');
  }
  return ctx;
}
