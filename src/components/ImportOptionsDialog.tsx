import type { UiMessage } from '../lib/i18n/messages'
import { errorMessage } from '../lib/vault-api'
import { useI18n } from '../lib/i18n'
import { Copy, FolderLock, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { CompactDialog, DialogItem } from './ui/compact-dialog'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { CancelTransfer, TransferProgress } from './TransferProgress'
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
  const done = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const originalsLabel = useId()
  const [move, setMove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [receipt, setReceipt] = useState<ImportReceipt | null>(null)
  const [error, setError] = useState<UiMessage>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || receipt) return
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await onConfirm(move)
      if (result.status?.code === 'transfer_cancelled') onClose()
      else setReceipt(result)
    } catch (cause) {
      setError(errorMessage(cause, "无法确认操作结果，请检查原件和仓库后再重试。"))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  useEffect(() => {
    if (receipt) done.current?.focus()
  }, [receipt])

  return <CompactDialog className="import-options-dialog" title={receipt ? t("锁入完成") : t("锁入 {0} 项", count)}
    busy={busy} close={() => { if (!pending.current) onClose() }}>
    {receipt ? <>
      <div className="import-receipt">
        <p role="status">{message(receipt.status)}</p>
        {receipt.warning && <p className="compact-dialog-error" role="alert">{message(receipt.warning)}</p>}
        {move && <small>{t("废纸篓里的原件不受保险箱保护。")}</small>}
      </div>
      <footer className="compact-dialog-actions">
        <Button variant="vault" ref={done} className="primary" onClick={onClose}>{t("完成")}</Button>
      </footer>
    </> : <form onSubmit={submit}>
      <div>
        <DialogItem icon={FolderLock} label={t("目标位置：{0}", target)} />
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
        {error && <p className="compact-dialog-error" role="alert">{message(error)}</p>}
      </div>
      <footer className="compact-dialog-actions">
        {busy ? progress?.cancelId && <CancelTransfer key={progress.cancelId} id={progress.cancelId} />
          : <Button variant="vault" onClick={onClose}>{t("取消")}</Button>}
        <Button variant="vault" type="submit" className="primary" loadingLabel={busy && t("正在锁入…")}>{move ? t("锁入并移走原件") : t("锁入并保留原件")}</Button>
      </footer>
    </form>}
  </CompactDialog>
}
