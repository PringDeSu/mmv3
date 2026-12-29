import assert from 'node:assert/strict'
import { test } from 'node:test'
import MarkdownIt from 'markdown-it'
import { toCards } from '../src/card.ts'
import { checkFrom } from '../src/checker.ts'
import { useMmv3 } from '../src/markdown.ts'
import { messages } from '../src/messages.ts'
import { isSamePage, toPage } from '../src/page.ts'

const base = String.raw`type wff #0000ff;
var wff ph() = "\varphi"; var wff ps() = "\psi";
wff imp(wff, wff) = "( $0 \rightarrow $1 )";
axiom ax-mp() { ph, imp ph ps } = ps;
axiom ax-1() {} = imp ph (imp ps ph);`
const block = (source: string) => `\`\`\`mmv3\n${source}\n\`\`\`\n`

function cards(files: Record<string, string>, path = '/a.mmv3.md', entry = path) {
  return toCards(checkFrom(entry, (path) => files[path])!, path, 'zh')
}

/** 卡片上的文字。公式以 title 裡的原始寫法代替，沒有 title 時是 {}。同時確認標籤都有成對。 */
function text(html: string): string {
  let result = ''
  let skip = 0                // 在公式裡面第幾層，0 代表不在公式裡
  const open: string[] = []
  for (const [part, close, tag] of html.matchAll(/<(\/?)([a-z0-9]+)[^>]*>|[^<]+/g)) {
    if (!tag) {
      if (skip === 0) result += part
      continue
    }
    if (close) {
      assert.equal(open.pop(), tag, html)
      if (skip !== 0) skip--
      else result += /^(div|summary)$/.test(tag) ? '\n' : ' '
      continue
    }
    open.push(tag)
    if (skip !== 0 || /class="(mmv3-tex|katex)"/.test(part)) {
      if (skip++ === 0) result += ` {${/title="([^"]*)"/.exec(part)?.[1] ?? ''}} `
    } else result += tag === 'div' ? '\n' : ' '
  }
  assert.deepEqual(open, [])
  return result.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter((line) => line !== '').join('\n')
}

/** 用 base 之後的一個區塊寫 source，回傳它的卡片。 */
const card = (source: string) => {
  const result = cards({ '/a.mmv3.md': `${block(base)}\n${block(source)}` })
  assert.equal(result.length, 2)
  return result[1]!
}

test('通過的定理：hypotheses、結論和每一行的結果', () => {
  const { html, line, content } = card('theorem a1i() { ph } = imp ps ph: by {\n  0: ax-1[..];\n  qed: ax-mp !0 @0;\n}')
  assert.equal(line, 8)
  assert.match(content, /^theorem a1i/)
  assert.equal(text(html), [
    'theorem a1i ✓', '!0 {ph}', '⇒ {imp ps ph}',
    '0 ax-1 {imp ph (imp ps ph)}', '{ph} := {ph} {ps} := {ps}',
    'qed ax-mp !0 @0 {imp ps ph}', '{ph} := {ph} {ps} := {imp ps ph}',
  ].join('\n'))
  // 展開的狀態和捲動的位置
  assert.match(html, /<details class="mmv3-line code-line" id="mmv3-a1i:0" data-line="10">/)
  assert.match(html, /id="mmv3-a1i:qed" data-line="11"/)
})

test('寫到一半的證明說明還缺什麼', () => {
  const lines = (proof: string) => text(card(`theorem t() { ph, ps } = imp ps ph: by { ${proof} }`).html).split('\n')
  // 還沒打分號
  assert.deepEqual(lines('0: ax-mp !0').slice(4), ['0 ax-mp !0', '!0', '{ph}', '?', '{imp ph ?ps}', '⇒', '{?ps}', '{ph} := {ph}', '第 10 行：something is missing here'])
  // 少了分號時，標在該補上的那一行，不是下一行
  assert.ok(lines('\n0: ax-1[..]\nqed: ax-mp !0 @0;').includes('第 11 行：something is missing here'))
  assert.ok(lines('0: ax-mp !0 !1;').includes('但 !1 是 {ps}'))
  assert.ok(lines('0: ax-mp !0 !7;').includes('沒有 !7'))
  assert.ok(lines('0: ax-mp !0 !1 !1;').some((line) => line.endsWith('多了 !1')))
  assert.ok(lines('0: ax-;').some((line) => line.endsWith('沒有可以引用的 ax- ，開頭相同的有 ax-1 、 ax-mp')))
  assert.ok(lines('qed: ax-1[..];').some((line) => line.includes('結論應該是 {imp ps ph}')))
  assert.ok(lines('0: ax-1[..];').some((line) => /^第 10 行：the last proof line must be named/.test(line)))
})

test('每個宣告一張卡片，錯誤在它所屬的宣告裡', () => {
  /** 每張卡片的文字，include 和 import 也是一張。 */
  const each = (source: string) => card(source).html.split(/(?=<div class="mmv3-card)/).filter((part) => part.startsWith('<div class="mmv3-card'))
    .map((part) => part.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim())
  const names = (source: string) => each(source).map((shown) => shown.split(' ', 2).join(' '))
  assert.deepEqual(names('var wff x() = "x"; var wff y() = "y";\naxiom a() {} = x; axiom b() {} = y;\nwff f(wff) = "$0";'), ['var x', 'var y', 'axiom a', 'axiom b', 'symbol f'])

  const errors = (source: string) => each(source).map((shown) => shown.match(/第 \d+ 行/g) ?? [])
  assert.deepEqual(errors('axiom a() {} = no;\naxiom b() {} = ph;\nvar no x() = "x";\nvar wff y() = "y";'), [['第 10 行'], [], ['第 12 行'], []])
  // 少了分號時，核心回報的位置在下一個宣告
  assert.deepEqual(errors('var wff x() = "x"\nvar wff y() = "y";'), [['第 10 行'], []])
  assert.deepEqual(errors('axiom a() {} = ph\naxiom b() {} = ph;'), [['第 10 行'], []])
  // 不屬於任何宣告
  assert.deepEqual(names('axiom a() {} = ph;\n)'), ['axiom a', '第 11'])
})

test('自己決定符號時，卡片和引用都使用它，內容會跳脫', () => {
  const source = `${block(base)}\n${block('theorem t() {} = ph: by { qed: ; }\nvar wff x() = "x";')}\n\`@t\` \`@ax-1\`\n`
  const check = checkFrom('/a.mmv3.md', () => source)!
  const mark = { symbol: '○', title: '"還沒寫"', tone: 'muted' } as const
  const page = toPage({ ...check, mark: ({ name }) => (name === 't' || name === 'x' ? mark : undefined) }, '/a.mmv3.md')
  const shown = '<span class="mmv3-muted" title="&#34;還沒寫&#34;">○</span>'
  assert.equal(page.cards[1]!.html.split(shown).length - 1, 2)
  assert.doesNotMatch(page.cards[1]!.html, /[✓✗]/)
  assert.equal(page.inlines.get('@t')!.split(shown).length - 1, 2)            // 連結旁邊和敘述裡
  assert.match(page.inlines.get('@ax-1')!, /<span class="mmv3-ok" title="通過">✓/)
})

const settings = '{ "entry": "./a.mmv3.md", "macros": { "inference": { "imp": "imp", "mp": "ax-mp" } } }'
/** 從設定檔開始檢查，回傳 source 的卡片。 */
const derived = (source: string) => {
  const files = { '/a.mmv3.md': `${block(base)}\n${block(source)}`, '/book.settings.json': settings }
  return cards(files, '/a.mmv3.md', '/book.settings.json')[1]!.html
}

test('derive 的卡片和手寫的定理相同，只有位置不同', () => {
  const made = derived('derive a1i = inference ax-1;')
  const written = derived('theorem a1i() { ph } = imp ps ph: by { 0: ax-1[..]; qed: ax-mp !0 @0; }')
  const withoutLines = (html: string) => html.replace(/ code-line|class="code-line"| data-line="\d+"/g, '')
  assert.match(made, /id="mmv3-a1i:qed"/)
  assert.equal(withoutLines(made), withoutLines(written))
  // 每一行證明都屬於 derive 那一行，但游標在那裡時要標出名稱，所以名稱是最後一個有 data-line 的
  assert.deepEqual(made.match(/<div[^>]* data-line="\d+">/g), ['<div class="mmv3-card" data-line="9">', '<div id="mmv3-a1i" class="code-line" data-line="9">'])
  assert.equal(made.match(/data-line/g)?.length, 2)
})

test('沒通過的 derive 仍然有名稱和 id，錯誤只出現一次', () => {
  const failed = (source: string) => {
    const html = derived(source)
    assert.match(html, / id="mmv3-t"/)
    assert.equal(html.match(/第 \d+ 行/g)?.length, 1)
    return text(html).split('\n')
  }
  assert.deepEqual(failed('derive t = nope ax-1;').slice(1), ['第 10 行：macro "nope" is not enabled; add it to "macros" in book.settings.json'])
  assert.deepEqual(failed('derive t = inference ax-mp;').slice(1), ['第 10 行：inference: "ax-mp" must be an implication: expected "imp … …", but found "ps"'])
  assert.deepEqual(failed('derive t = inference').at(0), 'theorem t ✗')
  assert.deepEqual(failed('derive t = inference x;'), ['theorem t ✗', '第 10 行：unknown statement "x"'])
  // 來源沒有敘述時，由它產生的也沒有
  assert.deepEqual(text(derived('derive s = nope ax-1;\nderive t = inference s;')).split('\n').filter((line) => line.startsWith('theorem')), ['theorem s ✗', 'theorem t ✗'])
})

test('type 和 symbol 對齊欄位，axiom 顯示敘述', () => {
  const [first] = cards({ '/a.mmv3.md': block(base) })
  assert.equal(first!.html.match(/class="mmv3-simple"/g)?.length, 1)
  const shown = text(first!.html)
  assert.match(shown, /^type wff #0000ff ✓$/m)
  assert.match(shown, /^var ph \{\} wff ✓$/m)
  assert.match(shown, /^symbol imp \{\} wff \(wff, wff\) ✓$/m)
  assert.match(shown, /axiom ax-mp ✓\n!0 \{ph\}\n!1 \{imp ph ps\}\n⇒ \{ps\}/)
})

test('include 和 import 顯示連結，章節檔包含裡面所有檔案的錯誤', () => {
  const files = {
    '/book.mmv3.md': block('include "./base.mmv3", "./c/章.mmv3";\ninclude "./nope.mmv3", "x";'),
    '/base.mmv3': base, '/c/章.mmv3': 'include "./bad.mmv3";', '/c/bad.mmv3': 'axiom a() {} = no; axiom b() {} = no;',
  }
  const { html } = cards(files, '/book.mmv3.md')[0]!
  assert.equal(text(html).split('\n').slice(0, 4).join('\n'), 'include ./base.mmv3 ✓\ninclude ./c/章.mmv3 ✗ 2 個錯誤\ninclude ./nope.mmv3 ✗ 讀不到檔案\ninclude x ✗ 路徑要以 ./ 或 ../ 開頭')
  assert.match(html, /<a href="\.\/c\/%E7%AB%A0\.mmv3"/)
})

test('空的區塊、不能執行的內容、重複的名稱', () => {
  assert.equal(text(card('').html), '空的區塊')
  const { html } = card(String.raw`wff x() = "<img src=x onerror=alert(1)> \href{javascript:alert(1)}{a}"; import "./'><script>.mmv3";`)
  assert.doesNotMatch(html, /<img|<script|href="javascript/)
  const twice = card('theorem t() {} = ph: by { 0: ax-1[..]; 0: ax-1[..]; }\ntheorem t() {} = ph: by { 0: ax-1[..]; }').html
  assert.deepEqual(twice.match(/ id="[^"]*"/g), [' id="mmv3-t"', ' id="mmv3-t:0"'])
})

test('顏色放在變數裡，依主題調整', () => {
  const { html } = card('axiom a() {} = ph;')
  assert.match(html, /style="--color:#0000ff;?"/)
  assert.doesNotMatch(html, /[";]color:/)
})

// 預覽

function render(source: string, files: Record<string, string> = {}, path = '/a.mmv3.md'): string {
  const md = useMmv3(new MarkdownIt({ html: true }), (env) => (env === 'mmv3' ? toPage(checkFrom(path, (file) => ({ ...files, [path]: source })[file])!, path) : undefined))
  // 和內建的預覽相同，替每個 token 加上行號
  md.core.ruler.push('line', ({ tokens }) => { for (const token of tokens) if (token.map) token.attrSet('data-line', String(token.map[0])) })
  const tokens = md.parse(source, {})
  const first = md.renderer.render(tokens, md.options, 'mmv3')
  assert.equal(md.renderer.render(tokens, md.options, 'mmv3'), first)       // 預覽會重複使用 token
  return first
}

test('只有 mmv3 區塊變成卡片', () => {
  const source = `# 標題\n\n${block(base)}\n\`\`\`text\naxiom\n\`\`\`\n\n- 清單\n\n  \`\`\`mmv3\n  axiom a() {\n\n    ph\n  } = ph;\n  \`\`\`\n\n> \`\`\`mmv3\n> axiom b() {} = ph;\n> \`\`\`\n`
  const html = render(source)
  assert.deepEqual([...html.matchAll(/ id="([^"]*)"/g)].map(([, id]) => id), ['mmv3-ax-mp', 'mmv3-ax-1', 'mmv3-a', 'mmv3-b'])
  assert.match(html, /<div data-line="2"><div class="mmv3-simple"><div class="mmv3-card mmv3-row code-line" data-line="3">/)
  assert.match(html, /class="language-text">axiom/)
  assert.doesNotMatch(html, /沒有檢查/)
  assert.match(render('```mmv3 option\ntype a #000000;\n```'), /mmv3-card.*unexpected/s)
})

test('對不上的區塊註明沒有檢查，一般的 Markdown 維持原樣', () => {
  const other = { line: 0, content: 'axiom b() {} = ph;', html: 'other' }
  for (const cards of [[], [other], [{ ...other, line: 1, content: 'axiom' }]]) {
    assert.match(useMmv3(new MarkdownIt(), () => ({ cards, inlines: new Map() })).render(block('axiom')), /這個區塊沒有檢查.*<pre>/s)
  }
  const unchecked = useMmv3(new MarkdownIt(), () => ({ cards: [], inlines: new Map([['$a', 'A']]) }))
  assert.equal(unchecked.render('`$a` `$b` `b`'), '<p>A <code>$b</code> <span class="mmv3-error">（沒有檢查）</span> <code>b</code></p>\n')
  const md = useMmv3(new MarkdownIt(), () => undefined)
  const source = `${block('axiom')}\n\`$a\` \`@b\``
  assert.equal(md.render(source), new MarkdownIt().render(source))
})

test('說明文字裡的 term 變成公式，引用變成連結和敘述', () => {
  const html = render(`# 由 \`@ax-mp\`\n\n> 得到 \`$imp ph\n> (ps)\`，不是 \`ps\` 或 \` $HOME\`\n\n${block(base)}\n\`@d\`\n\n${block('var wff x() = "x"; axiom d(x ph, ph ps) { ph } = x;')}`)
  assert.deepEqual(text(html).split('\n').filter((line) => /.⇒|得到/.test(line)), [
    '由 ax-mp axiom ax-mp ✓ !0 {ph} !1 {imp ph ps} ⇒ {ps}',
    '得到 {imp ph ps} ，不是 ps 或 $HOME',
    'd axiom d ✓ 必須相異： {x} , {ph} ； {ph} , {ps} !0 {ph} ⇒ {x}',
  ])
  assert.match(html, /<a href="#mmv3-ax-mp" data-href="#mmv3-ax-mp">/)
  assert.match(html, /<div id="mmv3-ax-mp" class="code-line"/)
  assert.doesNotMatch(html, /沒有檢查/)
})

test('引用其他檔案的定理，Markdown 連到卡片，其他連到那一行', () => {
  const files = { '/book.mmv3': 'include "./基礎/a #1.mmv3.md", "./c/b.mmv3.md", "./c/late.mmv3";', '/基礎/a #1.mmv3.md': block(base), '/c/late.mmv3': '\naxiom late() {} = nope;' }
  const { inlines } = toPage(checkFrom('/book.mmv3', (path) => ({ ...files, '/c/b.mmv3.md': '`@ax-1` `@late`' })[path])!, '/c/b.mmv3.md')
  assert.match(inlines.get('@ax-1')!, /<a href="\.\.\/%E5%9F%BA%E7%A4%8E\/a%20%231\.mmv3\.md#mmv3-ax-1"/)
  // 還沒通過的定理要讓人看得出來
  assert.match(inlines.get('@late')!, /<a href="late\.mmv3#L2" [^>]*>late<\/a> <span class="mmv3-error"/)
})

test('引用 derive，沒通過而沒有敘述時也有連結', () => {
  const files: Record<string, string> = {
    '/book.settings.json': settings,
    '/a.mmv3.md': `${block(base)}\n${block('derive good = inference ax-1;\nderive bad = nope ax-1;')}\n\`@good\` \`@bad\``,
  }
  const { inlines } = toPage(checkFrom('/book.settings.json', (path) => files[path])!, '/a.mmv3.md')
  assert.equal(text(inlines.get('@good')!), 'good theorem good ✓ !0 {ph} ⇒ {imp ps ph}')
  assert.equal(text(inlines.get('@bad')!), 'bad ✗ theorem bad ✗')
  assert.match(inlines.get('@bad')!, /<a href="#mmv3-bad"/)
})

test('說明文字裡有錯的 term 和引用顯示原文和原因', () => {
  const html = render(`\`$imp ph\` \`@<b>\` \`@nope\`\n\n${block(base)}`)
  assert.match(html, /<code class="mmv3-error mmv3-wrong" title="&#34;imp&#34; takes 2 argument[^"]*">\$imp ph<\/code>/)
  assert.match(html, /title="unexpected [^"]*">@&#60;b&#62;<\/code>/)
  assert.match(html, /title="unknown statement [^"]*">@nope<\/code>/)
})

test('定理的 id 不會和某一行證明的相同', () => {
  const { html } = card('theorem a() {} = imp ph (imp ps ph): by { b: ax-1[..]; qed: ax-1[..]; }\naxiom a-b() {} = ph;')
  assert.deepEqual([...html.matchAll(/ id="([^"]*)"/g)].map(([, id]) => id), ['mmv3-a', 'mmv3-a:b', 'mmv3-a:qed', 'mmv3-a-b'])
})

test('只有顯示的結果改變時才算不同', () => {
  const page = (base: string) => toPage(checkFrom('/a.mmv3.md', (path) => ({ '/a.mmv3.md': `${block('import "./b.mmv3.md";')}\n\`$ph\` \`@ax\``, '/b.mmv3.md': base })[path])!, '/a.mmv3.md')
  const source = block('type wff #000000; var wff ph() = "p"; axiom ax() {} = ph;')
  assert.ok(isSamePage(page(source), page(`說明\n${source}`)))
  assert.ok(!isSamePage(page(source), page(source.replace('"p"', '"q"'))))
  assert.ok(!isSamePage(page(source), page(source.replace('ax()', 'axx()'))))
})

test('sentence 前面有 ⊢，term 沒有', () => {
  /** 每個公式的原始寫法，有 ⊢ 時放在前面。 */
  const formulas = (html: string) => [...html.matchAll(/ title="([^"]*)"><span class="katex">(.*?)(?= title="|$)/gs)].map(([, title, content]) => (content!.includes('⊢') ? '⊢ ' : '') + title)
  assert.deepEqual(formulas(card('theorem a() { ph } = imp ps ph: by {\n  0: ax-1[ph: ph, ps: ps];\n  qed: ax-mp !0 @0;\n}').html), [
    '⊢ ph', '⊢ imp ps ph',
    '⊢ imp ph (imp ps ph)', 'ph', 'ph', 'ps', 'ps',
    '⊢ imp ps ph', 'ph', 'ph', 'ps', 'imp ps ph',
  ])
  const { inlines } = toPage(checkFrom('/a.mmv3.md', () => `${block(base)}\n\`$imp ph ps\` \`@ax-mp\``)!, '/a.mmv3.md')
  assert.deepEqual(formulas(inlines.get('$imp ph ps')!), ['imp ph ps'])
  assert.deepEqual(formulas(inlines.get('@ax-mp')!), ['⊢ ph', '⊢ imp ph ps', '⊢ ps'])
})

test('英文的卡片', () => {
  // 每一種說明都出現一次
  const source = `${block(base)}
${block(`import "x"; import "./x.mmv3";
theorem a() { ph } = ps: by { 0: ax-mp !0 !0 !0; 1: ax-mp !9 @0; 2: ax-m; qed: ax-1[ph: ph, ps: ps]; }
derive e = m ax-1 a; derive f = m;
axiom () { ph } = ; axiom d() { dvar ph ps; } = ph;`)}
${block('')}
\`@nope\` \`@ax-1\` \`$ph\``
  const check = checkFrom('/a.mmv3.md', (path) => ({ '/a.mmv3.md': source })[path])!
  const page = toPage(check, '/a.mmv3.md', 'en')
  const html = [...page.cards.map(({ html }) => html), ...page.inlines.values()].join('')
  assert.doesNotMatch(html, /\p{Script=Han}|[，。：；、「」（）]/u)
  assert.match(html, /title="Passed"/)
  const unchecked = useMmv3(new MarkdownIt(), () => ({ cards: [], inlines: new Map(), language: 'en' })).render(`${block('axiom')}\n\`$a\``)
  assert.match(unchecked, /This block was not checked.*\(not checked\)/s)
  assert.deepEqual(Object.keys(messages.en), Object.keys(messages.zh))
})
