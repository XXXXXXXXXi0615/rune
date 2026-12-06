import {
  EARTHLY_BRANCHES,
  HEAVENLY_STEMS,
  LUNAR_ENGINE_VERSION,
  SEXAGENARY,
  calculateFlowDayClock,
  calendarDateTimeParts,
  fiveElementOf,
  lunarToSolarDate,
  type FiveElement,
  type FlowDayBoundary,
} from '@/calendar/core';

export const NATAL_PROFILE_VERSION = 1 as const;
export const NATAL_ENGINE_VERSION = `rune-calendar-v1+${LUNAR_ENGINE_VERSION}`;

export type NatalSource = 'birth' | 'manual' | 'imported' | 'day-master-only';
export type BirthTimeAccuracy = 'exact' | 'approximate' | 'unknown';
export type BirthCalendar = 'solar' | 'lunar';
export type PillarKey = 'year' | 'month' | 'day' | 'hour';

export interface FourPillars {
  year: string | null;
  month: string | null;
  day: string | null;
  hour: string | null;
}

export interface BirthLocation {
  city: string;
  latitude: number | null;
  longitude: number | null;
}

export interface NatalCalculationConvention {
  yearBoundary: 'lichun';
  monthBoundary: 'jie';
  dayBoundary: FlowDayBoundary;
  timeStandard: 'civil';
  calendarTimeZone: string;
  trueSolarTime: false;
}

export interface NatalProfile {
  version: typeof NATAL_PROFILE_VERSION;
  profileId: string;
  source: NatalSource;
  birthDate: string | null;
  birthCalendar: BirthCalendar | null;
  birthLunarLeapMonth: boolean | null;
  birthTime: string | null;
  birthTimeAccuracy: BirthTimeAccuracy | null;
  birthLocation: BirthLocation | null;
  birthTimeZone: string | null;
  fourPillars: FourPillars;
  dayMaster: string;
  dayMasterElement: FiveElement;
  calculationConvention: NatalCalculationConvention;
  engineVersion: string;
  originalInput: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface BirthProfileInput {
  calendar: BirthCalendar;
  date: string;
  lunarLeapMonth?: boolean;
  time: string | null;
  timeAccuracy: BirthTimeAccuracy;
  city: string;
  timeZone: string;
  dayBoundary: FlowDayBoundary;
}

export interface ManualProfileInput {
  year: string;
  month: string;
  day: string;
  hour: string | null;
  dayBoundary: FlowDayBoundary;
  timeZone: string;
}

function isStem(value: string): value is (typeof HEAVENLY_STEMS)[number] {
  return HEAVENLY_STEMS.includes(value as (typeof HEAVENLY_STEMS)[number]);
}

export function isValidPillar(value: string): boolean {
  return SEXAGENARY.includes(value.trim());
}

export function validateFourPillars(pillars: FourPillars): string[] {
  const errors: string[] = [];
  for (const key of ['year', 'month', 'day'] as const) {
    if (!pillars[key] || !isValidPillar(pillars[key])) errors.push(`${key} pillar must be a valid sexagenary pair`);
  }
  if (pillars.hour !== null && !isValidPillar(pillars.hour)) errors.push('hour pillar must be null or a valid sexagenary pair');
  return errors;
}

function convention(timeZone: string, dayBoundary: FlowDayBoundary): NatalCalculationConvention {
  return {
    yearBoundary: 'lichun',
    monthBoundary: 'jie',
    dayBoundary,
    timeStandard: 'civil',
    calendarTimeZone: timeZone,
    trueSolarTime: false,
  };
}

function parseDate(date: string): [number, number, number] {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError('日期格式必須為 YYYY-MM-DD');
  return match.slice(1).map(Number) as [number, number, number];
}

function parseTime(time: string): [number, number] {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) throw new RangeError('時間格式必須為 HH:mm');
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour > 23 || minute > 59) throw new RangeError('出生時間超出有效範圍');
  return [hour, minute];
}

function sameCivilTime(instant: Date, timeZone: string, target: { year: number; month: number; day: number; hour: number; minute: number }) {
  const parts = calendarDateTimeParts(instant, timeZone);
  return parts.year === target.year && parts.month === target.month && parts.day === target.day
    && parts.hour === target.hour && parts.minute === target.minute;
}

/** Resolve a local wall clock through IANA timezone history, including DST gaps/folds. */
export function resolveCivilInstant(date: string, time: string, timeZone: string): Date {
  const [year, month, day] = parseDate(date);
  const [hour, minute] = parseTime(time);
  // Throws for unknown IANA zones before the bounded search begins.
  calendarDateTimeParts(new Date(), timeZone);
  const target = { year, month, day, hour, minute };
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const matches: Date[] = [];
  for (let offsetMinutes = -14 * 60; offsetMinutes <= 14 * 60; offsetMinutes += 15) {
    const candidate = new Date(guess + offsetMinutes * 60_000);
    if (sameCivilTime(candidate, timeZone, target)) matches.push(candidate);
  }
  if (matches.length === 0) throw new RangeError('這個本地時間不存在，可能落在夏令時間跳時區間');
  return matches[0]; // documented fold policy: earlier instant
}

function makeProfile(base: Omit<NatalProfile, 'version' | 'engineVersion' | 'createdAt' | 'updatedAt'>, now: Date, createdAt?: string): NatalProfile {
  const timestamp = now.toISOString();
  return { ...base, version: NATAL_PROFILE_VERSION, engineVersion: NATAL_ENGINE_VERSION, createdAt: createdAt ?? timestamp, updatedAt: timestamp };
}

export function createBirthNatalProfile(profileId: string, input: BirthProfileInput, now = new Date(), createdAt?: string): NatalProfile {
  const solarDate = input.calendar === 'lunar'
    ? lunarToSolarDate({
      year: Number(input.date.slice(0, 4)),
      month: Number(input.date.slice(5, 7)),
      day: Number(input.date.slice(8, 10)),
      isLeapMonth: input.lunarLeapMonth,
    })
    : input.date;
  const calculationTime = input.timeAccuracy === 'unknown' || !input.time ? '12:00' : input.time;
  const instant = resolveCivilInstant(solarDate, calculationTime, input.timeZone);
  const clock = calculateFlowDayClock(instant, { calendarTimeZone: input.timeZone, dayBoundary: input.dayBoundary });
  const fourPillars: FourPillars = {
    year: clock.yearPillar.label,
    month: clock.monthPillar.label,
    day: clock.dayPillar.label,
    hour: input.timeAccuracy === 'unknown' ? null : clock.hourPillar.label,
  };
  const dayMaster = clock.dayPillar.stem;
  return makeProfile({
    profileId,
    source: 'birth',
    birthDate: input.date,
    birthCalendar: input.calendar,
    birthLunarLeapMonth: input.calendar === 'lunar' ? Boolean(input.lunarLeapMonth) : null,
    birthTime: input.timeAccuracy === 'unknown' ? null : input.time,
    birthTimeAccuracy: input.timeAccuracy,
    birthLocation: { city: input.city.trim(), latitude: null, longitude: null },
    birthTimeZone: input.timeZone,
    fourPillars,
    dayMaster,
    dayMasterElement: fiveElementOf(dayMaster),
    calculationConvention: convention(input.timeZone, input.dayBoundary),
    originalInput: { ...input },
  }, now, createdAt);
}

export function createManualNatalProfile(profileId: string, input: ManualProfileInput, now = new Date(), createdAt?: string): NatalProfile {
  const fourPillars: FourPillars = {
    year: input.year.trim(), month: input.month.trim(), day: input.day.trim(), hour: input.hour?.trim() || null,
  };
  const errors = validateFourPillars(fourPillars);
  if (errors.length) throw new RangeError(errors.join('; '));
  const dayMaster = fourPillars.day![0];
  if (!isStem(dayMaster)) throw new RangeError('日柱缺少有效日干');
  return makeProfile({
    profileId,
    source: 'manual',
    birthDate: null,
    birthCalendar: null,
    birthLunarLeapMonth: null,
    birthTime: null,
    birthTimeAccuracy: fourPillars.hour ? 'exact' : 'unknown',
    birthLocation: null,
    birthTimeZone: input.timeZone,
    fourPillars,
    dayMaster,
    dayMasterElement: fiveElementOf(dayMaster),
    calculationConvention: convention(input.timeZone, input.dayBoundary),
    originalInput: { ...input },
  }, now, createdAt);
}

export function createDayMasterProfile(profileId: string, dayMaster: string, timeZone: string, now = new Date(), createdAt?: string): NatalProfile {
  if (!isStem(dayMaster)) throw new RangeError('請選擇有效日主');
  return makeProfile({
    profileId,
    source: 'day-master-only',
    birthDate: null,
    birthCalendar: null,
    birthLunarLeapMonth: null,
    birthTime: null,
    birthTimeAccuracy: null,
    birthLocation: null,
    birthTimeZone: null,
    fourPillars: { year: null, month: null, day: null, hour: null },
    dayMaster,
    dayMasterElement: fiveElementOf(dayMaster),
    calculationConvention: convention(timeZone, 'midnight'),
    originalInput: { dayMaster },
  }, now, createdAt);
}

export const NATAL_STEMS = HEAVENLY_STEMS;
export const NATAL_BRANCHES = EARTHLY_BRANCHES;
