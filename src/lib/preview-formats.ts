import formats from './preview-formats.json'
import type { Entry } from './vault-api'

export function previewKind(entry: Entry) {
  if (entry.is_dir) return 'folder'
  const dot = entry.name.lastIndexOf('.')
  const extension = dot > 0 ? entry.name.slice(dot + 1).toLowerCase() : ''
  if (Object.prototype.hasOwnProperty.call(formats.videos, extension)) return 'video'
  const image = Object.prototype.hasOwnProperty.call(formats.images, extension)
  if (!image && !formats.text.includes(extension)) return 'unsupported'
  if (entry.size > formats.max_in_memory_bytes) return 'tooLarge'
  return image ? 'image' : 'text'
}

export function canPreview(entry: Entry) {
  const kind = previewKind(entry)
  return kind === 'video' || kind === 'image' || kind === 'text'
}
