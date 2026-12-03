# Rune Stash S2 — Final Freeze

日期：2026-10-27（Asia/Shanghai）

**RUNE STASH S2 — ACCEPTED / FROZEN WITH DOCUMENTED LIMITATIONS**

使用者在本輪訊息分別正式批准：不透明 Editor 修復後 Light／Dark × 原文／預覽四組視覺、具名新基準、三項未驗限制及最終 Freeze。這是新的批准記錄，不改寫前輪待簽核文件。

## Canonical baseline

**RUNE-S2-CLOSURE-20261027-OPAQUE-V1** 已啟用。來源 hash、既有正式回歸與證據索引見 [基準清單](RUNE-S2-CLOSURE-20261027-OPAQUE-V1.json)。核對現有 Production 及正式證據後建立，沒有重新生成歷史證據。

既有正式修復後 E2E **142/142 PASS**（S1／S1.2 108/108，S2 34/34）、TypeScript／Build／Diff PASS；Unit 2111/2111 為前輪既有結果。本輪只核對來源與 evidence hash，不冒稱再次執行這些 gates。

## Frozen scope

PromptLibrary TSX/CSS、PromptMarkdownEditor TSX/CSS、promptFormatting、canonical Markdown Renderer／Inspiration Repository、RuneStashPage、S1／S1.2／S2 資料契約維持各自 Owner。正式行高 amendment 保持 28px；不透明背景只作用於 `.prompt-editor`，不更動 Frozen Detail。來源與批准證據由具名基準指向。

Cursor G1 僅可沿用已完成 G0 白名單修改 CursorLibrary 及局部 Gallery 詳情呈現，不能因此觸碰本 Freeze 的 Production、正式 specs、Store／Schema 或 Renderer。

## Accepted limitations — 不得寫成 PASS

| 分項 | 正式狀態 | 限制 |
| --- | --- | --- |
| 實體中文 IME | **NOT TESTED / ACCEPTED LIMITATION** | OS 候選、選字／提交／取消、快捷鍵、組字與 Undo／Redo、選取、Save／Reload 尚未實測 |
| 實體日文 IME | **NOT TESTED / ACCEPTED LIMITATION** | 假名／漢字轉換、分節確定／取消、快捷鍵、選取與 Undo／Redo、Save／Reload 尚未實測 |
| iPhone 虛擬鍵盤 | **NOT TESTED / ACCEPTED LIMITATION** | 鍵盤展開／收起、visual viewport、選取、捲動與 Footer 可達性尚未實機測試 |

**正式發布並宣稱支援相應平台／輸入法前，必須補足對應實機驗收。** 合成事件、短 viewport 或桌面 WebKit 不能替代此要求。

## Historical evidence

批准新基準不代表修復舊證據。S1／S1.2 的原 Index、全部當前歷史檔案、24 個 SHA-256 mismatch、預期與現值及全部歷史紀錄獨立保留。**24 個 mismatch 未恢復、不得標 PASS**；不改舊 hash、不覆寫舊檔、不以新基準抹除歷史。

原紀錄：[歷史差異稽核](../reports/evidence/rune-stash-s2-final-acceptance-gate/historical-evidence-audit.json)。新基準僅作 S2 往後回歸參照。

## Handoff

本記錄建立後允許直接依已完成 Cursor G0 契約施工 G1，不需重新 G0。G1 獨立驗收，完成後停止於 ENGINEERING ACCEPTED / VISUAL REVIEW READY；G2、Dock、Jiggle Mode 與其他功能仍禁止啟動。

## Named parent-navigation exception — STASH IA3 / 2026-10-30

Owner explicitly reopens **only `src/pages/RuneStashPage.tsx` parent navigation wiring** for the approved 素材庫 / 創作工坊 Hub. This does not reopen `PromptLibrary`, `PromptMarkdownEditor`, toolbar, Markdown renderer, Inspiration repository, canonical content, persistence keys, schema or save contracts. The separate Phase 2C exception owns parent layout/material.

Every departure from a mounted Prompt domain—primary entry, category or tool launch—must invoke the existing `PromptLibraryHandle.requestLeave` before state changes/unmount. Cancel retains the editor and bytes; confirmed discard may unmount it and continue. Preserve existing Browser Back/route guards, exact Markdown copy/save/reload, and all previously accepted physical IME/iPhone limitations and historical evidence mismatches above. No generalized draft store or new persistence is authorized.

Acceptance association: `e2e/stash-hub-presentation.spec.ts`, unchanged S1/S1.2/S2 suites, and isolated records at `/Users/shidaoxiang/Documents/Stash-IA3-20261030/`. Navigation gate passed 12/12 Chrome/WebKit after parent teardown repair; final presentation matrix passed 78/78. Legacy regression failures and diagnostic adaptations must be reported separately; no claim of full-suite PASS or physical input acceptance follows from these numbers.

IA3 is an implementation authorization and engineering review handoff, **not final Production visual acceptance, re-Freeze, IA2 or IA4 authorization**.

## Named parent-navigation amendment — STASH IA3.1 / 2026-10-31

Owner approves only `src/pages/RuneStashPage.tsx` parent wiring for the navigation-only Hub, separate category content, 返回素材庫 and same-path Router history metadata. Phase 2C owns header/material/CSS. PromptLibrary, PromptMarkdownEditor, toolbar, canonical Markdown, repository, Store/schema/keys and save behavior remain frozen.

Returning to Hub, switching primary entry/category, or launching a tool from mounted Prompt content must invoke the existing `PromptLibraryHandle.requestLeave`. Cancel retains draft and focus. Confirmed departure must unmount the Prompt domain before the pending parent action, preventing both editor leakage and a second navigator guard prompt. Browser Back continues to use the unchanged canonical editor leave guard; do not create a competing blocker. Parent scroll observation is read-only and cannot bypass it.

Verification association: `e2e/stash-hub-presentation.spec.ts`, navigation-first 18/18 and final Chrome/WebKit 90/90, with independent original-byte backups and evidence at `/Users/shidaoxiang/Documents/Stash-IA31-20261031/REVIEW.md`. Parent seam dispatch tests are not physical pointer or system-IME acceptance. All previously documented physical IME/iPhone limitations, historical evidence mismatches and independent owners remain unchanged. IA3.1 is VISUAL REVIEW READY, not automatically Owner Accepted or re-Frozen; no IA4 or editor feature authorization follows.
