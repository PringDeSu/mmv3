import assert from 'node:assert/strict'
import { test } from 'node:test'
import { en, zh } from '../src/i18n.ts'

test('英文裡沒有中文，兩種語言都用到所有的參數', () => {
  for (const [key, value] of Object.entries(en)) {
    const translated = zh[key as keyof typeof zh]
    const [first, second] = [value, translated].map((text) => (typeof text === 'string' ? text : (text as (...args: unknown[]) => string)('甲1', '乙2')))
    assert.doesNotMatch(first!.replace(/甲1|乙2/g, ''), /\p{Script=Han}|[，。：；、「」（）]/u, key)
    if (typeof value === 'function') for (const argument of ['甲1', '乙2'].slice(0, value.length)) for (const text of [first!, second!]) assert.ok(text.includes(argument), key)
  }
})
