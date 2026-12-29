# leave-time 專案交接

> **目前狀態：`v001 · Beta` — 已完成本機交付與驗收，待 GH 發布員統一建倉發布。**

## 目標與使用情境

- 產品名稱：**倒推出門時間計算器（Leave Time / Backward Departure Planner）**，slug: `leave-time`。
- 核心流程：輸入目標抵達時間（24 小時制，支援自動／今天／明天），自由增減、原地編輯名稱、切換階段類型（在家／通勤／緩衝）、微調分鐘數（`−5`/`+5`、數字輸入、滑桿）並拖曳或以箭頭排序各準備階段，即時倒推出「最晚起床時間」「最晚出門時間」與垂直時間軸。
- 內建一鍵情境範本：上班、搭高鐵、國際航班、約會。
- 進階功能：一鍵匯出標準 RFC 5545 `.ics` 行事曆提醒檔（含起床、出門 `-10m`/`0m`、抵達與各階段）、即時分段倒數模式（對照目前時間 / 從第 1 步試跑、暫停、跳段、提示音開關）、以及可分享計畫摘要連結（`#` 片段，R053 + R102）。
- 適用範圍：通用型工具（非硬法規／硬格式地區限定），全裝置通用（行動優先、桌機雙欄）。

## 施工前查核與適用條件

- 查核日期：`2026-12-26`
- 已查核規範：`webApp/AGENTS.md`、`webapp-kit/AGENTS.md`、`webapp-kit/START.md`、`webapp-kit/publishing.md`、`webapp-kit/docs/TASTE.md`、`webapp-kit/design.md`、`webapp-kit/languages.md`、`webapp-kit/legal.md`。
- 版號與階段：首版 `v001 · Beta`（`version.js` 為 `const RELEASE = 'v001';`，頁首顯示 `v001 · Beta by TaiOne`）。
- R042 署名與連結：頂列 `by TaiOne` 純文字不可點擊；「？」說明底部提供 `#otherApps`（`https://peterkuo.github.io/webApps/`）另開分頁連結。
- 意見與許願箱：僅於「？」說明底部提供 `#feedback`（`https://peterkuo.github.io/webApps/feedback/?app=leave-time&v=v001&lang=...`），`offline.html` 保留並列入 `tools/verify.mjs` 與 `tools/history.mjs` 精確白名單。
- R053 分享歸類：屬「帶參數／可分享行程計畫型工具」，主頁次要區提供「分享計畫」，輸出可讀摘要＋`#` fragment 連結；接收端顯示預覽提示條，絕不靜默覆寫既有行程。
- R098 / R099：全域 `#toast` 採 Top Layer `popover="manual"`，刪除階段與重設行程提供 4.5 秒 Undo 復原。
- R100：頂列精簡（名稱、`v001 · Beta by TaiOne`、`?`），語系切換 `#language` 收折於「？」說明頁頂端顯眼處。

## 語系與公開目錄名稱

- Beta 首版：`en` 與 `zh-TW` 具備完整翻譯介面；其餘 16 語系保留範本外殼完整翻譯與各自在地化 `appName`，產品內文鍵安全回退英文（轉正前可補齊全 18 語）。
- `tools/directory-names.json` 已填齊全部 18 語系簡短在地名稱並通過 `validateDirectoryNames`。

## 檔案分工、資料保存、版本與快取機制

- `planner.js`：純函式倒推計算、跨午夜判斷、情境範本、RFC 5545 `.ics` 產生、URL `#` 分享編解碼（支援瀏覽器與 Node 單元測試）。
- `app.js`：狀態管理、本機保存（`schemaVersion: 1`，鍵名 `leave-time.state.v1` 與 `leave-time.language`，全數 `try/catch` 保護）、DOM 渲染、拖曳排序（HTML5 Drag + Touch Pointer）、分段倒數與 Web Audio 溫和提示音（結束自動 `suspend`/`close`）、全域錯誤逃生橫幅。
- `locales.js`：18 語系字典與 `detectLanguage` 規則（首選不支援一律回退英文）。
- `style.css`：無印風格中性暖紙色系、共用 Design Tokens、等寬數字防抖動、≥ 44px 觸控區、`prefers-reduced-motion` 支援。
- `sw.js`：雙軌快取（`browser` / `manual`），預快取清單涵蓋所有本機靜態檔。
- `site.js`：手動更新守衛 `canApplyUpdate()`（倒數中不重載）與正式站限定 GoatCounter（`/leave-time/`）。
- `offline.html`：由 `tools/offline.mjs` / `tools/prepare-preview.mjs` 產生之單檔離線版（內含完整 CSS/JS/LICENSE，保留兩個精確白名單外部連結）。
- `tools/icons.mjs`：原創幾何時鐘與倒推箭頭 PNG 圖示（180/192/512）。
- `history/index.json`：首版空陣列 `[]`。

## 預計 GitHub 發布規格（交由 GH 發布員單線接手）

- 儲存庫建議：`peterkuo/leave-time`（Public）
- 分支與 Pages 來源：`main` 根目錄
- 預計正式網址：`https://peterkuo.github.io/leave-time/`
- 本對話嚴守 GH 單線解耦原則：**未執行** `gh repo create`、`git push` 或 Pages 設定；已於本機 `main` 分支完成乾淨 `git commit`、登記 Local `catalog.mjs` 並釋放鎖。
- 英文 About 建議：`Backward departure planner — calculate wake-up & leave-by times, export .ics reminders, and run a live countdown offline.`

## 本機預覽、測試與建置指令

```powershell
node tools/icons.mjs
node tools/prepare-preview.mjs
node --test tools/verify.mjs
node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs leave-time
node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs leave-time --wait 180
node tools/preview.mjs
```

## 已測項目與結果

- `node --test tools/verify.mjs`：20/20 PASS（含 `planner.js` 倒推/跨午夜/`.ics`/分享 hash 單元測試、18 語目錄名稱檢查、離線單檔一致性、白名單、SW 隔離、無孤兒控制項）。
- `stability-lint.mjs leave-time`：PASS（0 error, 0 warn）。
- `stability-smoke.mjs leave-time`（經 `concurrency-gate`）：PASS（5/5 gates：clean-load、corrupt-storage、3 viewports overflow、offline-mode、rapid-clicks）。
- 深度無頭瀏覽器互動與幾何 Hit-Test（Edge headless）：
  - 0 `console.error`、0 `pageerror`。
  - 預設上班 `08:15`/`07:25` → 國際航班 `06:30`/`05:30` → 抵達 `03:00` 跨午夜 `23:30`/`22:30`（顯示 `前一天`）。
  - 新增階段（+1）、刪除階段＋Top Layer Undo 復原、倒數模擬啟動／跳段（`05:00` → `25:00`）／結束均正確。
  - Desktop `1280×800` 與 Mobile `390×844` 各 54 個可見互動控件全數 0 overflow、0 blocked、0 tooSmall。
  - `ar` RTL 與 `de` 長字串 0 overflow；`feedback` 連結參數正確。
  - `file://` 實開 `offline.html` 切換範本正常且 0 overflow；`localStorage` 重載後正確還原 `18:30`（約會範本）。

## 已知限制與實機待測項目

- 尚未在真實 iPhone Safari / iPadOS / Android Chrome 實測加入主畫面圖示名稱、Touch 拖曳排序手感、`.ics` 系統行事曆匯入與鎖屏倒數提醒延遲。
- 尚未於 GitHub Pages 線上實測 GoatCounter 請求與 PWA 更新流程（待 GH 發布員上線後補測）。
- Beta 轉正式版前須：補齊剩餘 16 語系產品內文翻譯、通過 5 角色黑盒假人驗貨（Persona QA），再移除 `Beta` 標記並升版。

## GitHub 發布紀錄（GH 發布員）
- **發布時間**：2026-12-26T17:25:05.949Z
- **GitHub 儲存庫**：https://github.com/peterkuo/leave-time（Public，分支 `main`）
- **Pages 來源**：`main` 根目錄（`/`）
- **正式網址**：https://peterkuo.github.io/leave-time/
- **發布版號**：v001
- **公關佇列**：已透過 `publish-app.mjs leave-time --sync --queue` 投遞至 `webApps` 待合批收錄。

- 2026-12-27 (v002): 依 R105/R154 補齊 `[hidden] { display: none !important; }` / `#toast:not(:popover-open):not(.show)` 防護，`stability-lint` 0 錯誤與 `stability-smoke` 8/8 通過。

## v003 回歸檢查

保留精簡外觀，檢查中心與四向邊緣是否命中同一按鈕。網頁與離線版都須可操作。
