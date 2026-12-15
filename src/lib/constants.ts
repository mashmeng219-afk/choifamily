export interface QuickColorSwatch {
  name: string;
  hex: string;
}

export const QUICK_COLOR_SWATCHES: readonly QuickColorSwatch[] = [
  { name: '남빛 먹색', hex: '#192A51' },
  { name: '단청 연지', hex: '#B44352' },
  { name: '청자 비취', hex: '#3B7A67' },
  { name: '황토 호박', hex: '#A45A2A' },
  { name: '도라지 자줏빛', hex: '#715398' },
  { name: '하늘 청람', hex: '#2E67A3' },
  { name: '은하 옥빛', hex: '#4F98B8' },
  { name: '개나리 금빛', hex: '#D8B24B' },
] as const;

export type ReactionEmojiKey = 'heart' | 'smile' | 'party' | 'thumbsup' | 'star' | 'coffee';

export interface ReactionEmojiOption {
  key: ReactionEmojiKey;
  symbol: string;
  label: string;
}

export const REACTION_EMOJIS: readonly ReactionEmojiOption[] = [
  { key: 'heart', symbol: '❤️', label: '좋아요' },
  { key: 'smile', symbol: '😊', label: '기대돼' },
  { key: 'party', symbol: '🎉', label: '축하해요' },
  { key: 'thumbsup', symbol: '👍', label: '참석' },
  { key: 'star', symbol: '⭐', label: '중요해요' },
  { key: 'coffee', symbol: '☕', label: '여유' },
] as const;

export const FIXED_INVITE_CODE = '0116';
export const DEFAULT_ROOM_NAME = '선장혜제나';
export const LEGACY_ROOM_NAMES = ['우리 달력', '우리달력', '공유 달력'] as const;

// Validation constants synchronized with firebase-blueprint.json & firestore.rules
export const VALIDATION = {
  ID_PATTERN: /^[a-zA-Z0-9_-]+$/,
  INVITE_CODE_PATTERN: /^[A-Z0-9]{4,24}$/,
  DATE_PATTERN: /^\d{4}-\d{2}-\d{2}$/,
  TIME_PATTERN: /^(\d{2}:\d{2})?$/,
  COLOR_ID_PATTERN: /^[0-9A-F]{6}$/,
  COLOR_HEX_PATTERN: /^#[0-9A-Fa-f]{6}$/,
  ROOM_NAME_MAX: 40,
  NICKNAME_MAX: 24,
  EVENT_TITLE_MAX: 80,
  EVENT_DESC_MAX: 500,
  MEMO_MAX: 400,
  BUBBLE_TEXT_MAX: 30,
  AVATAR_DATA_URL_MAX: 102400,
  STORY_DATA_URL_MAX: 716800,
} as const;

export const BUBBLE_EMOJIS: readonly string[] = [
  '😊',
  '🥰',
  '🎧',
  '☕',
  '🍵',
  '🎵',
  '🌙',
  '🍀',
  '✈️',
  '📚',
] as const;
