import { Check, Copy } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { copyPlainText } from '../lib/clipboard'
import { Button } from './ui/button'

export function RepositoryPath({ path }: { path: string }) {
  const [status, setStatus] = useState('')
  const timeout = useRef<number | undefined>(undefined)

  useEffect(() => () => clearTimeout(timeout.current), [])

  async function copy() {
    clearTimeout(timeout.current)
    try {
      await copyPlainText(path)
      setStatus('已复制路径')
    } catch {
      setStatus('复制失败，请重试')
    }
    timeout.current = window.setTimeout(() => setStatus(''), 2200)
  }

  return (
    <>
      <div className="repo-line">
        <span className="repo" title={path}>{path}</span>
        <Button variant="vault" className="repo-copy" aria-label="复制仓库路径" title="复制仓库路径" onClick={copy}>
          {status === '已复制路径' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </Button>
      </div>
      <span className={status.startsWith('复制失败') ? 'repo-copy-error' : 'sr-only'} role="status">{status}</span>
    </>
  )
}
