import { useEffect, useMemo, useState } from 'react';
import { type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { AnimatePresence } from 'motion/react';
import {
  ArrowLeft,
  Cake,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Play,
  Plus,
  Share2,
  SlidersHorizontal,
  StickyNote,
  X,
  Youtube,
} from 'lucide-react';
import { apiFetchHolidaysForYear } from '../lib/api';
import { REACTION_EMOJIS } from '../lib/constants';
import { getKstNowParts, getKstTodayStr, getMonthGrid, getMonthRangeBounds } from '../lib/dateKst';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { purgeExpiredStoriesInRoom } from '../lib/roomService';
import type {
  CalendarEvent,
  DayMemo,
  DayReaction,
  KoreanHoliday,
  MemberBubble,
  MemberStory,
  RoomDoc,
  RoomMember,
  StoryView,
} from '../lib/types';
import { DateDetailModal } from './DateDetailModal';
import { InviteModal } from './InviteModal';
import { MemberAvatar, type StoryRingStatus } from './MemberAvatar';
import { PollackFortuneModal } from './PollackFortuneModal';
import { ProfileSetupModal } from './ProfileSetupModal';
import { SaekdongStrip } from './SaekdongStrip';
import { SpeechBubbleModal } from './SpeechBubbleModal';
import { StoryUploadModal } from './StoryUploadModal';
import { StoryViewerModal, type StoryAuthorGroup } from './StoryViewerModal';
import { YoutubePlayerModal } from './YoutubePlayerModal';

interface CalendarWorkspaceProps {
  user: User;
  roomId: string;
  initialInviteCode?: string | null;
  onBackToEntry: () => void;
}

const WEEKDAY_HEADERS = ['일', '월', '화', '수', '목', '금', '토'] as const;
const STORY_TTL_MS = 24 * 60 * 60 * 1000;

export function CalendarWorkspace({
  user,
  roomId,
  initialInviteCode = null,
  onBackToEntry,
}: CalendarWorkspaceProps) {
  const kstNow = useMemo(() => getKstNowParts(), []);
  const kstTodayStr = useMemo(() => getKstTodayStr(), []);

  const [viewYear, setViewYear] = useState(kstNow.year);
  const [viewMonth, setViewMonth] = useState(kstNow.month);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [storyQueryEpoch, setStoryQueryEpoch] = useState(0);

  const [roomDoc, setRoomDoc] = useState<RoomDoc | null>(null);
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [memos, setMemos] = useState<DayMemo[]>([]);
  const [reactions, setReactions] = useState<DayReaction[]>([]);
  const [stories, setStories] = useState<MemberStory[]>([]);
  const [storyViews, setStoryViews] = useState<StoryView[]>([]);
  const [bubbles, setBubbles] = useState<MemberBubble[]>([]);
  const [holidaysByDate, setHolidaysByDate] = useState<Map<string, KoreanHoliday[]>>(new Map());

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showStoryUploadModal, setShowStoryUploadModal] = useState(false);
  const [storyViewerStartUid, setStoryViewerStartUid] = useState<string | null>(null);
  const [showBubbleModal, setShowBubbleModal] = useState(false);
  const [showFortuneModal, setShowFortuneModal] = useState(false);
  const [inspectedMember, setInspectedMember] = useState<RoomMember | null>(null);
  const [inspectedBubble, setInspectedBubble] = useState<{
    member: RoomMember;
    bubble: MemberBubble;
  } | null>(null);
  const [activeYoutube, setActiveYoutube] = useState<{
    authorNickname: string;
    bubbleText: string;
    bubbleEmoji: string;
    videoId: string;
  } | null>(null);

  const cells = useMemo(() => getMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);
  const { startDate, endDate } = useMemo(() => getMonthRangeBounds(cells), [cells]);

  // Periodically update nowMs so 24h expired stories hide from UI immediately, and trigger cleanup
  useEffect(() => {
    const uiTimer = setInterval(() => setNowMs(Date.now()), 30 * 1000);
    const queryTimer = setInterval(() => {
      setStoryQueryEpoch((e) => e + 1);
      if (roomId) {
        void purgeExpiredStoriesInRoom(roomId);
      }
    }, 15 * 60 * 1000);
    return () => {
      clearInterval(uiTimer);
      clearInterval(queryTimer);
    };
  }, [roomId]);

  // Purge expired stories on room connect
  useEffect(() => {
    if (!user.uid || !roomId) return;
    void purgeExpiredStoriesInRoom(roomId);
  }, [user.uid, roomId]);

  // 1. Subscribe to Room Doc, Members, StoryViews, Bubbles
  useEffect(() => {
    if (!user.uid || !roomId) return;

    const roomPath = `rooms/${roomId}`;
    const unsubRoom = onSnapshot(
      doc(db, 'rooms', roomId),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as { name: string; ownerId: string };
          const legacyNames = ['우리 달력', '우리달력', '공유 달력'];
          if (legacyNames.includes(data.name)) {
            if (data.ownerId === user.uid) {
              void updateDoc(doc(db, 'rooms', roomId), {
                name: '선장혜제나',
                updatedAt: serverTimestamp(),
              }).catch(() => undefined);
            }
            void updateDoc(doc(db, 'users', user.uid, 'joinedRooms', roomId), {
              roomName: '선장혜제나',
              joinedAt: serverTimestamp(),
            }).catch(() => undefined);
          }
          setRoomDoc({ id: snap.id, name: data.name, ownerId: data.ownerId });
        }
      },
      (error) => handleFirestoreError(error, OperationType.GET, roomPath),
    );

    const membersPath = `rooms/${roomId}/members`;
    const unsubMembers = onSnapshot(
      query(collection(db, 'rooms', roomId, 'members'), limit(30)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as RoomMember);
        list.sort((a, b) => {
          if (a.uid === user.uid) return -1;
          if (b.uid === user.uid) return 1;
          return (a.nickname || '').localeCompare(b.nickname || '', 'ko');
        });
        setMembers(list);
        setMembersLoaded(true);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, membersPath),
    );

    const viewsPath = `rooms/${roomId}/storyViews`;
    const unsubViews = onSnapshot(
      query(collection(db, 'rooms', roomId, 'storyViews'), limit(300)),
      (snap) => {
        setStoryViews(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<StoryView, 'id'>),
          })),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, viewsPath),
    );

    const bubblesPath = `rooms/${roomId}/bubbles`;
    const unsubBubbles = onSnapshot(
      query(collection(db, 'rooms', roomId, 'bubbles'), limit(30)),
      (snap) => {
        setBubbles(
          snap.docs.map((d) => {
            const raw = d.data() as {
              uid: string;
              roomId: string;
              text: string;
              emoji: string;
              youtubeVideoId: string;
              updatedAt?: Timestamp | null;
            };
            return {
              uid: raw.uid || d.id,
              roomId: raw.roomId,
              text: raw.text || '',
              emoji: raw.emoji || '',
              youtubeVideoId: raw.youtubeVideoId || '',
              updatedAtMs: raw.updatedAt ? raw.updatedAt.toMillis() : Date.now(),
            };
          }),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, bubblesPath),
    );

    return () => {
      unsubRoom();
      unsubMembers();
      unsubViews();
      unsubBubbles();
    };
  }, [user.uid, roomId]);

  // 2. Subscribe to Active (<24h) Stories
  useEffect(() => {
    if (!user.uid || !roomId) return;

    const storiesPath = `rooms/${roomId}/stories`;
    const safeCutoff = Timestamp.fromMillis(Date.now() - (STORY_TTL_MS - 15000));
    const q = query(
      collection(db, 'rooms', roomId, 'stories'),
      where('createdAt', '>', safeCutoff),
      orderBy('createdAt', 'asc'),
      limit(100),
    );

    const unsubStories = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => {
          const raw = d.data() as {
            roomId: string;
            authorId: string;
            authorNickname: string;
            authorColorHex: string;
            imageDataUrl: string;
            createdAt?: Timestamp | null;
          };
          return {
            id: d.id,
            roomId: raw.roomId,
            authorId: raw.authorId,
            authorNickname: raw.authorNickname,
            authorColorHex: raw.authorColorHex,
            imageDataUrl: raw.imageDataUrl,
            createdAtMs: raw.createdAt ? raw.createdAt.toMillis() : Date.now(),
          };
        });
        setStories(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, storiesPath),
    );

    return unsubStories;
  }, [user.uid, roomId, storyQueryEpoch]);

  // 3. Subscribe to visible month Events, Memos, Reactions
  useEffect(() => {
    if (!user.uid || !roomId || !startDate || !endDate) return;

    const eventsPath = `rooms/${roomId}/events`;
    const unsubEvents = onSnapshot(
      query(
        collection(db, 'rooms', roomId, 'events'),
        where('date', '>=', startDate),
        where('date', '<=', endDate),
        limit(250),
      ),
      (snap) => {
        setEvents(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<CalendarEvent, 'id'>),
          })),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, eventsPath),
    );

    const memosPath = `rooms/${roomId}/memos`;
    const unsubMemos = onSnapshot(
      query(
        collection(db, 'rooms', roomId, 'memos'),
        where('date', '>=', startDate),
        where('date', '<=', endDate),
        limit(250),
      ),
      (snap) => {
        setMemos(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DayMemo, 'id'>),
          })),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, memosPath),
    );

    const reactionsPath = `rooms/${roomId}/reactions`;
    const unsubReactions = onSnapshot(
      query(
        collection(db, 'rooms', roomId, 'reactions'),
        where('date', '>=', startDate),
        where('date', '<=', endDate),
        limit(400),
      ),
      (snap) => {
        setReactions(
          snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DayReaction, 'id'>),
          })),
        );
      },
      (error) => handleFirestoreError(error, OperationType.LIST, reactionsPath),
    );

    return () => {
      unsubEvents();
      unsubMemos();
      unsubReactions();
    };
  }, [user.uid, roomId, startDate, endDate]);

  // 4. Load Korean Holidays (including substitute holidays)
  useEffect(() => {
    const years = Array.from(new Set(cells.map((c) => c.year)));
    let cancelled = false;

    Promise.all(years.map((y) => apiFetchHolidaysForYear(y))).then((results) => {
      if (cancelled) return;
      const map = new Map<string, KoreanHoliday[]>();
      for (const list of results) {
        for (const h of list) {
          const prev = map.get(h.date) ?? [];
          if (!prev.some((item) => item.name === h.name)) {
            prev.push(h);
          }
          map.set(h.date, prev);
        }
      }
      setHolidaysByDate(map);
    });

    return () => {
      cancelled = true;
    };
  }, [cells]);

  const currentMember = useMemo(
    () => members.find((m) => m.uid === user.uid) || null,
    [members, user.uid],
  );

  const completedMembers = useMemo(
    () => members.filter((m) => m.profileCompleted),
    [members],
  );

  const membersByUid = useMemo(() => {
    const map = new Map<string, RoomMember>();
    for (const m of members) {
      map.set(m.uid, m);
    }
    return map;
  }, [members]);

  // Filter out any story >= 24h immediately from UI
  const activeStories = useMemo(
    () => stories.filter((s) => nowMs - s.createdAtMs < STORY_TTL_MS),
    [stories, nowMs],
  );

  const viewedStoryIds = useMemo(() => {
    const set = new Set<string>();
    for (const v of storyViews) {
      if (v.uid === user.uid) {
        set.add(v.storyId);
      }
    }
    return set;
  }, [storyViews, user.uid]);

  const storiesByAuthor = useMemo(() => {
    const map = new Map<string, MemberStory[]>();
    for (const st of activeStories) {
      const list = map.get(st.authorId) ?? [];
      list.push(st);
      map.set(st.authorId, list);
    }
    return map;
  }, [activeStories]);

  const storyAuthorGroups: StoryAuthorGroup[] = useMemo(() => {
    const groups: StoryAuthorGroup[] = [];
    for (const member of completedMembers) {
      const list = storiesByAuthor.get(member.uid);
      if (list && list.length > 0) {
        groups.push({ member, stories: list });
      }
    }
    return groups;
  }, [completedMembers, storiesByAuthor]);

  const bubbleByUid = useMemo(() => {
    const map = new Map<string, MemberBubble>();
    for (const b of bubbles) {
      map.set(b.uid, b);
    }
    return map;
  }, [bubbles]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const ev of events) {
      const list = map.get(ev.date) ?? [];
      list.push(ev);
      map.set(ev.date, list);
    }
    return map;
  }, [events]);

  const memosByDate = useMemo(() => {
    const map = new Map<string, DayMemo[]>();
    for (const memo of memos) {
      const list = map.get(memo.date) ?? [];
      list.push(memo);
      map.set(memo.date, list);
    }
    return map;
  }, [memos]);

  const reactionsByDate = useMemo(() => {
    const map = new Map<string, DayReaction[]>();
    for (const r of reactions) {
      const list = map.get(r.date) ?? [];
      list.push(r);
      map.set(r.date, list);
    }
    return map;
  }, [reactions]);

  const needsProfileSetup = Boolean(
    membersLoaded && currentMember && !currentMember.profileCompleted,
  );

  const goToPrevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goToNextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const goToToday = () => {
    const now = getKstNowParts();
    setViewYear(now.year);
    setViewMonth(now.month);
  };

  const emojiSymbolMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of REACTION_EMOJIS) {
      map.set(item.key, item.symbol);
    }
    return map;
  }, []);

  const todayEvents = useMemo(
    () =>
      [...(eventsByDate.get(kstTodayStr) ?? [])].sort((a, b) =>
        (a.time || '99:99').localeCompare(b.time || '99:99'),
      ),
    [eventsByDate, kstTodayStr],
  );
  const todayHolidays = holidaysByDate.get(kstTodayStr) ?? [];

  const todaySummaryText = useMemo(() => {
    if (todayEvents.length > 0) {
      const first = todayEvents[0];
      const prefix = first.time ? `${first.time} · ` : '';
      const extra = todayEvents.length > 1 ? ` 외 ${todayEvents.length - 1}건` : '';
      return `${prefix}${first.title}${extra}`;
    }
    if (todayHolidays.length > 0) {
      return `오늘은 ${todayHolidays[0].name}입니다`;
    }
    return '예정된 일정이 없습니다. 눌러서 일정을 남겨 보세요';
  }, [todayEvents, todayHolidays]);

  return (
    <div className="min-h-screen bg-[#EFF5FC] text-[#192A51] flex flex-col">
      {/* Top Blue Saekdong Strip */}
      <SaekdongStrip className="h-1.5 sticky top-0 z-30" />

      <div className="flex-1 flex min-w-0">
        {/* Left Vertical Member Rail */}
        <aside
          aria-label="방 멤버 목록"
          className="w-[70px] sm:w-[86px] shrink-0 bg-[#F4F8FE] border-r border-[#CBD8EC] flex flex-col items-center py-3 justify-between sticky top-1.5 h-[calc(100vh-6px)] z-20"
        >
          <div className="flex flex-col items-center w-full min-h-0 flex-1">
            <button
              type="button"
              onClick={onBackToEntry}
              title="방 목록으로 돌아가기"
              aria-label="방 목록으로 돌아가기"
              className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] hover:bg-[#E3ECF8] transition-colors mb-2 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="w-full flex-1 overflow-y-auto no-scrollbar flex flex-col items-center gap-3.5 py-1 px-1">
              {completedMembers.map((member) => {
                const isBirthdayToday =
                  member.birthdayMonth === kstNow.month && member.birthdayDay === kstNow.day;
                const isMe = member.uid === user.uid;
                const memberStories = storiesByAuthor.get(member.uid) ?? [];
                const hasStories = memberStories.length > 0;
                const hasUnseen = memberStories.some((s) => !viewedStoryIds.has(s.id));
                const storyStatus: StoryRingStatus = !hasStories
                  ? 'none'
                  : hasUnseen
                    ? 'unseen'
                    : 'seen';
                const memberBubble = bubbleByUid.get(member.uid) || null;

                return (
                  <div key={member.uid} className="flex flex-col items-center w-full">
                    {/* Profile Speech Bubble */}
                    {memberBubble ? (
                      <button
                        type="button"
                        onClick={() => {
                          if (isMe) {
                            setShowBubbleModal(true);
                          } else if (
                            memberBubble.youtubeVideoId &&
                            !memberBubble.text &&
                            !memberBubble.emoji
                          ) {
                            setActiveYoutube({
                              authorNickname: member.nickname,
                              bubbleText: memberBubble.text,
                              bubbleEmoji: memberBubble.emoji,
                              videoId: memberBubble.youtubeVideoId,
                            });
                          } else {
                            setInspectedBubble({ member, bubble: memberBubble });
                          }
                        }}
                        title={memberBubble.text || '말풍선 보기'}
                        className="relative mb-1.5 max-w-[62px] sm:max-w-[76px] px-2 py-0.5 rounded-full bg-white border border-[#9BB0D1] shadow-2xs text-[10px] leading-tight text-[#192A51] hover:border-[#192A51] transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-center gap-0.5 truncate">
                          {memberBubble.emoji && (
                            <span className="shrink-0">{memberBubble.emoji}</span>
                          )}
                          {memberBubble.text && (
                            <span className="truncate font-medium">{memberBubble.text}</span>
                          )}
                          {memberBubble.youtubeVideoId && (
                            <Play className="w-2.5 h-2.5 text-[#3B639C] fill-[#3B639C] shrink-0" />
                          )}
                        </div>
                        <span
                          aria-hidden="true"
                          className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-white border-r border-b border-[#9BB0D1] rotate-45"
                        />
                      </button>
                    ) : null}

                    {/* Avatar + Story Ring */}
                    <button
                      type="button"
                      onClick={() => {
                        if (hasStories) {
                          setStoryViewerStartUid(member.uid);
                        } else if (isMe) {
                          setShowProfileModal(true);
                        } else {
                          setInspectedMember(member);
                        }
                      }}
                      className="flex flex-col items-center gap-1 group cursor-pointer focus-visible:outline-none"
                      title={
                        hasStories
                          ? `${member.nickname}님의 스토리 보기`
                          : isMe
                            ? '내 프로필 수정'
                            : `${member.nickname} (${member.birthdayMonth}/${member.birthdayDay})`
                      }
                    >
                      <MemberAvatar
                        roomId={roomId}
                        avatarFileId={member.avatarFileId}
                        nickname={member.nickname}
                        colorHex={member.colorHex}
                        size="sm"
                        isBirthdayToday={isBirthdayToday}
                        storyStatus={storyStatus}
                        showAddStoryButton={isMe}
                        onAddStoryClick={() => setShowStoryUploadModal(true)}
                      />
                      <span className="text-[11px] font-medium text-[#4E6284] group-hover:text-[#192A51] max-w-[58px] sm:max-w-[74px] truncate">
                        {isMe ? '나' : member.nickname}
                      </span>
                    </button>
                  </div>
                );
              })}

              {/* Dashed + button matching IMG_4594 */}
              {currentMember && (
                <button
                  type="button"
                  onClick={() => setShowStoryUploadModal(true)}
                  title="사진 스토리 올리기"
                  aria-label="사진 스토리 올리기"
                  className="w-10 h-10 rounded-full border border-dashed border-[#8CA3C7] text-[#192A51] hover:bg-white hover:border-[#192A51] flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col items-center gap-1 pt-2 border-t border-[#DCE7F7] w-full">
            <button
              type="button"
              onClick={() => setShowBubbleModal(true)}
              title="내 말풍선 설정"
              aria-label="내 말풍선 설정"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] hover:bg-[#E3ECF8] transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              title="내 프로필 및 상징색 설정"
              aria-label="내 프로필 및 상징색 설정"
              className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] hover:bg-[#E3ECF8] transition-colors cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </aside>

        {/* Main Calendar Canvas */}
        <div className="flex-1 min-w-0 flex flex-col justify-between px-3 sm:px-6 py-4 max-w-4xl mx-auto w-full">
          <div>
            {/* Top Month & Actions Header */}
            <header className="flex items-center justify-between gap-2 pb-4">
              <div className="min-w-0">
                <div className="text-[11px] font-medium text-[#5B6E8C] truncate mb-0.5">
                  {roomDoc?.name || '선장혜제나'}
                </div>
                <div className="flex items-center gap-1.5">
                  <h1 className="font-display text-xl sm:text-2xl font-bold text-[#192A51] tabular-nums whitespace-nowrap">
                    {viewYear}년 {viewMonth}월
                  </h1>
                  <div className="flex items-center gap-0.5 ml-0.5">
                    <button
                      type="button"
                      onClick={goToPrevMonth}
                      aria-label="이전 달"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] hover:bg-[#DFEAFA] cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={goToNextMonth}
                      aria-label="다음 달"
                      className="w-8 h-8 rounded-full flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] hover:bg-[#DFEAFA] cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={goToToday}
                  className="min-h-[34px] px-2.5 rounded-full border border-[#9EB3D4] bg-white/80 text-xs font-medium text-[#192A51] hover:bg-white cursor-pointer"
                >
                  오늘
                </button>
                <button
                  type="button"
                  onClick={() => setShowInviteModal(true)}
                  className="min-h-[34px] px-3 rounded-full bg-[#192A51] text-white text-xs font-medium hover:bg-[#23396B] inline-flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3 h-3" />
                  <span>초대</span>
                </button>
              </div>
            </header>

            {/* Open Korean Monthly Calendar Grid (IMG_4594) */}
            <div className="w-full">
              {/* Weekday Strip */}
              <div className="grid grid-cols-7 pb-2">
                {WEEKDAY_HEADERS.map((label, idx) => (
                  <div
                    key={label}
                    className={`py-1 text-center text-xs font-medium ${
                      idx === 0
                        ? 'text-[#B44352]'
                        : idx === 6
                          ? 'text-[#3B639C]'
                          : 'text-[#5B6E8C]'
                    }`}
                  >
                    {label}
                  </div>
                ))}
              </div>

              {/* Monthly Cells */}
              <div className="grid grid-cols-7 gap-y-1">
                {cells.map((cell) => {
                  const dayHolidays = holidaysByDate.get(cell.dateStr) ?? [];
                  const dayEvents = eventsByDate.get(cell.dateStr) ?? [];
                  const dayMemos = memosByDate.get(cell.dateStr) ?? [];
                  const dayReactions = reactionsByDate.get(cell.dateStr) ?? [];
                  const dayBirthdays = completedMembers.filter(
                    (m) => m.birthdayMonth === cell.month && m.birthdayDay === cell.day,
                  );

                  const isToday = cell.dateStr === kstTodayStr;
                  const isHolidayDay = dayHolidays.length > 0;
                  const isSunday = cell.dayOfWeek === 0;
                  const isSaturday = cell.dayOfWeek === 6;

                  let dayNumColor = 'text-[#192A51]';
                  if (isHolidayDay || isSunday) {
                    dayNumColor = 'text-[#B44352]';
                  } else if (isSaturday) {
                    dayNumColor = 'text-[#2D5590]';
                  }

                  const uniqueReactionSymbols = Array.from(
                    new Set(dayReactions.map((r) => emojiSymbolMap.get(r.emoji)).filter(Boolean)),
                  ).slice(0, 2);

                  // Unique author colors on this date for underline bar indicator (IMG_4594)
                  const barColors = Array.from(
                    new Set(
                      dayEvents.map((ev) => {
                        const author = membersByUid.get(ev.authorId);
                        return author?.colorHex || ev.authorColorHex || '#192A51';
                      }),
                    ),
                  ).slice(0, 3);

                  return (
                    <button
                      key={cell.dateStr}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateStr)}
                      className={`min-h-[56px] sm:min-h-[82px] py-1.5 px-1 rounded-2xl flex flex-col items-center justify-start transition-colors hover:bg-white/65 active:bg-white cursor-pointer overflow-hidden ${
                        cell.isCurrentMonth ? '' : 'opacity-35'
                      }`}
                    >
                      {/* Day Number */}
                      <span
                        className={`inline-flex items-center justify-center w-8 h-8 rounded-full text-sm font-medium tabular-nums transition-colors ${
                          isToday
                            ? 'bg-[#192A51] text-white font-semibold shadow-xs'
                            : dayNumColor
                        }`}
                      >
                        {cell.day}
                      </span>

                      {/* Author-Colored Underline Bars (matches IMG_4594) */}
                      {barColors.length > 0 && (
                        <div className="mt-1 flex items-center justify-center gap-0.5">
                          {barColors.map((hex) => (
                            <span
                              key={hex}
                              className="h-[3px] w-4 sm:w-5 rounded-full"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      )}

                      {/* Compact holiday / birthday / event previews */}
                      {dayHolidays.slice(0, 1).map((h) => (
                        <span
                          key={h.name}
                          className="mt-0.5 max-w-full text-[9px] sm:text-[10px] font-medium text-[#B44352] truncate leading-tight px-0.5"
                          title={h.name}
                        >
                          {h.name}
                        </span>
                      ))}

                      {dayBirthdays.slice(0, 1).map((bm) => (
                        <span
                          key={bm.uid}
                          className="mt-0.5 inline-flex items-center gap-0.5 text-[9px] font-medium truncate max-w-full"
                          style={{ color: bm.colorHex || '#B44352' }}
                        >
                          <Cake className="w-2.5 h-2.5 shrink-0" />
                          <span className="hidden sm:inline truncate">{bm.nickname}</span>
                        </span>
                      ))}

                      {dayEvents.length > 0 && (
                        <div className="hidden sm:flex flex-col gap-0.5 w-full mt-1 px-0.5">
                          {dayEvents.slice(0, 2).map((ev) => {
                            const author = membersByUid.get(ev.authorId);
                            const liveColor = author?.colorHex || ev.authorColorHex || '#192A51';
                            return (
                              <div
                                key={ev.id}
                                className="flex items-center gap-1 rounded px-1 py-0.5 bg-white/80 border border-[#D4E1F4] text-[10px] text-[#192A51] truncate"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: liveColor }}
                                />
                                <span className="truncate">{ev.title}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {(dayMemos.length > 0 || uniqueReactionSymbols.length > 0) && (
                        <div className="mt-0.5 flex items-center justify-center gap-0.5 text-[9px] text-[#5B6E8C]">
                          {dayMemos.length > 0 && <StickyNote className="w-2.5 h-2.5" />}
                          {uniqueReactionSymbols.length > 0 && (
                            <span className="leading-none">{uniqueReactionSymbols.join('')}</span>
                          )}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Asymmetric "오늘 N일" Summary Card (IMG_4594) */}
            <button
              type="button"
              onClick={() => setSelectedDate(kstTodayStr)}
              className="mt-5 w-full text-left bg-white hover:bg-[#FAFBFD] border border-[#8CA3C7] rounded-tl-xl rounded-tr-[28px] rounded-br-xl rounded-bl-[28px] px-5 py-4 shadow-2xs transition-colors cursor-pointer"
            >
              <div className="text-sm font-bold text-[#192A51] mb-1 tabular-nums">
                오늘 {kstNow.day}일
              </div>
              <p className="text-sm text-[#384C6E] truncate">{todaySummaryText}</p>
            </button>
          </div>

          {/* Bottom 액막이 운세 Pill CTA (IMG_4594) */}
          <div className="pt-5 pb-2">
            <button
              type="button"
              onClick={() => setShowFortuneModal(true)}
              className="w-full min-h-[50px] rounded-full bg-[#192A51] hover:bg-[#23396B] active:scale-[0.99] text-white text-sm font-medium shadow-md transition-all cursor-pointer"
            >
              오늘의 액막이 운세
            </button>
            <p className="mt-2.5 text-center text-[11px] text-[#6B80A3]">
              대한민국 표준시 (Asia/Seoul) · 날짜를 눌러 일정·메모·반응을 확인하세요
            </p>
          </div>
        </div>
      </div>

      {/* Date Zoom Detail Modal */}
      <AnimatePresence>
        {selectedDate && currentMember && (
          <DateDetailModal
            key={selectedDate}
            roomId={roomId}
            dateStr={selectedDate}
            currentMember={currentMember}
            roomOwnerId={roomDoc?.ownerId || ''}
            membersByUid={membersByUid}
            holidays={holidaysByDate.get(selectedDate) ?? []}
            birthdayMembers={completedMembers.filter((m) => {
              const [, mStr, dStr] = selectedDate.split('-');
              return m.birthdayMonth === Number(mStr) && m.birthdayDay === Number(dStr);
            })}
            events={eventsByDate.get(selectedDate) ?? []}
            memos={memosByDate.get(selectedDate) ?? []}
            reactions={reactionsByDate.get(selectedDate) ?? []}
            onClose={() => setSelectedDate(null)}
          />
        )}
      </AnimatePresence>

      {/* 액막이 명태걸이 Daily Fortune Modal */}
      {showFortuneModal && (
        <PollackFortuneModal uid={user.uid} onClose={() => setShowFortuneModal(false)} />
      )}

      {/* Instagram-style Full-Screen Story Viewer */}
      <AnimatePresence>
        {storyViewerStartUid && storyAuthorGroups.length > 0 && (
          <StoryViewerModal
            roomId={roomId}
            currentUid={user.uid}
            authorGroups={storyAuthorGroups}
            initialAuthorUid={storyViewerStartUid}
            viewedStoryIds={viewedStoryIds}
            onClose={() => setStoryViewerStartUid(null)}
          />
        )}
      </AnimatePresence>

      {/* Story Photo Upload Modal */}
      {showStoryUploadModal && currentMember && (
        <StoryUploadModal
          roomId={roomId}
          currentMember={currentMember}
          onClose={() => setShowStoryUploadModal(false)}
        />
      )}

      {/* Speech Bubble Editor Modal */}
      {showBubbleModal && (
        <SpeechBubbleModal
          roomId={roomId}
          uid={user.uid}
          existingBubble={bubbleByUid.get(user.uid) || null}
          onClose={() => setShowBubbleModal(false)}
        />
      )}

      {/* Profile Setup / Edit Modal */}
      {(needsProfileSetup || showProfileModal) && (
        <ProfileSetupModal
          roomId={roomId}
          uid={user.uid}
          defaultNickname={user.displayName || '멤버'}
          currentMember={currentMember}
          members={members}
          isRequired={needsProfileSetup}
          onClose={() => setShowProfileModal(false)}
        />
      )}

      {/* Invite Share Modal */}
      {showInviteModal && (
        <InviteModal
          roomId={roomId}
          initialInviteCode={initialInviteCode}
          onClose={() => setShowInviteModal(false)}
        />
      )}

      {/* Inspect Another Member Sheet */}
      {inspectedMember && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/45 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setInspectedMember(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-xs bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden text-center"
          >
            <SaekdongStrip className="h-1.5" />
            <div className="p-6">
              <div className="flex justify-end -mt-2 -mr-2">
                <button
                  type="button"
                  onClick={() => setInspectedMember(null)}
                  aria-label="닫기"
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="flex justify-center mb-3">
                <MemberAvatar
                  roomId={roomId}
                  avatarFileId={inspectedMember.avatarFileId}
                  nickname={inspectedMember.nickname}
                  colorHex={inspectedMember.colorHex}
                  size="lg"
                  isBirthdayToday={
                    inspectedMember.birthdayMonth === kstNow.month &&
                    inspectedMember.birthdayDay === kstNow.day
                  }
                />
              </div>
              <h3 className="font-display text-lg font-bold text-[#192A51]">
                {inspectedMember.nickname}
              </h3>
              <div className="mt-2 flex items-center justify-center gap-2 text-xs text-[#5B6E8C]">
                <span>
                  생일 {inspectedMember.birthdayMonth}월 {inspectedMember.birthdayDay}일
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 font-mono-code">
                  <span
                    className="w-2.5 h-2.5 rounded-full inline-block border border-black/10"
                    style={{ backgroundColor: inspectedMember.colorHex }}
                  />
                  {inspectedMember.colorHex || '#192A51'}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Inspect Another Member's Speech Bubble Popover */}
      {inspectedBubble && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/45 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setInspectedBubble(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-sm bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden"
          >
            <SaekdongStrip className="h-1.5" />
            <div className="p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-2.5 min-w-0">
                  <MemberAvatar
                    roomId={roomId}
                    avatarFileId={inspectedBubble.member.avatarFileId}
                    nickname={inspectedBubble.member.nickname}
                    colorHex={inspectedBubble.member.colorHex}
                    size="xs"
                  />
                  <span className="text-sm font-bold text-[#192A51] truncate">
                    {inspectedBubble.member.nickname}님의 말풍선
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedBubble(null)}
                  aria-label="닫기"
                  className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:text-[#192A51] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#B8CBE6] mb-4">
                <p className="text-base text-[#192A51] font-medium break-words">
                  {inspectedBubble.bubble.emoji && (
                    <span className="mr-1.5 text-xl">{inspectedBubble.bubble.emoji}</span>
                  )}
                  {inspectedBubble.bubble.text}
                </p>
              </div>

              {inspectedBubble.bubble.youtubeVideoId && (
                <button
                  type="button"
                  onClick={() => {
                    const target = inspectedBubble;
                    setInspectedBubble(null);
                    setActiveYoutube({
                      authorNickname: target.member.nickname,
                      bubbleText: target.bubble.text,
                      bubbleEmoji: target.bubble.emoji,
                      videoId: target.bubble.youtubeVideoId,
                    });
                  }}
                  className="w-full min-h-[48px] px-4 rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <Youtube className="w-5 h-5" />
                  <span>첨부된 유튜브 영상 재생</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* YouTube Player Modal */}
      {activeYoutube && (
        <YoutubePlayerModal
          authorNickname={activeYoutube.authorNickname}
          bubbleText={activeYoutube.bubbleText}
          bubbleEmoji={activeYoutube.bubbleEmoji}
          videoId={activeYoutube.videoId}
          onClose={() => setActiveYoutube(null)}
        />
      )}
    </div>
  );
}
