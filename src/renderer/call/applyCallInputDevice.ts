import { Track, type AudioCaptureOptions, type Room } from 'livekit-client';
import { getPreferredAudioOutputDeviceId } from '../audioOutputDevice';
import { getPreferredCallInputDeviceId } from '../callInputDevice';

type RoomWithDeviceSwitch = Room & {
  switchActiveDevice?: (kind: MediaDeviceKind, deviceId: string) => Promise<void>;
};

const DEFAULT_CAPTURE_OPTIONS: AudioCaptureOptions = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

export function isLocalMicrophonePublished(room: Room): boolean {
  const publication = room.localParticipant.getTrackPublication(Track.Source.Microphone);
  return Boolean(publication?.track && !publication.isMuted);
}

export async function applyPreferredCallInputToLiveKitRoom(room: Room): Promise<void> {
  const preferredId = getPreferredCallInputDeviceId();

  if (!preferredId || preferredId === 'default') {
    return;
  }

  const switchable = room as RoomWithDeviceSwitch;

  if (typeof switchable.switchActiveDevice !== 'function') {
    return;
  }

  try {
    await switchable.switchActiveDevice('audioinput', preferredId);
  } catch {
    try {
      await switchable.switchActiveDevice('audioinput', 'default');
    } catch {
      // Device may be unavailable; keep the current capture device.
    }
  }
}

export async function applyPreferredCallOutputToLiveKitRoom(room: Room): Promise<void> {
  const preferredId = getPreferredAudioOutputDeviceId();

  if (!preferredId || preferredId === 'default') {
    return;
  }

  const switchable = room as RoomWithDeviceSwitch;

  if (typeof switchable.switchActiveDevice !== 'function') {
    return;
  }

  try {
    await switchable.switchActiveDevice('audiooutput', preferredId);
  } catch {
    try {
      await switchable.switchActiveDevice('audiooutput', 'default');
    } catch {
      // Output device may be unavailable; keep system default.
    }
  }
}

export async function enableLocalMicrophoneForLiveKitRoom(room: Room): Promise<void> {
  await room.localParticipant.setMicrophoneEnabled(true, { ...DEFAULT_CAPTURE_OPTIONS });

  if (!isLocalMicrophonePublished(room)) {
    throw new Error('Microphone is not publishing.');
  }

  await applyPreferredCallInputToLiveKitRoom(room);

  if (!isLocalMicrophonePublished(room)) {
    await room.localParticipant.setMicrophoneEnabled(true, { ...DEFAULT_CAPTURE_OPTIONS });
  }

  if (!isLocalMicrophonePublished(room)) {
    throw new Error('Microphone is not publishing.');
  }
}