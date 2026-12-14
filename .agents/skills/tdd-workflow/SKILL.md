---
name: tdd-workflow
description: >-
  台南垃圾車全平台專案的測試驅動開發（TDD）實作流程。當要新增功能、修改地址解析／班表排序／更新檢查邏輯或修 Bug 時使用，包含 Vitest 測試撰寫規範與驗證指令。
---

# 台南垃圾車 TDD 實作指南

## 1. 測試框架與檔案位置

- **後端 (`api/`)**：使用 **Vitest**
  - 純邏輯模組：`api/src/geo.ts`、`api/src/stops-sync.ts`
  - 測試檔：`api/src/**/*.test.ts`
  - 執行指令：`cd api && npm test`
- **前端 (`web/`)**：使用 **Vitest**（`jsdom` 環境）
  - 純邏輯模組：`web/src/lib/schedule.ts`、`web/src/lib/favorites.ts`、`web/src/lib/updater.ts`
  - 測試檔：`web/src/**/*.test.ts`
  - 執行指令：`cd web && npm test`

## 2. 標準 TDD 迴圈（Red → Green → Refactor）

### Step 1：Red（先寫失敗測試）
- 針對需求邊界條件（例如：台南全形數字門牌、跨日星期切換、剛過班次判定、`versionCode` 比對）寫出單元測試。
- 執行 `npm test -- --run <test-file>`，確認測試確實失敗（而非語法錯誤）。

### Step 2：Green（實作最小可通過程式碼）
- 實作對應函式或 Hono Route，再跑一次 `npm test`，確認新舊測試全數綠燈。

### Step 3：Refactor（重構）
- 檢查是否有重複邏輯或過長函式，整理後再執行：
  ```bash
  cd api && npm test && npm run typecheck
  cd web && npm test && npm run build
  ```

## 3. 撰寫測試的具體要求

- **不依賴外部網路**：測試 Nominatim、台南官方 API 或 `version.json` 時，必須以 `vi.stubGlobal("fetch", ...)` Mock HTTP 回應，確保離線與 CI 環境 100% 可重現。
- **不依賴真實時間**：涉及「今天還剩哪幾班」與 `taipeiNow` 的測試，必須明確傳入測試用 `Date` 或使用 `vi.useFakeTimers()`，避免因執行時區或時間不同而間歇失敗。
- **Bug 修復必補回歸測試**：任何使用者回報的異常（例如特定路名解析失敗），必須先將該輸入寫進測試案例重現失敗，再修正程式。
