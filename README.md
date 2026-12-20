# Stillbox

本地加密文件保险箱，基于 Tauri、Rust 和 React。

## 本地开发

```bash
pnpm install --frozen-lockfile
pnpm tauri dev
```

## 前端结构

- `src/App.tsx`：应用路由、仓库切换和后端会话状态。只有后端确认已解锁，工作区才会挂载。
- `src/pages/`：登录、仓库初始化、助记词备份、找回密码和文件工作区。
- `src/components/vault/`：工作区侧栏、文件列表、预览和操作菜单。
- `src/hooks/useVaultWorkspace.ts`：选中、目录导航、预览和文件操作的交互状态。
- `src/lib/vault-api.ts`：带类型的 Tauri 命令接口。

使用 React Router 的内存路由，页面切换不依赖服务器 URL，密码、助记词和仓库路径也不需要放进路由。

## Recommended IDE Setup

- [VS Code](https://code.visualstudio.com/) + [Tauri](https://marketplace.visualstudio.com/items?itemName=tauri-apps.tauri-vscode) + [rust-analyzer](https://marketplace.visualstudio.com/items?itemName=rust-lang.rust-analyzer)
