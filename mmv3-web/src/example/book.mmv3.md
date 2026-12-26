# 命題邏輯

不管打開哪個檔案，都從這裡開始檢查整本書。這是由 `book.settings.json` 指定的，裡面也列出了可以使用的 macro。

先介紹記號和公理：

```mmv3
include "./preface.mmv3.md", "./base.mmv3.md";
```

接著是兩章，目標是證明 `@syl`。第 2 章的檔案是 `.mmv3`，兩種格式可以混用：

```mmv3
include "./ch1/chapter.mmv3.md";
include "./ch2/syl.mmv3";
```
