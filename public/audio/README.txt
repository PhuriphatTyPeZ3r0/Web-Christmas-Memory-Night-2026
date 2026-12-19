คืนแห่งความทรงจำ 2026 — โฟลเดอร์ไฟล์เสียง (served at /audio/*)

A) TV BGM Playlist (ดู tv-client/dist/playlist.json)
วางไฟล์จริงในโฟลเดอร์นี้ (หรือเปลี่ยน path ใน playlist.json):
  1. bgm_01_winter_morning_glow.wav     (Winter Morning Glow)            — lobby / QR check-in
  2. bgm_02_hearthside_bells_inst.wav   (Hearthside Bells (Instrumental)) — costume voting / game / photobooth
  3. bgm_03_ribboned_midnight_inst.wav  (Ribboned Midnight (Instrumental)) — costume reveal / gift / closing
  4. bgm_04_frost_on_the_window_inst.wav (Frost on the Window (Instrumental)) — memory wall

- รองรับ fallback อัตโนมัติ: ถ้าไม่มี .wav ระบบจะลอง .mp3 แล้ว .ogg ด้วยชื่อเดียวกัน
  เช่น bgm_01_winter_morning_glow.mp3
- ถ้าไม่มีไฟล์ใดเลย: ระบบไม่ crash, แสดงชื่อแทร็กบนมุมจอ /tv ตามปกติ
  และพิมพ์ console.warn ครั้งเดียวต่อแทร็ก
- ไฟล์เสียงถูก serve จาก backend ที่ /audio/* (ใน production ผ่าน Caddy -> backend)

B) Custom SFX
- fahh.mp3 -> Gift Exchange Pop-up Reveal และ Host SFX pad
  ถ้าไม่มี จะใช้เสียง synth "Fahh!" ในตัวแทน
