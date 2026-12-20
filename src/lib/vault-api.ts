import { invoke } from '@tauri-apps/api/core'

export type Entry = {
  id: string
  parent: string | null
  name: string
  is_dir: boolean
  size: number
  created_at: string
}

export type VaultState = {
  screen: 'setup' | 'recovery' | 'login' | 'vault'
  repository: string
  unlocked: boolean
  entries: Entry[]
  recovery_code: string | null
  error: string
  status: string
}

export type PasswordInput = { password: string; confirm: string }
export type RecoveryInput = PasswordInput & { recovery: string }
export type PasswordChange = PasswordInput & { current: string }
export type FolderId = string | null
export type Preview = { kind: 'text' | 'image' | 'video' | 'message' | 'folder'; content: string; name: string }
export type RepositoryScan = { root: string; repositories: string[]; partial: boolean; inaccessible: number }

export const vaultApi = {
  state: () => invoke<VaultState>('get_state'),
  initialize: (input: PasswordInput) => invoke<VaultState>('initialize_vault', { input }),
  finishSetup: () => invoke<VaultState>('finish_setup'),
  unlock: (input: string) => invoke<VaultState>('unlock', { input }),
  lock: () => invoke<VaultState>('lock'),
  recover: (input: RecoveryInput) => invoke<VaultState>('recover_password', { input }),
  changePassword: (input: PasswordChange) => invoke<VaultState>('change_password', { input }),
  regenerateRecovery: () => invoke<string>('regenerate_recovery_key'),
  chooseRepository: () => invoke<VaultState | null>('choose_repository'),
  openRepository: (path: string) => invoke<VaultState>('open_existing_repository', { path }),
  listRecentRepositories: () => invoke<string[]>('list_recent_repositories'),
  findRepositories: () => invoke<RepositoryScan | null>('find_repositories'),
  pickFiles: () => invoke<string[]>('pick_files'),
  pickFolder: () => invoke<string | null>('pick_folder'),
  import: (paths: string[], parent: FolderId, moveOriginals: boolean, expectedRepository: string) =>
    invoke<VaultState>('import_paths', { paths, parent, moveOriginals, expectedRepository }),
  export: (id: string, target: string) => invoke<VaultState>('export_entry', { id, target }),
  pickExportFolder: () => invoke<string | null>('pick_export_folder'),
  pickExportFile: (name: string) => invoke<string | null>('pick_export_file', { name }),
  delete: (id: string) => invoke<VaultState>('delete_entry', { id }),
  createFolder: (name: string, parent: FolderId) => invoke<VaultState>('create_folder', { name, parent }),
  move: (id: string, targetParent: FolderId) => invoke<VaultState>('move_entry', { id, targetParent }),
  preview: (id: string) => invoke<Preview>('preview', { id }),
  openVideo: (id: string) => invoke<string>('get_video_url', { id }),
  closeVideo: (url: string) => invoke<void>('close_video_url', { url }),
}

export function errorMessage(reason: unknown) {
  return reason instanceof Error ? reason.message : String(reason)
}
