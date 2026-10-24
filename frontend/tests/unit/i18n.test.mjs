import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { applyDocumentLanguage, directionOf, LANGUAGES } from '../../src/i18n/index.js'
import { ARABIC_LOCALE, formatNumber, localeFor } from '../../src/i18n/format.js'
import i18n from '../../src/i18n/index.js'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), 'utf8'))
const en = read('../../src/i18n/locales/en.json')
const ar = read('../../src/i18n/locales/ar.json')
const PLURAL = /_(zero|one|two|few|many|other)$/
function* flat(o, p = '') {
  for (const [k, v] of Object.entries(o)) typeof v === 'object' ? yield* flat(v, `${p}${k}.`) : yield [p + k, v]
}
const base = (k) => k.replace(PLURAL, '')
const vars = (s) => [...String(s).matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort()

test('every English string has an Arabic one, with the same placeholders', () => {
  const arabic = new Map()
  for (const [k, v] of flat(ar)) {
    if (!arabic.has(base(k))) arabic.set(base(k), [])
    arabic.get(base(k)).push([k, v])
  }
  const missing = []
  for (const [k, v] of flat(en)) {
    const found = arabic.get(base(k))
    if (!found) { missing.push(k); continue }
    for (const [ak, av] of found) {
      const extra = vars(av).filter((x) => !vars(v).includes(x))
      assert.deepEqual(extra, [], `${ak} uses a placeholder the English text does not have`)
    }
  }
  assert.deepEqual(missing, [], 'keys missing in ar.json')
})

test('Arabic has the plural forms its count keys need', () => {
  const rules = new Intl.PluralRules('ar')
  const needed = rules.resolvedOptions().pluralCategories
  const groups = new Map()
  for (const [k] of flat(ar)) if (PLURAL.test(k)) groups.set(base(k), [...(groups.get(base(k)) ?? []), k.match(PLURAL)[1]])
  for (const [key, forms] of groups) for (const c of needed) assert.ok(forms.includes(c) || forms.includes('other'), `${key} lacks the "${c}" form`)
})

test('the language list drives lang and dir on <html>', () => {
  assert.deepEqual(LANGUAGES.map((l) => l.code), ['en', 'ar'])
  assert.equal(directionOf('ar'), 'rtl')
  assert.equal(directionOf('en'), 'ltr')
  assert.equal(directionOf('xx'), 'ltr')
  const doc = { documentElement: {} }
  applyDocumentLanguage('ar', doc)
  assert.deepEqual([doc.documentElement.lang, doc.documentElement.dir], ['ar', 'rtl'])
  applyDocumentLanguage('en', doc)
  assert.deepEqual([doc.documentElement.lang, doc.documentElement.dir], ['en', 'ltr'])
})

test('switching language changes the strings and the number format', async () => {
  await i18n.changeLanguage('ar')
  assert.equal(i18n.t('common.close'), 'إغلاق')
  assert.equal(i18n.t('courses.lesson', { count: 2 }), 'درسان')
  assert.equal(i18n.t('courses.lesson', { count: 3 }), '3 دروس')
  assert.equal(i18n.t('courses.lesson', { count: 11 }), '11 درساً')
  assert.equal(formatNumber(1234.5), new Intl.NumberFormat(ARABIC_LOCALE).format(1234.5))
  assert.equal(localeFor('ar'), ARABIC_LOCALE)
  await i18n.changeLanguage('en')
  assert.equal(i18n.t('courses.lesson', { count: 1 }), '1 lesson')
  assert.equal(i18n.t('no.such.key'), 'no.such.key')
})

test('a missing Arabic string falls back to English', async () => {
  i18n.addResource('en', 'translation', 'tmp.only', 'English only text')
  await i18n.changeLanguage('ar')
  assert.equal(i18n.t('tmp.only'), 'English only text')
  await i18n.changeLanguage('en')
})
