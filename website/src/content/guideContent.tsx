import { release } from '../release'

export function guideSteps(zh: boolean) {
  const t = (cn: string, en: string) => zh ? cn : en
  return [
    {
      id: 'install', label: t('安装', 'Install'), title: t('安装 Stillbox', 'Install Stillbox'),
      intro: t('先把 Stillbox 放进 Mac 的「应用程序」。', 'Start by adding Stillbox to Applications.'),
      actions: [
        [t('打开安装包', 'Open the installer'), t('双击下载好的 .dmg 文件。', 'Double-click the downloaded .dmg file.')],
        [t('拖到「应用程序」', 'Drag to Applications'), t('把左侧的 Stillbox 拖进右侧文件夹。', 'Drag Stillbox from the left into the folder on the right.')],
        [t('第一次打开', 'Launch Stillbox'), t('从「应用程序」里双击 Stillbox。', 'Double-click Stillbox in Applications.')],
      ],
      next: t('已打开，继续', 'It’s open, continue'),
      help: t('首次打开被 macOS 拦住了？', 'Blocked by macOS on first launch?'),
      note: zh ? <>
        <p>当前预发行版未经 Apple 公证，仅支持 Apple 芯片。若提示「无法验证开发者」或 Apple 无法检查软件，请先确认安装包来自 <a href={release}>Stillbox 官方发布页</a>，且没有被篡改。</p>
        <p>从「应用程序」尝试打开一次。仅在你确认信任该版本时，前往「系统设置 → 隐私与安全性」，找到 Stillbox，点「仍要打开」并确认。</p>
        <p>若提示「已损坏」或「会损害你的电脑」，请停止打开并反馈原提示。<a href="https://support.apple.com/zh-cn/102445">查看 Apple 说明 ↗</a></p>
      </> : <>
        <p>This Apple silicon pre-release is not notarized. If macOS can’t verify the developer or check the app, first confirm your installer came from the <a href={release}>official release</a> and hasn’t been altered.</p>
        <p>Try opening Stillbox once from Applications. Only if you trust this build, open System Settings → Privacy &amp; Security, find Stillbox, select Open Anyway and confirm.</p>
        <p>If macOS says the app is damaged or will harm your Mac, stop and report the message. <a href="https://support.apple.com/en-us/102445">Read Apple’s guidance ↗</a></p>
      </>,
    },
    {
      id: 'setup', label: t('创建', 'Create'), title: t('创建第一个保险箱', 'Create your first vault'),
      intro: t('在 Stillbox 里选一个存放加密文件的位置。', 'Choose where Stillbox will store encrypted files.'),
      actions: [
        [t('选择仓库目录', 'Choose Folder'), t('在 Mac 上新建一个专用空文件夹。', 'Create a dedicated empty folder on your Mac.')],
        [t('设置登录密码', 'Set a vault password'), t('至少 10 个字符，再输入一次确认。', 'Use at least 10 characters. Type it twice.')],
        [t('点「创建保险箱」', 'Click Create Vault'), t('接下来会显示一次性的恢复码。', 'Your recovery phrase will appear once.')],
      ],
      next: t('已创建，继续', 'Vault created, continue'),
      help: t('已经有保险箱了？', 'Already have a vault?'),
      note: <p>{t('用「切换仓库」打开已有保险箱，直接跳到「锁入」。创建仓库不会自动加密文件夹里原有的文件。', 'Use Switch Vault to open it, then skip to Import. Creating a vault does not encrypt files already in that folder.')}</p>,
    },
    {
      id: 'recovery', label: t('恢复码', 'Recovery'), title: t('保存恢复码', 'Save your recovery phrase'),
      intro: t('忘记密码时，你需要用这 12 个词重设密码。', 'You’ll need these 12 words to reset a forgotten password.'),
      actions: [
        [t('按顺序抄下 12 个词', 'Write down all 12 words'), t('以应用中显示的内容为准，只显示一次。', 'Use the order shown in the app. It appears once.')],
        [t('逐个核对，妥善保管', 'Check each word'), t('把纸放在安全的地方，与电脑分开。', 'Store the paper securely, away from your Mac.')],
        [t('点「复制并进入保险箱」', 'Copy and enter the vault'), t('在应用里完成，不要粘贴到网页。', 'Do this in Stillbox. Never paste it here.')],
      ],
      next: t('已保存，继续', 'Saved, continue'),
      help: t('恢复码能找回丢失的文件吗？', 'Can this recover missing files?'),
      note: <p>{t('恢复码只能用于重设密码，无法找回已删除或丢失的仓库。记得把保险箱备份到另一块盘。', 'It resets your password but cannot restore deleted or lost vault files. Keep a backup on another drive.')}</p>,
    },
    {
      id: 'import', label: t('锁入', 'Import'), title: t('锁入第一张照片', 'Import a photo'),
      intro: t('先用一张小于 16 MiB 的普通照片试试。', 'Try a non-sensitive photo under 16 MiB.'),
      actions: [
        [t('拖入一张照片', 'Drop in a photo'), t('拖到应用的文件列表，或点「锁入文件」。', 'Drop it on the file list or click Import Files.')],
        [t('选「保留原件」', 'Choose Keep originals'), t('确认保险箱内名称（默认原名，可修改），再选择保留原件。原照片仍未受保护。', 'Confirm the name in the vault (editable, original name by default), then keep the original. The original remains unprotected.')],
        [t('点「锁入并保留原件」', 'Import and keep originals'), t('等照片出现在文件列表中。传输进入保存阶段前可安全取消。', 'Wait for the photo to appear in the list. You can cancel during the safe transfer phase before saving.')],
      ],
      next: t('已锁入，继续', 'Imported, continue'),
      help: t('如果想移走原件呢？', 'Want to remove the original?'),
      note: <p>{t('确认目标目录后，可选「锁入成功后移到废纸篓」。应用会先校验并保存加密副本，再尝试移动，请检查完成提示。移入废纸篓并未永久删除，原位置、废纸篓和导出位置的明文都不受保险箱保护。', 'Check the destination, then choose Move originals to the Trash after import. Stillbox verifies and saves the encrypted copy before moving the original. Check the result. Trash is not permanent deletion. Originals, trashed files and plaintext exports remain outside vault protection.')}</p>,
    },
    {
      id: 'preview', label: t('预览', 'Preview'), title: t('预览，再锁上', 'Preview and lock'),
      intro: t('确认照片能打开，再试一次锁定和解锁。', 'Check your photo, then try locking and unlocking.'),
      actions: [
        [t('点照片旁的「预览」', 'Click Preview'), t('照片会直接显示在右侧，无需导出。', 'View the photo on the right without exporting.')],
        [t('点左下角「立即锁定」', 'Click Lock Now'), t('离开电脑前，先把保险箱锁上。', 'Find it at the bottom left before stepping away.')],
        [t('重新解锁', 'Unlock again'), t('输入登录密码，点「解锁保险箱」。', 'Enter your password and click Unlock Vault.')],
      ],
      next: t('完成引导', 'Finish guide'),
      help: t('还有哪些文件能预览？', 'What else can I preview?'),
      note: <p>{t('图片、纯文本和 PDF 的内存预览上限为 16 MiB。PDF 支持翻页和缩放，加密 PDF 还需输入它自己的密码。MP4 和 WebM 的播放取决于系统解码支持。', 'In-memory previews support images, plain text and PDFs up to 16 MiB. You can zoom and page through PDFs. Protected PDFs require their own password. MP4 and WebM playback depends on system codecs.')}</p>,
    },
  ]
}

export function guideTopics(zh: boolean) {
  const t = (cn: string, en: string) => zh ? cn : en
  return [
    {
      id: 'search', title: t('搜索与整理', 'Find & organize'), image: 'search',
      text: [
        t('在右上角输入文件名。「本目录」只搜当前层，「全目录」会搜索当前视图的各级目录。点结果下的「位置」打开所在目录，点「返回搜索结果」回到原处。', 'Search by name. This Folder checks the current level, while All Folders searches across this view. Select a result’s location to open its folder, then return to the search results.'),
        t('列表中单击查看详情，双击进入文件夹。路径栏可切换照片网格，网格中双击文件预览。右键重命名或移动，也可在同一目录「批量处理」。保险箱内删除无法撤销，不经过废纸篓。要导出，请选「恢复到明文位置」并指定位置。', 'In list view, click for details and double-click a folder. Switch to the photo grid in the path bar and double-click a file to preview it. Right-click to rename or move, or use Batch actions in one folder. Deletion bypasses Trash and is permanent. To export, restore to a plaintext location.'),
      ],
    },
    {
      id: 'privacy', title: t('私密目录', 'Private Folder'), image: 'settings',
      text: [
        t('选中文件，在详情里点「加入私密目录」。之后它就不会出现在普通文件列表和普通搜索结果中。', 'Select a file and add it to the Private Folder from its details. It disappears from the regular list and search results.'),
        t('前往「设置 → 进入私密目录」，再次输入当前仓库密码。这一步只做访问确认，不会增加一层加密。', 'Open Settings → Enter Private Folder and enter the vault password again. This access check does not add another layer of encryption.'),
      ],
    },
    {
      id: 'backup', title: t('备份与恢复', 'Backup & restore'), image: 'restore',
      text: [
        t('用「设置 → 备份保险箱」将整个加密仓库（包括私密目录）备份到另一块盘。', 'In Settings, choose Back Up Vault to save the entire encrypted vault, including the Private Folder, on another drive.'),
        t('在「切换仓库 → 从备份恢复」先选备份文件夹，再选新位置，不会覆盖原仓库。用备份时的密码解锁。', 'Choose Switch Vault → Restore from Backup. Select the backup folder and a new destination. Your current vault stays intact. Use the password from the time of backup.'),
        t('忘记密码时，在解锁页点「忘记密码」，用恢复码重设。修改原仓库密码或重新生成恢复码不会更新旧备份。', 'Select Forgot Password on the unlock screen to reset it with your recovery phrase. Changing your password or phrase does not update older backups.'),
      ],
    },
    {
      id: 'settings', title: t('自动锁定', 'Auto-lock'), image: 'settings',
      text: [
        t('打开「设置 → 失焦自动锁定」，选择切换到其他窗口后多久自动上锁。', 'In Settings, enable auto-lock on focus loss and choose how long to wait after switching windows.'),
        t('要马上离开电脑，点左下角「立即锁定」。回来后，用当前仓库的密码解锁。', 'If you’re leaving your Mac, click Lock Now at the bottom left. Use the current vault password when you return.'),
        t('锁定会关闭工作区和预览。已确认的锁入、恢复到明文位置或备份会继续执行。请等锁定页显示任务结果，再解锁或切换仓库。可在应用内打开离线使用手册，也可在应用设置中调整动画效果。', 'Locking closes the workspace and previews. Confirmed imports, plaintext exports and backups keep running. Wait for the result on the lock screen before unlocking or switching vaults. Open the built-in offline User Guide for help, or adjust animations in app settings.'),
      ],
    },
  ]
}
