import { useEffect, useState } from 'react'
import { FileText, Folder, FolderLock, FolderOutput, Info, LockKeyhole, X } from 'lucide-react'
import type { PreviewState } from '../../hooks/useVaultWorkspace'
import { formatFileSize } from '../../lib/format-file-size'
import { vaultApi } from '../../lib/vault-api'
import type { Entry } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { VideoControls } from '../VideoControls'

function VideoPlayer({ id }: { id: string }) {
  const [state, setState] = useState('读取视频信息…')
  const [url, setUrl] = useState('')
  useEffect(() => {
    let closed = false
    let activeUrl = ''
    const release = (value: string) => void vaultApi.closeVideo(value).catch(() => {})
    vaultApi.openVideo(id).then(value => {
      if (closed) { release(value); return }
      activeUrl = value
      setUrl(value)
    }).catch(() => { if (!closed) setState('视频服务启动失败') })
    return () => { closed = true; if (activeUrl) release(activeUrl) }
  }, [id])
  return url ? <VideoControls key={url} src={url} /> : <small className="video-state" role="status">{state}</small>
}

function ImagePreview({ src, name }: { src: string; name: string }) {
  const [failed, setFailed] = useState(false)
  return failed ? <div className="image-fallback">当前系统无法预览此图片。文件仍保持加密存储。</div>
    : <img src={src} alt={name} onError={() => setFailed(true)} />
}

export function VaultPreviewPane({ entry, preview, close, openInfo, openPreview, openFolder, restore, remove, privateView, busy, changePrivacy }: {
  entry: Entry
  preview: PreviewState
  close: () => void
  openInfo: () => void
  openPreview: () => void
  openFolder: () => void
  restore: () => void
  remove: () => void
  privateView: boolean
  busy: boolean
  changePrivacy: () => void
}) {
  const isInfo = preview.kind === 'info'
  return <section className="card viewer vault-work-pane" aria-label={isInfo ? '文件信息' : '内存预览'}
    onKeyDown={event => {
      if (event.key === 'Escape' && !document.fullscreenElement &&
        !(event.target instanceof Element && event.target.closest('.vault-video-expanded'))) close()
    }}>
    <div className="viewerHead">
      <div className="viewer-title"><b>{isInfo ? '文件信息' : '内存预览'}</b><small title={entry.name}>{entry.name}</small></div>
      <div className="viewer-actions">
        {!isInfo && <Button variant="vault" title="文件信息" aria-label="文件信息" onClick={openInfo}><Info size={16} /></Button>}
        <Button variant="vault" title="关闭面板" aria-label="关闭面板" onClick={close}><X size={17} /></Button>
      </div>
    </div>
    <div className="viewerBody">
      {preview.kind === 'info' ? <div className="entry-info">
        <div className="entry-icon">{entry.is_dir ? <Folder size={26} /> : <LockKeyhole size={24} />}</div>
        <h3>{entry.name}</h3>
        <dl>
          <dt>类型</dt><dd>{entry.is_dir ? '文件夹' : entry.name.split('.').pop() || '文件'}</dd>
          <dt>大小</dt><dd>{entry.is_dir ? '—' : formatFileSize(entry.size)}</dd>
          <dt>创建时间</dt><dd>{entry.created_at ? new Date(entry.created_at).toLocaleString() : '—'}</dd>
          <dt>状态</dt><dd>已加密，安全存储</dd>
        </dl>
        <div className="entry-actions">
          {entry.is_dir ? <Button variant="vault" onClick={openFolder}>打开文件夹</Button>
            : <>
              <Button variant="vault" className="primary" onClick={openPreview}>预览</Button>
              <Button variant="vault" onClick={restore}>恢复到明文位置</Button>
              <Button variant="vault" className="entry-privacy-action" disabled={busy} onClick={changePrivacy}>
                {privateView ? <FolderOutput size={15} aria-hidden="true" /> : <FolderLock size={15} aria-hidden="true" />}
                {privateView ? '移回全部文件' : '加入私密目录'}
              </Button>
            </>}
          <Button variant="vault" className="danger" onClick={remove}>删除</Button>
        </div>
      </div> : preview.kind === 'loading' ? <div className="preview-message" role="status">正在加载预览…</div>
        : preview.kind === 'text' ? <pre>{preview.content}</pre>
        : preview.kind === 'image' ? <ImagePreview key={preview.id} src={preview.content} name={entry.name} />
        : preview.kind === 'video' ? <div className="video-notice"><VideoPlayer key={preview.id} id={preview.id} /><small>在内存中分片读取，不生成临时明文文件。</small></div>
        : <div className="preview-message" role={preview.kind === 'error' ? 'alert' : 'status'}>
          <FileText size={22} /><p>{'content' in preview && preview.content || '此文件暂不支持预览。'}</p>
          <Button variant="vault" onClick={openInfo}>查看文件信息</Button>
        </div>}
    </div>
  </section>
}
