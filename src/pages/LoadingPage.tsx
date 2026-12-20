import { useI18n } from '../lib/i18n'
import { BrandMark } from '../components/BrandHeader'
import { Button } from '../components/ui/button'

export function LoadingPage({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { t, message } = useI18n()
  return <main className="center">
    <BrandMark />
    <h1>Stillbox</h1>
    <h2>{error ? t("暂时无法读取仓库") : t("正在读取仓库")}</h2>
    {error && <><p className="error" role="alert">{message(error)}</p><Button variant="vault" onClick={onRetry}>{t("重试")}</Button></>}
  </main>
}
