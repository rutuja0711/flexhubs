import { useLayoutEffect, useRef } from 'react';
import type { Room } from 'livekit-client';
import { bindRemoteAudioPlayback } from './callRemoteAudioPlayback';

type RemoteAudioPlaybackProps = {
  room: Room | null;
};

export function RemoteAudioPlayback({ room }: RemoteAudioPlaybackProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (!room) {
      return;
    }

    const container = containerRef.current;

    if (!container) {
      return;
    }

    return bindRemoteAudioPlayback(room, container);
  }, [room]);

  return <div ref={containerRef} className="hidden" aria-hidden="true" />;
}