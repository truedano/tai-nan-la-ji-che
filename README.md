# 台南垃圾車（全平台版）

台南市垃圾車清運站點與班表查詢工具，依地點顯示今天還剩哪幾班、步行時間估計與 Google 地圖導航。

## 架構說明

- **`api/`**：Cloudflare Workers（Hono + Drizzle ORM + D1 SQLite + KV Geocode 快取 + 每週 Cron 自動同步資料）。
- **`web/`**：React 19 + Vite + Tailwind CSS + Leaflet 互動地圖 + PWA（支援 iOS Safari「加入主畫面」與網頁新版跳出提示）。
- **`web/android/`**：Capacitor Android 原生專案，支援 GPS 定位與 App 內自動檢查／下載／喚起系統安裝新版 APK。
- **`.github/workflows/`**：
  - `deploy-cloudflare.yml`：推送至 `main` 自動部署 API 與 Web/PWA 至 Cloudflare。
  - `android-release.yml`：推送 `v*` Tag 自動編譯並簽章 APK、發布至 GitHub Releases，並更新 `version.json` 通知舊版 App 更新。

---

## 首次部署與 GitHub CI/CD 設定清單

### 1. 建立 Cloudflare 資源
1. 登入 Cloudflare 後，建立 D1 資料庫與 KV Namespace：
   ```bash
   cd api
   npx wrangler d1 create tainan-trash-db
   npx wrangler kv namespace create GEOCACHE
   ```
2. 將輸出的 `database_id` 與 KV `id` 填入 [api/wrangler.toml](api/wrangler.toml)。
3. 建立 Cloudflare Pages 專案（名稱 `tai-nan-la-ji-che`），並取得 Workers API 與 Pages 的正式網址。
4. 首次部署後，呼叫一次 `POST https://<你的API網址>/api/refresh`（或在網頁底部按「立即更新資料」）載入約 1.4 萬筆清運點。

### 2. 產生一次性 Android 簽章金鑰（重要：請永久備份）
新舊 APK 覆蓋安裝必須使用同一把 Keystore 簽章。執行以下指令產生 `release.keystore`（需有 JDK `keytool`）：
```bash
keytool -genkey -v -keystore release.keystore -alias tainan-trash -keyalg RSA -keysize 2048 -validity 10000
```
轉成 Base64 備用（Linux / macOS / Git Bash）：
```bash
base64 -w 0 release.keystore
```

### 3. 設定 GitHub Repository Secrets & Variables
建立 GitHub Repository（設為 **Public** 才能讓所有手機免登入直接下載 Release APK），在 **Settings → Secrets and variables → Actions** 新增：

**Secrets：**
- `CLOUDFLARE_API_TOKEN`（具備 Workers / D1 / Pages 權限）
- `CLOUDFLARE_ACCOUNT_ID`
- `ANDROID_KEYSTORE_BASE64`（上方產生的 Base64 字串）
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`（例如 `tainan-trash`）
- `KEY_PASSWORD`

**Variables：**
- `VITE_API_BASE`：你的 Workers API 網址（例如 `https://tai-nan-la-ji-che-api.xxx.workers.dev`）
- `VITE_UPDATE_BASE`：你的 Cloudflare Pages 網址（例如 `https://tai-nan-la-ji-che.pages.dev`）

### 4. 發布新版 Android APK
```bash
git tag v1.0.0
git push origin v1.0.0
```
GitHub Actions 會自動編譯並簽章 APK、上傳至 GitHub Releases，並更新 Cloudflare Pages 的 `version.json`，已安裝的 Android App 開啟時就會自動跳出更新提示。
