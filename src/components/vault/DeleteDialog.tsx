import { useI18n } from '../../lib/i18n'
import { File, Folder } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { errorMessage } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { CompactDialog } from '../ui/compact-dialog'

export function DeleteDialog({ entry, count, close, remove }: {
  entry: Entry
  count: number
  close: () => void
  remove: () => Promise<void>
}) {
  const { t, message } = useI18n()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const description = useId()
  const filename = useId()
  const ItemIcon = entry.is_dir ? Folder : File
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function confirm() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await remove()
      close()
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <CompactDialog className="delete-confirmation"
    title={entry.is_dir ? t("确认删除文件夹") : t("确认删除文件")} description={filename + ' ' + description}
    close={() => { if (!pending.current) close() }} initialFocus={cancel} busy={busy} alert>
    <div className="delete-confirmation-item">
      <ItemIcon size={16} aria-hidden="true" />
      <bdi id={filename} title={entry.name}>{entry.name}</bdi>
    </div>
    <p className="delete-confirmation-note" id={description}>{entry.is_dir && count > 1
      ? t("这个文件夹及其中的 {0} 项内容将从保险箱删除，无法在应用内撤销。", count - 1)
      : t("删除后无法在应用内撤销。")}</p>
    {error && <p className="compact-dialog-error" role="alert">{message(error)}</p>}
    <footer className="compact-dialog-actions">
      <Button ref={cancel} variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
      <Button variant="vault" className="delete-confirmation-submit" disabled={busy} onClick={confirm}>
        {busy ? t("正在删除…") : t("确认删除")}
      </Button>
    </footer>
  </CompactDialog>
}
