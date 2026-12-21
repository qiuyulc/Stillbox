import type { Entry } from './vault-api'

export function subtreeIds(entries: Entry[], entry: Entry) {
  return subtreeIdsFor(entries, [entry])
}

export function subtreeIdsFor(entries: Entry[], roots: Entry[]) {
  const children = new Map<string, string[]>()
  for (const item of entries) {
    if (item.parent) {
      const siblings = children.get(item.parent) ?? []
      siblings.push(item.id)
      children.set(item.parent, siblings)
    }
  }
  const result = new Set<string>()
  const pending = roots.map(entry => entry.id)
  while (pending.length) {
    const id = pending.pop()!
    if (result.has(id)) continue
    result.add(id)
    for (const child of children.get(id) ?? []) pending.push(child)
  }
  return [...result]
}
