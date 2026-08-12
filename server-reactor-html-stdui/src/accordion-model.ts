import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { AccordionItem } from './types.js'

export interface AccordionModelOptions {
  items: AccordionItem[]
  queryParam?: string
  multiple?: boolean
}

export function useAccordionModel(options: AccordionModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const queryParam = options.queryParam || 'acc'
  const multiple = options.multiple ?? true

  function isOpen(index: number): boolean {
    if (query[`${queryParam}_${index}`]) return true
    return options.items[index]?.open ?? false
  }

  function toggle(index: number): void {
    const currentlyOpen = isOpen(index)
    const patch: Record<string, string | null> = {}
    if (!multiple) {
      for (let i = 0; i < options.items.length; i++) patch[`${queryParam}_${i}`] = null
      if (!currentlyOpen) patch[`${queryParam}_${index}`] = '1'
    } else {
      patch[`${queryParam}_${index}`] = currentlyOpen ? null : '1'
    }
    patchQuery(patch)
  }

  return {
    items: options.items,
    queryParam,
    multiple,
    isOpen,
    toggle,
  }
}

export type AccordionModel = ReturnType<typeof useAccordionModel>
