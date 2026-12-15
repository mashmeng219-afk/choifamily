import { X } from 'lucide-react';
import { getYoutubeEmbedUrl } from '../lib/youtube';

interface YoutubePlayerModalProps {
  authorNickname: string;
  bubbleText: string;
  bubbleEmoji: string;
  videoId: string;
  onClose: () => void;
}

export function YoutubePlayerModal({
  authorNickname,
  bubbleText,
  bubbleEmoji,
  videoId,
  onClose,
}: YoutubePlayerModalProps) {
  const embedUrl = getYoutubeEmbedUrl(videoId);
  if (!embedUrl) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-xs p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${authorNickname}님의 유튜브 첨부 재생`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl bg-slate-950 rounded-3xl overflow-hidden border border-slate-800 shadow-2xl"
      >
        <div className="px-5 py-3.5 flex items-center justify-between gap-3 border-b border-slate-800">
          <div className="min-w-0">
            <div className="text-xs text-slate-400">{authorNickname}님의 말풍선 유튜브</div>
            {(bubbleEmoji || bubbleText) && (
              <div className="text-sm font-medium text-white truncate mt-0.5">
                {bubbleEmoji} {bubbleText}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="영상 닫기"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-slate-300 hover:text-white hover:bg-slate-800 shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative w-full aspect-video bg-black">
          <iframe
            src={embedUrl}
            title={`${authorNickname}님의 공유 유튜브 영상`}
            className="w-full h-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
      </div>
    </div>
  );
}
