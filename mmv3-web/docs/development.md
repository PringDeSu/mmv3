# 開發文件：mmv3-web

使用方式見 [README](../README.md)。所有 repo 的分工、版本和發布方式見 [mmv3 的開發文件](../../mmv3/docs/development.md)。

這裡只有整理檔案的部分：

- 語言的行為都在 [mmv3](../../mmv3/docs/api.md)。
- 卡片、檢查的起點、跳到定義都在 [mmv3-view](../../mmv3-view/docs/development.md)，和 mmv3-vscode 共用。
- 編輯器、預覽、列表和設定都在 [mmv3-ui](../../mmv3-ui/docs/development.md)，和 mmv3-game 共用。

需要修改它們時在那裡修改，使用它們的 repo 會一起改變。

## 畫面

```text
┌────────────┬────────────────────────┬────────────────────────┐
│ 檔案        │ 編輯器                  │ 預覽                   │
│  book  ⚑   │   1 ## 推論形式         │ 推論形式                │
│  ch1/      │   3 由 `@ax-1` 得到：   │ 由 ax-1 得到：           │
│   a1i      │   5 ```mmv3            │ ┌ theorem a1i ✓ ─────┐ │
│  ch2/      │ ✓ 6 theorem a1i() …    │ │ !0         φ       │ │
│            │   7   0: ax-1[..];     │ │ 0   ax-1   φ→(ψ→φ) │ │
│            │   8   qed: ax-mp !0 @0;│ └────────────────────┘ │
│            │   9 }                  │ ────────────────────── │
│            │                        │ 搜尋：定理、symbol       │
└────────────┴────────────────────────┴────────────────────────┘
```

## 內容

| 檔案 | 用途 |
|---|---|
| `App.tsx` | 整體畫面，以及打開、跳轉和返回 |
| `store.ts` | 檔案和設定，存在 `localStorage` |
| `files.ts`、`zip.ts` | 路徑、改名、檔案樹、檢查的起點，匯出和匯入 |
| `check.ts` | `useCheck`：停止輸入 0.3 秒後檢查 |
| `FileTree.tsx` | 檔案列表 |
| `i18n.ts` | 這裡的文字，英文和中文。共用的元件的文字在 mmv3-ui 的 `text.ts` |
| `example/` | 第一次開啟時的檔案，內容複製自核心的 `test/fixtures/valid/macro-book/`，測試會檢查兩邊相同 |

## 檔案

- 專案是路徑到內容的 `Map`，資料夾只是路徑的一部分，所以沒有空資料夾。
- `localStorage` 的 key：每個檔案是 `mmv3:file:<路徑>`，介面設定是 `mmv3:<名稱>`。每個檔案各存一個，兩個分頁編輯不同的檔案時才不會互相覆蓋。
- 修改檔案一律用 `updateProject`，它收到的是最新的內容，並立刻存檔。
- 存不進去時顯示警告，下次修改時再試一次。
- 新增檔案時沒有寫副檔名就是 `.mmv3.md`。改名時維持原本的副檔名，因為 `.mmv3` 變成 Markdown 的話，內容就不會檢查了。
- 改名不會修改其他檔案的 `include` 和 `import`，但是會修改設定檔的 `entry`。
- `book.settings.json` 也是專案的檔案，但不是 mmv3：沒有上色、卡片和 ⚑。它只能移動，不能改檔名，因為改了就不再是設定檔。
- 匯入時換行統一成 `\n`，和 CodeMirror 相同，否則錯誤的位置會對不上。

## 檢查的起點

⚑ 把起點寫進專案最外層的 `book.settings.json`，沒有這個檔案時會建立，所以匯出再匯入之後還在。

- 只改變 `entry`，其他設定保留，但是排版會變成固定的縮排。
- 設定檔不是合法的 JSON 時不修改它，請使用者先修正。
- 在目前的起點按 ⚑ 會打開設定檔。刪除設定檔就沒有起點。
- 刪除起點的檔案時不修改設定檔，核心會回報找不到檔案。

1.0 把起點存在瀏覽器的 `mmv3:start`。沒有設定檔時仍然使用它，有設定檔時忽略它，規則在 `files.ts` 的 `startOf`。用 ⚑ 寫入設定檔後就清除。

**`mmv3:start` 這個 key 一定要存在**，清除是寫入空字串。`store.ts` 用「沒有這個 key」判斷第一次開啟，然後放入範例，會蓋掉同名的檔案。

## 檢查

`startOf` 的結果就是 `checkOpen` 的 `preferred`，規則見 [mmv3-view 的開發文件](../../mmv3-view/docs/development.md#從哪個檔案開始檢查)。

- 檔案有任何改變時，`useCheck` 先回傳 `undefined`，直到檢查完新的內容，所以不會拿到舊的結果。
- 預覽和列表在這段時間保留上一次的內容（`useLastCheck`），否則每次輸入都會閃一下。
- 切換檔案時沿用同一份結果，不用重新檢查同一本書。
- 在 main thread 直接執行。真的變慢時再移到 Web Worker。

## 依賴

`vite.config.ts` 的 `shareModules` 不能拿掉，理由見 [mmv3-ui](../../mmv3-ui/docs/development.md#依賴)。

## 開發

```bash
npm test && npm run build && npm run lint
```

- 新的文字要同時加到 `i18n.ts` 的英文和中文，測試會檢查兩邊的參數相同。
- `index.html` 在畫面出現之前先決定主題，規則要和 mmv3-ui 的 `theme.ts` 相同。

### 確認畫面

可以用 Firefox 在背景截圖，不會出現視窗：

```bash
npm run dev -- --port 5199 --strictPort    # 在另一個 terminal 執行
firefox --headless --no-remote --profile "$(mktemp -d)" --window-size 1400,900 \
  --screenshot "$PWD/out.png" http://localhost:5199/
```

- 每次用新的 profile，才會從範例開始，也不會動到自己的瀏覽器資料。
- 截圖不能操作畫面。要確認點擊或輸入之後的結果時，暫時在 `main.tsx` 加上執行那些動作的程式，確認完再刪除。或是加上 `--remote-debugging-port`，用 WebDriver BiDi 操作。
- 要檢查的情況：第一次開啟、只有 `mmv3:start` 的舊資料、修改設定檔、深色和淺色、展開 substitution 後繼續輸入、同檔和跨檔的連結、匯入含有 HTML 的 Markdown。

## 限制

- 下載的大小是 JavaScript 壓縮後約 490 KB，主要是 CodeMirror、KaTeX 和 Markdown。
- 預覽和編輯器沒有依比例同步捲動。
- 引用的敘述需要較新的瀏覽器，見 [mmv3-view](../../mmv3-view/docs/development.md#卡片)。

## 之後再說

自動完成、分享連結、離線安裝。
