# Update - 2026-12-19

## สรุป
ล้างข้อมูล mock/demo ออกจาก production, แก้สคริปต์ reset, อัปเดตโค้ดหน้าเว็บ และ deploy ขึ้น production เรียบร้อย

## สิ่งที่ทำ

### 1. แก้ seed สำหรับ production (`sql/seed_prod.sql`)
- ลบข้อมูลตัวอย่างทั้งหมด (ผู้เล่น 8 ชื่อ, เกม, ของขวัญ, รูป, ความทรงจำ ฯลฯ) ออก
- เหลือแค่ห้อง `XMAS26`, host ชื่อ `Host`, membership ของ host และ `tv_stage`, รายการเพลง, และแผนที่ BGM
- แก้ membership `tv_stage` ให้ role = `tv_stage` และ status = `active` (เดิม status เป็น NULL)
- แก้ `metadata_json` ของ audit log ให้เป็น JSON object ที่ถูกต้อง

### 2. แก้สคริปต์ reset (`deploy/reset_db.py`)
- รองรับ `--neon-backup-branch` เพื่อสำรองข้อมูล base ด้วย Neon branch ก่อนล้าง
- ลบ gift draws และ gift boxes ของห้องก่อนลบห้อง (เดิมติด FK `ON DELETE RESTRICT`)
- ตรวจ schema หลัง reset และ seed ห้อง `XMAS26` ใหม่

### 3. ลบโค้ด mock ฝั่งหน้าเว็บ
- `src/lib/seed.ts`: ลบข้อมูล demo ออก
- `src/lib/store.tsx`: เปลี่ยน localStorage key เป็น `state-v2` และลบ key เก่า `state-v1`
- `src/lib/image-utils.ts`, `src/components/play/PlayPhotoboothTab.tsx`: ลบกล้องจำลองและโค้ดที่เกี่ยวข้อง

### 4. อัปเดตเอกสาร (`deploy/README.md`)
- แก้คำอธิบาย seed และวิธีเข้าร่วมห้องให้ตรงกับข้อมูลจริง

### 5. Reset ฐานข้อมูล production
- สำรองข้อมูลด้วย Neon branch `pre-mock-clean-20261219` (`br-icy-star-bijgdq6x`)
- ผลหลัง reset: มี 1 ห้อง (`XMAS26`), 1 ผู้เล่น (`Host`), 2 memberships, 0 ข้อมูลเกม/ของขวัญ/รูป/ความทรงจำ/ชุด/โหวต, 9 เพลง, 6 แถว BGM map
- สถานะห้อง: `lobby`, ชื่อห้อง `Christmas Memory Night 2026`

### 6. Deploy ขึ้น production
- อัปโหลดโค้ดไป EC2 `/opt/xmas` และ build containers ใหม่ (`docker compose up -d --build`)
- ตรวจหลัง deploy:
  - `GET /health` คืน `{"status":"ok","db":"connected"}`
  - containers `deploy-backend-1`, `deploy-web-1`, `deploy-caddy-1` ทำงานปกติ
  - ไฟล์ JS ใหม่ไม่มีข้อความ `กล้องจำลอง` แล้ว
- `npm run typecheck` ผ่าน

## ไฟล์ที่เปลี่ยน
- `deploy/README.md`
- `deploy/reset_db.py`
- `sql/seed_prod.sql`
- `src/components/play/PlayPhotoboothTab.tsx`
- `src/lib/image-utils.ts`
- `src/lib/seed.ts`
- `src/lib/store.tsx`
- `update.md` (ใหม่)
