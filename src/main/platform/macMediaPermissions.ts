import { app, systemPreferences } from 'electron';

export function readMediaAppName(): string {
  return app.isPackaged ? app.getName() : 'Electron';
}

export async function ensureMacMediaPermissions(
  video: boolean,
): Promise<{ ok: true; appName?: string } | { ok: false; error: string; appName: string }> {
  const appName = app.isPackaged ? app.getName() : 'Electron';

  if (process.platform !== 'darwin') {
    return { ok: true, appName };
  }

  let micStatus = systemPreferences.getMediaAccessStatus('microphone');

  if (micStatus !== 'granted') {
    await systemPreferences.askForMediaAccess('microphone');
    micStatus = systemPreferences.getMediaAccessStatus('microphone');
  }

  const micGranted = micStatus === 'granted';

  if (!micGranted) {
    return {
      ok: false,
      appName,
      error: `Microphone access is required. Enable ${appName} in System Settings → Privacy & Security → Microphone.`,
    };
  }

  if (!video) {
    return { ok: true, appName };
  }

  let cameraStatus = systemPreferences.getMediaAccessStatus('camera');

  if (cameraStatus !== 'granted') {
    await systemPreferences.askForMediaAccess('camera');
    cameraStatus = systemPreferences.getMediaAccessStatus('camera');
  }

  const cameraGranted = cameraStatus === 'granted';

  if (!cameraGranted) {
    return {
      ok: false,
      appName,
      error: `Camera access is required. Enable ${appName} in System Settings → Privacy & Security → Camera.`,
    };
  }

  return { ok: true, appName };
}
