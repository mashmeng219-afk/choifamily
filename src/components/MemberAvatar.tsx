import { Cake, Plus } from 'lucide-react';
import { getContrastTextColor } from '../lib/colorUtils';

export type StoryRingStatus = 'none' | 'unseen' | 'seen';

interface MemberAvatarProps {
  avatarDataUrl?: string;
  nickname: string;
  colorHex: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  isBirthdayToday?: boolean;
  previewUrl?: string | null;
  storyStatus?: StoryRingStatus;
  showAddStoryButton?: boolean;
  onAddStoryClick?: () => void;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-10 h-10 text-sm',
  md: 'w-11 h-11 text-sm',
  lg: 'w-20 h-20 text-2xl',
};

export function MemberAvatar({
  avatarDataUrl,
  nickname,
  colorHex,
  size = 'md',
  isBirthdayToday = false,
  previewUrl = null,
  storyStatus = 'none',
  showAddStoryButton = false,
  onAddStoryClick,
}: MemberAvatarProps) {
  const safeColor = colorHex || '#2E67A3';
  const contrastTextColor = getContrastTextColor(safeColor);
  const initial = (nickname || '멤버').trim().charAt(0);
  const resolvedSrc = previewUrl || avatarDataUrl || '';
  const hasPhoto = Boolean(resolvedSrc);

  const avatarCore = (
    <div
      className={`${SIZE_CLASSES[size]} rounded-full overflow-hidden flex items-center justify-center font-semibold select-none transition-transform`}
      style={{
        backgroundColor: hasPhoto ? '#FFFFFF' : safeColor,
        color: contrastTextColor,
        boxShadow:
          storyStatus === 'none'
            ? `inset 0 0 0 1px rgba(25, 42, 81, 0.14)`
            : `0 0 0 2px #F4F8FE`,
      }}
    >
      {hasPhoto ? (
        <img
          src={resolvedSrc}
          alt={`${nickname || '멤버'} 프로필 이미지`}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{initial}</span>
      )}
    </div>
  );

  const ringWrapped =
    storyStatus === 'unseen' ? (
      <div className="rounded-full p-[2.5px] bg-gradient-to-tr from-[#192A51] via-[#3A6FB8] to-[#87B8EB]">
        {avatarCore}
      </div>
    ) : storyStatus === 'seen' ? (
      <div className="rounded-full p-[2.5px] bg-[#BCC9DB]">{avatarCore}</div>
    ) : (
      <div
        className="rounded-full p-[2px]"
        style={hasPhoto ? { backgroundColor: safeColor } : undefined}
      >
        {avatarCore}
      </div>
    );

  return (
    <div className="relative inline-flex shrink-0">
      {ringWrapped}

      {isBirthdayToday && !showAddStoryButton && (
        <span
          title="오늘 생일"
          className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-white border border-[#B8CBE6] flex items-center justify-center shadow-xs"
        >
          <Cake className="w-2.5 h-2.5 text-[#B44352]" />
        </span>
      )}

      {showAddStoryButton && onAddStoryClick && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onAddStoryClick();
          }}
          title="사진 스토리 올리기"
          aria-label="사진 스토리 올리기"
          className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[#192A51] text-white border-2 border-[#F4F8FE] flex items-center justify-center shadow-xs hover:bg-[#2E67A3] transition-colors cursor-pointer"
        >
          <Plus className="w-3 h-3 stroke-[3]" />
        </button>
      )}
    </div>
  );
}
