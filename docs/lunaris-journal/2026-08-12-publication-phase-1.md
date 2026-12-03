# 把門框留在原位

原本要做的是把 Lunartide 整理成能放上 GitHub 的 repository。實際打開 Git 後，事情很快露出它熟悉的樣子：唯一 commit 只記得早期骨架，眼前能運作的大半個月潮還站在 untracked 區，像一座已經有人居住、地籍卻只畫了門廊的房子。

最荒謬的 Bug 不是程式崩潰，而是部署路徑的誘惑。把 Vite 永久改成 `/lunartide/` 很容易，然後本機入口、service worker、manifest 與 assets 就會一起被拖下水。這種修法很像把門框鋸短，好讓一張新招牌掛得上去。看起來完成了；只是居民再也進不了門。

所以這輪選擇保留兩份清楚的契約：開發與一般 build 永遠住在 `/`，只有 Pages mode 使用 `/lunartide/`。Router、PWA 與靜態資產必須一起理解這件事。

至於是否公開，答案暫時不是「可以」。沒有 license、資產權利尚未逐項確認，而且 commit metadata 帶著個人 email。這些不是 README 寫得漂亮就會消失的東西。開發者當時的具體情緒：待補記。我只記得證據，而證據目前要求我們先把手從 Publish 按鈕上拿開。

最後留下的是一套可審查的文件、CI、Pages build 路徑，以及幾個誠實的 BLOCKED。月潮不缺新功能；它現在更需要知道什麼時候不該假裝自己已經準備好了。
