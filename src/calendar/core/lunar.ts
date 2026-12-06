import { Lunar, Solar } from 'lunar-typescript';

export const LUNAR_ENGINE_VERSION = 'lunar-typescript-1.8.7';

export const LUNAR_MONTHS_ZH = [
  '正月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '冬月', '臘月',
] as const;

export const LUNAR_DAYS_ZH = [
  '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
  '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
  '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十',
] as const;

const ZODIAC_TRADITIONAL: Readonly<Record<string, string>> = {
  鼠: '鼠', 牛: '牛', 虎: '虎', 兔: '兔', 龙: '龍', 蛇: '蛇', 马: '馬',
  羊: '羊', 猴: '猴', 鸡: '雞', 狗: '狗', 猪: '豬',
};

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
  monthLabel: string;
  dayLabel: string;
  label: string;
  yearGanzhi: string;
  zodiac: string;
  engineVersion: typeof LUNAR_ENGINE_VERSION;
}

function parseDateKey(dateKey: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) throw new RangeError(`Invalid Gregorian date key: ${dateKey}`);
  const values = match.slice(1).map(Number) as [number, number, number];
  const [year, month, day] = values;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() + 1 !== month || check.getUTCDate() !== day) {
    throw new RangeError(`Invalid Gregorian date: ${dateKey}`);
  }
  return values;
}

function toTraditionalMonthLabel(month: number, libraryLabel: string): string {
  const base = LUNAR_MONTHS_ZH[Math.abs(month) - 1] ?? libraryLabel.replace('腊', '臘');
  return month < 0 ? `閏${base}` : base;
}

/** Exact Gregorian-to-Chinese-lunar conversion owned by the canonical Calendar Core. */
export function solarToLunarDate(dateKey: string): LunarDate {
  const [year, month, day] = parseDateKey(dateKey);
  const lunar = Solar.fromYmd(year, month, day).getLunar();
  const lunarMonth = lunar.getMonth();
  const lunarDay = lunar.getDay();
  const monthLabel = toTraditionalMonthLabel(lunarMonth, lunar.getMonthInChinese());
  const dayLabel = LUNAR_DAYS_ZH[lunarDay - 1] ?? lunar.getDayInChinese();
  return {
    year: lunar.getYear(),
    month: Math.abs(lunarMonth),
    day: lunarDay,
    isLeapMonth: lunarMonth < 0,
    monthLabel,
    dayLabel,
    label: `${monthLabel}${dayLabel}`,
    yearGanzhi: lunar.getYearInGanZhi(),
    zodiac: ZODIAC_TRADITIONAL[lunar.getYearShengXiao()] ?? lunar.getYearShengXiao(),
    engineVersion: LUNAR_ENGINE_VERSION,
  };
}

/** Exact Chinese-lunar-to-Gregorian conversion. Leap months are explicit, never inferred. */
export function lunarToSolarDate(input: { year: number; month: number; day: number; isLeapMonth?: boolean }): string {
  const signedMonth = input.isLeapMonth ? -Math.abs(input.month) : Math.abs(input.month);
  const solar = Lunar.fromYmd(input.year, signedMonth, input.day).getSolar();
  return `${solar.getYear()}-${String(solar.getMonth()).padStart(2, '0')}-${String(solar.getDay()).padStart(2, '0')}`;
}

/** @deprecated Compatibility alias. The result is exact; no approximation remains. */
export const approximateLunarDate = solarToLunarDate;
