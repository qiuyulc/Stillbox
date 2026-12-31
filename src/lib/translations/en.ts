// The Chinese source text is the fallback. Runtime fields use numbered placeholders.
const entries = `
使用手册|User Guide
离线使用指南 · 无需连接网络|Offline guide · No internet required
手册目录|Guide contents
快速入门|Getting Started
选择专用于保险箱的空文件夹，设置至少 10 个字符的登录密码。已有仓库可通过「切换仓库」打开，不必重新创建。|Choose a dedicated empty folder and set a vault password of at least 10 characters. Use Switch Vault to open an existing vault instead of creating a new one.
按顺序妥善保存创建时显示的 12 个恢复助记词。它们可以重设密码，但不能找回已删除或丢失的仓库。|Keep the 12 recovery words shown at setup in their original order. They can reset your password, but cannot recover a deleted or lost vault.
建议先用非敏感的小文件体验锁入、预览、锁定和再次解锁，熟悉流程后再存放重要文件。|Try importing, previewing, locking and unlocking with a small non-sensitive file before storing important files.
锁入文件与原件|Import and originals
点击「锁入文件」或「锁入文件夹」，也可以将文件拖入列表。确认目标目录；默认使用原名，也可以修改保险箱内名称。|Click Import Files or Import Folder, or drag files onto the list. Confirm the destination; keep the original name or edit the name stored in the vault.
默认保留原件，只创建加密副本。若选择锁入成功后移到废纸篓，应用会先验证并保存加密副本，再尝试移动原件，请检查完成提示。|Keep originals is the default and creates encrypted copies only. If you choose to move originals to the Trash after import, Stillbox verifies and saves the encrypted copies first. Check the completion notice.
原件、废纸篓中的文件以及已导出的明文不受保险箱保护。大文件需要额外存储空间和等待时间。|Originals, files in the Trash and plaintext exports are not protected by the vault. Large files require additional disk space and time.
浏览与整理|Browse and organize
在列表中单击选中文件，双击打开文件夹；点击「预览」查看支持的内容。路径栏可切换列表和照片网格，网格中双击文件打开预览。|Click to select a file and double-click a folder to open it. Use Preview to view supported content. Switch between list and photo grid in the path bar; double-click a supported file in the grid to preview it.
文件可以通过右键菜单重命名、移动或查看信息。同一目录也可使用「批量处理」选择多个项目。|Use the context menu to rename, move or inspect files. Use Batch actions to select multiple items in the same folder.
「本目录」搜索当前层，「全目录」按名称搜索当前视图的各级目录；从结果的所在位置可以进入对应文件夹。|This Folder searches the current level; All Folders searches by name across the current view. Open a result’s location to go to its folder.
预览、导出与删除|Preview, export and delete
图片、纯文本和 PDF 的内存预览上限为 16 MiB。密码保护的 PDF 需要它自己的密码；视频播放取决于系统解码能力。|In-memory previews of images, plain text and PDFs are limited to 16 MiB. Password-protected PDFs require their own password; video playback depends on system codecs.
需要在其他应用中使用文件时，选择「恢复到明文位置」并指定目标位置。导出的副本不再受到保险箱的加密保护。|To use a file in another app, choose Restore Unencrypted Copy and specify a destination. The exported copy is no longer protected by vault encryption.
保险箱内删除文件或文件夹是永久操作，不经过废纸篓，无法在应用内撤销。删除前确认已有需要的副本或备份。|Deleting a file or folder in Stillbox is permanent, bypasses the Trash and cannot be undone in the app. Confirm you have any copies or backups you need first.
私密目录使用方法|Using the Private Folder
将项目移入私密目录后，它不会出现在普通列表和普通搜索结果里。|Items moved to the Private Folder no longer appear in the regular list or regular search results.
在「设置 → 进入私密目录」重新输入当前仓库的登录密码。私密目录是额外的访问确认，不是独立密码或第二层加密。|Select Settings → Enter Private Folder and enter the current vault password again. The Private Folder adds an access check, not a separate password or a second layer of encryption.
退出私密目录可回到普通视图。切换视图不会将文件导出到明文位置。|Leave the Private Folder to return to the regular view. Switching views does not export plaintext files.
备份与密码恢复|Backup and password recovery
在「设置 → 备份保险箱」选择安全的备份位置，建议使用独立存储介质。备份包括整个加密仓库和私密目录。|Choose a safe destination in Settings → Back Up Vault, preferably on separate storage. Backups include the entire encrypted vault and Private Folder.
从「切换仓库 → 从备份恢复」选择备份和新的存放位置，再用备份时的密码解锁。恢复不会覆盖已有仓库。|Use Switch Vault → Restore from Backup to choose the backup and a new destination, then unlock with the password from the time of backup. Restoring does not overwrite existing vaults.
忘记密码，可在登录页用「忘记密码」和最近保存的 12 个助记词重设。修改当前仓库密码或重置助记词不会更新旧备份；请保留对应的凭据。|If you forget your password, use Forgot Password on the login screen and your most recently saved 12 recovery words. Changing the current vault’s password or recovery phrase does not update old backups; keep the matching credentials.
锁定与应用设置|Lock and app settings
离开电脑前点击「立即锁定」，也可在应用设置中启用「失焦自动锁定」，选择切换到其他窗口后的等待时间。|Click Lock Now before leaving your Mac, or enable Lock When Away in app settings and choose how long to wait after switching windows.
锁定会关闭工作区和预览；已经确认的传输可以继续，等待锁定页显示任务结果后再解锁或切换仓库。|Locking closes the workspace and previews. Confirmed transfers can continue. Wait for the result on the lock screen before unlocking or switching vaults.
应用设置还提供主题、语言、动画效果和快捷键，可按自己的习惯调整。|App settings also let you adjust the theme, language, motion and keyboard shortcuts.
完成|Done
取消传输|Cancel transfer
正在取消…|Cancelling…
未能确认取消请求，请重试或等待传输结果。|Could not confirm cancellation. Try again or wait for the transfer result.
文件视图|File view
列表视图|List view
照片网格|Photo grid
批量处理|Batch actions
全选当前列表|Select all visible items
选择：{0}|Select: {0}
批量文件操作|Batch file actions
已选 {0} 项|{0} selected
已选中：{0}|Selected: {0}
取消选择|Clear selection
批量移动…|Move selected…
批量删除…|Delete selected…
确认批量删除|Confirm batch deletion
其中的文件夹还包含 {0} 项内容，也会一并删除。|This also deletes {0} items inside the selected folders.
删除后不会移到废纸篓，也无法在应用内撤销。|Deleted items will not go to the Trash. This cannot be undone in Stillbox.
已有操作正在进行，请稍后重试。|Another operation is in progress. Try again shortly.
关于|About
开发者：{0}|Developer: {0}
版本 {0}|Version {0}
版本不可用|Version unavailable
查看发布记录|View Release History
在浏览器打开 GitHub 发布页|Open GitHub Releases in your browser
无法打开发布页，请在浏览器访问：|Could not open GitHub Releases. Open this address in your browser:

管理仓库：{0}|Manage vault: {0}
将仓库移到废纸篓|Move Vault to Trash
整个仓库及其中的加密文件都会移到废纸篓。备份不会动。|The entire vault and its encrypted files will go to the Trash. Backups are not affected.
这是当前仓库。继续会先关闭它，再返回仓库设置页面。|This is the current vault. Continuing closes it and returns you to vault setup.
移到废纸篓|Move to Trash
正在移到废纸篓…|Moving to Trash…

本地加密文件保险箱|Local encrypted file vault
无法确认操作结果，请检查原件和仓库后再重试。|Could not verify the result. Check the original files and the vault before retrying.
锁入 {0} 项|Import items ({0})
目标位置：{0}|Destination: {0}
锁入完成|Import complete
废纸篓里的原件不受保险箱保护。|Originals in Trash are not protected by the vault.
保险箱内名称|Name in vault
保险箱内名称：{0}|Name in vault: {0}
只修改保险箱内名称，不会重命名原件。|Only the vault name changes. The original is not renamed.
如何处理原件？|What should happen to the originals?
保留原件|Keep originals
只在保险箱内创建加密副本。|Create encrypted copies in the vault only.
锁入成功后移到废纸篓|Move originals to the Trash after import
校验加密副本并保存索引后才会移动，不会永久删除。|Originals go to the Trash only after verification and saving. They are not permanently deleted.
取消|Cancel
正在锁入…|Importing…
锁入并移走原件|Import, then trash originals
锁入并保留原件|Import and keep originals
保险箱|Vault
收起 {0}|Collapse {0}
展开 {0}|Expand {0}
当前所在|Current location
正在移动|Item being moved
未能选中新文件夹，请取消新建后在列表中选择。|Could not select the new folder. Close the editor and select it in the list.
移动到|Move to
关闭|Close
选择目标文件夹|Choose a destination folder
新建文件夹|New Folder
重命名|Rename
新名称|New name
正在重命名…|Renaming…
请输入新名称|Enter a new name
未能完成重命名，请重试|Could not rename the item. Try again.
{0}目录|{0} folder tree
{0}根目录|{0} root
目标位置|Destination
尚未选择|No folder selected
新建位置：|Create in:
暂时无法创建文件夹，请重试。|Could not create the folder. Please try again.
文件夹名称|Folder name
例如：工作资料|e.g. Work files
取消新建|Cancel creation
正在创建…|Creating…
创建|Create
正在移动…|Moving…
移动到这里|Move Here
无法保存密码，请重试。|Could not save the password. Try again.
修改登录密码|Change vault password
文件内容不需要重新加密。|You do not need to re-encrypt your files.
当前密码|Current password
输入当前密码|Enter your current password
新密码|New password
至少 10 个字符|At least 10 characters
确认新密码|Confirm new password
再输入一次新密码|Enter the new password again
正在保存…|Saving…
保存|Save
未能显示新助记词。请保持保险箱解锁，再重新生成一次。|Could not show the new recovery phrase. Keep the vault unlocked and try again.
无法完成重置。请保持保险箱解锁后重试。|Could not reset the phrase. Unlock the vault and try again.
备份新的恢复助记词|Back up the new recovery phrase
重置恢复助记词|Reset Recovery Phrase
按顺序抄下这 12 个单词，妥善保管。关闭后，不会再次显示这组助记词。|Write down these 12 words in order and keep them safe. They will not be shown again after you close this dialog.
新的 12 个恢复助记词|New 12-word recovery phrase
旧助记词已失效。登录密码没有变化。|The old recovery phrase no longer works. Your vault password has not changed.
重置成功后，旧助记词将立即作废。|The old recovery phrase stops working as soon as the reset succeeds.
新助记词只显示一次，请准备好抄写。重置不会更改登录密码，也不会重新加密文件。|The new phrase is shown only once. Have a backup ready. Resetting it does not change your password or re-encrypt files.
我已备份|I Saved the Phrase
正在生成…|Generating…
确认重置|Confirm Reset
无法读取最近使用记录，仍可手动选择仓库。|Could not read recent vaults. You can still select a folder manually.
未能完成操作，请检查仓库是否可访问。|Could not complete the action. Check that the vault is accessible.
当前仓库|Current Vault
暂不可用|Unavailable
重新定位：{0}|Relocate: {0}
重新定位|Relocate
从最近使用移除：{0}|Remove from Recents: {0}
从最近使用移除|Remove from Recents
切换仓库|Switch Vault
选择仓库后，需要用它自己的密码解锁。|Use the selected vault’s own password to unlock it.
选择目录|Choose Folder
查找已有仓库|Find Existing Vaults
选择目录后，将只在该目录内查找…|The search will be limited to the selected folder…
正在切换仓库…|Switching vaults…
正在移除最近使用记录…|Removing recent entry…
请选择仓库所在目录…|Choose the folder that contains the vault…
查找结果|Search Results
本次没有找到完整的 Stillbox 仓库。|No complete Stillbox vaults found.
已达到查找范围上限，可以选更小的目录继续。|The search limit was reached. Try selecting a smaller folder.
部分目录无法访问，已跳过。|Some folders were inaccessible and skipped.
最近使用|Recent Vaults
还没有最近使用的仓库。|No recent vaults yet.
正在读取…|Loading…
复制仓库路径|Copy vault path
已复制路径|Path copied
复制失败，请重试|Could not copy. Try again.
视频解码失败|Could not decode the video
视频加载失败，或当前系统不支持此编码|Could not load this video. Its codec may not be supported.
正在定位…|Seeking…
播放结束|Playback ended
正在读取视频…|Loading video…
正在缓冲…|Buffering…
无法播放此视频|Could not play this video
重新播放|Replay
播放|Play
暂停|Pause
退出全屏|Exit full screen
全屏|Full screen
视频播放器|Video player
播放进度|Playback position
取消静音|Unmute
静音|Mute
音量|Volume
目录路径|Folder path
确认删除文件夹|Delete Folder?
确认删除文件|Delete File?
这个文件夹及其中的 {0} 项内容将从保险箱删除，无法在应用内撤销。|This folder and its contents ({0} items) will be deleted from the vault. This cannot be undone in Stillbox.
删除后无法在应用内撤销。|This cannot be undone in Stillbox.
正在删除…|Deleting…
确认删除|Confirm Delete
暂时无法进入，请重试。|Could not open the private folder. Try again.
进入私密目录|Open Private Folder
关闭私密目录验证|Close private-folder verification
请重新输入当前仓库的登录密码。|Re-enter the current vault password.
登录密码|Vault password
输入登录密码|Enter the vault password
返回|Back
正在验证…|Verifying…
为当前目录添加一个新的文件夹。|Create a folder in the current location.
打开文件夹|Open Folder
预览|Preview
文件信息|File Details
移动到…|Move to…
恢复到明文位置|Restore Unencrypted Copy
删除|Delete
搜索名称|Search names
搜索名称（{0}）|Search names ({0})
搜索范围|Search scope
本目录|This folder
全目录|All folders
返回搜索结果|Back to results
全目录搜索结果|Search results in all folders
打开所在目录：{0}|Open containing folder: {0}
位置：{0}|Location: {0}
新建文件夹（{0}）|New folder ({0})
锁入说明|About Importing
锁入会创建加密副本。你可以保留原件，或在锁入成功后移到废纸篓。|Importing creates encrypted copies. Keep the originals or move them to the Trash after import succeeds.
文件夹|Folder
打开 {0}|Open {0}
查看 {0} 的文件信息|View file details for {0}
信息|Info
此文件类型不支持预览，可以恢复到明文位置后打开。|This file type cannot be previewed. Restore an unencrypted copy to open it.
文件超过内存预览的大小上限，可以恢复到明文位置后打开。|This file is too large to preview in memory. Restore an unencrypted copy to open it.
预览 {0}|Preview {0}
打开|Open
没有匹配的文件|No matching files
这里还没有文件|No files here yet
清除搜索|Clear Search
也可以把文件或文件夹拖到这里。|You can also drag files or folders here.
松开后锁入当前目录|Drop to import into this folder
锁入文件|Import Files
读取视频信息…|Loading video information…
视频服务启动失败|Could not start video playback
当前系统无法预览此图片。文件仍保持加密存储。|This system cannot preview the image. The file remains encrypted.
内存预览|In-Memory Preview
关闭面板|Close panel
类型|Type
文件|File
大小|Size
添加日期|Date Added
添加时间|Added
重置排序|Reset sort
文件排序|Sort files
按{0}排序|Sort by {0}
按{0}排序，当前{1}，点击反转|Sort by {0}, currently {1}; reverse order
升序|ascending
降序|descending
创建时间|Created
状态|Status
已加密，安全存储|Encrypted
移回全部文件|Move Back to All Files
确认移动|Confirm Move
暂时无法移动，请重试。|Could not move the item. Please try again.
整个文件夹及其中的内容将移到私密目录的根目录，不再出现在普通文件列表和搜索中。|The entire folder and its contents will move to the root of the Private Folder and no longer appear in the normal file list or search.
整个文件夹及其中的内容将移到「全部文件」的根目录，并出现在普通文件列表和搜索中。|The entire folder and its contents will move to the root of All Files and appear in the normal file list and search.
移入私密目录|Move to Private Folder
加入私密目录|Move to Private Folder
PDF 预览控制|PDF preview controls
输入 PDF 打开密码|Enter the PDF password
打开 PDF|Open PDF
PDF 打开密码不正确。|Incorrect PDF password.
上一页|Previous page
下一页|Next page
第 {0} / {1} 页|Page {0} of {1}
缩小|Zoom out
放大|Zoom in
{0} · 第 {1} 页|{0} · Page {1}
正在加载预览…|Loading preview…
在内存中分片读取，不生成临时明文文件。|Streamed in memory without creating temporary unencrypted files.
此文件暂不支持预览。|Preview is not available for this file.
查看文件信息|View File Details
无法保存快捷键，原来的设置未变。|Could not save shortcuts. Your previous settings are unchanged.
请按住 {0}，再按一个字母或数字，可以加 Shift。|Hold {0}, then press a letter or number. Shift is optional.
这个组合不能使用，请换一个字母或数字组合。|This combination is unavailable. Try another letter or number.
该组合已用于「{0}」，请换一个。|This shortcut is already assigned to “{0}”. Choose another.
点击右侧按键，再按新的组合。所有仓库共用。|Click a shortcut and press a new combination. Shortcuts apply to all vaults.
修改{0}快捷键|Change shortcut for {0}
按下新组合…|Press a new combination…
恢复默认|Restore Defaults
正在读取设置…|Loading settings…
私密目录|Private Folder
文件保险箱|File Vault
文件操作|File actions
名称|Name
{0} 项|Items: {0}
退出私密目录|Leave Private Folder
设置|Settings
立即锁定（{0}）|Lock now ({0})
立即锁定|Lock Now
全部文件|All Files
暂时无法读取仓库|Could not read the vault
正在读取仓库|Loading vault
读取仓库超时，请重试。|Reading the vault timed out. Please try again.
重试|Retry
保险箱已锁定|Vault Locked
欢迎回来|Welcome Back
输入密码，继续访问你的保险箱。|Enter your password to access the vault.
输入密码|Enter password
正在解锁…|Unlocking…
正在重置密码…|Resetting password…
正在复制…|Copying…
正在打开保险箱…|Opening vault…
解锁保险箱|Unlock Vault
忘记密码|Forgot Password
恢复访问权限|Recover Access
使用恢复码重置密码|Reset Password with Recovery Phrase
输入最近一次保存的 12 个英文单词。|Enter the 12 English words from your most recent recovery phrase.
恢复码|Recovery phrase
输入或粘贴 12 个英文单词|Enter or paste 12 English words
重置密码|Reset Password
无法复制，请按顺序抄写助记词，再继续。|Could not copy the phrase. Write down the words in order before continuing.
02 / 保存恢复码|02 / Back Up Recovery Phrase
先保存这串恢复码|Save Your Recovery Phrase
它是忘记密码后的唯一找回方式，不会再次显示。|It’s the only way to regain access if you forget your password. It will not be shown again.
复制并进入保险箱|Copy and Open Vault
我已抄写|I Wrote It Down
01 / 初始化仓库|01 / Set Up Vault
把私密文件放进一个安静的空间|Set Up Your Private Vault
加密文件只保存在本机，登录密码不会写入磁盘。|Encrypted files stay on this device. Your password is not stored on disk.
仓库目录|Vault folder
再次输入密码|Confirm password
再输入一次密码|Enter the password again
创建保险箱|Create Vault
这里的项目不会出现在普通文件列表或搜索里。|Files here are hidden from the main file list and its search.
点文件旁的「预览」查看内容，右键查看更多操作。|Click Preview next to a file to view it, or right-click for more actions.
锁入文件夹|Import Folder
已解锁 · 密钥仅在内存中使用|Unlocked · Keys are kept in memory
管理应用偏好与当前仓库的安全设置。|Manage application preferences and security for the current vault.
本次操作会保留原件。|This operation keeps the originals.
加密副本保存前，原件不会移动。|Originals will only be moved after the encrypted copies are saved.
仓库里的加密原件不会改变。|The original encrypted copy stays unchanged.
备份保持加密，不改变原仓库。|The backup remains encrypted. The source vault stays unchanged.
正在从备份复制加密仓库…|Copying encrypted vault from backup…
正在保存加密仓库…|Saving encrypted vault…
正在校验备份文件…|Verifying backup file…
正在复制加密仓库…|Copying encrypted vault…
正在保存恢复结果…|Saving restored files…
正在校验并恢复文件…|Verifying and restoring file…
正在准备恢复文件…|Preparing file restore…
副本已保存，正在处理原件…|Copies saved. Handling originals…
正在保存仓库索引…|Saving vault index…
正在校验加密副本…|Verifying encrypted copy…
正在创建加密副本…|Creating encrypted copy…
正在准备锁入…|Preparing import…
先选备份，再选新仓库的存放位置；不会覆盖现有仓库。|Choose the backup, then the location for a new vault. Existing vaults will not be overwritten.
从备份恢复|Restore from Backup
加密备份已保存：|Encrypted backup saved:
请保留备份时的密码和助记词；之后在原仓库内的重置不会改变这份备份。|Keep the password and recovery phrase from the time of backup. Changes to the source vault will not update this copy.
备份整个加密仓库，包括私密目录|Back up the entire encrypted vault, including the Private Folder
备份保险箱|Back Up Vault
应用设置|App Preferences
快捷键|Keyboard Shortcuts
以下设置只影响这个仓库。|These settings apply only to this vault.
修改密码|Change Password
更新当前仓库的登录密码|Change the current vault password
生成新的恢复助记词，旧助记词随之失效|Generate a new phrase and invalidate the old one
需要重新输入当前仓库的登录密码|Requires the current vault password
外观主题|Appearance
暗色|Dark
亮色|Light
无法保存主题，原设置未变。|Could not save the theme. Your previous setting is unchanged.
动画效果|Animations
始终开启|Always On
始终关闭|Always Off
无法保存动画设置，原设置未变。|Could not save the animation setting. Your previous setting is unchanged.
失焦自动锁定|Lock When Away
切换到其他窗口后计时，返回时取消。|Starts when you leave the window and cancels when you return.
不自动锁定|Never
10 秒后|After 10 seconds
30 秒后|After 30 seconds
1 分钟后|After 1 minute
5 分钟后|After 5 minutes
无法保存自动锁定设置，原设置未变。|Could not save the auto-lock setting. The previous setting is unchanged.
界面语言|Language
跟随系统|Follow System
无法保存语言设置，原设置未变。|Could not save the language. Your previous setting is unchanged.
未能读取应用配置，暂用现有快捷键。重新保存可更新本机配置。|Could not read app preferences. Stillbox is using the available shortcuts for now.
加密工作区|ENCRYPTED WORKSPACE
私密空间|PRIVATE DIRECTORY
原件|Original
启动 Stillbox 失败|Could not start Stillbox
存储项目不是普通文件|The stored item is not a regular file
安全保存暂不支持该平台|Secure saving is not supported on this platform
已删除 1 项|Deleted 1 item
当前仓库已切换，请重新选择文件|The active vault changed. Select your files again.
当前目录里找不到这个文件|This file was not found in the current folder view
文件块长度非法|Invalid file chunk length
文件格式无效|Invalid file format
文件认证失败或密钥错误|File authentication failed or the key is incorrect
文件过大或文件块校验失败|The file is too large or a chunk failed verification
无效的存储编号|Invalid storage ID
无法移动文件|Could not move the file
请从文件当前所在的目录视图操作|Perform this action from the file’s current folder view
请输入文件夹名称|Enter a folder name
`

export const english = new Map(entries.trim().split('\n').filter(Boolean).map(line => {
  const delimiter = line.indexOf('|')
  return [line.slice(0, delimiter), line.slice(delimiter + 1)] as const
}))
