import { describe, expect, it } from 'vitest';
import {
  computeCostumeLeaderboard,
  createBlindHitMatchup,
  generateDerangementPairs,
  pickNextWord,
} from '@/lib/algorithms';
import type { CostumeVote, Participant, PresetWord } from '@/lib/types';

describe('generateDerangementPairs', () => {
  it('returns empty array when fewer than 2 participants exist', () => {
    expect(generateDerangementPairs([])).toEqual([]);
    expect(generateDerangementPairs(['p1'])).toEqual([]);
  });

  it('guarantees zero self-draws across 500 trials for N = 2..10', () => {
    for (let n = 2; n <= 10; n++) {
      const ids = Array.from({ length: n }, (_, i) => `u${i + 1}`);
      for (let trial = 0; trial < 50; trial++) {
        const pairs = generateDerangementPairs(ids);
        expect(pairs).toHaveLength(n);

        const givers = new Set(pairs.map((p) => p.giverId));
        const receivers = new Set(pairs.map((p) => p.receiverId));
        expect(givers.size).toBe(n);
        expect(receivers.size).toBe(n);

        pairs.forEach((pair, index) => {
          expect(pair.boxNumber).toBe(index + 1);
          expect(pair.giverId).not.toBe(pair.receiverId);
          expect(pair.isOpened).toBe(false);
        });
      }
    }
  });
});

describe('computeCostumeLeaderboard', () => {
  const participants: Participant[] = [
    { id: 'arm', name: 'อาร์ม', avatarUrl: '', hasVotedCostume: true },
    { id: 'james', name: 'พี่เจมส์', avatarUrl: '', hasVotedCostume: true },
    { id: 'mint', name: 'มิ้นท์', avatarUrl: '', hasVotedCostume: false },
  ];

  it('allows self-voting, computes accurate average scores, and handles zero-vote participants', () => {
    const votes: CostumeVote[] = [
      { voterId: 'arm', targetId: 'arm', stars: 5 }, // self-vote allowed
      { voterId: 'james', targetId: 'arm', stars: 4 },
      { voterId: 'arm', targetId: 'james', stars: 5 },
      { voterId: 'james', targetId: 'james', stars: 5 }, // self-vote allowed
    ];

    const rankings = computeCostumeLeaderboard(participants, votes);
    expect(rankings[0].participant.id).toBe('james');
    expect(rankings[0].averageScore).toBe(5);
    expect(rankings[0].voteCount).toBe(2);
    expect(rankings[0].rank).toBe(1);

    expect(rankings[1].participant.id).toBe('arm');
    expect(rankings[1].averageScore).toBe(4.5);
    expect(rankings[1].voteCount).toBe(2);
    expect(rankings[1].rank).toBe(2);

    expect(rankings[2].participant.id).toBe('mint');
    expect(rankings[2].averageScore).toBe(0);
    expect(rankings[2].voteCount).toBe(0);
  });

  it('assigns tie-aware ranks when two participants share the same average score', () => {
    const votes: CostumeVote[] = [
      { voterId: 'arm', targetId: 'arm', stars: 5 },
      { voterId: 'james', targetId: 'james', stars: 5 },
      { voterId: 'mint', targetId: 'mint', stars: 3 },
    ];
    const rankings = computeCostumeLeaderboard(participants, votes);
    expect(rankings[0].rank).toBe(1);
    expect(rankings[1].rank).toBe(1);
    expect(rankings[2].rank).toBe(3);
  });
});

describe('createBlindHitMatchup', () => {
  it('returns null when fewer than 2 participants exist', () => {
    expect(createBlindHitMatchup([])).toBeNull();
    expect(createBlindHitMatchup(['arm'])).toBeNull();
  });

  it('returns the only valid pair when N = 2 even if lastPair matches', () => {
    const pair = createBlindHitMatchup(['arm', 'james'], ['arm', 'james']);
    expect(pair).not.toBeNull();
    expect(new Set(pair)).toEqual(new Set(['arm', 'james']));
  });

  it('picks two distinct participants and avoids repeating previous pair when N >= 3', () => {
    const ids = ['arm', 'james', 'mint', 'kong'];
    const lastPair: [string, string] = ['arm', 'james'];

    for (let i = 0; i < 40; i++) {
      const next = createBlindHitMatchup(ids, lastPair);
      expect(next).not.toBeNull();
      const [a, b] = next!;
      expect(a).not.toBe(b);
      const samePair =
        (a === lastPair[0] && b === lastPair[1]) ||
        (a === lastPair[1] && b === lastPair[0]);
      expect(samePair).toBe(false);
    }
  });
});

describe('pickNextWord', () => {
  const presets: PresetWord[] = [
    { word: 'ซานต้าคลอส', category: 'general' },
    { word: 'หมูกระทะ', category: 'funny' },
    { word: 'อ้ายมาสี่คน', category: 'inside' },
  ];
  const custom = ['กวางเรนเดียร์หลงทาง'];

  it('filters by category and skips already used words', () => {
    expect(pickNextWord(presets, custom, [], 'custom')).toBe('กวางเรนเดียร์หลงทาง');
    expect(pickNextWord(presets, custom, ['กวางเรนเดียร์หลงทาง'], 'custom')).toBeNull();
    expect(pickNextWord(presets, custom, [], 'inside')).toBe('อ้ายมาสี่คน');
    expect(
      pickNextWord(
        presets,
        custom,
        ['ซานต้าคลอส', 'หมูกระทะ', 'อ้ายมาสี่คน'],
        'all'
      )
    ).toBe('กวางเรนเดียร์หลงทาง');
  });
});
