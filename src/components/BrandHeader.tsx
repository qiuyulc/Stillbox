export function BrandMark() {
  return <div className="logo"><img src="/secret-vault-mark.svg" alt="" width={20} height={20} /></div>
}

export function BrandHeader() {
  return <div className="logoLine"><BrandMark /><div><b>Stillbox</b><small>本地加密文件保险箱</small></div></div>
}
