import { useI18n } from '../lib/i18n'
import { KeyRound, TriangleAlert } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui/button'

export function RecoveryKeyDialog({ onClose, onRegenerate }: {
  onClose: () => void
  onRegenerate: () => Promise<string>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [words, setWords] = useState<string[]>([])
  const [error, setError] = useState('')
  const complete = words.length === 12

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  async function regenerate() {
    if (pending.current || complete) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      const phrase = await onRegenerate()
      const next = typeof phrase === 'string' ? phrase.trim().split(/\s+/) : []
      if (next.length !== 12) {
        setError(t("未能显示新助记词。请保持保险箱解锁，再重新生成一次。"))
        return
      }
      setWords(next)
    } catch (error) {
      setError(typeof error === 'string' ? error : t("无法完成重置。请保持保险箱解锁后重试。"))
    } finally {
      pending.current = false
      setBusy(false)
    }
  }

  return (
    <dialog className="recovery-key-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault()
        if (!pending.current && !complete) onClose()
      }}>
      <header className="recovery-key-header">
        <KeyRound size={19} aria-hidden="true" />
        <h2 id={titleId}>{complete ? t("备份新的恢复助记词") : t("重置恢复助记词")}</h2>
      </header>
      <div className="recovery-key-body">
        {complete ? (
          <>
            <p>{t("按顺序抄下这 12 个单词，妥善保管。关闭后，不会再次显示这组助记词。")}</p>
            <ol className="recovery-words" aria-label={t("新的 12 个恢复助记词")}>
              {words.map((word, index) => <li key={index}><span aria-hidden="true">{index + 1}.</span><code>{word}</code></li>)}
            </ol>
            <p className="recovery-key-note">{t("旧助记词已失效。登录密码没有变化。")}</p>
          </>
        ) : (
          <>
            <div className="recovery-key-warning"><TriangleAlert size={18} aria-hidden="true" /><strong>{t("重置成功后，旧助记词将立即作废。")}</strong></div>
            <p>{t("新助记词只显示一次，请准备好抄写。重置不会更改登录密码，也不会重新加密文件。")}</p>
            {error && <p className="recovery-key-error" role="alert">{message(error)}</p>}
          </>
        )}
      </div>
      <footer className="recovery-key-footer">
        {complete ? (
          <Button variant="vault" className="primary" onClick={() => { setWords([]); onClose() }}>{t("我已备份")}</Button>
        ) : (
          <>
            <Button variant="vault" disabled={busy} onClick={onClose}>{t("取消")}</Button>
            <Button variant="vault" className="danger" disabled={busy} onClick={regenerate}>{busy ? t("正在生成…") : t("确认重置")}</Button>
          </>
        )}
      </footer>
    </dialog>
  )
}
