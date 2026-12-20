import { useI18n } from '../../lib/i18n'
import { canPreview } from '../../lib/preview-formats'
import type { FormEvent } from 'react'
import type { FileMenu } from '../../hooks/useVaultWorkspace'
import type { Entry, FolderId } from '../../lib/vault-api'
import { Button } from '../ui/button'
import { Input } from '../ui/input'

export function FolderDialog({ close, create }: { close: () => void; create: (name: string) => Promise<unknown> }) {
  const { t } = useI18n()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '').trim()
    if (name && await create(name)) close()
  }

  return <div className="overlay"><section className="card modal">
    <form onSubmit={submit}>
      <h2>{t("新建文件夹")}</h2><p>{t("为当前目录添加一个新的文件夹。")}</p>
      <label>{t("文件夹名称")}<Input name="name" id="folder-name" autoFocus placeholder={t("例如：工作资料")} required /></label>
      <div className="actions"><Button variant="vault" onClick={close}>{t("取消")}</Button><Button variant="vault" type="submit" className="primary">{t("创建")}</Button></div>
    </form>
  </section></div>
}

export function VaultContextMenu({ menu, close, openPreview, showInfo, navigate, move, restore, remove }: {
  menu: FileMenu
  close: () => void
  openPreview: (entry: Entry) => void
  showInfo: (entry: Entry) => void
  navigate: (id: FolderId) => void
  move: (entry: Entry) => void
  restore: (entry: Entry) => void
  remove: (entry: Entry) => void
}) {
  const { t } = useI18n()
  const { entry, x, y } = menu
  const previewable = canPreview(entry)
  const left = Math.max(0, Math.min(x, window.innerWidth - 190))
  const top = Math.max(0, Math.min(y, window.innerHeight - (previewable ? 196 : 160)))
  const run = (callback: () => void) => { close(); callback() }
  return <div className="context-menu" style={{ left, top }} onMouseDown={event => event.stopPropagation()}>
    {entry.is_dir
      ? <Button variant="vault" onClick={() => run(() => navigate(entry.id))}>{t("打开文件夹")}</Button>
      : previewable ? <Button variant="vault" onClick={() => run(() => openPreview(entry))}>{t("预览")}</Button> : null}
    <Button variant="vault" onClick={() => run(() => showInfo(entry))}>{t("文件信息")}</Button>
    <Button variant="vault" onClick={() => run(() => move(entry))}>{t("移动到…")}</Button>
    {!entry.is_dir && <Button variant="vault" onClick={() => run(() => restore(entry))}>{t("恢复到明文位置")}</Button>}
    <Button variant="vault" className="context-danger" onClick={() => run(() => remove(entry))}>{t("删除")}</Button>
  </div>
}
