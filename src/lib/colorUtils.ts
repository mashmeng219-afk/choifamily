export function normalizeHex(hex: string): string {
  const cleaned = hex.trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(cleaned)) {
    return cleaned;
  }
  const withoutHash = cleaned.replace(/^#/, '');
  if (/^[0-9A-F]{6}$/.test(withoutHash)) {
    return `#${withoutHash}`;
  }
  return '';
}

export function hexToColorClaimId(hex: string): string {
  const normalized = normalizeHex(hex);
  return normalized ? normalized.slice(1) : '';
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = normalizeHex(hex);
  if (!normalized) return null;
  const r = Number.parseInt(normalized.slice(1, 3), 16);
  const g = Number.parseInt(normalized.slice(3, 5), 16);
  const b = Number.parseInt(normalized.slice(5, 7), 16);
  return { r, g, b };
}

/**
 * Returns relative WCAG luminance in [0, 1].
 */
export function getRelativeLuminance(hex: string): number {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const R = toLinear(rgb.r);
  const G = toLinear(rgb.g);
  const B = toLinear(rgb.b);
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

/**
 * Automatically switches text color on symbolic color badges:
 * bright colors get deep traditional navy (#192A51), dark colors get crisp white (#FFFFFF).
 */
export function getContrastTextColor(hex: string): string {
  const lum = getRelativeLuminance(hex);
  return lum > 0.34 ? '#192A51' : '#FFFFFF';
}

/**
 * Perceptual weighted RGB (redmean) distance in roughly [0, ~765].
 * Values below ~55 look nearly identical or very hard to distinguish at a glance.
 */
export function getColorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) return Number.POSITIVE_INFINITY;
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db,
  );
}

export const SIMILAR_COLOR_THRESHOLD = 55;

export interface UsedColorEntry {
  uid: string;
  nickname: string;
  colorHex: string;
}

export function findSimilarUsedColor(
  candidateHex: string,
  usedColors: UsedColorEntry[],
  threshold = SIMILAR_COLOR_THRESHOLD,
): UsedColorEntry | null {
  const normalizedCandidate = normalizeHex(candidateHex);
  if (!normalizedCandidate) return null;

  for (const item of usedColors) {
    const normalizedUsed = normalizeHex(item.colorHex);
    if (!normalizedUsed) continue;
    if (normalizedUsed === normalizedCandidate) {
      return item;
    }
    if (getColorDistance(normalizedCandidate, normalizedUsed) < threshold) {
      return item;
    }
  }
  return null;
}

export function findDistinctStarterHex(usedColors: UsedColorEntry[], candidates: readonly string[]): string {
  for (const hex of candidates) {
    if (!findSimilarUsedColor(hex, usedColors)) {
      return hex;
    }
  }
  // Deterministic fallback search across hue wheel if presets are all taken
  for (let h = 0; h < 360; h += 18) {
    const candidate = hslToHex(h, 62, 46);
    if (!findSimilarUsedColor(candidate, usedColors)) {
      return candidate;
    }
  }
  return '#192A51';
}

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    const color = lNorm - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
    return Math.round(255 * color)
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}
