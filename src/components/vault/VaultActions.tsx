import type { UiMessage } from '../../lib/i18n/messages'
import { useI18n } from '../../lib/i18n'
import { canPreview } from '../../lib/preview-formats'
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import { errorMessage } from '../../lib/vault-api'
import type { Entry, FolderId } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { Input } from '../ui/input'
import { CompactDialog } from '../ui/compact-dialog'

export function FolderDialog({ close, create }: { close: () => void; create: (name: string) => Promise<boolean> }) {
  return <EntryNameDialog close={close} save={create} />
}

export function RenameDialog({ entry, close, rename }: { entry: Entry; close: () => void; rename: (name: string) => Promise<boolean> }) {
  return <EntryNameDialog entry={entry} close={close} save={rename} />
}

function EntryNameDialog({ entry, close, save }: { entry?: Entry; close: () => void; save: (name: string) => Promise<boolean> }) {
  const { t, message } = useI18n()
  const field = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const fieldId = useId()
  const errorId = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<UiMessage>(null)
  const initialSelection = useRef(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (!name) {
      setError(t(entry ? "请输入新名称" : "请输入文件夹名称"))
      field.current?.focus()
      return
    }
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      if (await save(name)) close()
      else setError(t(entry ? "未能完成重命名，请重试" : "暂时无法创建文件夹，请重试。"))
    } catch (reason) {
      setError(errorMessage(reason))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <CompactDialog className="folder-create-dialog" title={t(entry ? "重命名" : "新建文件夹")} busy={busy}
    close={() => { if (!pending.current) close() }} initialFocus={field}>
    <form onSubmit={submit} noValidate>
      <label className="compact-dialog-label" htmlFor={fieldId}>{t(entry ? "新名称" : "文件夹名称")}</label>
      <Input ref={field} id={fieldId} name="name" defaultValue={entry?.name}
        placeholder={entry ? undefined : t("例如：工作资料")}
        onFocus={event => {
          if (!entry || initialSelection.current) return
          initialSelection.current = true
          const end = entry.name.lastIndexOf('.')
          event.currentTarget.setSelectionRange(0, !entry.is_dir && end > 0 ? end : entry.name.length)
        }}
        disabled={busy} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} />
      {error && <p id={errorId} className="compact-dialog-error" role="alert">{message(error)}</p>}
      <footer className="compact-dialog-actions">
        <Button variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{t(entry ? (busy ? "正在重命名…" : "保存") : (busy ? "正在创建…" : "创建"))}</Button>
      </footer>
    </form>
  </CompactDialog>
}

export function VaultContextMenu({ menu, close, openPreview, showInfo, navigate, move, restore, rename, remove, moveBatch, removeBatch }: {
  menu: FileMenu
  close: () => void
  openPreview: (entry: Entry) => void
  showInfo: (entry: Entry) => void
  navigate: (id: FolderId) => void
  move: (entry: Entry) => void
  restore: (entry: Entry) => void
  rename: (entry: Entry) => void
  remove: (entry: Entry) => void
  moveBatch: () => void
  removeBatch: () => void
}) {
  const { t } = useI18n()
  const { entry, x, y } = menu
  const previewable = canPreview(entry)
  const menuElement = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = menuElement.current
    if (!element) return
    const bounds = element.getBoundingClientRect()
    element.style.left = Math.max(0, Math.min(x, window.innerWidth - bounds.width)) + 'px'
    element.style.top = Math.max(0, Math.min(y, window.innerHeight - bounds.height)) + 'px'
  }, [entry, menu.batch, t, x, y])
  const run = (callback: () => void) => { close(); callback() }
  return <div ref={menuElement} className="context-menu" style={{ left: x, top: y }} onMouseDown={event => event.stopPropagation()}>
    {menu.batch ? <>
      <Button variant="vault" onClick={() => run(moveBatch)}>{t("批量移动…")}</Button>
      <Button variant="vault" className="context-danger" onClick={() => run(removeBatch)}>{t("批量删除…")}</Button>
    </> : <>
    {entry.is_dir
      ? <Button variant="vault" onClick={() => run(() => navigate(entry.id))}>{t("打开文件夹")}</Button>
      : previewable ? <Button variant="vault" onClick={() => run(() => openPreview(entry))}>{t("预览")}</Button> : null}
    <Button variant="vault" onClick={() => run(() => showInfo(entry))}>{t("文件信息")}</Button>
    <Button variant="vault" onClick={() => run(() => rename(entry))}>{t("重命名")}</Button>
    <Button variant="vault" onClick={() => run(() => move(entry))}>{t("移动到…")}</Button>
    {!entry.is_dir && <Button variant="vault" onClick={() => run(() => restore(entry))}>{t("恢复到明文位置")}</Button>}
    <Button variant="vault" className="context-danger" onClick={() => run(() => remove(entry))}>{t("删除")}</Button>
    </>}
  </div>
}
