import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { TreeViewItem } from './types.js'

export interface TreeViewModelOptions {
  data: TreeViewItem[]
  queryParam?: string
}

export function useTreeViewModel(options: TreeViewModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const queryParam = options.queryParam || 'tree'

  function isExpanded(nodeId: string): boolean {
    return query[`${queryParam}_${nodeId}`] === '1'
  }

  function toggle(nodeId: string): void {
    const key = `${queryParam}_${nodeId}`
    patchQuery({ [key]: query[key] === '1' ? null : '1' })
  }

  return {
    data: options.data,
    queryParam,
    isExpanded,
    toggle,
  }
}

export type TreeViewModel = ReturnType<typeof useTreeViewModel>
