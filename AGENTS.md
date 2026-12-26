# leave-time 專案規則與適用範圍

- 目標產品：倒推出門時間計算器（Backward Departure Planner），純靜態離線優先 Web App（通用型工具，非硬地區限定）。
- 裝置優先順序：全裝置通用（行動裝置優先，桌機雙欄並排最佳化）。
- 版號與發表階段：首版標記為 `v001 · Beta`（`version.js` 維持標準三位數 `const RELEASE = 'v001';`，畫面頁首顯示 `v001 · Beta by TaiOne`）。
- 分享歸類（R053）：帶參數／可分享行程計畫型工具（分享按鈕置於主頁次要操作區，採摘要 + `#` fragment 輸出，遵循 R102 且不靜默覆寫接收者紀錄）。
- 語系策略：Beta 期提供完整繁中（`zh-TW`）與英文（`en`）介面，其餘 16 語保留通用外殼翻譯與在地化 `appName`，產品文案安全回退至英文；`tools/directory-names.json` 已填齊 18 語在地名稱。
- 離線與白名單：`offline.html` 僅放行 `#feedback`（`https://peterkuo.github.io/webApps/feedback/` 前綴）與 `#otherApps`（`https://peterkuo.github.io/webApps/` 精確網址）兩個原生外部連結，其餘外部資源／CDN 一律禁止。
- 完整共用規範請參閱 `docs/WEBAPP-RULES.md` 與相鄰 `../webapp-kit/AGENTS.md`。
- 發布解耦：新 App 首發不在此對話執行 `gh repo create` 或 `git push`，完成本機驗收、乾淨 commit、登記 Local 清單並釋鎖後，交由「GH 發布員」統一建倉與發布。
