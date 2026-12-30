import { LoadingStatus } from '../ui/loading'
import type { UiMessage } from '../../lib/i18n/messages'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ChevronLeft, ChevronRight, LockKeyhole, Minus, Plus } from 'lucide-react'
import { useI18n } from '../../lib/i18n'
import { errorMessage, vaultApi } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

const zoomLevels = [75, 100, 125, 150, 200]
const defaultZoom = 1

export function PdfPreview({ id, name }: { id: string; name: string }) {
  const { t, message } = useI18n()
  const [page, setPage] = useState(0)
  const [pages, setPages] = useState(0)
  const [image, setImage] = useState('')
  const [zoom, setZoom] = useState(defaultZoom)
  const [busy, setBusy] = useState(true)
  const [needsPassword, setNeedsPassword] = useState(false)
  const [error, setError] = useState<UiMessage>(null)
  const passwordInput = useRef<HTMLInputElement>(null)
  // Keep the PDF password only for this mounted preview; never persist it.
  const activePassword = useRef<string | undefined>(undefined)
  const attempt = useRef(0)
  const pending = useRef(false)

  const requestPage = useCallback(async (index: number, level: number, password?: string) => {
    if (pending.current) return
    pending.current = true
    const request = ++attempt.current
    setBusy(true)
    setError(null)
    try {
      const result = await vaultApi.previewPdfPage(id, index, zoomLevels[level] * 12, password)
      if (request !== attempt.current) return
      if (result.kind === 'page') {
        activePassword.current = password
        setNeedsPassword(false)
        setPages(result.pages)
        setPage(index)
        setZoom(level)
        setImage(result.image)
      } else {
        activePassword.current = undefined
        setImage('')
        setNeedsPassword(true)
        if (result.kind === 'wrongPassword') setError("PDF 打开密码不正确。")
      }
    } catch (reason) {
      if (request === attempt.current) setError(errorMessage(reason))
    } finally {
      if (request === attempt.current) {
        pending.current = false
        setBusy(false)
      }
    }
  }, [id])

  useEffect(() => {
    const timer = window.setTimeout(() => void requestPage(0, defaultZoom), 0)
    return () => {
      window.clearTimeout(timer)
      attempt.current++
      pending.current = false
      activePassword.current = undefined
    }
  }, [requestPage])

  function unlock(event: FormEvent) {
    event.preventDefault()
    if (pending.current || !passwordInput.current) return
    const password = passwordInput.current.value
    if (!password) return
    passwordInput.current.value = ''
    void requestPage(0, defaultZoom, password)
  }

  function change(index: number, level: number) {
    void requestPage(index, level, activePassword.current)
  }

  return <div className="vault-pdf" aria-busy={busy}>
    {needsPassword ? <form className="vault-pdf-password" onSubmit={unlock}>
      <LockKeyhole size={22} aria-hidden="true" />
      <label htmlFor="vault-pdf-password">{t("输入 PDF 打开密码")}</label>
      <Input id="vault-pdf-password" ref={passwordInput} type="password" autoComplete="off" required autoFocus readOnly={busy} />
      <Button variant="vault" loadingLabel={busy && t("正在验证…")} type="submit">{t("打开 PDF")}</Button>
    </form> : image ? <>
      <div className="vault-pdf-controls" role="group" aria-label={t("PDF 预览控制")}>
        <Button variant="vault" aria-label={t("上一页")} title={t("上一页")} disabled={busy || page === 0} onClick={() => change(page - 1, zoom)}><ChevronLeft size={15} /></Button>
        <span aria-live="polite">{t("第 {0} / {1} 页", page + 1, pages)}</span>
        <Button variant="vault" aria-label={t("下一页")} title={t("下一页")} disabled={busy || page + 1 >= pages} onClick={() => change(page + 1, zoom)}><ChevronRight size={15} /></Button>
        <span className="vault-pdf-spacer" />
        <Button variant="vault" aria-label={t("缩小")} title={t("缩小")} disabled={busy || zoom === 0} onClick={() => change(page, zoom - 1)}><Minus size={15} /></Button>
        <span>{zoomLevels[zoom]}%</span>
        <Button variant="vault" aria-label={t("放大")} title={t("放大")} disabled={busy || zoom === zoomLevels.length - 1} onClick={() => change(page, zoom + 1)}><Plus size={15} /></Button>
      </div>
      <div className="vault-pdf-page"><img alt={t("{0} · 第 {1} 页", name, page + 1)} src={image}
        draggable={false} style={{ width: zoomLevels[zoom] + '%' }} /></div>
    </> : null}
    {busy && !needsPassword && <LoadingStatus className="vault-pdf-status">{t("正在加载预览…")}</LoadingStatus>}
    {error && <div className="vault-pdf-status" role="alert">{message(error)}
      {!image && !needsPassword && <Button variant="vault" onClick={() => change(0, defaultZoom)}>{t("重试")}</Button>}
    </div>}
  </div>
}
