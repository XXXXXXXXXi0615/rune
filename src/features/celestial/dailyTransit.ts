import {
  HEAVENLY_STEMS,
  calculateFlowDayClock,
  calendarDateKey,
  fiveElementOf,
  solarToLunarDate,
  type FiveElement,
} from '@/calendar/core';
import type { NatalProfile } from './natalProfile';

export type TenGod = '比肩' | '劫財' | '食神' | '傷官' | '偏財' | '正財' | '七殺' | '正官' | '偏印' | '正印';
export type FiveElementRelation = 'same' | 'day-master-generates-transit' | 'transit-generates-day-master' | 'day-master-controls-transit' | 'transit-controls-day-master';

export interface DailyTransit {
  dayMaster: string;
  dayMasterElement: FiveElement;
  transitStem: string;
  transitElement: FiveElement;
  tenGod: TenGod;
  relation: FiveElementRelation;
  samePolarity: boolean;
}

export interface DailyCelestialBulletin {
  key: string;
  dateKey: string;
  lunarLabel: string;
  solarTerm: string;
  pillars: { year: string; month: string; day: string; hour: string };
  dayMaster: string | null;
  transit: DailyTransit | null;
  reflection: string | null;
  runeLine: string;
  scopeNotice: string;
}

const STEM_POLARITY = new Map(HEAVENLY_STEMS.map((stem, index) => [stem, index % 2 === 0 ? 'yang' : 'yin'] as const));
type HeavenlyStem = (typeof HEAVENLY_STEMS)[number];
const GENERATES: Readonly<Record<FiveElement, FiveElement>> = { wood: 'fire', fire: 'earth', earth: 'metal', metal: 'water', water: 'wood' };
const CONTROLS: Readonly<Record<FiveElement, FiveElement>> = { wood: 'earth', fire: 'metal', earth: 'water', metal: 'wood', water: 'fire' };

function relation(dayMasterElement: FiveElement, transitElement: FiveElement): FiveElementRelation {
  if (dayMasterElement === transitElement) return 'same';
  if (GENERATES[dayMasterElement] === transitElement) return 'day-master-generates-transit';
  if (GENERATES[transitElement] === dayMasterElement) return 'transit-generates-day-master';
  if (CONTROLS[dayMasterElement] === transitElement) return 'day-master-controls-transit';
  return 'transit-controls-day-master';
}

function tenGodFor(elementRelation: FiveElementRelation, samePolarity: boolean): TenGod {
  switch (elementRelation) {
    case 'same': return samePolarity ? '比肩' : '劫財';
    case 'day-master-generates-transit': return samePolarity ? '食神' : '傷官';
    case 'day-master-controls-transit': return samePolarity ? '偏財' : '正財';
    case 'transit-controls-day-master': return samePolarity ? '七殺' : '正官';
    case 'transit-generates-day-master': return samePolarity ? '偏印' : '正印';
  }
}

export function calculateDailyTransit(dayMaster: string, transitStem: string): DailyTransit {
  const validDayMaster = dayMaster as HeavenlyStem;
  const validTransitStem = transitStem as HeavenlyStem;
  if (!STEM_POLARITY.has(validDayMaster) || !STEM_POLARITY.has(validTransitStem)) throw new RangeError('日主與流日天干必須是有效天干');
  const dayMasterElement = fiveElementOf(validDayMaster);
  const transitElement = fiveElementOf(validTransitStem);
  const samePolarity = STEM_POLARITY.get(validDayMaster) === STEM_POLARITY.get(validTransitStem);
  const elementRelation = relation(dayMasterElement, transitElement);
  return { dayMaster, dayMasterElement, transitStem, transitElement, tenGod: tenGodFor(elementRelation, samePolarity), relation: elementRelation, samePolarity };
}

const REFLECTIONS: Record<TenGod, string> = {
  比肩: '留意自主與協作的界線：今天適合辨認哪些事必須親自決定。',
  劫財: '把競逐感轉成界線練習；先確認資源與承諾，再決定是否跟進。',
  食神: '讓輸出帶一點餘裕，適合整理、表達與完成可被分享的成果。',
  傷官: '觀察批判力如何被使用；說得尖銳之前，先確認真正想修正的是什麼。',
  偏財: '留意機會與流動資源，但不要把偶然性誤認為保證。',
  正財: '回到具體責任與可計量的投入，先完成最明確的一件事。',
  七殺: '壓力可能使決策變快；把挑戰拆成可控制的下一步。',
  正官: '適合檢查規則、角色與承諾是否清楚，不必為形式犧牲判斷。',
  偏印: '容許非線性的理解，但要替直覺補上一個可驗證的依據。',
  正印: '適合吸收、整理與休整；保留證據，不要只收藏結論。',
};

export function buildDailyCelestialBulletin(now: Date, timeZone: string, profile: NatalProfile | null): DailyCelestialBulletin {
  const clock = calculateFlowDayClock(now, {
    calendarTimeZone: timeZone,
    dayBoundary: profile?.calculationConvention.dayBoundary ?? 'midnight',
  });
  const dateKey = calendarDateKey(now, timeZone);
  const lunar = solarToLunarDate(dateKey);
  const transit = profile?.dayMaster ? calculateDailyTransit(profile.dayMaster, clock.dayPillar.stem) : null;
  return {
    // Stable civil-date identity: profile edits must not create a second same-day bulletin.
    key: `${profile?.profileId ?? 'public'}:${dateKey}:${timeZone}`,
    dateKey,
    lunarLabel: `${lunar.label} · ${lunar.yearGanzhi}年`,
    solarTerm: clock.solarTerm,
    pillars: { year: clock.yearPillar.label, month: clock.monthPillar.label, day: clock.dayPillar.label, hour: clock.hourPillar.label },
    dayMaster: profile?.dayMaster ?? null,
    transit,
    reflection: transit ? REFLECTIONS[transit.tenGod] : null,
    runeLine: transit ? `今日先看清「${transit.tenGod}」帶來的關係，再決定怎麼用力。` : '今天先讀天時，不替未知的本命資料編故事。',
    scopeNotice: profile
      ? '目前只計算本命日主與流日天干的十神關係；不是完整命盤吉凶分析。'
      : '尚未建立本命資料，因此只顯示公共曆法。',
  };
}
