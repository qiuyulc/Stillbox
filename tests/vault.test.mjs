import test from 'node:test'
import assert from 'node:assert/strict'
import { reflowTop, vaultWindow } from '../src/lib/vault-window.ts'
import { indexVaultEntries, vaultFolderLineage } from '../src/lib/vault-search.ts'
import { itemAction, selectVisible } from '../src/lib/vault-selection.ts'
import { sortVaultEntries } from '../src/lib/vault-sort.ts'
import { importDisplayName, importSources } from '../src/lib/import-names.ts'

const entries = [
  { id: 'a', name: 'File10.txt', size: 3, created_at: '2026-01-02', parent: null },
  { id: 'b', name: 'File2.txt', size: 3, created_at: '2026-01-02', parent: 'd' },
  { id: 'c', name: 'File1.txt', size: 1, created_at: '2026-01-01', parent: null },
  { id: 'd', name: 'Docs', size: 0, created_at: '', parent: null, is_dir: true },
]
const ids = items => items.map(item => item.id)

test('date and size break ties by natural name and put missing values last', () => {
  for (const field of ['size', 'date']) {
    for (const locale of ['zh-CN', 'en']) {
      assert.deepEqual(ids(sortVaultEntries(entries, { field, direction: 'desc' }, locale)), ['b', 'a', 'c', 'd'])
      assert.deepEqual(ids(sortVaultEntries(entries, { field, direction: 'asc' }, locale)), ['c', 'b', 'a', 'd'])
    }
  }
  assert.deepEqual(ids(sortVaultEntries(entries, { field: 'name', direction: 'desc' }, 'en')), ['a', 'b', 'c', 'd'])
  assert.deepEqual(ids(entries), ['a', 'b', 'c', 'd'])
})

test('folder scope and cached names follow the current vault snapshot', () => {
  const { matching, folders } = indexVaultEntries(entries, 'zh-CN')
  assert.deepEqual(ids(matching(null, '  ', 'all')), ['a', 'c', 'd'])
  assert.deepEqual(ids(matching(null, 'FILE', 'folder')), ['a', 'c'])
  assert.deepEqual(ids(matching('d', ' File ', 'all')), ['a', 'b', 'c'])
  assert.deepEqual(ids(matching('d', 'ile', 'folder')), ['b'])
  assert.deepEqual(ids(vaultFolderLineage(folders, 'd')), ['d'])
  const updated = indexVaultEntries([{ ...entries[1], name: 'new.txt' }], 'zh-CN')
  assert.deepEqual(updated.matching('d', 'file', 'all'), [])
})

test('list covers the viewport and preserves total height after shrinking or resizing', () => {
  for (const count of [0, 1, 100, 101, 10000]) {
    for (const search of [false, true]) {
      for (const scroll of [-20, 0, 1705, 990000]) {
        const { start, end, before, after, height } = vaultWindow(count, search, scroll, 600)
        const top = Math.max(0, Math.min(scroll, count * height - 600))
        assert.ok(start >= 0 && start <= end && end <= count)
        assert.ok(before <= top && end * height >= Math.min(count * height, top + 600))
        assert.equal(before + (end - start) * height + after, count * height)
        if (count > 100) assert.ok(end - start <= 21 + Math.ceil(600 / height))
      }
    }
  }
})

test('shift selection spans unmounted file rows', () => {
  const all = Array.from({ length: 10000 }, (_, i) => String(i))
  const { start, end } = vaultWindow(all.length, false, 300000, 600)
  assert.ok(start > 1000 && end < 9999)
  const selected = selectVisible(all, new Set(['5']), '5', all[start], 'range')
  assert.equal(selected.size, start - 4)
  assert.ok(selected.has('5') && selected.has('1000') && selected.has(all[start]))
})

test('photo grid windows complete rows, including the partial final row, without mounting the entire vault', () => {
  for (const count of [0, 1, 19, 100, 10003]) {
    for (const width of [0, 300, 800, 1920]) {
      for (const top of [0, 177, 3500, 9000000]) {
        for (const search of [false, true]) {
          const { columns, height, start, end, before, after } = vaultWindow(count, search, top, 600, width)
          const total = Math.ceil(count / columns) * height
          const clamped = Math.min(top, Math.max(0, total - 600))
          assert.ok(columns >= 1 && start <= end && end <= count)
          assert.equal(start % columns, 0)
          assert.ok(end === count || end % columns === 0)
          assert.ok(before <= clamped && total - after >= Math.min(total, clamped + 600))
          assert.equal(before + Math.ceil((end - start) / columns) * height + after, total)
          assert.ok(end - start <= (3 + Math.ceil(600 / height)) * columns)
        }
      }
    }
  }
})

test('grid spacing is included in virtual scroll offsets without shrinking tiles or changing list rows', () => {
  for (const search of [true, false]) {
    const grid = vaultWindow(1503, search, 9150, 600, 900)
    assert.equal(grid.margin * 2, 8)
    assert.equal(grid.itemHeight, search ? 174 : 156)
    assert.equal(grid.before, grid.start / grid.columns * (grid.itemHeight + 8))
    const list = vaultWindow(1503, search, 9150, 600)
    assert.equal(list.margin, 0)
    assert.equal(list.itemHeight, list.height)
  }
})

test('resizing the grid keeps the visible photo on screen without jumping to an old selection', () => {
  const wide = { columns: 6, height: 156 }
  const narrow = { columns: 3, height: 156 }
  assert.equal(reflowTop(wide, narrow, 0, 480, 13), 300)
  assert.equal(reflowTop(wide, narrow, 312, 480, 0), 624)
  assert.equal(reflowTop(wide, narrow, 312, 480, 1200), 624)
})

test('grid clicks only select, and explicit activation opens the item without changing list behavior', () => {
  for (const folder of [true, false]) {
    for (const gesture of ['click', ' ']) {
      assert.equal(itemAction(true, folder, gesture), 'select')
      assert.equal(itemAction(false, folder, gesture), 'info')
    }
    for (const gesture of ['doubleClick', 'Enter']) {
      assert.equal(itemAction(true, folder, gesture), folder ? 'navigate' : 'preview')
    }
    assert.equal(itemAction(false, folder, 'doubleClick'), folder ? 'navigate' : 'none')
  }
})

test('import naming keeps original paths and sends only edited names', () => {
  const paths = ['/tmp/one/a.txt', '/tmp/two/a.txt', '/tmp/odd\\name.txt', '/tmp/Folder/']
  assert.deepEqual(paths.map(importDisplayName), ['a.txt', 'a.txt', 'odd\\name.txt', 'Folder'])
  assert.equal(importDisplayName('C:\\Temp\\file.txt'), 'file.txt')
  assert.deepEqual(importSources(paths, ['new.txt', 'a.txt', 'odd\\name.txt', 'New Folder']), [
    { path: paths[0], name: 'new.txt' },
    { path: paths[1], name: null },
    { path: paths[2], name: null },
    { path: paths[3], name: 'New Folder' },
  ])
})
