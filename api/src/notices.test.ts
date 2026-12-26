import { describe, expect, it, vi } from "vitest";
import {
  EPA_NEWS_LIST_URL,
  detectServiceNotice,
  hasServiceAlertKeyword,
  isNoticeRelevant,
  parseNewsDetail,
  parseNewsList,
} from "./notices";

const SAMPLE_LIST_HTML = `
<table class="table table-striped table-bordered text-center">
  <tr class="bg-info text-white">
    <th>公告日期</th><th>分類</th><th>主題</th><th>點閱次數</th>
  </tr>
  <tr>
    <td>2026-12-21
      <input type="hidden" value="68" />
    </td>
    <td><span class='badge bg-news01'>重大消息</span></td>
    <td class="text-left"><a href="newsmain.aspx?n_id=68">【行憲紀念日連假】</a>
      <a href='#' class='btn btn-danger btn-sm newtop'><i class='fa fa-angle-double-up'></i> 置頂</a>
    </td>
    <td>1510</td>
  </tr>
  <tr>
    <td>2026-10-30</td>
    <td><span class='badge bg-news04'>活動推廣</span></td>
    <td class="text-left"><a href="newsmain.aspx?n_id=66">2026 臺南購物節熱烈進行中</a></td>
    <td>100</td>
  </tr>
  <tr>
    <td>2026-12-20</td>
    <td><span class='badge bg-news02'>班表公告</span></td>
    <td class="text-left"><a href="newsmain.aspx?n_id=67">東區部分路線時間調整</a></td>
    <td>200</td>
  </tr>
  <tr>
    <td>2026-09-01</td>
    <td><span class='badge bg-news01'>重大消息</span></td>
    <td class="text-left"><a href="newsmain.aspx?n_id=50">去年舊公告（已過期）</a></td>
    <td>500</td>
  </tr>
</table>
`;

const SAMPLE_DETAIL_HTML = `
<h1 class="mt-1 mb-2">最新消息</h1>
<h4 class="newstitle">【行憲紀念日連假】</h4>
<p class="fontdate text-right">發布單位：清淨家園管理科 | 日期：2026-12-21 | 點閱次數：<span class="text-primary">1510</span></p>
<p>【行憲紀念日連假｜12/25(五) 全市暫停收運 12/26(六) 全市正常收運 12/27(日) 例休】</p>
<hr>
<a href="#" onclick="history.back(-1)" class="btn btn-info">回上一頁</a>
`;

describe("parseNewsList", () => {
  it("extracts date, category, title, full URL, and pinned flag", () => {
    const items = parseNewsList(SAMPLE_LIST_HTML);
    expect(items).toHaveLength(4);
    expect(items[0]).toEqual({
      date: "2026-12-21",
      category: "重大消息",
      title: "【行憲紀念日連假】",
      url: "https://clean.tnepb.gov.tw/newsmain.aspx?n_id=68",
      pinned: true,
    });
    expect(items[1]?.pinned).toBe(false);
    expect(items[1]?.category).toBe("活動推廣");
  });
});

describe("parseNewsDetail", () => {
  it("extracts clean plain-text summary after the metadata line", () => {
    expect(parseNewsDetail(SAMPLE_DETAIL_HTML)).toBe(
      "【行憲紀念日連假｜12/25(五) 全市暫停收運 12/26(六) 全市正常收運 12/27(日) 例休】",
    );
  });

  it("truncates overly long summaries", () => {
    const longHtml = `<h4 class="newstitle">T</h4><p class="fontdate">d</p><p>${"停".repeat(250)}</p><hr>`;
    const summary = parseNewsDetail(longHtml);
    expect(summary.length).toBeLessThanOrEqual(181);
    expect(summary.endsWith("…")).toBe(true);
  });
});

describe("isNoticeRelevant & hasServiceAlertKeyword", () => {
  const nowMs = Date.parse("2026-12-26T00:00:00+08:00");

  it("filters to 重大消息/班表公告 that are pinned or within 14 days", () => {
    const items = parseNewsList(SAMPLE_LIST_HTML);
    expect(items.filter((i) => isNoticeRelevant(i, nowMs)).map((i) => i.title)).toEqual([
      "【行憲紀念日連假】",
      "東區部分路線時間調整",
    ]);
  });

  it("matches suspension and schedule-change keywords", () => {
    expect(hasServiceAlertKeyword("12/25(五) 全市暫停收運")).toBe(true);
    expect(hasServiceAlertKeyword("颱風來襲停止清運")).toBe(true);
    expect(hasServiceAlertKeyword("東區部分路線時間調整")).toBe(true);
    expect(hasServiceAlertKeyword("臺南購物節熱烈進行中")).toBe(false);
  });
});

describe("detectServiceNotice", () => {
  it("fetches list and detail page and returns the first matching alert notice", async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === EPA_NEWS_LIST_URL) {
        return new Response(SAMPLE_LIST_HTML, { status: 200 });
      }
      if (url.includes("n_id=68")) {
        return new Response(SAMPLE_DETAIL_HTML, { status: 200 });
      }
      return new Response("", { status: 404 });
    });

    const result = await detectServiceNotice(
      mockFetch,
      Date.parse("2026-12-26T00:00:00+08:00"),
    );

    expect(result).toEqual({
      notice: "【行憲紀念日連假｜12/25(五) 全市暫停收運 12/26(六) 全市正常收運 12/27(日) 例休】",
      noticeUrl: "https://clean.tnepb.gov.tw/newsmain.aspx?n_id=68",
    });
  });

  it("falls back to title if detail fetch fails but title matches keywords", async () => {
    const mockFetch = vi.fn(async (input: string | URL | Request) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      if (url === EPA_NEWS_LIST_URL) {
        return new Response(SAMPLE_LIST_HTML, { status: 200 });
      }
      return new Response("error", { status: 500 });
    });

    const result = await detectServiceNotice(
      mockFetch,
      Date.parse("2026-12-26T00:00:00+08:00"),
    );

    expect(result).toEqual({
      notice: "【行憲紀念日連假】",
      noticeUrl: "https://clean.tnepb.gov.tw/newsmain.aspx?n_id=68",
    });
  });

  it("returns null when no relevant items match alert keywords", async () => {
    const html = `
      <table>
        <tr>
          <td>2026-12-25</td>
          <td><span class='badge bg-news01'>重大消息</span></td>
          <td><a href="newsmain.aspx?n_id=99">系統維護通知</a></td>
        </tr>
      </table>`;
    const mockFetch = vi.fn(async () => new Response(html, { status: 200 }));

    const result = await detectServiceNotice(
      mockFetch,
      Date.parse("2026-12-26T00:00:00+08:00"),
    );
    expect(result).toBeNull();
  });
});
