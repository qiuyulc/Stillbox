import { BookOpen } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useI18n } from '../lib/i18n'
import { Button } from './ui/button'
import { CompactDialog } from './ui/compact-dialog'
import './user-guide.css'

function UserGuideDialog({ close }: { close: () => void }) {
  const { t } = useI18n()
  const [selected, setSelected] = useState(0)
  const closeButton = useRef<HTMLButtonElement>(null)
  const description = useId()
  const chapterHeading = useId()

  const chapters = [
    { title: t("快速入门"), steps: [
      t("选择专用于保险箱的空文件夹，设置至少 10 个字符的登录密码。已有仓库可通过「切换仓库」打开，不必重新创建。"),
      t("按顺序妥善保存创建时显示的 12 个恢复助记词。它们可以重设密码，但不能找回已删除或丢失的仓库。"),
      t("建议先用非敏感的小文件体验锁入、预览、锁定和再次解锁，熟悉流程后再存放重要文件。"),
    ] },
    { title: t("锁入文件与原件"), steps: [
      t("点击「锁入文件」或「锁入文件夹」，也可以将文件拖入列表。确认目标目录；默认使用原名，也可以修改保险箱内名称。"),
      t("默认保留原件，只创建加密副本。若选择锁入成功后移到废纸篓，应用会先验证并保存加密副本，再尝试移动原件，请检查完成提示。"),
      t("原件、废纸篓中的文件以及已导出的明文不受保险箱保护。大文件需要额外存储空间和等待时间。"),
    ] },
    { title: t("浏览与整理"), steps: [
      t("在列表中单击选中文件，双击打开文件夹；点击「预览」查看支持的内容。路径栏可切换列表和照片网格，网格中双击文件打开预览。"),
      t("文件可以通过右键菜单重命名、移动或查看信息。同一目录也可使用「批量处理」选择多个项目。"),
      t("「本目录」搜索当前层，「全目录」按名称搜索当前视图的各级目录；从结果的所在位置可以进入对应文件夹。"),
    ] },
    { title: t("预览、导出与删除"), steps: [
      t("图片、纯文本和 PDF 的内存预览上限为 16 MiB。密码保护的 PDF 需要它自己的密码；视频播放取决于系统解码能力。"),
      t("需要在其他应用中使用文件时，选择「恢复到明文位置」并指定目标位置。导出的副本不再受到保险箱的加密保护。"),
      t("保险箱内删除文件或文件夹是永久操作，不经过废纸篓，无法在应用内撤销。删除前确认已有需要的副本或备份。"),
    ] },
    { title: t("私密目录使用方法"), steps: [
      t("将项目移入私密目录后，它不会出现在普通列表和普通搜索结果里。"),
      t("在「设置 → 进入私密目录」重新输入当前仓库的登录密码。私密目录是额外的访问确认，不是独立密码或第二层加密。"),
      t("退出私密目录可回到普通视图。切换视图不会将文件导出到明文位置。"),
    ] },
    { title: t("备份与密码恢复"), steps: [
      t("在「设置 → 备份保险箱」选择安全的备份位置，建议使用独立存储介质。备份包括整个加密仓库和私密目录。"),
      t("从「切换仓库 → 从备份恢复」选择备份和新的存放位置，再用备份时的密码解锁。恢复不会覆盖已有仓库。"),
      t("忘记密码，可在登录页用「忘记密码」和最近保存的 12 个助记词重设。修改当前仓库密码或重置助记词不会更新旧备份；请保留对应的凭据。"),
    ] },
    { title: t("锁定与应用设置"), steps: [
      t("离开电脑前点击「立即锁定」，也可在应用设置中启用「失焦自动锁定」，选择切换到其他窗口后的等待时间。"),
      t("锁定会关闭工作区和预览；已经确认的传输可以继续，等待锁定页显示任务结果后再解锁或切换仓库。"),
      t("应用设置还提供主题、语言、动画效果和快捷键，可按自己的习惯调整。"),
    ] },
  ]
  const chapter = chapters[selected]
  return <CompactDialog title={t("使用手册")} close={close} className="user-guide-dialog"
    initialFocus={closeButton} description={description}>
    <p className="compact-dialog-note" id={description}>{t("离线使用指南 · 无需连接网络")}</p>
    <div className="user-guide-layout">
      <nav className="user-guide-chapters" aria-label={t("手册目录")}>
        {chapters.map((item, index) =>
          <Button key={index} variant="vault" className="user-guide-choice"
            aria-current={index === selected ? 'true' : undefined}
            onClick={() => setSelected(index)}>
            <span className="user-guide-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span className="user-guide-chapter-name">{item.title}</span>
          </Button>
        )}
      </nav>
      <section className="user-guide-chapter" aria-labelledby={chapterHeading}>
        <h3 id={chapterHeading}>{chapter.title}</h3>
        <ol className="user-guide-steps">
          {chapter.steps.map((step, index) => <li key={index}>{step}</li>)}
        </ol>
      </section>
    </div>
    <footer className="compact-dialog-actions">
      <Button ref={closeButton} variant="vault" onClick={close}>{t("关闭")}</Button>
    </footer>
  </CompactDialog>
}

export function UserGuideButton({ className = '', disabled = false, icon = false }: {
  className?: string
  disabled?: boolean
  icon?: boolean
}) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return <>
    <Button variant="vault" className={className} disabled={disabled} onClick={() => setOpen(true)}>
      {icon && <BookOpen size={14} aria-hidden="true" />}{t("使用手册")}
    </Button>
    {/* Keep the dialog outside the sidebar while retaining the desktop selection rules. */}
    {open && createPortal(<UserGuideDialog close={() => setOpen(false)} />, document.getElementById("root")!)}
  </>
}
