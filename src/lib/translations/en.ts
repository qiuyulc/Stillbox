// The Chinese source text is the fallback. Runtime fields use numbered placeholders.
const entries = `
完成|Done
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
目录视图或仓库已切换，请重新选择项目|The vault or directory view changed. Select the items again.
文件夹已变更，请重新选择项目|The folder changed. Select the items again.
请选择有效且不重复的项目|Select valid items without duplicates.
所选项目已变更或不在当前文件夹，请重新选择|The selected items changed or are no longer in this folder. Select them again.
请选择其他目标文件夹|Choose a different destination folder.
未能确认移动结果，请重新查看文件列表|Could not confirm the move. Check the file list again.
要删除的内容已变化，请取消后重新确认|The items to delete changed. Cancel and review the selection.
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
无法确认仓库是否已移到废纸篓，请先检查原位置。|Could not verify that the vault was moved to the Trash. Check its original location first.
只能移走独立的 Stillbox 仓库文件夹；不会移动备份或包含其他文件的目录。|Only standalone Stillbox vault folders can be moved. Backups and folders with other files are not moved.
当前仓库已切换，请重新确认要移走的仓库。|The current vault changed. Select the vault again to confirm.
只能移走当前仓库或最近使用的仓库。|Only the current vault or a recently used vault can be moved to the Trash.
无法将仓库移到废纸篓。请检查磁盘权限和废纸篓是否可用。|Could not move the vault to the Trash. Check folder permissions and Trash availability.
仓库已移到废纸篓，但无法更新最近使用记录。|The vault was moved to the Trash, but the recent vaults list could not be updated.
此平台尚不支持在 Stillbox 内移走整个仓库。|Moving a whole vault from Stillbox is not yet supported on this platform.

本地加密文件保险箱|Local encrypted file vault
无法确认操作结果，请检查原件和仓库后再重试。|Could not verify the result. Check the original files and the vault before retrying.
锁入 {0} 项|Import items ({0})
目标位置：|Destination:
锁入完成|Import complete
废纸篓里的原件不受保险箱保护。|Originals in Trash are not protected by the vault.
如何处理原件？|What should happen to the originals?
保留原件|Keep originals
只在保险箱内创建加密副本。|Create encrypted copies in the vault only.
锁入成功后移到废纸篓|Move originals to the Trash after import
校验加密副本并保存索引后才会移动，不会永久删除。|Originals go to the Trash only after verification and saving. They are not permanently deleted.
取消|Cancel
正在锁入并校验…|Importing and verifying…
锁入并移走原件|Import and move originals to Trash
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
名称包含不支持的字符|The name contains unsupported characters
未能完成重命名，请重试|Could not rename the item. Try again.
项目名称已变化，请重新打开重命名窗口|The item name changed. Reopen Rename and try again.
目录视图或仓库已切换，请重新选择要重命名的项目|The vault or folder view changed. Select the item again.
已重命名|Renamed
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
文件夹已移回全部文件|Folder moved back to All Files
文件夹已移入私密目录|Folder moved to the Private Folder
文件夹内容已变更，请取消后重新确认|The folder contents changed. Cancel and confirm again.
请先确认移动整个文件夹|Confirm moving the entire folder first
全部文件已有同名项目，未移动|An item with that name already exists in All Files. Nothing was moved.
私密目录已有同名项目，未移动|An item with that name already exists in the Private Folder. Nothing was moved.
当前目录里找不到这个项目|This item was not found in the current directory
请从项目当前所在的目录视图操作|Move the item from its current directory view
无法移动项目|Could not move the item
当前仓库已切换，请重新选择要移动的项目|The vault changed. Select the item to move again.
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
PDF 预览已关闭。|The PDF preview was closed.
无法预览此 PDF。|Could not preview this PDF.
正在读取另一页 PDF，请重试。|Another PDF page is loading. Try again.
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
未能从备份创建新仓库|Could not create a new vault from backup
未能完成保险箱备份|Could not back up the vault
当前仓库已切换，请重新选择备份位置|The vault changed. Choose the backup location again.
备份目录不可用|The backup folder is unavailable
备份中的文件编号无效|A file ID in the backup is invalid
备份数据目录无效|The backup data folder is invalid
备份数据目录缺失|The backup data folder is missing
请选择仓库和备份之外的目标目录|Choose a destination outside existing vaults and backups
备份或恢复的目标目录不可用|The destination folder is unavailable
备份不支持链接或特殊文件|Links and special files are not allowed in backups
备份所需文件缺失或不可读取|A file required for the backup is missing or unreadable
备份文件校验失败，未创建新仓库|A backup file failed its integrity check. No vault was created.
备份文件大小不符或读取失败|A backup file has the wrong size or could not be read
不支持这个备份版本|This backup version is unsupported
备份清单损坏或不完整|The backup manifest is damaged or incomplete
请选择由 Stillbox 创建的备份文件夹|Choose a backup folder created by Stillbox
目录视图或仓库已切换，请重新选择要恢复的项目|The vault or directory view changed. Select the item to restore again.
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
这是备份，请使用「从备份恢复」。|This is a backup. Choose Restore from Backup instead.
已创建新仓库，请使用备份时的密码解锁。|Your new vault is ready. Unlock it with the password in use when the backup was created.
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
失焦自动锁定|Lock When Away
切换到其他窗口后计时，返回时取消。|Starts when you leave the window and cancels when you return.
不自动锁定|Never
10 秒后|After 10 seconds
30 秒后|After 30 seconds
1 分钟后|After 1 minute
5 分钟后|After 5 minutes
无法保存自动锁定设置，原设置未变。|Could not save the auto-lock setting. The previous setting is unchanged.
离开窗口过久，保险箱已自动锁定|Your vault locked automatically while you were away.
界面语言|Language
跟随系统|Follow System
无法保存语言设置，原设置未变。|Could not save the language. Your previous setting is unchanged.
未能读取应用配置，暂用现有快捷键。重新保存可更新本机配置。|Could not read app preferences. Stillbox is using the available shortcuts for now.
加密工作区|ENCRYPTED WORKSPACE
私密空间|PRIVATE DIRECTORY
DEK 长度无效|Invalid data key length
不会锁入符号链接或目录联接|Symbolic links and junctions cannot be imported
不能把明文恢复到保险箱目录内|Unencrypted files cannot be restored inside the vault folder
不能移动到自身或其子文件夹|An item cannot be moved into itself or one of its subfolders
不能锁入仓库自身、仓库内容或包含仓库的上级目录|You cannot import this vault, its contents, or a folder that contains it
两次输入的新密码不一致|The new passwords do not match
两次输入的登录密码不一致|The passwords do not match
仓库元数据无法读取，请检查完整性和权限|Could not read vault metadata. Check that the vault is intact and accessible.
仓库已切换，请重新操作|The active vault changed. Try again.
仓库已发生变化，请锁定后重新解锁|The vault changed. Lock it and unlock it again.
仓库目录不可用，请确认磁盘已连接|The vault folder is unavailable. Check that its drive is connected.
保险箱尚未解锁|The vault is locked
保险箱已创建。请先保存恢复码，再进入保险箱。|Vault created. Save the recovery phrase before continuing.
保险箱已解锁|Vault unlocked
保险箱已锁定，内存中的密钥和预览已清除|Vault locked. In-memory keys and previews were cleared.
保险箱数据目录不是有效的普通目录|The vault data path is not a valid regular folder
保险箱状态不可用|The vault session is unavailable
凭据校验失败|Invalid credentials
加密文件不完整，恢复已取消|The encrypted file is incomplete. Restore was canceled.
加密文件块不完整|The encrypted file chunk is incomplete
加密文件块长度异常|Invalid encrypted chunk length
加密文件头不完整|The encrypted file header is incomplete
加密文件格式无效|Invalid encrypted file format
加密文件长度校验失败|Encrypted file length verification failed
加密索引格式无效|Invalid encrypted index format
包含不可用的快捷键组合|The shortcut configuration contains an unavailable combination
原件|Original
原件包含链接或跨磁盘目录|The original contains links or folders on another drive
原件在检查时发生变化|The original changed during verification
原件已被替换|The original was replaced
原件类型发生变化|The original’s file type changed
原位置发生变化|The original location changed
原文件和保存的副本不一致，或无法再次校验|The source does not match the saved copy or could not be verified again
原文件在锁入时发生了变化|The original changed during import
原文件夹内容发生变化|The original folder contents changed
启动 Stillbox 失败|Could not start Stillbox
存储映射缺失|The storage mapping is missing
存储项目不是普通文件|The stored item is not a regular file
安全保存暂不支持该平台|Secure saving is not supported on this platform
密码已重置，请使用新密码登录|Password reset. Use the new password to unlock the vault.
已切换仓库|Vault switched
已删除 1 项|Deleted 1 item
已安全解锁。文件内容只在需要时解密到内存。|Vault unlocked. Files are decrypted in memory only when needed.
已恢复到明文位置，请注意目标目录的访问权限|Restored an unencrypted copy. Check who can access the destination folder.
已返回普通文件|Returned to All Files
已进入私密目录|Opened the private folder
应用设置文件格式不正确|The app preferences file is invalid
应用设置暂不可用|App preferences are temporarily unavailable
应用设置版本不受支持|This app preferences version is unsupported
应用设置目录无效|Invalid app preferences folder
当前仓库已切换，请重新选择文件|The active vault changed. Select your files again.
当前仓库已切换，请重新选择要删除的项目|The active vault changed. Select the item to delete again.
当前仓库已切换，请重新选择要锁入的项目|The active vault changed. Select the items to import again.
当前密码错误|Incorrect current password
当前目录已有同名项目|An item with that name already exists in this folder
当前目录视图已切换，请重新选择要锁入的项目|The folder view changed. Select the items to import again.
当前目录里找不到这个文件|This file was not found in the current folder view
当前目录里没有这个项目|This item is not in the current folder view
快捷键组合不能重复|Shortcut combinations must be unique
恢复位置已有同名项目，未覆盖。请选择其他位置或改名|An item with that name already exists. Choose another location or name. Nothing was overwritten.
恢复目录不可用|The restore folder is unavailable
恢复目标名称无效|Invalid restore destination name
恢复码已失效，请重新创建保险箱|The recovery phrase is no longer available. Set up the vault again.
恢复码错误或仓库已损坏|The recovery phrase is incorrect or the vault is damaged
所选目录包含 Stillbox 仓库。请用「切换仓库」打开它|The selected folder contains a Stillbox vault. Open it with Switch Vault.
所选项目中包含符号链接或目录联接，请移除后重试|The selection contains symbolic links or junctions. Remove them and try again.
所选项目相互包含，请只选一次上级目录或选择独立文件|The selected items overlap. Select a parent folder only once, or select individual files.
文件名不适用于 Windows|This filename is not valid on Windows
文件块长度非法|Invalid file chunk length
文件夹层级太深，请拆分后重试|The folder hierarchy is too deep. Split it and try again.
文件夹层级过深或结构异常，无法恢复|Could not restore this folder. Its hierarchy is too deep or invalid.
文件夹已创建|Folder created
文件已加入私密目录|Moved to the private folder
文件已移回全部文件|Moved back to All Files
文件校验失败，未写入恢复目标|File verification failed. Nothing was written to the restore destination.
文件格式无效|Invalid file format
文件认证失败或密钥错误|File authentication failed or the key is incorrect
文件过大或文件块校验失败|The file is too large or a chunk failed verification
新密码至少需要 10 个字符|The new password must contain at least 10 characters
无效的保存路径|Invalid save path
无效的存储编号|Invalid storage ID
无效的随机数长度|Invalid nonce length
无法保存应用设置|Could not save app preferences
无法保存应用设置，原配置未更改|Could not save app preferences. The previous settings are unchanged.
无法保存最近使用记录|Could not save recent vaults
无法切换仓库|Could not switch vaults
无法切换目录视图|Could not change the folder view
无法创建应用设置目录|Could not create the app preferences folder
无法完成助记词重置|Could not reset the recovery phrase
无法完成恢复|Could not complete the restore
无法完成查找|Could not complete the search
无法完成锁入；原件未被移动或删除|Could not complete the import. No originals were moved or deleted.
无法生成恢复助记词|Could not generate a recovery phrase
无法确认已保存的副本|Could not verify the saved copy
无法移动文件|Could not move the file
无法移除最近使用记录|Could not remove the recent vault record
无法获取安全随机数|Could not obtain secure random data
无法识别选中文件的名称|Could not read the selected filename
无法读取原件|Could not read the original
无法读取原文件夹|Could not read the original folder
无法读取应用设置|Could not read app preferences
无法读取当前仓库元数据|Could not read the current vault’s metadata
无法读取最近使用的仓库|Could not read recent vaults
无法读取选中的目录|Could not read the selected folder
无法读取选中的目录，请检查访问权限|Could not read the selected folder. Check its permissions.
有不安全的文件或目录名称，无法恢复|Could not restore because a file or folder name is unsafe
未能确认删除结果，请重新查看文件列表|Could not confirm deletion. Check the file list again.
没有找到完整的 Stillbox 仓库，请选择包含 vault.meta 和 index.dat 的目录|No complete Stillbox vault was found. Select a folder containing vault.meta and index.dat.
登录密码不正确，请重试|Incorrect vault password. Try again.
登录密码已更新|Vault password updated
登录密码至少需要 10 个字符|The vault password must contain at least 10 characters
目录太深，无法核对原件|The folder hierarchy is too deep to verify the originals
目标文件夹不在当前目录视图|The destination folder is not in the current view
目标文件夹已有同名项目|An item with that name already exists in the destination
目标目录不存在，请重新选择|The destination folder does not exist. Select another folder.
系统未确认移入废纸篓|The system did not confirm moving the original to the Trash
索引尚未加载|The vault index is not loaded
索引认证失败或密钥错误|Index authentication failed or the key is incorrect
索引长度校验失败|Index length verification failed
要删除的内容已变化。请取消，重新解锁后再确认|The contents to delete have changed. Cancel, unlock the vault again, and review them.
视频不存在或保险箱未解锁|The video does not exist or the vault is locked
该目录已有保险箱，请重新选择仓库或解锁现有保险箱|This folder already contains a vault. Select another folder or unlock the existing vault.
请从文件当前所在的目录视图操作|Perform this action from the file’s current folder view
请先解锁保险箱|Unlock the vault first
请关闭其他正在预览的视频|Close other video previews first
请输入当前仓库的登录密码|Enter the current vault password
请输入文件夹名称|Enter a folder name
请选择一个仓库目录|Choose a vault folder
请选择已存在的恢复目录|Choose an existing restore folder
选中目录中包含不支持的文件类型|The selected folder contains an unsupported file type
锁入校验失败，原件仍然保留|Import verification failed. Your original files were kept.
项目不存在|Item not found
项目已移动|Item moved
`

export const english = new Map(entries.trim().split('\n').map(line => {
  const delimiter = line.indexOf('|')
  return [line.slice(0, delimiter), line.slice(delimiter + 1)] as const
}))

export const backendPatterns: ReadonlyArray<readonly [RegExp, string]> = [
  [/^已移动 (\d+) 项$/, 'Items moved: {0}'],
  [/^目标文件夹已有同名项目：([\s\S]+)$/, 'An item named “{0}” already exists in the destination. No items were moved.'],
  [/^已删除 (\d+) 项$/, 'Items deleted: {0}'],
  [/^已锁入 (\d+) 项，(\d+) 项原件已移到废纸篓$/, 'Imported: {0}. Originals moved to Trash: {1}.'],
  [/^已锁入 (\d+) 项，原件仍保留在原位置$/, 'Imported: {0}. The originals are still in place.'],
  [/^加密副本已保存，但有 (\d+) 项原件未确认移入废纸篓。([\s\S]*)$/, 'Encrypted copies were saved, but the move to Trash could not be confirmed for {0} originals. {1}'],
  [/^已从文件列表移除，但有 (\d+) 个加密数据文件未能清理。$/, 'Removed from the list, but {0} encrypted data files could not be cleaned up.'],
  [/^此文件类型暂不提供预览（([^）]*)）$/, 'Preview is unavailable for this file type ({0}).'],
  [/^目标目录已有同名项目「([\s\S]+)」，请先改名或改选目录$/, 'An item named “{0}” already exists there. Rename it or choose a different folder.'],
  [/^([\s\S]+)已有同名项目，未移动文件$/, 'An item with that name already exists at {0}. No files were moved.'],
  [/^解锁失败：([\s\S]+)$/, 'Could not unlock: {0}'],
  [/^锁入失败，原件未被移动或删除：([\s\S]+)$/, 'Import failed. The originals were not moved or deleted: {0}'],
  [/^无法保存加密副本：([\s\S]+)$/, 'Could not save the encrypted copy: {0}'],
  [/^无法保存恢复结果：([\s\S]+)$/, 'Could not save the restored file: {0}'],
  [/^无法准备临时恢复目录：([\s\S]+)$/, 'Could not prepare the temporary restore folder: {0}'],
  [/^无法创建仓库目录：([\s\S]+)$/, 'Could not create the vault folder: {0}'],
  [/^无法检查恢复位置：([\s\S]+)$/, 'Could not check the restore destination: {0}'],
  [/^无法保存：([\s\S]+)$/, 'Could not save: {0}'],
]
