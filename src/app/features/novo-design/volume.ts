/** The player volume (0–100), remembered per device and shared by the public and admin players. */
export const VOL_KEY = 'novo-vol';

export const clampVolume = (v: number): number => Math.max(0, Math.min(100, Math.round(v)));

export function readStoredVolume(): number {
  try {
    const v = Number(localStorage.getItem(VOL_KEY));
    if (Number.isFinite(v) && v >= 0 && v <= 100) return Math.round(v);
  } catch { /* ignore */ }
  return 100;
}

export function writeStoredVolume(v: number): void {
  try { localStorage.setItem(VOL_KEY, String(v)); } catch { /* ignore */ }
}

/** The icon for a speaker at this level: 'mute' (0 or muted), 'volume-low' (<50), or 'volume'. */
export const volumeIconFor = (volume: number, muted: boolean): string =>
  muted || volume === 0 ? 'mute' : volume < 50 ? 'volume-low' : 'volume';
