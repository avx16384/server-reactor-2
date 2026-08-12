import {
  useAction,
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { MenuItemDef } from './types.js'

export interface ContextMenuModelOptions {
  items: MenuItemDef[]
  trigger?: string
}

export function contextMenuIdFromTrigger(trigger = 'Menu'): string {
  return trigger.toLowerCase().replace(/\s+/g, '-')
}

export function useContextMenuModel(options: ContextMenuModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const trigger = options.trigger || 'Menu'
  const menuId = contextMenuIdFromTrigger(trigger)
  const menuKey = `menu_${menuId}`
  const isOpen = query[menuKey] === '1'
  const itemHandlers = new Map<string, any>()

  function toggle(): void {
    patchQuery({ [menuKey]: isOpen ? null : '1' })
  }

  for (const item of options.items) {
    if (item.onClick && !item.divider) {
      const handler = useAction(() => {
        item.onClick!()
        patchQuery({ [menuKey]: null })
      })
      itemHandlers.set(item.label, handler)
    }
  }

  return {
    items: options.items,
    trigger,
    menuId,
    menuKey,
    isOpen,
    toggle,
    itemHandler(label: string): any {
      return itemHandlers.get(label)
    },
  }
}

export type ContextMenuModel = ReturnType<typeof useContextMenuModel>
