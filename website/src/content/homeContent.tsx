import type { Locale, HomeContent } from '../types'

export const homeCopy = {
  'zh-CN': {
    title: 'Stillbox 应用截图',
    chapters: [
      {
        title: '锁入文件',
        copy: '把文件拖进保险箱。默认保留原件，也可以选择加密并校验后将原件移到废纸篓。',
        src: './screenshots/guide-import-zh-CN.png',
        target: [67, 70, 13],
        alt: '锁入文件时选择保留原件或移到废纸篓',
      },
      {
        title: '文件预览',
        copy: '解锁后，点「预览」重温那天的日落。照片留在保险箱里，无需导出。',
        src: './screenshots/hero-zh-CN.png',
        target: null,
        alt: '保险箱中的日落照片预览示意',
      },
      {
        title: '全局搜索',
        copy: '切换到「全目录」搜索文件名，点结果下方的「位置」就能打开所在文件夹。',
        src: './screenshots/guide-search-zh-CN.png',
        target: [95.5, 6, 9],
        alt: '全目录搜索结果和文件所在位置',
      },
      {
        title: '备份恢复',
        copy: '把保险箱备份到另一块盘。换 Mac 后，选择「从备份恢复」，用备份时的密码解锁。',
        src: './screenshots/guide-restore-zh-CN.png',
        target: [52, 51, 13],
        alt: '切换仓库窗口中的从备份恢复按钮',
      },
    ],
    privacy: [
      ['文件存在哪里？', '存在你选的本地文件夹里。Stillbox 可以完全离线使用，换电脑时，带上加密备份就好。'],
      ['谁能看到我的文件？', '即使打开保险箱所在的文件夹，访达里也只显示随机编号。查看内容需要先解锁，离开窗口后可以自动上锁。'],
      ['忘记密码怎么办？', '只要仓库还在，就能用 12 个恢复助记词重设密码。把助记词单独收好，仓库也记得备份到另一块盘。'],
    ],
    questions: [
      ['锁入文件后，原件还在吗？', '默认会保留原件。Stillbox 只加密保险箱中的副本，原位置、废纸篓和导出目录中的文件仍是明文。移到废纸篓也不等于安全擦除。'],
      ['哪些文件可以直接预览？', '支持常见图片、纯文本、PDF 和系统能解码的 MP4、WebM 视频。图片、文本和 PDF 的预览上限为 16 MiB。其他文件也能加密保存，使用时可恢复到指定位置。'],
      ['我的 Mac 能安装吗？', '当前预发行版仅提供 Apple 芯片版安装包，未经 Apple 公证。可在「关于本机」中查看芯片型号。Intel Mac 暂无对应安装包。'],
    ],
  },
  en: {
    title: 'Stillbox screenshots',
    chapters: [
      {
        title: 'Import',
        copy: 'Drop files into your vault. Keep the originals or move them to Trash once the encrypted copies are verified.',
        src: './screenshots/guide-import-en.png',
        target: [64, 72, 19],
        alt: 'Options to keep the original files or move them to Trash',
      },
      {
        title: 'Preview',
        copy: 'Unlock the vault and choose Preview to see the sunset again without exporting the photo.',
        src: './screenshots/hero-en.png',
        target: null,
        alt: 'Example of a sunset photo preview in the vault',
      },
      {
        title: 'Search',
        copy: 'Forgot where you put a file? Search all folders by name, then click Location to open the folder it lives in.',
        src: './screenshots/guide-search-en.png',
        target: [94.5, 6, 11],
        alt: 'Search results with the location of each matching file',
      },
      {
        title: 'Restore',
        copy: 'Back up your vault to another drive in Settings. On a new Mac, choose Restore from Backup and enter the password you used at backup time.',
        src: './screenshots/guide-restore-en.png',
        target: [62, 51, 20],
        alt: 'Restore from Backup in the vault switcher',
      },
    ],
    privacy: [
      ['Where do my files live?', 'In a folder you choose on your Mac. Stillbox works offline. To move to another Mac, take an encrypted backup with you.'],
      ['Who can see my files?', 'Finder only shows random identifiers. Unlock the vault to see the contents. You can set it to lock when you switch away.'],
      ['Forgot your password?', 'Use the 12-word recovery phrase to reset it while you still have the vault. Keep the phrase separate and back up the vault on another drive.'],
    ],
    questions: [
      ['What happens to the original file?', 'Stillbox keeps the original by default. Only the copy inside the vault is encrypted. Originals, files in Trash and exported copies remain unprotected. Moving a file to Trash does not securely erase it.'],
      ['Which files can I preview?', 'Preview common images, plain text, PDFs and MP4 or WebM videos your system can decode. Images, text and PDFs have a 16 MiB preview limit. You can still encrypt other files and export them when needed.'],
      ['Will it run on my Mac?', 'This pre-release is for Apple silicon only and has not been notarized by Apple. Check your chip in About This Mac. There is no Intel installer yet.'],
    ],
  },
} satisfies Record<Locale, HomeContent>
