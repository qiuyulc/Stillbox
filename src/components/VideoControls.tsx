import { LoadingStatus } from './ui/loading'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { useI18n } from '../lib/i18n'
import { isMac } from '../lib/vault-shortcuts'
import { Maximize, Minimize, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CSSProperties, SyntheticEvent } from 'react'
import { Button } from './ui/button'

function formatTime(seconds: number) {
  const total = Math.floor(Math.max(0, seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor(total / 60) % 60
  const remainder = String(total % 60).padStart(2, '0')
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + remainder : minutes + ':' + remainder
}

const initialMedia = { duration: 0, time: 0, paused: true, ended: false, volume: 0, muted: true, status: '正在读取视频…', loading: true, failed: false }
const trackFill = (percent: number) => ({ '--track-fill': percent + '%' }) as CSSProperties

export function VideoControls({ src }: { src: string }) {
  const { t } = useI18n()
  const player = useRef<HTMLDivElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const attachVideo = useCallback((element: HTMLVideoElement | null) => {
    video.current = element
    if (!element) return
    // Apply before playback, and don't inherit the previous preview's volume.
    element.muted = true
    element.volume = 0
  }, [])
  const progress = useRef<HTMLInputElement>(null)
  const isScrubbing = useRef(false)
  const [scrubTime, setScrubTime] = useState<number | null>(null)
  const [media, setMedia] = useState(initialMedia)
  const [fullscreen, setFullscreen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [fillsScreen, setFillsScreen] = useState(false)
  const macFullscreen = useRef<Promise<boolean> | null>(null)
  const restoreMacWindow = useRef(Promise.resolve())

  const releaseMacFullscreen = useCallback(() => {
    const pending = macFullscreen.current
    macFullscreen.current = null
    if (pending) {
      restoreMacWindow.current = pending.then(owned => {
        if (owned) return getCurrentWindow().setSimpleFullscreen(false)
      }).catch(() => {})
    }
  }, [])

  const collapse = useCallback(() => {
    setExpanded(false)
    setFillsScreen(false)
    releaseMacFullscreen()
  }, [releaseMacFullscreen])

  // A preview can unmount when the vault locks while the app is in the background.
  useEffect(() => releaseMacFullscreen, [releaseMacFullscreen])

  function sync(event: SyntheticEvent<HTMLVideoElement>) {
    const el = event.currentTarget
    const error = el.error
    const failed = error !== null
    const waiting = el.seeking || (!el.ended && (el.readyState < 1 || (!el.paused && el.readyState < 3)))
    const status = failed
      ? (error.code === 3 ? "视频解码失败" : "视频加载失败，或当前系统不支持此编码")
      : el.seeking ? "正在定位…"
        : el.ended ? "播放结束"
          : el.readyState < 1 ? "正在读取视频…"
            : waiting ? "正在缓冲…" : ''
    setMedia({
      duration: Number.isFinite(el.duration) ? el.duration : 0,
      time: el.currentTime,
      paused: el.paused,
      ended: el.ended,
      volume: el.volume,
      muted: el.muted,
      status,
      loading: !failed && waiting,
      failed,
    })
  }

  function seek(time: number) {
    const el = video.current
    if (!el || !Number.isFinite(el.duration) || !Number.isFinite(time)) return
    el.currentTime = Math.min(Math.max(0, time), el.duration)
    setMedia(previous => ({ ...previous, time: el.currentTime }))
  }

  useEffect(() => {
    function stopScrubbing(event: PointerEvent) {
      if (!isScrubbing.current) return
      isScrubbing.current = false
      if (event.type === 'pointerup' && progress.current) seek(progress.current.valueAsNumber)
      setScrubTime(null)
    }
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === player.current)
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape' || !expanded) return
      event.preventDefault()
      event.stopPropagation()
      collapse()
    }
    window.addEventListener('pointerup', stopScrubbing)
    window.addEventListener('pointercancel', stopScrubbing)
    window.addEventListener('keydown', escape, true)
    document.addEventListener('fullscreenchange', syncFullscreen)
    return () => {
      window.removeEventListener('pointerup', stopScrubbing)
      window.removeEventListener('pointercancel', stopScrubbing)
      window.removeEventListener('keydown', escape, true)
      document.removeEventListener('fullscreenchange', syncFullscreen)
    }
  }, [expanded, collapse])

  async function togglePlay() {
    const el = video.current
    if (!el) return
    if (!el.paused && !el.ended) {
      el.pause()
      return
    }
    if (el.ended) seek(0)
    try {
      await el.play()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMedia(previous => ({ ...previous, status: "无法播放此视频", loading: false }))
      }
    }
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement === player.current) {
      await document.exitFullscreen()
      return
    }
    if (expanded) {
      collapse()
      return
    }
    if (isMac && '__TAURI_INTERNALS__' in window) {
      // WKWebView's DOM fullscreen can move focus away from the main window.
      // Fill the screen with the existing Tauri window instead; real blur still locks.
      setExpanded(true)
      const appWindow = getCurrentWindow()
      const pending = restoreMacWindow.current.then(() => appWindow.isFullscreen()).then(async alreadyFullscreen => {
        if (macFullscreen.current !== pending) return false
        if (alreadyFullscreen) {
          setFillsScreen(true)
          return false
        }
        await appWindow.setSimpleFullscreen(true)
        if (macFullscreen.current === pending) setFillsScreen(true)
        return true
      }).catch(() => false)
      macFullscreen.current = pending
      return
    }
    try {
      if (player.current?.requestFullscreen && document.fullscreenEnabled) {
        await player.current.requestFullscreen()
        return
      }
    } catch {
      // Some embedded WebViews don't support document fullscreen.
    }
    setExpanded(true)
  }

  const shownTime = Math.min(scrubTime ?? media.time, media.duration)
  const canSeek = media.duration > 0 && !media.failed
  const playLabel = media.ended ? t("重新播放") : media.paused ? t("播放") : t("暂停")
  const silent = media.muted || media.volume === 0
  const displayedVolume = silent ? 0 : media.volume
  const fullscreenLabel = fullscreen || expanded ? t("退出全屏") : t("全屏")

  return (
    <div ref={player} role="group" aria-label={t("视频播放器")} className={'vault-video' + (expanded ? ' vault-video-expanded' : '') + (fillsScreen ? ' vault-video-screen' : '')}>
      <div className="vault-video-stage">
        <video ref={attachVideo} muted playsInline preload="metadata" src={src}
          onLoadStart={sync} onLoadedMetadata={sync} onDurationChange={sync} onTimeUpdate={sync}
          onPlay={sync} onPlaying={sync} onPause={sync} onWaiting={sync} onCanPlay={sync}
          onSeeking={sync} onSeeked={sync} onEnded={sync} onVolumeChange={sync} onError={sync} />
        {media.loading ? <LoadingStatus className="vault-video-status">{t(media.status)}</LoadingStatus>
          : media.status && <span className="vault-video-status" role={media.failed ? "alert" : "status"}>{t(media.status)}</span>}
      </div>
      <div className="vault-video-controls">
        <input ref={progress} className="vault-video-range" type="range" aria-label={t("播放进度")}
          aria-valuetext={formatTime(shownTime) + ' / ' + formatTime(media.duration)}
          min={0} max={media.duration || 1} step="any" value={shownTime} disabled={!canSeek}
          style={trackFill(media.duration ? shownTime / media.duration * 100 : 0)}
          onPointerDown={() => { isScrubbing.current = true; setScrubTime(shownTime) }}
          onKeyDown={event => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return
            event.preventDefault()
            const actual = video.current?.currentTime ?? shownTime
            seek(event.key === 'Home' ? 0 : event.key === 'End' ? media.duration
              : actual + (['ArrowRight', 'ArrowUp'].includes(event.key) ? 5 : -5))
          }}
          onChange={event => {
            const time = event.currentTarget.valueAsNumber
            if (isScrubbing.current) setScrubTime(time)
            else seek(time)
          }} />
        <div className="vault-video-toolbar">
          <Button variant="ghost" type="button" className="vault-video-button" title={playLabel}
            aria-label={playLabel} disabled={media.failed} onClick={togglePlay}>
            {media.ended ? <RotateCcw size={16} /> : media.paused ? <Play size={16} /> : <Pause size={16} />}
          </Button>
          <span className="vault-video-time">{formatTime(shownTime)} <span>/ {formatTime(media.duration)}</span></span>
          <div className="vault-video-actions">
            <Button variant="ghost" type="button" className="vault-video-button" title={silent ? t("取消静音") : t("静音")}
              aria-label={t("静音")} aria-pressed={silent} onClick={() => {
                const el = video.current
                if (!el) return
                if (el.volume === 0) el.volume = 0.25
                el.muted = !silent
              }}>
              {silent ? <VolumeX size={16} /> : <Volume2 size={16} />}
            </Button>
            <input className="vault-video-range vault-video-volume" type="range" aria-label={t("音量")}
              min={0} max={1} step={0.05} value={displayedVolume} style={trackFill(displayedVolume * 100)}
              onChange={event => {
                const el = video.current
                if (!el) return
                el.volume = event.currentTarget.valueAsNumber
                el.muted = false
              }} />
            <Button variant="ghost" type="button" className="vault-video-button" title={fullscreenLabel}
              aria-label={fullscreenLabel} onClick={toggleFullscreen}>
              {fullscreen || expanded ? <Minimize size={16} /> : <Maximize size={16} />}
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}
