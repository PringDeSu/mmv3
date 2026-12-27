# mmv3-game

用 [mmv3](../mmv3) 玩的單機證明遊戲。地圖是一本 mmv3 的書，它的定理就是目標：設計定理、證明它、加入 environment，再用它證明下一個，直到完成度 100%。

不用依照書的順序，也不用和書的證明相同。可以先證後面的定理，也可以自己寫 `my.` 開頭的輔助定理。

> 目前只有命令列可以玩，網頁版和下載版還沒開始。設計和開發順序見[實作計畫](docs/plan.md)。

## 開始玩

先[安裝](#開發)，再執行一次 `npm link`，就能在任何地方使用 `mmv3-game`。不想安裝的話，把下面的 `mmv3-game` 換成 `node <mmv3-game 的位置>/src/cli.ts`。

```bash
mmv3-game new ../mmv3/test/fixtures/valid/macro-book ~/my-game   # 地圖，和放存檔的新資料夾
cd ~/my-game
mmv3-game status                                                 # 完成度，以及還沒證明的定理
mmv3-game pull a1i                                               # 拉出它的檔案，會顯示在哪裡
```

用自己的編輯器打開那個檔案，把 `qed: ;` 換成證明。也可以加上自己的輔助定理：

```text
theorem my.k() {} = imp ph (imp ps ph): by {
  qed: ax-1[..];
}

theorem a1i() { ph } = imp ps ph: by {
  0: my.k[..];
  qed: ax-mp !0 @0;
}
```

再提交：

```console
$ mmv3-game submit work/ch1/inference.mmv3.md
accepted: my.k, a1i, a2i
1/3 goals proved
```

- 通過的會加入 environment，沒通過的會列出位置和原因。還沒寫的不算錯誤，所以一個檔案有很多定理時，可以一次只寫一個。
- 可以一直修改同一個檔案，重複提交。改過的證明會換掉原本的。
- 也可以提交自己建的 `.mmv3` 或 `.mmv3.md`，放在哪裡都一樣。
- 上面的 `a2i` 是地圖附證明的定理，已經寫在檔案裡，會一起加入。

| 命令 | 用途 |
|---|---|
| `new <地圖> <資料夾>` | 開始新遊戲。地圖是有 `book.settings.json` 的資料夾，或一本書的章節檔 |
| `status` | 完成度、還沒證明的定理，以及附證明的在哪個檔案 |
| `read [檔案]` | 閱讀地圖。還沒證明的目標，證明顯示成 `…`。沒有寫檔案時列出所有檔案 |
| `show [名稱]` | 定理的敘述，寫成可以直接開始證明的樣子。附證明的也會顯示證明。沒有寫名稱時列出所有能用的宣告 |
| `pull <名稱或檔案> [輸出]` | 拉出有這個定理的檔案，證明是空的，讓你直接寫。預設放在 `work/`，不會覆蓋已經存在的 |
| `submit <檔案>...` | 提交。已經有的宣告會換成新的內容 |
| `remove <名稱>` | 移除。有其他宣告用到它時不能移除 |
| `update [地圖]` | 更新地圖，已經證明的會保留，沒有改過的 `work/` 檔案也會跟著更新。沒有寫地圖時從原本的位置讀取 |
| `export <資料夾>` | 匯出成一本書，可以用 `mmv3` 檢查 |

`new` 以外的命令都在存檔的資料夾裡執行。`update` 只會先列出會改變什麼，加上 `--apply` 才套用。`submit` 換掉的宣告會讓其他宣告不成立時也一樣。

### 規則

- 目標的敘述要和地圖相同，證明隨意。
- 其他名稱要以 `my.` 開頭，除了定理，也可以是 `type`、`var` 和 symbol。
- 只能引用已經加入的，或同一個檔案裡寫在前面的宣告。
- 不能使用 `axiom`。`derive` 只有地圖附的可以使用。

答案就在存檔的 `map/` 裡，所以用 `read` 或 `pull`，不要直接打開。

## 製作地圖

任何通過檢查的 mmv3 的書都能當作地圖，不用修改，也可以把有關連的定理寫在同一個檔案。每個 `theorem` 都是目標，太難的可以附上證明，讓玩家證完它依賴的定理之後直接提交：

```text
// @given
theorem hard() { ph } = imp ps ph: by { … }
```

`derive` 不用標記，都算附證明的定理。完整的規則見[實作計畫](docs/plan.md#規則)。

## 開發

需要 Node 24.2 以上。

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
npm install
npm run check                                  # 型別檢查 + 測試
```
