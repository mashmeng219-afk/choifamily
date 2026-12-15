import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { SaekdongStrip } from './SaekdongStrip';

interface PWAInstallButtonProps {
  variant?: 'light' | 'dark';
}

export function PWAInstallButton({ variant = 'light' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === 'dark'
      ? 'min-h-[34px] px-2.5 rounded-full bg-white/12 hover:bg-white/20 text-[#EEF4FC] border border-white/20 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer'
      : 'min-h-[34px] px-2.5 rounded-full border border-[#9EB3D4] bg-white/80 hover:bg-white text-xs font-medium text-[#192A51] inline-flex items-center gap-1 transition-colors cursor-pointer';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={buttonClasses}>
        <Download className="w-3 h-3" />
        <span>앱 설치</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button type="button" onClick={() => setShowIOSGuide(true)} className={buttonClasses}>
          <Share className="w-3 h-3" />
          <span>홈 화면 추가</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/55 backdrop-blur-xs p-0 sm:p-4"
            onClick={() => setShowIOSGuide(false)}
            role="dialog"
            aria-modal="true"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-sm bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden text-[#192A51]"
            >
              <SaekdongStrip className="h-1.5" />
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-lg font-bold">아이폰 홈 화면에 추가</h3>
                  <button
                    type="button"
                    onClick={() => setShowIOSGuide(false)}
                    aria-label="닫기"
                    className="w-9 h-9 rounded-full flex items-center justify-center text-[#5B6E8C] hover:bg-[#DFEAFA] cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <ol className="text-sm text-[#384C6E] space-y-2 leading-relaxed">
                  <li>
                    1. Safari 하단의 <strong>공유(Share)</strong> 버튼을 눌러 주세요.
                  </li>
                  <li>
                    2. 메뉴에서 <strong>홈 화면에 추가</strong>를 선택하면 CHOI Family 앱 아이콘이
                    생성됩니다.
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-full min-h-[44px] rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] cursor-pointer"
                >
                  확인
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-full bg-[#192A51] border border-[#8CA3C7] px-3.5 py-2 text-xs font-medium text-[#EEF4FC] shadow-lg">
      <span className="h-2 w-2 rounded-full bg-[#A5BFE0] animate-pulse" />
      <span>오프라인 상태 · 캐시된 화면을 보고 있습니다</span>
    </div>
  );
}
