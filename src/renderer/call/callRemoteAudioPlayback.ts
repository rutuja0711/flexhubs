import { applyAudioElementSink, subscribeAudioOutputChanges } from '../audioOutputDevice';
import {
  Room,
  RoomEvent,
  Track,
  type RemoteParticipant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';

export async function unlockRoomAudioPlayback(room: Room): Promise<boolean> {
  try {
    await room.startAudio();
    return room.canPlaybackAudio;
  } catch {
    return false;
  }
}

async function playAudioElement(element: HTMLMediaElement): Promise<void> {
  await applyAudioElementSink(element);
  try {
    await element.play();
  } catch {
    // May still need another unlock attempt after tracks arrive.
  }
}

export function attachRemoteAudioTrack(
  track: RemoteTrack,
  container: HTMLElement,
): HTMLMediaElement | null {
  if (track.kind !== Track.Kind.Audio) {
    return null;
  }

  const element = track.attach();
  element.autoplay = true;
  element.setAttribute('playsinline', 'true');

  if (element.parentElement !== container) {
    container.appendChild(element);
  }

  void playAudioElement(element);
  return element;
}

export function detachRemoteAudioTrack(track: RemoteTrack): void {
  track.detach().forEach((element) => element.remove());
}

export function syncSubscribedRemoteAudio(room: Room, container: HTMLElement): number {
  let attached = 0;

  for (const participant of room.remoteParticipants.values()) {
    attached += syncParticipantRemoteAudio(participant, container);
  }

  return attached;
}

function syncParticipantRemoteAudio(
  participant: RemoteParticipant,
  container: HTMLElement,
): number {
  let attached = 0;

  for (const publication of participant.trackPublications.values()) {
    if (!publication.isSubscribed || !publication.track) {
      continue;
    }

    if (publication.track.kind !== Track.Kind.Audio) {
      continue;
    }

    attachRemoteAudioTrack(publication.track, container);
    attached += 1;
  }

  return attached;
}

export async function refreshRemoteAudioPlayback(
  room: Room,
  container: HTMLElement,
): Promise<void> {
  syncSubscribedRemoteAudio(room, container);
  await unlockRoomAudioPlayback(room);

  const audios = container.querySelectorAll('audio');
  await Promise.all(Array.from(audios).map((element) => playAudioElement(element)));
}

export function bindRemoteAudioPlayback(
  room: Room,
  container: HTMLElement,
): () => void {
  const onTrackSubscribed = (
    track: RemoteTrack,
    _publication: RemoteTrackPublication,
    _participant: RemoteParticipant,
  ) => {
    if (track.kind === Track.Kind.Audio) {
      attachRemoteAudioTrack(track, container);
      void unlockRoomAudioPlayback(room);
    }
  };

  const onTrackUnsubscribed = (track: RemoteTrack) => {
    detachRemoteAudioTrack(track);
  };

  const onParticipantConnected = (participant: RemoteParticipant) => {
    syncParticipantRemoteAudio(participant, container);
    void refreshRemoteAudioPlayback(room, container);
  };

  const onAudioPlaybackChanged = () => {
    void refreshRemoteAudioPlayback(room, container);
  };

  const unsubscribeOutput = subscribeAudioOutputChanges(() => {
    void refreshRemoteAudioPlayback(room, container);
  });

  void refreshRemoteAudioPlayback(room, container);

  room.on(RoomEvent.TrackSubscribed, onTrackSubscribed);
  room.on(RoomEvent.TrackUnsubscribed, onTrackUnsubscribed);
  room.on(RoomEvent.ParticipantConnected, onParticipantConnected);
  room.on(RoomEvent.AudioPlaybackStatusChanged, onAudioPlaybackChanged);
  room.on(RoomEvent.Connected, onAudioPlaybackChanged);

  return () => {
    unsubscribeOutput();
    room.off(RoomEvent.TrackSubscribed, onTrackSubscribed);
    room.off(RoomEvent.TrackUnsubscribed, onTrackUnsubscribed);
    room.off(RoomEvent.ParticipantConnected, onParticipantConnected);
    room.off(RoomEvent.AudioPlaybackStatusChanged, onAudioPlaybackChanged);
    room.off(RoomEvent.Connected, onAudioPlaybackChanged);

    for (const participant of room.remoteParticipants.values()) {
      for (const publication of participant.trackPublications.values()) {
        const track = publication.track;

        if (track && track.kind === Track.Kind.Audio) {
          detachRemoteAudioTrack(track);
        }
      }
    }
  };
}