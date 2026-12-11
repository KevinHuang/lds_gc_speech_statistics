/**
 * 依 keywords.json 的關鍵字清單抓取總會大會主題頁，解析出指定場次（預設 2026年10月）
 * 的演講，並把所有關鍵字的結果寫進同一個 JSON 檔。
 *
 * 用法：
 *   node src/fetch-topics.ts                       # 處理 keywords.json 裡的全部關鍵字
 *   node src/fetch-topics.ts adversity faith       # 只處理指定的關鍵字（比對 title 或 url 最後一段）
 *   node src/fetch-topics.ts --date 2026年4月 --out output/apr.json
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import * as cheerio from "cheerio";

const BASE_URL = "https://www.churchofjesuschrist.org";
const LANG = "zho";
const NO_PAGE_NOTE = "無中文頁面";
const CODE_DIR = resolve(import.meta.dirname, "..");

interface Keyword {
  title: string;
  url: string;
}

interface Talk {
  href: string;
  url: string;
  date: string;
  speaker: string;
  title: string;
}

interface KeywordResult {
  keyword: string;
  /** 中文主題頁上的標題（h1），例如「逆境」 */
  keywordZh: string;
  keywordUrl: string;
  /** 實際抓取的網頁網址 */
  url: string;
  /** 該主題頁上的演講總數（未篩選場次） */
  totalTalks: number;
  /** 符合指定場次的演講 */
  talks: Talk[];
  /** 非錯誤的備註，例如「無中文頁面」（主題頁回 404） */
  note?: string;
  error?: string;
}

function topicUrl(keywordUrl: string): string {
  return `${BASE_URL}/study${keywordUrl}?lang=${LANG}`;
}

/** 把相對 href 轉成帶 lang 參數的完整網址 */
function absoluteUrl(href: string): string {
  const url = new URL(href, BASE_URL);
  if (!url.searchParams.has("lang")) url.searchParams.set("lang", LANG);
  return url.toString();
}

/** 解析主題頁 HTML，回傳中文標題與格狀清單下所有演講；找不到格狀清單時 talks 為 null */
function parsePage(html: string): { titleZh: string; talks: Talk[] | null } {
  const $ = cheerio.load(html);
  const text = (el: ReturnType<typeof $>) => el.first().text().replace(/\s+/g, " ").trim();

  const titleZh = text($("h1")) || text($("title"));
  const grid = $("div.libraryGridLayout-AAbjO");
  if (grid.length === 0) return { titleZh, talks: null };

  const talks = grid
    .children("a.sc-omeqik-0")
    .toArray()
    .map((a) => {
      const $a = $(a);
      const href = $a.attr("href") ?? "";
      return {
        href,
        url: href ? absoluteUrl(href) : "",
        date: text($a.find("h6.sc-omeqik-5")),
        speaker: text($a.find("h6.sc-omeqik-6")),
        title: text($a.find("h4.sc-omeqik-9")),
      };
    });
  return { titleZh, talks };
}

async function fetchKeyword(keyword: Keyword, targetDate: string): Promise<KeywordResult> {
  const url = topicUrl(keyword.url);
  const result: KeywordResult = {
    keyword: keyword.title,
    keywordZh: "",
    keywordUrl: keyword.url,
    url,
    totalTalks: 0,
    talks: [],
  };
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0", "Accept-Language": "zh-TW,zh;q=0.9" },
      signal: AbortSignal.timeout(30_000),
    });
    if (res.status === 404) {
      result.note = NO_PAGE_NOTE;
      return result;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const { titleZh, talks: all } = parsePage(await res.text());
    result.keywordZh = titleZh;
    if (all === null) throw new Error("找不到演講清單節點（頁面結構可能已變更）");

    result.totalTalks = all.length;
    result.talks = all.filter((t) => t.date === targetDate);
  } catch (err) {
    result.error = err instanceof Error ? err.message : String(err);
  }
  return result;
}

async function loadKeywords(file: string): Promise<Keyword[]> {
  const data: unknown = JSON.parse(await readFile(file, "utf8"));
  const valid =
    Array.isArray(data) &&
    data.every(
      (k) =>
        typeof k === "object" && k !== null && typeof k.title === "string" && typeof k.url === "string",
    );
  if (!valid) {
    throw new Error(`${file} 必須是 [{ "title": ..., "url": ... }] 陣列，可用 npm run keywords 重新產生`);
  }
  return data as Keyword[];
}

async function main(): Promise<void> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      keywords: { type: "string", default: resolve(CODE_DIR, "keywords.json") },
      out: { type: "string", default: resolve(CODE_DIR, "output/talks.json") },
      date: { type: "string", default: "2026年10月" },
      delay: { type: "string", default: "500" },
    },
  });

  let keywords = await loadKeywords(resolve(values.keywords));
  if (positionals.length > 0) {
    const wanted = new Set(positionals.map((p) => p.toLowerCase()));
    keywords = keywords.filter(
      (k) => wanted.has(k.title.toLowerCase()) || wanted.has(k.url.split("/").pop() ?? ""),
    );
  }
  if (keywords.length === 0) throw new Error("沒有任何關鍵字");

  const delayMs = Number(values.delay);
  const results: KeywordResult[] = [];

  for (const [i, keyword] of keywords.entries()) {
    if (i > 0 && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const r = await fetchKeyword(keyword, values.date);
    results.push(r);
    const status = r.error
      ? `失敗：${r.error}`
      : (r.note ?? `${r.talks.length} 篇（全部 ${r.totalTalks} 篇）`);
    console.log(`[${i + 1}/${keywords.length}] ${keyword.title} → ${status}`);
  }

  // 只輸出有取得演講的關鍵字；沒有演講的（含無中文頁面、抓取失敗）只顯示在終端機
  const withTalks = results.filter((r) => r.talks.length > 0);

  const outFile = resolve(values.out);
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(
    outFile,
    JSON.stringify(
      { generatedAt: new Date().toISOString(), targetDate: values.date, results: withTalks },
      null,
      2,
    ) + "\n",
  );

  const failed = results.filter((r) => r.error);
  const noPage = results.filter((r) => r.note === NO_PAGE_NOTE);
  console.log(
    `已寫入 ${outFile}（共處理 ${results.length} 個關鍵字，輸出 ${withTalks.length} 個有演講的；` +
      `${noPage.length} 個${NO_PAGE_NOTE}，${failed.length} 個失敗）`,
  );
  for (const r of failed) console.error(`失敗：${r.keyword}（${r.url}）→ ${r.error}`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
