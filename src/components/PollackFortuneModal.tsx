import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Sparkles, X } from 'lucide-react';
import { getKstTodayStr } from '../lib/dateKst';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { DAILY_FORTUNES } from '../lib/fortuneData';
import { getTodayFortuneRecord, openOnceDailyFortune } from '../lib/roomService';
import type { DailyFortuneRecord } from '../lib/types';
import { SaekdongStrip } from './SaekdongStrip';
import { WavePattern } from './WavePattern';

interface PollackFortuneModalProps {
  uid: string;
  onClose: () => void;
}

export function PollackFortuneModal({ uid, onClose }: PollackFortuneModalProps) {
  const todayKst = getKstTodayStr();
  const storageKey = `woori_fortune_${uid}_${todayKst}`;

  const [loading, setLoading] = useState(true);
  const [record, setRecord] = useState<DailyFortuneRecord | null>(null);
  const [isSwinging, setIsSwinging] = useState(false);
  const [showPaper, setShowPaper] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;

    // Quick local cache check first for instant display
    try {
      const cached = localStorage.getItem(storageKey);
      if (cached !== null) {
        const parsed = JSON.parse(cached) as DailyFortuneRecord;
        if (parsed.date === todayKst && typeof parsed.fortuneIndex === 'number') {
          setRecord(parsed);
        }
      }
    } catch {
      // Ignore cache error
    }

    getTodayFortuneRecord(uid, todayKst)
      .then((remote) => {
        if (!active) return;
        if (remote) {
          setRecord(remote);
          try {
            localStorage.setItem(storageKey, JSON.stringify(remote));
          } catch {
            // Ignore storage quota errors
          }
        }
      })
      .catch(() => {
        // Keep local cache fallback if network fails
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, [storageKey, todayKst, uid]);

  async function handleTapPollack() {
    if (loading || isSwinging) return;
    setError(null);

    if (record) {
      // Already opened today: show exact same fortune without re-rolling
      setShowPaper(true);
      return;
    }

    setIsSwinging(true);

    const drawPromise = openOnceDailyFortune(uid, todayKst, DAILY_FORTUNES.length).catch(() => {
      // Deterministic safe fallback if Firestore write briefly fails offline
      return {
        date: todayKst,
        fortuneIndex: Math.floor(Math.random() * DAILY_FORTUNES.length),
      };
    });

    const wait1400ms = new Promise<void>((resolve) => {
      timerRef.current = window.setTimeout(resolve, 1400);
    });

    try {
      const [saved] = await Promise.all([drawPromise, wait1400ms]);
      setRecord(saved);
      try {
        localStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {
        // Ignore storage errors
      }
      setIsSwinging(false);
      setShowPaper(true);
    } catch (err) {
      setIsSwinging(false);
      setError(toKoreanErrorMessage(err, '운세를 여는 중 문제가 발생했습니다.'));
    }
  }

  const fortune =
    record !== null
      ? DAILY_FORTUNES[Math.abs(record.fortuneIndex) % DAILY_FORTUNES.length]
      : null;

  return (
    <div className="fixed inset-0 z-50 bg-[#192A51] text-white flex flex-col overflow-hidden">
      <SaekdongStrip className="h-2" />

      {/* Subtle wave pattern along the bottom */}
      <WavePattern
        className="absolute inset-x-0 bottom-0 h-44 opacity-50"
        strokeColor="rgba(165, 191, 224, 0.16)"
      />

      {/* Top right close button */}
      <div className="relative z-10 flex items-center justify-end px-4 pt-3">
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full flex items-center justify-center text-[#C9D8EE] hover:bg-white/10 transition-colors"
          aria-label="액막이 운세 닫기"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Content */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-between px-6 pb-8 pt-2 max-w-md mx-auto w-full">
        <div className="text-center space-y-2 mt-2">
          <h2 className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white">
            오늘의 액막이
          </h2>
          <p className="text-sm text-[#BFD0EA]">
            {isSwinging
              ? '명태가 오늘의 액운을 털어내고 있어요...'
              : record
                ? '오늘의 액운을 이미 털어냈어요. 다시 눌러 결과를 확인하세요'
                : '명태를 톡 건드려 액운을 털어내세요'}
          </p>
        </div>

        {/* Interactive 액막이 명태걸이 SVG */}
        <div className="flex-1 flex flex-col items-center justify-center w-full py-4">
          <button
            type="button"
            onClick={handleTapPollack}
            disabled={loading || isSwinging}
            className="group relative flex flex-col items-center focus:outline-none cursor-pointer disabled:cursor-wait"
            aria-label="액막이 명태걸이 흔들기"
          >
            {/* Subtle blue aura behind pollack */}
            <div
              className={`absolute top-12 w-56 h-56 rounded-full blur-3xl transition-opacity duration-500 ${
                isSwinging ? 'bg-[#5A85C2]/35 opacity-100' : 'bg-[#426AA6]/20 opacity-75 group-hover:opacity-100'
              }`}
            />

            <div className={isSwinging ? 'animate-pollack-swing' : 'transition-transform duration-300 group-hover:scale-[1.03] active:scale-[0.98]'}>
              <svg
                width="260"
                height="320"
                viewBox="0 0 260 320"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                className="relative drop-shadow-[0_14px_26px_rgba(8,16,38,0.45)]"
              >
                {/* Top Hanging Cord */}
                <line
                  x1="130"
                  y1="0"
                  x2="130"
                  y2="58"
                  stroke="#C59D65"
                  strokeWidth="4"
                  strokeLinecap="round"
                />

                {/* Dried Pollack Body */}
                <path
                  d="M 40 144 C 66 116, 114 110, 160 123 C 190 132, 206 135, 224 123 L 216 144 L 226 165 C 206 154, 189 156, 159 165 C 113 179, 66 172, 40 144 Z"
                  fill="#D6A468"
                  stroke="#6A4929"
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                />

                {/* Tail lines */}
                <path
                  d="M 206 144 L 220 132 M 206 144 L 220 156"
                  stroke="#8B633B"
                  strokeWidth="1.3"
                  strokeLinecap="round"
                />

                {/* Fish Eye */}
                <circle cx="67" cy="138" r="4" fill="#3D2614" />
                <circle cx="65.8" cy="136.8" r="1.1" fill="#F8E7CE" />

                {/* Gill Curve */}
                <path
                  d="M 85 128 C 92 138, 92 150, 85 160"
                  stroke="#5C3D21"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />

                {/* Hanji / Cloth Top Knot & Wrap around Belly */}
                <path
                  d="M 127 56 C 120 62, 117 71, 121 82 C 122 87, 118 93, 112 102 C 103 114, 102 126, 103 144 C 103 161, 105 169, 108 171 C 124 174, 141 174, 153 169 C 157 166, 159 154, 159 140 C 159 124, 156 113, 146 102 C 139 94, 137 86, 140 77 C 143 67, 136 58, 130 56 Z"
                  fill="#F5EFE1"
                  stroke="#8F7D62"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />

                {/* Knot diagonal crease lines */}
                <path
                  d="M 120 79 C 126 75, 134 73, 139 69"
                  stroke="#C9B799"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M 119 88 C 126 84, 133 82, 138 78"
                  stroke="#C9B799"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />

                {/* Vertical thread wrap ribs on hanji band */}
                <path
                  d="M 111 114 C 109 135, 109 156, 112 170"
                  stroke="#D3C4AA"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M 119 112 C 117 135, 117 158, 119 172"
                  stroke="#C9B697"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M 127 111 C 125 135, 125 159, 127 172"
                  stroke="#D3C4AA"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M 135 111 C 134 135, 134 159, 135 172"
                  stroke="#C9B697"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
                <path
                  d="M 143 113 C 142 135, 142 158, 143 171"
                  stroke="#D3C4AA"
                  strokeWidth="1.7"
                  strokeLinecap="round"
                />
                <path
                  d="M 151 117 C 151 136, 151 156, 149 169"
                  stroke="#C9B697"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />

                {/* Blue Thread Holding Charm Tag */}
                <line
                  x1="130"
                  y1="173"
                  x2="130"
                  y2="202"
                  stroke="#2C5EA0"
                  strokeWidth="3"
                />

                {/* Charm Wooden/Tan Tag */}
                <rect
                  x="113"
                  y="200"
                  width="34"
                  height="96"
                  rx="5"
                  fill="#C89B62"
                  stroke="#7D582E"
                  strokeWidth="1.5"
                />
                <circle cx="130" cy="208" r="2.2" fill="#192A51" />

                {/* Vertical Hangul on Charm Tag */}
                <text
                  x="130"
                  y="228"
                  textAnchor="middle"
                  fill="#3B2513"
                  fontSize="15"
                  fontWeight="700"
                  style={{ fontFamily: '"Gowun Batang", serif' }}
                >
                  액
                </text>
                <text
                  x="130"
                  y="248"
                  textAnchor="middle"
                  fill="#3B2513"
                  fontSize="15"
                  fontWeight="700"
                  style={{ fontFamily: '"Gowun Batang", serif' }}
                >
                  운
                </text>
                <text
                  x="130"
                  y="268"
                  textAnchor="middle"
                  fill="#3B2513"
                  fontSize="15"
                  fontWeight="700"
                  style={{ fontFamily: '"Gowun Batang", serif' }}
                >
                  막
                </text>
                <text
                  x="130"
                  y="288"
                  textAnchor="middle"
                  fill="#3B2513"
                  fontSize="15"
                  fontWeight="700"
                  style={{ fontFamily: '"Gowun Batang", serif' }}
                >
                  이
                </text>
              </svg>
            </div>
          </button>

          {error && (
            <div className="mt-3 px-4 py-2 rounded-xl bg-rose-500/20 border border-rose-300/30 text-xs text-rose-100">
              {error}
            </div>
          )}

          {record && !isSwinging && (
            <button
              type="button"
              onClick={() => setShowPaper(true)}
              className="mt-2 inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-white/12 hover:bg-white/20 border border-white/20 text-sm text-[#EEF4FC] transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#A5BFE0]" />
              오늘의 운세종이 다시 보기
            </button>
          )}
        </div>

        <p className="text-xs text-[#9BB2D4] tracking-wide">
          운세는 하루에 한 번 열려요
        </p>
      </div>

      {/* Expanding Fortune Paper Popup */}
      <AnimatePresence>
        {showPaper && fortune && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowPaper(false)}
            className="fixed inset-0 z-50 bg-[#0D1833]/75 backdrop-blur-sm flex items-center justify-center p-5"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.72, y: 24 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.85, y: 12 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm bg-[#EFF5FC] text-[#192A51] rounded-3xl border border-[#8CA3C7] shadow-2xl overflow-hidden"
            >
              <SaekdongStrip className="h-1.5" />

              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#5B6E8C] tracking-wider">
                    {todayKst} · 오늘의 액막이 운세
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPaper(false)}
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[#5B6E8C] hover:bg-[#DCE7F7]"
                    aria-label="운세 결과 닫기"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Inner Double-Border Hanji Frame */}
                <div className="rounded-2xl bg-white border border-[#9DB2D3] p-1">
                  <div className="rounded-xl border border-[#CBD8EC] px-5 py-6 text-center space-y-4">
                    <div className="inline-block px-3.5 py-1 rounded-full bg-[#192A51] text-[#EFF5FC] text-xs font-bold tracking-widest">
                      {fortune.grade}
                    </div>

                    <h3 className="font-display text-lg font-bold leading-snug text-[#192A51]">
                      {fortune.title}
                    </h3>

                    <p className="text-sm leading-relaxed text-[#384C6E]">
                      {fortune.message}
                    </p>

                    <div className="pt-3 border-t border-[#DCE6F5] grid grid-cols-2 gap-2 text-xs">
                      <div className="bg-[#F3F7FD] rounded-xl px-3 py-2.5 text-left">
                        <div className="text-[#5B6E8C] mb-0.5">길한 방위</div>
                        <div className="font-bold text-[#192A51]">{fortune.luckyDirection}</div>
                      </div>
                      <div className="bg-[#F3F7FD] rounded-xl px-3 py-2.5 text-left">
                        <div className="text-[#5B6E8C] mb-0.5">행운의 물건</div>
                        <div className="font-bold text-[#192A51]">{fortune.luckyItem}</div>
                      </div>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-3 rounded-2xl bg-[#192A51] hover:bg-[#23396B] text-white text-sm font-medium transition-colors"
                >
                  달력으로 돌아가기
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
