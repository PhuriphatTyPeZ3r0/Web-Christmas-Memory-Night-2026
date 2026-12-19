// Integration QA against live backend-axum + Neon dev. Run: node qa/run_qa.mjs [baseUrl]
// Mutates the dev room XMAS26 (scene, votes, photos, gift opens); re-run seed_dev.sql to reset.
import { randomUUID } from 'node:crypto';

const BASE = process.argv[2] || 'http://localhost:8080';
const ROOM = 'XMAS26';
const api = (p) => `${BASE}/api/rooms/${ROOM}${p}`;
const results = [];

function record(name, ok, detail = '') {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
}

async function call(method, url, { token, body, key } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers['Idempotency-Key'] = key;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty body */ }
  return { status: res.status, json, headers: res.headers };
}

async function main() {
  const health = await call('GET', `${BASE}/health`);
  record('health reports db connected', health.status === 200 && health.json?.db === 'connected');

  const hostLogin = await call('POST', api('/auth/pin'), { body: { pin: '2026', device_label: 'qa-host' } });
  record('host PIN 2026 accepted', hostLogin.status === 200 && hostLogin.json?.role === 'host');
  const host = hostLogin.json?.token;
  const badPin = await call('POST', api('/auth/pin'), { body: { pin: '0000' } });
  record('wrong PIN rejected (401)', badPin.status === 401);

  const snap0 = (await call('GET', api('/snapshot'))).json;
  const participants = snap0.participants;
  const p1 = participants[1].participant_id;
  const p2 = participants[2].participant_id;
  const playerLogin = await call('POST', api('/auth/join'), { body: { participant_id: p1, role: 'player', device_label: 'qa-player' } });
  const player = playerLogin.json?.token;
  record('player join succeeds', playerLogin.status === 200 && playerLogin.json?.scope === 'play');
  const hostJoin = await call('POST', api('/auth/join'), { body: { role: 'host', display_name: 'x' } });
  record('/auth/join cannot mint a host (403)', hostJoin.status === 403);
  const tvLogin = await call('POST', api('/auth/join'), { body: { role: 'tv_stage', device_label: 'qa-tv' } });
  record('tv_stage join succeeds', tvLogin.status === 200 && tvLogin.json?.scope === 'tv');

  // RBAC
  const playerScene = await call('POST', api('/scene'), { token: player, body: { scene: 'costume' } });
  record('player cannot change scene (403)', playerScene.status === 403);
  const anonScene = await call('POST', api('/scene'), { body: { scene: 'costume' } });
  record('anonymous cannot change scene (401)', anonScene.status === 401);
  const playerReveal = await call('POST', api('/costume/reveal'), { token: player, body: { revealed: true } });
  record('player cannot reveal costume scores (403)', playerReveal.status === 403);

  // Idempotency
  const key = `qa-scene-${randomUUID()}`;
  const s1 = await call('POST', api('/scene'), { token: host, key, body: { scene: 'costume' } });
  const s2 = await call('POST', api('/scene'), { token: host, key, body: { scene: 'costume' } });
  record('idempotent first call 200', s1.status === 200);
  record('idempotent replay returns same event_seq + X-Idempotent-Replay',
    s2.status === 200 && s2.json?.event_seq === s1.json?.event_seq && s2.headers.get('x-idempotent-replay') === 'true',
    `seq ${s1.json?.event_seq} vs ${s2.json?.event_seq}`);

  // Hard gate: costume scores hidden until reveal
  await call('POST', api('/costume/reveal'), { token: host, body: { revealed: false } });
  const hidden = (await call('GET', api('/snapshot'))).json;
  const leak = JSON.stringify(hidden.costume_entries).match(/avg_stars|total_stars/);
  record('scores hidden while costume_revealed=false', hidden.costume_leaderboard === null && !leak);
  await call('POST', api('/costume/reveal'), { token: host, key: `qa-rev-${randomUUID()}`, body: { revealed: true } });
  const shown = (await call('GET', api('/snapshot'))).json;
  record('leaderboard appears after reveal', Array.isArray(shown.costume_leaderboard) && shown.costume_leaderboard.length > 0);
  await call('POST', api('/costume/reveal'), { token: host, body: { revealed: false } });

  // Hard gate: photo consent
  const photo = await call('POST', api('/photos'), { token: player, body: { mode: 'single', object_url: '/uploads/qa.webp', thumb_url: '/uploads/qa-t.webp', mime_type: 'image/webp', width: 1080, height: 840, byte_size: 1000 } });
  record('new photo defaults show_on_tv=false', photo.status === 200 && photo.json?.show_on_tv === false);
  const photoId = photo.json?.photo_id;
  const tvSnap = (await call('GET', api('/snapshot'), { token: tvLogin.json.token })).json;
  record('unconsented photo absent from TV snapshot', !tvSnap.photos.some((p) => p.photo_id === photoId));
  const consent = await call('POST', api(`/photos/${photoId}/consent`), { token: player, key: `qa-consent-${randomUUID()}`, body: { allow_tv: true } });
  const after = (await call('GET', api('/snapshot'))).json;
  record('photo appears only after explicit consent', consent.status === 200 && after.photos.some((p) => p.photo_id === photoId));

  // Hard gate: named memories
  const anon = await call('POST', api('/memories'), { token: player, body: { message: 'hello', anonymous: true } });
  record('anonymous memory rejected (400)', anon.status === 400);
  const blank = await call('POST', api('/memories'), { token: player, body: { message: '   ' } });
  record('blank memory rejected (400)', blank.status === 400);
  const mem = await call('POST', api('/memories'), { token: player, key: `qa-mem-${randomUUID()}`, body: { message: 'ขอบคุณทุกคน' } });
  record('named memory accepted, hidden, has author_name', mem.status === 200 && mem.json?.is_shown === false && !!mem.json?.author_name);

  // Costume vote self-vote setting + stars bounds
  const badStars = await call('POST', api('/costume/votes'), { token: player, body: { entry_id: randomUUID(), stars: 9 } });
  record('stars outside 1..5 rejected (4xx)', badStars.status >= 400 && badStars.status < 500);

  // Gift race
  const batch = await call('POST', api('/gifts/draw-batch'), { token: host, key: `qa-batch-${randomUUID()}` });
  record('derangement batch created', batch.status === 200 && batch.json?.draw_count >= 2);
  const noReceiver = batch.json?.draws?.every((d) => d.receiver_id === null);
  record('receivers hidden before open', noReceiver === true);
  const drawId = batch.json?.draws?.[0]?.draw_id;
  const race = await Promise.all(Array.from({ length: 5 }, () =>
    call('POST', api(`/gifts/${drawId}/open`), { token: host, key: `qa-open-${randomUUID()}`, body: { lock_token: randomUUID() } })));
  const wins = race.filter((r) => r.status === 200).length;
  const conflicts = race.filter((r) => r.status === 409).length;
  record('5 concurrent opens: exactly 1 wins, 4 conflict', wins === 1 && conflicts === 4, `wins=${wins} conflicts=${conflicts}`);
  const winner = race.find((r) => r.status === 200)?.json;
  record('winner reveals different giver and receiver', winner && winner.giver_id !== winner.receiver_id);

  // event_seq replay after simulated disconnect
  const latest = (await call('GET', api('/snapshot'))).json.latest_event_seq;
  const missedKeys = ['gift', 'memory', 'lobby', 'game'];
  for (const scene of missedKeys) await call('POST', api('/scene'), { token: host, key: `qa-m-${randomUUID()}`, body: { scene } });
  await new Promise((r) => setTimeout(r, 1000)); // stands in for the TV being offline
  const replay = (await call('GET', api(`/events?after_seq=${latest}`))).json;
  const seqs = replay.events.map((e) => e.event_seq);
  const ordered = seqs.every((s, i) => i === 0 || s === seqs[i - 1] + 1);
  record('replay after_seq returns the 4 missed events, gap-free and ordered',
    replay.events.length >= 4 && ordered && seqs[0] === latest + 1, `seqs=${seqs.join(',')}`);

  // Quiesce the room
  await call('POST', api('/scene'), { token: host, body: { scene: 'lobby' } });

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => { console.error('QA crashed:', e); process.exit(2); });
