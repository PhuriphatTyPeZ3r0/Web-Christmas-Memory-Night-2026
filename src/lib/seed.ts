import type { PartyStoreState, PresetWord, PenaltyItem } from '@/lib/types';

// The local/offline state starts empty. Production content is loaded from the
// room snapshot API; do not place demo people, photos, votes, or memories here.
export const PRESET_WORDS: PresetWord[] = [];
export const DEFAULT_PENALTIES: PenaltyItem[] = [];

export function createInitialPartyState(): PartyStoreState {
  return {
    revision: 1,
    updatedAt: Date.now(),
    participants: [],
    costumeVotes: [],
    giftPairs: [],
    photos: [],
    memories: [],
    room: {
      currentScene: 'lobby',
      costumeRevealed: false,
      activeGame: null,
      activeWord: null,
      usedWords: [],
      wordCategory: 'all',
      roundSeconds: 60,
      timerEndAt: null,
      timerRemainingPaused: null,
      customWords: [],
      blindHitMatch: null,
      penalties: [],
      wheel: {
        targetLoserId: null,
        spinning: false,
        spinNonce: 0,
        targetIndex: null,
        lastResultLabel: null,
      },
      activeGiftIndex: null,
      giftSpinNonce: 0,
      activeMemoryId: null,
      spotlightPhotoId: null,
      bgmVolume: 0.65,
      sfxVolume: 0.85,
      bgmEnabled: false,
      bgmLoop: true,
      hostAudioOutputsBgm: false,
    },
    lastAudioCue: null,
  };
}
