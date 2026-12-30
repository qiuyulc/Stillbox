import { Spinner } from '../components/ui/loading'
import type { UiMessage } from '../lib/i18n/messages'
import { useI18n } from '../lib/i18n'
import { Button } from '../components/ui/button'

export function LoadingPage({ error, onRetry }: { error: UiMessage; onRetry: () => void }) {
  const { t, message } = useI18n()
  return <main className="startup-shell" aria-busy={!error}>
    {!error && <Spinner />}
    <h2>{error ? t("暂时无法读取仓库") : t("正在读取仓库")}</h2>
    {error && <><p className="error" role="alert">{message(error)}</p><Button variant="vault" onClick={onRetry}>{t("重试")}</Button></>}
  </main>
}
