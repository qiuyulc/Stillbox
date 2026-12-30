import type { UiMessage } from '../../lib/i18n/messages'
import { FolderLock, FolderOutput } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useI18n } from '../../lib/i18n'
import { errorMessage } from '../../lib/vault-api'
import { Button } from '../ui/button'

export function FolderPrivacyDialog({ name, privateView, close, move }: {
  name: string
  privateView: boolean
  close: () => void
  move: () => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const title = useId()
  const description = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    cancel.current?.focus()
    return () => element?.close()
  }, [])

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

  const Icon = privateView ? FolderOutput : FolderLock
  return <dialog className="recovery-key-dialog delete-dialog" ref={dialog}
    aria-labelledby={title} aria-describedby={description}
    onCancel={event => { event.preventDefault(); if (!pending.current) close() }}>
    <header className="recovery-key-header">
      <Icon size={19} aria-hidden="true" />
      <h2 id={title}>{privateView ? t("移回全部文件") : t("移入私密目录")}</h2>
    </header>
    <div className="recovery-key-body">
      <p className="delete-entry-name" title={name}>「{name}」</p>
      <p id={description}>{privateView
        ? t("整个文件夹及其中的内容将移到「全部文件」的根目录，并出现在普通文件列表和搜索中。")
        : t("整个文件夹及其中的内容将移到私密目录的根目录，不再出现在普通文件列表和搜索中。")}</p>
      {error && <p className="error" role="alert">{message(error)}</p>}
    </div>
    <footer className="recovery-key-footer">
      <Button ref={cancel} variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
      <Button variant="vault" className="primary" disabled={busy} onClick={confirm}>
        {busy ? t("正在移动…") : t("确认移动")}
      </Button>
    </footer>
  </dialog>
}
