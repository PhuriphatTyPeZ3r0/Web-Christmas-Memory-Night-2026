'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Delete, Home, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import { SyncStatusPill } from '@/components/ui/SyncStatusPill';
import { getGoogleStartUrl, getMe } from '@/lib/api-client';

interface HostPinLockProps {
  roomCode: string;
  syncMode: 'live' | 'local';
  realtimeTransport: 'ws' | 'sse' | 'local';
  onVerifyPin: (pin: string) => Promise<{ ok: boolean; error?: string }>;
}

const PIN_LENGTH = 4;

export function HostPinLock({
  roomCode,
  syncMode,
  realtimeTransport,
  onVerifyPin,
}: HostPinLockProps) {
  const [pin, setPin] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hostViaGoogle, setHostViaGoogle] = useState(false);

  useEffect(() => {
    getMe()
      .then((me) => {
        if (me.role === 'host') setHostViaGoogle(true);
      })
      .catch(() => {
        // Not signed in; keep PIN flow.
      });
  }, []);

  const submitPin = useCallback(
    async (candidate: string) => {
      if (submitting || candidate.length < PIN_LENGTH) return;
      setSubmitting(true);
      setError(null);
      const result = await onVerifyPin(candidate);
      if (!result.ok) {
        setError(result.error ?? 'รหัส PIN ไม่ถูกต้อง');
        setPin('');
      }
      setSubmitting(false);
    },
    [onVerifyPin, submitting]
  );

  const pushDigit = useCallback(
    (digit: string) => {
      if (submitting) return;
      setError(null);
      setPin((prev) => {
        if (prev.length >= PIN_LENGTH) return prev;
        const next = prev + digit;
        if (next.length === PIN_LENGTH) {
          void submitPin(next);
        }
        return next;
      });
    },
    [submitting, submitPin]
  );

  const popDigit = useCallback(() => {
    if (submitting) return;
    setError(null);
    setPin((prev) => prev.slice(0, -1));
  }, [submitting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        pushDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        popDigit();
      } else if (e.key === 'Enter' && pin.length === PIN_LENGTH) {
        e.preventDefault();
        void submitPin(pin);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pushDigit, popDigit, pin, submitPin]);

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="aurora-stage-bg min-h-screen flex flex-col items-center justify-center p-4 sm:p-6 text-aurora-ink">
      <div className="w-full max-w-md space-y-4" data-enter="">
        <div className="flex items-center justify-between gap-2">
          <Link
            href="/"
            className="tactile-btn inline-flex items-center gap-1.5 rounded-xl ice-slab px-3.5 min-h-[48px] text-xs font-bold text-aurora-snow hover:text-aurora-ink"
          >
            <Home className="h-4 w-4 text-aurora-emerald" />
            Launcher
          </Link>
          <SyncStatusPill syncMode={syncMode} transport={realtimeTransport} />
        </div>

        {/* Frozen Rime-Ice PIN Gate Slab */}
        <section className="ice-slab-locked rounded-[28px] p-6 sm:p-8 shadow-ice-slab-lg">
          <div className="relative z-10 space-y-6">
            <div className="text-center space-y-2.5">
              <div className="crimson-seal mx-auto h-14 w-14 rounded-2xl flex items-center justify-center border border-aurora-gold/60">
                <Lock className="h-7 w-7 text-aurora-gold" />
              </div>

              <div className="inline-flex items-center gap-1.5 rounded-full bg-aurora-sky/85 border border-aurora-rim/30 px-3.5 py-1 text-[11px] font-extrabold uppercase tracking-widest text-aurora-snow">
                <ShieldCheck className="h-3.5 w-3.5 text-aurora-emerald" />
                HOST RBAC GATE • ROOM {roomCode}
              </div>

              <h1 className="font-display text-3xl font-extrabold text-aurora-ink aurora-title-glow">
                ปลดล็อกคอนโซลพิธีกร
              </h1>
              <p className="text-sm text-aurora-muted">
                กรอกรหัส Host PIN 4 หลักเพื่อควบคุมหน้าจอทีวี จับฉลาก และระบบเสียง
              </p>

              {/* Clear Dev Hint Pill */}
              <div className="inline-flex items-center gap-1.5 rounded-full bg-aurora-gold-wash/95 border border-aurora-gold/55 px-3.5 py-1 text-xs font-bold text-aurora-gold">
                <KeyRound className="h-3.5 w-3.5" />
                Dev PIN: 2026
              </div>
            </div>

            {hostViaGoogle && (
              <p className="text-center text-xs font-bold text-aurora-emerald">
                ยืนยันเป็น Host ผ่าน Google แล้ว (PIN เป็นตัวเลือกเสริม)
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                window.location.href = getGoogleStartUrl(roomCode, '/host');
              }}
              className="tactile-btn w-full min-h-[44px] rounded-2xl bg-aurora-navy/85 hover:bg-aurora-navy border border-aurora-rim/25 text-xs font-bold text-aurora-snow"
            >
              เข้าสู่ระบบด้วย Google
            </button>

            {/* 4-Digit Crystal PIN Dots */}
            <div
              aria-label="รหัส PIN ที่กรอก"
              className="flex items-center justify-center gap-3.5 py-1"
            >
              {Array.from({ length: PIN_LENGTH }, (_, idx) => {
                const filled = idx < pin.length;
                return (
                  <div
                    key={idx}
                    className={`h-14 w-14 rounded-2xl border flex items-center justify-center transition-all ${
                      filled
                        ? 'bg-aurora-emerald/20 border-aurora-emerald shadow-aurora-glow'
                        : 'bg-aurora-sky/80 border-aurora-rim/25'
                    }`}
                  >
                    <span
                      className={`h-3.5 w-3.5 rounded-full transition-transform ${
                        filled
                          ? 'bg-aurora-emerald scale-100'
                          : 'bg-aurora-muted/25 scale-75'
                      }`}
                    />
                  </div>
                );
              })}
            </div>

            {error && (
              <p
                role="alert"
                className="text-center text-xs font-bold text-aurora-ink bg-aurora-crimson-tint border border-aurora-crimson rounded-xl px-3.5 py-2.5"
              >
                {error}
              </p>
            )}

            {/* Tactile Frozen Keypad (>= 56px targets) */}
            <div className="grid grid-cols-3 gap-2.5">
              {keys.map((digit) => (
                <button
                  key={digit}
                  type="button"
                  disabled={submitting}
                  onClick={() => pushDigit(digit)}
                  className="tactile-btn min-h-[56px] rounded-2xl bg-aurora-navy/85 hover:bg-aurora-navy border border-aurora-rim/25 hover:border-aurora-emerald/60 font-display text-2xl font-bold text-aurora-ink disabled:opacity-50"
                >
                  {digit}
                </button>
              ))}

              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setPin('');
                  setError(null);
                }}
                className="tactile-btn min-h-[56px] rounded-2xl bg-aurora-sky/80 hover:bg-aurora-navy border border-aurora-outline text-xs font-extrabold uppercase tracking-wider text-aurora-muted hover:text-aurora-ink"
              >
                ล้างค่า
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => pushDigit('0')}
                className="tactile-btn min-h-[56px] rounded-2xl bg-aurora-navy/85 hover:bg-aurora-navy border border-aurora-rim/25 hover:border-aurora-emerald/60 font-display text-2xl font-bold text-aurora-ink disabled:opacity-50"
              >
                0
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={popDigit}
                aria-label="ลบตัวเลขล่าสุด"
                className="tactile-btn min-h-[56px] rounded-2xl bg-aurora-sky/80 hover:bg-aurora-crimson-tint border border-aurora-outline hover:border-aurora-crimson flex items-center justify-center text-aurora-snow"
              >
                <Delete className="h-5 w-5" />
              </button>
            </div>

            <button
              type="button"
              disabled={submitting || pin.length < PIN_LENGTH}
              onClick={() => void submitPin(pin)}
              className="tactile-btn w-full min-h-[52px] rounded-2xl aurora-emerald-btn font-display font-bold text-base shadow-aurora-glow disabled:opacity-45"
            >
              {submitting ? 'กำลังตรวจสอบสิทธิ์ Host...' : 'ยืนยันรหัส PIN เข้าสู่ระบบ'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
