'use client';

import React from 'react';
import type { Participant } from '@/lib/types';

interface ParticipantAvatarProps {
  participant: Pick<Participant, 'name' | 'avatarUrl'>;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  ring?: boolean;
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8',
  md: 'h-11 w-11',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24',
};

export function ParticipantAvatar({
  participant,
  size = 'md',
  ring = false,
}: ParticipantAvatarProps) {
  return (
    <img
      src={participant.avatarUrl}
      alt={`อวตารของ ${participant.name}`}
      className={`${SIZE_CLASSES[size]} rounded-full object-cover shrink-0 bg-aurora-navy border border-aurora-rim/30 ${
        ring ? 'ring-2 ring-aurora-gold ring-offset-2 ring-offset-aurora-sky' : ''
      }`}
    />
  );
}
