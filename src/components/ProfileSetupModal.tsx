import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { AlertCircle, Camera, Check, Lock, Palette, X } from 'lucide-react';
import {
  findDistinctStarterHex,
  findSimilarUsedColor,
  getContrastTextColor,
  normalizeHex,
  type UsedColorEntry,
} from '../lib/colorUtils';
import { QUICK_COLOR_SWATCHES, VALIDATION } from '../lib/constants';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { compressAvatarUnder80KB } from '../lib/imageCompress';
import { saveProfileWithColorTransaction } from '../lib/roomService';
import type { RoomMember } from '../lib/types';
import { MemberAvatar } from './MemberAvatar';
import { SaekdongStrip } from './SaekdongStrip';

interface ProfileSetupModalProps {
  roomId: string;
  uid: string;
  defaultNickname: string;
  currentMember: RoomMember | null;
  members: RoomMember[];
  isRequired: boolean;
  onClose: () => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function daysInMonth(month: number): number {
  if (month === 2) return 29;
  if ([4, 6, 9, 11].includes(month)) return 30;
  return 31;
}

export function ProfileSetupModal({
  roomId,
  uid,
  defaultNickname,
  currentMember,
  members,
  isRequired,
  onClose,
}: ProfileSetupModalProps) {
  const otherUsedColors: UsedColorEntry[] = useMemo(
    () =>
      members
        .filter((m) => m.uid !== uid && m.profileCompleted && Boolean(m.colorHex))
        .map((m) => ({
          uid: m.uid,
          nickname: m.nickname || '다른 멤버',
          colorHex: normalizeHex(m.colorHex),
        })),
    [members, uid],
  );

  const [nickname, setNickname] = useState(
    currentMember?.nickname || defaultNickname.slice(0, VALIDATION.NICKNAME_MAX),
  );
  const [birthdayMonth, setBirthdayMonth] = useState<number>(
    currentMember?.birthdayMonth || 1,
  );
  const [birthdayDay, setBirthdayDay] = useState<number>(currentMember?.birthdayDay || 1);
  const [avatarFileId] = useState(currentMember?.avatarFileId || '');
  const [avatarDataUrl, setAvatarDataUrl] = useState(currentMember?.avatarDataUrl || '');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [selectedColorHex, setSelectedColorHex] = useState(() => {
    if (currentMember?.colorHex) {
      return normalizeHex(currentMember.colorHex) || '#2E67A3';
    }
    return findDistinctStarterHex(
      otherUsedColors,
      QUICK_COLOR_SWATCHES.map((s) => s.hex),
    );
  });
  const [hexInput, setHexInput] = useState(selectedColorHex);

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Sync hexInput when selectedColorHex updates from color picker / swatch
  useEffect(() => {
    setHexInput(selectedColorHex);
  }, [selectedColorHex]);

  // Adjust day if month changes to fewer days
  useEffect(() => {
    const maxDays = daysInMonth(birthdayMonth);
    if (birthdayDay > maxDays) {
      setBirthdayDay(maxDays);
    }
  }, [birthdayMonth, birthdayDay]);

  const similarConflict = useMemo(
    () => findSimilarUsedColor(selectedColorHex, otherUsedColors),
    [selectedColorHex, otherUsedColors],
  );

  const autoContrastText = getContrastTextColor(selectedColorHex);
  const isBrightColor = autoContrastText === '#192A51';

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('사진 파일(PNG, JPG, WebP)만 선택할 수 있습니다.');
      return;
    }

    setUploading(true);
    setError(null);
    try {
      const compressedDataUrl = await compressAvatarUnder80KB(file);
      setAvatarDataUrl(compressedDataUrl);
      setPreviewUrl(compressedDataUrl);
    } catch (err) {
      setError(toKoreanErrorMessage(err, '프로필 이미지를 처리하는 중 오류가 발생했습니다.'));
      setPreviewUrl(null);
    } finally {
      setUploading(false);
    }
  };

  const handleHexTextChange = (raw: string) => {
    const upper = raw.toUpperCase();
    setHexInput(upper);
    const normalized = normalizeHex(upper);
    if (normalized) {
      setSelectedColorHex(normalized);
      setError(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!nickname.trim()) {
      setError('닉네임을 입력해 주세요.');
      return;
    }
    if (!VALIDATION.COLOR_HEX_PATTERN.test(selectedColorHex)) {
      setError('올바른 HEX 색상 코드(#RRGGBB)를 선택해 주세요.');
      return;
    }
    if (similarConflict) {
      setError(
        `${similarConflict.nickname}님이 사용 중인 색과 똑같거나 너무 비슷합니다. 다른 색을 골라 주세요.`,
      );
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await saveProfileWithColorTransaction(roomId, uid, {
        nickname,
        avatarFileId,
        avatarDataUrl,
        birthdayMonth,
        birthdayDay,
        colorHex: selectedColorHex,
      });
      onClose();
    } catch (err) {
      setError(toKoreanErrorMessage(err, '프로필 저장에 실패했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  const dayOptions = Array.from({ length: daysInMonth(birthdayMonth) }, (_, i) => i + 1);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
    >
      <div className="w-full sm:max-w-md bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl max-h-[92vh] overflow-hidden flex flex-col">
        <SaekdongStrip className="h-1.5" />

        <div className="overflow-y-auto p-6">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2
                id="profile-modal-title"
                className="font-display text-lg font-bold text-[#192A51]"
              >
                {isRequired ? '멤버 프로필 설정' : '내 프로필 수정'}
              </h2>
              <p className="text-xs text-[#5B6E8C] mt-0.5">
                닉네임, 사진, 생일과 나만의 상징색을 자유롭게 골라 주세요.
              </p>
            </div>
            {!isRequired && (
              <button
                type="button"
                onClick={onClose}
                aria-label="닫기"
                className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-[#5B6E8C] hover:bg-[#DCE7F7] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>

          {error && (
            <div
              role="alert"
              className="mb-4 px-4 py-3 rounded-2xl bg-[#FCECEE] border border-[#E5B4BC] text-xs font-medium text-[#B44352]"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Avatar Preview & Upload */}
            <div className="flex flex-col items-center gap-2.5 py-2">
              <MemberAvatar
                avatarDataUrl={avatarDataUrl}
                nickname={nickname || '나'}
                colorHex={selectedColorHex}
                size="lg"
                previewUrl={previewUrl}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploading}
                className="min-h-[40px] px-4 rounded-xl bg-white border border-[#9EB3D4] text-xs font-medium text-[#192A51] hover:bg-[#F7FAFF] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4" />
                <span>{uploading ? '업로드 중...' : '프로필 이미지 선택'}</span>
              </button>
            </div>

            {/* Nickname */}
            <div>
              <label
                htmlFor="profile-nickname"
                className="block text-xs font-semibold text-[#384C6E] mb-1.5"
              >
                닉네임 (최대 24자)
              </label>
              <input
                id="profile-nickname"
                type="text"
                maxLength={VALIDATION.NICKNAME_MAX}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="방에서 부를 이름"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#9EB3D4] bg-white text-sm text-[#192A51] focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
              />
            </div>

            {/* Birthday Month / Day */}
            <div>
              <span className="block text-xs font-semibold text-[#384C6E] mb-1.5">
                생일 (월 / 일)
              </span>
              <div className="grid grid-cols-2 gap-3">
                <select
                  aria-label="생일 월"
                  value={birthdayMonth}
                  onChange={(e) => setBirthdayMonth(Number(e.target.value))}
                  className="min-h-[44px] px-3 rounded-xl border border-[#9EB3D4] bg-white text-sm text-[#192A51] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
                >
                  {MONTHS.map((m) => (
                    <option key={m} value={m}>
                      {m}월
                    </option>
                  ))}
                </select>
                <select
                  aria-label="생일 일"
                  value={birthdayDay}
                  onChange={(e) => setBirthdayDay(Number(e.target.value))}
                  className="min-h-[44px] px-3 rounded-xl border border-[#9EB3D4] bg-white text-sm text-[#192A51] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
                >
                  {dayOptions.map((d) => (
                    <option key={d} value={d}>
                      {d}일
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Free Color Picker + Similarity Prevention + Auto-Contrast Info */}
            <div className="bg-white rounded-2xl border border-[#B8CBE6] p-4 space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#192A51] inline-flex items-center gap-1.5">
                  <Palette className="w-3.5 h-3.5 text-[#3B639C]" />
                  <span>상징색 자유 선택</span>
                </span>
                <span className="text-[11px] text-[#5B6E8C]">
                  {isBrightColor ? '밝은 색 · 글자 어둡게 자동 적용' : '어두운 색 · 글자 흰색 자동 적용'}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <label className="relative flex items-center justify-center w-14 h-12 rounded-xl border border-[#8CA3C7] overflow-hidden cursor-pointer shrink-0 shadow-xs">
                  <input
                    type="color"
                    aria-label="상징색 컬러 피커"
                    value={selectedColorHex}
                    onChange={(e) => {
                      setSelectedColorHex(e.target.value.toUpperCase());
                      setError(null);
                    }}
                    className="absolute inset-0 w-[150%] h-[150%] -top-2 -left-2 cursor-pointer border-0 p-0"
                  />
                </label>
                <div className="flex-1">
                  <input
                    type="text"
                    aria-label="상징색 HEX 코드"
                    maxLength={7}
                    value={hexInput}
                    onChange={(e) => handleHexTextChange(e.target.value)}
                    placeholder="#2E67A3"
                    className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#B8CBE6] bg-[#F6FAFF] font-mono-code text-sm text-[#192A51] focus:outline-none focus:border-[#192A51]"
                  />
                </div>
                {/* Contrast badge preview */}
                <div
                  className="w-12 h-12 rounded-xl flex items-center justify-center font-bold text-sm shrink-0 border border-[#B8CBE6]/70"
                  style={{ backgroundColor: selectedColorHex, color: autoContrastText }}
                  title="프로필 글자 색상 미리보기"
                >
                  {(nickname || '나').trim().charAt(0)}
                </div>
              </div>

              {/* Quick Swatches */}
              <div>
                <div className="text-[11px] text-[#5B6E8C] mb-1.5">추천 전통색 바로 고르기</div>
                <div className="grid grid-cols-8 gap-1.5">
                  {QUICK_COLOR_SWATCHES.map((swatch) => {
                    const conflict = findSimilarUsedColor(swatch.hex, otherUsedColors);
                    const isSelected = selectedColorHex === swatch.hex;
                    const iconColor = getContrastTextColor(swatch.hex);

                    return (
                      <button
                        key={swatch.hex}
                        type="button"
                        disabled={Boolean(conflict)}
                        onClick={() => {
                          setSelectedColorHex(swatch.hex);
                          setError(null);
                        }}
                        title={
                          conflict
                            ? `${conflict.nickname}님의 색과 비슷해 선택할 수 없습니다`
                            : swatch.name
                        }
                        className={`h-9 rounded-lg flex items-center justify-center transition-transform border border-black/10 ${
                          conflict
                            ? 'opacity-30 cursor-not-allowed'
                            : 'cursor-pointer hover:scale-105'
                        } ${isSelected ? 'ring-2 ring-offset-1 ring-[#192A51]' : ''}`}
                        style={{ backgroundColor: swatch.hex, color: iconColor }}
                      >
                        {isSelected && <Check className="w-4 h-4 stroke-[2.5]" />}
                        {conflict && <Lock className="w-3.5 h-3.5" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Similarity warning */}
              {similarConflict && (
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-[#FCECEE] border border-[#E5B4BC] text-[11px] text-[#B44352]">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    <strong>{similarConflict.nickname}</strong>님이 사용 중인 색상(
                    <span className="font-mono-code">{similarConflict.colorHex}</span>)과 똑같거나
                    거의 비슷해 선택할 수 없습니다.
                  </span>
                </div>
              )}

              {/* Other members' used colors */}
              {otherUsedColors.length > 0 && (
                <div className="pt-2 border-t border-[#E1EAF7]">
                  <div className="text-[11px] text-[#5B6E8C] mb-1.5">
                    다른 멤버가 사용 중인 색 (동일·유사색 제외)
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {otherUsedColors.map((entry) => (
                      <span
                        key={entry.uid}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F3F7FD] border border-[#CBD8EC] text-[11px] text-[#384C6E]"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-black/10"
                          style={{ backgroundColor: entry.colorHex }}
                        />
                        <span>{entry.nickname}</span>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={saving || uploading || Boolean(similarConflict)}
              className="w-full min-h-[48px] rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] disabled:opacity-45 transition-colors cursor-pointer"
            >
              {saving ? '저장 중...' : isRequired ? '프로필 완료하고 입장하기' : '변경 사항 저장'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
