/**
 * 讀取 output/talk-labels.json，輸出成類似樞紐分析表的 Excel 檔：
 *   第一列：演講主題 | 演講者 | 標籤數 | label1 | label2 | ...
 *   之後每列一篇演講，C 欄是這篇演講的 label 數，D 欄起具有該 label 的欄位填 1，否則空白。
 *   最後一列是統計列，D 欄起是每個 label 的演講篇數。
 *   label 欄依演講篇數由多到少排列。
 *
 * 用法：
 *   node src/export-excel.ts
 *   node src/export-excel.ts --in output/talk-labels.json --out output/talk-labels.xlsx
 */
import { mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import ExcelJS from "exceljs";

const CODE_DIR = resolve(import.meta.dirname, "..");
const FIXED_HEADERS = ["演講主題", "演講者", "標籤數"];
const COUNT_COLUMN = 3;
const TOTAL_ROW_TITLE = "演講篇數";

interface LabeledTalk {
  url: string;
  speaker: string;
  title: string;
  labels: string[];
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: {
      in: { type: "string", default: resolve(CODE_DIR, "output/talk-labels.json") },
      out: { type: "string", default: resolve(CODE_DIR, "output/talk-labels.xlsx") },
    },
  });

  const inFile = resolve(values.in);
  const talks = JSON.parse(await readFile(inFile, "utf8")) as LabeledTalk[];
  if (!Array.isArray(talks)) throw new Error(`${inFile} 必須是演講陣列`);

  // 先算出每個 label 的演講篇數（同一篇演講內重複的 label 只算一次）
  const talkCounts = new Map<string, number>();
  for (const talk of talks) {
    for (const label of new Set(talk.labels)) {
      talkCounts.set(label, (talkCounts.get(label) ?? 0) + 1);
    }
  }

  // label → 欄號（1 起算），依演講篇數遞減排列；篇數相同時維持第一次出現的順序
  const labelColumns = new Map<string, number>();
  [...talkCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .forEach(([label], i) => labelColumns.set(label, FIXED_HEADERS.length + i + 1));

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("演講標籤", {
    views: [{ state: "frozen", xSplit: FIXED_HEADERS.length, ySplit: 1 }],
  });

  const rowLabelCounts: number[] = [];
  talks.forEach((talk, i) => {
    const row = sheet.getRow(i + 2);
    const titleCell = row.getCell(1);
    if (talk.url) {
      titleCell.value = { text: talk.title, hyperlink: talk.url };
      titleCell.font = { color: { argb: "FF0563C1" }, underline: true };
    } else {
      titleCell.value = talk.title;
    }
    row.getCell(2).value = talk.speaker;
    const labelCount = new Set(talk.labels).size;
    for (const label of talk.labels) {
      const cell = row.getCell(labelColumns.get(label)!);
      cell.value = 1;
      cell.alignment = { horizontal: "center" };
    }
    row.getCell(COUNT_COLUMN).alignment = { horizontal: "center" };
    rowLabelCounts.push(labelCount);
  });

  // 每篇演講的 label 數（C 欄）與每個 label 的演講篇數（統計列）都用公式，手動修改 1 之後會自動重算
  const firstRow = 2;
  const lastRow = talks.length + 1;
  const totalRow = sheet.getRow(lastRow + 1);
  if (talks.length > 0 && labelColumns.size > 0) {
    const firstLabel = sheet.getColumn(FIXED_HEADERS.length + 1).letter;
    const lastLabel = sheet.getColumn(FIXED_HEADERS.length + labelColumns.size).letter;
    rowLabelCounts.forEach((count, i) => {
      const r = firstRow + i;
      sheet.getRow(r).getCell(COUNT_COLUMN).value = {
        formula: `SUM(${firstLabel}${r}:${lastLabel}${r})`,
        result: count,
      };
    });

    totalRow.getCell(1).value = TOTAL_ROW_TITLE;
    for (const [label, col] of labelColumns) {
      const letter = sheet.getColumn(col).letter;
      totalRow.getCell(col).value = {
        formula: `SUM(${letter}${firstRow}:${letter}${lastRow})`,
        result: talkCounts.get(label) ?? 0,
      };
    }
    totalRow.font = { bold: true };
    totalRow.alignment = { horizontal: "center" };
    totalRow.getCell(1).alignment = { horizontal: "left" };
  }

  const header = sheet.getRow(1);
  header.values = [...FIXED_HEADERS, ...labelColumns.keys()];
  header.font = { bold: true };
  header.alignment = { horizontal: "center", vertical: "middle" };

  sheet.getColumn(1).width = 44;
  sheet.getColumn(2).width = 22;
  sheet.getColumn(COUNT_COLUMN).width = 9;
  for (const [label, col] of labelColumns) {
    // 中文字約佔兩個字元寬
    sheet.getColumn(col).width = Math.max(6, [...label].length * 2.2 + 2);
  }

  const outFile = resolve(values.out);
  await mkdir(dirname(outFile), { recursive: true });
  await workbook.xlsx.writeFile(outFile);
  console.log(`已寫入 ${outFile}（${talks.length} 篇演講，${labelColumns.size} 個 label 欄）`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
