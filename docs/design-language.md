# Design Language

## Character

Lunartide 的界面是 mobile-first、安靜但不虛弱：柔和米色與深色夜潮作為長時間使用的底，月潮青負責冷靜的互動回饋，琥珀與珊瑚只用於需要被看見的節點。

## Palette

- 奶油／暖米色：light canvas 與閱讀型 surface。
- 暗色夜潮：dark canvas、沉浸式音樂與高對比容器。
- 月潮青／teal：active、focus、連線與清醒的系統提示。
- 琥珀／coral：CTA、提醒與有限度的品牌張力。
- Success / warning / error：只表達狀態，不當裝飾色濫用。

實際 token 以 `src/styles/tokens.css`、theme modules 與 appearance stores 為準。

## Liquid Glass

Glass surface 透過半透明背景、細緻 border、受控 blur 與 elevation 建立層次。可讀性優先於「玻璃感」；文字不得依賴背景剛好夠暗。Reduced motion 與低效能情境應能退化。

## Tide Island

Tide Island 是短暫、全域、可恢復的狀態承載區，不是第二套 navigation。它可顯示 focus、music、agent activity 或 settlement，但 ownership 仍留在各 domain store。

## Typography and controls

- UI 以清楚的 sans-serif 為主，內容／編輯場景保留 editorial rhythm。
- Icon 優先 SVG，不以 emoji 代替正式 control icon。
- Radius、spacing、shadow 與 focus ring 應沿用 tokens。
- Modal、drawer、sheet 必須有單一明確 scroll container，並在 390px 與 desktop 檢查。

## Themes

Light 與 dark 不是簡單反相；兩者都需維持 surface hierarchy、文字對比與 accent 語義。Wallpaper 是最底層環境，不應改變 route ownership 或攔截 pointer events。
