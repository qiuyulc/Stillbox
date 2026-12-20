import { Check, ChevronRight, Folder, FolderInput, FolderOpen, HardDrive, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Button } from './ui/button'

type Entry = { id: string; parent?: string | null; name: string; is_dir: boolean }
type Props = {
  entries: Entry[]
  entry: Entry
  error?: string
  onClose: () => void
  onMove: (id: string, target: string | null) => Promise<unknown>
}

const ROOT = ''
const collator = new Intl.Collator('zh-CN', { numeric: true })

export function MoveDialog({ entries, entry, error, onClose, onMove }: Props) {
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const sourceParent = entry.parent ?? ROOT

  const { byId, byParent } = useMemo(() => {
    const folders = entries.filter(item => item.is_dir)
    const byId = new Map(folders.map(item => [item.id, item]))
    const byParent = new Map<string, Entry[]>()
    for (const folder of folders) {
      const parent = folder.parent ?? ROOT
      const siblings = byParent.get(parent) ?? []
      siblings.push(folder)
      byParent.set(parent, siblings)
    }
    for (const siblings of byParent.values()) siblings.sort((a, b) => collator.compare(a.name, b.name))
    return { byId, byParent }
  }, [entries])

  const lineage = (id: string) => {
    const parents = []
    const seen = new Set<string>()
    for (let current = byId.get(id); current && !seen.has(current.id); current = byId.get(current.parent ?? ROOT)) {
      parents.unshift(current)
      seen.add(current.id)
    }
    return parents
  }
  const [expanded, setExpanded] = useState(() => new Set([ROOT, ...lineage(sourceParent).map(folder => folder.id)]))
  const [target, setTarget] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [attempted, setAttempted] = useState(false)

  useEffect(() => {
    const element = dialog.current
    element?.showModal()
    return () => element?.close()
  }, [])

  function toggle(id: string) {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function choose(id: string) {
    setAttempted(false)
    setTarget(id)
  }

  function renderFolder(id: string, name: string, ancestors: string[] = []) {
    const blocked = entry.is_dir && id === entry.id
    const current = id === sourceParent
    const children = blocked ? [] : (byParent.get(id) ?? []).filter(child => !ancestors.includes(child.id) && child.id !== id)
    const hasChildren = children.length > 0
    const isOpen = hasChildren && expanded.has(id)
    const isSelected = id === target
    const Icon = id === ROOT ? HardDrive : isOpen ? FolderOpen : Folder
    return (
      <li key={id}>
        <div className={'move-tree-row' + (isSelected ? ' is-selected' : '')}>
          {hasChildren ? (
            <Button variant="ghost" type="button" className="move-tree-expander" aria-expanded={isOpen}
              aria-label={(isOpen ? '收起 ' : '展开 ') + name} onClick={() => toggle(id)}>
              <ChevronRight size={14} />
            </Button>
          ) : <span className="move-tree-spacer" aria-hidden="true" />}
          <Button variant="ghost" type="button" className="move-tree-option" aria-pressed={isSelected} disabled={blocked || current || saving} onClick={() => choose(id)}>
            <Icon size={16} className="move-tree-icon" aria-hidden="true" />
            <span className="move-tree-name" title={name}>{name}</span>
            {current && <span className="move-tree-label">当前所在</span>}
            {blocked && <span className="move-tree-label">正在移动</span>}
            {isSelected && <Check size={15} className="move-tree-check" aria-hidden="true" />}
          </Button>
        </div>
        {isOpen && <ul className="move-tree-children">
          {children.map(child => renderFolder(child.id, child.name, [...ancestors, id]))}
        </ul>}
      </li>
    )
  }

  async function submit() {
    if (target === null || saving || target === sourceParent || target === entry.id) return
    setSaving(true)
    setAttempted(true)
    try {
      const result = await onMove(entry.id, target || null)
      if (result) onClose()
    } finally {
      setSaving(false)
    }
  }

  const hasDestination = sourceParent !== ROOT || [...byId.keys()].some(id =>
    !entry.is_dir || !lineage(id).some(folder => folder.id === entry.id))
  const targetPath = target === null ? '' : ['保险箱', ...lineage(target).map(folder => folder.name)].join(' / ')

  return (
    <dialog ref={dialog} className="move-destination-dialog" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); if (!saving) onClose() }}>
      <header className="move-destination-header">
        <span className="move-destination-icon"><FolderInput size={20} aria-hidden="true" /></span>
        <div className="move-destination-heading">
          <h2 id={titleId}>移动到</h2>
          <p title={entry.name}>{entry.name}</p>
        </div>
        <Button variant="ghost" type="button" className="move-close-button" aria-label="关闭" disabled={saving} onClick={onClose}><X size={17} /></Button>
      </header>
      <div className="move-destination-body">
        <h3>选择目标文件夹</h3>
        <ul className="move-tree" aria-label="保险箱目录">{renderFolder(ROOT, '保险箱根目录')}</ul>
        <div className="move-destination-path" aria-live="polite">
          <span>目标位置</span>
          {targetPath ? <strong title={targetPath}>{targetPath}</strong> : <small>{hasDestination ? '尚未选择' : '没有其他可移动到的文件夹'}</small>}
        </div>
        {attempted && !saving && error && <p className="move-destination-error" role="alert">{error}</p>}
      </div>
      <footer className="move-destination-footer">
        <Button variant="ghost" type="button" disabled={saving} onClick={onClose}>取消</Button>
        <Button type="button" className="primary" disabled={target === null || saving} onClick={submit}>{saving ? '正在移动…' : '移动到这里'}</Button>
      </footer>
    </dialog>
  )
}
