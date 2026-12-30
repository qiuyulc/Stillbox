import type { UiMessage } from '../../lib/i18n/messages'
import { useI18n } from '../../lib/i18n'
import { File, Folder } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { errorMessage } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { CompactDialog } from '../ui/compact-dialog'

export function DeleteDialog({ entries, count, close, remove }: {
  entries: Entry[]
  count: number
  close: () => void
  remove: () => Promise<void>
}) {
  const { t, message } = useI18n()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const description = useId()
  const filename = useId()
  const entry = entries.length === 1 ? entries[0] : undefined
  const nested = count - entries.length
  const ItemIcon = entry?.is_dir ? Folder : File
  const label = entry?.name ?? t("已选 {0} 项", entries.length)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)

  async function confirm() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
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
    title={!entry ? t("确认批量删除") : entry.is_dir ? t("确认删除文件夹") : t("确认删除文件")}
    description={filename + ' ' + description}
    close={() => { if (!pending.current) close() }} initialFocus={cancel} busy={busy} alert>
    <div className="delete-confirmation-item">
      <ItemIcon size={16} aria-hidden="true" />
      <bdi id={filename} title={label}>{label}</bdi>
    </div>
    <p className="delete-confirmation-note" id={description}>
      {nested > 0 && <>{t("其中的文件夹还包含 {0} 项内容，也会一并删除。", nested)}{' '}</>}
      {t("删除后不会移到废纸篓，也无法在应用内撤销。")}
    </p>
    {error && <p className="compact-dialog-error" role="alert">{message(error)}</p>}
    <footer className="compact-dialog-actions">
      <Button ref={cancel} variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
      <Button variant="vault" className="delete-confirmation-submit" disabled={busy} onClick={confirm}>
        {busy ? t("正在删除…") : t("确认删除")}
      </Button>
    </footer>
  </CompactDialog>
}
