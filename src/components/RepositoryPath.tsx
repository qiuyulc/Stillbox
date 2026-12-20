import { useI18n } from '../lib/i18n'
import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { copyPlainText } from '../lib/clipboard'
import { Button } from './ui/button'

export function RepositoryPath({ path }: { path: string }) {
  const { t } = useI18n()
  const [status, setStatus] = useState('')
  const timeout = useRef<number | undefined>(undefined)

  useEffect(() => () => clearTimeout(timeout.current), [])

  async function copy() {
    clearTimeout(timeout.current)
    try {
      await copyPlainText(path)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    timeout.current = window.setTimeout(() => setStatus(''), 2200)
  }

  return (
    <>
      <div className="repo-line">
        <span className="repo" title={path}>{path}</span>
        <Button variant="vault" className="repo-copy" aria-label={t("复制仓库路径")} title={t("复制仓库路径")} onClick={copy}>
          {status === 'copied' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </Button>
      </div>
      <span className={status === 'failed' ? 'repo-copy-error' : 'sr-only'} role="status">{status === 'copied' ? t("已复制路径") : status === 'failed' ? t("复制失败，请重试") : ''}</span>
    </>
  )
}
