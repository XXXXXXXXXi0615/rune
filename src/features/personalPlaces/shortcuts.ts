import type { Place } from './repository';

export const mapShortcutsKey = 'rune.mapShortcuts.v1';
export const shortcutRoles = ['homePlaceId', 'workOrSchoolPlaceId', 'frequentPlaceId'] as const;
export type ShortcutRole = typeof shortcutRoles[number];
export type ShortcutBook = {
  version: 1;
  homePlaceId: string | null;
  workOrSchoolPlaceId: string | null;
  frequentPlaceId: string | null;
};
export type ShortcutStatus = 'unset' | 'ok' | 'dangling' | 'invalid-category';
export type ResolvedShortcut = {
  role: ShortcutRole;
  status: ShortcutStatus;
  place: Place | null;
};

export function emptyShortcutBook(): ShortcutBook {
  return { version: 1, homePlaceId: null, workOrSchoolPlaceId: null, frequentPlaceId: null };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function containsCoordinate(value: unknown): boolean {
  if (Array.isArray(value)) return value.some(containsCoordinate);
  if (!isPlainRecord(value)) return false;
  return Object.keys(value).some(key => /^(?:lat|lon|lng|longitude|latitude|coordinate|coordinates)$/i.test(key))
    || Object.values(value).some(containsCoordinate);
}

export function parseShortcutBook(value: unknown): ShortcutBook {
  const source = typeof value === 'string' ? JSON.parse(value) as unknown : value;
  if (!isPlainRecord(source) || Object.keys(source).some(key => !(['version', ...shortcutRoles] as string[]).includes(key))) {
    throw new Error('快捷資料含有未知欄位');
  }
  if (source.version !== 1) throw new Error('無法讀取快捷資料版本');
  if (containsCoordinate(source)) throw new Error('快捷資料不得包含座標');
  const ids = shortcutRoles.map(role => {
    const id = source[role];
    if (id === null) return null;
    if (typeof id !== 'string' || !id) throw new Error('快捷資料含有無效引用');
    return id;
  });
  const assigned = ids.filter((id): id is string => id !== null);
  if (new Set(assigned).size !== assigned.length) throw new Error('三個快捷入口不可指向同一地點');
  return { version: 1, homePlaceId: ids[0], workOrSchoolPlaceId: ids[1], frequentPlaceId: ids[2] };
}

export function readShortcutBook(storage: Storage): ShortcutBook {
  const raw = storage.getItem(mapShortcutsKey);
  return raw === null ? emptyShortcutBook() : parseShortcutBook(raw);
}

export function resolveShortcuts(book: ShortcutBook, places: Place[]): ResolvedShortcut[] {
  return shortcutRoles.map(role => {
    const id = book[role];
    if (id === null) return { role, status: 'unset', place: null };
    const place = places.find(item => item.id === id) ?? null;
    if (!place) return { role, status: 'dangling', place: null };
    if (role === 'frequentPlaceId' && place.category !== 'frequent') return { role, status: 'invalid-category', place: null };
    return { role, status: 'ok', place };
  });
}

export function validateShortcutBook(book: ShortcutBook, places: Place[]): { ok: boolean; reason?: string; role?: ShortcutRole } {
  for (const shortcut of resolveShortcuts(book, places)) {
    if (shortcut.role && book[shortcut.role] !== null && shortcut.status !== 'ok') return { ok: false, reason: shortcut.status, role: shortcut.role };
  }
  return { ok: true };
}

export function assignShortcut(book: ShortcutBook, places: Place[], role: ShortcutRole, placeId: string | null): ShortcutBook {
  const next = parseShortcutBook({ ...book, [role]: placeId });
  if (placeId === null) return next;
  const validation = validateShortcutBook(next, places);
  if (!validation.ok) throw new Error(validation.reason === 'invalid-category' ? '常去快捷只能選擇「常去」地點。' : '快捷入口只能引用仍然有效的地點。');
  return next;
}

export function writeShortcutBook(storage: Storage, book: ShortcutBook, places: Place[]): ShortcutBook {
  const next = parseShortcutBook(book);
  const validation = validateShortcutBook(next, places);
  if (!validation.ok) throw new Error(validation.reason === 'invalid-category' ? '常去快捷只能選擇「常去」地點。' : '快捷入口只能引用仍然有效的地點。');
  storage.setItem(mapShortcutsKey, JSON.stringify(next));
  return next;
}

export function pruneShortcutBook(book: ShortcutBook, places: Place[]): ShortcutBook {
  return shortcutRoles.reduce<ShortcutBook>((next, role) => {
    const id = next[role];
    if (id === null) return next;
    const place = places.find(item => item.id === id);
    if (!place || (role === 'frequentPlaceId' && place.category !== 'frequent')) next[role] = null;
    return next;
  }, parseShortcutBook(book));
}

export function exportShortcutBook(book: ShortcutBook): string {
  return `${JSON.stringify(parseShortcutBook(book), null, 2)}\n`;
}

export function importShortcutBook(json: string, places: Place[]): ShortcutBook {
  const book = parseShortcutBook(json);
  const validation = validateShortcutBook(book, places);
  if (!validation.ok) throw new Error('匯入快捷資料含有失效或不一致的地點引用。');
  return book;
}
