/**
 * 讀取 output/talks.json（以關鍵字分組），轉成以演講為單位的不重複陣列，
 * 每篇演講加上 labels，記錄它出現在哪些關鍵字（中文 title）底下。
 *
 * 用法：
 *   node src/label-talks.ts
 *   node src/label-talks.ts --in output/talks.json --out output/talk-labels.json
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";

const CODE_DIR = resolve(import.meta.dirname, "..");

interface Talk {
  href: string;
  url: string;
  date: string;
  speaker: string;
  title: string;
}

interface LabeledTalk extends Talk {
  labels: string[];
}

interface TalksFile {
  results: { keyword: string; keywordZh?: string; talks: Talk[] }[];
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      in: { type: "string", default: resolve(CODE_DIR, "output/talks.json") },
      out: { type: "string", default: resolve(CODE_DIR, "output/talk-labels.json") },
    },
  });

  const inFile = resolve(values.in);
  const data = JSON.parse(await readFile(inFile, "utf8")) as TalksFile;
  if (!Array.isArray(data.results)) throw new Error(`${inFile} 缺少 results 陣列`);

  // 以 href 判斷是否為同一篇演講，順序依第一次出現的先後
  const byHref = new Map<string, LabeledTalk>();
  for (const { keyword, keywordZh, talks } of data.results) {
    // 用中文主題頁的標題當 label；萬一沒有才退回英文 title
    const label = keywordZh || keyword;
    for (const { href, url, date, speaker, title } of talks) {
      let talk = byHref.get(href);
      if (!talk) {
        talk = { href, url, date, speaker, title, labels: [] };
        byHref.set(href, talk);
      }
      if (!talk.labels.includes(label)) talk.labels.push(label);
    }
  }

  const talks = [...byHref.values()];
  const outFile = resolve(values.out);
  await mkdir(dirname(outFile), { recursive: true });
  await writeFile(outFile, JSON.stringify(talks, null, 2) + "\n");
  console.log(`已寫入 ${outFile}（${talks.length} 篇演講，來自 ${data.results.length} 個關鍵字）`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
