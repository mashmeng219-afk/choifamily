const SEOUL_TZ = 'Asia/Seoul';

export function getKstTodayStr(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: SEOUL_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function getKstNowParts(): { year: number; month: number; day: number } {
  const [year, month, day] = getKstTodayStr().split('-').map(Number);
  return { year, month, day };
}

export interface CalendarCell {
  dateStr: string;
  year: number;
  month: number;
  day: number;
  isCurrentMonth: boolean;
  dayOfWeek: number;
}

export function formatYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getMonthGrid(year: number, month: number): CalendarCell[] {
  const firstDow = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();

  const prevMonth = month === 1 ? 12 : month - 1;
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonthDays = new Date(Date.UTC(prevYear, prevMonth, 0)).getUTCDate();

  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;

  const grid: CalendarCell[] = [];

  for (let offset = firstDow - 1; offset >= 0; offset -= 1) {
    const dayNum = prevMonthDays - offset;
    grid.push({
      dateStr: formatYmd(prevYear, prevMonth, dayNum),
      year: prevYear,
      month: prevMonth,
      day: dayNum,
      isCurrentMonth: false,
      dayOfWeek: grid.length % 7,
    });
  }

  for (let dayNum = 1; dayNum <= totalDays; dayNum += 1) {
    grid.push({
      dateStr: formatYmd(year, month, dayNum),
      year,
      month,
      day: dayNum,
      isCurrentMonth: true,
      dayOfWeek: grid.length % 7,
    });
  }

  const trailing = grid.length % 7 === 0 ? 0 : 7 - (grid.length % 7);
  for (let dayNum = 1; dayNum <= trailing; dayNum += 1) {
    grid.push({
      dateStr: formatYmd(nextYear, nextMonth, dayNum),
      year: nextYear,
      month: nextMonth,
      day: dayNum,
      isCurrentMonth: false,
      dayOfWeek: grid.length % 7,
    });
  }

  return grid;
}

const KOR_WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'] as const;

export function formatKoreanDateDetail(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${y}년 ${m}월 ${d}일 (${KOR_WEEKDAYS[dow]})`;
}

export function getMonthRangeBounds(cells: CalendarCell[]): { startDate: string; endDate: string } {
  if (cells.length === 0) {
    const today = getKstTodayStr();
    return { startDate: today, endDate: today };
  }
  return {
    startDate: cells[0].dateStr,
    endDate: cells[cells.length - 1].dateStr,
  };
}
