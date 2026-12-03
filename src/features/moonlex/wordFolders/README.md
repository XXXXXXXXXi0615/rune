# MoonLex 阶段 1：书架 → 拉取 → 复习 → 归位

直接打开 `/moonlex`。本目录是唯一新增展示层；真实数据仍归现有 `useMoonLexStore`。未改 store/schema、业务 types、复习算法、路由、App、顶栏、全局配置。SVG/CSS 模拟文件夹玻璃，无 WebGL、无新依赖；除用户指定Finder蓝色板外使用已有主题 token 和 `.lg-*` / `.page-scrim` 类名。当前仓库没有独立 `liquid-glass.css`，现有同名类局限于日历/终端，所以这里提供局部 token 兼容样式，不改全局玻璃 owner。

## 流程和布局

- 六个集合保持现有语义：今日新词（selectTodayVocabulary，最多 5）、收藏、待复习、全部词汇、EN、日语。全部词汇直接由现有 entries 派生，不复制数据。先派生原始成员，再在各夹内按搜索/本页难度筛选；旧持久化语言/分页/练习难度不限制正式文件夹。筛后可为空，不伪造词。
- GF-08 使用两列三排的固定错落拼贴，六本同时可见；旧单大文件夹和五点轮播不再是正式入口。方向键/Home/End 以 roving focus 循环选择，点击/Enter/Space 抽出词卡。
- 点击/Enter/Space 自动拉取；向上拖动直接驱动 p=clamp(dy/160)。35% 或上行速度 >500px/s 完成，否则回弹。纸张原矩形做 portal FLIP，原纸 visibility:hidden，书架 DOM 始终挂载。
- 自动拉取约 120ms 抬升/前板下沉 + 320ms 弹簧，随后按钮 100ms 浮入。弹簧 k=260,c=26 采样为 WAAPI transform 帧；原 MotionScope 继续负责清理/打断。返回/浏览器返回/Esc 反向归位，保留同一集合；同步 ?mode=review&folder=id，保留 React Router history.state。直接 URL 不播进入动画，并用同路径书架基底 history entry 确保首次返回也归位；不增加路由。
- 文件夹动画禁用 backdrop-filter；复习托盘也使用渐变而非额外模糊，把本页真实模糊预算控制为 1 层。全局顶栏/Dock 不属于本页，未改，也没有谎称整 App 已测 <=3 层。
- 系统减少动态用 150ms 淡入淡出；?slow=N 调试仍在。旧 WordFolders/WordDeck/MoonlexStudy API 保留，正式入口改用 StageOneStudy。

## 复习

- 56px 顶栏、进度、关闭、⋯；搜索/筛选淡出但保留 DOM/状态，统计行已移除。卡片舞台按实际 app-main/Dock/visualViewport 测量；评级区 56px，避开 Dock。所有按钮最小 44px；每个圆点是44px点击区按钮。
- 正面 40px 单词、音标、日文 ruby、收藏、朗读；词性仅真实 tags 有该信息时显示，否则标语言。不编造英文释义或来源。
- scaleX 两段中点换面，380ms；没有活跃 rotateY/preserve-3d。背面真实释义/例句/笔记；notes 使用既有 updateEntry，经 persistAction/readOnly。
- 右滑 known 弧线归档，左滑 unknown 本轮回队尾；阈值 100px 或 >500px/s，飞出 220ms、下一张 .94→1。仅本轮展示队列，未改真实复习算法。队列清空自动归位并宣布完成，不停留在旧总结面板。
- known→good，unknown→again，mode=flip。最新评分单槽缓冲，下一次判定/完成/退出/卸载/pagehide 提交，只有未写入一条可撤回；星标即时、独立于撤回。blocked 不推进卡片，继续保留只读安全含义。
- ⋯ 的跳过仅本地，不生成评分；编辑聚焦背面笔记。删除有明确确认并调用现有动作，但**现有 deleteEntry 硬返回 false**：明确显示“未开放，资料未变更”，不越界实现删除。
- speechSynthesis 选 en/ja 语音，默认不开自动朗读；依赖设备语音/浏览器用户手势策略。设置和首次提示保存在 `moonlex:study:preferences:v1`；可在 ⋯ 重新显示提示，存储不可用则本次会话继续工作。

## 入口 API

`MoonlexWordFoldersView`：readOnly、persistAction、visibleEntries?、filterKey?（范围变化提交缓冲并收回）、onModeChange?、navigation?（仅离线harness注入；生产不传）。仅此组件调用既有 store 动作。StageOneStudy 的 folders/details/onJudge/onStar/onUndo/onNotes/onDelete/onBeforeClose/onFinish 都由父层提供；数据形状不需要改业务 schema。

原旧翻卡 JSX 仍在 MoonLexPage 的 SHOW_LEGACY_DECK=false 后面，旧全局按键监听关闭。原新增表单与持久化 owner 保留；多余分类UI与统计行已按最终决定移除。

## 正式首页（Unified Folders）

`/moonlex` 的日常入口只有 Compact Home：六个迷你词夹 + in-flow 抽卡 + 最近收錄。「編輯排列」在同一頁調整六夾順序（session 內，不寫入任何儲存，無新 Schema/Key）；「學習『word』」沿用既有 StageOneStudy 复习 seam，复习归位后自动回到首页，不再经过独立整理页或第二层返回导航。

大型拼贴（GF-08）不再从首页进入，元件与拖曳/命中/几何逻辑原样保留，只由相容性深链接 `/moonlex?view=collage` 挂载（无 UI 入口，供回退与 QA 使用；Escape 或「返回詞夾首頁」离开）。它的自由座标 `collageOffsets` 仍是 WordFolders 的 component state，生命周期未变；三栏顺序与自由座标无法无损对应，因此首页顺序不复用它，也不得据此改写 Storage Key。

## 验证

```sh
npx tsc -b --pretty false
npx vitest run src/features/moonlex src/store/useMoonLexStore.persistence.test.ts --config src/features/moonlex/wordFolders/vitest.integration.config.ts
npx eslint src/features/moonlex/wordFolders src/pages/MoonLexPage.tsx
npx vite build
npm run build
rg 'text-shadow' src/styles/moonlex.css src/features/moonlex/wordFolders --glob '*.css'
```

新增状态机/阈值/FLIP/本地队列/历史/真实渲染/笔记/设置/取消/150ms 测试。jsdom 不是视觉、触摸性能或 axe 对比度验收。需真实 Chrome 在 390×844 / 430×932、浅/深色、壁纸、上下拉/横拖/返回、输入软键盘和 safe-area 复核；不把静态 44px 或 token 检查说成已实测像素/对比度。全局 `✓ 水分攝入不足` 矛盾只报告，未改。


## Stage 1 视觉修复与最终筛选决定
- 文件夹是唯一分类。移除语言分段、今天/全部/收藏/学习中标签和独立今天胶囊；旧持久化 languageFilter/practiceDifficulty 不参与正式文件夹视图。旧翻卡代码保留但不渲染。
- 搜索与本页难度（默认全部、只存在组件内）在六夹的原始成员派生之后，筛选各夹内部词汇。切夹保留当前搜索/难度；不会把搜索结果重新指派成“今日”成员。计数显示筛后数量。
- 菜单只有“新增词汇”和“难度”；徽章只统计显式难度筛选。新增继续调用页面原 showAdd/submitEntry/persistAction，不改存储。移除搜索旁＋及统计行。
- 统一 viewport/dock 几何：56px顶栏→至少16px间隔（几何基础留24px）→min(86%容器宽,360px)的自适应竖卡（高/宽1.25–1.45）→56px评分→右下迷你托盘；空间不够隐藏托盘。卡片与评分使用同一组实际矩形，不再混用内容高度和CSS拉伸。
- 文件夹恢复组件内专用Finder蓝，浅色#6FB8F0/#5AAEEB、浅顶#8CC8F5，深色更深蓝；前片stop opacity .96。这是用户明确要求的局部色板例外，不新增全局token。放大至约70% frame宽、最大300，并收紧SVG留白；名称/圆点在图形后有独立位置。
- moonlex.css同时覆盖页面与body portal的 text-shadow:none!important；新卡移除legacy mlx-card类，指针进入不显示程序聚焦轮廓，键盘仍有焦点环。全局顶栏与其样式不变。
- 离线QA harness使用实际WordBookToolbar/MoonlexWordFoldersView/WordFolders/ReviewCard和整机真实CSS快照，8词内存mock store，memory/hash导航；不导入身份、令牌或真实用户数据。只有harness注入导航，生产继续浏览器history。窗口 runMoonlexQA()严格检查浏览器computed text-shadow === none及卡/控件几何。JSDOM测试则对照literal-none控制元素（29版会序列化为透明颜色）。

上面的 text-shadow 搜索现在预期只出现 scoped `none!important` reset；禁止任何非 none 声明，而非禁止 reset 这个属性名本身。

## Chrome QA 第二轮修正
- 卡高先按viewport减去顶栏/评分/dock/间距的剩余空间计算，再以宽度及1.25–1.45高宽比夹取；剩余空白平分，卡片不再固定447px。
- 文件夹仅在实际文件夹命中时立即捕获pointer，touch-action:pan-y；卡片可拖时touch-action:none并立即捕获，支持pointercancel回弹。圆点44px按钮可跳转。
- 筛选在外部pointerdown或Esc关闭并还焦点至按钮，内容仍只有新增和难度。
