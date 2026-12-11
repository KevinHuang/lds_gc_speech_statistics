# 網站內容解析器

開發一個程式，可從指定網站的幾個網頁中，截取指定的內容，並統計後會出 excel 檔案。

## 技術棧

1. Typescript + Node.js 程式


## 規則說明

### 關鍵字清單

1. 關鍵字清單由教會網站的主題 API 取得：
   https://www.churchofjesuschrist.org/study/api/v3/language-pages/type/dynamic?lang=eng&uri=/general-conference/topics
2. 取出每個主題的 `title`（英文名稱）和 `url`（API 中的欄位名稱是 `uri`，例如 `/general-conference/topics/adversity`），存成 `keywords.json`。相同 `url` 的主題只保留一次。

### 抓取與解析網頁

3. 針對每一個關鍵字，呼叫以下網址，把 [keyword-url] 替換成該關鍵字的 `url`：
   https://www.churchofjesuschrist.org/study[keyword-url]?lang=zho
4. 在取得的網頁中找出 `<div class="libraryGridLayout-AAbjO">` 節點，再找出它下一層所有具有 `sc-omeqik-0` 這個 CSS class 的 `<a>` 元素，每一個 `<a>` 代表一篇演講。
5. 只保留指定場次的演講，也就是 `<a>` 底下 `<h6 class="... sc-omeqik-5 ...">` 的文字等於指定日期者（預設 `2026年10月`）。
6. 每篇演講取出以下內容：
   - `href`：`<a>` 的 href 屬性。
   - `url`：由 `href` 補上網域與 `?lang=zho` 的完整網址。
   - `date`：`h6.sc-omeqik-5` 的文字。
   - `speaker`：`h6.sc-omeqik-6` 的文字。
   - `title`：`h4.sc-omeqik-9` 的文字。
7. 每個關鍵字另外記錄中文主題頁的標題（網頁的 `<h1>`），作為該關鍵字的中文名稱。
8. 所有關鍵字的結果存成一個 JSON 檔（`output/talks.json`）：
   - 沒有取得任何演講的關鍵字不輸出。
   - 網址回 404 代表該主題沒有中文頁面，不算失敗。

### 整理成以演講為單位

9. 把上一步的結果轉成演講的陣列（`output/talk-labels.json`），演講不重複，以 `href` 判斷是否為同一篇。
10. 每篇演講保留 `href`、`url`、`date`、`speaker`、`title`，另加 `labels` 屬性，記錄這篇演講屬於哪些關鍵字，內容是關鍵字的中文名稱。

### 匯出 Excel

11. 把演講陣列輸出成類似樞紐分析表的 Excel 檔（`output/talk-labels.xlsx`）。
12. 第一列是標題列：A1「演講主題」、B1「演講者」、C1「標籤數」，D1 起依序是各個 label，不重複。
13. label 欄依該 label 的演講篇數遞減排序，D 欄是篇數最多的 label。
14. 第二列起每一列是一篇演講：
    - A 欄顯示 `title`，並加上連到 `url` 的超連結。
    - B 欄顯示 `speaker`。
    - C 欄統計這篇演講有多少個 label。
    - D 欄起，演講具有該欄的 label 就填 `1`，否則空白。
15. 最後一篇演講的下一列是統計列，D 欄起計算每個 label 有多少篇演講。

## 使用說明

程式放在 `code/` 目錄，分成四個步驟，每一步的輸出是下一步的輸入。

### 環境需求與安裝

- Node.js 22.18 以上（直接執行 `.ts` 檔，不需要編譯）。
- 第一次使用前先安裝套件：

```bash
cd code
npm install
```

### 一次跑完

```bash
cd code
npm run keywords && npm start && npm run labels && npm run excel
```

最後的成果是 `code/output/talk-labels.xlsx`。其中 `npm start` 要抓三百多個網頁，約需 10 分鐘。

### 各步驟說明

| 步驟 | 指令 | 程式 | 輸入 | 輸出 |
|------|------|------|------|------|
| 1. 取得關鍵字清單 | `npm run keywords` | `src/fetch-keywords.ts` | 教會網站的主題 API | `keywords.json` |
| 2. 抓取各主題的演講 | `npm start` | `src/fetch-topics.ts` | `keywords.json` | `output/talks.json` |
| 3. 整理成以演講為單位 | `npm run labels` | `src/label-talks.ts` | `output/talks.json` | `output/talk-labels.json` |
| 4. 匯出 Excel | `npm run excel` | `src/export-excel.ts` | `output/talk-labels.json` | `output/talk-labels.xlsx` |

#### 1. 取得關鍵字清單

從 `https://www.churchofjesuschrist.org/study/api/v3/language-pages/type/dynamic?lang=eng&uri=/general-conference/topics` 取出每個主題的英文 `title` 和 `url`（例如 `/general-conference/topics/adversity`），寫入 `keywords.json`。重複的主題只保留一次。

主題清單不常變動，平常不必每次都重跑這一步。

#### 2. 抓取各主題的演講

對 `keywords.json` 中的每個關鍵字，呼叫 `https://www.churchofjesuschrist.org/study[url]?lang=zho`，在網頁的 `<div class="libraryGridLayout-AAbjO">` 底下找出所有演講，只留下指定場次（預設 `2026年10月`）的演講。

- 只有取得至少一篇演講的關鍵字才會寫入 `output/talks.json`。
- 每個關鍵字會記錄英文 `keyword`、中文主題頁的標題 `keywordZh`，以及每篇演講的 `href`、`url`、`date`、`speaker`、`title`。
- 主題沒有中文頁面（網站回 404）時，終端機顯示「無中文頁面」，不算失敗。
- 其他錯誤（連線逾時、網頁結構改變等）會在終端機最後列出，且程式以結束碼 1 結束。

可用的參數：

```bash
node src/fetch-topics.ts adversity faith      # 只抓指定的關鍵字（英文 title 或 url 最後一段）
node src/fetch-topics.ts --date 2026年4月      # 改抓其他場次
node src/fetch-topics.ts --out output/apr.json # 改輸出位置
node src/fetch-topics.ts --delay 1000          # 每次請求的間隔毫秒數，預設 500
```

注意：指定關鍵字時，輸出檔只會包含這次抓的關鍵字，會覆蓋掉原本的完整結果。

#### 3. 整理成以演講為單位

把 `output/talks.json`（以關鍵字分組）轉成不重複的演講陣列，以 `href` 判斷是否為同一篇。每篇演講保留 `href`、`url`、`date`、`speaker`、`title`，並加上 `labels`，列出這篇演講所屬的所有關鍵字（中文標題）。

```bash
node src/label-talks.ts --in output/talks.json --out output/talk-labels.json
```

#### 4. 匯出 Excel

把 `output/talk-labels.json` 轉成類似樞紐分析表的 Excel：

- 第一列是標題列：A1「演講主題」、B1「演講者」、C1「標籤數」，D1 起是各個 label，不重複，依演講篇數由多到少排列（篇數相同時依第一次出現的順序）。
- 第二列起每列一篇演講：A 欄是演講標題並連結到演講網頁，B 欄是演講者，C 欄是這篇演講的 label 數，D 欄起若演講具有該欄的 label 就填 `1`，否則空白。
- 最後一篇演講的下一列是統計列：A 欄標示「演講篇數」，D 欄起是每個 label 的演講篇數。
- C 欄與統計列都是 Excel 公式（`SUM`），手動修改 `1` 之後會自動重算。

```bash
node src/export-excel.ts --in output/talk-labels.json --out output/talk-labels.xlsx
```

### 換抓其他場次

場次只在步驟 2 指定，之後的步驟照常執行：

```bash
npm start -- --date 2026年4月 && npm run labels && npm run excel
```

日期要和中文網頁上顯示的文字完全相同，例如 `2026年10月`、`2026年4月`。

### 注意事項

- 網頁解析依賴網站目前的 CSS class 名稱（`libraryGridLayout-AAbjO`、`sc-omeqik-0` 等）。網站改版後這些名稱可能改變，屆時步驟 2 會回報「找不到演講清單節點」，需要更新 `src/fetch-topics.ts` 裡的選擇器。
- `code/output/` 裡的檔案每次執行都會被覆蓋。
