import { useLayoutEffect, useRef } from 'react';
import { applyAudioElementSink, subscribeAudioOutputChanges } from '../audioOutputDevice';
import type { MediasoupRemotePeer } from './mediasoupAdapter';

type MediasoupMediaPlaybackProps = {
  localVideoStream: MediaStream | null;
  remotePeers: MediasoupRemotePeer[];
};

function mountRemoteAudioPeers(container: HTMLElement, remotePeers: MediasoupRemotePeer[]): void {
  container.replaceChildren();

  for (const peer of remotePeers) {
    const stream = peer.audioStream;

    if (!stream) {
      continue;
    }

    const element = document.createElement('audio');
    element.autoplay = true;
    element.setAttribute('playsinline', 'true');
    element.srcObject = stream;
    container.appendChild(element);
    void applyAudioElementSink(element).then(() => element.play().catch(() => undefined));
  }
}

export function MediasoupMediaPlayback({
  localVideoStream,
  remotePeers,
}: MediasoupMediaPlaybackProps) {
  const audioContainerRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const container = audioContainerRef.current;

    if (!container) {
      return;
    }

    mountRemoteAudioPeers(container, remotePeers);

    return subscribeAudioOutputChanges(() => {
      mountRemoteAudioPeers(container, remotePeers);
    });
  }, [remotePeers]);

  const primaryRemoteVideo = remotePeers.find((peer) => peer.videoStream)?.videoStream ?? null;
  const previewStream = primaryRemoteVideo ?? localVideoStream;

  return (
    <>
      <div ref={audioContainerRef} className="hidden" aria-hidden="true" />
      {previewStream ? (
        <video
          autoPlay
          playsInline
          muted={previewStream === localVideoStream}
          className="absolute inset-0 h-full w-full object-cover"
          ref={(element) => {
            if (element && element.srcObject !== previewStream) {
              element.srcObject = previewStream;
              void element.play().catch(() => undefined);
            }
          }}
        />
      ) : null}
    </>
  );
}