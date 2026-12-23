import { createRoot, hydrateRoot } from 'react-dom/client'
import { Site } from './Site'
import { asLocale, asPageKind } from './types'
import './styles/site.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing site root')
const tree = <Site lang={asLocale(document.documentElement.lang)} page={asPageKind(root.dataset.page)} />
if (root.childElementCount) hydrateRoot(root, tree)
else createRoot(root).render(tree)
