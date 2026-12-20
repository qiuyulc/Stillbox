import { useI18n } from '../lib/i18n'
export function BrandMark() {
  return <div className="logo"><img src="/secret-vault-mark.svg" alt="" width={20} height={20} /></div>
}

export function BrandHeader({ compact = false }: { compact?: boolean }) {
  const { t } = useI18n()
  return <div className="logoLine"><BrandMark /><div><b>Stillbox</b>{!compact && <small>{t("本地加密文件保险箱")}</small>}</div></div>
}
