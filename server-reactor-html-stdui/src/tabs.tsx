/**
 * Tabs — server-side tab switching with query-param state.
 *
 * The component is its own Partial island. Tab buttons use server event
 * handlers and query patches, not normal <a href> navigation.
 */

import {
  useIsland,
  type WriterNode,
} from 'server-reactor'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { TabsProps } from './types.js'
import { useTabsModel } from './tabs-model.js'

type TabsBodyProps = TabsProps & { __partialPath: string }

export function Tabs(props: TabsProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/tabs/${encodeURIComponent(props.queryParam || 'tab')}`
  useIsland(partialPath, {
    render: () => <TabsBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <TabsBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function TabsBody(props: TabsBodyProps): WriterNode {
  const { items, queryParam = 'tab', defaultIndex = 0, className } = props
  const model = props.model || useTabsModel({ items, queryParam, defaultIndex })

  const { classes, style } = useCSS(`
    .tabs{font-family:inherit}
    .tabs-bar{display:flex;border-bottom:2px solid #e0e0e0;margin-bottom:1rem}
    .tabs-tab{padding:.5rem 1rem;cursor:pointer;text-decoration:none;color:#666;font-size:.85rem;font-weight:500;border:0;background:transparent;border-bottom:2px solid transparent;margin-bottom:-2px;transition:color .15s,border-color .15s}
    .tabs-tab:hover{color:#667eea}
    .tabs-tab-active{color:#667eea;border-bottom-color:#667eea;font-weight:600}
    .tabs-panel{padding:.5rem 0}
  `)

  return (
    <div class={`${classes.tabs} ${className || ''}`}>
      {style}
      <div class={classes['tabs-bar']} role="tablist">
        {model.items.map((item, i) => (
          <button
            type="button"
            role="tab"
            aria-selected={i === model.activeIndex ? 'true' : 'false'}
            class={i === model.activeIndex
              ? `${classes['tabs-tab']} ${classes['tabs-tab-active']}`
              : classes['tabs-tab']}
            onClick={() => model.activate(i)}
          >
            {item.label}
          </button>
        ))}
      </div>
      <div class={classes['tabs-panel']} role="tabpanel">
        {model.items[model.activeIndex]?.content}
      </div>
    </div>
  )
}
