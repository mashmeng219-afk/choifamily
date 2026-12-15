import { useEffect, useState } from 'react';
import { Check, Copy, Link2, X } from 'lucide-react';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { getRoomInviteCode } from '../lib/roomService';
import { SaekdongStrip } from './SaekdongStrip';

interface InviteModalProps {
  roomId: string;
  initialInviteCode?: string | null;
  onClose: () => void;
}

export function InviteModal({ roomId, initialInviteCode = null, onClose }: InviteModalProps) {
  const [inviteCode, setInviteCode] = useState(initialInviteCode || '');
  const [loading, setLoading] = useState(!initialInviteCode);
  const [error, setError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'code' | 'link' | null>(null);

  useEffect(() => {
    if (initialInviteCode) {
      setInviteCode(initialInviteCode);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    getRoomInviteCode(roomId)
      .then((data) => {
        if (!cancelled) {
          setInviteCode(data.inviteCode);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(toKoreanErrorMessage(err, '초대 코드를 불러오지 못했습니다.'));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [roomId, initialInviteCode]);

  const inviteLink = inviteCode
    ? `${window.location.origin}/?code=${encodeURIComponent(inviteCode)}`
    : '';

  const copyText = async (text: string, type: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      setTimeout(() => setCopiedType(null), 2000);
    } catch {
      setError('클립보드 복사에 실패했습니다. 직접 선택해 복사해 주세요.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invite-modal-title"
    >
      <div className="w-full sm:max-w-md bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden">
        <SaekdongStrip className="h-1.5" />

        <div className="p-6">
          <div className="flex items-center justify-between mb-3">
            <h2 id="invite-modal-title" className="font-display text-lg font-bold text-[#192A51]">
              멤버 초대하기
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#5B6E8C] hover:bg-[#DFEAFA] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <p className="text-xs text-[#4F6383] leading-relaxed mb-5">
            아래 초대 코드 또는 초대 링크를 공유하면 로그인 후 바로 이 방에 입장할 수 있습니다.
          </p>

          {error && (
            <div className="mb-4 px-4 py-3 rounded-2xl bg-[#FCECEE] border border-[#E5B4BC] text-xs text-[#B44352]">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-8 text-center text-sm text-[#5B6E8C]">초대 코드를 불러오는 중...</div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-white border border-[#B8CBE6]">
                <div className="text-[11px] font-semibold text-[#5B6E8C] mb-1">초대 코드</div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-code text-lg font-semibold tracking-wider text-[#192A51]">
                    {inviteCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(inviteCode, 'code')}
                    className="min-h-[40px] px-3.5 rounded-xl bg-[#F3F7FD] border border-[#B8CBE6] text-xs font-medium text-[#192A51] hover:bg-[#E3ECF8] inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedType === 'code' ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#3B7A67]" />
                        <span>복사됨</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>코드 복사</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-white border border-[#B8CBE6]">
                <div className="text-[11px] font-semibold text-[#5B6E8C] mb-1">초대 링크</div>
                <p className="text-xs text-[#4F6383] break-all mb-3 font-mono-code">{inviteLink}</p>
                <button
                  type="button"
                  onClick={() => void copyText(inviteLink, 'link')}
                  className="w-full min-h-[44px] rounded-xl bg-[#192A51] text-white text-xs font-medium hover:bg-[#23396B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedType === 'link' ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>초대 링크 복사 완료</span>
                    </>
                  ) : (
                    <>
                      <Link2 className="w-4 h-4" />
                      <span>초대 링크 복사하기</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
