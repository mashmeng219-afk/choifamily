import { useState, type FormEvent } from 'react';
import { motion } from 'motion/react';
import { Cake, Pencil, Plus, Trash2, X } from 'lucide-react';
import { REACTION_EMOJIS, VALIDATION, type ReactionEmojiKey } from '../lib/constants';
import { formatKoreanDateDetail } from '../lib/dateKst';
import {
  createCalendarEvent,
  createDayMemo,
  deleteCalendarEvent,
  deleteDayMemo,
  toggleDayReaction,
  updateCalendarEvent,
  updateDayMemo,
} from '../lib/roomService';
import type {
  CalendarEvent,
  DayMemo,
  DayReaction,
  KoreanHoliday,
  RoomMember,
} from '../lib/types';
import { SaekdongStrip } from './SaekdongStrip';

interface DateDetailModalProps {
  roomId: string;
  dateStr: string;
  currentMember: RoomMember;
  roomOwnerId: string;
  membersByUid: Map<string, RoomMember>;
  holidays: KoreanHoliday[];
  birthdayMembers: RoomMember[];
  events: CalendarEvent[];
  memos: DayMemo[];
  reactions: DayReaction[];
  onClose: () => void;
}

export function DateDetailModal({
  roomId,
  dateStr,
  currentMember,
  roomOwnerId,
  membersByUid,
  holidays,
  birthdayMembers,
  events,
  memos,
  reactions,
  onClose,
}: DateDetailModalProps) {
  // Event form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [eventTitle, setEventTitle] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [savingEvent, setSavingEvent] = useState(false);

  // Event inline edit state
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [confirmDeleteEventId, setConfirmDeleteEventId] = useState<string | null>(null);

  // Memo form state
  const [memoContent, setMemoContent] = useState('');
  const [savingMemo, setSavingMemo] = useState(false);
  const [editingMemoId, setEditingMemoId] = useState<string | null>(null);
  const [editMemoText, setEditMemoText] = useState('');
  const [confirmDeleteMemoId, setConfirmDeleteMemoId] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);

  const sortedEvents = [...events].sort((a, b) => {
    if (a.time && b.time) return a.time.localeCompare(b.time);
    if (a.time) return -1;
    if (b.time) return 1;
    return a.title.localeCompare(b.title);
  });

  const handleAddEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) {
      setError('일정 제목을 입력해 주세요.');
      return;
    }
    setSavingEvent(true);
    setError(null);
    try {
      await createCalendarEvent(
        roomId,
        currentMember.uid,
        currentMember.nickname,
        currentMember.colorHex,
        {
          date: dateStr,
          title: eventTitle,
          time: eventTime,
          description: eventDesc,
        },
      );
      setEventTitle('');
      setEventTime('');
      setEventDesc('');
      setShowAddForm(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : '일정 추가에 실패했습니다.');
    } finally {
      setSavingEvent(false);
    }
  };

  const startEditEvent = (ev: CalendarEvent) => {
    setEditingEventId(ev.id);
    setEditTitle(ev.title);
    setEditTime(ev.time);
    setEditDesc(ev.description);
    setConfirmDeleteEventId(null);
  };

  const handleSaveEditEvent = async (e: FormEvent, eventId: string) => {
    e.preventDefault();
    setSavingEvent(true);
    setError(null);
    try {
      await updateCalendarEvent(
        roomId,
        eventId,
        currentMember.nickname,
        currentMember.colorHex,
        {
          date: dateStr,
          title: editTitle,
          time: editTime,
          description: editDesc,
        },
      );
      setEditingEventId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '일정 수정에 실패했습니다.');
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (eventId: string) => {
    setError(null);
    try {
      await deleteCalendarEvent(roomId, eventId);
      setConfirmDeleteEventId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '일정 삭제에 실패했습니다.');
    }
  };

  const handleAddMemo = async (e: FormEvent) => {
    e.preventDefault();
    if (!memoContent.trim()) return;
    setSavingMemo(true);
    setError(null);
    try {
      await createDayMemo(
        roomId,
        currentMember.uid,
        currentMember.nickname,
        currentMember.colorHex,
        dateStr,
        memoContent,
      );
      setMemoContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : '메모 저장에 실패했습니다.');
    } finally {
      setSavingMemo(false);
    }
  };

  const handleSaveEditMemo = async (e: FormEvent, memoId: string) => {
    e.preventDefault();
    setSavingMemo(true);
    setError(null);
    try {
      await updateDayMemo(
        roomId,
        memoId,
        currentMember.nickname,
        currentMember.colorHex,
        editMemoText,
      );
      setEditingMemoId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '메모 수정에 실패했습니다.');
    } finally {
      setSavingMemo(false);
    }
  };

  const handleDeleteMemo = async (memoId: string) => {
    setError(null);
    try {
      await deleteDayMemo(roomId, memoId);
      setConfirmDeleteMemoId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '메모 삭제에 실패했습니다.');
    }
  };

  const handleToggleEmoji = async (emojiKey: ReactionEmojiKey) => {
    const mine = reactions.some((r) => r.emoji === emojiKey && r.uid === currentMember.uid);
    try {
      await toggleDayReaction(roomId, currentMember.uid, dateStr, emojiKey, mine);
    } catch (err) {
      setError(err instanceof Error ? err.message : '반응 업데이트에 실패했습니다.');
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#192A51]/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="detail-date-heading"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.9, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 16 }}
        transition={{ type: 'spring', stiffness: 360, damping: 28, mass: 0.85 }}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg bg-[#EFF5FC] rounded-t-3xl sm:rounded-3xl border border-[#8CA3C7] shadow-2xl max-h-[90vh] flex flex-col overflow-hidden"
      >
        <SaekdongStrip className="h-1.5" />

        {/* Header (IMG_4595) */}
        <div className="px-6 pt-5 pb-3 flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="detail-date-heading"
              className="font-display text-xl sm:text-2xl font-bold text-[#192A51] tabular-nums"
            >
              {formatKoreanDateDetail(dateStr)}
            </h2>
            {(holidays.length > 0 || birthdayMembers.length > 0) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs">
                {holidays.map((h) => (
                  <span key={`${h.date}-${h.name}`} className="font-semibold text-[#B44352]">
                    {h.name}
                    {h.isSubstitute && !h.name.includes('대체') ? ' (대체공휴일)' : ''}
                  </span>
                ))}
                {holidays.length > 0 && birthdayMembers.length > 0 && (
                  <span className="text-[#9BB0D1]" aria-hidden="true">
                    ·
                  </span>
                )}
                {birthdayMembers.map((bm) => (
                  <span
                    key={bm.uid}
                    className="inline-flex items-center gap-1 font-medium"
                    style={{ color: bm.colorHex || '#192A51' }}
                  >
                    <Cake className="w-3.5 h-3.5" />
                    <span>{bm.nickname} 생일</span>
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="상세 화면 닫기"
            className="min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center text-[#4F6383] hover:bg-[#DFEAFA] shrink-0 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-2 space-y-4">
          {error && (
            <div
              role="alert"
              className="px-4 py-3 rounded-2xl bg-[#FCECEE] border border-[#E5B4BC] text-xs font-medium text-[#B44352]"
            >
              {error}
            </div>
          )}

          {/* Section 1: Event Cards with vertical inner color stripe (IMG_4595) */}
          <section className="space-y-2.5">
            {sortedEvents.length === 0 ? (
              <div className="bg-white/75 border border-[#C6D6ED] rounded-2xl px-4 py-4 text-center text-xs text-[#6B80A3]">
                등록된 일정이 없습니다. 아래 버튼으로 첫 일정을 추가해 보세요.
              </div>
            ) : (
              sortedEvents.map((ev) => {
                const author = membersByUid.get(ev.authorId);
                const liveColor = author?.colorHex || ev.authorColorHex || '#192A51';
                const liveName = author?.nickname || ev.authorNickname;
                const canModify =
                  ev.authorId === currentMember.uid || roomOwnerId === currentMember.uid;

                if (editingEventId === ev.id) {
                  return (
                    <form
                      key={ev.id}
                      onSubmit={(e) => void handleSaveEditEvent(e, ev.id)}
                      className="p-3.5 rounded-2xl border border-[#8CA3C7] bg-white space-y-2.5"
                    >
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={VALIDATION.EVENT_TITLE_MAX}
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          placeholder="일정 제목"
                          className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-sm text-[#192A51]"
                        />
                        <input
                          type="time"
                          value={editTime}
                          onChange={(e) => setEditTime(e.target.value)}
                          className="w-28 min-h-[42px] px-2.5 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-xs text-[#192A51] tabular-nums"
                        />
                      </div>
                      <textarea
                        rows={2}
                        maxLength={VALIDATION.EVENT_DESC_MAX}
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        placeholder="상세 내용 (선택)"
                        className="w-full p-3 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-xs text-[#192A51] resize-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingEventId(null)}
                          className="min-h-[38px] px-3.5 rounded-xl text-xs font-medium text-[#5B6E8C] hover:bg-[#E3ECF8] cursor-pointer"
                        >
                          취소
                        </button>
                        <button
                          type="submit"
                          disabled={savingEvent}
                          className="min-h-[38px] px-4 rounded-xl bg-[#192A51] text-white text-xs font-medium hover:bg-[#23396B] cursor-pointer"
                        >
                          저장
                        </button>
                      </div>
                    </form>
                  );
                }

                return (
                  <div
                    key={ev.id}
                    className="bg-white border border-[#9BB0D1] rounded-2xl p-3.5 flex items-stretch justify-between gap-3 shadow-2xs"
                  >
                    <div className="flex items-stretch gap-3 min-w-0 flex-1">
                      {/* Vertical rounded symbolic stripe matching IMG_4595 */}
                      <span
                        className="w-1.5 rounded-full shrink-0 my-0.5"
                        style={{ backgroundColor: liveColor }}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1 py-0.5">
                        <p className="text-[15px] font-bold text-[#192A51] break-words leading-snug">
                          {ev.title}
                        </p>
                        <div className="mt-1 text-xs text-[#5B6E8C] tabular-nums flex items-center gap-1.5">
                          <span>{ev.time || '종일'}</span>
                          <span aria-hidden="true">·</span>
                          <span>{liveName}</span>
                        </div>
                        {ev.description && (
                          <p className="text-xs text-[#4F6383] mt-1.5 whitespace-pre-wrap break-words">
                            {ev.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {canModify && (
                      <div className="flex items-start gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEditEvent(ev)}
                          aria-label="일정 수정"
                          className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[#788DAE] hover:text-[#192A51] hover:bg-[#EFF5FC] cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {confirmDeleteEventId === ev.id ? (
                          <button
                            type="button"
                            onClick={() => void handleDeleteEvent(ev.id)}
                            className="min-h-[36px] px-2.5 rounded-xl bg-[#B44352] text-white text-[11px] font-medium cursor-pointer whitespace-nowrap"
                          >
                            삭제
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteEventId(ev.id)}
                            aria-label="일정 삭제"
                            className="min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center text-[#788DAE] hover:text-[#B44352] hover:bg-[#FCECEE] cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Toggleable Add Event Form */}
            {showAddForm && (
              <form
                onSubmit={handleAddEvent}
                className="p-4 rounded-2xl bg-white border border-[#8CA3C7] space-y-2.5 shadow-xs"
              >
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={VALIDATION.EVENT_TITLE_MAX}
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="새 일정 제목 입력"
                    autoFocus
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-sm text-[#192A51] placeholder:text-[#8CA3C7] focus:outline-none focus:border-[#192A51]"
                  />
                  <input
                    type="time"
                    aria-label="일정 시간"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-28 min-h-[42px] px-2.5 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-xs text-[#192A51] tabular-nums focus:outline-none focus:border-[#192A51]"
                  />
                </div>
                <textarea
                  rows={2}
                  maxLength={VALIDATION.EVENT_DESC_MAX}
                  value={eventDesc}
                  onChange={(e) => setEventDesc(e.target.value)}
                  placeholder="장소나 간단한 설명 (선택)"
                  className="w-full px-3 py-2 rounded-xl border border-[#B8CBE6] bg-[#F7FAFF] text-xs text-[#192A51] placeholder:text-[#8CA3C7] resize-none focus:outline-none focus:border-[#192A51]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddForm(false)}
                    className="min-h-[38px] px-3.5 rounded-xl text-xs font-medium text-[#5B6E8C] hover:bg-[#E3ECF8] cursor-pointer"
                  >
                    취소
                  </button>
                  <button
                    type="submit"
                    disabled={savingEvent || !eventTitle.trim()}
                    className="min-h-[38px] px-4 rounded-xl bg-[#192A51] text-white text-xs font-medium hover:bg-[#23396B] disabled:opacity-45 cursor-pointer"
                  >
                    {savingEvent ? '저장 중...' : '일정 저장'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Section 2: #E3ECF8 Memo Block (IMG_4595) */}
          <section className="rounded-2xl bg-[#E3ECF8] border border-[#CBD8EC] p-4 space-y-3">
            <h3 className="text-xs font-bold text-[#192A51]">메모</h3>

            {memos.length > 0 && (
              <div className="space-y-2">
                {memos.map((memo) => {
                  const author = membersByUid.get(memo.authorId);
                  const liveColor = author?.colorHex || memo.authorColorHex || '#192A51';
                  const liveName = author?.nickname || memo.authorNickname;
                  const canModify =
                    memo.authorId === currentMember.uid || roomOwnerId === currentMember.uid;

                  if (editingMemoId === memo.id) {
                    return (
                      <form
                        key={memo.id}
                        onSubmit={(e) => void handleSaveEditMemo(e, memo.id)}
                        className="p-2.5 rounded-xl bg-white border border-[#9EB3D4] space-y-2"
                      >
                        <textarea
                          rows={2}
                          maxLength={VALIDATION.MEMO_MAX}
                          value={editMemoText}
                          onChange={(e) => setEditMemoText(e.target.value)}
                          className="w-full p-2 rounded-lg border border-[#CBD8EC] bg-[#F7FAFF] text-xs text-[#192A51] resize-none"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingMemoId(null)}
                            className="px-3 py-1.5 rounded-lg text-xs text-[#5B6E8C] hover:bg-[#E3ECF8] cursor-pointer"
                          >
                            취소
                          </button>
                          <button
                            type="submit"
                            disabled={savingMemo}
                            className="px-3 py-1.5 rounded-lg bg-[#192A51] text-white text-xs font-medium cursor-pointer"
                          >
                            저장
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={memo.id}
                      className="flex items-start justify-between gap-2 text-sm text-[#2B3E5E]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-[#192A51] whitespace-pre-wrap break-words leading-relaxed">
                          {memo.content}
                        </p>
                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#5B6E8C]">
                          <span
                            className="w-2 h-2 rounded-full"
                            style={{ backgroundColor: liveColor }}
                          />
                          <span>{liveName}</span>
                        </div>
                      </div>
                      {canModify && (
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMemoId(memo.id);
                              setEditMemoText(memo.content);
                              setConfirmDeleteMemoId(null);
                            }}
                            aria-label="메모 수정"
                            className="p-1.5 rounded-lg text-[#6B80A3] hover:text-[#192A51] hover:bg-white/70 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {confirmDeleteMemoId === memo.id ? (
                            <button
                              type="button"
                              onClick={() => void handleDeleteMemo(memo.id)}
                              className="px-2 py-1 rounded-lg bg-[#B44352] text-white text-[11px] font-medium cursor-pointer"
                            >
                              삭제
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMemoId(memo.id)}
                              aria-label="메모 삭제"
                              className="p-1.5 rounded-lg text-[#6B80A3] hover:text-[#B44352] hover:bg-[#FCECEE] cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <form onSubmit={handleAddMemo} className="flex gap-2">
              <input
                type="text"
                maxLength={VALIDATION.MEMO_MAX}
                value={memoContent}
                onChange={(e) => setMemoContent(e.target.value)}
                placeholder="짧은 메모 남기기..."
                className="flex-1 min-h-[38px] px-3 rounded-xl border border-[#B8CBE6] bg-white text-xs text-[#192A51] placeholder:text-[#8CA3C7] focus:outline-none focus:border-[#192A51]"
              />
              <button
                type="submit"
                disabled={savingMemo || !memoContent.trim()}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#192A51] text-white text-xs font-medium hover:bg-[#23396B] disabled:opacity-40 shrink-0 cursor-pointer"
              >
                등록
              </button>
            </form>
          </section>

          {/* Section 3: Rounded Pill Reaction Chips (IMG_4595) */}
          <section className="pt-1 pb-2">
            <div className="flex flex-wrap gap-2">
              {REACTION_EMOJIS.map((item) => {
                const matching = reactions.filter((r) => r.emoji === item.key);
                const reactedByMe = matching.some((r) => r.uid === currentMember.uid);
                const reactorNames = matching
                  .map((r) => membersByUid.get(r.uid)?.nickname || '멤버')
                  .join(', ');

                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => void handleToggleEmoji(item.key)}
                    title={reactorNames ? `${item.label}: ${reactorNames}` : item.label}
                    className={`min-h-[38px] px-3.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                      reactedByMe
                        ? 'bg-[#192A51] border-[#192A51] text-white shadow-xs'
                        : 'bg-white border-[#9EB3D4] text-[#384C6E] hover:border-[#192A51]'
                    }`}
                  >
                    <span className="text-sm leading-none">{item.symbol}</span>
                    <span>{item.label}</span>
                    {matching.length > 0 && (
                      <span className="tabular-nums font-semibold">{matching.length}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Bottom CTA Button matching IMG_4595 */}
        <div className="px-6 py-4 bg-[#EFF5FC] border-t border-[#D3E0F2] shrink-0">
          <button
            type="button"
            onClick={() => setShowAddForm((prev) => !prev)}
            className="w-full min-h-[48px] rounded-2xl bg-[#192A51] hover:bg-[#23396B] text-white text-sm font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{showAddForm ? '입력 창 접기' : '일정 추가'}</span>
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
