# Stillbox 开发与交接

## 换模型时怎么开始

在仓库根目录打开项目。用下面这段话启动任务，将方括号替换成真实目标。没有历史聊天也可以开始。

> 先读 AGENTS.md、HANDOFF.md 和 CONTRIBUTING.md，检查工作区、暂存区及未跟踪文件。本次只做 [目标]，验收条件是 [可观察结果]。保留 [不得改变的行为]。先简述相关实现和验证方式，再完成授权范围内的修改。交付时列出运行过的检查、结果和未验证项。

[AGENTS.md](AGENTS.md) 维护长期规则，[HANDOFF.md](HANDOFF.md) 只记录当前进度和已经做出的决定。换电脑或换克隆前确认这些文件及关联源码都在目标工作区。仅切换模型不会把本地文件同步到远程。

工具入口只引用主规范，避免维护多个副本。对应的机制可查阅 [Claude Code 的 CLAUDE.md](https://code.claude.com/docs/en/memory)、[Gemini CLI 的 GEMINI.md](https://geminicli.com/docs/cli/gemini-md/)、[Cursor 的项目规则](https://cursor.com/docs/context/rules) 和 [GitHub Copilot 的仓库指令](https://docs.github.com/en/copilot/how-tos/configure-custom-instructions/add-repository-instructions)。工具版本、工作目录和信任设置会影响加载。首次切换可让模型指出弹窗组件路径、当前已发布版本和本次不能动的范围，检查它是否确实读到了项目规则。

## 选择验证方式

首次搭建按 [README.md](README.md) 准备 Node.js 24、pnpm、Rust stable 和 Tauri 依赖，运行 `pnpm install --frozen-lockfile`。以下命令均在仓库根目录运行。

| 场景 | 运行内容 | 还要验证 |
| --- | --- | --- |
| 快速检查项目规范 | `pnpm check:rules` | 查看具体违规文件、消息和行号 |
| 前端修改 | `pnpm test`、`pnpm build` | `pnpm tauri dev` 用测试仓库检查相关交互，或明确标注使用模拟 IPC 的覆盖范围 |
| 后端修改 | `cargo test --locked --manifest-path src-tauri/Cargo.toml`、`cargo clippy --locked --manifest-path src-tauri/Cargo.toml --all-targets -- -D warnings` | 用临时目录复现成功、失败和中断，检查原件、索引和残留文件 |
| 跨端改动或交付前 | `pnpm check` | 包含前端测试、生产构建、Rust Clippy 和测试。另行验证原生交互、安装包和官网 |
| 官网与指南 | 首次 `pnpm --dir website install --frozen-lockfile`，再 `pnpm --dir website build`、`pnpm check:rules` | 构建前先确认 `docs/` 无需保留的手工改动。检查中英文首页与指南，连同源文件提交生成物 |
| 仅维护文档 | `git diff --check`，涉及下载或版本时加 `pnpm check:rules` | 检查相对链接、命令和描述与实现是否一致 |

`tests/standards.test.mjs` 检查常见违规，`tests/messages.test.mjs` 检查后端消息和翻译，`tests/vault.test.mjs` 覆盖列表逻辑。静态检查能识别部分源码模式，无法判断所有动态文案、运行时安全性或界面布局。当前检查在本地运行，未启用强制提交钩子。

## 常见改动的验收示例

- **新建确认框**。从 [删除确认框](src/components/vault/DeleteDialog.tsx) 和 [公共弹窗](src/components/ui/compact-dialog.tsx) 开始。检查中英文长文件名、深浅主题、默认取消、键盘切换、鼠标无蓝框、操作中防重复提交、失败后可重试。
- **新增传输提示**。先检查 [消息枚举](src-tauri/src/messages.rs) 和 [翻译测试](tests/messages.test.mjs)。切换语言后已有提示能更新，名为「设置」或含 `{count}` 的文件名保持原样。传输锁定后不能重新展示文件列表。
- **更改文件写入**。用合成文件检查目标已存在、目录不可写、来源在中途变化、传输中锁定、索引提交失败。说明写入何时生效、失败如何恢复、哪些临时文件允许清理。只在实际覆盖过的情形上作结论。

## 打包与发布

本地验证、提交代码、推送 GitHub、发布安装包分别按用户授权执行。版本和下载链接分开维护。

1. 修改应用版本时同步 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock` 的 `secret_vault` 项和 `src-tauri/tauri.conf.json`。日常开发不自动升版。
2. 本地打包使用 `pnpm tauri build --bundles app,dmg`。检查 DMG 内应用版本、架构和签名，运行 `hdiutil verify`，实际挂载检查。保留 Stillbox 卷名、660 × 400 的窗口、128px 图标，左侧 Stillbox 位置为 (180, 170)，右侧 Applications 为 (480, 170)。只拷贝应用和快捷方式会丢失 Finder 布局。不要将旧镜像、测试数据或签名凭据放入新包。
3. 获准公开发布时，准备双语说明与 SHA-256。更新 `website/src/release.ts` 的 `publishedVersion`、两份 README 和四个静态页面。先在本机构建验证，检查待提交列表，不把 DMG 提交到 Git。
4. 确认标签指向已验证提交。上传 DMG 至对应 Release，核对预发行标记、公证状态和下载文件校验值，确认资产可公开下载后再推送包含新链接的 `main`。检查 GitHub Pages 部署和四个页面的下载链接。若只验证本地包，公开链接继续指向已有发行版。

## 交接模板

工作中途换模型时，用以下项目更新 HANDOFF.md，删掉过时状态。用相对路径和可重跑的命令，避免依赖个人机器上的临时文件。

- 当前目标、验收条件、已确认的范围限制
- 基线提交、已完成改动、需要保留的本地工作
- 已运行的命令及结果，真实环境与模拟验证分别记录
- 尚未验证的风险、下一步和需要用户决定的事项

不要把临时上下文、原始日志、实际文件名、个人路径和任何凭据写入交接记录。
