import assert from 'node:assert/strict'
import { globSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import ts from 'typescript'
import { english } from '../src/lib/translations/en.ts'
import { download, release, tag } from '../website/src/release.ts'

const root = new URL('../', import.meta.url)
const read = path => readFileSync(new URL(path, root), 'utf8')
const files = pattern => globSync(pattern, { cwd: root }).sort()

test('desktop version agrees across package, Tauri, Cargo and lockfile', () => {
  const { version } = JSON.parse(read('package.json'))
  assert.ok(version)
  assert.equal(JSON.parse(read('src-tauri/tauri.conf.json')).version, version, 'tauri.conf.json')
  const manifest = read('src-tauri/Cargo.toml').split('[package]')[1].split('\n[')[0]
  const field = (section, key) => section.match(new RegExp('^' + key + '\\s*=\\s*"([^"]+)"', 'm'))?.[1]
  assert.equal(field(manifest, 'version'), version, 'Cargo.toml')
  const locked = read('src-tauri/Cargo.lock').split('[[package]]')
    .find(block => field(block, 'name') === field(manifest, 'name'))
  assert.ok(locked, 'Missing application package in Cargo.lock')
  assert.equal(field(locked, 'version'), version, 'Cargo.lock')
})

test('both READMEs and all four Pages entries reference the published release', () => {
  // The public download can legitimately lag behind a local development version.
  for (const file of ['README.md', 'README.en.md']) {
    const body = read(file)
    assert.ok(body.includes(release + ')'), file + ' must link to ' + tag)
    assert.ok(body.includes(download.split('/').pop()), file + ' needs the published DMG filename')
  }
  for (const name of ['index', 'en', 'guide', 'guide-en']) {
    const file = 'docs/' + name + '.html'
    const html = read(file)
    for (const url of [release, download]) {
      assert.ok(html.includes('href="' + url + '"'), file + ' missing ' + url + '. Run pnpm --dir website build')
    }
  }
})

test('desktop dialogs, IPC and UI translations use the shared project conventions', () => {
  const issues = []
  for (const file of files('src/**/*.{ts,tsx}')) {
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest)
    function report(node, reason) {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart(source))
      issues.push(file + ':' + (line + 1) + ' ' + reason)
    }
    function checkKey(node) {
      if (ts.isConditionalExpression(node)) {
        checkKey(node.whenTrue)
        checkKey(node.whenFalse)
      } else if (ts.isStringLiteralLike(node) && /\p{Script=Han}/u.test(node.text) && !english.has(node.text)) {
        report(node, 'Missing en.ts translation for ' + node.text)
      }
    }
    function visit(node) {
      if (ts.isJsxText(node) && /\p{Script=Han}/u.test(node.text) && node.text.trim() !== '简体中文') {
        report(node, 'Translate visible text with t()')
      }
      if (ts.isJsxAttribute(node) && ['title', 'alt', 'placeholder', 'aria-label'].includes(node.name.getText(source)) &&
          node.initializer && ts.isStringLiteral(node.initializer) && /\p{Script=Han}/u.test(node.initializer.text)) {
        report(node, 'Translate ' + node.name.getText(source) + ' with t()')
      }
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) &&
          node.tagName.getText(source) === 'dialog' && file !== 'src/components/ui/compact-dialog.tsx') {
        report(node, 'Use CompactDialog instead of a separate <dialog>')
      }
      if (ts.isImportDeclaration(node) && node.moduleSpecifier.text === '@tauri-apps/api/core' &&
          /^(src\/components|src\/pages)\//.test(file)) {
        report(node, 'Route desktop commands through vault-api.ts or the preferences hook')
      }
      if (ts.isCallExpression(node)) {
        const fn = node.expression.getText(source)
        if (/^window\.(alert|confirm|prompt)$/.test(fn)) report(node, 'Use the shared dialog or inline feedback')
        if (fn === 't' && node.arguments.length) checkKey(node.arguments[0])
      }
      if (ts.isStringLiteralLike(node) && /\bfocus-visible:ring(?:-|\b)/.test(node.text)) {
        report(node, 'Use the shared keyboard focus style in desktop.css')
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
  assert.deepEqual(issues, [])
})

test('frontend English strings preserve numbered placeholders', () => {
  const placeholders = value => (value.match(/\{\d+\}/g) ?? []).sort()
  for (const [source, translated] of english) {
    assert.ok(translated.trim(), source)
    assert.deepEqual(placeholders(translated), placeholders(source), source)
  }
})

test('Rust business code keeps user-facing Chinese text in message catalogs', () => {
  const issues = []
  for (const file of files('src-tauri/src/**/*.rs')) {
    if (/(?:^|\/)(?:tests|\w+_tests)\.rs$/.test(file)) continue
    // Skip conventional inline test modules, keeping source line numbers for errors.
    const code = read(file).replace(/^#\[cfg\(test\)\]\s*mod \w+\s*\{.*?^\}/gms,
      block => block.replace(/[^\n]/g, ''))
    code.split('\n').forEach((line, index) => {
      if (!line.trimStart().startsWith('//') && /"[^"\n]*\p{Script=Han}[^"\n]*"/u.test(line)) {
        issues.push(file + ':' + (index + 1) + ' Use Message and src/lib/i18n catalogs')
      }
    })
  }
  assert.deepEqual(issues, [])
})
