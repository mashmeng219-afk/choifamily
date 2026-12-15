import type { ReactionEmojiKey } from './constants';

export interface JoinedRoomSummary {
  roomId: string;
  roomName: string;
}

export interface RoomDoc {
  id: string;
  name: string;
  ownerId: string;
  inviteCode: string;
}

export interface RoomMember {
  uid: string;
  roomId: string;
  inviteCode?: string;
  role: 'owner' | 'member';
  nickname: string;
  avatarFileId: string;
  avatarDataUrl?: string;
  birthdayMonth: number;
  birthdayDay: number;
  colorId: string;
  colorHex: string;
  profileCompleted: boolean;
}

export interface ColorClaim {
  colorId: string;
  uid: string;
}

export interface CalendarEvent {
  id: string;
  roomId: string;
  date: string;
  title: string;
  time: string;
  description: string;
  authorId: string;
  authorNickname: string;
  authorColorHex: string;
}

export interface DayMemo {
  id: string;
  roomId: string;
  date: string;
  content: string;
  authorId: string;
  authorNickname: string;
  authorColorHex: string;
}

export interface DayReaction {
  id: string;
  roomId: string;
  date: string;
  emoji: ReactionEmojiKey;
  uid: string;
}

export interface KoreanHoliday {
  date: string;
  name: string;
  isSubstitute: boolean;
  kind: 'legal' | 'substitute' | 'temporary' | 'election';
}

export interface MemberStory {
  id: string;
  roomId: string;
  authorId: string;
  authorNickname: string;
  authorColorHex: string;
  imageDataUrl: string;
  createdAtMs: number;
}

export interface StoryView {
  id: string;
  roomId: string;
  storyId: string;
  uid: string;
}

export interface MemberBubble {
  uid: string;
  roomId: string;
  text: string;
  emoji: string;
  youtubeVideoId: string;
  updatedAtMs: number;
}

export interface DailyFortuneRecord {
  date: string;
  fortuneIndex: number;
}

