---
trigger: always_on
---

# 測試驅動開發 (TDD) 規範

本專案（`api/` 與 `web/`）一律採用 **Red → Green → Refactor** 測試驅動開發流程：

1. **先寫測試（Red）**：新增功能、修改計算邏輯或修復 Bug 前，必須先在對應的 `*.test.ts` 撰寫會失敗的測試案例，並執行測試確認失敗原因符合預期。
2. **最小實作（Green）**：撰寫剛好能讓測試通過的最小程式碼，不預先過度設計。
3. **重構與再驗證（Refactor）**：在測試保護下整理重複邏輯或命名，並重新執行完整測試與型別檢查。
4. **純函式抽離原則**：業務邏輯（例如地址正規化、門牌解析、距離與步行時間、班表篩選、版本比對）應抽離為無副作用的純函式（`api/src/geo.ts`、`web/src/lib/schedule.ts` 等），避免混雜在 UI 或 Route handler 中導致難以測試。
5. **完成定義**：任何程式變更結束前，必須同時通過：
   - `cd api && npm test && npm run typecheck`
   - `cd web && npm test && npm run build`
