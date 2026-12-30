import type { UiMessage } from '../../lib/i18n/messages'
import { FolderLock, FolderOutput } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { errorMessage } from '../../lib/vault-api'
import { CompactDialog, DialogItem } from '../ui/compact-dialog'
import { Button } from '../ui/button'

export function FolderPrivacyDialog({ name, privateView, close, move }: {
  name: string
  privateView: boolean
  close: () => void
  move: () => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const filename = useId()
  const description = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)

  async function confirm() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      if (await move()) close()
      else setError(t("暂时无法移动，请重试。"))
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <CompactDialog title={privateView ? t("移回全部文件") : t("移入私密目录")}
    description={filename + ' ' + description} initialFocus={cancel} busy={busy}
    close={() => { if (!pending.current) close() }}>
    <DialogItem id={filename} icon={privateView ? FolderOutput : FolderLock} label={name} />
    <p className="compact-dialog-note" id={description}>{privateView
      ? t("整个文件夹及其中的内容将移到「全部文件」的根目录，并出现在普通文件列表和搜索中。")
      : t("整个文件夹及其中的内容将移到私密目录的根目录，不再出现在普通文件列表和搜索中。")}</p>
    {error && <p className="compact-dialog-error" role="alert">{message(error)}</p>}
    <footer className="compact-dialog-actions">
      <Button ref={cancel} variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
      <Button variant="vault" className="primary" loadingLabel={busy && t("正在移动…")} onClick={confirm}>
        {t("确认移动")}
      </Button>
    </footer>
  </CompactDialog>
}
