/**
 * Home scene owner switch (Moonlit Room v0.1).
 *
 * 'room'  — the interactive Moonlit Room replaces the world map surface.
 * 'world' — rollback: the legacy 941×1672 Rune's World map stays untouched and
 *           is rendered again exactly as before.
 *
 * Nothing else changes when this flips: the entry button, overlay contract and
 * Home layout are shared, and both surfaces keep their own assets on disk.
 */
export type HomeSceneMode = 'room' | 'world';

export const HOME_SCENE_MODE: HomeSceneMode = 'room';

export const HOME_SCENE_LABEL = HOME_SCENE_MODE === 'room' ? '月光房間' : "Rune's World";
export const HOME_SCENE_ENTRY = HOME_SCENE_MODE === 'room' ? '回到房間' : '查看地圖';
export const HOME_SCENE_CLOSE = HOME_SCENE_MODE === 'room' ? '關閉房間' : '關閉地圖';
