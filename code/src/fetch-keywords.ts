/**
 * 從總會大會「主題」API 取得所有主題的 title 與 url，寫入 keywords.json。
 *
 * 用法：
 *   node src/fetch-keywords.ts
 *   node src/fetch-keywords.ts --out keywords.json
 */
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const API_URL =
  "https://www.churchofjesuschrist.org/study/api/v3/language-pages/type/dynamic?lang=eng&uri=/general-conference/topics";
const TOPIC_PREFIX = "/general-conference/topics/";
const CODE_DIR = resolve(import.meta.dirname, "..");

export interface Keyword {
  title: string;
  /** 例如 /general-conference/topics/adversity（API 中的欄位名稱是 uri） */
  url: string;
}

interface ApiEntry {
  type?: string;
  title?: string;
  uri?: string;
}

interface ApiResponse {
  collection?: { sections?: { entries?: ApiEntry[] }[] };
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { out: { type: "string", default: resolve(CODE_DIR, "keywords.json") } },
  });

  const res = await fetch(API_URL, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as ApiResponse;

  // 第一個 section 是搜尋框，其餘是 A–Z 各字母的主題 entry；同一個 url 只保留一次
  const byUrl = new Map<string, Keyword>();
  for (const section of data.collection?.sections ?? []) {
    for (const entry of section.entries ?? []) {
      if (!entry.title || !entry.uri?.startsWith(TOPIC_PREFIX)) continue;
      if (!byUrl.has(entry.uri)) byUrl.set(entry.uri, { title: entry.title, url: entry.uri });
    }
  }

  const keywords = [...byUrl.values()];
  if (keywords.length === 0) throw new Error("API 回應中找不到任何主題（結構可能已變更）");

  const outFile = resolve(values.out);
  await writeFile(outFile, JSON.stringify(keywords, null, 2) + "\n");
  console.log(`已寫入 ${keywords.length} 個關鍵字到 ${outFile}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
