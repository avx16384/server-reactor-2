/**
 * Panel — collapsible container component.
 *
 * Uses useSimpleRequest for collapsed state via query params.
 * No mutation callbacks — purely display/navigation.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { PanelProps } from './types.js'
import { panelIdFromTitle, usePanelModel } from './panel-model.js'

type PanelBodyProps = PanelProps & { __partialPath: string }

/** Collapsible panel container */
export function Panel(props: PanelProps): WriterNode {
  const { title, collapsible = false } = props
  const panelId = panelIdFromTitle(title)
  const partialPath = props.islandPath || `/stdui/panel/${panelId}`
  if (!collapsible) return <PanelBody {...props} __partialPath={partialPath} />
  useIsland(partialPath, {
    render: () => <PanelBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <PanelBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function PanelBody(props: PanelBodyProps): WriterNode {
  const { title, collapsible = false, collapsed = false, children, className } = props
  const model = props.model || usePanelModel({ title, collapsible, collapsed })

  return (
    <div class={`stdui-panel ${className || ''} ${!model.isOpen && model.collapsible ? 'stdui-panel-collapsed' : ''}`}>
      {title && (
        <div class="stdui-panel-header">
          <span class="stdui-panel-title">{title}</span>
          {model.collapsible && (
            <button type="button" onClick={model.toggle} class="stdui-panel-toggle">{model.isOpen ? '▾' : '▸'}</button>
          )}
        </div>
      )}
      {model.isOpen && <div class="stdui-panel-body">{children}</div>}
    </div>
  )
}
