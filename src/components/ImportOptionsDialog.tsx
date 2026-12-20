import { Copy, FolderLock, Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'

export function ImportOptionsDialog({ count, target, onClose, onConfirm }: {
  count: number
  target: string
  onClose: () => void
  onConfirm: (moveOriginals: boolean) => Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pending = useRef(false)
  const title = useId()
  const [move, setMove] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await onConfirm(move)
      onClose()
    } catch (cause) {
      setError(typeof cause === 'string' ? cause : '无法确认操作结果，请检查原件和仓库后再重试。')
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return <dialog ref={dialog} className="recovery-key-dialog import-options-dialog" aria-labelledby={title}
    onCancel={event => { event.preventDefault(); if (!pending.current) onClose() }}>
    <form onSubmit={submit}>
      <header className="recovery-key-header">
        <FolderLock size={19} aria-hidden="true" />
        <h2 id={title}>锁入 {count} 项</h2>
      </header>
      <div className="recovery-key-body">
        <p className="import-destination">目标位置：<strong title={target}>{target}</strong></p>
        <fieldset className="import-options" disabled={busy}>
          <legend>如何处理原件？</legend>
          <label>
            <Input className="import-option-radio" type="radio" name="originals" value="keep" checked={!move} onChange={() => setMove(false)} />
            <Copy size={17} aria-hidden="true" />
            <span><strong>保留原件</strong><small>只在保险箱内创建加密副本。</small></span>
          </label>
          <label>
            <Input className="import-option-radio" type="radio" name="originals" value="trash" checked={move} onChange={() => setMove(true)} />
            <Trash2 size={17} aria-hidden="true" />
            <span><strong>锁入成功后移到废纸篓</strong><small>校验加密副本并保存索引后才会移动，不会永久删除。</small></span>
          </label>
        </fieldset>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <footer className="recovery-key-footer">
        <Button variant="vault" disabled={busy} onClick={onClose}>取消</Button>
        <Button variant="vault" type="submit" className="primary" disabled={busy}>{busy ? '正在锁入并校验…' : move ? '锁入并移走原件' : '锁入并保留原件'}</Button>
      </footer>
    </form>
  </dialog>
}
