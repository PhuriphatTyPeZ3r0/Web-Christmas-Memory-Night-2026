'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { motion } from 'framer-motion';
import { QrCode, Sparkles, Users } from 'lucide-react';
import type { Participant } from '@/lib/types';
import { ParticipantAvatar } from '@/components/ui/ParticipantAvatar';
import { getGoogleStartUrl } from '@/lib/api-client';

interface TvLobbySceneProps {
  participants: Participant[];
  playUrl: string;
}

function DecorativeQrSvg() {
  const cells = [
    '1111111010101111111',
    '1000001001001000001',
    '1011101011101011101',
    '1011101000101011101',
    '1011101010101011101',
    '1000001001001000001',
    '1111111010101111111',
    '0000000011000000000',
    '1011011101101011010',
    '0100100010010100101',
    '1101110110111011011',
    '0000000010100100100',
    '1111111011011011101',
    '1000001000100100010',
    '1011101011101110111',
    '1011101001010011001',
    '1011101010101101110',
    '1000001011000100011',
    '1111111001111011011',
  ];

  return (
    <svg
      viewBox="0 0 190 190"
      className="h-40 w-40 rounded-xl bg-aurora-ink p-2.5 border-2 border-aurora-emerald shadow-sm shrink-0"
      role="img"
      aria-label="QR Code สำหรับเข้าหน้า /play"
    >
      {cells.map((row, r) =>
        row.split('').map((bit, c) =>
          bit === '1' ? (
            <rect
              key={`${r}-${c}`}
              x={c * 10}
              y={r * 10}
              width={9.2}
              height={9.2}
              rx={1.5}
              fill="#051326"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export function TvLobbyScene({ participants, playUrl }: TvLobbySceneProps) {
  const googleStartUrl = getGoogleStartUrl('XMAS26', '/play');
  const qrTarget = googleStartUrl;
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(qrTarget, { width: 220, margin: 1 })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [qrTarget]);
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center" data-enter="">
      {/* Left: Frozen Aurora Title & QR Join Ice Slab */}
      <div className="lg:col-span-5 flex flex-col items-center lg:items-start text-center lg:text-left gap-5">
        <div className="inline-flex items-center gap-2 rounded-full bg-aurora-crimson text-aurora-ink border border-aurora-rim/30 px-4 py-1.5 text-xs font-bold tracking-widest uppercase">
          <Sparkles className="h-3.5 w-3.5 text-aurora-gold" />
          CHRISTMAS MEMORY NIGHT • 2026
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-5xl xl:text-6xl font-extrabold text-aurora-ink leading-[1.08] aurora-title-glow">
            คืนแห่งความทรงจำ
          </h1>
          <p className="font-display text-xl font-bold text-aurora-emerald tracking-wide">
            แก๊งค์อ้ายมาสี่คน • ROOM XMAS26
          </p>
        </div>

        <p className="text-lg text-aurora-snow max-w-md leading-relaxed">
          สแกน QR ด้วยมือถือเพื่อร่วมโหวตชุดตัวละครที่ชอบ เล่นเกมปาร์ตี้ ถ่ายโฟโต้บูธ 4-Cut และส่งการ์ดความทรงจำขึ้นจอทีวี
        </p>

        {/* QR Join Liquid Ice Slab (zero backdrop-filter for TCL 40S5K_N) */}
        <div className="ice-slab-tv rounded-3xl p-5 w-full max-w-lg flex flex-col sm:flex-row items-center gap-5">
          <div className="relative">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR Code สำหรับเข้าหน้า /play"
                className="h-40 w-40 rounded-xl bg-white p-2 border-2 border-aurora-emerald shadow-sm shrink-0"
              />
            ) : (
              <DecorativeQrSvg />
            )}
            <span className="crimson-seal absolute -top-2.5 -right-2.5 h-8 w-8 rounded-full text-aurora-gold text-[10px] font-display font-extrabold flex items-center justify-center border border-aurora-gold/60">
              26
            </span>
          </div>

          <div className="text-center sm:text-left space-y-2 min-w-0 flex-1 sm:border-l sm:border-dashed sm:border-aurora-rim/30 sm:pl-5">
            <div className="inline-flex items-center gap-1.5 text-aurora-emerald font-display font-bold text-lg">
              <QrCode className="h-5 w-5" />
              GUEST PASS • /play
            </div>
            <p className="text-xs text-aurora-muted">เปิดลิงก์นี้บนมือถือหรือแท็บใหม่:</p>
            <code className="block rounded-xl bg-aurora-sky/85 border border-aurora-rim/25 px-3 py-2 text-xs font-bold text-aurora-snow break-all">
              {qrTarget}
            </code>
            <p className="text-[11px] font-semibold text-aurora-gold">
              รหัสห้อง: XMAS26 • ซิงก์แบบเรียลไทม์
            </p>
          </div>
        </div>
      </div>

      {/* Right: Frozen Aurora Guest Roster Slab */}
      <div className="lg:col-span-7 ice-slab-tv rounded-[28px] p-6 lg:p-7">
        <div className="flex items-center justify-between border-b border-aurora-rim/20 pb-4 mb-5">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-aurora-emerald">
              GUEST ROSTER • กำลังเชื่อมต่อ
            </p>
            <h2 className="font-display text-2xl font-extrabold text-aurora-ink flex items-center gap-2 mt-0.5">
              <Users className="h-6 w-6 text-aurora-gold" />
              เพื่อนที่เข้าร่วมงานแล้ว
            </h2>
          </div>
          <div className="bg-aurora-sky/85 text-aurora-emerald rounded-2xl px-5 py-2 font-display text-2xl font-extrabold border border-aurora-emerald/45">
            {participants.length} <span className="text-sm text-aurora-snow font-semibold">คน</span>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
          {participants.map((p, index) => (
            <motion.div
              key={p.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.05 }}
              className="rounded-2xl bg-aurora-navy/75 border border-aurora-rim/25 p-4 flex flex-col items-center text-center gap-2.5"
            >
              <ParticipantAvatar participant={p} size="lg" ring />
              <div className="min-w-0 w-full">
                <p className="font-display text-xl font-extrabold text-aurora-ink truncate">
                  {p.name}
                </p>
                <p className="text-xs font-medium text-aurora-snow/85 truncate mt-0.5">
                  {p.costumeName || 'ยังไม่ใส่ชื่อตัวละคร'}
                </p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
}
