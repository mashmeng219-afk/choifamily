import { auth } from './firebase';
import type { KoreanHoliday } from './types';

async function getAuthHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('로그인이 필요합니다.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function apiCreateRoom(name: string): Promise<{
  roomId: string;
  roomName: string;
  inviteCode: string;
  joinKey: string;
  joinKeyHashBase64: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/rooms/create', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ name }),
  });
  const data = (await res.json()) as {
    error?: string;
    roomId: string;
    roomName: string;
    inviteCode: string;
    joinKey: string;
    joinKeyHashBase64: string;
  };
  if (!res.ok) {
    throw new Error(data.error || '방 생성에 실패했습니다.');
  }
  return data;
}

export async function apiVerifyInvite(code: string): Promise<{
  roomId: string;
  roomName: string;
  joinKey: string;
  joinKeyHashBase64?: string;
  bootstrapRoom?: boolean;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/rooms/verify-invite', {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ code }),
  });
  const data = (await res.json()) as {
    error?: string;
    roomId: string;
    roomName: string;
    joinKey: string;
    joinKeyHashBase64?: string;
    bootstrapRoom?: boolean;
  };
  if (!res.ok) {
    throw new Error(data.error || '초대 코드 확인에 실패했습니다.');
  }
  return data;
}

export async function apiGetRoomInvite(roomId: string): Promise<{
  roomId: string;
  roomName: string;
  inviteCode: string;
}> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/invite`, {
    method: 'GET',
    headers,
  });
  const data = (await res.json()) as {
    error?: string;
    roomId: string;
    roomName: string;
    inviteCode: string;
  };
  if (!res.ok) {
    throw new Error(data.error || '초대 코드를 불러오지 못했습니다.');
  }
  return data;
}

export async function apiUploadAvatar(roomId: string, file: File): Promise<string> {
  const headers = await getAuthHeaders();
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  const data = (await res.json()) as { error?: string; fileId: string };
  if (!res.ok) {
    throw new Error(data.error || '프로필 이미지 업로드에 실패했습니다.');
  }
  return data.fileId;
}

export async function apiFetchAvatarObjectUrl(roomId: string, fileId: string): Promise<string> {
  const headers = await getAuthHeaders();
  const res = await fetch(
    `/api/rooms/${encodeURIComponent(roomId)}/files/${encodeURIComponent(fileId)}`,
    {
      method: 'GET',
      headers,
    },
  );
  if (!res.ok) {
    throw new Error('이미지를 불러올 수 없습니다.');
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

const clientHolidayCache = new Map<number, KoreanHoliday[]>();

export async function apiFetchHolidaysForYear(year: number): Promise<KoreanHoliday[]> {
  const cached = clientHolidayCache.get(year);
  if (cached) return cached;

  const res = await fetch(`/api/holidays?year=${encodeURIComponent(String(year))}`);
  if (!res.ok) {
    return [];
  }
  const data = (await res.json()) as { holidays?: KoreanHoliday[] };
  const list = data.holidays ?? [];
  clientHolidayCache.set(year, list);
  return list;
}

export async function apiRegisterStory(roomId: string, storyId: string): Promise<void> {
  const headers = await getAuthHeaders();
  await fetch(`/api/rooms/${encodeURIComponent(roomId)}/stories/register`, {
    method: 'POST',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ storyId }),
  });
}

export async function apiCleanupRoomStories(roomId: string): Promise<string[]> {
  const headers = await getAuthHeaders();
  const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/stories/cleanup`, {
    method: 'POST',
    headers,
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { expiredStoryIds?: string[] };
  return data.expiredStoryIds ?? [];
}

export async function apiAckDeletedStory(roomId: string, storyId: string): Promise<void> {
  const headers = await getAuthHeaders();
  await fetch(
    `/api/rooms/${encodeURIComponent(roomId)}/stories/${encodeURIComponent(storyId)}/ack-deleted`,
    {
      method: 'POST',
      headers,
    },
  );
}

export async function apiGlobalCleanupStories(): Promise<Record<string, string[]>> {
  const headers = await getAuthHeaders();
  const res = await fetch('/api/stories/cleanup', {
    method: 'POST',
    headers,
  });
  if (!res.ok) return {};
  const data = (await res.json()) as { expiredByRoom?: Record<string, string[]> };
  return data.expiredByRoom ?? {};
}

