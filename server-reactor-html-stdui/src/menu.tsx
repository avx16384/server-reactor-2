/**
 * ContextMenu — dropdown menu with sidecar-based item callbacks.
 *
 * Uses useAction for item clicks + useIsland + <Partial> for partial refresh.
 * Menu open/close is driven by query param (no JS required).
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { ContextMenuProps } from './types.js'
import { contextMenuIdFromTrigger, useContextMenuModel } from './context-menu-model.js'

type ContextMenuBodyProps = ContextMenuProps & { __partialPath: string }

/** Context/dropdown menu with sidecar-based item callbacks */
export function ContextMenu(props: ContextMenuProps): WriterNode {
  const trigger = props.trigger || 'Menu'
  const menuId = contextMenuIdFromTrigger(trigger)
  const partialPath = props.islandPath || `/stdui/menu/${menuId}`
  useIsland(partialPath, {
    render: () => <ContextMenuBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <ContextMenuBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function ContextMenuBody(props: ContextMenuBodyProps): WriterNode {
  const { items, trigger = 'Menu', className } = props
  const model = props.model || useContextMenuModel({ items, trigger })

  return (
    <div class={`stdui-menu ${className || ''}`}>
      <button type="button" onClick={model.toggle} class="stdui-menu-trigger">{model.trigger} {model.isOpen ? '▴' : '▾'}</button>
      {model.isOpen && (
        <div class="stdui-menu-dropdown">
          {model.items.map((item) => {
            if (item.divider) {
              return <div class="stdui-menu-divider" />
            }
            const handler = model.itemHandler(item.label)
            return (
              <button
                type="button"
                class={`stdui-menu-item ${item.disabled ? 'stdui-menu-item-disabled' : ''}`}
                disabled={item.disabled}
                onClick={handler}
              >
                {item.icon && <span class="stdui-menu-icon">{item.icon}</span>}
                {item.label}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
