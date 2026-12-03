/** Built-in drinks, ratios, and hydration maths. Presentation colours live here too. */

export const HYDRATION_SIZE_PRESETS = [150, 240, 360] as const;
export const HYDRATION_DEFAULT_SIZE_ML = 240;
export const HYDRATION_DISCLAIMER = '每種飲品都可以改比例。這是估算，僅供記錄，不是醫療建議。';

export type BuiltinDrinkId = 'water' | 'tea' | 'coffee' | 'milk' | 'yogurt' | 'juice' | 'beer';
export type DrinkId = BuiltinDrinkId | `custom:${string}`;

export interface DrinkDef {
  id: DrinkId;
  label: string;
  color: string;
  ratioPercent: number;
  custom?: boolean;
}

export const BUILTIN_DRINKS: readonly DrinkDef[] = [
  { id: 'water', label: '水', color: '#6eb6d6', ratioPercent: 100 },
  { id: 'tea', label: '茶', color: '#c4a35a', ratioPercent: 90 },
  { id: 'coffee', label: '咖啡', color: '#8b5a3c', ratioPercent: 80 },
  { id: 'milk', label: '牛奶', color: '#efe1c0', ratioPercent: 85 },
  { id: 'yogurt', label: '優格', color: '#e8c4b0', ratioPercent: 85 },
  { id: 'juice', label: '果汁', color: '#e89a3c', ratioPercent: 90 },
  { id: 'beer', label: '啤酒', color: '#d9a441', ratioPercent: 50 },
] as const;

export function clampRatio(value: number): number {
  if (!Number.isFinite(value)) return 100;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export function hydrateVolume(amountMl: number, ratioPercent: number): number {
  const amount = Math.round(Number(amountMl) || 0);
  if (amount <= 0) return 0;
  return Math.round(amount * (clampRatio(ratioPercent) / 100));
}

export function defaultDrinks(): DrinkDef[] {
  return BUILTIN_DRINKS.map((drink) => ({ ...drink }));
}

export function mergeDrinks(input: unknown): DrinkDef[] {
  const base = defaultDrinks();
  if (!Array.isArray(input)) return base;
  const customs: DrinkDef[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const item = raw as Partial<DrinkDef>;
    if (typeof item.id !== 'string') continue;
    if (item.id.startsWith('custom:')) {
      const label = typeof item.label === 'string' && item.label.trim() ? item.label.trim() : '自訂';
      customs.push({
        id: item.id as DrinkId,
        label,
        color: typeof item.color === 'string' && item.color ? item.color : '#c9b3dd',
        ratioPercent: clampRatio(Number(item.ratioPercent)),
        custom: true,
      });
      continue;
    }
    const builtin = base.find((drink) => drink.id === item.id);
    if (builtin) builtin.ratioPercent = clampRatio(Number(item.ratioPercent ?? builtin.ratioPercent));
  }
  return [...base, ...customs];
}

export function findDrink(drinks: DrinkDef[], id: DrinkId | string | undefined): DrinkDef {
  return drinks.find((drink) => drink.id === id) ?? drinks[0] ?? BUILTIN_DRINKS[0];
}

export function formatHydrationMl(value: number): string {
  const amount = Math.round(Number(value) || 0);
  return amount.toLocaleString('zh-TW');
}

/** Mix a drink colour into the 2.5D cup liquid / surface stops. */
export function liquidSwatch(color: string): { top: string; mid: string; deep: string; surface: string; ripple: string } {
  const { r, g, b } = parseHex(color);
  return {
    top: rgb(mix(r, 255, 0.35), mix(g, 255, 0.35), mix(b, 255, 0.28)),
    mid: rgb(r, g, b),
    deep: rgb(mix(r, 20, 0.38), mix(g, 16, 0.38), mix(b, 12, 0.38)),
    surface: rgb(mix(r, 255, 0.45), mix(g, 255, 0.5), mix(b, 255, 0.4)),
    ripple: rgb(mix(r, 255, 0.62), mix(g, 255, 0.66), mix(b, 255, 0.6)),
  };
}

function parseHex(color: string): { r: number; g: number; b: number } {
  const value = color.trim().replace('#', '');
  if (value.length === 3) {
    return {
      r: parseInt(value[0] + value[0], 16),
      g: parseInt(value[1] + value[1], 16),
      b: parseInt(value[2] + value[2], 16),
    };
  }
  if (value.length >= 6 && /^[0-9a-f]+$/i.test(value)) {
    return {
      r: parseInt(value.slice(0, 2), 16),
      g: parseInt(value.slice(2, 4), 16),
      b: parseInt(value.slice(4, 6), 16),
    };
  }
  return { r: 110, g: 182, b: 214 };
}

function mix(channel: number, toward: number, weight: number): number {
  return Math.round(channel + (toward - channel) * weight);
}

function rgb(r: number, g: number, b: number): string {
  return `rgb(${r}, ${g}, ${b})`;
}
