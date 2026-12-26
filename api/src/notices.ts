export const EPA_NEWS_BASE_URL = "https://clean.tnepb.gov.tw";
export const EPA_NEWS_LIST_URL = `${EPA_NEWS_BASE_URL}/newslist.aspx`;

const ALERT_KEYWORDS = /暫停收運|停收|停止清運|停駛|颱風|豪雨|連假|春節|異動|調整|改道|恢復收運/;
const RELEVANT_CATEGORIES = new Set(["重大消息", "班表公告"]);
const RECENT_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
const FUTURE_TOLERANCE_MS = 24 * 60 * 60 * 1000;
const MAX_SUMMARY_LENGTH = 180;
const MAX_DETAIL_FETCHES = 3;

export interface EpaNewsItem {
  date: string;
  category: string;
  title: string;
  url: string;
  pinned: boolean;
}

export interface DetectedNotice {
  notice: string;
  noticeUrl: string;
}

function decodeEntities(text: string): string {
  return text
    .replaceAll("&nbsp;", " ")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)));
}

function stripTags(html: string): string {
  return decodeEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<br\s*\/?>/gi, " ")
      .replace(/<[^>]+>/g, " "),
  )
    .replace(/\s+/g, " ")
    .trim();
}

export function parseNewsList(html: string): EpaNewsItem[] {
  const items: EpaNewsItem[] = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  for (const rowMatch of html.matchAll(rowRe)) {
    const row = rowMatch[1] ?? "";
    const linkMatch = /<a\b[^>]*href=["'](newsmain\.aspx\?n_id=\d+)["'][^>]*>([\s\S]*?)<\/a>/i.exec(
      row,
    );
    if (!linkMatch) continue;
    const dateMatch = /(\d{4}-\d{2}-\d{2})/.exec(row);
    const catMatch = /class=["'][^"']*badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(row);
    const href = linkMatch[1]!;
    const title = stripTags(linkMatch[2]!);
    if (!dateMatch || !title) continue;
    items.push({
      date: dateMatch[1]!,
      category: catMatch ? stripTags(catMatch[1]!) : "",
      title,
      url: `${EPA_NEWS_BASE_URL}/${href}`,
      pinned: /newtop|置頂/.test(row),
    });
  }
  return items;
}

export function parseNewsDetail(html: string): string {
  const bodyMatch = /class=["'][^"']*fontdate[^"']*["'][^>]*>[\s\S]*?<\/p>([\s\S]*?)<hr\b/i.exec(
    html,
  );
  const raw = bodyMatch?.[1] ?? "";
  const text = stripTags(raw);
  if (text.length <= MAX_SUMMARY_LENGTH) return text;
  return `${text.slice(0, MAX_SUMMARY_LENGTH)}…`;
}

export function isNoticeRelevant(item: EpaNewsItem, nowMs: number): boolean {
  if (!RELEVANT_CATEGORIES.has(item.category)) return false;
  if (item.pinned) return true;
  const dateMs = Date.parse(`${item.date}T00:00:00+08:00`);
  if (!Number.isFinite(dateMs)) return false;
  return nowMs - dateMs <= RECENT_WINDOW_MS && dateMs <= nowMs + FUTURE_TOLERANCE_MS;
}

export function hasServiceAlertKeyword(text: string): boolean {
  return ALERT_KEYWORDS.test(text);
}

export async function detectServiceNotice(
  fetchFn: typeof fetch = fetch,
  nowMs: number = Date.now(),
): Promise<DetectedNotice | null> {
  const listRes = await fetchFn(EPA_NEWS_LIST_URL, {
    signal: AbortSignal.timeout(5_000),
    headers: { "user-agent": "tainan-trash-truck-app/1.0" },
  });
  if (!listRes.ok) {
    throw new Error(`EPA news list returned ${listRes.status}`);
  }
  const listHtml = await listRes.text();
  const candidates = parseNewsList(listHtml)
    .filter((item) => isNoticeRelevant(item, nowMs))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.date.localeCompare(a.date))
    .slice(0, MAX_DETAIL_FETCHES);

  for (const item of candidates) {
    let summary = "";
    try {
      const detailRes = await fetchFn(item.url, {
        signal: AbortSignal.timeout(4_000),
        headers: { "user-agent": "tainan-trash-truck-app/1.0" },
      });
      if (detailRes.ok) {
        summary = parseNewsDetail(await detailRes.text());
      }
    } catch {
      // Fall back to matching against title when detail page fails.
    }
    if (hasServiceAlertKeyword(`${item.title} ${summary}`)) {
      return {
        notice: summary || item.title,
        noticeUrl: item.url,
      };
    }
  }
  return null;
}
