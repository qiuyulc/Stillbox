import type { BackendMessage, UiMessage } from './i18n/messages'
import { Channel, invoke } from '@tauri-apps/api/core'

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
  private_view: boolean
  entries: Entry[]
  recovery_code: string | null
  error: UiMessage
  status: BackendMessage | null
}

export type PasswordInput = { password: string; confirm: string }
export type RecoveryInput = PasswordInput & { recovery: string }
export type PasswordChange = PasswordInput & { current: string }
export type FolderId = string | null
export type Preview =
  | { kind: 'text' | 'image' | 'video' | 'pdf' | 'folder'; content: string; name: string }
  | { kind: 'message'; message: BackendMessage; name: string }
export type PdfPageResult = { kind: 'page'; pages: number; image: string } | { kind: 'passwordRequired' | 'wrongPassword' }
export type ImportSource = { path: string; name: string | null }
export type TransferUpdate = {
  cancelId: string | null
  phase: 'preparingImport' | 'encrypting' | 'verifyingImport' | 'finishingImport' | 'trashingOriginals' |
    'preparingRestore' | 'restoringFile' | 'finishingRestore' | 'copyingBackup' | 'verifyingBackup' | 'finishingBackup' | 'restoringBackup'
  name: string | null
  completed: number
  total: number | null
}
type ProgressHandler = (update: TransferUpdate) => void

export type RecentRepository = { path: string; available: boolean }
export type RepositoryScan = { root: string; repositories: string[]; partial: boolean; inaccessible: number }

import type { AppLanguage } from './locales'

let fileDialogLocale: AppLanguage = 'en'
export function setFileDialogLocale(locale: AppLanguage) { fileDialogLocale = locale }

export const vaultApi = {
  state: () => invoke<VaultState>('get_state'),
  initialize: (input: PasswordInput) => invoke<VaultState>('initialize_vault', { input }),
  finishSetup: () => invoke<VaultState>('finish_setup'),
  unlock: (input: string) => invoke<VaultState>('unlock', { input }),
  lock: () => invoke<VaultState>('lock'),
  setPrivateView: (privateView: boolean, expectedRepository: string, password?: string) =>
    invoke<VaultState>('set_private_view', { private: privateView, expectedRepository, password }),
  recover: (input: RecoveryInput) => invoke<VaultState>('recover_password', { input }),
  changePassword: (input: PasswordChange) => invoke<VaultState>('change_password', { input }),
  regenerateRecovery: () => invoke<string>('regenerate_recovery_key'),
  chooseRepository: (relocateFrom?: string) => invoke<VaultState | null>('choose_repository', { relocateFrom, locale: fileDialogLocale }),
  openRepository: (path: string) => invoke<VaultState>('open_existing_repository', { path }),
  listRecentRepositories: () => invoke<RecentRepository[]>('list_recent_repositories'),
  forgetRecentRepository: (path: string) => invoke<RecentRepository[]>('forget_recent_repository', { path }),
  trashRepository: (path: string, expectedRepository: string) =>
    invoke<{ state: VaultState | null; moved: boolean; warning: BackendMessage | null }>('trash_repository', { path, expectedRepository }),
  findRepositories: () => invoke<RepositoryScan | null>('find_repositories', { locale: fileDialogLocale }),
  pickFiles: () => invoke<string[]>('pick_files', { locale: fileDialogLocale }),
  pickFolder: () => invoke<string | null>('pick_folder', { locale: fileDialogLocale }),
  cancelTransfer: (id: string) => invoke<boolean>('cancel_transfer', { id }),
  import: (sources: ImportSource[], parent: FolderId, moveOriginals: boolean, expectedRepository: string, expectedPrivateView: boolean, progress: ProgressHandler) =>
    invoke<VaultState>('import_paths', { sources, parent, moveOriginals, expectedRepository, expectedPrivateView, onProgress: new Channel(progress) }),
  export: (id: string, target: string, expectedRepository: string, expectedPrivateView: boolean, progress: ProgressHandler) =>
    invoke<VaultState>('export_entry', { id, target, expectedRepository, expectedPrivateView, onProgress: new Channel(progress) }),
  pickBackupDirectory: (source: boolean) => invoke<string | null>('pick_backup_directory', { source, locale: fileDialogLocale }),
  backupVault: (parent: string, expectedRepository: string, progress: ProgressHandler) =>
    invoke<string>('backup_vault', { parent, expectedRepository, onProgress: new Channel(progress) }),
  restoreVaultBackup: (source: string, parent: string, progress: ProgressHandler) =>
    invoke<string>('restore_vault_backup', { source, parent, onProgress: new Channel(progress) }),
  pickExportFolder: () => invoke<string | null>('pick_export_folder', { locale: fileDialogLocale }),
  pickExportFile: (name: string) => invoke<string | null>('pick_export_file', { name, locale: fileDialogLocale }),
  delete: (id: string, expectedRepository: string, expectedIds: string[]) =>
    invoke<VaultState>('delete_entry', { id, expectedRepository, expectedIds }),
  deleteMany: (ids: string[], expectedIds: string[], expectedRepository: string, expectedPrivateView: boolean, expectedSourceParent: FolderId) =>
    invoke<VaultState>('delete_entries', { ids, expectedIds, expectedRepository, expectedPrivateView, expectedSourceParent }),
  moveMany: (ids: string[], targetParent: FolderId, expectedRepository: string, expectedPrivateView: boolean, expectedSourceParent: FolderId) =>
    invoke<VaultState>('move_entries', { ids, targetParent, expectedRepository, expectedPrivateView, expectedSourceParent }),
  createFolder: (name: string, parent: FolderId) => invoke<VaultState>('create_folder', { name, parent }),
  rename: (entry: Entry, name: string, expectedRepository: string, expectedPrivateView: boolean) =>
    invoke<VaultState>('rename_entry', { id: entry.id, name, expectedName: entry.name, expectedRepository, expectedPrivateView }),
  move: (id: string, targetParent: FolderId) => invoke<VaultState>('move_entry', { id, targetParent }),
  setEntryPrivate: (id: string, privateView: boolean, expectedRepository: string, expectedIds?: string[]) =>
    invoke<VaultState>('set_entry_private', { id, private: privateView, expectedRepository, expectedIds }),
  photoThumbnail: (id: string) => invoke<string | null>('photo_thumbnail', { id }),
  preview: (id: string) => invoke<Preview>('preview', { id }),
  previewPdfPage: (id: string, page: number, pixels: number, password?: string) =>
    invoke<PdfPageResult>('preview_pdf_page', { id, page, pixels, password }),
  openVideo: (id: string, thumbnail = false) => invoke<string>('get_video_url', { id, thumbnail }),
  closeVideo: (url: string) => invoke<void>('close_video_url', { url }),
}

export { errorMessage } from './i18n/messages'
