import { getHolidays as getCoreHolidays, hasYear as hasCoreYear } from '@hangukit/holidays-core';
import { getHolidayPreset } from '@hyunbinseo/holidays-kr';
import type { KoreanHoliday } from './types';

const clientHolidayCache = new Map<number, KoreanHoliday[]>();

export async function fetchKoreanHolidaysForYear(year: number): Promise<KoreanHoliday[]> {
  const cached = clientHolidayCache.get(year);
  if (cached) return cached;

  if (!Number.isInteger(year) || year < 2020 || year > 2035) {
    return [];
  }

  const items: KoreanHoliday[] = [];

  if (hasCoreYear(year)) {
    const coreList = getCoreHolidays(year);
    for (const h of coreList) {
      items.push({
        date: h.date,
        name: h.name,
        isSubstitute: h.kind === 'substitute' || h.name.includes('대체공휴일'),
        kind: h.kind,
      });
    }
  } else {
    try {
      const preset = await getHolidayPreset(String(year));
      for (const [date, names] of Object.entries(preset)) {
        for (const rawName of names) {
          const isSubstitute = rawName.includes('대체공휴일');
          items.push({
            date,
            name: rawName,
            isSubstitute,
            kind: isSubstitute ? 'substitute' : 'legal',
          });
        }
      }
    } catch {
      // Year outside preset range
    }
  }

  if (hasCoreYear(year)) {
    try {
      const preset = await getHolidayPreset(String(year));
      const existingKeys = new Set(items.map((item) => `${item.date}:${item.name}`));
      const existingDates = new Set(items.map((item) => item.date));
      for (const [date, names] of Object.entries(preset)) {
        if (!existingDates.has(date)) {
          for (const rawName of names) {
            const key = `${date}:${rawName}`;
            if (!existingKeys.has(key)) {
              const isSubstitute = rawName.includes('대체공휴일');
              items.push({
                date,
                name: rawName,
                isSubstitute,
                kind: isSubstitute ? 'substitute' : 'legal',
              });
            }
          }
        }
      }
    } catch {
      // Ignore if year is outside preset
    }
  }

  items.sort((a, b) => a.date.localeCompare(b.date));
  clientHolidayCache.set(year, items);
  return items;
}
