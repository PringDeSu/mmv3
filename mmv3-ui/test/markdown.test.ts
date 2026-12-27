import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkFrom } from 'mmv3-view'
import { anchorPosition, resolveLink, toHtml } from '../src/markdown.ts'

const base = 'type wff #0000ff;\nvar wff ph() = "x";\naxiom ax() {} = ph;\n'
const block = (code: string) => `\`\`\`mmv3\n${code}\n\`\`\`\n`

/** 排版 a.mmv3.md，它可以使用 base.mmv3。 */
function render(source: string): string {
  const files = new Map([['a.mmv3.md', `${block('import "./base.mmv3";')}${source}`], ['base.mmv3', base]])
  return toHtml(checkFrom('a.mmv3.md', (path) => files.get(path))!, 'a.mmv3.md', 'zh')
}

test('區塊變成卡片，說明文字裡的 term 和引用變成公式和連結', () => {
  const html = render(`# 標題\n\n由 \`@ax\` 得到 \`$ph\`：\n\n- 清單\n\n  ${block('theorem t() {} = ph: by { qed: ax[..]; }').replaceAll('\n', '\n  ')}`)
  assert.match(html, /<h1[^>]*>標題<\/h1>/)
  assert.match(html, /id="mmv3-t"/)
  assert.match(html, /<a href="base.mmv3#L3"/)
  assert.match(html, /class="mmv3-inline"><span class="mmv3-tex"/)
  assert.doesNotMatch(html, /沒有檢查/)
})

test('.mmv3 檔案只有卡片，每個宣告一張', () => {
  const html = toHtml(checkFrom('base.mmv3', () => base)!, 'base.mmv3', 'zh')
  assert.equal(html.match(/class="mmv3-card[ "]/g)?.length, 3)
  assert.match(html, /id="mmv3-ax"/)
})

test('設定檔維持原樣，沒有卡片', () => {
  const path = 'book.settings.json'
  assert.equal(toHtml(checkFrom(path, () => '{ "<b>": 1 }')!, path, 'zh'), '<pre><code>{ &quot;&lt;b&gt;&quot;: 1 }</code></pre>')
})

test('<details> 可以收合，其他的 HTML 仍然是文字', () => {
  /** 只留下 <details> 和 <summary>，以及跳脫後的文字。 */
  const shown = (source: string) => render(source).replace(/<div[^]*?<\/div>\n?/, '').replace(/<(?!\/?(details|summary)\b)[^>]*>/g, '').replace(/\n/g, ' ').replace(/ +/g, ' ').trim()
  const hint = '<details>\n<summary>提示 <b>x</b></summary>\n\n**內容**\n\n</details>'
  assert.equal(shown(hint), '<details> <summary>提示 &lt;b&gt;x&lt;/b&gt;</summary> 內容 </details>')
  assert.equal(shown(`> ${hint.replaceAll('\n', '\n> ')}`), shown(hint))
  assert.equal(shown('<DETAILS>\n\na\n\n<details>\n\nb\n\n</details>\n\n</DETAILS>'), '<details> a <details> b </details> </details>')
  // 有屬性時不使用
  assert.equal(shown('<details ontoggle=alert(1) open>\n\na\n\n</details>'), '&lt;details ontoggle=alert(1) open&gt; a &lt;/details&gt;')
})

test('沒有成對的 <details> 不會藏住後面的內容', () => {
  const card = block('axiom shown() {} = ph;')
  for (const source of [
    `<details>\n\na\n\n${card}`,
    `</details>\n\n${card}`,
    `- <details>\n\n${card}\n</details>\n`,                   // 一個在清單裡，一個在外面
    `- <details>\n- b\n\n  </details>\n\n${card}`,             // 在不同的項目裡
    `<details>\n\n<!-- 註解 --></details>\n\n${card}`,         // 註解的那一行不會顯示
    `<details>\n\n\`\`\`text\n</details>\n\`\`\`\n\n${card}`,
  ]) {
    const html = render(source).replace(/<details class="mmv3[^]*?<\/details>/g, '')
    assert.doesNotMatch(html, /<\/?details>/, source)
    assert.match(html, /id="mmv3-shown"/, source)
  }
  // 沒有關閉的 <summary> 是文字，外面的 <details> 仍然成對
  assert.match(render('<details>\n<summary>提示\n\na\n\n</details>'), /<details>\n&lt;summary&gt;提示[^]*<\/details>/)
})

test('不會執行檔案裡的 HTML 和 script', () => {
  const html = render(`<img src=x onerror=alert(1)>\n\n文字 <img src=x onerror=alert(2)>\n\n<script>alert(3)</script>\n\n[a](javascript:alert(4)) <javascript:alert(5)>\n
$\\href{javascript:alert(6)}{x}$ $\\htmlData{x=1}{x}$ $\\includegraphics{https://a.org/x.png}$

\`$<img src=x onerror=alert(7)>\` \`@<img src=x>\`

\`\`\`"><img src=x onerror=alert(8)>
\`\`\`
${block('axiom <img src=x onerror=alert(9)>')}`)
  assert.doesNotMatch(html, /<(img|script)/i)
  assert.doesNotMatch(html, /href="javascript/i)
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/)      // 改成顯示原始碼
})

test('註解裡的區塊不顯示，和檢查的結果相同', () => {
  const html = render(`<!--\n${block('axiom old() {} = ph;')}\n${block('axiom old2() {} = ph;')}-->\n\n前 <!-- 註解 --> 後`)
  assert.doesNotMatch(html, /old|註解|&lt;/)
  assert.match(html, /<p[^>]*>前 {2}後<\/p>/)
})

test('數學式，巨集不會影響下一個檔案', () => {
  const formulas = (html: string) => html.match(/class="katex"/g)?.length
  assert.equal(formulas(render('$x$ 和\n\n$$\ny\n$$\n\n```math\nz\n```')), 3)
  assert.doesNotMatch(render('$\\gdef\\foo{x}\\foo$ $\\foo$'), /katex-error|#cc0000/)
  assert.match(render('$\\foo$'), /katex-error|#cc0000/)
})

test('檔名不會變成外部連結，網址會', () => {
  const html = render('見 base.mmv3.md 和 https://a.org')
  assert.match(html, /<p[^>]*>見 base.mmv3.md 和 <a href="https:\/\/a.org">/)
})

test('連結指到的檔案和位置', () => {
  const cases: [href: string, path: string, anchor: string][] = [
    ['#mmv3-syl', 'ch1/id.mmv3.md', 'mmv3-syl'],
    ['a1i.mmv3.md#mmv3-a1i', 'ch1/a1i.mmv3.md', 'mmv3-a1i'],
    ['../ch2/syl.mmv3#L2', 'ch2/syl.mmv3', 'L2'],
    ['./%E4%B8%80%20.mmv3', 'ch1/一 .mmv3', ''],
    ['/base.mmv3', 'base.mmv3', ''],
    ['%ff.mmv3', 'ch1/%ff.mmv3', ''],
  ]
  for (const [href, path, anchor] of cases) assert.deepEqual(resolveLink('ch1/id.mmv3.md', href), { path, anchor })
  assert.deepEqual(resolveLink('book.mmv3', './ch1/id.mmv3'), { path: 'ch1/id.mmv3', anchor: '' })
  for (const href of ['https://a.org/x#y', 'mailto:a@a.org', '//a.org']) assert.equal(resolveLink('a.mmv3', href), undefined)
})

test('連結的 anchor 在檔案的哪個位置', () => {
  const theorem = 'theorem t() {} = ph: by { x: ax[..]; }'
  assert.equal(anchorPosition('a.mmv3', 'derive x = m a;', 'mmv3-x'), 7)
  for (const [path, source] of [['a.mmv3', base + theorem], ['a.mmv3.md', `theorem t\n\n- 清單\n\n  ${block(base + theorem).replaceAll('\n', '\n  ')}`]] as const) {
    const position = (anchor: string) => anchorPosition(path, source, anchor)
    assert.equal(position('mmv3-ph'), source.indexOf('ph()'))
    assert.equal(position('mmv3-t'), source.indexOf('t() {}'))
    assert.equal(position('L1'), 0)
    assert.equal(position('L3'), source.split('\n', 2).join('\n').length + 1)
    for (const anchor of ['', 'mmv3-x', 'mmv3-nope', 'ph']) assert.equal(position(anchor), undefined)     // x 是某一行證明
  }
})

test('每一段和每個宣告都有行號', () => {
  const lines = (html: string) => [...html.matchAll(/<(\w+)[^>]* data-line="(\d+)"/g)].map(([, tag, line]) => `${tag}:${line}`)
  // 前三行是 import 的區塊
  assert.deepEqual(
    lines(render(`# a\n\nb\nc\n\n- d\n\n${block('var wff x() = "x";\naxiom y() {} = ph;')}`)),
    ['div:0', 'div:1', 'h1:3', 'p:5', 'ul:8', 'li:8', 'div:10', 'div:11', 'div:12'],
  )
  assert.deepEqual(lines(toHtml(checkFrom('base.mmv3', () => base)!, 'base.mmv3', 'zh')), ['div:0', 'div:1', 'div:2'])
})
