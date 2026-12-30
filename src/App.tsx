import type { BackendMessage, UiMessage } from './lib/i18n/messages'
import { listen } from '@tauri-apps/api/event'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Route, Routes, useLocation, useNavigate } from 'react-router'
import { I18nProvider } from './lib/I18nProvider'
import { LanguageSelector } from './components/LanguageSelector'
import { useAppPreferences } from './hooks/useAppPreferences'
import { RepositoryDialog } from './components/RepositoryDialog'
import { errorMessage, vaultApi } from './lib/vault-api'
import type { VaultState } from './lib/vault-api'
import { LoadingPage } from './pages/LoadingPage'
import { LoginPage } from './pages/LoginPage'
import { RecoverPage } from './pages/RecoverPage'
import { RecoveryBackupPage } from './pages/RecoveryBackupPage'
import { SetupPage } from './pages/SetupPage'

const VaultPage = lazy(() => import('./pages/VaultPage').then(module => ({ default: module.VaultPage })))

const pageFor = {
  login: '/login',
  setup: '/setup',
  recovery: '/setup/recovery',
  vault: '/vault',
} as const

// Only the read-only startup query can time out and be retried.
async function loadStartupState(): Promise<VaultState> {
  let timeout: number | undefined
  try {
    return await Promise.race([
      vaultApi.state(),
      new Promise<never>((_, reject) => {
        timeout = window.setTimeout(() => reject(new Error('读取仓库超时，请重试。')), 10_000)
      }),
    ])
  } finally {
    window.clearTimeout(timeout)
  }
}

export default function App() {
  const preferences = useAppPreferences()
  return <I18nProvider preference={preferences.language}>
    <AppRoutes preferences={preferences} />
  </I18nProvider>
}

function AppRoutes({ preferences }: { preferences: ReturnType<typeof useAppPreferences> }) {
  const [state, setState] = useState<VaultState | null>(null)
  const [error, setError] = useState<UiMessage>(null)
  const [busy, setBusy] = useState(false)
  const [repositoryPicker, setRepositoryPicker] = useState(false)
  const pending = useRef(false)
  const revision = useRef(0)
  const navigate = useNavigate()
  const { pathname } = useLocation()

  const runSessionAction = useCallback(async (action: () => Promise<VaultState>, propagateError = false) => {
    if (pending.current) return null
    pending.current = true
    const request = ++revision.current
    setBusy(true)
    setError(null)
    try {
      const next = await action()
      if (request !== revision.current) return null
      setState(next)
      return next
    } catch (reason) {
      if (request !== revision.current) return null
      if (propagateError) throw reason
      setError(errorMessage(reason))
      return null
    } finally {
      pending.current = false
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    let disposed = false
    const subscription = listen<VaultState>('vault-focus-locked', ({ payload }) => {
      if (disposed || payload.unlocked || payload.screen !== 'login') return
      revision.current++
      setRepositoryPicker(false)
      setError(null)
      setState(payload)
    }).catch(() => undefined)
    const completion = listen<BackendMessage>('vault-transfer-ended', ({ payload }) => {
      if (disposed) return
      setState(previous => previous?.screen === 'login' ? { ...previous, status: payload } : previous)
      setError(previous => previous && typeof previous !== 'string' && previous.code === 'transfer_locked' ? null : previous)
    }).catch(() => undefined)
    return () => {
      disposed = true
      void subscription.then(unlisten => unlisten?.())
      void completion.then(unlisten => unlisten?.())
    }
  }, [])

  useEffect(() => { void runSessionAction(loadStartupState) }, [runSessionAction])

  function clearError() {
    setError(null)
    setState(previous => previous ? { ...previous, error: null } : previous)
  }

  async function changeRepository(action: () => Promise<VaultState | null>) {
    const next = await action()
    if (!next) return false
    revision.current++
    setError(null)
    setState(next)
    navigate(pageFor[next.screen], { replace: true })
    return true
  }

  if (!state) return <LoadingPage error={error} onRetry={() => { void runSessionAction(loadStartupState) }} />

  // Routes describe the screen, never grant access. Only a fresh backend
  // snapshot with an unlocked session may mount the workspace.
  const screen = state.screen === 'vault' && !state.unlocked ? 'login' : state.screen
  const workspacePath = state.private_view ? '/vault/private' : '/vault'
  const redirect = <Navigate to={screen === 'vault' ? workspacePath : pageFor[screen]} replace />
  const message = error || state.error
  const workspaceRevision = revision.current
  const acceptWorkspaceState = (next: VaultState) => {
    if (workspaceRevision !== revision.current) return
    setState(previous => previous?.screen === 'vault' && previous.unlocked &&
      next.screen === 'vault' && next.unlocked && previous.repository === next.repository && previous.private_view === next.private_view ? next : previous)
  }

  const workspace = screen === 'vault' ? (
    <Suspense fallback={<LoadingPage error="" onRetry={() => { void runSessionAction(loadStartupState) }} />}>
      <VaultPage key={state.repository + workspacePath} state={error ? { ...state, error } : state} onState={acceptWorkspaceState}
        preferences={preferences} sessionBusy={busy || repositoryPicker} onChoose={() => setRepositoryPicker(true)} onLock={() => { void runSessionAction(vaultApi.lock) }}
        onSetPrivate={async (value, password) => {
          const changed = await runSessionAction(() => vaultApi.setPrivateView(value, state.repository, password), value)
          if (changed) navigate(changed.private_view ? '/vault/private' : '/vault', { replace: true })
          return Boolean(changed)
        }} />
    </Suspense>
  ) : redirect

  return <>
    <Routes>
      <Route path="/login" element={screen === 'login' ? (
        <LoginPage key={state.repository} error={message} status={state.status} busy={busy}
          languageControl={<LanguageSelector value={preferences.language}
            update={preferences.updateLanguage} loading={preferences.loading} />}
          onUnlock={password => { void runSessionAction(() => vaultApi.unlock(password)) }}
          onRecover={() => { clearError(); navigate('/recover', { replace: true }) }}
          onChoose={() => setRepositoryPicker(true)} />
      ) : redirect} />
      <Route path="/recover" element={screen === 'login' ? (
        <RecoverPage key={state.repository} error={message} busy={busy}
          onBack={() => { clearError(); navigate('/login', { replace: true }) }}
          onSubmit={async input => {
            const next = await runSessionAction(() => vaultApi.recover(input))
            if (next?.screen === 'login') navigate('/login', { replace: true })
          }} />
      ) : redirect} />
      <Route path="/setup" element={screen === 'setup' ? (
        <SetupPage key={state.repository} repository={state.repository} error={message} busy={busy}
          onChoose={() => setRepositoryPicker(true)}
          onSubmit={input => { void runSessionAction(() => vaultApi.initialize(input)) }} />
      ) : redirect} />
      <Route path="/setup/recovery" element={screen === 'recovery' ? (
        <RecoveryBackupPage phrase={state.recovery_code ?? ''} error={message} busy={busy}
          onDone={() => { void runSessionAction(vaultApi.finishSetup) }} />
      ) : redirect} />
      <Route path="/vault/*" element={pathname === workspacePath || pathname === '/vault/settings' ? workspace : redirect} />
      <Route path="*" element={redirect} />
    </Routes>
    {(pathname === '/setup' || pathname === '/recover') && (screen === 'setup' || screen === 'login') && <LanguageSelector compact
      value={preferences.language} update={preferences.updateLanguage} loading={preferences.loading} />}
    {repositoryPicker && screen !== 'recovery' && <RepositoryDialog current={state.repository}
      onClose={() => setRepositoryPicker(false)} listRecent={vaultApi.listRecentRepositories}
      scan={vaultApi.findRepositories} choose={path => changeRepository(() => vaultApi.chooseRepository(path))}
      forget={vaultApi.forgetRecentRepository}
      open={path => changeRepository(() => vaultApi.openRepository(path))}
      trash={async path => {
        const result = await vaultApi.trashRepository(path, state.repository)
        if (result.state) {
          const next = result.state
          await changeRepository(async () => next)
        }
        return result
      }}
      restore={async (source, parent, progress) => {
        const before = revision.current
        const path = await vaultApi.restoreVaultBackup(source, parent, progress)
        if (revision.current !== before) return false
        return changeRepository(async () => {
          const restored = await vaultApi.openRepository(path)
          return { ...restored, status: { code: 'backup_restored' } }
        })
      }} />}
  </>
}
