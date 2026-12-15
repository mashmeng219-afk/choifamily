import { useState, type FormEvent } from 'react';
import { Trash2, X, Youtube } from 'lucide-react';
import { BUBBLE_EMOJIS, VALIDATION } from '../lib/constants';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { deleteMemberBubble, saveMemberBubble } from '../lib/roomService';
import type { MemberBubble } from '../lib/types';
import { extractYoutubeVideoId } from '../lib/youtube';
import { SaekdongStrip } from './SaekdongStrip';

interface SpeechBubbleModalProps {
  roomId: string;
  uid: string;
  existingBubble: MemberBubble | null;
  onClose: () => void;
}

export function SpeechBubbleModal({
  roomId,
  uid,
  existingBubble,
  onClose,
}: SpeechBubbleModalProps) {
  const [text, setText] = useState(existingBubble?.text || '');
  const [emoji, setEmoji] = useState(existingBubble?.emoji || '😊');
  const [youtubeUrl, setYoutubeUrl] = useState(
    existingBubble?.youtubeVideoId
      ? `https://youtu.be/${existingBubble.youtubeVideoId}`
      : '',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const charCount = Array.from(text).length;
  const parsedVideoId = youtubeUrl.trim() ? extractYoutubeVideoId(youtubeUrl) : null;

  const handleTextChange = (val: string) => {
    const chars = Array.from(val);
    if (chars.length <= VALIDATION.BUBBLE_TEXT_MAX) {
      setText(val);
    } else {
      setText(chars.slice(0, VALIDATION.BUBBLE_TEXT_MAX).join(''));
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await saveMemberBubble(roomId, uid, {
        text,
        emoji,
        youtubeUrl,
      });
      onClose();
    } catch (err) {
      setError(toKoreanErrorMessage(err, '말풍선 저장에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    setSaving(true);
    setError(null);
    try {
      await deleteMemberBubble(roomId, uid);
      onClose();
    } catch (err) {
      setError(toKoreanErrorMessage(err, '말풍선 삭제에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bubble-modal-title"
    >
      <div className="w-full sm:max-w-md bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <SaekdongStrip className="h-1.5" />

        <div className="overflow-y-auto p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2
                id="bubble-modal-title"
                className="font-display text-lg font-bold text-[#192A51]"
              >
                내 프로필 말풍선
              </h2>
              <p className="text-xs text-[#5B6E8C] mt-0.5">
                30자 이내 글과 이모지, 유튜브 링크를 남길 수 있습니다.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#5B6E8C] hover:bg-[#DFEAFA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 px-4 py-3 rounded-2xl bg-[#FCECEE] border border-[#E5B4BC] text-xs font-medium text-[#B44352]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <span className="block text-xs font-semibold text-[#384C6E] mb-2">이모지 선택</span>
              <div className="flex flex-wrap gap-1.5">
                {BUBBLE_EMOJIS.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setEmoji(emoji === em ? '' : em)}
                    className={`min-h-[40px] min-w-[40px] rounded-xl text-lg flex items-center justify-center border transition-all cursor-pointer ${
                      emoji === em
                        ? 'bg-[#192A51] border-[#192A51] scale-105'
                        : 'bg-white border-[#B8CBE6] hover:bg-[#F7FAFF]'
                    }`}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="bubble-text" className="text-xs font-semibold text-[#384C6E]">
                  한마디 (유튜브 링크 제외 30자 이내)
                </label>
                <span className="text-xs text-[#5B6E8C] tabular-nums">
                  {charCount} / {VALIDATION.BUBBLE_TEXT_MAX}자
                </span>
              </div>
              <input
                id="bubble-text"
                type="text"
                value={text}
                onChange={(e) => handleTextChange(e.target.value)}
                placeholder="지금 기분이나 상태를 남겨 보세요"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#9EB3D4] bg-white text-sm text-[#192A51] focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
              />
            </div>

            <div>
              <label
                htmlFor="bubble-youtube"
                className="block text-xs font-semibold text-[#384C6E] mb-1.5"
              >
                유튜브 링크 첨부 (선택 · 글자 수 미포함)
              </label>
              <div className="relative">
                <input
                  id="bubble-youtube"
                  type="url"
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  placeholder="https://youtu.be/... 또는 https://www.youtube.com/watch?v=..."
                  className="w-full min-h-[44px] pl-9 pr-3.5 rounded-xl border border-[#9EB3D4] bg-white text-xs text-[#192A51] focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
                />
                <Youtube className="w-4 h-4 text-[#B44352] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {youtubeUrl.trim() && (
                <p
                  className={`mt-1.5 text-[11px] font-medium ${
                    parsedVideoId ? 'text-[#3B7A67]' : 'text-[#B44352]'
                  }`}
                >
                  {parsedVideoId
                    ? '유튜브 영상이 연결되었습니다. 말풍선 클릭 시 바로 재생됩니다.'
                    : '올바른 유튜브 URL을 입력해 주세요.'}
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-2">
              {existingBubble && (
                <button
                  type="button"
                  onClick={() => void handleDelete()}
                  disabled={saving}
                  aria-label="말풍선 지우기"
                  className="min-h-[48px] px-4 rounded-2xl border border-[#E5B4BC] bg-white text-[#B44352] text-xs font-medium hover:bg-[#FCECEE] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>지우기</span>
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] disabled:opacity-60 cursor-pointer"
              >
                {saving ? '저장 중...' : '말풍선 띄우기'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
