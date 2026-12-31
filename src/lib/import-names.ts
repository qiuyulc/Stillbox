import type { ImportSource } from './vault-api'

export function importDisplayName(path: string): string {
  // macOS and Unix allow literal backslashes in file names.
  const parts = path.startsWith('/') ? path.split('/') : path.split(/[\\/]/)
  return parts.filter(Boolean).pop() ?? path
}

export function importSources(paths: string[], names: string[]): ImportSource[] {
  return paths.map((path, index) => {
    const original = importDisplayName(path)
    const name = names[index] ?? original
    return { path, name: name === original ? null : name }
  })
}
