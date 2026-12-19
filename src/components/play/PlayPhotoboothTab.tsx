'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  ImagePlus,
  Sparkles,
  Tv,
  Video,
  VideoOff,
} from 'lucide-react';
import type { Participant, PhotoItem } from '@/lib/types';
import {
  createMockStudioCanvas,
  loadBakedPhotoboothFrame,
  loadImage,
  renderPhotoboothFrameAsync,
} from '@/lib/image-utils';
import { audioEngine } from '@/lib/audio-engine';

interface PlayPhotoboothTabProps {
  me: Participant;
  onSavePhoto: (mode: 'single' | '4cut', imageUrl: string) => PhotoItem;
  onSendPhotoToTv: (photoId: string) => void;
}

export function PlayPhotoboothTab({
  me,
  onSavePhoto,
  onSendPhotoToTv,
}: PlayPhotoboothTabProps) {
  const [mode, setMode] = useState<'single' | '4cut'>('single');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [shotProgress, setShotProgress] = useState<string | null>(null);
  const [flashKey, setFlashKey] = useState(0);
  const [resultPhoto, setResultPhoto] = useState<PhotoItem | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [sentToTv, setSentToTv] = useState(false);
  const [capturing, setCapturing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);

  // Preload the transparent PNG frame overlays so capture feels instant
  useEffect(() => {
    void loadBakedPhotoboothFrame('single');
    void loadBakedPhotoboothFrame('4cut');
  }, []);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    videoRef.current.srcObject = streamRef.current;
    videoRef.current.play().catch(() => {
      if (mountedRef.current) {
        setCameraError('ไม่สามารถเล่นภาพจากกล้องอัตโนมัติได้ — ใช้กล้องจำลองหรืออัปโหลดรูปแทนได้ทันที');
      }
    });
  }, [cameraActive]);

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('เบราว์เซอร์นี้ไม่รองรับกล้อง ใช้กล้องจำลองหรืออัปโหลดรูปแทนได้เลย');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      if (!mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setCameraActive(true);
    } catch {
      setCameraError('ไม่พบกล้องหรือไม่ได้รับอนุญาต — ใช้ปุ่ม “ถ่ายด้วยกล้องจำลอง” หรืออัปโหลดรูปได้ทันที');
    }
  };

  const captureSingleFrameFromVideo = (shotIdx: number): HTMLCanvasElement => {
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) {
      return createMockStudioCanvas(me.name, shotIdx);
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    return canvas;
  };

  const sleep = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

  const runCaptureSequence = async (useMockStudio: boolean) => {
    if (capturing) return;
    setCapturing(true);
    setCameraError(null);
    setResultPhoto(null);
    setDownloaded(false);
    setSentToTv(false);

    const totalShots = mode === '4cut' ? 4 : 1;
    const capturedCanvases: HTMLCanvasElement[] = [];

    try {
      for (let shot = 0; shot < totalShots; shot++) {
        if (!mountedRef.current) return;
        setShotProgress(`ช็อตที่ ${shot + 1} / ${totalShots}`);
        for (const num of [3, 2, 1]) {
          if (!mountedRef.current) return;
          setCountdown(num);
          void audioEngine.playSfx('countdown');
          await sleep(750);
        }
        if (!mountedRef.current) return;
        setCountdown(null);
        setFlashKey((k) => k + 1);
        void audioEngine.playSfx('shutter');

        const frame =
          !useMockStudio && cameraActive && videoRef.current
            ? captureSingleFrameFromVideo(shot)
            : createMockStudioCanvas(me.name, shot);
        capturedCanvases.push(frame);
        await sleep(360);
      }

      if (!mountedRef.current) return;
      const framedDataUrl = await renderPhotoboothFrameAsync(
        capturedCanvases,
        mode,
        me.name
      );
      // Privacy Gate: saved locally first with showOnTv = false
      const saved = onSavePhoto(mode, framedDataUrl);
      setResultPhoto(saved);
    } finally {
      if (mountedRef.current) {
        setCountdown(null);
        setShotProgress(null);
        setCapturing(false);
      }
    }
  };

  const handleUploadFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setCapturing(true);
    setCameraError(null);
    setResultPhoto(null);
    setDownloaded(false);
    setSentToTv(false);
    try {
      const images: HTMLImageElement[] = [];
      for (const file of files.slice(0, mode === '4cut' ? 4 : 1)) {
        const url = URL.createObjectURL(file);
        try {
          images.push(await loadImage(url));
        } finally {
          URL.revokeObjectURL(url);
        }
      }
      if (!mountedRef.current) return;
      setFlashKey((k) => k + 1);
      void audioEngine.playSfx('shutter');
      const framedDataUrl = await renderPhotoboothFrameAsync(images, mode, me.name);
      const saved = onSavePhoto(mode, framedDataUrl);
      setResultPhoto(saved);
    } catch {
      if (mountedRef.current) {
        setCameraError('ไม่สามารถโหลดไฟล์รูปภาพได้ กรุณาเลือกไฟล์ JPG/PNG ที่สมบูรณ์ครับ');
      }
    } finally {
      if (mountedRef.current) {
        setCapturing(false);
      }
      e.target.value = '';
    }
  };

  const handleDownload = () => {
    if (!resultPhoto) return;
    const link = document.createElement('a');
    link.href = resultPhoto.imageUrl;
    link.download = `christmas-memory-2026_${resultPhoto.mode}_${me.id}.jpg`;
    link.click();
    setDownloaded(true);
  };

  const handleSendToTv = () => {
    if (!resultPhoto) return;
    onSendPhotoToTv(resultPhoto.id);
    setSentToTv(true);
  };

  return (
    <div className="space-y-4" data-enter="">
      {/* Photobooth Studio Ice Slab */}
      <section className="ice-slab rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg font-extrabold text-aurora-ink flex items-center gap-2">
            <Camera className="h-5 w-5 text-aurora-emerald" />
            Photobooth สตูดิโอ
          </h2>
          <span className="text-[10px] tracking-wider uppercase font-extrabold text-aurora-gold bg-aurora-gold-wash border border-aurora-gold/45 px-2.5 py-1 rounded-full">
            FROZEN FRAME 2026
          </span>
        </div>

        {/* Single vs 4-Cut Mode Switcher (>= 48dp touch targets) */}
        <div className="grid grid-cols-2 gap-2">
          {(['single', '4cut'] as const).map((m) => (
            <button
              key={m}
              type="button"
              disabled={capturing}
              onClick={() => setMode(m)}
              className={`tactile-btn min-h-[48px] rounded-xl px-3 font-display font-bold text-sm border ${
                mode === m
                  ? 'aurora-emerald-btn border-aurora-rim shadow-aurora-glow'
                  : 'bg-aurora-sky/80 text-aurora-snow border-aurora-rim/25 hover:border-aurora-emerald/50'
              }`}
            >
              {m === 'single' ? 'Single Shot (1 ช็อต)' : '4-Cut Photo Strip'}
            </button>
          ))}
        </div>

        {/* Studio Viewfinder Stage with Aurora Corner Brackets, Countdown Ring & White Flash */}
        <div className="relative aspect-[4/3] w-full rounded-2xl bg-aurora-sky overflow-hidden border border-aurora-rim/35 shadow-ice-slab flex items-center justify-center">
          <span className="pointer-events-none absolute top-3 left-3 h-5 w-5 border-t-2 border-l-2 border-aurora-emerald z-10" />
          <span className="pointer-events-none absolute top-3 right-3 h-5 w-5 border-t-2 border-r-2 border-aurora-emerald z-10" />
          <span className="pointer-events-none absolute bottom-3 left-3 h-5 w-5 border-b-2 border-l-2 border-aurora-emerald z-10" />
          <span className="pointer-events-none absolute bottom-3 right-3 h-5 w-5 border-b-2 border-r-2 border-aurora-emerald z-10" />

          {cameraActive ? (
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover -scale-x-100"
            />
          ) : (
            <div className="text-center text-aurora-ink px-6 space-y-2">
              <div className="h-12 w-12 rounded-2xl bg-aurora-navy border border-aurora-emerald/50 mx-auto flex items-center justify-center">
                <Sparkles className="h-6 w-6 text-aurora-gold" />
              </div>
              <p className="font-display font-bold text-base">
                กรอบ “คืนแห่งความทรงจำ • 2026 • อ้ายมาสี่คน”
              </p>
              <p className="text-xs text-aurora-muted leading-relaxed">
                เปิดกล้อง หรือกด “ถ่ายด้วยกล้องจำลอง” เพื่อนับถอยหลัง 3-2-1 และซ้อนกรอบ Frozen Aurora PNG จริงอัตโนมัติ
              </p>
            </div>
          )}

          {countdown !== null && (
            <div className="absolute inset-0 bg-aurora-sky/75 flex flex-col items-center justify-center z-20">
              {shotProgress && (
                <span className="rounded-full fairy-gold px-3.5 py-0.5 text-xs font-extrabold mb-3">
                  {shotProgress}
                </span>
              )}
              <div className="h-28 w-28 rounded-full border-4 border-aurora-emerald bg-aurora-slab/90 flex items-center justify-center shadow-aurora-glow">
                <span className="font-display text-7xl font-extrabold text-aurora-ink">
                  {countdown}
                </span>
              </div>
            </div>
          )}

          {flashKey > 0 && (
            <div
              key={flashKey}
              className="animate-camera-flash pointer-events-none absolute inset-0 bg-white z-30"
            />
          )}
        </div>

        {cameraError && (
          <p className="text-xs text-aurora-ink bg-aurora-crimson-tint border border-aurora-crimson rounded-xl px-3 py-2">
            {cameraError}
          </p>
        )}

        {/* Camera & Upload Controls (>= 48dp) */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={cameraActive ? stopCamera : startCamera}
            disabled={capturing}
            className="tactile-btn min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-aurora-navy/85 hover:bg-aurora-navy text-aurora-snow font-semibold text-xs border border-aurora-rim/25"
          >
            {cameraActive ? (
              <>
                <VideoOff className="h-4 w-4 text-aurora-crimson" />
                ปิดกล้อง
              </>
            ) : (
              <>
                <Video className="h-4 w-4 text-aurora-emerald" />
                เปิดกล้องจริง
              </>
            )}
          </button>

          <label
            className={`tactile-btn min-h-[48px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-aurora-navy/85 hover:bg-aurora-navy text-aurora-snow font-semibold text-xs border border-aurora-rim/25 ${
              capturing ? 'opacity-50 pointer-events-none' : 'cursor-pointer'
            }`}
          >
            <ImagePlus className="h-4 w-4 text-aurora-gold" />
            อัปโหลดใส่กรอบ
            <input
              type="file"
              accept="image/*"
              multiple={mode === '4cut'}
              disabled={capturing}
              onChange={handleUploadFallback}
              className="hidden"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={capturing}
          onClick={() => void runCaptureSequence(!cameraActive)}
          className="tactile-btn w-full min-h-[52px] rounded-2xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:opacity-60 text-aurora-ink font-display font-bold text-base shadow-crimson-seal border border-aurora-gold/45"
        >
          {capturing
            ? 'กำลังถ่ายภาพ...'
            : cameraActive
              ? `ถ่ายจริง 3-2-1 (${mode === '4cut' ? '4 ช็อต' : '1 ช็อต'})`
              : `ถ่ายด้วยกล้องจำลอง 3-2-1 (${mode === '4cut' ? '4 ช็อต' : '1 ช็อต'})`}
        </button>
      </section>

      {/* Result Preview & Strict Privacy Consent Gate (Separated: บันทึกลงเครื่อง vs ส่งขึ้นจอทีวี) */}
      {resultPhoto && (
        <section className="ice-slab rounded-3xl border-aurora-gold/65 p-4 sm:p-5 shadow-gold-glow space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-bold text-base text-aurora-emerald">
              ภาพใส่กรอบพร้อมแล้ว!
            </h3>
            <span className="rounded-full bg-aurora-sky/90 border border-aurora-rim/25 px-2.5 py-0.5 text-[11px] font-semibold text-aurora-snow">
              {sentToTv ? 'แสดงบนจอทีวีแล้ว' : 'ส่วนตัว (ยังไม่ขึ้นจอทีวี)'}
            </span>
          </div>

          <div className="rounded-2xl bg-aurora-sky/90 border border-aurora-rim/20 p-2.5 flex justify-center">
            <img
              src={resultPhoto.imageUrl}
              alt="ภาพโฟโต้บูธที่ใส่กรอบแล้ว"
              className="max-h-96 w-auto rounded-lg"
            />
          </div>

          {/* Clearly separated Save Local vs Explicit TV Consent actions */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleDownload}
              className="tactile-btn min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl aurora-emerald-btn font-display font-bold text-sm shadow-aurora-glow"
            >
              <Download className="h-4 w-4" />
              {downloaded ? 'บันทึกลงเครื่องแล้ว ✓' : 'บันทึกลงเครื่อง'}
            </button>

            <button
              type="button"
              onClick={handleSendToTv}
              disabled={sentToTv}
              className="tactile-btn min-h-[52px] inline-flex items-center justify-center gap-2 rounded-2xl bg-aurora-crimson hover:bg-aurora-crimson-deep disabled:bg-aurora-emerald/20 disabled:text-aurora-emerald disabled:border-aurora-emerald/50 text-aurora-ink border border-aurora-gold/45 font-display font-bold text-sm"
            >
              {sentToTv ? (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  ส่งขึ้นจอทีวีแล้ว!
                </>
              ) : (
                <>
                  <Tv className="h-4 w-4 text-aurora-gold" />
                  ส่งขึ้นจอทีวี
                </>
              )}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
