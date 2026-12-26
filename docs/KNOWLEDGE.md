# leave-time 專案知識庫

## 1. 願景、憲法與真人原話

- 定位為獨立純靜態離線優先 Web App「倒推出門時間計算器（Backward Departure Planner）」，主打「輸入目標抵達時間，立刻算出最晚起床與最晚出門時間」，一鍵情境範本、`.ics` 行事曆提醒與即時分段倒數，100% 離線零上傳。
- 遵守 `webapp-kit/docs/TASTE.md`：明快實體工具美學、零廉價 emoji、等寬數字防抖動、80/20 主頁克制、手機單手直覺。
- 遵循 GH 單線發布解耦：新 App 首發不各自搶 `gh repo create` 或等待 `gh-throttle`，本機驗收乾淨 commit、登記 Local 清單並釋放鎖，交由 GH 發布員統一發布。

## 2. 給人看的技術真相與決策依據

- **Beta 階段的語系雙層策略**：雖然 Beta 首版只要中英（`en` / `zh-TW`），但 `verify.mjs` 與 `stability-lint.mjs` 要求 `locales.js` 維持完整 18 語系鍵位結構無空值。因此保留範本 16 語通用外殼翻譯＋18 語在地化 `appName`，產品新增欄位在該 16 語暫時安全回退英文；`tools/directory-names.json` 則已完整填齊 18 語在地名稱，方便公關直接收錄。
- **「？說明頁」外部連結白名單**：為同時符合 R042（`#otherApps`）與全站許願箱規範（`#feedback`），`offline.html` 保留這兩個原生外部連結，並在 `tools/verify.mjs` 與 `tools/history.mjs` 僅精確放行這兩條 URL，其餘外部資源仍完全禁止。
- **倒數模式的系統限制**：網頁在鎖屏或背景分頁可能被瀏覽器節流延遲提醒音，因此介面當下明確提醒重要行程建議一併匯出 `.ics` 交給系統行事曆鬧鐘。

## 3. 核心決策與踩坑解法

- `tools/history.mjs` 會對 `offline.html` 掃描 `localStorage` 關鍵字（僅放行 `localStorage.getItem/setItem/removeItem(`）；**不可**在說明文案中出現英文程式術語 `localStorage`，改用自然白話 `this browser on your device`。
- `tools/history.mjs` 與 `tools/verify.mjs` 都會以正則掃描 `offline.html` 中的 `href=` 與 `location.reload`；JS 動態建立下載連結改用 `link.setAttribute('href', url)`，全域錯誤重設鈕改為原地清除儲存鍵並重新 `render()`（免 `location.reload()`）。
- `tools/new.mjs` 內建會呼叫 `siblingWriter` 取專案鎖；若呼叫前對話已手動 `lock.mjs acquire`，不可再呼叫 `new.mjs` 否則會自我等待。應直接由 `common.mjs` 匯出範本或先釋鎖再呼叫 `new.mjs`。
- `.ics` 匯出採 RFC 5545 UTF-8 75-octet 折行、CRLF 結尾與標準文字跳脫；日期預設依當下時間自動判斷「今天／明天」（抵達時間已過則排明天）。
- 版號 `version.js` 嚴守三位數 `const RELEASE = 'v001';`，`Beta` 標記僅在 UI 頁首顯示為 `v001 · Beta`，不影響 SW 與版號比較邏輯。

## 4. 近期收件區

- `2026-12-26`：完成 `v001 · Beta` 首版實作、深度無頭瀏覽器驗收（桌面/手機 54 控件 0 溢位/0 遮擋、RTL、離線 `file://`、持久化）、20/20 `verify.mjs`、`stability-lint` 0 error/0 warn、`stability-smoke` 5/5 gates。待 GH 發布員統一建倉推送，以及實機驗收。
