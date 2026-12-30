import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { errorMessage, formatMessage } from '../src/lib/i18n/messages.ts'
import en from '../src/lib/i18n/en.json' with { type: 'json' }
import zh from '../src/lib/i18n/zh-CN.json' with { type: 'json' }

const placeholders = text => [...text.matchAll(/\{(\w+)\}/g)].map(match => match[1]).sort()

test('both catalogs cover every Rust message and its named parameters', () => {
  assert.deepEqual(Object.keys(zh).sort(), Object.keys(en).sort())
  for (const [key, text] of Object.entries(zh)) {
    assert.ok(text.trim() && en[key].trim(), key)
    assert.deepEqual(placeholders(text), placeholders(en[key]), key)
  }

  // Include platform-specific variants even on hosts where Rust compiles them out.
  const source = readFileSync(new URL('../src-tauri/src/messages.rs', import.meta.url), 'utf8')
  const body = source.split('enum Message {')[1].split('\n}')[0]
  const variants = [...body.matchAll(/^\s*([A-Z]\w*)\s*(?:\{([^}]*)\})?,/gm)]
  const codes = variants.map(([, name, fields = '']) => {
    const key = name.replace(/[A-Z]/g, letter => '_' + letter.toLowerCase()).slice(1)
    assert.ok(Object.hasOwn(zh, key), key)
    const params = [...fields.matchAll(/(\w+)\s*:/g)].map(match => match[1]).sort()
    assert.deepEqual(placeholders(zh[key]), params, key)
    return key
  })
  const other = key => key.startsWith('dialog_') || ['unknown_message', 'backup_restored'].includes(key)
  assert.deepEqual(codes.sort(), Object.keys(zh).filter(key => !other(key)).sort())
})

test('translation never reinterprets filenames or OS details', () => {
  for (const name of ['设置', '全部文件', 'folder_created', '{count} $&', 'file；「1」：\n{reason}']) {
    const conflict = { code: 'move_name_conflict', params: { name } }
    assert.ok(formatMessage(conflict, 'en').includes('“' + name + '”'))
    const nested = { code: 'import_failed', params: { reason: { code: 'import_name_conflict', params: { name } } } }
    assert.ok(formatMessage(nested, 'en').includes('“' + name + '”'))
    assert.ok(formatMessage(nested, 'zh-CN').includes('「' + name + '」'))
  }
  const failure = { code: 'backup_publish_failed', params: { detail: 'Permission denied' } }
  assert.equal(formatMessage(failure, 'en'), 'Could not save the backup or restore result: Permission denied')
  assert.equal(formatMessage(failure, 'zh-CN'), '无法保存备份或恢复结果：Permission denied')
})

test('translate each warning independently, including when the language changes', () => {
  const warning = { code: 'import_warnings', params: { count: 4, items: [
    { code: 'skipped_original', params: { name: 'a.txt', reason: { code: 'original_replaced' } } },
    { code: 'skipped_original', params: { name: 'b.txt', reason: { code: 'original_location_changed' } } },
  ] } }
  const text = formatMessage(warning, 'en')
  assert.match(text, /4 originals/)
  assert.match(text, /“a.txt”: The original was replaced; “b.txt”: The original location changed/)
  assert.doesNotMatch(text, /\p{Script=Han}/u)
  assert.match(formatMessage(warning, 'zh-CN'), /「a.txt」：原件已被替换；「b.txt」：原位置发生变化/)
})

test('backend errors and structured fallback remain localizable', () => {
  const error = { code: 'unlock_failed', params: { reason: { code: 'credentials_invalid' } } }
  assert.equal(formatMessage(errorMessage(error), 'en'), 'Could not unlock: Invalid credentials')
  assert.equal(formatMessage(errorMessage(error), 'zh-CN'), '解锁失败：凭据校验失败')
  assert.equal(formatMessage(errorMessage({ code: 'toString' }), 'en'), en.unknown_message)
  assert.equal(formatMessage({ code: 'missing' }, 'zh-CN'), zh.unknown_message)
  assert.equal(formatMessage({ code: 'import_moved', params: { count: 3, moved: 0 } }, 'zh-CN'), '已锁入 3 项，0 项原件已移到废纸篓')
})
