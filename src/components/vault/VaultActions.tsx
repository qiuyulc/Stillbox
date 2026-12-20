import { useI18n } from '../../lib/i18n'
import { canPreview } from '../../lib/preview-formats'
import { useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import { errorMessage } from '../../lib/vault-api'
import type { Entry, FolderId } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { CompactDialog } from '../ui/compact-dialog'

export function FolderDialog({ close, create }: { close: () => void; create: (name: string) => Promise<boolean> }) {
  const { t, message } = useI18n()
  const field = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const fieldId = useId()
  const errorId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (!name) {
      setError(t("请输入文件夹名称"))
      field.current?.focus()
      return
    }
    pending.current = true
    setBusy(true)
    setError('')
    try {
      if (await create(name)) close()
      else setError(t("暂时无法创建文件夹，请重试。"))
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <CompactDialog className="folder-create-dialog" title={t("新建文件夹")} busy={busy}
    close={() => { if (!pending.current) close() }} initialFocus={field}>
    <form onSubmit={submit} noValidate>
      <label className="compact-dialog-label" htmlFor={fieldId}>{t("文件夹名称")}</label>
      <Input ref={field} id={fieldId} name="name" placeholder={t("例如：工作资料")}
        disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
      {error && <p id={errorId} className="compact-dialog-error" role="alert">{message(error)}</p>}
      <footer className="compact-dialog-actions">
        <Button variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? t("正在创建…") : t("创建")}</Button>
      </footer>
    </form>
  </CompactDialog>
}

export function VaultContextMenu({ menu, close, openPreview, showInfo, navigate, move, restore, remove }: {
  menu: FileMenu
  close: () => void
  openPreview: (entry: Entry) => void
  showInfo: (entry: Entry) => void
  navigate: (id: FolderId) => void
  move: (entry: Entry) => void
  restore: (entry: Entry) => void
  remove: (entry: Entry) => void
}) {
  const { t } = useI18n()
  const { entry, x, y } = menu
  const previewable = canPreview(entry)
  const left = Math.max(0, Math.min(x, window.innerWidth - 190))
  const top = Math.max(0, Math.min(y, window.innerHeight - (previewable ? 196 : 160)))
  const run = (callback: () => void) => { close(); callback() }
  return <div className="context-menu" style={{ left, top }} onMouseDown={event => event.stopPropagation()}>
    {entry.is_dir
      ? <Button variant="vault" onClick={() => run(() => navigate(entry.id))}>{t("打开文件夹")}</Button>
      : previewable ? <Button variant="vault" onClick={() => run(() => openPreview(entry))}>{t("预览")}</Button> : null}
    <Button variant="vault" onClick={() => run(() => showInfo(entry))}>{t("文件信息")}</Button>
    <Button variant="vault" onClick={() => run(() => move(entry))}>{t("移动到…")}</Button>
    {!entry.is_dir && <Button variant="vault" onClick={() => run(() => restore(entry))}>{t("恢复到明文位置")}</Button>}
    <Button variant="vault" className="context-danger" onClick={() => run(() => remove(entry))}>{t("删除")}</Button>
  </div>
}
