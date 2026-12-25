# 命題邏輯

用 Markdown 寫的書，內容和 `../book` 相同。從這個檔案開始檢查：

```text
node src/cli.ts test/fixtures/valid/markdown-book/book.mmv3.md
```

先介紹記號和公理：

```mmv3
include "./preface.mmv3.md", "./base.mmv3.md";
```

接著是兩章，目標是證明 `@syl`。第 2 章的檔案是 `.mmv3`，兩種格式可以混用：

```mmv3
include "./ch1/chapter.mmv3.md";
include "./ch2/syl.mmv3";
```
