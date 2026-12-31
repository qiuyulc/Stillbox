import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { FileImage, FileVideo } from 'lucide-react'
import { previewKind } from '../../lib/preview-formats'
import { isMac } from '../../lib/vault-shortcuts'
import { vaultApi } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'

const IMAGE_LIMIT = 3 * 1024 * 1024
const LOAD_WINDOW_MS = 4000
const selectionDelay = 200

// Limit concurrent reads. No decoded thumbnail or file id is cached across views.
const waiting = new Set<() => Promise<void>>()
let inFlight = 0
function nextPhoto() {
  const task = waiting.values().next().value
  if (!task || inFlight >= 2) return
  waiting.delete(task)
  inFlight++
  void task().finally(() => { inFlight--; nextPhoto() })
}

function PhotoThumbnail({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const value = await vaultApi.photoThumbnail(id)
        if (active) setSrc(value)
      } catch {
        // A missing or unreadable photo keeps its file icon and manual preview.
      }
    }
    const delay = window.setTimeout(() => { waiting.add(load); nextPhoto() }, 80)
    return () => {
      active = false
      window.clearTimeout(delay)
      waiting.delete(load)
    }
  }, [id])

  return <div className="entry-thumbnail" aria-hidden="true">
    {src ? <img src={src} alt="" draggable={false} onError={() => setSrc(null)} /> : <FileImage size={26} />}
  </div>
}

function mediaReady(media: HTMLImageElement | HTMLVideoElement, src: string, signal: AbortSignal) {
  const event = media instanceof HTMLVideoElement ? 'loadeddata' : 'load'
  return new Promise<void>((resolve, reject) => {
    function cleanup() {
      media.removeEventListener(event, ready)
      media.removeEventListener('error', failed)
      signal.removeEventListener('abort', failed)
    }
    function ready() { cleanup(); resolve() }
    function failed() { cleanup(); reject(new Error('Thumbnail unavailable')) }
    if (signal.aborted) { failed(); return }
    media.addEventListener(event, ready)
    media.addEventListener('error', failed)
    signal.addEventListener('abort', failed)
    media.src = src
  })
}

function captureFrame(media: HTMLImageElement | HTMLVideoElement) {
  const [width, height] = media instanceof HTMLVideoElement
    ? [media.videoWidth, media.videoHeight] : [media.naturalWidth, media.naturalHeight]
  if (!width || !height) return ''
  const scale = Math.min(1, 320 / width, 216 / height)
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return ''
  ctx.drawImage(media, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

export function EntryThumbnail({ entry, fallback }: { entry: Entry; fallback: ReactNode }) {
  const { id, size } = entry
  const kind = previewKind(entry)
  const video = kind === 'video'
  const image = kind === 'image'
  const [src, setSrc] = useState('')

  useEffect(() => {
    if (!video && (!image || isMac || size > IMAGE_LIMIT)) return
    const controller = new AbortController()
    const { signal } = controller
    let release = () => {}
    const releaseOnAbort = () => release()
    signal.addEventListener('abort', releaseOnAbort, { once: true })

    const delay = window.setTimeout(async () => {
      const timeout = window.setTimeout(() => controller.abort(), LOAD_WINDOW_MS)
      try {
        if (video) {
          const url = await vaultApi.openVideo(id, true)
          const media = document.createElement('video')
          media.crossOrigin = 'anonymous'
          media.muted = true
          media.playsInline = true
          media.preload = 'auto'
          release = () => {
            media.removeAttribute('src')
            media.load()
            void vaultApi.closeVideo(url).catch(() => {})
            release = () => {}
          }
          if (signal.aborted) return
          await mediaReady(media, url, signal)
          if (!signal.aborted) setSrc(captureFrame(media))
        } else {
          const preview = await vaultApi.preview(id)
          if (signal.aborted || preview.kind !== 'image') return
          const media = new Image()
          release = () => { media.removeAttribute('src'); release = () => {} }
          await mediaReady(media, preview.content, signal)
          if (!signal.aborted) setSrc(captureFrame(media))
        }
      } catch {
        // The ordinary file information is always available, independent of decoding.
      } finally {
        window.clearTimeout(timeout)
        release()
      }
    }, selectionDelay)

    return () => {
      window.clearTimeout(delay)
      controller.abort()
    }
  }, [id, image, size, video])

  if (image && isMac) return <PhotoThumbnail key={id} id={id} />
  if (!video && !image) return fallback
  const Icon = video ? FileVideo : FileImage
  return <div className="entry-thumbnail" aria-hidden="true">
    {src ? <img src={src} alt="" draggable={false} /> : <Icon size={24} />}
  </div>
}
