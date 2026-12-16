export const APP_VERSION = '1.0.0';
export const APP_BUILD_NUMBER = 1;
export const DEFAULT_APK_UPDATE_URL =
  'https://github.com/akram2021kimo-droid/al-ghaith-app/releases/latest/download/app-release.apk';

export function compareVersions(a: string, b: string): number {
  const partsA = a
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const partsB = b
    .replace(/^v/i, '')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(partsA.length, partsB.length, 3);
  for (let i = 0; i < len; i += 1) {
    const va = partsA[i] ?? 0;
    const vb = partsB[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export function isStandaloneCapacitorNative(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  }).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function') {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  return (
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:'
  );
}
