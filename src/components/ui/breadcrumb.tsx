import { ChevronRight } from 'lucide-react'
import { Button } from './button'

type Crumb = {
  id: string | null
  label: string
}

export function Breadcrumb({ items, onNavigate }: { items: readonly Crumb[]; onNavigate: (id: string | null) => void }) {
  return (
    <nav aria-label="目录路径" data-slot="breadcrumb" className="folder-breadcrumb">
      <ol>
        {items.map((item, index) => (
          <li key={item.id ?? 'root'}>
            {index > 0 && <ChevronRight size={13} className="breadcrumb-separator" aria-hidden="true" />}
            {index === items.length - 1
              ? <span className="breadcrumb-current" aria-current="location" title={item.label}>{item.label}</span>
              : <Button variant="vault" className="breadcrumb-link" title={item.label} onClick={() => onNavigate(item.id)}>{item.label}</Button>}
          </li>
        ))}
      </ol>
    </nav>
  )
}
