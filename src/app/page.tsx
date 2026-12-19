'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  ArrowUpRight,
  ExternalLink,
  LayoutPanelLeft,
  MonitorPlay,
  Radio,
  RotateCcw,
  Sliders,
  Smartphone,
  Sparkles,
  Tv,
  Users,
} from 'lucide-react';
import { usePartyStore } from '@/lib/store';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';

export default function LauncherPage() {
  const {
    state,
    syncMode,
    realtimeTransport,
    backendUrl,
    roomCode,
    storageWarning,
    dismissStorageWarning,
    resetMockData,
  } = usePartyStore();
  const [splitMode, setSplitMode] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [splitPlayerId, setSplitPlayerId] = useState('arm');

  const handleReset = () => {
    resetMockData();
    setConfirmReset(false);
  };

  const tclTvStageUrl = `${backendUrl}/tv-stage`;

  return (
    <div className="aurora-stage-bg min-h-screen text-aurora-ink">
      {/* Frozen Aurora Hero Masthead */}
      <header className="aurora-masthead text-aurora-ink relative overflow-hidden">
        <div
          className="max-w-7xl mx-auto px-5 sm:px-6 py-8 flex flex-col lg:flex-row lg:items-end justify-between gap-6 relative z-10"
          data-enter=""
        >
          <div className="space-y-3 max-w-2xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-crimson border border-aurora-gold/50 px-3.5 py-1 text-[11px] font-extrabold tracking-widest uppercase">
                <Sparkles className="h-3.5 w-3.5 text-aurora-gold" />
                3D FROZEN AURORA • 2026
              </span>
              <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} />
              <span className="inline-flex items-center gap-1.5 rounded-full bg-aurora-sky/90 border border-aurora-rim/25 px-3 py-1 text-[11px] font-bold text-aurora-snow">
                <Radio className="h-3 w-3 text-aurora-emerald animate-pulse" />
                ON AIR: <span className="uppercase text-aurora-gold">{state.room.currentScene}</span>
              </span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight leading-[1.08] aurora-title-glow">
              คืนแห่งความทรงจำ
            </h1>
            <p className="text-sm sm:text-base text-aurora-snow/90 leading-relaxed">
              Dual-Screen Christmas Stage สำหรับแก๊งค์{' '}
              <strong className="text-aurora-gold">อ้ายมาสี่คน</strong> (Room{' '}
              <code className="text-aurora-emerald font-bold">{roomCode}</code>) —
              เชื่อมต่อ Rust/Axum + Neon PostgreSQL สดอัตโนมัติ พร้อมโหมด Local Mock Fallback ผ่าน BroadcastChannel
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSplitMode((v) => !v)}
              className={`tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl px-4 font-display font-bold text-sm border ${
                splitMode
                  ? 'fairy-gold border-aurora-gold shadow-gold-glow'
                  : 'ice-slab text-aurora-ink hover:border-aurora-emerald/60'
              }`}
            >
              <LayoutPanelLeft className="h-4 w-4 text-aurora-emerald" />
              {splitMode ? 'ปิด Split-Screen' : 'Split-Screen Preview (TV + Host + Play)'}
            </button>

            {syncMode === 'local' &&
              (confirmReset ? (
                <div className="inline-flex items-center gap-1.5 rounded-xl bg-aurora-crimson-tint border border-aurora-crimson px-3 min-h-[48px] text-xs font-bold">
                  <span>ยืนยันรีเซ็ต?</span>
                  <button
                    type="button"
                    onClick={handleReset}
                    className="tactile-btn rounded-lg fairy-gold px-2.5 py-1.5 font-extrabold"
                  >
                    รีเซ็ตเลย
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmReset(false)}
                    className="rounded-lg bg-aurora-sky text-aurora-snow px-2.5 py-1.5"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmReset(true)}
                  className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-xl bg-aurora-crimson hover:bg-aurora-crimson-deep text-aurora-ink border border-aurora-gold/45 px-4 font-display font-bold text-sm"
                >
                  <RotateCcw className="h-4 w-4 text-aurora-gold" />
                  Reset Mock Data
                </button>
              ))}
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-5 sm:px-6 py-7 space-y-7">
        {storageWarning && (
          <div
            role="alert"
            className="rounded-2xl bg-aurora-crimson-tint border border-aurora-crimson px-4 py-2.5 text-xs text-aurora-ink flex items-center justify-between gap-2"
          >
            <span>{storageWarning}</span>
            <button
              type="button"
              onClick={dismissStorageWarning}
              className="font-bold underline shrink-0 text-aurora-gold"
            >
              ปิด
            </button>
          </div>
        )}

        {/* Dedicated 1080p TCL 40S5K_N TV Stage Launch Card */}
        <section
          className="ice-slab rounded-3xl p-5 sm:p-6 border-aurora-emerald/45 flex flex-col md:flex-row md:items-center justify-between gap-4"
          data-enter=""
        >
          <div className="flex items-start gap-4">
            <div className="h-14 w-14 rounded-2xl aurora-emerald-btn flex items-center justify-center shrink-0 shadow-aurora-glow">
              <MonitorPlay className="h-7 w-7 text-aurora-sky" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
                  DEDICATED 1080P SMART TV STAGE • TCL 40S5K_N (1 GB RAM / MALI-G31)
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${
                    syncMode === 'live'
                      ? 'bg-aurora-emerald/20 text-aurora-emerald border border-aurora-emerald/50'
                      : 'bg-aurora-gold-wash text-aurora-gold border border-aurora-gold/45'
                  }`}
                >
                  {syncMode === 'live' ? 'BACKEND READY' : 'START BACKEND-AXUM ON :8080'}
                </span>
              </div>
              <h2 className="font-display text-xl sm:text-2xl font-extrabold text-aurora-ink">
                Production 1080p TV Stage ({tclTvStageUrl})
              </h2>
              <p className="text-xs sm:text-sm text-aurora-snow/85">
                หน้าจอทีวีฉบับ軽量 (Zero React/WebGL, Zero live blur, Pre-baked 1080p WebP &amp; Ice Slabs) เสิร์ฟตรงจาก Rust/Axum
              </p>
            </div>
          </div>

          <a
            href={tclTvStageUrl}
            target="_blank"
            rel="noreferrer"
            className="tactile-btn min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl aurora-emerald-btn px-6 font-display font-bold text-sm shadow-aurora-glow shrink-0"
          >
            เปิด 1080p TV Stage
            <ExternalLink className="h-4 w-4" />
          </a>
        </section>

        {/* Live Split-Screen Stage */}
        {splitMode && (
          <section className="ice-slab rounded-[28px] p-5 space-y-4" data-enter="">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
                  REAL-TIME MULTI-SCREEN STAGE
                </p>
                <h2 className="font-display text-xl font-extrabold text-aurora-ink">
                  Live Split-Screen Stage (ซิงก์ข้ามกรอบแบบเรียลไทม์)
                </h2>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <span className="font-bold text-aurora-muted">ผู้เล่นในกรอบ /play:</span>
                <select
                  value={splitPlayerId}
                  onChange={(e) => setSplitPlayerId(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-aurora-rim/30 bg-aurora-sky px-3 font-bold text-aurora-ink"
                >
                  {state.participants.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
              <div className="xl:col-span-8 space-y-4">
                <div className="rounded-2xl overflow-hidden border border-aurora-emerald/55 bg-aurora-sky">
                  <div className="bg-aurora-navy text-aurora-ink px-3.5 py-2 text-xs font-bold flex justify-between border-b border-aurora-rim/20">
                    <span>/tv — Main Stage Preview (16:9)</span>
                    <Link href="/tv" target="_blank" className="text-aurora-emerald hover:underline">
                      เปิดเต็มจอ ↗
                    </Link>
                  </div>
                  <iframe
                    src="/tv"
                    title="TV Stage Preview"
                    className="w-full h-[470px] bg-aurora-sky"
                  />
                </div>

                <div className="rounded-2xl overflow-hidden border border-aurora-gold/55 bg-aurora-sky">
                  <div className="fairy-gold px-3.5 py-2 text-xs font-extrabold flex justify-between">
                    <span>/host — Broadcast Director Console &amp; PIN Gate (Dev PIN: 2026)</span>
                    <Link href="/host" target="_blank" className="hover:underline">
                      เปิดเต็มจอ ↗
                    </Link>
                  </div>
                  <iframe
                    src="/host"
                    title="Host Control Preview"
                    className="w-full h-[460px] bg-aurora-sky"
                  />
                </div>
              </div>

              <div className="xl:col-span-4 rounded-2xl overflow-hidden border border-aurora-crimson/70 bg-aurora-sky flex flex-col">
                <div className="bg-aurora-crimson text-aurora-ink px-3.5 py-2 text-xs font-bold flex justify-between">
                  <span>/play — Participant Mobile</span>
                  <Link
                    href={`/play?as=${splitPlayerId}`}
                    target="_blank"
                    className="text-aurora-gold hover:underline"
                  >
                    เปิดเต็มจอ ↗
                  </Link>
                </div>
                <iframe
                  key={splitPlayerId}
                  src={`/play?as=${splitPlayerId}`}
                  title="Mobile Participant Preview"
                  className="w-full flex-1 min-h-[946px] bg-aurora-sky"
                />
              </div>
            </div>
          </section>
        )}

        {/* 4 Equal-Edge Frozen Aurora Route Showcase Cards */}
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5" data-enter="">
          {[
            {
              href: '/tv',
              code: '01 • STAGE',
              title: 'TV Stage Preview',
              desc: 'หน้าจอทีวี 16:9 ซิงก์สดครบ 6 ฉาก: QR Lobby, โหวตชุดแบบน้ำแข็งล็อก, เกม + วงล้อ, โฟโต้บูธ, จับฉลากกล่องของขวัญ และ Memory Wall',
              icon: Tv,
              accent: 'aurora-emerald-btn text-aurora-sky',
            },
            {
              href: '/host',
              code: '02 • DIRECTOR',
              title: 'Host Control Panel',
              desc: 'ป้องกันด้วย Host PIN Gate (Dev PIN: 2026) พร้อมคอนโซลสลับฉาก จับเวลา สุ่มคำ Derangement lock และ Audio Mixer + 20% Ducking',
              icon: Sliders,
              accent: 'fairy-gold text-aurora-sky',
            },
            {
              href: '/play',
              code: '03 • MOBILE',
              title: 'Mobile Companion',
              desc: 'จอมือถือผู้ร่วมงาน Frozen Aurora ปุ่มสัมผัส ≥48dp สลับผู้เล่น โหวตชุดพร้อมป้ายโหวตตัวเอง โฟโต้บูธกรอบ PNG จริง และส่งการ์ดความรู้สึก',
              icon: Smartphone,
              accent: 'crimson-seal text-aurora-gold border border-aurora-gold/55',
            },
            {
              href: '/archive',
              code: '04 • KEEPSAKE',
              title: 'Keepsake Archive',
              desc: 'สมุดภาพความทรงจำหลังจบงาน เฉพาะภาพ Photobooth ที่อนุญาตขึ้นจอทีวี (show_on_tv = true) และการ์ด Memory Wall ที่เปิดเผยแล้ว',
              icon: Archive,
              accent: 'bg-aurora-navy text-aurora-snow border border-aurora-rim/35',
            },
          ].map(({ href, code, title, desc, icon: Icon, accent }) => (
            <div
              key={href}
              className="tactile-card ice-slab rounded-3xl p-5 flex flex-col justify-between gap-5"
            >
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <div
                    className={`h-12 w-12 rounded-2xl flex items-center justify-center ${accent}`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <span className="text-[10px] font-extrabold tracking-widest uppercase text-aurora-emerald bg-aurora-sky/90 border border-aurora-rim/25 px-2.5 py-1 rounded-full">
                    {code}
                  </span>
                </div>
                <div>
                  <h2 className="font-display text-2xl font-extrabold text-aurora-ink">
                    {title}
                  </h2>
                  <p className="text-xs font-bold text-aurora-gold mt-0.5">{href}</p>
                </div>
                <p className="text-sm text-aurora-snow/80 leading-relaxed">{desc}</p>
              </div>

              <div className="flex gap-2 pt-3 border-t border-aurora-rim/20">
                <Link
                  href={href}
                  className="tactile-btn min-h-[48px] flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl aurora-emerald-btn font-display font-bold text-sm"
                >
                  เปิดหน้านี้
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <Link
                  href={href}
                  target="_blank"
                  aria-label={`เปิด ${title} ในแท็บใหม่`}
                  className="tactile-btn min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl bg-aurora-navy hover:bg-aurora-outline border border-aurora-rim/25 text-aurora-snow"
                  title="เปิดในแท็บใหม่"
                >
                  <ExternalLink className="h-4 w-4" />
                </Link>
              </div>
            </div>
          ))}
        </section>

        {/* Quick Multi-Player Tab Launchers */}
        <section className="ice-slab rounded-3xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-aurora-emerald">
                MULTI-USER SIMULATION
              </p>
              <h2 className="font-display text-xl font-extrabold text-aurora-ink flex items-center gap-2">
                <Users className="h-5 w-5 text-aurora-gold" />
                เปิดแท็บมือถือแยกตามรายชื่อเพื่อน ({state.participants.length} คน)
              </h2>
            </div>
            <span className="text-xs font-semibold text-aurora-muted">
              ทดสอบโหวตดาว / ส่งคำศัพท์ / ถ่ายโฟโต้บูธพร้อมกันหลายแท็บได้ทันที
            </span>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {state.participants.map((p) => (
              <Link
                key={p.id}
                href={`/play?as=${p.id}`}
                target="_blank"
                className="tactile-btn min-h-[48px] inline-flex items-center gap-2 rounded-full bg-aurora-navy/85 hover:bg-aurora-navy border border-aurora-rim/25 hover:border-aurora-emerald/60 pl-1.5 pr-4 text-sm font-bold text-aurora-ink"
              >
                <img
                  src={p.avatarUrl}
                  alt={p.name}
                  className="h-8 w-8 rounded-full border border-aurora-rim/30"
                />
                <span>{p.name}</span>
                <ExternalLink className="h-3.5 w-3.5 text-aurora-emerald" />
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
