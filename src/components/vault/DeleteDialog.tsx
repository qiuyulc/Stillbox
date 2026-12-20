import { useI18n } from '../../lib/i18n'
import { Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { errorMessage } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'
import { Button } from '../ui/button'

export function deletionIds(entries: Entry[], entry: Entry) {
  if (!entry.is_dir) return [entry.id]
  const children = new Map<string, string[]>()
  for (const item of entries) {
    if (item.parent) {
      const siblings = children.get(item.parent) ?? []
      siblings.push(item.id)
      children.set(item.parent, siblings)
    }
  }
  const result = new Set<string>()
  const pending = [entry.id]
  while (pending.length) {
    const id = pending.pop()!
    if (result.has(id)) continue
    result.add(id)
    for (const child of children.get(id) ?? []) pending.push(child)
  }
  return [...result]
}

export function DeleteDialog({ entry, count, close, remove }: {
  entry: Entry
  count: number
  close: () => void
  remove: () => Promise<void>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const title = useId()
  const description = useId()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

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

  return <dialog className="recovery-key-dialog delete-dialog" ref={dialog}
    role="alertdialog" aria-labelledby={title} aria-describedby={description}
    onCancel={event => { event.preventDefault(); if (!pending.current) close() }}>
    <header className="recovery-key-header">
      <Trash2 size={19} aria-hidden="true" />
      <h2 id={title}>{entry.is_dir ? t("确认删除文件夹") : t("确认删除文件")}</h2>
    </header>
    <div className="recovery-key-body">
      <p className="delete-entry-name" title={entry.name}>「{entry.name}」</p>
      <p id={description}>{entry.is_dir && count > 1
        ? t("这个文件夹及其中的 {0} 项内容将从保险箱删除，无法在应用内撤销。", count - 1)
        : t("删除后无法在应用内撤销。")}</p>
      {error && <p className="error" role="alert">{message(error)}</p>}
    </div>
    <footer className="recovery-key-footer">
      <Button ref={cancel} variant="vault" disabled={busy} onClick={close}>{t("取消")}</Button>
      <Button variant="vault" className="danger delete-confirm" disabled={busy} onClick={confirm}>
        {busy ? t("正在删除…") : t("确认删除")}
      </Button>
    </footer>
  </dialog>
}
