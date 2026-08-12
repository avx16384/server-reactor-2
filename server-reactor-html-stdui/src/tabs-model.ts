import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { WriterNode } from 'server-reactor'

export interface TabsModelItem {
  label: string
  content: WriterNode
}

export interface TabsModelOptions {
  items: TabsModelItem[]
  queryParam?: string
  defaultIndex?: number
}

export function useTabsModel(options: TabsModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const queryParam = options.queryParam || 'tab'
  const defaultIndex = options.defaultIndex || 0
  const parsedIndex = Number.parseInt(query[queryParam] as string, 10)
  const requestedIndex = Number.isFinite(parsedIndex) ? parsedIndex : defaultIndex
  const activeIndex = Math.min(
    Math.max(requestedIndex, 0),
    Math.max(options.items.length - 1, 0)
  )

  function activate(index: number): void {
    req.query = { ...(req.query || {}), [queryParam]: String(index) }
    patchQuery({ [queryParam]: index })
  }

  return {
    items: options.items,
    queryParam,
    activeIndex,
    activate,
  }
}

export type TabsModel = ReturnType<typeof useTabsModel>
