import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'

export interface PanelModelOptions {
  title?: string
  collapsible?: boolean
  collapsed?: boolean
}

export function panelIdFromTitle(title?: string): string {
  return title ? title.toLowerCase().replace(/\s+/g, '-') : 'panel'
}

export function usePanelModel(options: PanelModelOptions) {
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const panelId = panelIdFromTitle(options.title)
  const paramKey = `panel_${panelId}`
  const collapsible = !!options.collapsible
  const defaultOpen = !options.collapsed
  const isOpen = collapsible
    ? query[paramKey] !== undefined ? query[paramKey] === '1' : defaultOpen
    : true

  function toggle(): void {
    patchQuery({ [paramKey]: isOpen ? '0' : '1' })
  }

  return {
    panelId,
    paramKey,
    collapsible,
    isOpen,
    toggle,
  }
}

export type PanelModel = ReturnType<typeof usePanelModel>
