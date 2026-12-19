# Production Deployment — คืนแห่งความทรงจำ (Christmas Memory Night 2026)

สถานะ: **ออนไลน์จริงแล้ว (Production)**

| รายการ | ค่า |
| --- | --- |
| Public URL (HTTPS) | https://xmas.18-139-30-124.sslip.io |
| TV Stage (kiosk URL) | https://xmas.18-139-30-124.sslip.io/tv-stage/?room=XMAS26 |
| Health check | https://xmas.18-139-30-124.sslip.io/health |
| Web routes | `/`, `/tv`, `/play`, `/host`, `/archive` |
| Room code | `XMAS26` |
| Host PIN | `2026` (ดูวิธีเปลี่ยนด้านล่าง) |
| AWS Region / Instance | `ap-southeast-1` (Singapore) / EC2 `t3.small` (2 vCPU, 2 GB) + Elastic IP `18.139.30.124` |
| Neon | project `christmas-memory-night` → branch **production** (`br-shy-grass-biarfk0n`, endpoint `ep-lingering-mouse-bi4i0m8l`) |
| DNS / TLS | `xmas.18-139-30-124.sslip.io` (sslip.io ชี้เข้า IP อัตโนมัติ) + Let's Encrypt ผ่าน Caddy อัตโนมัติ |

> URL เป็นแบบ `sslip.io` ฟรี (ไม่มีโดเมนตัวเอง) — ใช้ได้จริงกับมือถือและ TLS ใช้ได้กับกล้องโฟโต้บูธ ถ้ามีโดเมนภายหลังให้แก้ `SITE_DOMAIN` ใน `/opt/xmas/deploy/.env` แล้ว `docker compose up -d caddy`

## สถาปัตยกรรม

```
Internet ──HTTPS(443)──▶ Caddy (TLS อัตโนมัติ, single origin)
                           ├── /api/*, /ws/*, /health, /tv-stage/*, /assets-baked/* ──▶ backend (Rust/Axum :8080)
                           └── อื่นๆ ทั้งหมด (/, /tv, /play, /host, /archive)      ──▶ web (Next.js standalone :3000)
                                                                                      │
                                                                                      ▼
                                                                          Neon PostgreSQL (branch production)
```

- ใช้ origin เดียวกันทั้งเว็บและ API (`NEXT_PUBLIC_API_URL` ฝังตอน build = `https://xmas.18-139-30-124.sslip.io`) ทำให้ QR บนทีวีชี้ไป `/play` ในโดเมนเดียวกัน และ WebSocket (`wss://`) ทำงานผ่าน Caddy ได้ทันที
- ไฟล์ใน `deploy/`:
  - `backend.Dockerfile` — build Rust release + คัดลอก `tv-client/dist` และ `assets-baked`
  - `web.Dockerfile` — build Next.js (`output: 'standalone'`)
  - `Caddyfile` — reverse proxy + HTTPS
  - `docker-compose.prod.yml` — stack: `backend`, `web`, `caddy`
  - `provision_aws.py` / `teardown_aws.py` — สร้าง/ลบทรัพยากร AWS (idempotent)
  - `ec2_bootstrap.sh` — สร้าง swap 4 GB + ติดตั้ง Docker/Compose บนเครื่อง EC2
  - `reset_db.py` — สำรองฐานข้อมูล ล้างข้อมูลเฉพาะห้องที่ระบุ แล้วใส่ production seed โดยเก็บ schema ไว้
- Seed production (`sql/seed_prod.sql`) เป็นข้อมูลสะอาด: ห้อง `XMAS26`, ผู้เข้างาน `Host`, host PIN, membership ของ host และ TV stage, แทร็กเสียง/BGM map — **ไม่มี** ผู้ร่วมงานตัวอย่าง, คำศัพท์เกม, บทลงโทษ, กล่องของขวัญ, ชุด/โหวต/รูป/ข้อความความทรงจำ (ผู้ร่วมงานเข้าร่วมและสร้างข้อมูลสดผ่าน `/play`)

## ไฟล์ลับ (อยู่นอก Google Drive — ห้าม commit)

เก็บไว้ที่ `C:\Users\iznamu\AppData\Local\xmas-deploy\`:

- `neon.key` — Neon API key (ใช้สร้าง/จัดการ branch)
- `neon.prod.env` — `DATABASE_URL` ของ branch production (pooled)
- `prod.env` — ไฟล์ env ที่อัปโหลดขึ้น `/opt/xmas/deploy/.env` บนเซิร์ฟเวอร์
- `xmas-prod-2026.pem` — SSH private key (สำเนาที่ใช้งานอยู่: `~/.ssh/xmas-prod-2026.pem`)

> แนะนำให้ rotate คีย์ที่เคยพิมพ์ในแชท (Neon API key, Stitch API key) หลังเสร็จงาน

## คำสั่งปฏิบัติการ (Operations)

### 1) เข้าเซิร์ฟเวอร์ / ดูสถานะ

```bash
ssh -i ~/.ssh/xmas-prod-2026.pem ubuntu@18.139.30.124
cd /opt/xmas
sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env ps
sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env logs -f backend web caddy
```

### 2) Deploy โค้ดชุดใหม่ (จากเครื่อง Windows)

```bash
cd "H:/My Drive/04_Projects_Portfolio/01_Dev_Engineering/Web-Christmas-Memory-Night-2026"
tar -czf - --exclude=node_modules --exclude=.next --exclude=backend-axum/target \
  --exclude=qa/out --exclude=deploy/.aws-state.json --exclude='*.pem' --exclude=stitch-export . \
  | ssh -i ~/.ssh/xmas-prod-2026.pem ubuntu@18.139.30.124 "tar -xzf - -C /opt/xmas"
ssh -i ~/.ssh/xmas-prod-2026.pem ubuntu@18.139.30.124 \
  "cd /opt/xmas && sudo docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build"
```

### 3) รีเซ็ตข้อมูลห้องกลับเป็น seed สะอาด (ก่อนเริ่มงานจริง)

```bash
cd "H:/My Drive/04_Projects_Portfolio/01_Dev_Engineering/Web-Christmas-Memory-Night-2026"
python deploy/reset_db.py "%LOCALAPPDATA%/xmas-deploy/neon.prod.env" --room XMAS26
```

สคริปต์สร้าง full database backup แบบ custom format ก่อนเริ่ม และจะไม่แก้ฐานข้อมูลหาก `pg_dump` ล้มเหลว จากนั้นลบแถวห้อง `XMAS26` ซึ่ง cascade เฉพาะข้อมูลของห้องนั้น แล้ว seed ใหม่ใน transaction เดียว โดยไม่ลบ schema, extension หรือห้องอื่น เก็บไฟล์ dump ไว้นอก repository และตรวจว่าสามารถ restore ได้

> ใช้สคริปต์นี้หลังการทดสอบ/QA ทุกครั้ง เพราะ QA จะสร้างรูป, ความทรงจำ, การเปิดกล่องของขวัญทดสอบ

### 4) รัน QA กับ production (แล้วรีเซ็ตฐานข้อมูลต่อ)

```bash
node qa/run_qa.mjs https://xmas.18-139-30-124.sslip.io
python deploy/reset_db.py "%LOCALAPPDATA%/xmas-deploy/neon.prod.env" --room XMAS26
```

### 5) เปลี่ยน Host PIN

PIN เก็บเป็น Argon2id hash ใน `tbl_room_memberships` (membership ของ host) — สร้าง hash ใหม่ด้วย Rust helper หรือ Argon2 CLI แล้วอัปเดต:

```sql
UPDATE tbl_room_memberships
SET host_pin_hash = '<argon2id PHC hash ของ PIN ใหม่>'
WHERE room_id = '11111111-1111-4111-8111-000000000001' AND role = 'host';
```

(ค่าเริ่มต้นคือ `2026`; ควรเปลี่ยนก่อนงานจริงถ้าไม่ต้องการให้ใครเดาได้)

### 6) ตั้งค่าทีวี TCL 40S5K_N

- APK kiosk ล่าสุด (ค่าเริ่มต้นเปิด production URL แล้ว): `tv-client/apk/memory-night-tv-kiosk-debug.apk`
- ติดตั้ง/เปิดผ่าน ADB:

```powershell
.\scripts\tv_adb_deploy.ps1 -TvIp 192.168.1.38:5555 -Mode install
.\scripts\tv_adb_deploy.ps1 -TvIp 192.168.1.38:5555 -Mode launch -ServerUrl "https://xmas.18-139-30-124.sslip.io/tv-stage/?room=XMAS26"
```

- หรือติดตั้ง APK ด้วยมือ: `adb -s 192.168.1.38:5555 install -r tv-client/apk/memory-night-tv-kiosk-debug.apk` แล้วเปิดแอป "Memory Night TV" จากหน้า Launcher ของทีวี
- กดปุ่ม **OK** บนรีโมตหนึ่งครั้งเพื่อปลดล็อกเสียง (นโยบาย autoplay ของ WebView)

### 7) มือถือผู้ร่วมงาน

สแกน QR บนหน้าจอทีวี (ชี้ไปที่ `https://xmas.18-139-30-124.sslip.io/play?room=XMAS26`) แล้วกรอกชื่อตัวเองเพื่อเข้าร่วม (ไม่มีรายชื่อตัวอย่างในระบบ)

### 8) ลบทรัพยากรหลังงานจบ (หยุดค่าใช้จ่าย)

```bash
python deploy/teardown_aws.py
```

ลบ EC2, Elastic IP, security group และ key pair — **ข้อมูลบน Neon ยังอยู่** (ลบ branch production ได้ใน Neon Console ถ้าไม่ใช้แล้ว)

## ค่าใช้จ่ายโดยประมาณ

- EC2 `t3.small` ~$0.021/ชั่วโมง (~$16/เดือนถ้าเปิด 24/7) + EBS gp3 20 GB ~$1.6/เดือน
- Elastic IP ฟรีขณะผูกกับ instance ที่รันอยู่ (ถ้า instance ถูก stop จะมีค่าธรรมเนียมรายชั่วโมง)
- Neon production branch อยู่ใน Free Plan ($0)
- ไม่มีค่าใช้จ่าย Caddy/Let's Encrypt/sslip.io

## ข้อจำกัดที่ควรรู้

- รูปโฟโต้บูธถูกส่งเป็น Data URL (base64 JPEG) ไปเก็บใน `object_url` ของ DB — ใช้ได้ดีกับงาน 5–10 คน แต่ไม่ควรมีรูปสะสมจำนวนมาก
- ยังไม่มี domain ของตัวเอง; URL จะเปลี่ยนถ้าเปลี่ยน Elastic IP
- SSH เปิดเฉพาะ IP ผู้ดูแลขณะ provision (`110.169.223.164/32`) — ถ้า IP เปลี่ยนให้แก้ inbound rule ของ `xmas-prod-sg`
- สถานะ ณ วันที่ deploy: ผ่าน QA 25/25 บน production, ผ่าน HTTPS/WSS และเปิด `/tv-stage` บนทีวี TCL จริงได้ (ดู `qa/ROOM_LIGHTING_CHECKLIST.md` สำหรับตรวจแสงห้องจริง)
