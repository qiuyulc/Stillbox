import type { Locale, GuideChapter } from '../types'

export const guideCopy = {
"zh-CN": [
{id:"install", label:"创建保险箱", title:"安装和创建保险箱", body:<>
<p>下载 Apple 芯片版 DMG，把 Stillbox 拖到「应用程序」，再从那里打开。首次使用时，选择一个专用空文件夹作为仓库，设置密码，妥善保存 12 个恢复助记词。</p><p>创建仓库不会自动加密该文件夹里已有的文件。已有保险箱可用「切换仓库」打开，不用重新创建。</p>
      <details className="guide-example"><summary>看初始化界面</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-setup-zh-CN.png"><img src="./screenshots/guide-setup-zh-CN.png" width="2200" height="1380" alt="初始化界面里的仓库目录、登录密码和确认密码。" loading="lazy" decoding="async" /></a>
        <figcaption>首次打开：选择仓库目录，设置并确认密码。</figcaption>
      </figure>
      </details>
</>},
{id:"import", label:"锁入与原件", title:"锁入文件与原件去向", body:<>
<p>点「锁入文件」或「锁入文件夹」，也可以把项目拖到当前目录的文件列表。确认目标位置，再选择怎样处理原件：</p><ul><li><strong>保留原件</strong>：在保险箱里创建加密副本，原件不动。</li><li><strong>锁入成功后移到废纸篓</strong>：校验并保存加密副本后才移动。完成弹窗会告诉你移动是否成功。</li></ul><p className="guide-note">原位置、废纸篓和导出位置里的明文都不受保险箱保护。移入废纸篓不等于永久删除。</p>
      <details className="guide-example"><summary>看锁入选项</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-import-zh-CN.png"><img src="./screenshots/guide-import-zh-CN.png" width="2200" height="1380" alt="锁入弹窗中的保留原件与移到废纸篓选项。" loading="lazy" decoding="async" /></a>
        <figcaption>锁入前：确认目标位置，选择原件怎么处理。</figcaption>
      </figure>
      </details>
</>},
{id:"preview", label:"预览与搜索", title:"预览、搜索与整理", body:<>
<p>单击看详情，双击进入文件夹；点「预览」在应用里查看图片、纯文本、PDF 和受系统解码支持的 MP4／WebM。图片、文本和 PDF 的内存预览上限为 16 MiB。PDF 支持翻页、缩放；如果 PDF 本身加了打开密码，需要另外输入。</p><p>右上角的「本目录」只搜当前这一层；「全目录」搜索当前保险箱视图的各级目录。点结果下方的「位置」可打开所在目录，再点「返回搜索结果」回到刚才的关键词和滚动位置。</p>
      <figure className="guide-shot">
        <a href="./screenshots/guide-search-zh-CN.png"><img src="./screenshots/guide-search-zh-CN.png" width="2200" height="1380" alt="全目录搜索结果，每条匹配结果下显示所在位置。" loading="lazy" decoding="async" /></a>
        <figcaption><strong>全目录搜索 · 结果下方显示所在目录</strong><span>全目录搜索：点击文件名下方的「位置」就能打开所在目录。</span></figcaption>
      </figure>
      <p>右键可重命名或移动；选「批量处理」可在同一目录里移动或删除多项。保险箱内的删除无法撤销，不会移到系统废纸篓。要用其他应用打开文件，选「恢复到明文位置」，明确指定输出位置。</p>
</>},
{id:"privacy", label:"锁定与私密目录", title:"锁定与私密目录", body:<>
<p>离开电脑时，点侧栏「立即锁定」。也可以在「设置 → 失焦自动锁定」里设定离开窗口多久后自动锁定。</p><p>在文件详情可把项目加入私密目录；通过「设置 → 进入私密目录」重新输入当前仓库密码后才能查看。里面的项目不会出现在普通列表或搜索里，但这不是第二层加密。</p>
      <details className="guide-example"><summary>看私密目录入口</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-settings-zh-CN.png"><img src="./screenshots/guide-settings-zh-CN.png" width="2200" height="1380" alt="设置页当前仓库一栏，显示备份和进入私密目录入口。" loading="lazy" decoding="async" /></a>
        <figcaption>设置 → 当前仓库：从这里进入私密目录，也能备份保险箱。</figcaption>
      </figure>
      </details>
</>},
{id:"backup", label:"备份与恢复", title:"备份、恢复与忘记密码", body:<>
<p>用「设置 → 备份保险箱」把整个加密仓库（包括私密目录）备份到另一块盘。要确认备份能用，可打开「切换仓库 → 从备份恢复」，先选备份文件夹，再选新仓库的存放位置。恢复不会覆盖现有仓库，解锁时用<strong>制作该备份时的密码</strong>。</p><p>忘记密码可在登录页用「忘记密码」和恢复助记词重设。助记词不能找回已丢失或已删除的仓库文件；在原仓库改密码或重置助记词，也不会更新旧备份的凭据。</p>
      <details className="guide-example"><summary>看恢复入口</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-restore-zh-CN.png"><img src="./screenshots/guide-restore-zh-CN.png" width="2200" height="1380" alt="切换仓库弹窗，底部有从备份恢复按钮。" loading="lazy" decoding="async" /></a>
        <figcaption>切换仓库 → 从备份恢复：从这里选择已有的加密备份。</figcaption>
      </figure>
      </details>
</>}
],
"en": [
{id:"install", label:"Create a vault", title:"Install and create a vault", body:<>
<p>Download the Apple silicon DMG, drag Stillbox to Applications, and open it from there. Choose a dedicated empty folder for your first vault, set a password, and store the 12-word recovery phrase somewhere safe.</p><p>Creating a vault does not encrypt files already in that folder. Use <strong>Switch Vault</strong> to open an existing vault instead of creating another.</p>
      <details className="guide-example"><summary>See the setup screen</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-setup-en.png"><img src="./screenshots/guide-setup-en.png" width="2200" height="1380" alt="The setup screen with the vault folder, password, and password confirmation fields." loading="lazy" decoding="async" /></a>
        <figcaption>First launch: choose a vault folder, then set and confirm your password.</figcaption>
      </figure>
      </details>
</>},
{id:"import", label:"Import & originals", title:"Import files and handle originals", body:<>
<p>Choose <strong>Import Files</strong> or <strong>Import Folder</strong>, or drag items into the current file list. Check the destination and choose what happens to the originals:</p><ul><li><strong>Keep originals:</strong> create encrypted copies without moving the originals.</li><li><strong>Move originals to Trash after import:</strong> Stillbox moves them only after verifying and saving the encrypted copies. The completion message shows what actually happened.</li></ul><p className="guide-note">Unencrypted files in their original location, in Trash, or at an export destination are not protected by the vault. Moving a file to Trash does not permanently delete it.</p>
      <details className="guide-example"><summary>See the import options</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-import-en.png"><img src="./screenshots/guide-import-en.png" width="2200" height="1380" alt="The import dialog with options to keep originals or move them to Trash." loading="lazy" decoding="async" /></a>
        <figcaption>Before importing, check the destination and choose how to handle the originals.</figcaption>
      </figure>
      </details>
</>},
{id:"preview", label:"Preview & search", title:"Preview, search, and organize", body:<>
<p>Click a row to see its details, or double-click a folder to open it. Use <strong>Preview</strong> for supported images, plain text, PDFs, and MP4/WebM video supported by macOS. Images, text, and PDFs have a 16 MiB preview limit. PDF preview supports paging and zoom; PDFs with an opening password ask for it separately.</p><p>Choose <strong>This folder</strong> to search the current level, or <strong>All folders</strong> to search the current vault view. In the results, click <strong>Location</strong> to open the containing folder, then <strong>Back to results</strong> to restore the query and scroll position.</p>
      <figure className="guide-shot">
        <a href="./screenshots/guide-search-en.png"><img src="./screenshots/guide-search-en.png" width="2200" height="1380" alt="All-folders search results with the location shown beneath each result." loading="lazy" decoding="async" /></a>
        <figcaption><strong>Vault-wide search · Location appears beneath each result</strong><span>Select the location beneath a result to open its containing folder.</span></figcaption>
      </figure>
      <p>Right-click items to rename or move them, or use <strong>Batch actions</strong> to move or delete several items in one folder. Deletion inside the vault cannot be undone and does not use macOS Trash. To open a file in another app, choose <strong>Restore to a Plaintext Location</strong> and select where to save it.</p>
</>},
{id:"privacy", label:"Lock & Private Folder", title:"Lock the vault and use the Private Folder", body:<>
<p>Use <strong>Lock Now</strong> in the sidebar before stepping away. You can also set the delay before Stillbox locks after its window loses focus.</p><p>Use the file details panel to move items into the Private Folder. Open it from <strong>Settings</strong> with the current vault password. Its contents stay out of the ordinary file list and search, but it is not a second layer of encryption.</p>
      <details className="guide-example"><summary>Find the Private Folder setting</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-settings-en.png"><img src="./screenshots/guide-settings-en.png" width="2200" height="1380" alt="The current vault section of Settings, with buttons for backups and the Private Folder." loading="lazy" decoding="async" /></a>
        <figcaption>Settings → Current Vault: open the Private Folder or back up the vault from here.</figcaption>
      </figure>
      </details>
</>},
{id:"backup", label:"Backup & recovery", title:"Back up, restore, or reset a password", body:<>
<p>Use <strong>Settings → Back Up Vault</strong> to save a complete encrypted backup, including the Private Folder, to a separate drive. To test it, use <strong>Switch Vault → Restore from Backup</strong>, select the backup folder, and then choose where to create the restored vault. This does not overwrite your existing vault. Unlock the restored vault with <strong>the password that was current when the backup was made</strong>.</p><p>If you forget your password, use the recovery phrase from the sign-in screen. It cannot restore lost or deleted vault files. Changing the password or recovery phrase in the original vault does not update older backups.</p>
      <details className="guide-example"><summary>Find Restore from Backup</summary>
        <figure className="guide-shot">
        <a href="./screenshots/guide-restore-en.png"><img src="./screenshots/guide-restore-en.png" width="2200" height="1380" alt="The vault switcher with the Restore from Backup button at the bottom." loading="lazy" decoding="async" /></a>
        <figcaption>Vault switcher → Restore from Backup: select an existing encrypted backup.</figcaption>
      </figure>
      </details>
</>}
]
} satisfies Record<Locale, readonly GuideChapter[]>
