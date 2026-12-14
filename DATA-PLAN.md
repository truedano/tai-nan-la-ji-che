# Data Plan

## Context provenance
- 「我只需要知道，某一天某個地點附近，幾點有垃圾車，例如現在是晚上七點，附近還有那邊可以倒垃圾」(prior user statement; 核心畫面＝今天還剩哪幾班)
- 「好，做班表版空間：附近站點+今天還剩哪幾班」(prior user statement; 不做即時 GPS)
- 規格補充：資料用臺南市政府開放資料、可參考 garbage.yukai.dev/tainan 整理方式但以官方為準、標來源與更新日期；搜尋行政區/里別/路名或定位；收藏常用站點；停收/無班次顯示明天最早班次；提醒表定誤差 (parent handoff spec)
- 使用者確認：主要輸入是住址（例「台南市東區中華東路三段…」），地理編碼後列附近站點與今天還剩哪幾班，依距離與時間排序，顯示步行距離估計；地址框最上方最醒目，定位與行政區搜尋為輔助；收藏地址（家/公司）一鍵查詢 (parent handoff spec)
- 使用者問 Google Map 整合：地圖檢視站點圖釘、點圖釘看時間與垃圾/回收；每站附 Google 地圖導航連結 https://www.google.com/maps/dir/?api=1&destination=lat,lng (parent handoff spec；地圖渲染用內建 MapViewer，導航連結照規格格式)

## Tested sources
### 臺南市垃圾清運點資料（官方開放資料）
**Used by**: refreshData action（每週 cron＋首次 post-submit 匯入）
**Test command**: `curl -sL 'https://data.tainan.gov.tw/DataSet/Detail/57aaa860-bb03-43c2-a797-73971d6cc73d'` 取得資源 id 84df8cd6-8741-41ed-919c-5105a28ecd6d；官方 API 為 https://soa.tainan.gov.tw/Api/Service/Get/84df8cd6-8741-41ed-919c-5105a28ecd6d
**Sample output**: 欄位 AREA/ROUTEID/ROUTEORDER/VILLAGE/POINTNAME/TIME/LONGITUDE/LATITUDE/WORKDAY/RECYCLEDAY（官方頁面欄位表；API 實際送 WORKDAY）
**Processing**: soa.tainan.gov.tw 只回應台灣網路（yukai repo scripts/data/tainan.ts 明載；本機 curl 連線逾時 000 兩次），故 refreshData 先試官方 API（短逾時），失敗改抓下方每週同步鏡像；UI 標示官方來源與資料更新日期。

### yukai 台灣垃圾車地圖 data branch（官方資料每週同步鏡像）
**Used by**: refreshData action（官方 API 不可達時的實際匯入來源）
**Test command**: `curl -sL 'https://raw.githubusercontent.com/Yukaii/taiwan-garbage-truck-map/data/tainan-trash-collection-points.json'` 與 `.../data/meta.json`
**Sample output**: 200，4,097,441 bytes，14190 筆，36 區；meta.json tainan: updatedAt 2026-12-09T16:26:43Z, records 14190。首筆 {district:七股區, village:中寮里, routeId:1, location:中寮里砂崙寮7-1號路口, arrivalTime:"1643", longitude:120.1104, latitude:23.1467, garbageDays:"1356", recyclingDays:"1"}。時間範圍 0459–2117；garbageDays 最常見 "1246"（9719 筆）；週日幾乎全停收（僅 1 筆含週日）；647 個里。
**Processing**: 全量取代 stops 表；arrivalTime HHMM→分鐘數；garbageDays/recyclingDays 數字字串 1=週一…6=週六（0/7=週日）；座標轉 float。匯入前驗證筆數 >10000 才取代，失敗保留舊資料。

### Nominatim (OpenStreetMap) 地址地理編碼
**Used by**: geocode action（住址→座標）
**Test command**: `curl -s -A 'tai-nan-la-ji-che-space/1.0' 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=3&countrycodes=tw&q=台南市東區中華東路三段'`
**Sample output**: [{lat:"22.9795189", lon:"120.2280868", display_name:"中華東路三段, 崇善里, 東區, 虎尾寮, 臺南市, 701, 臺灣"}, …]
**Processing**: 查詢自動補「臺南市」前綴（若未含）、countrycodes=tw、viewbox 限臺南範圍、limit 5 供使用者選正確地址；結果座標快取於收藏地址。查無結果時提示改用定位或行政區/路名搜尋。

### 地址 fallback（2026-12-14 使用者截圖回報「台南市安南區安和路一段45…」查不到後加入）
**實測**: Nominatim 對含門牌號碼的台灣地址一律回 []（安和路一段459號、中華東路三段100號、民權路二段76號皆然；OSM 台灣幾乎無門牌資料），只查路段（安南區安和路一段）正常回傳路段片段。
**Processing**: geocode 多層 fallback——1) 原地址精確查詢；2) 解析行政區/路名/段/門牌號，比對站點資料庫地點欄位（站點含門牌號，如「安和路一段372號前」「478巷口」，安和路一段共 48 站），以號碼最接近的站點為約略中心，並回傳整條路段站點清單；3) 去門牌號查路段；4) 再去段查路名+行政區。候選附 precision（exact/section/road），UI 標示「路段約略位置、距離為估計」並列該路段當日站點。驗證案例「台南市安南區安和路一段459號」須查得到。

### 地圖選點（2026-12-14 使用者追加）
**限制**: 內建 MapViewer 只回報圖釘點擊（onSelectPlace index），不回報地圖點擊座標、無拖曳圖釘、無 camera 回呼；地圖規範禁止換其他 renderer。
**Processing**: 格點圖釘逐步對準——預設台南市中心（22.9998,120.2270）或目前查詢中心，5×5 格點間距 1600m 起，點最接近的圓點即以該點為新中心、間距÷2.5（下限 60m）並放大；方向按鈕微調（間距一半、下限 40m）；「移到目前位置」用瀏覽器定位置中。選點路名以 Nominatim reverse（zoom 17，座標四捨五入至小數 3 位快取）顯示確認；按「查這裡附近」以該座標查站點，之後可用既有收藏存為家/公司。

## Long-term data behavior
- **Refresh policy**: 每週 cron 呼叫 refreshData 更新清運點（官方 API 優先、鏡像備援）；UI 顯示資料更新日期與來源連結。
- **Growth**: stops 固定約 1.4 萬筆全量取代；favorites 為使用者收藏地址（名稱/地址/座標），使用者自行增刪。
- **Ordering**: 附近站點以 haversine 距離篩選（預設 800m、可放寬）；班次列表可切換「依距離」（越近越上面）或「依時間」（越早越上面），預設依距離，另一項為同值時的次序，同路段站點清單跟隨同一選擇，並標距離與步行分鐘（直線距離×1.3/80m·min⁻¹ 估計）；「下一班」卡維持時間最近的一班（2026-12-14 使用者先要求距離排序，後追加「讓我可以選距離或是時間排序」）。
- **Time semantics**: 一律 Asia/Taipei；「今天還剩」= 今日星期有收運且抵達時間 ≥ 現在（保留剛過 5 分鐘內標「剛過」不列入剩餘）；可切換查看其他星期（整日班表）；無剩餘班次時顯示明天（或下一個有收運日）最早班次。

## Rejected approaches
- **Tried**: 直接 curl 官方 soa.tainan.gov.tw API 兩次
  **Why rejected**: 連線逾時（000）；該主機只回應台灣網路，runtime 亦不可靠，改官方優先＋yukai 每週同步鏡像備援，資料內容仍為官方開放資料。
- **Tried**: Leaflet/OSM 或 Google Maps embed 做地圖檢視
  **Why rejected**: 平台地圖規範要求內建 MapViewer（@hatch/space-sdk/map）；Google 僅用於每站導航外連（使用者指定格式）。
