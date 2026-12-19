export type SceneId =
  | 'lobby'
  | 'costume'
  | 'game'
  | 'photobooth'
  | 'gift'
  | 'memory';

export type GameId = 'headbanz' | 'lipread' | 'blindhit' | 'wheel';

export type BgmSceneId = 'lobby' | 'costume' | 'game' | 'gift' | 'memory';

export type WordCategory = 'general' | 'funny' | 'inside';

export interface PresetWord {
  word: string;
  category: WordCategory;
}

export interface Participant {
  id: string;
  name: string;
  avatarUrl: string;
  costumeName?: string;
  costumePhotoUrl?: string;
  hasVotedCostume: boolean;
}

export interface CostumeVote {
  voterId: string;
  targetId: string;
  stars: 1 | 2 | 3 | 4 | 5; // self-vote allowed
}

export interface CostumeRanking {
  participant: Participant;
  averageScore: number;
  voteCount: number;
  rank: number;
}

export interface GiftPair {
  boxNumber: number;
  giverId: string;
  receiverId: string;
  isOpened: boolean;
}

export interface PhotoItem {
  id: string;
  uploaderId: string;
  mode: 'single' | '4cut';
  imageUrl: string;
  showOnTv: boolean;
  createdAt: string;
}

export interface MemoryCard {
  id: string;
  authorId: string;
  authorName: string; // always shown
  message: string;
  photoId?: string;
  photoUrl?: string;
  isShown: boolean;
  createdAt: string;
}

export interface PenaltyItem {
  id: string;
  label: string;
  color: string;
}

export interface BlindHitMatch {
  playerAId: string;
  playerBId: string;
  loserId: string | null;
}

export interface WheelState {
  targetLoserId: string | null;
  spinning: boolean;
  spinNonce: number;
  targetIndex: number | null;
  lastResultLabel: string | null;
}

export interface RoomState {
  currentScene: SceneId;
  costumeRevealed: boolean;
  activeGame: GameId | null;
  activeWord: string | null;
  usedWords: string[];
  wordCategory: WordCategory | 'all' | 'custom';
  roundSeconds: number; // default 60
  timerEndAt: number | null;
  timerRemainingPaused: number | null;
  customWords: string[];
  blindHitMatch: BlindHitMatch | null;
  penalties: PenaltyItem[];
  wheel: WheelState;
  activeGiftIndex: number | null;
  giftSpinNonce: number;
  activeMemoryId: string | null;
  spotlightPhotoId: string | null;
  bgmVolume: number; // 0..1
  sfxVolume: number; // 0..1
  bgmEnabled: boolean;
  bgmLoop: boolean;
  hostAudioOutputsBgm: boolean;
}

export type SfxKind = 'fahh' | 'shutter' | 'countdown' | 'wheelTick' | 'fanfare';

export interface AudioCueEvent {
  kind: SfxKind;
  nonce: number;
  triggeredAt: number;
}

export interface PartyStoreState {
  revision: number;
  updatedAt: number;
  participants: Participant[];
  costumeVotes: CostumeVote[];
  giftPairs: GiftPair[];
  photos: PhotoItem[];
  memories: MemoryCard[];
  room: RoomState;
  lastAudioCue: AudioCueEvent | null;
}
