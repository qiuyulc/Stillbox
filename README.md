# Stillbox

给 Mac 做的本地文件保险箱。把照片、视频和其他文件加密保存，解锁后可以直接预览，不用先导出。无需账号，不上传文件。

简体中文 · [English](README.en.md)

![Stillbox 的文件列表与图片缩略图](docs/screenshots/workspace-zh-CN.png)

## 能做什么

- **锁入文件和文件夹**：默认保留原件。你也可以选择在加密副本校验并保存之后，把原件移到废纸篓。
- **直接预览**：支持 JPG、PNG、WebP、AVIF、MP4、WebM 和常见纯文本。视频分片读取，打开默认静音；PDF、压缩包和安装包等可锁入，需要时恢复明文副本。
- **分开管理**：可以切换仓库。私密目录不出现在普通列表和搜索里，进入时需要重新输入当前仓库密码。
- **备份和锁定**：备份包含整个加密仓库。也可以立即锁定，或设定切离窗口后多久自动锁定。

## 开始使用

目前在 **Apple 芯片 Mac** 上验证过构建，Intel Mac、Windows 和 Linux 尚未验证。如果项目已发布对应的 DMG，打开后把 Stillbox 拖进「应用程序」；也可以[从源码运行](#从源码运行)。

1. 打开 Stillbox，选一个**空目录**创建仓库，设置密码，把 **12 个恢复助记词**另存到安全的地方。
2. 把文件或文件夹拖进列表，或点「锁入文件」「锁入文件夹」。建议先用一份测试文件，选「保留原件」，试一遍锁入和恢复。
3. 单击看信息，双击文件夹进入。想用其他软件打开某个文件，选择「恢复到明文位置」。

**换电脑或恢复仓库：** 到「设置 → 备份保险箱」把加密备份另存到一块磁盘。用「切换仓库 → 从备份恢复」会创建新仓库，不覆盖现有仓库。用**生成备份时的密码**解锁；之后修改原仓库密码，不会改变旧备份。忘记密码可以用助记词重设，但助记词不能替代文件备份。

<details>
<summary>更多截图和使用边界</summary>

![Stillbox 解锁页](docs/screenshots/login-zh-CN.png)
![Stillbox 亮色设置页](docs/screenshots/settings-zh-CN.png)

截图使用示例文件。界面支持中英文、亮暗主题和跟随系统。

普通图片和文本预览上限为 16 MiB，视频能否播放取决于系统解码。私密目录不是独立加密层。留在原处、废纸篓或恢复目录里的明文，不受保险箱保护。

</details>

## 从源码运行

需要 Node.js 24、pnpm、Rust stable 和 [Tauri 2 平台依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

- 运行测试：`cargo test --locked --manifest-path src-tauri/Cargo.toml`
- 生成本地 DMG：`pnpm tauri build --bundles dmg`（默认输出到 `src-tauri/target/release/bundle/dmg/`，不等于已完成 Apple 签名和公证。）

## 许可证

Copyright (c) 2026 qiuyulc

原创代码采用 [GPL-3.0-only](LICENSE)。第三方组件见[第三方许可声明](THIRD_PARTY_NOTICES.md)。
