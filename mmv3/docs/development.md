# 開發文件：mmv3

語言的規則見 [README 的文件列表](../README.md#文件)，這裡說明程式怎麼組成、修改時要注意什麼，以及所有專案的版本和依賴。

## 所有專案

```text
mmv3  ←  mmv3-view  ←  mmv3-vscode
                    ←  mmv3-ui  ←  mmv3-web
                                ←  mmv3-game
```

| Repo | 負責 | 開發文件 |
|---|---|---|
| `mmv3` | 語言的所有行為：語法、檢查、多個檔案、Markdown、LaTeX | 這份 |
| `mmv3-view` | 把檢查結果變成卡片、尋找檢查的起點、跳到定義 | [development.md](../../mmv3-view/docs/development.md) |
| `mmv3-ui` | 網頁的編輯器、預覽和宣告的列表（React） | [development.md](../../mmv3-ui/docs/development.md) |
| `mmv3-vscode` | VS Code extension，正式寫定理的環境 | [development.md](../../mmv3-vscode/docs/development.md) |
| `mmv3-web` | 網頁版，用來試用和暫時寫一些東西 | [development.md](../../mmv3-web/docs/development.md) |
| `mmv3-game` | 把一本書當作地圖的證明遊戲，有網頁、下載版（Electron）和命令列 | [plan.md](../../mmv3-game/docs/plan.md) |

- 所有專案放在同一個 repo，用相對路徑互相連結。Commit 的標題以專案的名稱開頭，例如 `mmv3-view: Export relativePath`。
- 只有正式寫定理時才需要的功能，例如第三方 macro 和展開 `derive`，放在 `mmv3-vscode`，不放在 `mmv3-web`。
- 每個專案只做自己的事。下游需要不同的行為時，到上游修改，不要在下游繞過或重寫。

## 檢查的流程

```text
原始碼 → markdown.ts → parse.ts → elaborate.ts → kernel/
         找出區塊       語法樹      補上省略的內容   決定是否成立
              └────── check.ts 決定檔案的順序和可見範圍 ──────┘
```

| 檔案 | 用途 |
|---|---|
| `kernel/` | 唯一決定定理是否成立的地方，規則見 [kernel.md](kernel.md) |
| `syntax/mmv3.grammar` | Lezer 的文法。`parser.gen.ts` 由它產生，不要直接修改 |
| `syntax/parse.ts` | 把語法樹轉成宣告（`Decl`），記下語法錯誤 |
| `markdown.ts` | 找出 `.mmv3.md` 裡的區塊、term 和引用 |
| `path.ts` | 處理 `include` 和 `import` 的路徑 |
| `check.ts` | `checkProject` 和 `checkBook`：展開章節、依 `import` 排序、決定每個檔案看得到什麼 |
| `settings.ts` | 讀取 `book.settings.json` |
| `elaborate.ts`、`sentence.ts` | 把宣告轉成 kernel 的物件：尋找名稱、組成 term、補上 substitution、產生錯誤訊息 |
| `macro.ts` | Macro 的介面，執行 macro 並接住它的錯誤 |
| `macros/` | 內建的 macro，只能使用介面提供的東西 |
| `expand.ts` | 把 `derive` 寫成一般的定理 |
| `latex.ts`、`json.ts` | 顯示用的輸出 |
| `index.ts` | 對外的 API |
| `cli.ts`、`server.ts` | 命令列和本機的 server。只有它們可以使用 Node 的 API |

## 不能破壞的規則

1. **只有 kernel 能決定定理是否成立。** Elaborator 可以猜錯或漏報，但所有定理都要經過 `addTheorem`。Kernel 不能 import 外面的檔案，由 `src/kernel/tsconfig.json` 檢查。
2. **核心不依賴 Node 或 DOM。** 從 `index.ts` 用到的檔案都要能在瀏覽器執行，由 `tsconfig.core.json` 檢查。
3. **任何內容都不會讓檢查 throw。** 寫到一半的檔案也要能檢查，問題放在 `diagnostics`。只有讀不到 `entry` 時會 throw。
4. **一個錯誤只回報一次。** 由前面的錯誤引起的不回報。名稱有錯時要說明原因，例如宣告在後面，或沒有 import。
5. **深度由使用者決定的地方不用遞迴**，例如括號、term 和 import，否則會 stack overflow。顯示 term 的程式有 symbol 數量的上限，所以可以遞迴。
6. **Term 不能直接展開。** 相同的子樹共用同一個物件，展開後可能指數成長。
7. **錯誤代號是對外的 API**，下游會用它判斷。訊息可以隨時修改。
8. **檢查別人的書不會執行別人的程式。** Macro 由呼叫核心的程式傳入，檔案只能用名稱選用。

Node 直接執行 `.ts`，所以 import 要寫副檔名，也不能使用 `enum` 之類需要轉換的語法。

## 開發

```bash
npm install
npm run check        # 型別檢查 + 測試 + build
npm run grammar      # 修改 mmv3.grammar 之後，重新產生 parser.gen.ts
```

在這裡不需要 build，但其他專案使用的是 `dist/`。修改後沒有 build，其他專案看到的還是舊的行為。

### 新增一種宣告或語法

這裡：

1. `mmv3.grammar`，再執行 `npm run grammar`。
2. `parse.ts` 的 `Decl`、`elaborate.ts` 的 `#declare`。
3. 結果有新的內容時：`Declaration`、`json.ts`、`index.ts`。
4. 測試和語言的文件。新的錯誤代號要寫進文件。

其他專案也要跟著改，否則不會上色或顯示：

| Repo | 檔案 |
|---|---|
| `mmv3-view` | `definition.ts` 的 `USES` 和 `DECLARATIONS`，`card.ts` 怎麼顯示 |
| `mmv3-vscode` | `syntaxes/mmv3.tmLanguage.json`。`proof` 和 `substitution` 的 `end` 也列出了宣告的關鍵字 |
| `mmv3-ui` | `language.ts` 的 `styleTags` 和 `DECLARATION` |
| `mmv3-game` | `submit.ts` 的 `usedNames`，以及 `map.ts` 怎麼分類 |

### 測試

`test/` 依 `src/` 的模組分類。`test/fixtures/` 是完整的範例，`valid/` 都要通過，`invalid/` 都不能通過。

其他專案也會用到這些範例：mmv3-vscode 的測試和試用使用 `valid/`，mmv3-game 的測試用它們當作地圖，內建的 `macro-book` 也複製自 `valid/macro-book/`，修改後要自己同步。

教學在 mmv3-web（`src/example/`）和 mmv3-game（`web/src/maps/tutorial/`）各有一份，修改時兩邊都要改。mmv3-game 的測試會檢查這些複本都相同。

### 效能

檢查在呼叫者的 thread 直接執行。每個定理有兩行證明時，2 千個約 0.05 秒，2 萬個約 0.5 秒，`.mmv3` 和 `.mmv3.md` 差不多（2026 年 12 月測量）。

## 版本和依賴

每個專案有自己的版本，寫在 `package.json`，從 1.0.0 開始。只有修改過的專案需要增加版本，所以版本不一定相同。

| 增加 | 什麼時候 |
|---|---|
| major（2.0.0） | 原本通過的檔案不再通過，或移除、改變了 API 或錯誤代號 |
| minor（1.1.0） | 新增語法、API、錯誤代號或功能。新增保留字也算，雖然剛好用它當名稱的檔案要改名 |
| patch（1.0.1） | 修正錯誤，不影響使用方式 |

### 依賴怎麼寫

| Repo | 需要 |
|---|---|
| `mmv3-view` | `mmv3` |
| `mmv3-ui`、`mmv3-vscode` | `mmv3`、`mmv3-view` |
| `mmv3-web` | `mmv3`、`mmv3-view`、`mmv3-ui` |
| `mmv3-game` | `mmv3`，網頁還需要 `mmv3-view` 和 `mmv3-ui`。這兩個寫在 `devDependencies`，因為命令列不需要 |

每個依賴寫在 `package.json` 的兩個地方：

```json
"engines": { "mmv3": "^1.0.0" },
"dependencies": { "mmv3": "file:../mmv3" }
```

- `dependencies` 決定從哪裡安裝。`file:` 會連結到旁邊的資料夾，所以修改後不用重新安裝。
- `engines` 是需要的版本。npm 不檢查 `file:` 的版本，所以由每個專案的 `test/dependencies.test.ts` 檢查，`npm test` 時會執行。
- 不要把 `dependencies` 改成 `"^1.0.0"`：這些套件沒有發布，npm 會去公開的 registry 找同名的套件。
- 也不要用 `peerDependencies`：之後執行 `npm install ../mmv3-view` 時，npm 會把 `mmv3` 的 `file:` 改掉。

### 安裝全部

```bash
(cd mmv3 && npm install && npm run build)
(cd mmv3-view && npm install)
(cd mmv3-ui && npm install)
(cd mmv3-vscode && npm install)
(cd mmv3-web && npm install)
(cd mmv3-game && npm install)
(cd mmv3-game/desktop && npm install)     # 只有下載版需要，包含 Electron，比較大
```

順序不能改變，因為 `mmv3` 要先有 `dist/`。`mmv3-view` 和 `mmv3-ui` 不用 build。

### 發布新版本

依 `mmv3`、`mmv3-view`、`mmv3-ui`、`mmv3-vscode`、`mmv3-web` 和 `mmv3-game` 的順序，對每個修改過的專案：

1. 用到上游新增的東西時，提高 `engines` 裡的版本，例如 `"mmv3": "^1.1.0"`。
2. `npm version 1.1.0 --no-git-tag-version`，再執行 `npm install` 更新 `package-lock.json`。
3. 執行所有檢查。`mmv3-web` 是 `npm test && npm run build && npm run lint`，其他的是 `npm run check`。
4. Commit，合併到 `main`，加上 tag。名稱以專案開頭，例如 `mmv3-view-v1.1.0`。

`mmv3-game` 的 `desktop/` 有自己的 `package.json`，第 2 步也要在那裡做一次，版本要相同，測試會檢查。上傳 `mmv3-game-v*` 的 tag 之後，GitHub 會做出三個系統的安裝檔，見下面。

要回到某個版本時，切換到它的 tag，其他專案也會是當時的內容。

## GitHub Actions

| 檔案 | 什麼時候 | 做什麼 |
|---|---|---|
| `check.yml` | push 到 `main`，以及 PR | 執行所有專案的檢查。`main` 通過之後更新網站 |
| `desktop.yml` | 上傳 `mmv3-game-v*` 的 tag，或手動執行 | 在 Linux、Windows 和 macOS 測試並打包下載版。有 tag 時放進草稿的 Release，確認後再自己發布 |

- 專案的順序和安裝方式改變時，這兩個檔案也要改。
- 安裝檔沒有憑證，所以第一次打開時系統會警告。macOS 的用 ad-hoc 簽章，完全沒有簽章的話，Apple 晶片的 Mac 不會執行。

### 網站

`node site/build.ts` 把首頁（`site/index.html`）、mmv3-game（`game/`）和 mmv3-web（`web/`）放在 `site/dist/`。

- 兩個網頁的 `base` 是 `./`，所以網站可以放在任何路徑。
- 兩個網頁在同一個網域，會共用瀏覽器的儲存空間，所以名稱不能重複：mmv3-web 的以 `mmv3:` 開頭，mmv3-game 的以 `mmv3-game:` 開頭。
- 玩家的存檔跟著網域。改變路徑沒有影響，換網域就看不到原本的存檔。
- 網站放在另一個公開的 repo [PringDeSu.github.io](https://github.com/PringDeSu/PringDeSu.github.io) 的 `mmv3/`，網址是 <https://pringdesu.github.io/mmv3/>。這個 repo 不公開，免費帳號不能使用它的 GitHub Pages。只有打包好的網頁會公開。
- `check.yml` 用 deploy key 寫入那個 repo：公鑰在那裡的 Settings → Deploy keys，要允許寫入；私鑰是這裡的 Actions secret `SITE_DEPLOY_KEY`。
- 那個 repo 的 `mmv3/` 每次都會整個換掉，不要直接修改。其他的檔案不會改變。
