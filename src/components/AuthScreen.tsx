import { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Lock, Users } from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { SaekdongStrip } from './SaekdongStrip';
import { WavePattern } from './WavePattern';

interface AuthScreenProps {
  pendingInviteCode: string;
}

export function AuthScreen({ pendingInviteCode }: AuthScreenProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleLogin = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '로그인 중 오류가 발생했습니다.';
      if (msg.includes('popup-closed-by-user')) {
        setError('로그인 창이 닫혔습니다. 다시 시도해 주세요.');
      } else {
        setError('Google 로그인에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#192A51] relative flex flex-col overflow-hidden">
      <SaekdongStrip className="h-2 relative z-20" />

      <WavePattern
        className="absolute inset-x-0 bottom-0 h-44"
        strokeColor="rgba(165, 191, 224, 0.22)"
      />

      <main className="relative z-10 flex-1 flex items-center justify-center px-5 py-8">
        {/* Outer Arch Card */}
        <div className="w-full max-w-[380px] bg-[#EFF5FC] rounded-t-[180px] rounded-b-[28px] p-1.5 border border-[#8CA3C7] shadow-2xl">
          {/* Inner Hairline Arch Frame */}
          <div className="rounded-t-[174px] rounded-b-[22px] border border-[#B8CBE6] px-6 sm:px-8 pt-16 pb-9 flex flex-col items-center text-center">
            <h1 className="font-display text-[32px] font-bold tracking-tight text-[#192A51] mb-3">
              CHOI Family
            </h1>
            <p className="text-sm text-[#4F6383] leading-relaxed mb-8">
              초대받은 사람만 들어오는
              <br />
              우리끼리의 사랑방
            </p>

            {pendingInviteCode && (
              <div className="w-full mb-5 px-4 py-3 rounded-2xl bg-white border border-[#B8CBE6] text-xs text-[#384C6E] leading-relaxed">
                초대 링크가 감지되었습니다. 로그인하면 코드{' '}
                <span className="font-mono-code font-semibold text-[#192A51]">
                  {pendingInviteCode}
                </span>
                가 자동 입력됩니다.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="w-full mb-4 px-4 py-3 rounded-2xl bg-[#FCECEE] border border-[#E5B4BC] text-xs font-medium text-[#B44352]"
              >
                {error}
              </div>
            )}

            <button
              type="button"
              onClick={handleGoogleLogin}
              disabled={loading}
              className="w-full min-h-[50px] px-5 py-3 rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] active:scale-[0.99] disabled:opacity-60 transition-all flex items-center justify-center gap-2.5 cursor-pointer shadow-sm"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                />
              </svg>
              <span>{loading ? '로그인 중...' : 'Google 계정으로 시작하기'}</span>
            </button>

            <div className="w-full mt-8 pt-5 border-t border-[#CFDDF0] flex items-center justify-center gap-5 text-[11px] text-[#5B6E8C]">
              <span className="inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                서버 코드 검증
              </span>
              <span className="inline-flex items-center gap-1">
                <Users className="w-3 h-3" />
                멤버 전용 접근
              </span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
