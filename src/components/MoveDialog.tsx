import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { Check, ChevronRight, Folder, FolderInput, FolderOpen, FolderPlus, HardDrive } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { VaultSettingsDialog } from './vault/VaultSettingsDialog'

type Entry = { id: string; parent?: string | null; name: string; is_dir: boolean }
type Props = {
  rootLabel?: string
  entries: Entry[]
  items: Entry[]
  sourceParent: string | null
  error?: UiMessage
  onClose: () => void
  onCreateFolder: (name: string, parent: string | null) => Promise<Entry[] | null>
  onMove: (target: string | null) => Promise<unknown>
}

const ROOT = ''

export function MoveDialog({ entries, items, sourceParent: source, error, onClose, onMove, onCreateFolder, rootLabel: suppliedRootLabel }: Props) {
  const { t, message, locale } = useI18n()
  const rootLabel = suppliedRootLabel ?? t("保险箱")
  const tree = useRef<HTMLUListElement>(null)
  const cancelButton = useRef<HTMLButtonElement>(null)
  const selectionId = useId()
  const newFolderButton = useRef<HTMLButtonElement>(null)
  const newFolderNameId = useId()
  const newFolderErrorId = useId()
  const revealCreated = useRef(false)
  const submitting = useRef(false)
  const sourceParent = source ?? ROOT
  const movingFolders = new Set(items.filter(item => item.is_dir).map(item => item.id))
  const itemLabel = items.length === 1 ? items[0].name : t("已选 {0} 项", items.length)

  const { byId, byParent } = useMemo(() => {
    const collator = new Intl.Collator(locale, { numeric: true })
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
  }, [entries, locale])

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
  const [pending, setPending] = useState<'move' | 'create' | null>(null)
  const [attempted, setAttempted] = useState<'move' | 'create' | null>(null)
  const [creatingUnder, setCreatingUnder] = useState<string | null>(null)
  const [folderName, setFolderName] = useState('')
  const [localError, setLocalError] = useState('')
  const treeLocked = pending !== null || creatingUnder !== null
  const isInsideMovingFolder = (id: string) => lineage(id).some(folder => movingFolders.has(folder.id))
  const canMove = items.length > 0 && !treeLocked && target !== null && target !== sourceParent &&
    (target === ROOT || byId.has(target)) && !isInsideMovingFolder(target)

  useEffect(() => {
    if (!revealCreated.current || !target || !byId.has(target)) return
    revealCreated.current = false
    const selected = tree.current?.querySelector<HTMLButtonElement>('.move-tree-option[aria-pressed=true]')
    selected?.focus({ preventScroll: true })
    selected?.scrollIntoView({ block: 'nearest' })
  }, [byId, target])

  function toggle(id: string) {
    setExpanded(previous => {
      const next = new Set(previous)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function choose(id: string) {
    setAttempted(null)
    setTarget(id)
  }

  function renderFolder(id: string, name: string, ancestors: string[] = []) {
    const blocked = movingFolders.has(id)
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
              aria-label={isOpen ? t("收起 {0}", name) : t("展开 {0}", name)} disabled={treeLocked} onClick={() => toggle(id)}>
              <ChevronRight size={14} />
            </Button>
          ) : <span className="move-tree-spacer" aria-hidden="true" />}
          <Button variant="ghost" type="button" className="move-tree-option" aria-pressed={isSelected} disabled={blocked || treeLocked} onClick={() => choose(id)}>
            <Icon size={16} className="move-tree-icon" aria-hidden="true" />
            <span className="move-tree-name" title={name}>{name}</span>
            {current && <span className="move-tree-label">{t("当前所在")}</span>}
            {blocked && <span className="move-tree-label">{t("正在移动")}</span>}
            {isSelected && <Check size={15} className="move-tree-check" aria-hidden="true" />}
          </Button>
        </div>
        {isOpen && <ul className="move-tree-children">
          {children.map(child => renderFolder(child.id, child.name, [...ancestors, id]))}
        </ul>}
      </li>
    )
  }

  const pathFor = (id: string) => [rootLabel, ...lineage(id).map(folder => folder.name)].join(' / ')
  const targetPath = target === null ? '' : pathFor(target)

  function beginCreate() {
    const parent = target ?? sourceParent
    if ((parent !== ROOT && !byId.has(parent)) ||
        isInsideMovingFolder(parent)) return
    setAttempted(null)
    setLocalError('')
    setFolderName('')
    setCreatingUnder(parent)
  }

  function cancelCreate() {
    setCreatingUnder(null)
    setAttempted(null)
    setLocalError('')
    requestAnimationFrame(() => newFolderButton.current?.focus())
  }

  async function createFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = folderName.trim()
    if (!name || creatingUnder === null || submitting.current) return
    const parent = creatingUnder
    const ancestors = lineage(parent).map(folder => folder.id)
    submitting.current = true
    setPending('create')
    setAttempted('create')
    setLocalError('')
    try {
      const next = await onCreateFolder(name, parent || null)
      if (!next) return
      const created = next.find(folder => folder.is_dir && (folder.parent ?? ROOT) === parent &&
        folder.name === name && !byId.has(folder.id))
      if (!created) {
        setLocalError(t("未能选中新文件夹，请取消新建后在列表中选择。"))
        return
      }
      setExpanded(previous => new Set([...previous, ROOT, ...ancestors]))
      revealCreated.current = true
      setTarget(created.id)
      setCreatingUnder(null)
      setAttempted(null)
    } finally {
      submitting.current = false
      setPending(null)
    }
  }

  async function submit() {
    if (!canMove || target === null || submitting.current) return
    submitting.current = true
    setPending('move')
    setAttempted('move')
    try {
      const result = await onMove(target || null)
      if (result) onClose()
    } finally {
      submitting.current = false
      setPending(null)
    }
  }

  const createError = !pending && attempted === 'create' ? localError || error : ''

  return (
    <VaultSettingsDialog className="move-destination-dialog" title={t("移动到")} icon={<FolderInput size={17} />}
      description={selectionId} initialFocus={cancelButton} busy={pending !== null}
      close={() => {
        if (submitting.current) return
        if (creatingUnder !== null) cancelCreate()
        else onClose()
      }}>
      <p id={selectionId} className="vault-dialog-note move-destination-subtitle" title={itemLabel}>{itemLabel}</p>
      <div className="move-destination-body">
        <div className="move-destination-toolbar">
          <h3>{t("选择目标文件夹")}</h3>
          <Button ref={newFolderButton} variant="vault" type="button" className="move-new-folder" disabled={treeLocked} onClick={beginCreate}>
            <FolderPlus size={15} aria-hidden="true" />
            <span>{t("新建文件夹")}</span>
          </Button>
        </div>
        <ul ref={tree} className="move-tree" aria-label={t("{0}目录", rootLabel)}>{renderFolder(ROOT, t("{0}根目录", rootLabel))}</ul>
        <div className="move-destination-path" aria-live="polite">
          <span>{t("目标位置")}</span>
          {targetPath ? <strong title={targetPath}>{targetPath}</strong> : <small>{t("尚未选择")}</small>}
        </div>
        {creatingUnder !== null && <form className="move-create-folder" onSubmit={createFolder}>
          <p>{t("新建位置：")}<strong>{pathFor(creatingUnder)}</strong></p>
          <label htmlFor={newFolderNameId}>{t("文件夹名称")}</label>
          <div className="move-create-controls">
            <Input id={newFolderNameId} autoFocus placeholder={t("例如：工作资料")} value={folderName} required
              disabled={pending !== null} aria-invalid={Boolean(createError)}
              aria-describedby={createError ? newFolderErrorId : undefined}
              onChange={event => { setFolderName(event.target.value); setAttempted(null) }} />
            <Button variant="ghost" type="button" disabled={pending !== null} onClick={cancelCreate}>{t("取消新建")}</Button>
            <Button variant="vault" type="submit" disabled={pending !== null || !folderName.trim()} loadingLabel={pending === 'create' && t("正在创建…")}>
              {t("创建")}
            </Button>
          </div>
          {createError && <p className="move-destination-error" id={newFolderErrorId} role="alert">{message(createError)}</p>}
        </form>}
        {attempted === 'move' && !pending && error && <p className="move-destination-error" role="alert">{message(error)}</p>}
      </div>
      <footer className="compact-dialog-actions move-destination-footer">
        <Button ref={cancelButton} variant="vault" type="button" disabled={pending !== null} onClick={onClose}>{t("取消")}</Button>
        <Button variant="vault" type="button" className="primary" disabled={!canMove} loadingLabel={pending === 'move' && t("正在移动…")} onClick={submit}>{t("移动到这里")}</Button>
      </footer>
    </VaultSettingsDialog>
  )
}
