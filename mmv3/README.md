# mmv3

以純文字撰寫、由小型 kernel 驗證的形式化證明系統。這個 repo 是語言核心，包含 CLI 和本機的 server。

```text
theorem a1i() { ph } = imp ps ph: by {
  0: ax-1[..];
  qed: ax-mp !0 @0;
}
```

完整的範例見 [prop.mmv3](test/fixtures/valid/prop.mmv3)。

## 文件

| 想知道 | 文件 |
|---|---|
| 怎麼寫宣告和證明，錯誤代號的意思 | [proof.md](docs/proof.md) |
| 公式怎麼顯示 | [display.md](docs/display.md) |
| 怎麼分成多個檔案 | [import.md](docs/import.md) |
| 怎麼在 Markdown 裡寫證明 | [markdown.md](docs/markdown.md) |
| 怎麼用 `derive` 產生定理，以及設定檔 | [macro.md](docs/macro.md) |
| 什麼樣的證明會被接受 | [kernel.md](docs/kernel.md) |
| 在其他程式使用：API、JSON 格式、server | [api.md](docs/api.md) |
| 修改這個 repo，以及所有 repo 的版本 | [development.md](docs/development.md) |

其他 repo 都使用這個核心：[mmv3-view](../mmv3-view) 顯示檢查結果，[mmv3-ui](../mmv3-ui) 是網頁的編輯器和預覽，[mmv3-vscode](../mmv3-vscode) 是正式寫定理用的 VS Code extension，[mmv3-web](../mmv3-web) 是可以馬上試用的網頁版，[mmv3-game](../mmv3-game) 是證明遊戲。

## 安裝

需要 Node 24.2 以上。

```bash
npm install
npm run build        # 輸出 dist/，給其他 repo 使用。每次修改後都要重新執行
```

## CLI

```bash
node src/cli.ts foo.mmv3 bar.mmv3
```

每個檔案連同它用到的檔案各自驗證，也可以直接給章節檔、`.mmv3.md` 或設定檔 `book.settings.json`。Exit code：0 全部通過、1 有檔案沒通過、2 用法錯誤或讀不到檔案。

## 多個檔案

用章節檔依序列出檔案，後面的看得到前面的，不用寫 import。範例見 [book.mmv3](test/fixtures/valid/book/book.mmv3)：

```text
include "./base.mmv3";
include "./ch1/chapter.mmv3", "./ch2/chapter.mmv3";
```

可以獨立使用的檔案也可以用 `import "./base.mmv3";` 指明它需要什麼。

## Markdown

副檔名是 `.mmv3.md` 時，可以在 Markdown 裡寫證明，只有語言是 `mmv3` 的區塊會檢查。可以和 `.mmv3` 互相 include 和 import。
說明文字裡可以用 `` `$imp ph ps` `` 寫 term、用 `` `@syl` `` 引用定理，也會檢查。範例見 [book.mmv3.md](test/fixtures/valid/markdown-book/book.mmv3.md)。

## Macro

固定的證明不用重複寫，可以由已經成立的定理產生。介面還在實驗階段，可能改變：

```text
derive a2i = inference ax-2;
```

可以使用的 macro 和檢查的起點寫在 `book.settings.json`，見 [macro.md](docs/macro.md)。範例見 [macro-book](test/fixtures/valid/macro-book/book.mmv3.md)。
