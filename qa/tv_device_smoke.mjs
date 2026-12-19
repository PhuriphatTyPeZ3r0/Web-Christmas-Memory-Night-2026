// TV device smoke walk: drives the live backend room XMAS26 through all 6 scenes
// and captures an ADB screenshot of the TV after each step.
// Run: node qa/tv_device_smoke.mjs <baseUrl> <adbSerial> <outDir>
import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.argv[2] || 'http://localhost:8080';
const SERIAL = process.argv[3] || '192.168.1.38:5555';
const OUT = process.argv[4] || 'qa/out/tv';
const ROOM = 'XMAS26';
const api = (p) => `${BASE}/api/rooms/${ROOM}${p}`;
mkdirSync(OUT, { recursive: true });

async function call(method, url, { token, body, key } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (key) headers['Idempotency-Key'] = key;
  const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let json = null;
  try { json = await res.json(); } catch { /* empty */ }
  return { status: res.status, json };
}

function shot(name) {
  const file = join(OUT, `${name}.png`);
  const buf = execFileSync('adb', ['-s', SERIAL, 'exec-out', 'screencap', '-p'], { maxBuffer: 32 * 1024 * 1024 });
  writeFileSync(file, buf);
  console.log(`shot ${name} -> ${file}`);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const key = (p) => `${p}-${randomUUID()}`;

async function main() {
  const host = (await call('POST', api('/auth/pin'), { body: { pin: '2026', device_label: 'tv-smoke' } })).json?.token;
  if (!host) throw new Error('host login failed');

  // 1. Lobby
  await call('POST', api('/scene'), { token: host, key: key('tv-lobby'), body: { scene: 'lobby' } });
  await wait(1200); shot('01-lobby');

  // 2. Costume (locked, then revealed)
  await call('POST', api('/costume/reveal'), { token: host, key: key('tv-lock'), body: { revealed: false } });
  await call('POST', api('/scene'), { token: host, key: key('tv-costume'), body: { scene: 'costume' } });
  await wait(1200); shot('02-costume-locked');
  await call('POST', api('/costume/reveal'), { token: host, key: key('tv-reveal'), body: { revealed: true } });
  await wait(1200); shot('03-costume-revealed');
  await call('POST', api('/costume/reveal'), { token: host, key: key('tv-lock2'), body: { revealed: false } });

  // 3. Game arena (word + timer)
  await call('POST', api('/scene'), { token: host, key: key('tv-game'), body: { scene: 'game' } });
  await call('POST', api('/game/config'), { token: host, body: { active_game: 'headbanz', round_seconds: 60, start_timer: true, active_word: 'อ้ายมาสี่คน' } });
  await wait(1500); shot('04-game-arena');

  // 4. Penalty wheel
  await call('POST', api('/game/config'), { token: host, body: { active_game: 'wheel', clear_timer: true } });
  await call('POST', api('/game/wheel/spin'), { token: host, body: {} });
  await wait(1500); shot('05-game-wheel');

  // 5. Photobooth
  await call('POST', api('/scene'), { token: host, key: key('tv-photo'), body: { scene: 'photobooth' } });
  await wait(1500); shot('06-photobooth');

  // 6. Gift (ensure a batch and open one draw)
  let batch = (await call('POST', api('/gifts/draw-batch'), { token: host, key: key('tv-batch') })).json;
  if (!batch?.draws?.length) batch = (await call('GET', api('/snapshot'))).json?.gift_draws;
  const pending = (batch?.draws || []).find((d) => d.reveal_state === 'pending');
  await call('POST', api('/scene'), { token: host, key: key('tv-gift'), body: { scene: 'gift' } });
  await wait(1200); shot('07-gift-carousel');
  if (pending) {
    const opened = await call('POST', api(`/gifts/${pending.draw_id}/open`), { token: host, key: key('tv-open'), body: { lock_token: randomUUID() } });
    console.log('gift open status', opened.status);
  }
  await wait(1500); shot('08-gift-reveal');

  // 7. Memory wall
  const mem = await call('POST', api('/memories'), { token: host, key: key('tv-mem'), body: { message: 'ขอบคุณทุกคนสำหรับคืนนี้! คืนแห่งความทรงจำ 2026' } });
  if (mem.json?.memory_id) {
    await call('POST', api(`/memories/${mem.json.memory_id}/spotlight`), { token: host, key: key('tv-spot'), body: {} });
  }
  await call('POST', api('/scene'), { token: host, key: key('tv-memory'), body: { scene: 'memory' } });
  await wait(1500); shot('09-memory');

  // Quiesce to lobby
  await call('POST', api('/scene'), { token: host, key: key('tv-back'), body: { scene: 'lobby' } });
  await wait(1000); shot('10-back-to-lobby');
}

main().catch((e) => { console.error('tv smoke crashed:', e); process.exit(1); });
