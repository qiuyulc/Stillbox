import { useI18n } from '../lib/i18n'
import { Clock3, FolderOpen, HardDrive, Search, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { Button } from './ui/button'
import type { RecentRepository, RepositoryScan } from '../lib/vault-api'
type Task = 'scan' | 'choose' | 'open' | 'relocate' | 'forget'

export function RepositoryDialog({ current, onClose, listRecent, scan, choose, open, forget }: {
  current: string
  onClose: () => void
  listRecent: () => Promise<RecentRepository[]>
  scan: () => Promise<RepositoryScan | null>
  choose: (relocateFrom?: string) => Promise<boolean>
  forget: (path: string) => Promise<RecentRepository[]>
  open: (path: string) => Promise<boolean>
}) {
  const { t, message } = useI18n()
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useId()
  const task = useRef<Task | null>(null)
  const [busy, setBusy] = useState<Task | null>(null)
  const [recent, setRecent] = useState<RecentRepository[] | null>(null)
  const [result, setResult] = useState<RepositoryScan | null>(null)
  const [error, setError] = useState('')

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

  async function perform(kind: Task, path?: string) {
    if (task.current) return
    task.current = kind
    setBusy(kind)
    setError('')
    try {
      if (kind === 'scan') {
        const found = await scan()
        if (found) setResult(found)
      } else if (kind === 'forget') {
        setRecent(await forget(path!))
      } else if (kind === 'open' ? await open(path!) : await choose(path)) onClose()
    } catch (err) {
      setError(typeof err === 'string' ? err : t("未能完成操作，请检查仓库是否可访问。"))
      if (kind === 'open') {
        const updated = await listRecent().catch(() => null)
        if (updated) setRecent(updated)
      }
    } finally {
      task.current = null
      setBusy(null)
    }
  }

  function row(path: string, available = true) {
    const parts = path.split(/[\\/]/).filter(Boolean)
    const label = parts[parts.length - 1] ?? path
    const active = path === current
    const location = <>
      <HardDrive size={16} aria-hidden="true" />
      <span className="repository-location"><strong>{label}</strong><small>{path}</small></span>
    </>
    return <li key={path}>
      {available ? <Button variant="vault" className="repository-choice" disabled={busy !== null} title={path}
        onClick={() => void perform('open', path)}>
        {location}
        {active && <span className="repository-current">{t("当前仓库")}</span>}
      </Button> : <>
        <div className="repository-choice repository-unavailable" title={path}>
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
    onCancel={event => { event.preventDefault(); if (!task.current) onClose() }}>
    <header className="repository-dialog-header">
      <div><h2 id={title}>{t("切换仓库")}</h2><p>{t("选择仓库后，需要用它自己的密码解锁。")}</p></div>
      <Button variant="vault" className="repository-close" aria-label={t("关闭")} disabled={busy !== null} onClick={onClose}><X size={18} /></Button>
    </header>
    <div className="repository-dialog-body">
      <div className="repository-tools">
        <Button variant="vault" onClick={() => perform('choose')} disabled={busy !== null}>
          <FolderOpen size={16} aria-hidden="true" />{' '}{t("选择目录")}</Button>
        <Button variant="vault" className="repository-find" onClick={() => perform('scan')} disabled={busy !== null}>
          <Search size={16} aria-hidden="true" />{' '}{t("查找已有仓库")}</Button>
      </div>
      {busy && <p className="repository-status" role="status">
        {busy === 'scan' ? t("选择目录后，将只在该目录内查找…") : busy === 'open' ? t("正在切换仓库…") : busy === 'forget' ? t("正在移除最近使用记录…") : t("请选择仓库所在目录…")}
      </p>}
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
        {recent?.length ? <ul className="repository-list">{recent.map(item => row(item.path, item.available))}</ul>
          : <p className="repository-empty">{recent ? t("还没有最近使用的仓库。") : t("正在读取…")}</p>}
      </section>
    </div>
  </dialog>
}
