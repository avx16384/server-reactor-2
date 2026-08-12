import type { WriterNode } from 'server-reactor'
import { Button } from './layout.js'

export interface DrawerProps {
  open?: boolean
  title?: string
  onClose?: any
  closeHref?: string
  children?: any
}

export function Drawer({ open, title, onClose, closeHref, children }: DrawerProps): WriterNode {
  if (!open) return null
  return (
    <div class="stdui-drawer-backdrop">
      <aside class="stdui-drawer" role="dialog" aria-modal="true" aria-hidden="false">
        <div class="stdui-drawer-header">
          <h2>{title || 'Details'}</h2>
          {closeHref ? <Button href={closeHref}>Close</Button> : <Button onClick={onClose}>Close</Button>}
        </div>
        <div class="stdui-drawer-body">{children}</div>
      </aside>
    </div>
  )
}
