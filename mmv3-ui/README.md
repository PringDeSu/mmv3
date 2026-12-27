# mmv3-ui

顯示 [mmv3](../mmv3) 的 React 元件：編輯器、預覽、宣告的列表和設定。[mmv3-web](../mmv3-web) 和 [mmv3-game](../mmv3-game) 的介面都使用它。

輸入是 [mmv3-view](../mmv3-view) 的檢查結果 `Check`，怎麼檢查、檔案存在哪裡由使用的 repo 決定。

程式的內容、規則和怎麼修改見[開發文件](docs/development.md)。

## 在其他 repo 使用

```bash
(cd ../mmv3 && npm install && npm run build)   # 核心要先 build，之後每次修改核心也要重新 build
(cd ../mmv3-view && npm install)               # 這兩個不用 build，修改後直接生效
(cd ../mmv3-ui && npm install)
npm install ../mmv3 ../mmv3-view ../mmv3-ui react react-dom
```

需要的版本另外寫在 `engines`，見[版本和依賴](../mmv3/docs/development.md#版本和依賴)。

`vite.config.ts` 要加上 `shareModules`，否則會載入很多份 React 和 CodeMirror：

```ts
import react from '@vitejs/plugin-react'
import { shareModules } from 'mmv3-ui/vite.ts'
import { defineConfig } from 'vite'

export default defineConfig({ plugins: [shareModules(), react()] })
```

每個檔案直接 import，副檔名也要寫：

```tsx
import DeclarationList from 'mmv3-ui/DeclarationList.tsx'
import Editor from 'mmv3-ui/Editor.tsx'
import Preview from 'mmv3-ui/Preview.tsx'
import { LanguageContext, useLanguage } from 'mmv3-ui/text.ts'
import 'mmv3-ui/ui.css'                        // 包含 Bootstrap、mmv3-view 和 KaTeX 的樣式
```

- 外面要有 `<LanguageContext value={useLanguage(setting)}>`，沒有時是英文。
- `Preview` 要放在 class 是 `preview-pane` 的元素裡，它負責捲動。
- `check` 是 `undefined` 代表還在檢查，畫面會保留上一次的內容。
- `DeclarationList` 的 `action` 可以在每一列的最後面加上按鈕。
- `Settings` 沒有 `lockCtrlW` 時不顯示鎖定 Ctrl+W 的選項，給不在瀏覽器裡的程式使用。
- 換檔案時，`Editor` 和 `Preview` 要用 `key` 重新建立。
