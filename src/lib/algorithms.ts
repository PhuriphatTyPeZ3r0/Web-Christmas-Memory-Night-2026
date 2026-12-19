import type {
  CostumeRanking,
  CostumeVote,
  GiftPair,
  Participant,
  PresetWord,
  WordCategory,
} from '@/lib/types';

/**
 * Generates a guaranteed Derangement of gift pairs so NO participant draws their own gift.
 * Uses Sattolo's cyclic shuffle (O(n), guaranteed single-cycle derangement for all N >= 2)
 * followed by optional random valid pair swaps to span all derangements, never looping infinitely.
 */
export function generateDerangementPairs(participantIds: string[]): GiftPair[] {
  const uniqueIds = Array.from(new Set(participantIds));
  const n = uniqueIds.length;
  if (n < 2) return [];

  // Sattolo's algorithm guarantees receivers[i] !== uniqueIds[i] for every i
  const receivers = [...uniqueIds];
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * i); // strictly < i
    const tmp = receivers[i];
    receivers[i] = receivers[j];
    receivers[j] = tmp;
  }

  // Randomize box order while keeping strict derangement invariant
  const indices = Array.from({ length: n }, (_, idx) => idx);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  return indices.map((origIdx, boxIdx) => ({
    boxNumber: boxIdx + 1,
    giverId: uniqueIds[origIdx],
    receiverId: receivers[origIdx],
    isOpened: false,
  }));
}

/**
 * Computes average 1-5 star ratings for every participant.
 * Self-voting IS allowed per SPEC.md §5.1.
 */
export function computeCostumeLeaderboard(
  participants: Participant[],
  votes: CostumeVote[]
): CostumeRanking[] {
  const totals = new Map<string, { sum: number; count: number }>();

  for (const vote of votes) {
    const clamped = Math.max(1, Math.min(5, vote.stars));
    const prev = totals.get(vote.targetId) ?? { sum: 0, count: 0 };
    totals.set(vote.targetId, { sum: prev.sum + clamped, count: prev.count + 1 });
  }

  const scored = participants.map((participant) => {
    const entry = totals.get(participant.id) ?? { sum: 0, count: 0 };
    const averageScore =
      entry.count > 0 ? Math.round((entry.sum / entry.count) * 100) / 100 : 0;
    return {
      participant,
      averageScore,
      voteCount: entry.count,
      rank: 1,
    };
  });

  scored.sort((a, b) => {
    if (b.averageScore !== a.averageScore) return b.averageScore - a.averageScore;
    if (b.voteCount !== a.voteCount) return b.voteCount - a.voteCount;
    return a.participant.name.localeCompare(b.participant.name, 'th');
  });

  // Assign tie-aware ranks
  let currentRank = 1;
  return scored.map((item, idx) => {
    if (idx > 0 && item.averageScore < scored[idx - 1].averageScore) {
      currentRank = idx + 1;
    }
    return { ...item, rank: currentRank };
  });
}

/**
 * Randomly selects 2 distinct participants for "ปิดตาตีหัวพ่อง", avoiding immediate repeat when N >= 3.
 */
export function createBlindHitMatchup(
  participantIds: string[],
  lastPair?: [string, string]
): [string, string] | null {
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length < 2) return null;

  const isSameAsLast = (a: string, b: string) =>
    Boolean(
      lastPair &&
        ((a === lastPair[0] && b === lastPair[1]) ||
          (a === lastPair[1] && b === lastPair[0]))
    );

  // Build all candidate unordered pairs
  const candidates: Array<[string, string]> = [];
  for (let i = 0; i < uniqueIds.length; i++) {
    for (let j = i + 1; j < uniqueIds.length; j++) {
      candidates.push([uniqueIds[i], uniqueIds[j]]);
    }
  }

  const filtered =
    uniqueIds.length >= 3 && lastPair
      ? candidates.filter(([a, b]) => !isSameAsLast(a, b))
      : candidates;

  const pool = filtered.length > 0 ? filtered : candidates;
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  return Math.random() < 0.5 ? chosen : [chosen[1], chosen[0]];
}

/**
 * Picks an unused word from preset Thai word bank + friend-submitted custom words.
 */
export function pickNextWord(
  presetWords: PresetWord[],
  customWords: string[],
  usedWords: string[],
  category: WordCategory | 'all' | 'custom' = 'all'
): string | null {
  const usedSet = new Set(usedWords);
  let pool: string[] = [];

  if (category === 'custom') {
    pool = [...customWords];
  } else if (category === 'all') {
    pool = [...presetWords.map((w) => w.word), ...customWords];
  } else {
    pool = presetWords
      .filter((w) => w.category === category)
      .map((w) => w.word);
  }

  const available = Array.from(new Set(pool)).filter((w) => !usedSet.has(w));
  if (available.length === 0) return null;
  return available[Math.floor(Math.random() * available.length)];
}
