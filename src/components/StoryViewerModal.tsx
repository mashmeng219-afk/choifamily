import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ChevronLeft, ChevronRight, Trash2, X } from 'lucide-react';
import { deleteMemberStory, markStoryAsViewed } from '../lib/roomService';
import type { MemberStory, RoomMember } from '../lib/types';
import { MemberAvatar } from './MemberAvatar';

export interface StoryAuthorGroup {
  member: RoomMember;
  stories: MemberStory[];
}

interface StoryViewerModalProps {
  roomId: string;
  currentUid: string;
  authorGroups: StoryAuthorGroup[];
  initialAuthorUid: string;
  viewedStoryIds: Set<string>;
  onClose: () => void;
}

const STORY_DURATION_MS = 5000;

function formatRelativeTimeKo(createdAtMs: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - createdAtMs) / 1000));
  if (diffSec < 60) return '방금 전';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}분 전`;
  const diffHour = Math.floor(diffMin / 60);
  return `${diffHour}시간 전`;
}

export function StoryViewerModal({
  roomId,
  currentUid,
  authorGroups,
  initialAuthorUid,
  viewedStoryIds,
  onClose,
}: StoryViewerModalProps) {
  const initialGroupIdx = Math.max(
    0,
    authorGroups.findIndex((g) => g.member.uid === initialAuthorUid),
  );
  const [groupIndex, setGroupIndex] = useState(initialGroupIdx);
  const [storyIndex, setStoryIndex] = useState(() => {
    const group = authorGroups[initialGroupIdx];
    if (!group) return 0;
    const firstUnseen = group.stories.findIndex((s) => !viewedStoryIds.has(s.id));
    return firstUnseen >= 0 ? firstUnseen : 0;
  });
  const [progress, setProgress] = useState(0);
  const [paused, setPaused] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const currentGroup = authorGroups[groupIndex];
  const currentStory = currentGroup?.stories[storyIndex];

  // Mark seen in Firestore when story becomes active
  useEffect(() => {
    if (!currentStory) return;
    if (!viewedStoryIds.has(currentStory.id)) {
      void markStoryAsViewed(roomId, currentUid, currentStory.id);
    }
  }, [roomId, currentUid, currentStory?.id, viewedStoryIds]);

  // Reset confirmDelete when story changes
  useEffect(() => {
    setConfirmDelete(false);
  }, [groupIndex, storyIndex]);

  const goNext = () => {
    if (!currentGroup) {
      onClose();
      return;
    }
    if (storyIndex + 1 < currentGroup.stories.length) {
      setStoryIndex((i) => i + 1);
      setProgress(0);
      return;
    }
    if (groupIndex + 1 < authorGroups.length) {
      const nextGroup = authorGroups[groupIndex + 1];
      const nextUnseen = nextGroup.stories.findIndex((s) => !viewedStoryIds.has(s.id));
      setGroupIndex((g) => g + 1);
      setStoryIndex(nextUnseen >= 0 ? nextUnseen : 0);
      setProgress(0);
      return;
    }
    onClose();
  };

  const goPrev = () => {
    if (storyIndex > 0) {
      setStoryIndex((i) => i - 1);
      setProgress(0);
      return;
    }
    if (groupIndex > 0) {
      const prevGroup = authorGroups[groupIndex - 1];
      setGroupIndex((g) => g - 1);
      setStoryIndex(Math.max(0, prevGroup.stories.length - 1));
      setProgress(0);
    }
  };

  // Auto-advance timer
  useEffect(() => {
    if (!currentStory || paused || confirmDelete) return;
    setProgress(0);
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const pct = Math.min(100, (elapsed / STORY_DURATION_MS) * 100);
      setProgress(pct);
      if (elapsed >= STORY_DURATION_MS) {
        goNext();
      } else {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [currentStory?.id, paused, confirmDelete, groupIndex, storyIndex]);

  // Close if all stories disappeared
  useEffect(() => {
    if (!currentGroup || !currentStory) {
      onClose();
    }
  }, [currentGroup, currentStory, onClose]);

  if (!currentGroup || !currentStory) {
    return null;
  }

  const handleDelete = async () => {
    const idToDelete = currentStory.id;
    await deleteMemberStory(roomId, idToDelete);
    if (currentGroup.stories.length <= 1 && authorGroups.length <= 1) {
      onClose();
    } else if (storyIndex >= currentGroup.stories.length - 1) {
      setStoryIndex(0);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-50 bg-black flex items-center justify-center select-none"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentGroup.member.nickname}님의 스토리`}
    >
      <div className="relative w-full h-full sm:max-w-[440px] sm:max-h-[820px] sm:rounded-3xl overflow-hidden bg-slate-950 flex flex-col">
        {/* Progress Bars */}
        <div className="absolute top-0 left-0 right-0 z-20 px-3 pt-3 flex gap-1.5">
          {currentGroup.stories.map((st, idx) => {
            const barWidth =
              idx < storyIndex ? 100 : idx === storyIndex ? progress : 0;
            return (
              <div
                key={st.id}
                className="h-1 flex-1 rounded-full bg-white/30 overflow-hidden"
              >
                <div
                  className="h-full bg-white"
                  style={{ width: `${barWidth}%` }}
                />
              </div>
            );
          })}
        </div>

        {/* Header */}
        <div className="absolute top-6 left-0 right-0 z-20 px-3.5 py-2 flex items-center justify-between gap-3 bg-gradient-to-b from-black/70 via-black/35 to-transparent">
          <div className="flex items-center gap-2.5 min-w-0">
            <MemberAvatar
              roomId={roomId}
              avatarFileId={currentGroup.member.avatarFileId}
              nickname={currentGroup.member.nickname}
              colorHex={currentGroup.member.colorHex}
              size="xs"
            />
            <span className="text-sm font-semibold text-white truncate">
              {currentGroup.member.nickname}
            </span>
            <span className="text-xs text-white/75 shrink-0 tabular-nums">
              {formatRelativeTimeKo(currentStory.createdAtMs)}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {currentStory.authorId === currentUid && (
              confirmDelete ? (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  className="min-h-[38px] px-3 rounded-xl bg-rose-600 text-white text-xs font-semibold cursor-pointer"
                >
                  삭제 확인
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  aria-label="스토리 삭제"
                  className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-white/85 hover:text-white hover:bg-white/15 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="스토리 닫기"
              className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-white/90 hover:text-white hover:bg-white/15 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Story Photo */}
        <div
          className="flex-1 w-full h-full flex items-center justify-center bg-black"
          onPointerDown={() => setPaused(true)}
          onPointerUp={() => setPaused(false)}
          onPointerCancel={() => setPaused(false)}
        >
          <img
            src={currentStory.imageDataUrl}
            alt={`${currentGroup.member.nickname}님의 스토리 사진`}
            className="w-full h-full object-contain"
          />
        </div>

        {/* Left / Right Tap Areas */}
        <button
          type="button"
          onClick={goPrev}
          aria-label="이전 스토리"
          className="absolute inset-y-16 left-0 w-[34%] z-10 flex items-center justify-start pl-2 text-white/0 hover:text-white/60 transition-colors cursor-pointer"
        >
          <ChevronLeft className="w-6 h-6 hidden sm:block" />
        </button>
        <button
          type="button"
          onClick={goNext}
          aria-label="다음 스토리"
          className="absolute inset-y-16 right-0 w-[66%] z-10 flex items-center justify-end pr-2 text-white/0 hover:text-white/60 transition-colors cursor-pointer"
        >
          <ChevronRight className="w-6 h-6 hidden sm:block" />
        </button>
      </div>
    </motion.div>
  );
}
