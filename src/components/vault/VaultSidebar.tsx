import { ArrowRightLeft, FolderLock, KeyRound, LockKeyhole, RefreshCw } from 'lucide-react'
import { BrandHeader } from '../BrandHeader'
import { RepositoryPath } from '../RepositoryPath'
import { Button } from '../ui/button'

export function VaultSidebar({ repository, choose, changePassword, resetRecovery, lock }: {
  repository: string
  choose: () => void
  changePassword: () => void
  resetRecovery: () => void
  lock: () => void
}) {
  return <aside>
    <BrandHeader />
    <div className="nav active"><FolderLock size={15} /> 文件保险箱</div>
    <div className="sideBottom">
      <small>当前仓库</small>
      <RepositoryPath key={repository} path={repository} />
      <Button variant="vault" className="icon-label" onClick={choose}><ArrowRightLeft size={14} aria-hidden="true" />切换仓库</Button>
      <Button variant="vault" className="icon-label" onClick={changePassword}><KeyRound size={14} aria-hidden="true" />修改密码</Button>
      <Button variant="vault" className="icon-label" onClick={resetRecovery}><RefreshCw size={14} aria-hidden="true" />重置恢复助记词</Button>
      <Button variant="vault" className="icon-label" onClick={lock}><LockKeyhole size={14} aria-hidden="true" />立即锁定</Button>
    </div>
  </aside>
}
