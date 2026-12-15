import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import multer from 'multer';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getHolidays as getCoreHolidays, hasYear as hasCoreYear } from '@hangukit/holidays-core';
import { getHolidayPreset } from '@hyunbinseo/holidays-kr';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const ROOMS_FILE = path.resolve(DATA_DIR, 'rooms.json');
const STORIES_FILE = path.resolve(DATA_DIR, 'stories.json');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const STORY_FILES_DIR = path.resolve(DATA_DIR, 'story-files');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });
fs.mkdirSync(STORY_FILES_DIR, { recursive: true });

// Load Firebase project config for ID token verification (no IAM required for verifyIdToken)
const firebaseConfigPath = path.resolve(ROOT_DIR, 'firebase-applet-config.json');
if (!fs.existsSync(firebaseConfigPath)) {
  throw new Error('Missing firebase-applet-config.json');
}
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
};

if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Firebase project is not provisioned yet.');
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface StoredRoomRecord {
  roomId: string;
  roomName: string;
  inviteCode: string;
  inviteCodeHash: string;
  joinKey: string;
  joinKeyHashBase64: string;
  ownerUid: string;
  memberUids: string[];
  createdAt: string;
}

interface RoomStore {
  rooms: Record<string, StoredRoomRecord>;
}

const FIXED_INVITE_CODE = '0116';
const DEFAULT_ROOM_NAME = '선장혜제나';
const FIXED_INVITE_CODE_HASH = crypto
  .createHash('sha256')
  .update(FIXED_INVITE_CODE, 'utf8')
  .digest('hex');

function loadStore(): RoomStore {
  if (!fs.existsSync(ROOMS_FILE)) {
    return { rooms: {} };
  }
  try {
    const raw = fs.readFileSync(ROOMS_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as RoomStore;
    const store = parsed && typeof parsed.rooms === 'object' ? parsed : { rooms: {} };
    let migrated = false;
    for (const room of Object.values(store.rooms)) {
      if (room.inviteCode !== FIXED_INVITE_CODE || room.inviteCodeHash !== FIXED_INVITE_CODE_HASH) {
        room.inviteCode = FIXED_INVITE_CODE;
        room.inviteCodeHash = FIXED_INVITE_CODE_HASH;
        migrated = true;
      }
      if (!room.roomName || room.roomName === '우리 달력' || room.roomName === '우리달력' || room.roomName === '공유 달력') {
        room.roomName = DEFAULT_ROOM_NAME;
        migrated = true;
      }
    }
    if (migrated) {
      saveStore(store);
    }
    return store;
  } catch {
    return { rooms: {} };
  }
}

function saveStore(store: RoomStore): void {
  const tmpPath = `${ROOMS_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, ROOMS_FILE);
}

const STORY_TTL_MS = 24 * 60 * 60 * 1000;
const EXPIRED_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;

interface TrackedStoryRecord {
  storyId: string;
  roomId: string;
  authorUid: string;
  createdAtMs: number;
  fileName?: string;
}

interface StoryStore {
  active: Record<string, TrackedStoryRecord>;
  expiredPendingDocDelete: Record<string, { storyId: string; roomId: string; expiredAtMs: number }>;
}

function loadStoryStore(): StoryStore {
  if (!fs.existsSync(STORIES_FILE)) {
    return { active: {}, expiredPendingDocDelete: {} };
  }
  try {
    const raw = fs.readFileSync(STORIES_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<StoryStore>;
    return {
      active: parsed.active && typeof parsed.active === 'object' ? parsed.active : {},
      expiredPendingDocDelete:
        parsed.expiredPendingDocDelete && typeof parsed.expiredPendingDocDelete === 'object'
          ? parsed.expiredPendingDocDelete
          : {},
    };
  } catch {
    return { active: {}, expiredPendingDocDelete: {} };
  }
}

function saveStoryStore(store: StoryStore): void {
  const tmpPath = `${STORIES_FILE}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), { encoding: 'utf-8', mode: 0o600 });
  fs.renameSync(tmpPath, STORIES_FILE);
}

function runScheduledStoryCleanup(): number {
  const now = Date.now();
  const store = loadStoryStore();
  let removedFilesOrRecords = 0;

  for (const [key, rec] of Object.entries(store.active)) {
    if (now - rec.createdAtMs >= STORY_TTL_MS) {
      if (rec.fileName && VALID_ID_RE.test(rec.roomId)) {
        const roomStoryDir = path.resolve(STORY_FILES_DIR, rec.roomId);
        const safeFilePath = path.resolve(roomStoryDir, path.basename(rec.fileName));
        if (safeFilePath.startsWith(roomStoryDir + path.sep) && fs.existsSync(safeFilePath)) {
          fs.unlinkSync(safeFilePath);
        }
      }
      store.expiredPendingDocDelete[key] = {
        storyId: rec.storyId,
        roomId: rec.roomId,
        expiredAtMs: now,
      };
      delete store.active[key];
      removedFilesOrRecords += 1;
    }
  }

  // Also sweep any stale story files on disk older than 24h
  if (fs.existsSync(STORY_FILES_DIR)) {
    for (const roomEntry of fs.readdirSync(STORY_FILES_DIR, { withFileTypes: true })) {
      if (!roomEntry.isDirectory() || !VALID_ID_RE.test(roomEntry.name)) continue;
      const roomDir = path.resolve(STORY_FILES_DIR, roomEntry.name);
      if (!roomDir.startsWith(STORY_FILES_DIR + path.sep)) continue;
      for (const fileEntry of fs.readdirSync(roomDir, { withFileTypes: true })) {
        if (!fileEntry.isFile()) continue;
        const filePath = path.resolve(roomDir, fileEntry.name);
        if (!filePath.startsWith(roomDir + path.sep)) continue;
        const stat = fs.statSync(filePath);
        if (now - stat.mtimeMs >= STORY_TTL_MS) {
          fs.unlinkSync(filePath);
          removedFilesOrRecords += 1;
        }
      }
    }
  }

  // Prune very old pending deletion markers (> 7 days)
  for (const [key, pending] of Object.entries(store.expiredPendingDocDelete)) {
    if (now - pending.expiredAtMs >= EXPIRED_RETENTION_MS) {
      delete store.expiredPendingDocDelete[key];
    }
  }

  if (removedFilesOrRecords > 0 || fs.existsSync(STORIES_FILE)) {
    saveStoryStore(store);
  }
  return removedFilesOrRecords;
}

function generateInviteCode(): string {
  return FIXED_INVITE_CODE;
}

function normalizeInviteCode(input: string): string {
  return input.replace(/[\s-]+/g, '').toUpperCase();
}

function hashSha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function hashSha256Base64(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('base64');
}

function safeEqualHex(aHex: string, bHex: string): boolean {
  const aBuf = Buffer.from(aHex, 'hex');
  const bBuf = Buffer.from(bHex, 'hex');
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_FILE_ID_RE = /^[a-zA-Z0-9_-]{8,64}\.(png|jpg|webp)$/;

// In-memory brute-force rate limiter for invite code verification
const verifyAttempts = new Map<string, number[]>();
const RATE_WINDOW_MS = 5 * 60 * 1000;
const RATE_MAX_FAILS = 12;

function isRateLimited(key: string): boolean {
  const now = Date.now();
  const timestamps = (verifyAttempts.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  verifyAttempts.set(key, timestamps);
  return timestamps.length >= RATE_MAX_FAILS;
}

function recordFailedAttempt(key: string): void {
  const now = Date.now();
  const timestamps = (verifyAttempts.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  timestamps.push(now);
  verifyAttempts.set(key, timestamps);
}

interface AuthedRequest extends Request {
  authUid?: string;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: '로그인이 필요합니다.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: '인증 토큰이 비어 있습니다.' });
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.uid || decoded.email_verified !== true) {
      res.status(403).json({ error: '이메일 인증이 완료된 Google 계정만 사용할 수 있습니다.' });
      return;
    }
    req.authUid = decoded.uid;
    next();
  } catch {
    res.status(401).json({ error: '인증 정보가 만료되었거나 유효하지 않습니다.' });
  }
}

// Image magic byte inspection
function detectImageExt(buf: Buffer): { ext: 'png' | 'jpg' | 'webp'; mime: string } | null {
  if (buf.length < 12) return null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png' };
  }
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // WebP: RIFF .... WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB max
    files: 1,
  },
});

export interface PublicHolidayItem {
  date: string;
  name: string;
  isSubstitute: boolean;
  kind: 'legal' | 'substitute' | 'temporary' | 'election';
}

const holidayCache = new Map<number, PublicHolidayItem[]>();

async function fetchPublicPortalHolidays(year: number): Promise<PublicHolidayItem[] | null> {
  const serviceKey = process.env.DATA_GO_KR_API_KEY?.trim();
  if (!serviceKey) return null;

  try {
    const url = new URL(
      'https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo',
    );
    url.searchParams.set('serviceKey', serviceKey);
    url.searchParams.set('solYear', String(year));
    url.searchParams.set('numOfRows', '100');
    url.searchParams.set('_type', 'json');

    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(5000) });
    if (!response.ok) return null;
    const json = (await response.json()) as {
      response?: {
        body?: {
          items?: {
            item?:
              | Array<{ locdate: number | string; dateName: string; isHoliday: string }>
              | { locdate: number | string; dateName: string; isHoliday: string };
          };
        };
      };
    };

    const rawItem = json.response?.body?.items?.item;
    if (!rawItem) return null;
    const list = Array.isArray(rawItem) ? rawItem : [rawItem];
    const items: PublicHolidayItem[] = [];
    for (const entry of list) {
      if (entry.isHoliday !== 'Y') continue;
      const loc = String(entry.locdate);
      if (!/^\d{8}$/.test(loc)) continue;
      const date = `${loc.slice(0, 4)}-${loc.slice(4, 6)}-${loc.slice(6, 8)}`;
      const name = String(entry.dateName || '').trim();
      const isSubstitute = name.includes('대체공휴일');
      items.push({
        date,
        name,
        isSubstitute,
        kind: isSubstitute ? 'substitute' : 'legal',
      });
    }
    return items.length > 0 ? items : null;
  } catch {
    return null;
  }
}

async function getKoreanHolidaysForYear(year: number): Promise<PublicHolidayItem[]> {
  const cached = holidayCache.get(year);
  if (cached) return cached;

  // 1) Optional Public Data Portal Special Days API if key is configured
  const portalItems = await fetchPublicPortalHolidays(year);
  if (portalItems) {
    holidayCache.set(year, portalItems);
    return portalItems;
  }

  // 2) Authoritative verified packages: @hangukit/holidays-core (2021-2026) & @hyunbinseo/holidays-kr (up to 2027+)
  const items: PublicHolidayItem[] = [];
  if (hasCoreYear(year)) {
    const coreList = getCoreHolidays(year);
    for (const h of coreList) {
      items.push({
        date: h.date,
        name: h.name,
        isSubstitute: h.kind === 'substitute' || h.name.includes('대체공휴일'),
        kind: h.kind,
      });
    }
  } else {
    try {
      const preset = await getHolidayPreset(String(year));
      for (const [date, names] of Object.entries(preset)) {
        for (const rawName of names) {
          const isSubstitute = rawName.includes('대체공휴일');
          items.push({
            date,
            name: rawName,
            isSubstitute,
            kind: isSubstitute ? 'substitute' : 'legal',
          });
        }
      }
    } catch {
      // Year outside preset range
    }
  }

  // Also merge any missing entries from @hyunbinseo/holidays-kr (e.g. 2026 updates) if covered
  if (hasCoreYear(year)) {
    try {
      const preset = await getHolidayPreset(String(year));
      const existingKeys = new Set(items.map((item) => `${item.date}:${item.name}`));
      const existingDates = new Set(items.map((item) => item.date));
      for (const [date, names] of Object.entries(preset)) {
        if (!existingDates.has(date)) {
          for (const rawName of names) {
            const key = `${date}:${rawName}`;
            if (!existingKeys.has(key)) {
              const isSubstitute = rawName.includes('대체공휴일');
              items.push({
                date,
                name: rawName,
                isSubstitute,
                kind: isSubstitute ? 'substitute' : 'legal',
              });
            }
          }
        }
      }
    } catch {
      // Ignore if year is outside preset
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date));
  holidayCache.set(year, items);
  return items;
}

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Seoul' });
  });

  // 1. Korean Public Holidays API (Year / Month)
  app.get('/api/holidays', async (req, res) => {
    const yearParam = Number(req.query.year);
    const monthParam = req.query.month ? Number(req.query.month) : null;

    if (!Number.isInteger(yearParam) || yearParam < 2020 || yearParam > 2035) {
      res.status(400).json({ error: '지원하지 않는 연도입니다. (2020~2035)' });
      return;
    }

    const holidays = await getKoreanHolidaysForYear(yearParam);
    const filtered =
      monthParam && Number.isInteger(monthParam) && monthParam >= 1 && monthParam <= 12
        ? holidays.filter((h) => Number(h.date.slice(5, 7)) === monthParam)
        : holidays;

    res.json({ year: yearParam, holidays: filtered });
  });

  // 2. Create Room & Generate Unguessable Server-Only Invite Code
  app.post('/api/rooms/create', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (!rawName || rawName.length > 40) {
      res.status(400).json({ error: '방 이름은 1~40자 이내로 입력해 주세요.' });
      return;
    }

    const roomId = `rm_${crypto.randomBytes(12).toString('hex')}`;
    const inviteCode = generateInviteCode();
    const normalized = normalizeInviteCode(inviteCode);
    const inviteCodeHash = hashSha256Hex(normalized);
    const joinKey = crypto.randomBytes(32).toString('hex');
    const joinKeyHashBase64 = hashSha256Base64(joinKey);

    const store = loadStore();
    store.rooms[roomId] = {
      roomId,
      roomName: rawName,
      inviteCode,
      inviteCodeHash,
      joinKey,
      joinKeyHashBase64,
      ownerUid: uid,
      memberUids: [uid],
      createdAt: new Date().toISOString(),
    };
    saveStore(store);

    res.status(201).json({
      roomId,
      roomName: rawName,
      inviteCode,
      joinKey,
      joinKeyHashBase64,
    });
  });

  // 3. Server-Only Invite Code Verification (Code list is never exposed to clients)
  app.post('/api/rooms/verify-invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const clientKey = `${uid}:${req.ip || 'unknown'}`;
    if (isRateLimited(clientKey)) {
      res.status(429).json({ error: '초대 코드 입력 시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.' });
      return;
    }

    const rawCode = typeof req.body?.code === 'string' ? req.body.code : '';
    const normalized = normalizeInviteCode(rawCode);
    if (normalized.length < 4 || normalized.length > 24 || !/^[A-Z0-9]+$/.test(normalized)) {
      recordFailedAttempt(clientKey);
      res.status(400).json({ error: '초대 코드 형식이 올바르지 않습니다.' });
      return;
    }

    const inputHash = hashSha256Hex(normalized);
    const store = loadStore();
    const sortedRooms = Object.values(store.rooms).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
    let matchedRoom: StoredRoomRecord | null = null;
    for (const room of sortedRooms) {
      if (safeEqualHex(room.inviteCodeHash, inputHash)) {
        matchedRoom = room;
        break;
      }
    }

    if (!matchedRoom && sortedRooms.length === 0 && safeEqualHex(FIXED_INVITE_CODE_HASH, inputHash)) {
      const roomId = `rm_${crypto.randomBytes(12).toString('hex')}`;
      const joinKey = crypto.randomBytes(32).toString('hex');
      const joinKeyHashBase64 = hashSha256Base64(joinKey);
      const createdRoom: StoredRoomRecord = {
        roomId,
        roomName: DEFAULT_ROOM_NAME,
        inviteCode: FIXED_INVITE_CODE,
        inviteCodeHash: FIXED_INVITE_CODE_HASH,
        joinKey,
        joinKeyHashBase64,
        ownerUid: uid,
        memberUids: [uid],
        createdAt: new Date().toISOString(),
      };
      store.rooms[roomId] = createdRoom;
      saveStore(store);

      res.json({
        roomId: createdRoom.roomId,
        roomName: createdRoom.roomName,
        joinKey: createdRoom.joinKey,
        joinKeyHashBase64: createdRoom.joinKeyHashBase64,
        bootstrapRoom: true,
      });
      return;
    }

    if (!matchedRoom) {
      recordFailedAttempt(clientKey);
      res.status(404).json({ error: '유효하지 않은 초대 코드입니다. 코드를 다시 확인해 주세요.' });
      return;
    }

    if (!matchedRoom.memberUids.includes(uid)) {
      matchedRoom.memberUids.push(uid);
      saveStore(store);
    }

    res.json({
      roomId: matchedRoom.roomId,
      roomName: matchedRoom.roomName,
      joinKey: matchedRoom.joinKey,
    });
  });

  // 4. Member-Only Invite Code Retrieval (for sharing invite link ?code=XXXX)
  app.get('/api/rooms/:roomId/invite', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const roomId = String(req.params.roomId || '');
    if (!VALID_ID_RE.test(roomId)) {
      res.status(400).json({ error: '올바르지 않은 방 ID입니다.' });
      return;
    }

    const store = loadStore();
    const room = store.rooms[roomId];
    if (!room || !room.memberUids.includes(uid)) {
      res.status(403).json({ error: '이 방의 멤버만 초대 코드를 확인할 수 있습니다.' });
      return;
    }

    res.json({
      roomId: room.roomId,
      roomName: room.roomName,
      inviteCode: room.inviteCode,
    });
  });

  // 5. Member-Only Profile Image Upload
  app.post(
    '/api/rooms/:roomId/upload',
    requireAuth,
    (req: AuthedRequest, res: Response, next: NextFunction) => {
      upload.single('file')(req, res, (err: unknown) => {
        if (err) {
          res.status(400).json({ error: '이미지는 2MB 이하의 PNG, JPG, WebP 파일만 업로드할 수 있습니다.' });
          return;
        }
        next();
      });
    },
    (req: AuthedRequest, res: Response) => {
      const uid = req.authUid!;
      const roomId = String(req.params.roomId || '');
      if (!VALID_ID_RE.test(roomId)) {
        res.status(400).json({ error: '올바르지 않은 방 ID입니다.' });
        return;
      }

      const store = loadStore();
      const room = store.rooms[roomId];
      if (!room || !room.memberUids.includes(uid)) {
        res.status(403).json({ error: '이 방의 멤버만 파일을 업로드할 수 있습니다.' });
        return;
      }

      const file = req.file;
      if (!file || !file.buffer) {
        res.status(400).json({ error: '업로드할 이미지 파일이 없습니다.' });
        return;
      }

      const detected = detectImageExt(file.buffer);
      if (!detected) {
        res.status(400).json({ error: 'PNG, JPG, WebP 형식의 이미지 파일만 허용됩니다.' });
        return;
      }

      const roomUploadDir = path.resolve(UPLOADS_DIR, roomId);
      if (!roomUploadDir.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: '잘못된 경로입니다.' });
        return;
      }
      fs.mkdirSync(roomUploadDir, { recursive: true });

      const fileId = `${crypto.randomUUID()}.${detected.ext}`;
      const targetPath = path.resolve(roomUploadDir, fileId);
      if (!targetPath.startsWith(roomUploadDir + path.sep)) {
        res.status(400).json({ error: '잘못된 파일 경로입니다.' });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);
      res.status(201).json({ fileId });
    },
  );

  // 6. Member-Only Profile Image Download
  app.get('/api/rooms/:roomId/files/:fileId', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const roomId = String(req.params.roomId || '');
    const fileId = String(req.params.fileId || '');

    if (!VALID_ID_RE.test(roomId) || !VALID_FILE_ID_RE.test(fileId)) {
      res.status(400).json({ error: '잘못된 파일 요청입니다.' });
      return;
    }

    const store = loadStore();
    const room = store.rooms[roomId];
    if (!room || !room.memberUids.includes(uid)) {
      res.status(403).json({ error: '이 방의 멤버만 파일에 접근할 수 있습니다.' });
      return;
    }

    const roomUploadDir = path.resolve(UPLOADS_DIR, roomId);
    const targetPath = path.resolve(roomUploadDir, fileId);
    if (!targetPath.startsWith(roomUploadDir + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: '파일을 찾을 수 없습니다.' });
      return;
    }

    const ext = path.extname(fileId).toLowerCase();
    const mime =
      ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
    res.setHeader('Content-Type', mime);
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    fs.createReadStream(targetPath).pipe(res);
  });

  // 7. Register uploaded story for 24h server-side expiration & scheduled cleanup
  app.post(
    '/api/rooms/:roomId/stories/register',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.authUid!;
      const roomId = String(req.params.roomId || '');
      const storyId = typeof req.body?.storyId === 'string' ? req.body.storyId.trim() : '';

      if (!VALID_ID_RE.test(roomId) || !VALID_ID_RE.test(storyId)) {
        res.status(400).json({ error: '올바르지 않은 스토리 정보입니다.' });
        return;
      }

      const roomStore = loadStore();
      const room = roomStore.rooms[roomId];
      if (!room || !room.memberUids.includes(uid)) {
        res.status(403).json({ error: '이 방의 멤버만 스토리를 등록할 수 있습니다.' });
        return;
      }

      const storyStore = loadStoryStore();
      const key = `${roomId}:${storyId}`;
      storyStore.active[key] = {
        storyId,
        roomId,
        authorUid: uid,
        createdAtMs: Date.now(),
      };
      saveStoryStore(storyStore);
      res.status(201).json({ ok: true });
    },
  );

  // 8. On-Connect Story Expiration Cleanup (runs immediately when someone connects)
  app.post(
    '/api/rooms/:roomId/stories/cleanup',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.authUid!;
      const roomId = String(req.params.roomId || '');
      if (!VALID_ID_RE.test(roomId)) {
        res.status(400).json({ error: '올바르지 않은 방 ID입니다.' });
        return;
      }

      const roomStore = loadStore();
      const room = roomStore.rooms[roomId];
      if (!room || !room.memberUids.includes(uid)) {
        res.status(403).json({ error: '이 방의 멤버만 접근할 수 있습니다.' });
        return;
      }

      runScheduledStoryCleanup();
      const storyStore = loadStoryStore();
      const expiredStoryIds = Object.values(storyStore.expiredPendingDocDelete)
        .filter((item) => item.roomId === roomId)
        .map((item) => item.storyId);

      res.json({ expiredStoryIds });
    },
  );

  // 9. Acknowledge Firestore expired story document deletion
  app.post(
    '/api/rooms/:roomId/stories/:storyId/ack-deleted',
    requireAuth,
    (req: AuthedRequest, res: Response) => {
      const uid = req.authUid!;
      const roomId = String(req.params.roomId || '');
      const storyId = String(req.params.storyId || '');
      if (!VALID_ID_RE.test(roomId) || !VALID_ID_RE.test(storyId)) {
        res.status(400).json({ error: '잘못된 요청입니다.' });
        return;
      }

      const roomStore = loadStore();
      const room = roomStore.rooms[roomId];
      if (!room || !room.memberUids.includes(uid)) {
        res.status(403).json({ error: '접근 권한이 없습니다.' });
        return;
      }

      const storyStore = loadStoryStore();
      const key = `${roomId}:${storyId}`;
      if (storyStore.expiredPendingDocDelete[key]) {
        delete storyStore.expiredPendingDocDelete[key];
        saveStoryStore(storyStore);
      }
      if (storyStore.active[key]) {
        delete storyStore.active[key];
        saveStoryStore(storyStore);
      }
      res.json({ ok: true });
    },
  );

  // 10. Global on-connect cleanup trigger when any user opens the app
  app.post('/api/stories/cleanup', requireAuth, (req: AuthedRequest, res: Response) => {
    const uid = req.authUid!;
    const cleanedCount = runScheduledStoryCleanup();
    const roomStore = loadStore();
    const storyStore = loadStoryStore();
    const expiredByRoom: Record<string, string[]> = {};

    for (const pending of Object.values(storyStore.expiredPendingDocDelete)) {
      const room = roomStore.rooms[pending.roomId];
      if (room && room.memberUids.includes(uid)) {
        if (!expiredByRoom[pending.roomId]) {
          expiredByRoom[pending.roomId] = [];
        }
        expiredByRoom[pending.roomId].push(pending.storyId);
      }
    }

    res.json({ cleanedCount, expiredByRoom });
  });

  // Run initial story cleanup at startup and schedule every 10 minutes
  runScheduledStoryCleanup();
  const cleanupTimer = setInterval(() => {
    try {
      runScheduledStoryCleanup();
    } catch (err) {
      console.error('Scheduled story cleanup error:', err);
    }
  }, 10 * 60 * 1000);
  cleanupTimer.unref();

  // Frontend middleware / static serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
