export type StatusMessagePreset = {
  emoji: string;
  label: string;
  duration: string;
};

/** Same quick statuses as Flexhubs Mobile (`profile/status.tsx`). */
export const STATUS_MESSAGE_PRESETS: StatusMessagePreset[] = [
  { emoji: '💬', label: 'In a meeting', duration: '1 hour' },
  { emoji: '🎯', label: 'Focusing / Deep work', duration: '2 hours' },
  { emoji: '☕', label: 'Out for lunch / Coffee', duration: '30 mins' },
  { emoji: '🌴', label: 'Out of office', duration: 'Until tomorrow' },
  { emoji: '🚗', label: 'Commuting', duration: '45 mins' },
];

export function formatStatusPresetMessage(preset: StatusMessagePreset): string {
  return `${preset.emoji} ${preset.label}`.trim();
}

export function parseStatusMessageDisplay(value: string | null | undefined): {
  emoji: string;
  text: string;
} {
  const raw = (value || '').trim();
  if (!raw) {
    return { emoji: '💬', text: '' };
  }

  const match = raw.match(/^(\p{Extended_Pictographic})\s*(.*)$/u);
  if (match) {
    return { emoji: match[1], text: match[2]?.trim() || '' };
  }

  return { emoji: '💬', text: raw };
}