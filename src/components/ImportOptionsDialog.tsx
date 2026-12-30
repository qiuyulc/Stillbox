import type { UiMessage } from '../lib/i18n/messages'
import { errorMessage } from '../lib/vault-api'
import { useI18n } from '../lib/i18n'
import { Check, Copy, FolderLock, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { TransferProgress } from './TransferProgress'
import type { ImportReceipt } from '../hooks/useVaultTransfers'
import type { TransferUpdate } from '../lib/vault-api'

export function ImportOptionsDialog({ count, target, progress, onClose, onConfirm }: {
  count: number
  target: string
  progress: TransferUpdate | null
  onClose: () => void
  onConfirm: (moveOriginals: boolean) => Promise<ImportReceipt>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const title = useId()
  const originalsLabel = useId()
  const [move, setMove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null)
  const [error, setError] = useState<UiMessage>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || receipt) return
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      setReceipt(await onConfirm(move))
    } catch (cause) {
      setError(errorMessage(cause, "无法确认操作结果，请检查原件和仓库后再重试。"))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (receipt) dialog.current?.querySelector<HTMLButtonElement>('.import-receipt-done')?.focus()
  }, [receipt])

  return <dialog ref={dialog} className="recovery-key-dialog import-options-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!pending.current) onClose() }}>
    {receipt ? <>
      <header className="recovery-key-header">
        <Check size={19} aria-hidden="true" />
        <h2 id={title}>{t("锁入完成")}</h2>
      </header>
      <div className="recovery-key-body import-receipt">
        <p role="status">{message(receipt.status)}</p>
        {receipt.warning && <p className="error" role="alert">{message(receipt.warning)}</p>}
        {move && <small>{t("废纸篓里的原件不受保险箱保护。")}</small>}
      </div>
      <footer className="recovery-key-footer">
        <Button variant="vault" className="primary import-receipt-done" onClick={onClose}>{t("完成")}</Button>
      </footer>
    </> : <form onSubmit={submit}>
      <header className="recovery-key-header">
        <FolderLock size={19} aria-hidden="true" />
        <h2 id={title}>{t("锁入 {0} 项", count)}</h2>
      </header>
      <div className="recovery-key-body">
        <p className="import-destination">{t("目标位置：")}<strong title={target}>{target}</strong></p>
        <p id={originalsLabel} className="import-options-title">{t("如何处理原件？")}</p>
        <fieldset className="import-options" aria-labelledby={originalsLabel} disabled={busy}>
          <label>
            <Input className="import-option-radio" type="radio" name="originals" value="keep" checked={!move} onChange={() => setMove(false)} />
            <Copy size={17} aria-hidden="true" />
            <span><strong>{t("保留原件")}</strong><small>{t("只在保险箱内创建加密副本。")}</small></span>
          </label>
          <label>
            <Input className="import-option-radio" type="radio" name="originals" value="trash" checked={move} onChange={() => setMove(true)} />
            <Trash2 size={17} aria-hidden="true" />
            <span><strong>{t("锁入成功后移到废纸篓")}</strong><small>{t("校验加密副本并保存索引后才会移动，不会永久删除。")}</small></span>
          </label>
        </fieldset>
        {busy && <TransferProgress update={progress} fallback="preparingImport"
          note={move ? t("加密副本保存前，原件不会移动。") : t("本次操作会保留原件。")} />}
        {error && <p className="error" role="alert">{message(error)}</p>}
      </div>
      <footer className="recovery-key-footer">
        <Button variant="vault" disabled={busy} onClick={onClose}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? t("正在锁入并校验…") : move ? t("锁入并移走原件") : t("锁入并保留原件")}</Button>
      </footer>
    </form>}
  </dialog>
}
