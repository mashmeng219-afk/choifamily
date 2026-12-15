import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  findSimilarUsedColor,
  hexToColorClaimId,
  normalizeHex,
  type UsedColorEntry,
} from './colorUtils';
import {
  DEFAULT_ROOM_NAME,
  FIXED_INVITE_CODE,
  LEGACY_ROOM_NAMES,
  VALIDATION,
  type ReactionEmojiKey,
} from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { DailyFortuneRecord } from './types';
import { extractYoutubeVideoId } from './youtube';

const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const TRACKED_ROOMS_STORAGE_KEY = 'choi_tracked_story_rooms';
const STORY_QUEUE_PREFIX = 'choi_story_queue_';

function sanitizeStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function normalizeInviteCode(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

function generateRoomId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `rm_${hex}`;
}

export async function sha256Hex(value: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  throw new Error('보안 해시 기능을 사용할 수 없는 브라우저 환경입니다.');
}

function requireVerifiedUser(user: User): void {
  if (!user.uid) {
    throw new Error('로그인이 필요합니다.');
  }
  if (!user.emailVerified) {
    throw new Error('이메일 인증이 완료된 Google 계정만 사용할 수 있습니다.');
  }
}

export async function syncUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const payload = {
      displayName: sanitizeStr(user.displayName || '사용자', 50),
      email: sanitizeStr(user.email || '', 120),
      updatedAt: serverTimestamp(),
    };
    if (snap.exists()) {
      await updateDoc(ref, payload);
    } else {
      await setDoc(ref, {
        uid: user.uid,
        ...payload,
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createRoomAndJoin(
  user: User,
  rawRoomName: string,
): Promise<{ roomId: string; inviteCode: string }> {
  requireVerifiedUser(user);
  const cleanName = sanitizeStr(rawRoomName, VALIDATION.ROOM_NAME_MAX) || DEFAULT_ROOM_NAME;
  const inviteCode = FIXED_INVITE_CODE;
  const codeHash = await sha256Hex(inviteCode);

  const inviteIndexRef = doc(db, 'inviteCodes', codeHash);
  let existingIndexOwnerId: string | null = null;
  let indexExists = false;

  try {
    const indexSnap = await getDoc(inviteIndexRef);
    if (indexSnap.exists()) {
      indexExists = true;
      const data = indexSnap.data() as { ownerId?: string };
      existingIndexOwnerId = data.ownerId || null;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${codeHash}`);
  }

  if (indexExists && existingIndexOwnerId && existingIndexOwnerId !== user.uid) {
    throw new Error(
      `이미 초대 코드 ${FIXED_INVITE_CODE}으로 열린 달력 방이 있습니다. '초대 코드 입력'에서 ${FIXED_INVITE_CODE}을 입력해 함께 입장해 주세요.`,
    );
  }

  const roomId = generateRoomId();
  const batch = writeBatch(db);
  const roomRef = doc(db, 'rooms', roomId);
  const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
  const joinedRef = doc(db, 'users', user.uid, 'joinedRooms', roomId);

  batch.set(roomRef, {
    name: cleanName,
    ownerId: user.uid,
    inviteCode,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: user.uid,
    roomId,
    inviteCode,
    role: 'owner',
    nickname: '',
    avatarFileId: '',
    avatarDataUrl: '',
    birthdayMonth: 1,
    birthdayDay: 1,
    colorId: '',
    colorHex: '',
    profileCompleted: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(joinedRef, {
    roomId,
    roomName: cleanName,
    joinedAt: serverTimestamp(),
  });

  if (indexExists) {
    batch.update(inviteIndexRef, {
      roomId,
      roomName: cleanName,
    });
  } else {
    batch.set(inviteIndexRef, {
      roomId,
      roomName: cleanName,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
  }

  return { roomId, inviteCode };
}

export async function verifyInviteAndJoinRoom(user: User, rawCode: string): Promise<string> {
  requireVerifiedUser(user);
  const normalized = normalizeInviteCode(rawCode);
  if (!VALIDATION.INVITE_CODE_PATTERN.test(normalized)) {
    throw new Error('초대 코드 형식이 올바르지 않습니다. 영문 또는 숫자 4자리 이상을 입력해 주세요.');
  }

  const codeHash = await sha256Hex(normalized);
  const inviteIndexRef = doc(db, 'inviteCodes', codeHash);

  let matchedRoomId: string | null = null;
  let matchedRoomName = DEFAULT_ROOM_NAME;

  try {
    const indexSnap = await getDoc(inviteIndexRef);
    if (indexSnap.exists()) {
      const data = indexSnap.data() as { roomId?: string; roomName?: string };
      if (data.roomId && VALIDATION.ID_PATTERN.test(data.roomId)) {
        matchedRoomId = data.roomId;
        matchedRoomName = data.roomName || DEFAULT_ROOM_NAME;
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `inviteCodes/${codeHash}`);
  }

  // If fixed invite code 0116 has no index doc yet: check existing joined rooms or bootstrap one
  if (!matchedRoomId && normalized === FIXED_INVITE_CODE) {
    try {
      const existingJoinedSnap = await getDocs(
        query(collection(db, 'users', user.uid, 'joinedRooms'), limit(5)),
      );
      if (!existingJoinedSnap.empty) {
        const firstJoined = existingJoinedSnap.docs[0];
        const joinedData = firstJoined.data() as { roomId?: string; roomName?: string };
        const existingRoomId = joinedData.roomId || firstJoined.id;
        const roomSnap = await getDoc(doc(db, 'rooms', existingRoomId));
        if (roomSnap.exists()) {
          const roomData = roomSnap.data() as { name?: string; ownerId?: string; inviteCode?: string };
          if (roomData.ownerId === user.uid) {
            await ensureRoomInviteMetadata(existingRoomId, user.uid, {
              name: roomData.name || joinedData.roomName || DEFAULT_ROOM_NAME,
              ownerId: roomData.ownerId,
              inviteCode: roomData.inviteCode,
            });
          }
          return existingRoomId;
        }
      }
    } catch {
      // Fall through to bootstrap if no existing room was accessible
    }

    const roomId = generateRoomId();
    const batch = writeBatch(db);
    batch.set(doc(db, 'rooms', roomId), {
      name: DEFAULT_ROOM_NAME,
      ownerId: user.uid,
      inviteCode: FIXED_INVITE_CODE,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'rooms', roomId, 'members', user.uid), {
      uid: user.uid,
      roomId,
      inviteCode: FIXED_INVITE_CODE,
      role: 'owner',
      nickname: '',
      avatarFileId: '',
      avatarDataUrl: '',
      birthdayMonth: 1,
      birthdayDay: 1,
      colorId: '',
      colorHex: '',
      profileCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'joinedRooms', roomId), {
      roomId,
      roomName: DEFAULT_ROOM_NAME,
      joinedAt: serverTimestamp(),
    });
    batch.set(inviteIndexRef, {
      roomId,
      roomName: DEFAULT_ROOM_NAME,
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
    }
    return roomId;
  }

  if (!matchedRoomId) {
    throw new Error('유효하지 않은 초대 코드입니다. 코드를 다시 확인해 주세요.');
  }

  const memberRef = doc(db, 'rooms', matchedRoomId, 'members', user.uid);
  const joinedRef = doc(db, 'users', user.uid, 'joinedRooms', matchedRoomId);

  let alreadyMember = false;
  try {
    const existingMember = await getDoc(memberRef);
    alreadyMember = existingMember.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${matchedRoomId}/members/${user.uid}`);
  }

  if (!alreadyMember) {
    const batch = writeBatch(db);
    batch.set(memberRef, {
      uid: user.uid,
      roomId: matchedRoomId,
      inviteCode: normalized,
      role: 'member',
      nickname: '',
      avatarFileId: '',
      avatarDataUrl: '',
      birthdayMonth: 1,
      birthdayDay: 1,
      colorId: '',
      colorHex: '',
      profileCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(joinedRef, {
      roomId: matchedRoomId,
      roomName: matchedRoomName,
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.CREATE,
        `rooms/${matchedRoomId}/members/${user.uid}`,
      );
    }
  } else {
    try {
      await setDoc(joinedRef, {
        roomId: matchedRoomId,
        roomName: matchedRoomName,
        joinedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(
        error,
        OperationType.WRITE,
        `users/${user.uid}/joinedRooms/${matchedRoomId}`,
      );
    }
  }

  return matchedRoomId;
}

export async function getRoomInviteCode(roomId: string): Promise<{
  roomId: string;
  roomName: string;
  inviteCode: string;
}> {
  const path = `rooms/${roomId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', roomId));
    if (!snap.exists()) {
      throw new Error('달력 방 정보를 찾을 수 없습니다.');
    }
    const data = snap.data() as { name?: string; inviteCode?: string };
    return {
      roomId: snap.id,
      roomName: data.name || DEFAULT_ROOM_NAME,
      inviteCode: data.inviteCode || FIXED_INVITE_CODE,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes('찾을 수 없습니다')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function ensureRoomInviteMetadata(
  roomId: string,
  uid: string,
  roomData: { name: string; ownerId: string; inviteCode?: string },
): Promise<void> {
  const hasLegacyName = (LEGACY_ROOM_NAMES as readonly string[]).includes(roomData.name);
  const nextName = hasLegacyName ? DEFAULT_ROOM_NAME : roomData.name || DEFAULT_ROOM_NAME;
  const nextCode = roomData.inviteCode || FIXED_INVITE_CODE;

  if (hasLegacyName) {
    await updateDoc(doc(db, 'users', uid, 'joinedRooms', roomId), {
      roomName: DEFAULT_ROOM_NAME,
      joinedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  if (roomData.ownerId !== uid) {
    return;
  }

  if (hasLegacyName || !roomData.inviteCode) {
    await updateDoc(doc(db, 'rooms', roomId), {
      name: nextName,
      inviteCode: nextCode,
      updatedAt: serverTimestamp(),
    }).catch(() => undefined);
  }

  try {
    const codeHash = await sha256Hex(nextCode);
    const indexRef = doc(db, 'inviteCodes', codeHash);
    const indexSnap = await getDoc(indexRef);
    if (!indexSnap.exists()) {
      await setDoc(indexRef, {
        roomId,
        roomName: nextName,
        ownerId: uid,
        createdAt: serverTimestamp(),
      });
    } else if (hasLegacyName && (indexSnap.data() as { ownerId?: string }).ownerId === uid) {
      await updateDoc(indexRef, {
        roomId,
        roomName: nextName,
      });
    }
  } catch {
    // Best-effort metadata sync
  }
}

export async function saveProfileWithColorTransaction(
  roomId: string,
  uid: string,
  input: {
    nickname: string;
    avatarFileId: string;
    avatarDataUrl: string;
    birthdayMonth: number;
    birthdayDay: number;
    colorHex: string;
  },
): Promise<void> {
  const nickname = sanitizeStr(input.nickname, VALIDATION.NICKNAME_MAX);
  if (!nickname) {
    throw new Error('닉네임을 입력해 주세요.');
  }

  const normalizedHex = normalizeHex(input.colorHex);
  const colorId = hexToColorClaimId(normalizedHex);
  if (
    !VALIDATION.COLOR_HEX_PATTERN.test(normalizedHex) ||
    !VALIDATION.COLOR_ID_PATTERN.test(colorId)
  ) {
    throw new Error('올바른 상징색을 선택해 주세요.');
  }

  const avatarDataUrl = input.avatarDataUrl.trim();
  if (
    avatarDataUrl &&
    (avatarDataUrl.length > VALIDATION.AVATAR_DATA_URL_MAX ||
      !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(avatarDataUrl))
  ) {
    throw new Error('프로필 이미지는 80KB 이하의 사진만 저장할 수 있습니다.');
  }

  const birthdayMonth = Math.min(12, Math.max(1, Math.trunc(input.birthdayMonth)));
  const birthdayDay = Math.min(31, Math.max(1, Math.trunc(input.birthdayDay)));
  const avatarFileId = sanitizeStr(input.avatarFileId, 128);

  const memberRef = doc(db, 'rooms', roomId, 'members', uid);
  const newClaimRef = doc(db, 'rooms', roomId, 'colorClaims', colorId);

  let otherMemberRefs: ReturnType<typeof doc>[] = [];
  try {
    const membersSnap = await getDocs(query(collection(db, 'rooms', roomId, 'members'), limit(50)));
    otherMemberRefs = membersSnap.docs.filter((d) => d.id !== uid).map((d) => d.ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `rooms/${roomId}/members`);
  }

  try {
    await runTransaction(db, async (tx) => {
      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists()) {
        throw new Error('방 멤버 정보를 찾을 수 없습니다.');
      }
      const memberData = memberSnap.data() as { colorId?: string };
      const oldColorId = memberData.colorId || '';

      const otherSnaps = await Promise.all(otherMemberRefs.map((ref) => tx.get(ref)));
      const usedColors: UsedColorEntry[] = [];
      for (const snap of otherSnaps) {
        if (!snap.exists()) continue;
        const data = snap.data() as {
          uid?: string;
          nickname?: string;
          colorHex?: string;
          profileCompleted?: boolean;
        };
        if (data.profileCompleted && data.colorHex) {
          usedColors.push({
            uid: data.uid || snap.id,
            nickname: data.nickname || '다른 멤버',
            colorHex: data.colorHex,
          });
        }
      }

      const similarConflict = findSimilarUsedColor(normalizedHex, usedColors);
      if (similarConflict) {
        throw new Error(
          `${similarConflict.nickname}님이 사용 중인 색과 똑같거나 너무 비슷합니다. 다른 색을 골라 주세요.`,
        );
      }

      const newClaimSnap = await tx.get(newClaimRef);
      if (newClaimSnap.exists()) {
        const owner = (newClaimSnap.data() as { uid?: string }).uid;
        if (owner !== uid) {
          throw new Error('이미 다른 멤버가 선택한 상징색입니다. 다른 색상을 선택해 주세요.');
        }
      }

      if (oldColorId && oldColorId !== colorId) {
        const oldClaimRef = doc(db, 'rooms', roomId, 'colorClaims', oldColorId);
        const oldClaimSnap = await tx.get(oldClaimRef);
        if (oldClaimSnap.exists() && (oldClaimSnap.data() as { uid?: string }).uid === uid) {
          tx.delete(oldClaimRef);
        }
      }

      if (!newClaimSnap.exists()) {
        tx.set(newClaimRef, {
          uid,
          colorId,
          colorHex: normalizedHex,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(memberRef, {
        nickname,
        avatarFileId,
        avatarDataUrl,
        birthdayMonth,
        birthdayDay,
        colorId,
        colorHex: normalizedHex,
        profileCompleted: true,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('이미 다른 멤버') ||
        error.message.includes('너무 비슷합니다') ||
        error.message.includes('멤버 정보'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}/members/${uid}`);
  }
}

export async function createCalendarEvent(
  roomId: string,
  uid: string,
  authorNickname: string,
  authorColorHex: string,
  input: { date: string; title: string; time: string; description: string },
): Promise<void> {
  const title = sanitizeStr(input.title, VALIDATION.EVENT_TITLE_MAX);
  const time = sanitizeStr(input.time, 5);
  const description = sanitizeStr(input.description, VALIDATION.EVENT_DESC_MAX);
  if (!title) throw new Error('일정 제목을 입력해 주세요.');
  if (!VALIDATION.DATE_PATTERN.test(input.date)) throw new Error('올바른 날짜 형식이 아닙니다.');
  if (!VALIDATION.TIME_PATTERN.test(time)) throw new Error('시간 형식을 확인해 주세요.');

  const eventsCol = collection(db, 'rooms', roomId, 'events');
  const eventRef = doc(eventsCol);
  try {
    await setDoc(eventRef, {
      roomId,
      date: input.date,
      title,
      time,
      description,
      authorId: uid,
      authorNickname: sanitizeStr(authorNickname, VALIDATION.NICKNAME_MAX),
      authorColorHex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/events/${eventRef.id}`);
  }
}

export async function updateCalendarEvent(
  roomId: string,
  eventId: string,
  authorNickname: string,
  authorColorHex: string,
  input: { date: string; title: string; time: string; description: string },
): Promise<void> {
  const title = sanitizeStr(input.title, VALIDATION.EVENT_TITLE_MAX);
  const time = sanitizeStr(input.time, 5);
  const description = sanitizeStr(input.description, VALIDATION.EVENT_DESC_MAX);
  if (!title) throw new Error('일정 제목을 입력해 주세요.');
  if (!VALIDATION.TIME_PATTERN.test(time)) throw new Error('시간 형식을 확인해 주세요.');

  const eventRef = doc(db, 'rooms', roomId, 'events', eventId);
  try {
    await updateDoc(eventRef, {
      date: input.date,
      title,
      time,
      description,
      authorNickname: sanitizeStr(authorNickname, VALIDATION.NICKNAME_MAX),
      authorColorHex,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}/events/${eventId}`);
  }
}

export async function deleteCalendarEvent(roomId: string, eventId: string): Promise<void> {
  const eventRef = doc(db, 'rooms', roomId, 'events', eventId);
  try {
    await deleteDoc(eventRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/events/${eventId}`);
  }
}

export async function createDayMemo(
  roomId: string,
  uid: string,
  authorNickname: string,
  authorColorHex: string,
  date: string,
  rawContent: string,
): Promise<void> {
  const content = sanitizeStr(rawContent, VALIDATION.MEMO_MAX);
  if (!content) throw new Error('메모 내용을 입력해 주세요.');
  if (!VALIDATION.DATE_PATTERN.test(date)) throw new Error('올바른 날짜 형식이 아닙니다.');

  const memoRef = doc(collection(db, 'rooms', roomId, 'memos'));
  try {
    await setDoc(memoRef, {
      roomId,
      date,
      content,
      authorId: uid,
      authorNickname: sanitizeStr(authorNickname, VALIDATION.NICKNAME_MAX),
      authorColorHex,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/memos/${memoRef.id}`);
  }
}

export async function updateDayMemo(
  roomId: string,
  memoId: string,
  authorNickname: string,
  authorColorHex: string,
  rawContent: string,
): Promise<void> {
  const content = sanitizeStr(rawContent, VALIDATION.MEMO_MAX);
  if (!content) throw new Error('메모 내용을 입력해 주세요.');
  const memoRef = doc(db, 'rooms', roomId, 'memos', memoId);
  try {
    await updateDoc(memoRef, {
      content,
      authorNickname: sanitizeStr(authorNickname, VALIDATION.NICKNAME_MAX),
      authorColorHex,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}/memos/${memoId}`);
  }
}

export async function deleteDayMemo(roomId: string, memoId: string): Promise<void> {
  const memoRef = doc(db, 'rooms', roomId, 'memos', memoId);
  try {
    await deleteDoc(memoRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/memos/${memoId}`);
  }
}

export async function toggleDayReaction(
  roomId: string,
  uid: string,
  date: string,
  emoji: ReactionEmojiKey,
  currentlyReacted: boolean,
): Promise<void> {
  const reactionId = `${date}_${uid}_${emoji}`;
  const reactionRef = doc(db, 'rooms', roomId, 'reactions', reactionId);
  try {
    if (currentlyReacted) {
      await deleteDoc(reactionRef);
    } else {
      await setDoc(reactionRef, {
        roomId,
        date,
        emoji,
        uid,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      currentlyReacted ? OperationType.DELETE : OperationType.CREATE,
      `rooms/${roomId}/reactions/${reactionId}`,
    );
  }
}

interface TrackedStoryItem {
  id: string;
  expiresAtMs: number;
}

function readTrackedStories(roomId: string): TrackedStoryItem[] {
  try {
    const raw = localStorage.getItem(`${STORY_QUEUE_PREFIX}${roomId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is TrackedStoryItem =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as TrackedStoryItem).id === 'string' &&
        typeof (item as TrackedStoryItem).expiresAtMs === 'number',
    );
  } catch {
    return [];
  }
}

function writeTrackedStories(roomId: string, items: TrackedStoryItem[]): void {
  try {
    localStorage.setItem(`${STORY_QUEUE_PREFIX}${roomId}`, JSON.stringify(items));
    const roomsRaw = localStorage.getItem(TRACKED_ROOMS_STORAGE_KEY);
    const roomIds = roomsRaw ? (JSON.parse(roomsRaw) as string[]) : [];
    if (!roomIds.includes(roomId)) {
      localStorage.setItem(TRACKED_ROOMS_STORAGE_KEY, JSON.stringify([...roomIds, roomId]));
    }
  } catch {
    // Ignore localStorage quota errors
  }
}

export function trackActiveStoriesForCleanup(
  roomId: string,
  stories: Array<{ id: string; createdAtMs: number }>,
): void {
  if (!roomId || stories.length === 0) return;
  const existing = readTrackedStories(roomId);
  const map = new Map<string, number>();
  for (const item of existing) {
    map.set(item.id, item.expiresAtMs);
  }
  for (const s of stories) {
    map.set(s.id, s.createdAtMs + STORY_TTL_MS);
  }
  const merged = Array.from(map.entries()).map(([id, expiresAtMs]) => ({ id, expiresAtMs }));
  writeTrackedStories(roomId, merged);
}

export async function uploadMemberStory(
  roomId: string,
  uid: string,
  authorNickname: string,
  authorColorHex: string,
  imageDataUrl: string,
): Promise<string> {
  if (
    imageDataUrl.length < 32 ||
    imageDataUrl.length > VALIDATION.STORY_DATA_URL_MAX ||
    !/^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/.test(imageDataUrl)
  ) {
    throw new Error('스토리는 700KB 이하의 사진 파일만 업로드할 수 있습니다.');
  }

  const storyRef = doc(collection(db, 'rooms', roomId, 'stories'));
  try {
    await setDoc(storyRef, {
      roomId,
      authorId: uid,
      authorNickname: sanitizeStr(authorNickname, VALIDATION.NICKNAME_MAX),
      authorColorHex,
      imageDataUrl,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/stories/${storyRef.id}`);
  }

  trackActiveStoriesForCleanup(roomId, [{ id: storyRef.id, createdAtMs: Date.now() }]);
  return storyRef.id;
}

export async function markStoryAsViewed(
  roomId: string,
  uid: string,
  storyId: string,
): Promise<void> {
  const viewId = `${storyId}_${uid}`;
  const viewRef = doc(db, 'rooms', roomId, 'storyViews', viewId);
  try {
    await setDoc(viewRef, {
      roomId,
      storyId,
      uid,
      viewedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/storyViews/${viewId}`);
  }
}

export async function deleteMemberStory(roomId: string, storyId: string): Promise<void> {
  const storyRef = doc(db, 'rooms', roomId, 'stories', storyId);
  try {
    await deleteDoc(storyRef);
    const remaining = readTrackedStories(roomId).filter((item) => item.id !== storyId);
    writeTrackedStories(roomId, remaining);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/stories/${storyId}`);
  }
}

export async function purgeExpiredStoriesInRoom(roomId: string): Promise<void> {
  const now = Date.now();
  const tracked = readTrackedStories(roomId);
  if (tracked.length === 0) return;

  const stillPending: TrackedStoryItem[] = [];
  for (const item of tracked) {
    if (now >= item.expiresAtMs) {
      try {
        await deleteDoc(doc(db, 'rooms', roomId, 'stories', item.id));
      } catch {
        // Keep only if it wasn't expired yet on server clock
        if (now < item.expiresAtMs + 60_000) {
          stillPending.push(item);
        }
      }
    } else {
      stillPending.push(item);
    }
  }
  writeTrackedStories(roomId, stillPending);
}

export async function purgeExpiredStoriesOnAppConnect(): Promise<void> {
  try {
    const raw = localStorage.getItem(TRACKED_ROOMS_STORAGE_KEY);
    if (!raw) return;
    const roomIds = JSON.parse(raw) as unknown;
    if (!Array.isArray(roomIds)) return;
    for (const id of roomIds) {
      if (typeof id === 'string' && VALIDATION.ID_PATTERN.test(id)) {
        await purgeExpiredStoriesInRoom(id);
      }
    }
  } catch {
    // Best-effort cleanup
  }
}

export async function saveMemberBubble(
  roomId: string,
  uid: string,
  input: {
    text: string;
    emoji: string;
    youtubeUrl: string;
  },
): Promise<void> {
  const trimmedText = input.text.trim();
  const charCount = Array.from(trimmedText).length;
  if (charCount > VALIDATION.BUBBLE_TEXT_MAX) {
    throw new Error('말풍선 글은 30자 이내로 입력해 주세요.');
  }

  const cleanEmoji = Array.from(input.emoji.trim()).slice(0, 3).join('');
  let youtubeVideoId = '';
  if (input.youtubeUrl.trim()) {
    const parsedId = extractYoutubeVideoId(input.youtubeUrl);
    if (!parsedId) {
      throw new Error('올바른 유튜브 링크를 입력해 주세요. (youtube.com 또는 youtu.be)');
    }
    youtubeVideoId = parsedId;
  }

  if (!trimmedText && !cleanEmoji && !youtubeVideoId) {
    throw new Error('글, 이모지 또는 유튜브 링크 중 하나 이상을 입력해 주세요.');
  }

  const bubbleRef = doc(db, 'rooms', roomId, 'bubbles', uid);
  try {
    const snap = await getDoc(bubbleRef);
    if (snap.exists()) {
      await updateDoc(bubbleRef, {
        text: trimmedText,
        emoji: cleanEmoji,
        youtubeVideoId,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(bubbleRef, {
        roomId,
        uid,
        text: trimmedText,
        emoji: cleanEmoji,
        youtubeVideoId,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${roomId}/bubbles/${uid}`);
  }
}

export async function deleteMemberBubble(roomId: string, uid: string): Promise<void> {
  const bubbleRef = doc(db, 'rooms', roomId, 'bubbles', uid);
  try {
    await deleteDoc(bubbleRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/bubbles/${uid}`);
  }
}

export async function getTodayFortuneRecord(
  uid: string,
  dateStr: string,
): Promise<DailyFortuneRecord | null> {
  const fortuneRef = doc(db, 'users', uid, 'fortunes', dateStr);
  try {
    const snap = await getDoc(fortuneRef);
    if (!snap.exists()) return null;
    const data = snap.data() as { date?: string; fortuneIndex?: number };
    if (typeof data.fortuneIndex === 'number') {
      return {
        date: data.date || dateStr,
        fortuneIndex: data.fortuneIndex,
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `users/${uid}/fortunes/${dateStr}`);
  }
}

export async function openOnceDailyFortune(
  uid: string,
  dateStr: string,
  totalFortunes: number,
): Promise<DailyFortuneRecord> {
  if (!VALIDATION.DATE_PATTERN.test(dateStr)) {
    throw new Error('올바른 날짜 형식이 아닙니다.');
  }
  const fortuneRef = doc(db, 'users', uid, 'fortunes', dateStr);
  const candidateIndex = Math.floor(Math.random() * Math.max(1, totalFortunes));

  try {
    return await runTransaction(db, async (tx) => {
      const existing = await tx.get(fortuneRef);
      if (existing.exists()) {
        const data = existing.data() as { date?: string; fortuneIndex?: number };
        if (typeof data.fortuneIndex === 'number') {
          return {
            date: data.date || dateStr,
            fortuneIndex: data.fortuneIndex,
          };
        }
      }
      tx.set(fortuneRef, {
        date: dateStr,
        fortuneIndex: candidateIndex,
        createdAt: serverTimestamp(),
      });
      return {
        date: dateStr,
        fortuneIndex: candidateIndex,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}/fortunes/${dateStr}`);
  }
}
