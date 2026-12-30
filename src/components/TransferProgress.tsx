import { useEffect, useId, useRef } from 'react'
import { Archive } from 'lucide-react'
import { useI18n } from '../lib/i18n'
import { formatFileSize } from '../lib/format-file-size'
import type { TransferUpdate } from '../lib/vault-api'
import { VaultSettingsDialog } from './vault/VaultSettingsDialog'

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
  if (backup) return <VaultSettingsDialog title={t('备份保险箱')} icon={<Archive size={17} />} close={() => {}} busy>
    <TransferProgress update={update} fallback="copyingBackup" note={t('备份保持加密，不改变原仓库。')} />
  </VaultSettingsDialog>
  return <RestoreProgressDialog update={update} />
}

function RestoreProgressDialog({ update }: { update: TransferUpdate | null }) {
  const { t } = useI18n()
  const modal = useRef<HTMLDialogElement>(null)
  const title = useId()
  useEffect(() => {
    const element = modal.current
    element?.showModal()
    return () => element?.close()
  }, [])
  return <dialog ref={modal} className="recovery-key-dialog transfer-dialog" aria-labelledby={title} onCancel={event => event.preventDefault()}>
    <header className="recovery-key-header"><h2 id={title}>{t('恢复到明文位置')}</h2></header>
    <div className="recovery-key-body">
      <TransferProgress update={update} fallback="preparingRestore" note={t('仓库里的加密原件不会改变。')} />
    </div>
  </dialog>
}
