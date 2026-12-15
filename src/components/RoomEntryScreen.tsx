import { useState, type FormEvent } from 'react';
import { signOut, type User } from 'firebase/auth';
import { ArrowRight, LogOut, Plus } from 'lucide-react';
import { DEFAULT_ROOM_NAME } from '../lib/constants';
import { toKoreanErrorMessage } from '../lib/errorMessages';
import { auth } from '../lib/firebase';
import { createRoomAndJoin, verifyInviteAndJoinRoom } from '../lib/roomService';
import type { JoinedRoomSummary } from '../lib/types';
import { PWAInstallButton } from './PWAInstallButton';
import { SaekdongStrip } from './SaekdongStrip';
import { WavePattern } from './WavePattern';

interface RoomEntryScreenProps {
  user: User;
  initialInviteCode: string;
  joinedRooms: JoinedRoomSummary[];
  onEnterRoom: (roomId: string, newlyCreatedInviteCode?: string) => void;
}

export function RoomEntryScreen({
  user,
  initialInviteCode,
  joinedRooms,
  onEnterRoom,
}: RoomEntryScreenProps) {
  const [tab, setTab] = useState<'join' | 'create'>('join');
  const [inviteCode, setInviteCode] = useState(initialInviteCode);
  const [roomName, setRoomName] = useState(DEFAULT_ROOM_NAME);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!inviteCode.trim()) {
      setError('초대 코드를 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const roomId = await verifyInviteAndJoinRoom(user, inviteCode);
      onEnterRoom(roomId);
    } catch (err) {
      setError(toKoreanErrorMessage(err, '입장에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!roomName.trim()) {
      setError('방 이름을 입력해 주세요.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const result = await createRoomAndJoin(user, roomName);
      onEnterRoom(result.roomId, result.inviteCode);
    } catch (err) {
      setError(toKoreanErrorMessage(err, '방 생성에 실패했습니다.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#192A51] relative flex flex-col overflow-hidden">
      <SaekdongStrip className="h-2 relative z-20" />

      <WavePattern
        className="absolute inset-x-0 bottom-0 h-44"
        strokeColor="rgba(165, 191, 224, 0.22)"
      />

      {/* Minimal top user bar */}
      <header className="relative z-10 w-full max-w-md mx-auto px-5 pt-3 flex items-center justify-between text-xs text-[#C5D5EE] gap-2">
        <span className="truncate max-w-[160px]">{user.displayName || user.email}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="dark" />
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="min-h-[38px] px-2.5 inline-flex items-center gap-1 rounded-xl hover:bg-white/10 text-[#C5D5EE] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>로그아웃</span>
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 pb-10 pt-2 gap-4">
        {/* Arch Entry Card */}
        <div className="w-full max-w-[380px] bg-[#EFF5FC] rounded-t-[180px] rounded-b-[28px] p-1.5 border border-[#8CA3C7] shadow-2xl">
          <div className="rounded-t-[174px] rounded-b-[22px] border border-[#B8CBE6] px-6 sm:px-8 pt-14 pb-8 flex flex-col items-center">
            <h1 className="font-display text-[32px] font-bold tracking-tight text-[#192A51] mb-2.5 text-center">
              CHOI Family
            </h1>
            <p className="text-sm text-[#4F6383] leading-relaxed text-center mb-7">
              초대받은 사람만 들어오는
              <br />
              우리끼리의 사랑방
            </p>

            {/* Mode Switch */}
            <div className="w-full grid grid-cols-2 gap-1 p-1 bg-[#DFEAFA] rounded-xl mb-5 border border-[#C6D6ED]">
              <button
                type="button"
                onClick={() => {
                  setTab('join');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  tab === 'join'
                    ? 'bg-white text-[#192A51] shadow-xs'
                    : 'text-[#5B6E8C] hover:text-[#192A51]'
                }`}
              >
                초대 코드 입력
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('create');
                  setError(null);
                }}
                className={`min-h-[38px] rounded-lg text-xs font-medium transition-all cursor-pointer ${
                  tab === 'create'
                    ? 'bg-white text-[#192A51] shadow-xs'
                    : 'text-[#5B6E8C] hover:text-[#192A51]'
                }`}
              >
                새 방 만들기
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="w-full mb-4 px-4 py-3 rounded-xl bg-[#FCECEE] border border-[#E5B4BC] text-xs font-medium text-[#B44352]"
              >
                {error}
              </div>
            )}

            {tab === 'join' ? (
              <form onSubmit={handleJoinSubmit} className="w-full space-y-3.5">
                <div>
                  <label
                    htmlFor="invite-code-input"
                    className="block text-center text-xs font-medium text-[#4F6383] mb-2"
                  >
                    초대 코드
                  </label>
                  <input
                    id="invite-code-input"
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="코드 입력"
                    autoComplete="off"
                    spellCheck={false}
                    className="w-full min-h-[48px] px-4 rounded-2xl border border-[#7D93B8] bg-white text-center font-mono-code text-base tracking-wider text-[#192A51] placeholder:font-sans placeholder:text-[#98AAC6] placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>{submitting ? '확인 중...' : '입장하기'}</span>
                </button>
              </form>
            ) : (
              <form onSubmit={handleCreateSubmit} className="w-full space-y-3.5">
                <div>
                  <label
                    htmlFor="room-name-input"
                    className="block text-center text-xs font-medium text-[#4F6383] mb-2"
                  >
                    새 달력 방 이름
                  </label>
                  <input
                    id="room-name-input"
                    type="text"
                    maxLength={40}
                    value={roomName}
                    onChange={(e) => setRoomName(e.target.value)}
                    placeholder="선장혜제나"
                    className="w-full min-h-[48px] px-4 rounded-2xl border border-[#7D93B8] bg-white text-center text-sm text-[#192A51] placeholder:text-[#98AAC6] focus:outline-none focus:ring-2 focus:ring-[#192A51]/20 focus:border-[#192A51]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full min-h-[48px] px-5 rounded-2xl bg-[#192A51] text-white text-sm font-medium hover:bg-[#23396B] disabled:opacity-60 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{submitting ? '생성 중...' : '새 방 만들기'}</span>
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Previously Joined Rooms */}
        {joinedRooms.length > 0 && (
          <div className="w-full max-w-[380px] bg-[#EFF5FC]/95 border border-[#8CA3C7] rounded-3xl p-4 shadow-lg">
            <h2 className="text-xs font-semibold text-[#4F6383] px-2 mb-2">참여 중인 달력 방</h2>
            <div className="space-y-1">
              {joinedRooms.map((room) => (
                <button
                  key={room.roomId}
                  type="button"
                  onClick={() => onEnterRoom(room.roomId)}
                  className="w-full min-h-[44px] py-2 px-3 bg-white hover:bg-[#F7FAFF] border border-[#CFDDF0] flex items-center justify-between text-left rounded-2xl transition-colors cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#192A51] truncate">
                    {room.roomName}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#5B6E8C] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
