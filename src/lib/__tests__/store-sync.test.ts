import { describe, expect, it } from 'vitest';
import { partyReducer } from '@/lib/store';
import { createInitialPartyState } from '@/lib/seed';

describe('partyReducer state transitions', () => {
  it('records costume votes (including self-vote) and marks hasVotedCostume without revealing scores', () => {
    const initial = createInitialPartyState();
    const next = partyReducer(initial, {
      type: 'SUBMIT_COSTUME_VOTES',
      voterId: 'kong',
      ratings: {
        kong: 5, // self-vote allowed
        arm: 4,
        james: 5,
      },
    });

    const kong = next.participants.find((p) => p.id === 'kong');
    expect(kong?.hasVotedCostume).toBe(true);
    expect(next.room.costumeRevealed).toBe(false);
    expect(
      next.costumeVotes.find((v) => v.voterId === 'kong' && v.targetId === 'kong')?.stars
    ).toBe(5);
  });

  it('adds custom words without duplicates or empty whitespace', () => {
    const initial = createInitialPartyState();
    const withNew = partyReducer(initial, {
      type: 'ADD_CUSTOM_WORD',
      word: '  ซานต้าขี่ฟีโน่  ',
    });
    expect(withNew.room.customWords).toContain('ซานต้าขี่ฟีโน่');

    const withDup = partyReducer(withNew, {
      type: 'ADD_CUSTOM_WORD',
      word: 'ซานต้าขี่ฟีโน่',
    });
    expect(withDup.room.customWords.length).toBe(withNew.room.customWords.length);
  });

  it('enforces photobooth privacy flow: saved private first, then explicit SEND_PHOTO_TO_TV', () => {
    const initial = createInitialPartyState();
    const withPhoto = partyReducer(initial, {
      type: 'ADD_PHOTO',
      photo: {
        id: 'photo-test-1',
        uploaderId: 'prae',
        mode: '4cut',
        imageUrl: 'data:image/jpeg;base64,TEST',
        showOnTv: false,
        createdAt: '2026-12-25T21:00:00.000Z',
      },
    });
    expect(withPhoto.photos[0].showOnTv).toBe(false);

    const sent = partyReducer(withPhoto, {
      type: 'SET_PHOTO_ON_TV',
      photoId: 'photo-test-1',
      showOnTv: true,
    });
    expect(sent.photos.find((p) => p.id === 'photo-test-1')?.showOnTv).toBe(true);
  });

  it('requires authorName from participant on Memory Wall submission and keeps hidden until revealed', () => {
    const initial = createInitialPartyState();
    const submitted = partyReducer(initial, {
      type: 'SUBMIT_MEMORY',
      authorId: 'tae',
      message: 'ปีหน้าเจอกันอีกนะทุกคน!',
      photoUrl: undefined,
    });

    const added = submitted.memories[submitted.memories.length - 1];
    expect(added.authorName).toBe('เต้');
    expect(added.isShown).toBe(false);

    const revealed = partyReducer(submitted, {
      type: 'REVEAL_MEMORY',
      memoryId: added.id,
    });
    expect(revealed.room.activeMemoryId).toBe(added.id);
    expect(revealed.memories.find((m) => m.id === added.id)?.isShown).toBe(true);
  });

  it('resets mock data cleanly back to 6 seeded participants while preserving monotonic nonces', () => {
    const initial = createInitialPartyState();
    const afterGift = partyReducer(initial, { type: 'OPEN_GIFT_BOX', boxIndex: 0 });
    const afterWheel = partyReducer(afterGift, { type: 'SPIN_PENALTY_WHEEL', loserId: 'arm' });
    const afterCue = partyReducer(afterWheel, { type: 'TRIGGER_AUDIO_CUE', kind: 'fahh' });
    const reset = partyReducer(afterCue, { type: 'RESET_MOCK_DATA' });

    expect(reset.participants).toHaveLength(6);
    expect(reset.room.currentScene).toBe('lobby');
    expect(reset.room.costumeRevealed).toBe(false);
    // Monotonic nonces prevent TV client refs from ignoring post-reset spins/cues
    expect(reset.room.giftSpinNonce).toBeGreaterThanOrEqual(afterGift.room.giftSpinNonce);
    expect(reset.room.wheel.spinNonce).toBeGreaterThanOrEqual(afterWheel.room.wheel.spinNonce);
  });

  it('preserves monotonic giftSpinNonce on REGENERATE_GIFT_PAIRS', () => {
    const initial = createInitialPartyState();
    const opened = partyReducer(initial, { type: 'OPEN_GIFT_BOX', boxIndex: 0 });
    const regen = partyReducer(opened, { type: 'REGENERATE_GIFT_PAIRS' });

    expect(regen.room.activeGiftIndex).toBeNull();
    expect(regen.room.giftSpinNonce).toBeGreaterThanOrEqual(opened.room.giftSpinNonce);
    expect(regen.giftPairs.every((g) => !g.isOpened && g.giverId !== g.receiverId)).toBe(true);
  });

  it('does not wipe already-opened giftPairs when a new participant joins mid-event', () => {
    const initial = createInitialPartyState();
    const opened = partyReducer(initial, { type: 'OPEN_GIFT_BOX', boxIndex: 0 });
    const joined = partyReducer(opened, {
      type: 'ADD_PARTICIPANT',
      participant: {
        id: 'late-guest',
        name: 'บาส',
        avatarUrl: '',
        hasVotedCostume: false,
      },
    });

    expect(joined.participants.some((p) => p.id === 'late-guest')).toBe(true);
    expect(joined.giftPairs[0].isOpened).toBe(true);
    expect(joined.giftPairs).toEqual(opened.giftPairs);
  });

  it('auto-regenerates giftPairs when a new participant joins BEFORE any box is opened', () => {
    const initial = createInitialPartyState();
    const joined = partyReducer(initial, {
      type: 'ADD_PARTICIPANT',
      participant: {
        id: 'early-guest',
        name: 'บาส',
        avatarUrl: '',
        hasVotedCostume: false,
      },
    });

    expect(joined.giftPairs).toHaveLength(7);
    expect(joined.giftPairs.every((g) => g.giverId !== g.receiverId)).toBe(true);
  });

  it('supports timer start, pause, reset and penalty wheel spin/finish transitions', () => {
    const initial = createInitialPartyState();
    const started = partyReducer(initial, { type: 'START_TIMER', now: 10_000 });
    expect(started.room.timerEndAt).toBe(70_000);

    const paused = partyReducer(started, { type: 'PAUSE_TIMER', now: 25_000 });
    expect(paused.room.timerEndAt).toBeNull();
    expect(paused.room.timerRemainingPaused).toBe(45);

    const resumed = partyReducer(paused, { type: 'START_TIMER', now: 30_000 });
    expect(resumed.room.timerEndAt).toBe(75_000);

    const resetTimer = partyReducer(resumed, { type: 'RESET_TIMER' });
    expect(resetTimer.room.timerEndAt).toBeNull();
    expect(resetTimer.room.timerRemainingPaused).toBeNull();

    const spun = partyReducer(resetTimer, { type: 'SPIN_PENALTY_WHEEL', loserId: 'kong' });
    expect(spun.room.wheel.spinning).toBe(true);
    expect(spun.room.wheel.targetLoserId).toBe('kong');

    const finished = partyReducer(spun, {
      type: 'FINISH_PENALTY_WHEEL',
      resultLabel: 'เต้น Jingle Bells 15 วิ',
    });
    expect(finished.room.wheel.spinning).toBe(false);
    expect(finished.room.wheel.lastResultLabel).toBe('เต้น Jingle Bells 15 วิ');
  });

  it('recycles word pool cleanly when all words in selected category are used', () => {
    let s = createInitialPartyState();
    s = partyReducer(s, { type: 'SET_WORD_CATEGORY', category: 'custom' });
    s = partyReducer(s, { type: 'DRAW_NEXT_WORD' });
    s = partyReducer(s, { type: 'DRAW_NEXT_WORD' });
    const recycled = partyReducer(s, { type: 'DRAW_NEXT_WORD' });
    expect(recycled.room.activeWord).not.toBeNull();
  });
});
