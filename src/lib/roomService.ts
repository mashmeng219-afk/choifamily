import type { User } from 'firebase/auth';
import {
  Bytes,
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
  apiAckDeletedStory,
  apiCleanupRoomStories,
  apiCreateRoom,
  apiGlobalCleanupStories,
  apiRegisterStory,
  apiVerifyInvite,
} from './api';
import {
  findSimilarUsedColor,
  hexToColorClaimId,
  normalizeHex,
  type UsedColorEntry,
} from './colorUtils';
import { VALIDATION, type ReactionEmojiKey } from './constants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { DailyFortuneRecord } from './types';
import { extractYoutubeVideoId } from './youtube';

function sanitizeStr(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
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
  const cleanName = sanitizeStr(rawRoomName, VALIDATION.ROOM_NAME_MAX);
  if (!cleanName) {
    throw new Error('방 이름을 입력해 주세요.');
  }

  const created = await apiCreateRoom(cleanName);
  const { roomId, roomName, inviteCode, joinKey, joinKeyHashBase64 } = created;

  const batch = writeBatch(db);
  const roomRef = doc(db, 'rooms', roomId);
  const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
  const joinedRef = doc(db, 'users', user.uid, 'joinedRooms', roomId);

  batch.set(roomRef, {
    name: roomName,
    ownerId: user.uid,
    joinKeyHash: Bytes.fromBase64String(joinKeyHashBase64),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(memberRef, {
    uid: user.uid,
    roomId,
    joinKey,
    role: 'owner',
    nickname: '',
    avatarFileId: '',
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
    roomName,
    joinedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
  }

  return { roomId, inviteCode };
}

export async function verifyInviteAndJoinRoom(user: User, rawCode: string): Promise<string> {
  const verified = await apiVerifyInvite(rawCode);
  const { roomId, roomName, joinKey, joinKeyHashBase64, bootstrapRoom } = verified;

  const roomRef = doc(db, 'rooms', roomId);
  const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
  const joinedRef = doc(db, 'users', user.uid, 'joinedRooms', roomId);

  if (bootstrapRoom && joinKeyHashBase64) {
    const batch = writeBatch(db);
    batch.set(roomRef, {
      name: roomName,
      ownerId: user.uid,
      joinKeyHash: Bytes.fromBase64String(joinKeyHashBase64),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(memberRef, {
      uid: user.uid,
      roomId,
      joinKey,
      role: 'owner',
      nickname: '',
      avatarFileId: '',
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
      roomName,
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
    }
    return roomId;
  }

  let alreadyMember = false;
  try {
    const existingMember = await getDoc(memberRef);
    alreadyMember = existingMember.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${roomId}/members/${user.uid}`);
  }

  if (!alreadyMember) {
    const batch = writeBatch(db);
    batch.set(memberRef, {
      uid: user.uid,
      roomId,
      joinKey,
      role: 'member',
      nickname: '',
      avatarFileId: '',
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
      roomName,
      joinedAt: serverTimestamp(),
    });
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}/members/${user.uid}`);
    }
  } else {
    try {
      await setDoc(joinedRef, {
        roomId,
        roomName,
        joinedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}/joinedRooms/${roomId}`);
    }
  }

  return roomId;
}

export async function saveProfileWithColorTransaction(
  roomId: string,
  uid: string,
  input: {
    nickname: string;
    avatarFileId: string;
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

  // Register on server for 24h scheduled cleanup
  await apiRegisterStory(roomId, storyRef.id).catch(() => undefined);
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
    await apiAckDeletedStory(roomId, storyId).catch(() => undefined);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}/stories/${storyId}`);
  }
}

export async function purgeExpiredStoriesInRoom(roomId: string): Promise<void> {
  try {
    const expiredIds = await apiCleanupRoomStories(roomId);
    for (const storyId of expiredIds) {
      try {
        await deleteDoc(doc(db, 'rooms', roomId, 'stories', storyId));
        await apiAckDeletedStory(roomId, storyId).catch(() => undefined);
      } catch {
        // Ignore if already deleted or not expired on server clock yet
      }
    }
  } catch {
    // Best-effort cleanup trigger
  }
}

export async function purgeExpiredStoriesOnAppConnect(): Promise<void> {
  try {
    const byRoom = await apiGlobalCleanupStories();
    for (const [roomId, storyIds] of Object.entries(byRoom)) {
      for (const storyId of storyIds) {
        try {
          await deleteDoc(doc(db, 'rooms', roomId, 'stories', storyId));
          await apiAckDeletedStory(roomId, storyId).catch(() => undefined);
        } catch {
          // Ignore if already deleted
        }
      }
    }
  } catch {
    // Best-effort global cleanup trigger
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


