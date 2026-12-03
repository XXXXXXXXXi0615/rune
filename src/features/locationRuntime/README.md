# Location Runtime (prototype)

**狀態：研究用純模組。未被任何 route、store、component 或 agent import。**
不得在未經 Owner 授權的 Phase 直接接上 UI 或原生定位。

## 這是什麼

`geofence.ts` 是一個 deterministic reducer：
`(state, LocationFix, GeofenceRule[], clock) -> { state, events, ignored? }`

- 無 I/O、無定時器、無 network、無 storage、無權限請求、無 MapLibre 依賴。
- 事件只有三種：`ENTER` / `EXIT` / `DWELL`。
- 政策：精度門檻、stale fix、跳點（隱含速度）、邊界遲滯、冷卻、去重、規則到期。

## 快速使用（僅供研究）

```ts
import { createGeofenceState, reduceLocationFix } from '@/features/locationRuntime/geofence';

let state = createGeofenceState();
const result = reduceLocationFix(state, fix, [{
  id: 'home', center: { lat: 47.3769, lon: 8.5417 }, radiusM: 200,
  hysteresisM: 10, dwellMs: 300_000, cooldownMs: 60_000, maxAccuracyM: 100,
}], { now: fix.receivedAt });
state = result.state;
result.events; // [{ kind: 'ENTER', ... }]
```

## 測試

```
npx vitest run src/features/locationRuntime
```

12 個合成測試：ENTER / EXIT / DWELL / 精度 / 跳點 / 抖動 / 冷卻 / 去重 / 到期 / stale / 離線重播 / 距離。

## 設計文件

- `docs/reports/rune-map-location-companion-research.md`（來源、架構、階段、安全）
- `docs/reports/rune-map-chat-location-share-prototype.md`（Chat 卡片與 schema 提案）

## 非目標

- 不是通知系統、不是背景定位服務、不是 Chat store、不是 Places store。
- 不保存歷史；持久化與刪除政策尚未定義。
