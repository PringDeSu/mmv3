# 多個檔案：章節檔與 import

多個檔案由 kernel 之外處理：依順序把每個檔案的宣告加進同一個 Env。Kernel 不知道檔案的存在（見 [kernel.md](kernel.md)）。

檔案有兩種，由內容決定，副檔名是 `.mmv3` 或 `.mmv3.md`（見 [markdown.md](markdown.md)）：

- **普通檔**：可以有 `import`，接著是宣告。空的檔案也算普通檔。
- **章節檔**：只有 `include`，不能有 `import` 或宣告。

兩種都可以當作檢查的起點（entry）。

| | `include` | `import` |
|---|---|---|
| 寫在哪裡 | 章節檔 | 普通檔 |
| 意思 | 依我列的順序讀 | 我需要這個檔案 |
| 順序由誰決定 | 你 | 系統，被 import 的先讀 |
| 目標看得到什麼 | 排在它前面的所有檔案 | 只有它自己 import 的檔案 |

依序寫下來的內容用章節檔；可以獨立使用的檔案用 `import`。

## 章節檔

```text
// book.mmv3
include "./base.mmv3";
include "./ch1/chapter.mmv3", "./ch2/chapter.mmv3";
```

- `include` 可以指向普通檔或另一個章節檔。整棵樹會依書寫順序展開成一串普通檔。
- 展開後的每個檔案都看得到排在它前面的所有檔案，不用寫 `import`。這等於**章節檔替每個檔案自動 import 它的前一個檔案**，以下的規則都是由此而來。
- 同一個檔案只能出現一次，否則無法決定它的位置。
- 章節裡的檔案通常不能單獨檢查，要從章節檔開始。

### 章節裡的檔案使用 import

| 目標 | 結果 |
|---|---|
| 排在前面的檔案 | 可以，但沒有必要 |
| 排在後面的檔案 | 錯誤（`IMPORT_ORDER`），後面的檔案已經依賴它了 |
| 沒有列在章節裡的檔案 | 可以，會先載入它；它仍然只看得到自己 import 的檔案 |
| 章節檔 | 錯誤（`IMPORT_CHAPTER`）。要使用別人的整本書，請在自己的章節檔 `include` 它 |

## Import

```text
import "./base.mmv3", "../logic/prop.mmv3";
import "./lib/a1i.mmv3";
```

- 都要在第一個宣告之前。
- 從 entry 開始，依書寫順序載入；一個檔案 import 的檔案全部處理完，才輪到它自己。
- 同一個檔案被 import 多次，只載入一次。
- 不能循環 import。造成循環的那個 import 會報錯並略過，其餘照常檢查。
- 看得到**直接或間接** import 的所有宣告，除此之外都看不到，即使那個檔案已經因為別人的 import 而載入。例如 `main` 同時 import `a` 和 `b`，`b` 用到 `a` 的宣告時仍要自己 import `a`。

## 路徑

`include` 和 `import` 的規則相同：

- 相對於**目前這個檔案**，不是執行指令的資料夾。
- 必須以 `./` 或 `../` 開頭，而且要寫完整檔名，不會自動補 `.mmv3`。其他開頭（例如 `"@std/logic"`）保留給以後使用，目前會報錯。
- 分隔符號是 `/`。
- 路徑會先正規化，所以 `./a.mmv3` 和 `./x/../a.mmv3` 是同一個檔案。只處理字串，不會解析 symlink。
- 可以寫多行，每行最後一個路徑後面可以有逗號。

## 名稱

- 所有檔案共用同一組名稱，沒有 namespace。Type、symbol、statement 各自不可重複。
- 重複時，錯誤標在較晚處理的那個檔案，先處理的宣告有效。
- 需要區分時可以用 `.` 命名，例如 `nat.add`。
- `include`、`import` 是保留字，不能當作名稱。

## 其他檔案有錯

- 錯誤標在它自己的檔案，其中沒問題的宣告仍可使用。
- 沒通過的宣告不能使用，引用它會報錯。
- 只要有任何一個檔案出錯，整體就是 `ok: false`。

## 錯誤代號

| 代號 | 意思 | 標示的位置 |
|---|---|---|
| `PATH_INVALID` | 路徑不是以 `./` 或 `../` 開頭 | 該路徑 |
| `FILE_NOT_FOUND` | 讀不到檔案 | 該路徑 |
| `INCLUDE_DUPLICATE` | 檔案已經在章節裡，包括章節檔 include 自己 | 較後面的路徑 |
| `CHAPTER_CONTENT` | 章節檔裡有 `include` 以外的內容 | 第一個多出來的 import 或宣告 |
| `IMPORT_CYCLE` | 循環 import | 造成循環的那個路徑 |
| `IMPORT_ORDER` | import 了章節中排在後面的檔案 | 該路徑 |
| `IMPORT_CHAPTER` | import 了章節檔 | 該路徑 |
| `IMPORT_POSITION` | `.mmv3.md` 裡，`import` 寫在宣告後面的區塊 | 第一個太晚出現的路徑 |
| `DUPLICATE_NAME` | 名稱已在同一個或另一個檔案宣告 | 較晚處理的宣告 |
| `UNKNOWN_TYPE`、`UNKNOWN_SYMBOL`、`UNKNOWN_STATEMENT` | 名稱不存在、還沒宣告、宣告有錯，或宣告在沒有 import 的檔案 | 使用的地方 |

## 讀檔

核心不碰硬碟。`checkProject(entry, read)` 的 `read` 由呼叫者提供，收到正規化後的路徑，讀不到時回傳 `undefined`：

- **CLI** 從硬碟讀。
- **Server** 只找請求的 `files`，不讀硬碟，否則別人可以藉 import 讀到 server 上的檔案。`files` 的 key 必須是正規化後的路徑，例如 `lib/base.mmv3`，不能寫成 `./lib/base.mmv3`。
- `check(source)` 只檢查單一檔案（視為 `main.mmv3`），不能使用其他檔案。
