import { useId, useRef, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { formatFileSize } from '../lib/format-file-size'
import { vaultApi } from '../lib/vault-api'
import { Button } from './ui/button'
import type { TransferUpdate } from '../lib/vault-api'
import { CompactDialog } from './ui/compact-dialog'

const phases = {
  preparingImport: '正在准备锁入…',
  encrypting: '正在创建加密副本…',
  verifyingImport: '正在校验加密副本…',
  finishingImport: '正在保存仓库索引…',
  trashingOriginals: '副本已保存，正在处理原件…',
  preparingRestore: '正在准备恢复文件…',
  restoringFile: '正在校验并恢复文件…',
  finishingRestore: '正在保存恢复结果…',
  copyingBackup: '正在复制加密仓库…',
  verifyingBackup: '正在校验备份文件…',
  finishingBackup: '正在保存加密仓库…',
  restoringBackup: '正在从备份复制加密仓库…',
} as const

export function CancelTransfer({ id }: { id: string }) {
  const { t } = useI18n()
  const pending = useRef(false)
  const [status, setStatus] = useState<'ready' | 'pending' | 'finishing' | 'failed'>('ready')

  async function cancel() {
    if (pending.current) return
    pending.current = true
    setStatus('pending')
    try {
      // Only the original transfer response confirms rollback or publication.
      if (!await vaultApi.cancelTransfer(id)) setStatus('finishing')
    } catch {
      pending.current = false
      setStatus('failed')
    }
  }

  return <>
    {status === 'failed' && <p role="alert" className="compact-dialog-error">{t("未能确认取消请求，请重试或等待传输结果。")}</p>}
    <Button variant="vault" onClick={cancel} disabled={status === 'finishing'}
      loadingLabel={status === 'pending' && t("正在取消…")}>{t("取消传输")}</Button>
  </>
}

export function TransferProgress({ update, fallback, note }: {
  update: TransferUpdate | null
  fallback: keyof typeof phases
  note?: string
}) {
  const { t } = useI18n()
  const label = useId()
  const phase = t(phases[update?.phase ?? fallback])
  const total = update?.total ?? 0
  const completed = Math.min(update?.completed ?? 0, total)
  return <div className="transfer-progress">
    <div className="transfer-progress-heading">
      <span id={label} role="status">{phase}</span>
      {total > 0 && <small>{formatFileSize(completed)} / {formatFileSize(total)} · {Math.floor(100 * completed / total)}%</small>}
    </div>
    {update?.name && <p className="transfer-filename" title={update.name}>{update.name}</p>}
    <progress aria-labelledby={label} max={total || 1} value={total > 0 ? completed : undefined} />
    {note && <p className="transfer-note">{note}</p>}
  </div>
}

export function TransferDialog({ update, backup }: { update: TransferUpdate | null; backup: boolean }) {
  const { t } = useI18n()
  return <CompactDialog className="transfer-dialog" title={t(backup ? '备份保险箱' : '恢复到明文位置')} close={() => {}} busy>
    <TransferProgress update={update} fallback={backup ? 'copyingBackup' : 'preparingRestore'}
      note={t(backup ? '备份保持加密，不改变原仓库。' : '仓库里的加密原件不会改变。')} />
    {!backup && update?.cancelId && <footer className="compact-dialog-actions">
      <CancelTransfer key={update.cancelId} id={update.cancelId} />
    </footer>}
  </CompactDialog>
}
