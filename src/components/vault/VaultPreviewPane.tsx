import { LoadingStatus } from '../ui/loading'
import { useI18n } from '../../lib/i18n'
import { useEffect, useState } from 'react'
import { FileText, Folder, FolderLock, FolderOutput, Info, LockKeyhole, X } from 'lucide-react'
import type { PreviewState } from '../../hooks/useVaultWorkspace'
import { previewKind } from '../../lib/preview-formats'
import { formatFileSize } from '../../lib/format-file-size'
import { vaultApi } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { VideoControls } from '../VideoControls'
import { PdfPreview } from './PdfPreview'
import { EntryThumbnail } from './EntryThumbnail'

function VideoPlayer({ id }: { id: string }) {
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  const [url, setUrl] = useState('')
  useEffect(() => {
    let closed = false
    let activeUrl = ''
    const release = (value: string) => void vaultApi.closeVideo(value).catch(() => {})
    vaultApi.openVideo(id).then(value => {
      if (closed) { release(value); return }
      activeUrl = value
      setUrl(value)
    }).catch(() => { if (!closed) setFailed(true) })
    return () => { closed = true; if (activeUrl) release(activeUrl) }
  }, [id])
  return url ? <VideoControls key={url} src={url} />
    : failed ? <small className="video-state" role="alert">{t("视频服务启动失败")}</small>
    : <LoadingStatus className="video-state">{t("读取视频信息…")}</LoadingStatus>
}

function ImagePreview({ src, name }: { src: string; name: string }) {
  const { t } = useI18n()
  const [failed, setFailed] = useState(false)
  return failed ? <div className="image-fallback">{t("当前系统无法预览此图片。文件仍保持加密存储。")}</div>
    : <img src={src} alt={name} onError={() => setFailed(true)} />
}

export function VaultPreviewPane({ entry, preview, close, infoError, openInfo, openPreview, openFolder, restore, remove, privateView, busy, changePrivacy }: {
  entry: Entry
  preview: PreviewState
  close: () => void
  infoError?: string
  openInfo: () => void
  openPreview: () => void
  openFolder: () => void
  restore: () => void
  remove: () => void
  privateView: boolean
  busy: boolean
  changePrivacy: () => void
}) {
  const { t, message, locale } = useI18n()
  const isInfo = preview.kind === 'info'
  const capability = previewKind(entry)
  const unavailableReason = capability === 'unsupported'
    ? t("此文件类型不支持预览，可以恢复到明文位置后打开。")
    : capability === 'tooLarge' ? t("文件超过内存预览的大小上限，可以恢复到明文位置后打开。") : ''
  return <section className="card viewer vault-work-pane" aria-label={isInfo ? t("文件信息") : t("内存预览")}
    onKeyDown={event => {
      // Modal previews use the native dialog cancel event. Closing on keydown
      // would also send this Escape to the grid and clear its selection.
      if (event.key === 'Escape' && !event.currentTarget.closest('dialog') && !document.fullscreenElement &&
        !(event.target instanceof Element && event.target.closest('.vault-video-expanded'))) close()
    }}>
    <div className="viewerHead">
      <div className="viewer-title"><b>{isInfo ? t("文件信息") : t("内存预览")}</b><small title={entry.name}>{entry.name}</small></div>
      <div className="viewer-actions">
        {!isInfo && <Button variant="vault" title={t("文件信息")} aria-label={t("文件信息")} onClick={openInfo}><Info size={16} /></Button>}
        <Button variant="vault" title={t("关闭面板")} aria-label={t("关闭面板")} onClick={close}><X size={17} /></Button>
      </div>
    </div>
    <div className="viewerBody">
      {preview.kind === 'info' ? <div className="entry-info">
        <div className="entry-summary">
          <EntryThumbnail key={entry.id} entry={entry}
            fallback={<div className="entry-icon">{entry.is_dir ? <Folder size={26} /> : <LockKeyhole size={24} />}</div>} />
          <h3>{entry.name}</h3>
        </div>
        <dl>
          <dt>{t("类型")}</dt><dd>{entry.is_dir ? t("文件夹") : entry.name.split('.').pop() || t("文件")}</dd>
          {!entry.is_dir && <><dt>{t("大小")}</dt><dd>{formatFileSize(entry.size)}</dd></>}
          <dt>{t("添加时间")}</dt><dd>{entry.created_at ? new Date(entry.created_at).toLocaleString(locale) : '—'}</dd>
          <dt>{t("状态")}</dt><dd>{t("已加密，安全存储")}</dd>
        </dl>
        {unavailableReason && <p className="entry-preview-hint">{unavailableReason}</p>}
        {infoError && <p className="compact-dialog-error" role="alert">{infoError}</p>}
        <div className="entry-actions">
          {entry.is_dir ? <Button variant="vault" onClick={openFolder}>{t("打开文件夹")}</Button>
            : <>
              {!unavailableReason && <Button variant="vault" className="primary" onClick={openPreview}>{t("预览")}</Button>}
              <Button variant="vault" onClick={restore}>{t("恢复到明文位置")}</Button>
            </>}
          <Button variant="vault" className="entry-privacy-action" disabled={busy} onClick={changePrivacy}>
            {privateView ? <FolderOutput size={15} aria-hidden="true" /> : <FolderLock size={15} aria-hidden="true" />}
            {privateView ? t("移回全部文件") : entry.is_dir ? t("移入私密目录") : t("加入私密目录")}
          </Button>
          <Button variant="vault" className="danger" onClick={remove}>{t("删除")}</Button>
        </div>
      </div> : preview.kind === 'loading' ? <div className="preview-message"><LoadingStatus>{t("正在加载预览…")}</LoadingStatus></div>
        : preview.kind === 'text' ? <pre>{preview.content}</pre>
        : preview.kind === 'image' ? <ImagePreview key={preview.id} src={preview.content} name={entry.name} />
        : preview.kind === 'pdf' ? <PdfPreview key={preview.id} id={preview.id} name={entry.name} />
        : preview.kind === 'video' ? <div className="video-notice"><VideoPlayer key={preview.id} id={preview.id} /><small>{t("在内存中分片读取，不生成临时明文文件。")}</small></div>
        : <div className="preview-message" role={preview.kind === 'error' ? 'alert' : 'status'}>
          <FileText size={22} /><p>{preview.kind === 'message' ? message(preview.message)
            : preview.kind === 'error' ? message(preview.content) : t("此文件暂不支持预览。")}</p>
          {preview.kind === 'error' && <Button variant="vault" onClick={openPreview}>{t("重试")}</Button>}
          <Button variant="vault" onClick={openInfo}>{t("查看文件信息")}</Button>
        </div>}
    </div>
  </section>
}
