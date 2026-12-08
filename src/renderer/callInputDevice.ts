const STORAGE_KEY = 'flexhubs:audio-input-device-id';

export function getPreferredCallInputDeviceId(): string {
  if (typeof window === 'undefined') {
    return 'default';
  }

  try {
    return window.localStorage.getItem(STORAGE_KEY)?.trim() || 'default';
  } catch {
    return 'default';
  }
}

export function setPreferredCallInputDeviceId(deviceId: string): void {
  const normalized = deviceId.trim() || 'default';

  try {
    window.localStorage.setItem(STORAGE_KEY, normalized);
  } catch {
    // Ignore storage failures.
  }
}

export async function listAudioInputDevices(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [];
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices.filter((device) => device.kind === 'audioinput');
}

export function labelForAudioInputDevice(device: MediaDeviceInfo, index: number): string {
  const label = device.label?.trim();
  if (label) {
    return label;
  }

  return `Microphone ${index + 1}`;
}

export function buildCallAudioInputConstraint(): boolean | MediaTrackConstraints {
  const deviceId = getPreferredCallInputDeviceId();

  if (deviceId === 'default') {
    return true;
  }

  return {
    deviceId: { ideal: deviceId },
  };
}

export async function sanitizePreferredCallInputDeviceId(): Promise<string> {
  const deviceId = getPreferredCallInputDeviceId();

  if (deviceId === 'default') {
    return 'default';
  }

  const devices = await listAudioInputDevices();

  if (!devices.some((device) => device.deviceId === deviceId)) {
    setPreferredCallInputDeviceId('default');
    return 'default';
  }

  return deviceId;
}

export async function acquireCallMicrophoneStream(): Promise<MediaStream> {
  const deviceId = await sanitizePreferredCallInputDeviceId();
  const audio: boolean | MediaTrackConstraints =
    deviceId === 'default' ? true : { deviceId: { ideal: deviceId } };

  try {
    return await navigator.mediaDevices.getUserMedia({ audio, video: false });
  } catch {
    return await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
  }
}
