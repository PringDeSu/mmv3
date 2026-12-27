import { codeBlocks } from 'mmv3'

/**
 * 把 .mmv3.md 變成 .mmv3：區塊以外的文字換成空白，換行不變，所以每個位置都和原檔相同。
 * 引用和清單裡的區塊也不會留下 ">"。其他檔案的內容不變。
 */
export function toPlain(path: string, source: string): string {
  let plain = ''
  let end = 0
  for (const { from, to } of codeBlocks(path, source).flatMap(({ content }) => content)) {
    plain += blank(source.slice(end, from)) + source.slice(from, to)
    end = to
  }
  return plain + blank(source.slice(end))
}

/** 換成一樣長的空白，換行不變。 */
export function blank(text: string): string {
  return text.replace(/[^\r\n]/g, ' ')
}
