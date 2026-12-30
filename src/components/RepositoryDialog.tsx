import { LoadingStatus } from './ui/loading'
import type { BackendMessage, UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { ArchiveRestore, Clock3, FolderOpen, HardDrive, MoreHorizontal, Search, Trash2, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui/button'
import { errorMessage, vaultApi } from '../lib/vault-api'
import type { RecentRepository, RepositoryScan, TransferUpdate } from '../lib/vault-api'
import { isMac } from '../lib/vault-shortcuts'
import { TransferProgress } from './TransferProgress'
type Task = 'scan' | 'choose' | 'open' | 'relocate' | 'forget' | 'restore' | 'trash'

export function RepositoryDialog({ current, onClose, listRecent, scan, choose, open, forget, restore, trash }: {
  current: string
  onClose: () => void
  listRecent: () => Promise<RecentRepository[]>
  scan: () => Promise<RepositoryScan | null>
  choose: (relocateFrom?: string) => Promise<boolean>
  forget: (path: string) => Promise<RecentRepository[]>
  open: (path: string) => Promise<boolean>
  trash: (path: string) => Promise<{ state: unknown; moved: boolean; warning: BackendMessage | null }>
  restore: (source: string, parent: string, progress: (value: TransferUpdate) => void) => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const menuId = useId()
  const menuElement = useRef<HTMLDivElement>(null)
  const menuTrigger = useRef<HTMLButtonElement | null>(null)
  const task = useRef<Task | null>(null)
  const [busy, setBusy] = useState<Task | null>(null)
  const [progress, setProgress] = useState<TransferUpdate | null>(null)
  const [recent, setRecent] = useState<RecentRepository[] | null>(null)
  const [result, setResult] = useState<RepositoryScan | null>(null)
  const [menu, setMenu] = useState<{ path: string; right: number; edge: number; above: boolean } | null>(null)
  const [confirmation, setConfirmation] = useState<string | null>(null)
  const cancelTrash = useRef<HTMLButtonElement>(null)
  const [error, setError] = useState<UiMessage>(null)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  useEffect(() => {
    let active = true
    listRecent().then(paths => { if (active) setRecent(paths) }).catch(() => {
      if (active) { setRecent([]); setError(t("无法读取最近使用记录，仍可手动选择仓库。")) }
    })
    return () => { active = false }
  }, [listRecent])

  useEffect(() => {
    if (confirmation) cancelTrash.current?.focus()
  }, [confirmation])

  useEffect(() => {
    if (!menu) return
    menuElement.current?.querySelector('button')?.focus({ preventScroll: true })
    // On macOS, a mouse press can shift focus to the dialog before the click.
    // Dismiss on an outside press rather than on the focused action's blur.
    function closeOnOutside(event: PointerEvent) {
      if (!(event.target instanceof Node)) return
      if (!menuElement.current?.contains(event.target) && !menuTrigger.current?.contains(event.target)) setMenu(null)
    }
    const dismissMenu = () => setMenu(null)
    document.addEventListener('pointerdown', closeOnOutside, true)
    document.addEventListener('scroll', dismissMenu, true)
    window.addEventListener('resize', dismissMenu)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside, true)
      document.removeEventListener('scroll', dismissMenu, true)
      window.removeEventListener('resize', dismissMenu)
    }
  }, [menu])

  function toggleMenu(path: string, anchor: HTMLButtonElement) {
    if (menu?.path === path) { setMenu(null); return }
    const bounds = anchor.getBoundingClientRect()
    const above = window.innerHeight - bounds.bottom < 60
    menuTrigger.current = anchor
    setMenu({
      path, above, right: Math.max(8, window.innerWidth - bounds.right),
      edge: above ? window.innerHeight - bounds.top + 5 : bounds.bottom + 5,
    })
  }

  function closeConfirmation() {
    const path = confirmation
    setConfirmation(null)
    // The list is mounted again on the next frame.
    window.requestAnimationFrame(() => {
      const trigger = Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('.repository-more') ?? [])
        .find(element => element.dataset.repository === path)
      trigger?.focus({ preventScroll: true })
    })
  }

  async function perform(kind: Task, path?: string) {
    if (task.current) return
    task.current = kind
    setMenu(null)
    setBusy(kind)
    setError(null)
    try {
      if (kind === 'scan') {
        const found = await scan()
        if (found) setResult(found)
      } else if (kind === 'restore') {
        const source = await vaultApi.pickBackupDirectory(true)
        if (!source) return
        const parent = await vaultApi.pickBackupDirectory(false)
        if (parent && await restore(source, parent, setProgress)) onClose()
      } else if (kind === 'trash' && path) {
        const outcome = await trash(path)
        if (outcome.warning) setError(outcome.warning)
        if (!outcome.moved) return
        setConfirmation(null)
        setMenu(null)
        setResult(previous => previous && { ...previous, repositories: previous.repositories.filter(item => item !== path) })
        if (outcome.state && !outcome.warning) onClose()
        else setRecent(await listRecent())
      } else if (kind === 'forget') {
        setRecent(await forget(path!))
      } else if (kind === 'open' ? await open(path!) : await choose(path)) onClose()
    } catch (err) {
      setError(errorMessage(err, "未能完成操作，请检查仓库是否可访问。"))
      if (kind === 'open') {
        const updated = await listRecent().catch(() => null)
        if (updated) setRecent(updated)
      }
    } finally {
      task.current = null
      setBusy(null)
      setProgress(null)
    }
  }

  function name(path: string) {
    const segments = path.split(/[\\/]/).filter(Boolean)
    return segments[segments.length - 1] ?? path
  }

  function row(path: string, available = true, canManage = false) {
    const label = name(path)
    const active = path === current
    const location = <>
      <HardDrive size={16} aria-hidden="true" />
      <span className="repository-location"><strong>{label}</strong><small>{path}</small></span>
    </>
    return <li key={path}>
      {available ? <>
        <div className="repository-row">
          <Button variant="vault" className="repository-choice" disabled={busy !== null}
            onClick={() => void perform('open', path)}>
            {location}
            {active && <span className="repository-current">{t("当前仓库")}</span>}
          </Button>
          {isMac && canManage && <Button variant="vault" className="repository-more" aria-label={t("管理仓库：{0}", label)}
            data-repository={path} aria-expanded={menu?.path === path} aria-controls={menu?.path === path ? menuId : undefined}
            disabled={busy !== null} onClick={event => toggleMenu(path, event.currentTarget)}>
            <MoreHorizontal size={16} aria-hidden="true" />
          </Button>}
        </div>
      </> : <>
        <div className="repository-choice repository-unavailable">
          {location}<span className="repository-current">{t("暂不可用")}</span>
        </div>
        <div className="repository-row-actions">
          <Button variant="vault" aria-label={t("重新定位：{0}", label)} disabled={busy !== null} onClick={() => void perform('relocate', path)}>{t("重新定位")}</Button>
          <Button variant="vault" aria-label={t("从最近使用移除：{0}", label)} disabled={busy !== null} onClick={() => void perform('forget', path)}>{t("从最近使用移除")}</Button>
        </div>
      </>}
    </li>
  }

  return <dialog ref={dialog} className="repository-dialog" aria-labelledby={title}
    onCancel={event => {
      event.preventDefault()
      if (task.current) return
      if (menu) {
        setMenu(null)
        menuTrigger.current?.focus({ preventScroll: true })
      } else if (confirmation) closeConfirmation()
      else onClose()
    }}>
    <header className="repository-dialog-header">
      <div><h2 id={title}>{t(confirmation ? "将仓库移到废纸篓" : "切换仓库")}</h2><p>{t(confirmation ? "整个仓库及其中的加密文件都会移到废纸篓。备份不会动。" : "选择仓库后，需要用它自己的密码解锁。")}</p></div>
      <Button variant="vault" className="repository-close" aria-label={t("关闭")} disabled={busy !== null} onClick={onClose}><X size={18} /></Button>
    </header>
    <div className="repository-dialog-body">
      {confirmation ? <div className="repository-trash-confirm">
        <div className="repository-trash-target"><strong>{name(confirmation)}</strong><small>{confirmation}</small></div>
        {confirmation === current && <p className="repository-status">{t("这是当前仓库。继续会先关闭它，再返回仓库设置页面。")}</p>}
        {error && <p className="repository-error" role="alert">{message(error)}</p>}
        <div className="repository-trash-buttons">
          <Button ref={cancelTrash} variant="vault" disabled={busy !== null} onClick={closeConfirmation}>{t("取消")}</Button>
          <Button variant="vault" className="repository-trash-action" disabled={busy !== null} loadingLabel={busy === 'trash' && t("正在移到废纸篓…")} onClick={() => void perform('trash', confirmation)}>
            {t("移到废纸篓")}
          </Button>
        </div>
      </div> : <>
      <div className="repository-tools">
        <Button variant="vault" onClick={() => perform('choose')} disabled={busy !== null}>
          <FolderOpen size={16} aria-hidden="true" />{' '}{t("选择目录")}</Button>
        <Button variant="vault" className="repository-find" onClick={() => perform('scan')} disabled={busy !== null}>
          <Search size={16} aria-hidden="true" />{' '}{t("查找已有仓库")}</Button>
        <Button variant="vault" onClick={() => perform('restore')} disabled={busy !== null}>
          <ArchiveRestore size={16} aria-hidden="true" />{' '}{t("从备份恢复")}</Button>
      </div>
      {busy && !(busy === 'restore' && progress) && <LoadingStatus className="repository-status">
        {busy === 'restore' ? t("先选备份，再选新仓库的存放位置；不会覆盖现有仓库。") : busy === 'scan' ? t("选择目录后，将只在该目录内查找…") : busy === 'open' ? t("正在切换仓库…") : busy === 'forget' ? t("正在移除最近使用记录…") : t("请选择仓库所在目录…")}
      </LoadingStatus>}
      {busy === 'restore' && progress && <TransferProgress update={progress} fallback="restoringBackup" />}
      {error && <p className="repository-error" role="alert">{message(error)}</p>}
      {result && <section className="repository-section" aria-label={t("查找结果")}>
        <h3><Search size={15} aria-hidden="true" />{' '}{t("查找结果")}{' '}<span>{result.repositories.length}</span></h3>
        <p title={result.root} className="repository-root">{result.root}</p>
        {result.repositories.length
          ? <ul className="repository-list">{result.repositories.map(path => row(path))}</ul>
          : <p className="repository-empty">{t("本次没有找到完整的 Stillbox 仓库。")}</p>}
        {(result.partial || result.inaccessible > 0) && <p className="repository-status">
          {result.partial && t("已达到查找范围上限，可以选更小的目录继续。")}
          {result.inaccessible > 0 && t("部分目录无法访问，已跳过。")}
        </p>}
      </section>}
      <section className="repository-section" aria-label={t("最近使用")}>
        <h3><Clock3 size={15} aria-hidden="true" />{' '}{t("最近使用")}</h3>
        {recent?.length ? <ul className="repository-list">{recent.map(item => row(item.path, item.available, true))}</ul>
          : <p className="repository-empty">{recent ? t("还没有最近使用的仓库。") : <LoadingStatus>{t("正在读取…")}</LoadingStatus>}</p>}
      </section>
      </>}
    </div>
    {menu && !confirmation && <div id={menuId} ref={menuElement} className="context-menu repository-action-menu"
      style={{ right: menu.right, ...(menu.above ? { bottom: menu.edge } : { top: menu.edge }) }}>
      <Button type="button" variant="ghost" className="context-danger" onClick={() => {
        setError(null)
        setConfirmation(menu.path)
        setMenu(null)
      }}>
        <Trash2 size={15} aria-hidden="true" /><span>{t("将仓库移到废纸篓")}</span>
      </Button>
    </div>}
  </dialog>
}
