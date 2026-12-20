import { BrandMark } from '../components/BrandHeader'
import { Button } from '../components/ui/button'

export function LoadingPage({ error, onRetry }: { error: string; onRetry: () => void }) {
  return <main className="center">
    <BrandMark />
    <h1>Stillbox</h1>
    <h2>{error ? '暂时无法读取仓库' : '正在读取仓库'}</h2>
    {error && <><p className="error" role="alert">{error}</p><Button variant="vault" onClick={onRetry}>重试</Button></>}
  </main>
}
