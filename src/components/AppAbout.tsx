import { getVersion } from '@tauri-apps/api/app'
import { openUrl } from '@tauri-apps/plugin-opener'
import { ArrowUpRight, ExternalLink } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useI18n } from '../lib/i18n'
import { Button } from './ui/button'

const RELEASES_URL = 'https://github.com/qiuyulc/Stillbox/releases'

export function AppAbout() {
  const { t } = useI18n()
  const [version, setVersion] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)
  const [openError, setOpenError] = useState(false)

  useEffect(() => {
    let mounted = true
    getVersion().then(value => {
      if (mounted) setVersion(value)
    }).catch(() => {
      if (mounted) setVersion('')
    })
    return () => { mounted = false }
  }, [])

  async function openReleases() {
    setOpening(true)
    setOpenError(false)
    try {
      await openUrl(RELEASES_URL)
    } catch {
      setOpenError(true)
    } finally {
      setOpening(false)
    }
  }

  return <section className="settings-page-section" aria-label={t("关于")}>
    <h2>{t("关于")}</h2>
    <p className="settings-about-version">
      Stillbox <span>{version === null ? '…' : version ? t("版本 {0}", version) : t("版本不可用")}</span>
      <span className="settings-about-author">{t("开发者：{0}", "qiuyulc")}</span>
    </p>
    <div className="settings-page-rows">
      <Button type="button" variant="vault" className="settings-entry" onClick={openReleases} disabled={opening}>
        <ExternalLink size={16} aria-hidden="true" />
        <span><strong>{t("查看发布记录")}</strong><small>{t("在浏览器打开 GitHub 发布页")}</small></span>
        <ArrowUpRight className="settings-entry-chevron" size={14} aria-hidden="true" />
      </Button>
    </div>
    {openError && <p className="error" role="alert">{t("无法打开发布页，请在浏览器访问：")} {RELEASES_URL}</p>}
  </section>
}
