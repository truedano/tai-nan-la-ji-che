const EPA_HOME_URL = "https://web.tainan.gov.tw/epb/";

export function RecycleGuide() {
  return (
    <section className="mt-8" aria-label="回收分類與大型家具清運資訊">
      <details className="group rounded-[var(--radius)] bg-[var(--surface)] p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between font-bold">
          <span>回收分類、廚餘與大型家具規定</span>
          <span className="text-sm font-normal text-[var(--dim)] group-open:hidden">
            點開查看
          </span>
          <span className="hidden text-sm font-normal text-[var(--dim)] group-open:inline">
            收合
          </span>
        </summary>
        <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3 text-sm leading-6">
          <div>
            <h3 className="font-semibold">一般垃圾</h3>
            <p className="text-[var(--dim)]">
              請使用透明或可辨識內容物之垃圾袋打包，依表定時間投入垃圾車（週日多數路線停收）。
            </p>
          </div>
          <div>
            <h3 className="font-semibold">資源回收</h3>
            <p className="text-[var(--dim)]">
              標示「回收」之班次可一併交運（紙類、塑膠容器、鐵鋁罐、玻璃、廢乾電池等請先分類壓扁）。高壓瓶罐（瓦斯罐、噴漆等）請先排空並單獨交給清潔隊員，勿直接丟入壓縮車。
            </p>
          </div>
          <div>
            <h3 className="font-semibold">廚餘（養豬 / 堆肥）</h3>
            <p className="text-[var(--dim)]">
              請瀝乾水分後分別投入垃圾車後方廚餘桶：熟食殘渣放「養豬廚餘」，生菜葉、果皮、茶葉渣放「堆肥廚餘」。大骨、貝殼、竹筷、牙籤等硬物請改丟一般垃圾。
            </p>
          </div>
          <div>
            <h3 className="font-semibold">大型家具 / 巨大廢棄物</h3>
            <p className="text-[var(--dim)]">
              沙發、床墊、桌椅、大型家電等<strong>不可直接丟垃圾車</strong>
              ，請先聯絡所在行政區清潔隊電話預約清運時間與放置地點（或撥打臺南市民服務專線 1999 轉接）。
            </p>
          </div>
          <div className="pt-1">
            <a
              href={EPA_HOME_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-10 items-center rounded-full bg-[#e7f0ea] px-4 font-semibold text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
            >
              臺南市政府環境保護局官網（各區清潔隊／清運規定）↗
            </a>
          </div>
        </div>
      </details>
    </section>
  );
}
