# คืนแห่งความทรงจำ • Christmas Memory Night 2026 (Local Mockup WebApp)

Local Mockup WebApp Prototype สำหรับทดสอบฟีเจอร์, Flow, Animation และระบบเสียงทั้งหมดของงาน **"คืนแห่งความทรงจำ" (Christmas Memory Night 2026)** บนเครื่อง PC เครื่องเดียวโดยไม่ต้องใช้ฐานข้อมูลภายนอก (ใช้ `localStorage` + `BroadcastChannel('christmas-memory-sync')`).

## วิธีรันบน Windows (ใช้ `pnpm run dev` หรือ `npm run dev` ได้เลย!)

รันคำสั่งมาตรฐานได้ทันทีจากโฟลเดอร์โปรเจกต์บน `H:\My Drive`:

```powershell
# รัน Dev Server ที่ http://localhost:3000 (พร้อม auto-sync + HMR ผ่าน local NTFS runtime)
pnpm run dev
# หรือ
npm run dev

# รัน Unit Tests / Typecheck / Production Build
pnpm test
pnpm run typecheck
pnpm run build
```

> เบื้องหลัง [scripts/run-local.mjs](scripts/run-local.mjs) จะตรวจหา `node_modules` ในโฟลเดอร์นี้ หากยังไม่มี (กรณีเก็บบน Google DriveFS `H:\`) จะซิงก์ซอร์สโค้ดไปรันบน Local NTFS (`%LOCALAPPDATA%\dev-node-modules\Web-Christmas-Memory-Night-2026`) และ watch การแก้ไฟล์ใน `src/` + `public/` ให้ร้อนๆ อัตโนมัติ (หรือรันผ่าน `.\start-mockup.ps1` ก็ได้เช่นกัน)

## Routes หลักทั้งหมด 5 หน้า
- `/` — **Launcher Hub:** ปุ่มเปิดทุกหน้าในแท็บใหม่, โหมด **Split-Screen Preview** (`TV + Host + Play` ข้างกัน), ลิงก์เปิดแท็บมือถือแยกตามรายชื่อเพื่อน และปุ่ม **Reset Mock Data**
- `/tv` — **Main TV Display (16:9):** ฉาก QR Lobby, ประกวดแต่งตัว (ซ่อนคะแนน + เช็กลิสต์ → เฉลยกราฟแท่ง + คอนเฟตติ), เกมปาร์ตี้ + วงล้อลงโทษ, โฟโต้บูธ, จับฉลากการ์ดหมุน + เสียง `Fahh!`, และ Memory Wall ทีละใบ
- `/play` — **Participant Mobile:** สลับตัวละคร mock 6 คน (`อาร์ม`, `พี่เจมส์`, `มิ้นท์`, `ก้อง`, `แพร`, `เต้`), แถบ Dev Viewport Preview (`iPhone SE`, `iPhone 13`, `S23+`, `iPad Pro`), โหวตดาว 1–5 (โหวตตัวเองได้), หน้าพักเกม `"กำลังเล่นเกม..."`, โฟโต้บูธ Single/4-Cut + กรอบคริสต์มาส 2026 + Privacy Flow, กล่องของขวัญ และ Memory Wall
- `/host` — **Host Control Panel:** สลับฉาก `/tv`, จับเวลา 60 วิ, สุ่มคำ Hybrid, สุ่มคู่ปิดตาตีหัวพ่อง, แก้ไข/หมุนวงล้อลงโทษ, สุ่ม Derangement & เปิดกล่อง, เปิด Memory ทีละใบ และ **Audio Mixer** (อัปโหลด BGM รายฉาก + Loop + BGM/SFX sliders + Audio Ducking 20%)
- `/archive` — **Post-Event Gallery:** คลังภาพ Photobooth (กรอง Single/4-Cut + Lightbox + ดาวน์โหลด) และการ์ด Memory Wall ที่เปิดแล้ว

## เพิ่มไฟล์เสียง `fahh.mp3` จริง (ไม่บังคับ)
วางไฟล์ไว้ที่ `public/audio/fahh.mp3` ระบบจะตรวจจับและเล่นอัตโนมัติ (หากไม่มีไฟล์ ระบบจะใช้เสียงสังเคราะห์ Web Audio API Fallback แทนให้ทันที)

## Production Deployment (AWS + Neon production branch)

ระบบ production ออนไลน์แล้วที่ https://xmas.18-139-30-124.sslip.io (Room `XMAS26`, Host PIN `2026`)

- TV kiosk URL: `https://xmas.18-139-30-124.sslip.io/tv-stage/?room=XMAS26` (APK ค่าเริ่มต้นชี้ URL นี้แล้ว)
- รายละเอียดสถาปัตยกรรม, คำสั่ง deploy/rollback/reset DB/teardown และค่าใช้จ่าย: [deploy/README.md](deploy/README.md)
- ไฟล์ deploy: `deploy/` (`docker-compose.prod.yml`, `backend.Dockerfile`, `web.Dockerfile`, `Caddyfile`, `provision_aws.py`, `teardown_aws.py`, `ec2_bootstrap.sh`, `reset_db.py`)
