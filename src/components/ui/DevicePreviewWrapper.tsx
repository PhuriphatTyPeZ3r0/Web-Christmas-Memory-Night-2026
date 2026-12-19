'use client';

import React, { useState } from 'react';
import { Monitor, Smartphone, Tablet, Eye, EyeOff } from 'lucide-react';

export type DevicePresetId =
  | 'full'
  | 'iphone-se'
  | 'iphone-13'
  | 's23-plus'
  | 'ipad-pro';

interface DevicePreset {
  id: DevicePresetId;
  label: string;
  width: number | null;
  height: number | null;
  kind: 'full' | 'phone' | 'tablet';
}

const DEVICE_PRESETS: DevicePreset[] = [
  { id: 'full', label: 'Full Width', width: null, height: null, kind: 'full' },
  { id: 'iphone-se', label: 'Compact (375×667)', width: 375, height: 667, kind: 'phone' },
  { id: 'iphone-13', label: 'Standard (390×844)', width: 390, height: 844, kind: 'phone' },
  { id: 's23-plus', label: 'S23+ (360×780)', width: 360, height: 780, kind: 'phone' },
  { id: 'ipad-pro', label: 'Wide (1024×768)', width: 1024, height: 768, kind: 'tablet' },
];

interface DevicePreviewWrapperProps {
  routeLabel: string;
  defaultPreset?: DevicePresetId;
  children: React.ReactNode;
}

export function DevicePreviewWrapper({
  routeLabel,
  defaultPreset = 'full',
  children,
}: DevicePreviewWrapperProps) {
  const [presetId, setPresetId] = useState<DevicePresetId>(defaultPreset);
  const [barOpen, setBarOpen] = useState(false);

  const activePreset =
    DEVICE_PRESETS.find((p) => p.id === presetId) ?? DEVICE_PRESETS[0];

  const isFramed = activePreset.width !== null && activePreset.height !== null;

  return (
    <div className="min-h-screen bg-aurora-sky text-aurora-ink">
      {/* Main content area — either full width or constrained viewport frame */}
      {isFramed ? (
        <div className="min-h-screen aurora-stage-bg px-3 sm:px-4 pt-5 pb-24 flex flex-col items-center justify-start">
          <div className="mb-3 text-xs font-medium text-aurora-snow flex items-center gap-2 rounded-full ice-slab px-3.5 py-1">
            <span className="inline-block h-2 w-2 rounded-full bg-aurora-emerald animate-pulse" />
            <span>
              Viewport: <strong className="text-aurora-ink">{activePreset.label}</strong> ({routeLabel})
            </span>
          </div>
          <div
            className="bg-aurora-sky border-[5px] border-aurora-rim/35 rounded-[28px] shadow-ice-slab-lg overflow-hidden flex flex-col"
            style={{
              width: `${activePreset.width}px`,
              height: `${activePreset.height}px`,
              maxWidth: '100%',
            }}
          >
            <div className="h-5 bg-aurora-sky flex items-center justify-center shrink-0 border-b border-aurora-outline/60">
              <div className="h-1.5 w-16 rounded-full bg-aurora-rim/25" />
            </div>
            <div className="flex-1 overflow-y-auto overflow-x-hidden">
              {children}
            </div>
          </div>
        </div>
      ) : (
        <div className="pb-16">{children}</div>
      )}

      {/* Floating toggleable Dev Viewport Bar */}
      <div className="fixed bottom-3 right-3 z-50 flex items-end gap-2">
        {barOpen && (
          <div
            role="toolbar"
            aria-label="Responsive viewport testing bar"
            className="ice-slab text-aurora-ink rounded-2xl px-2.5 py-2 shadow-ice-slab-lg flex flex-wrap items-center gap-1.5 max-w-[92vw]"
          >
            <span className="text-[11px] font-semibold uppercase tracking-wide text-aurora-emerald px-1.5">
              Viewport
            </span>
            {DEVICE_PRESETS.map((preset) => {
              const selected = preset.id === presetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setPresetId(preset.id)}
                  className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    selected
                      ? 'bg-aurora-emerald text-aurora-sky font-bold'
                      : 'bg-aurora-navy/70 text-aurora-snow hover:bg-aurora-navy border border-aurora-outline'
                  }`}
                >
                  {preset.kind === 'full' && <Monitor className="h-3.5 w-3.5" />}
                  {preset.kind === 'phone' && <Smartphone className="h-3.5 w-3.5" />}
                  {preset.kind === 'tablet' && <Tablet className="h-3.5 w-3.5" />}
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <button
          type="button"
          onClick={() => setBarOpen((prev) => !prev)}
          aria-label={barOpen ? 'ซ่อนแถบจำลองขนาดหน้าจอ' : 'แสดงแถบจำลองขนาดหน้าจอ'}
          className="h-12 w-12 rounded-2xl ice-slab text-aurora-emerald hover:border-aurora-emerald flex items-center justify-center shadow-ice-slab transition-colors"
          title="สลับแถบจำลองขนาดหน้าจอ (Viewport Tester)"
        >
          {barOpen ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
