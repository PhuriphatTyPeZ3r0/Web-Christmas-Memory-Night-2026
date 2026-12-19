import { describe, expect, it, vi } from 'vitest';
import {
  buildWsUrl,
  checkBackendHealth,
  createRoomApiClient,
  generateIdempotencyKey,
  mapSfxKindToTrackTitle,
  mapSnapshotToPartyState,
  type SnapshotResponse,
} from '@/lib/api-client';
import {
  BAKED_PHOTOBOOTH_SPECS,
  PHOTOBOOTH_STAMP_TEXT,
} from '@/lib/image-utils';
import { createInitialPartyState } from '@/lib/seed';

function makeMockFetch(
  responder: (url: string, init?: RequestInit) => Promise<{ ok: boolean; status: number; jsonBody: unknown }>
): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    const res = await responder(url, init);
    return {
      ok: res.ok,
      status: res.status,
      text: async () => JSON.stringify(res.jsonBody),
      json: async () => res.jsonBody,
    } as unknown as Response;
  });
}

describe('api-client & Frozen Aurora parity helpers', () => {
  it('generates unique UUID-formatted Idempotency-Key values', () => {
    const keys = new Set(Array.from({ length: 20 }, () => generateIdempotencyKey()));
    expect(keys.size).toBe(20);
    for (const k of keys) {
      expect(k.length).toBeGreaterThanOrEqual(32);
    }
  });

  it('builds WebSocket URLs for http and https backends', () => {
    expect(buildWsUrl('http://localhost:8080/', 'xmas26')).toBe(
      'ws://localhost:8080/ws/rooms/XMAS26'
    );
    expect(buildWsUrl('https://party.example.com', 'XMAS26')).toBe(
      'wss://party.example.com/ws/rooms/XMAS26'
    );
  });

  it('probes /health cleanly and reports offline on network failure', async () => {
    const onlineFetch = makeMockFetch(async () => ({
      ok: true,
      status: 200,
      jsonBody: { status: 'ok', db: 'connected', service: 'christmas-memory-night-backend' },
    }));
    const ok = await checkBackendHealth('http://localhost:8080', 500, onlineFetch);
    expect(ok.online).toBe(true);
    expect(ok.db).toBe('connected');

    const failingFetch = vi.fn(async () => {
      throw new Error('ECONNREFUSED');
    }) as unknown as typeof fetch;
    const offline = await checkBackendHealth('http://localhost:8080', 500, failingFetch);
    expect(offline.online).toBe(false);
  });

  it('attaches Idempotency-Key on room mutations and enforces non-anonymous memories', async () => {
    const calls: Array<{ url: string; method?: string; headers: Record<string, string>; body: unknown }> = [];
    const mockFetch = makeMockFetch(async (url, init) => {
      calls.push({
        url,
        method: init?.method,
        headers: (init?.headers as Record<string, string>) ?? {},
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      });
      return { ok: true, status: 200, jsonBody: { ok: true } };
    });

    const client = createRoomApiClient('XMAS26', 'http://localhost:8080', mockFetch);
    await client.setScene('gift');
    await client.setPhotoConsent('photo-uuid-1', true);
    await client.createMemory({ message: 'สุขสันต์วันคริสต์มาส 2026' });

    expect(calls).toHaveLength(3);
    expect(calls[0].url).toBe('http://localhost:8080/api/rooms/XMAS26/scene');
    expect(calls[0].headers['Idempotency-Key']).toBeTruthy();
    expect(calls[0].body).toEqual({ scene: 'gift' });

    expect(calls[1].url).toBe(
      'http://localhost:8080/api/rooms/XMAS26/photos/photo-uuid-1/consent'
    );
    expect(calls[1].headers['Idempotency-Key']).toBeTruthy();
    expect(calls[1].body).toEqual({ allow_tv: true });

    expect(calls[2].url).toBe('http://localhost:8080/api/rooms/XMAS26/memories');
    expect(calls[2].body).toEqual({
      message: 'สุขสันต์วันคริสต์มาส 2026',
      anonymous: false,
    });
  });

  it('maps backend SnapshotResponse to PartyStoreState with metadata and audio_owner parity', () => {
    const prev = createInitialPartyState();
    const snapshot: SnapshotResponse = {
      room: {
        room_id: 'room-1',
        room_code: 'XMAS26',
        event_title: 'คืนแห่งความทรงจำ',
        created_at: '2026-12-25T12:00:00Z',
      },
      state: {
        current_scene: 'memory',
        costume_revealed: true,
        active_game: 'headbanz',
        active_word: 'ซานต้าคลอส',
        round_seconds: 60,
        timer_end_at: null,
        state_version: 42,
        updated_at: '2026-12-25T15:00:00Z',
      },
      settings: {
        allow_self_vote: true,
        enable_photobooth_countdown: true,
        enable_gift_hint: false,
        allow_anonymous_memory: false,
        gift_budget_thb: 300,
      },
      participants: [
        {
          participant_id: 'pid-1',
          display_name: 'อาร์ม',
          avatar_url: null,
          role: 'host',
          joined_at: '2026-12-25T12:01:00Z',
        },
        {
          participant_id: 'pid-2',
          display_name: 'มิ้นท์',
          avatar_url: null,
          role: 'player',
          joined_at: '2026-12-25T12:02:00Z',
        },
      ],
      costume_entries: [
        {
          entry_id: 'entry-1',
          participant_id: 'pid-1',
          participant_name: 'อาร์ม',
          costume_name: 'โกโจ ซานต้า',
          asset_id: null,
          image_url: null,
          submitted_at: '2026-12-25T12:10:00Z',
          vote_count: 2,
        },
      ],
      costume_voted_ids: ['entry-1'],
      costume_leaderboard: [
        {
          rank: 1,
          entry_id: 'entry-1',
          participant_id: 'pid-1',
          participant_name: 'อาร์ม',
          costume_name: 'โกโจ ซานต้า',
          image_url: null,
          avg_stars: 5.0,
          total_stars: 10,
          vote_count: 2,
        },
      ],
      game: {
        active_game: 'headbanz',
        active_word: 'ซานต้าคลอส',
        round_seconds: 60,
        timer_end_at: null,
        words: [
          {
            word_id: 'w-1',
            game_type: 'both',
            category: 'custom',
            word_text: 'อ้ายมาสี่คน',
            is_custom: true,
            submitted_by: 'pid-1',
            is_used: false,
          },
        ],
        penalties: [
          {
            penalty_id: 'pen-1',
            title: 'เต้น Jingle Bells',
            slice_color: '#B71C2B',
            is_active: true,
          },
        ],
        recent_rounds: [],
      },
      photos: [
        {
          photo_id: 'ph-1',
          uploader_id: 'pid-1',
          uploader_name: 'อาร์ม',
          asset_id: 'a-1',
          mode: '4cut',
          show_on_tv: true,
          object_url: '/baked/photobooth-frame-4cut.png',
          thumb_url: null,
          created_at: '2026-12-25T13:00:00Z',
        },
      ],
      gift_boxes: [
        {
          box_id: 'b-1',
          box_number: 1,
          giver_id: 'pid-1',
          giver_name: 'อาร์ม',
          hint_text: null,
        },
      ],
      gift_batch: {
        batch_id: 'batch-1',
        is_active: true,
        created_at: '2026-12-25T13:30:00Z',
        draws: [
          {
            draw_id: 'draw-1',
            box_id: 'b-1',
            box_number: 1,
            open_order: 1,
            reveal_state: 'opened',
            opened_at: '2026-12-25T14:00:00Z',
            giver_id: 'pid-1',
            giver_name: 'อาร์ม',
            receiver_id: 'pid-2',
            receiver_name: 'มิ้นท์',
          },
        ],
      },
      memories: [
        {
          memory_id: 'mem-1',
          author_id: 'pid-2',
          author_name: 'มิ้นท์',
          author_avatar_url: null,
          message: 'ขอบคุณทุกคนสำหรับคืนนี้',
          is_shown: true,
          display_order: 1,
          shown_at: '2026-12-25T14:30:00Z',
          created_at: '2026-12-25T14:20:00Z',
          attachments: [],
        },
      ],
      audio_settings: {
        bgm_volume: 0.65,
        sfx_volume: 0.9,
        audio_owner: 'host',
        updated_at: '2026-12-25T14:40:00Z',
      },
      audio_tracks: [],
      scene_bgm_map: [],
      latest_event_seq: 99,
    };

    const { state, meta } = mapSnapshotToPartyState(snapshot, prev);
    expect(state.room.currentScene).toBe('memory');
    expect(state.room.costumeRevealed).toBe(true);
    expect(state.room.hostAudioOutputsBgm).toBe(true);
    expect(state.room.bgmVolume).toBe(0.65);
    expect(state.room.sfxVolume).toBe(0.9);
    expect(state.photos).toHaveLength(1);
    expect(state.photos[0].showOnTv).toBe(true);
    expect(state.memories[0].authorName).toBe('มิ้นท์');
    expect(state.room.activeMemoryId).toBe('mem-1');
    expect(state.giftPairs[0].isOpened).toBe(true);
    expect(meta.costumeEntryIdByParticipant['pid-1']).toBe('entry-1');
    expect(meta.giftDrawIdByBoxNumber[1]).toBe('draw-1');
    expect(meta.latestEventSeq).toBe(99);
    expect(mapSfxKindToTrackTitle('fahh')).toBe('fahh');
    expect(mapSfxKindToTrackTitle('wheelTick')).toBe('wheel_tick');
  });

  it('keeps baked photobooth frame specs aligned with public/baked/manifest.json', () => {
    expect(PHOTOBOOTH_STAMP_TEXT).toBe('คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน');

    expect(BAKED_PHOTOBOOTH_SPECS.single.objectUrl).toBe('/baked/photobooth-frame-single.png');
    expect(BAKED_PHOTOBOOTH_SPECS.single.width).toBe(920);
    expect(BAKED_PHOTOBOOTH_SPECS.single.height).toBe(740);
    expect(BAKED_PHOTOBOOTH_SPECS.single.photoWindows).toEqual([
      { x: 44, y: 42, width: 832, height: 556 },
    ]);

    expect(BAKED_PHOTOBOOTH_SPECS['4cut'].objectUrl).toBe('/baked/photobooth-frame-4cut.png');
    expect(BAKED_PHOTOBOOTH_SPECS['4cut'].width).toBe(480);
    expect(BAKED_PHOTOBOOTH_SPECS['4cut'].height).toBe(1080);
    expect(BAKED_PHOTOBOOTH_SPECS['4cut'].photoWindows).toHaveLength(4);
    expect(BAKED_PHOTOBOOTH_SPECS['4cut'].photoWindows[3]).toEqual({
      x: 34,
      y: 700,
      width: 412,
      height: 204,
    });
  });
});
