import type MarkdownIt from 'markdown-it'
import * as vscode from 'vscode'
import { toCards, type Card } from './card.ts'
import type { Check } from './checker.ts'
import { useCards } from './markdown.ts'
import { isFile, type Project } from './project.ts'

/** 內建的 Markdown 預覽裡的卡片。 */
export class Preview {
  readonly #project: Project
  readonly #shown = new Map<string, { check: Check; cards: readonly Card[] }>()     // 預覽目前顯示的內容

  constructor(project: Project) {
    this.#project = project
  }

  /** 內建的 Markdown extension 會呼叫，見 package.json 的 markdown.markdownItPlugins。 */
  readonly extendMarkdownIt = (md: MarkdownIt): MarkdownIt => useCards(md, (env) => {
    const uri = (env as { currentDocument?: vscode.Uri }).currentDocument
    return uri && isFile(uri) ? this.#cards(uri.path) : undefined
  })

  // 每個區塊都會呼叫一次，所以要記住結果
  #cards(path: string): readonly Card[] {
    const check = this.#project.check(path)
    if (!check) return []
    const last = this.#shown.get(path)
    if (last?.check === check) return last.cards
    const cards = toCards(check, path)
    this.#shown.set(path, { check, cards })
    return cards
  }

  /**
   * 其他檔案的修改影響到卡片時，更新預覽。
   * 預覽自己的檔案改變時不用處理，內建的 extension 會更新，而且只更新改變的部分；這裡只能整頁重新載入。
   */
  refresh(): void {
    if (!isPreviewOpen()) return this.#shown.clear()
    const isOutdated = [...this.#shown].some(([path, { check, cards }]) => {
      const latest = this.#project.check(path)
      if (!latest || latest === check || latest.sources.get(path) !== check.sources.get(path)) return false
      return toCards(latest, path).some(({ html }, i) => html !== cards[i]?.html)
    })
    if (isOutdated) void vscode.commands.executeCommand('markdown.preview.refresh')
  }
}

function isPreviewOpen(): boolean {
  return vscode.window.tabGroups.all.flatMap(({ tabs }) => tabs).some(({ input }) =>
    (input instanceof vscode.TabInputWebview || input instanceof vscode.TabInputCustom) && input.viewType.includes('markdown'))
}
