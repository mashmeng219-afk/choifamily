import { useRef, useState, type ChangeEvent } from 'react';
import { ImagePlus, Upload, X } from 'lucide-react';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { compressStoryPhotoUnder700KB } from '../lib/imageCompress';
import { uploadMemberStory } from '../lib/roomService';
import type { RoomMember } from '../lib/types';
import { SaekdongStrip } from './SaekdongStrip';

interface StoryUploadModalProps {
  roomId: string;
  currentMember: RoomMember;
  onClose: () => void;
}

export function StoryUploadModal({ roomId, currentMember, onClose }: StoryUploadModalProps) {
  const [compressedDataUrl, setCompressedDataUrl] = useState<string | null>(null);
  const [compressedSizeKB, setCompressedSizeKB] = useState<number>(0);
  const [compressing, setCompressing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError('사진 파일만 지원됩니다. 이미지 파일을 선택해 주세요.');
      return;
    }

    setCompressing(true);
    setError(null);
    try {
      const result = await compressStoryPhotoUnder700KB(file);
      setCompressedDataUrl(result.dataUrl);
      setCompressedSizeKB(result.sizeKB);
    } catch (err) {
      setError(toKoreanErrorMessage(err, '이미지 압축에 실패했습니다.'));
      setCompressedDataUrl(null);
    } finally {
      setCompressing(false);
    }
  };

  const handlePublish = async () => {
    if (!compressedDataUrl) return;
    setUploading(true);
    setError(null);
    try {
      await uploadMemberStory(
        roomId,
        currentMember.uid,
        currentMember.nickname,
        currentMember.colorHex,
        compressedDataUrl,
      );
      onClose();
    } catch (err) {
      setError(toKoreanErrorMessage(err, '스토리 업로드에 실패했습니다.'));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/55 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-upload-title"
    >
      <div className="w-full sm:max-w-md bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden">
        <SaekdongStrip className="h-1.5" />

        <div className="p-6">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2
                id="story-upload-title"
                className="font-display text-lg font-bold text-[#192A51]"
              >
                사진 스토리 올리기
              </h2>
              <p className="text-xs text-[#5B6E8C] mt-0.5">
                사진만 지원되며 700KB 이하로 자동 압축 후 24시간 뒤 사라집니다.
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

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFilePick}
            className="hidden"
          />

          {compressedDataUrl ? (
            <div className="space-y-4">
              <div className="relative rounded-2xl overflow-hidden bg-[#192A51] aspect-[9/12] max-h-[380px] mx-auto flex items-center justify-center">
                <img
                  src={compressedDataUrl}
                  alt="스토리 미리보기"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="flex items-center justify-between text-xs text-[#5B6E8C] px-1">
                <span className="tabular-nums">압축 크기: {compressedSizeKB}KB / 700KB</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[#192A51] font-semibold hover:underline cursor-pointer"
                >
                  다른 사진 선택
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handlePublish()}
                disabled={uploading}
                className="w-full min-h-[48px] rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                <span>{uploading ? '올리는 중...' : '스토리 올리기'}</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={compressing}
              className="w-full min-h-[220px] rounded-2xl border-2 border-dashed border-[#9EB3D4] hover:border-[#192A51] bg-white/80 flex flex-col items-center justify-center gap-3 p-6 transition-colors cursor-pointer"
            >
              <div className="w-12 h-12 rounded-2xl bg-[#EFF5FC] border border-[#B8CBE6] flex items-center justify-center text-[#192A51] shadow-xs">
                <ImagePlus className="w-6 h-6" />
              </div>
              <div className="text-center">
                <p className="text-sm font-semibold text-[#192A51]">
                  {compressing ? '사진을 압축하는 중...' : '사진 선택하기'}
                </p>
                <p className="text-xs text-[#5B6E8C] mt-1">JPG, PNG, WebP 사진 파일만 가능</p>
              </div>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
