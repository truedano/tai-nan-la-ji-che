# 台南垃圾車（全平台版） / Tainan Trash Truck

[繁體中文](#繁體中文) | [English](#english)

---

<a id="繁體中文"></a>

## 繁體中文

- **線上網址**：https://tai-nan-la-ji-che.pages.dev/

台南市垃圾車清運站點與班表查詢工具，幫助你快速確認今天還有哪些班次、距離多遠與如何前往。

### 主要功能

- **地點查詢**：支援 GPS 自動定位或手動輸入地址搜尋附近清運點。
- **今日剩餘班次**：自動過濾已過時段，顯示今天還剩哪幾班垃圾車。
- **時段篩選**：支援快捷時段（全部／上午／下午／晚上）與自訂起訖時間篩選（支援單邊輸入），快速找出特定時段的班次。
- **步行時間與導航**：顯示預估步行時間，並提供 Google 地圖一鍵導航。
- **互動地圖**：在地圖上檢視各清運站點位置與詳細資訊。
- **到站提醒（Android App 限定）**：可為站點設定提前 5 / 10 / 15 分鐘的本地重複通知，不需依賴伺服器推播。
- **停收與清運異動公告**：整合環保局清運最新消息（`clean.tnepb.gov.tw`），後端定時自動偵測連假、颱風或臨時停收公告並於首頁橫幅提醒。
- **回收分類與大型家具資訊**：內建一般垃圾、資源回收、廚餘分類與大型家具預約清運說明，並附環保局官網連結。
- **多平台支援**：
  - **網頁 / PWA**：開啟即用，支援一鍵加入手機桌面當作獨立 App 使用，有新版時會跳出更新提示。
  - **Android App**：可從 GitHub Releases 下載安裝 APK，開啟 App 時僅自動檢查 APK 更新，不會顯示網頁版更新提示。

### 如何加入手機桌面（當作 App 使用）

- **Android（Chrome / Edge）**：用 Chrome 打開 https://tai-nan-la-ji-che.pages.dev/ 後，點擊畫面底部跳出的 **「一鍵安裝」** 橫幅（或點瀏覽器右上角選單 `⋮` → **「安裝應用程式」／「加到主畫面」**）即可。
- **iOS（iPhone / iPad Safari）**：用 **Safari** 打開 https://tai-nan-la-ji-che.pages.dev/ → 點下方 **「分享」** 按鈕 → 選擇 **「加入主畫面」** 即可。

### 使用方式

1. 開啟網頁或 Android App，允許定位權限（或手動輸入想查詢的地址）。
2. 查看附近清運站點的今日剩餘班次、清運時間與預估步行時間。
3. 點選站點可於地圖查看位置，或直接點擊開啟 Google 地圖導航前往。

---

<a id="english"></a>

## English

- **Live Web App**: https://tai-nan-la-ji-che.pages.dev/

A Tainan City garbage truck collection point and schedule lookup tool to help you quickly check remaining pickups for today, distance, and directions.

### Features

- **Location Search**: Use GPS geolocation or enter an address manually to find nearby collection points.
- **Remaining Pickups Today**: Automatically filters out past schedules and shows only the remaining pickups for today.
- **Time-Range Filtering**: Filter schedules by quick presets (All / Morning / Afternoon / Evening) or a custom start/end time range (single-sided bounds supported).
- **Walking Time & Navigation**: Estimates walking time and provides one-tap Google Maps navigation.
- **Interactive Map**: View collection points and their details directly on the map.
- **Pickup Reminders (Android App only)**: Schedule recurring local notifications 5 / 10 / 15 minutes before pickup with no backend push required.
- **Service Disruption Notice**: Integrates with Tainan EPA clean-up news (`clean.tnepb.gov.tw`) and automatically checks for holiday, typhoon, or suspension notices to display in the home banner.
- **Recycling & Bulky Waste Guide**: Built-in reference for general trash, recycling, food waste, and bulky waste reservation rules with official EPA links.
- **Cross-Platform**:
  - **Web / PWA**: Works in desktop and mobile browsers, and can be added to your phone's home screen as a standalone app with update notifications.
  - **Android App**: Download and install the APK from GitHub Releases; the app checks for APK updates on launch without showing web/PWA update prompts.

### Add to Home Screen

- **Android (Chrome / Edge)**: Open https://tai-nan-la-ji-che.pages.dev/ and tap the **"一鍵安裝" (Install)** banner at the bottom (or open the browser menu `⋮` → **Install app / Add to Home screen**).
- **iOS (Safari)**: Open https://tai-nan-la-ji-che.pages.dev/ in **Safari** → tap the **Share** button → **Add to Home Screen**.

### How to Use

1. Open the web app or Android app and allow location access (or enter an address manually).
2. Browse nearby collection points, remaining pickup times for today, and estimated walking time.
3. Select a point to view it on the map or launch Google Maps for navigation.
