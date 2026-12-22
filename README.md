# Stillbox

给 Mac 做的本地文件保险箱。把照片、视频和其他文件加密保存，在保险箱里直接预览支持的文件格式，不必先导出明文副本。无需账号，不上传文件。

简体中文 · [English](README.en.md)

**[下载 Stillbox v0.1.5](https://github.com/qiuyulc/Stillbox/releases/tag/v0.1.5)** · [查看所有版本](https://github.com/qiuyulc/Stillbox/releases)

仅适用于 Apple 芯片 Mac（arm64）。此版本为预发行版，未经 Apple 公证。在发布页的 **Assets** 下下载 `Stillbox_0.1.5_aarch64.dmg`；`Source code` 不是安装包。

![Stillbox 的文件列表与图片缩略图](docs/screenshots/workspace-zh-CN.png)

> **验证环境：** 在一台 MacBook Pro（Apple M3 Pro，macOS 15.3.1）上通过了本地构建和自动化测试。其他机型和平台尚未验证。

## 适合什么场景

- **单独锁住一些文件。** 把证件扫描件、合同、照片或视频从日常文件夹里分开，锁定后需要密码才能查看。
- **不导出也能看。** 经常要翻看的图片、PDF、纯文本或受支持的视频，可以在保险箱里直接预览。
- **离线留一份备份。** 把加密备份放到另一块盘，需要时恢复成一个新仓库。

## 快速开始

如果你拿到的是与源码对应的 **Apple 芯片（arm64）DMG**，打开后把 Stillbox 拖进「应用程序」。没有安装包时可[从源码运行](#从源码运行)。本地测试包可能未经过 Apple 公证。

1. **创建仓库。** 选一个空文件夹，设置密码，把 **12 个恢复助记词**存到安全的地方，不要和仓库放在一起。
2. **锁入一份测试文件。** 拖到文件列表，或点「锁入文件」。先选「保留原件」，再试一次预览和恢复。
3. **管理和恢复文件。** 单击查看信息，双击进入文件夹；右键可重命名或移动。要用其他应用打开某个文件，选「恢复到明文位置」并指定输出位置。

## 日常使用

- **预览。** 支持常见图片、纯文本、PDF 和 MP4／WebM。图片、文本和 PDF 的内存预览上限为 16 MiB。macOS 使用系统 PDFKit 预览，支持带打开密码的 PDF、翻页和缩放，无需插件或联网。视频分片读取、默认静音，能否播放取决于系统解码。压缩包、安装包等仍能锁入，但不提供内置预览。
- **分开存放。** 可以建立和切换多个仓库。同一仓库内的「私密目录」不出现在普通列表和搜索里，进入时要重新输入当前仓库的密码。它不是第二层加密。
- **锁定。** 可以手动锁定，也可以在设置里选择离开窗口多久后自动锁定。
- **原件。** 锁入默认保留原件；也可选择在加密副本校验并保存后将原件移到废纸篓。移到废纸篓不是安全擦除。留在原位置、废纸篓或恢复目录里的明文不受保险箱保护。

## 加密方式与保护边界

Stillbox 使用**信封加密**。每个仓库生成一把随机的 **256 位数据密钥**，用 **XChaCha20-Poly1305** 加密文件内容和包含文件名的索引。大文件分块加密，每块都会在解密时校验完整性。见[存储源码](src-tauri/src/vault_storage.rs)。

登录密码和 **12 个恢复助记词**分别使用独立的随机盐，通过 **Argon2id** 派生密钥，各自加密同一把数据密钥。仓库保存的是加密后的数据密钥，而不是明文密码或助记词。改密码不需要重新加密所有文件。见[密钥管理源码](src-tauri/src/vault_auth.rs)。

**保护范围仅限保险箱中的加密副本。** 留在普通文件夹、废纸篓或导出位置的明文不受保护；同一个仓库里的「私密目录」也不是第二层加密。Stillbox 不是整盘加密，不用于防护已经被恶意软件控制的设备。以上说明描述的是实现，不是独立安全审计结论。

## 备份与恢复

用「设置 → 备份保险箱」把完整的加密备份存到另一块盘。用「切换仓库 → 从备份恢复」创建新仓库，不会覆盖旧仓库；用**制作备份时的密码**解锁。后来在原仓库里改密码或重置助记词，不会更新旧备份里的凭据。

助记词能重置**仍然存在的仓库**的密码，不能找回已丢失或已删除的仓库文件。

<details>
<summary>更多截图</summary>

![Stillbox 解锁页](docs/screenshots/login-zh-CN.png)
![Stillbox 亮色设置页](docs/screenshots/settings-zh-CN.png)

截图均使用示例文件。支持中英文、亮色、暗色和跟随系统。

</details>

## 从源码运行

需要 Node.js 24、pnpm、Rust stable 和 [Tauri 2 平台依赖](https://v2.tauri.app/start/prerequisites/)。

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

- 测试：`cargo test --locked --manifest-path src-tauri/Cargo.toml`
- 本地构建：`pnpm tauri build --bundles dmg`，默认输出到 `src-tauri/target/release/bundle/dmg/`；本地构建不等于已完成 Apple 开发者签名和公证。

## 许可证

Copyright (c) 2026 qiuyulc

原创代码采用 [GPL-3.0-only](LICENSE)。第三方组件见[第三方许可声明](THIRD_PARTY_NOTICES.md)。
