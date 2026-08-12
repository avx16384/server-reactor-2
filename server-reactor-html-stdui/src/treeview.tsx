/**
 * TreeView — expandable tree structure with query-param state.
 *
 * Uses useSimpleRequest for expand/collapse state.
 * Optional onSelect callback uses useAction + useIsland + <Partial>.
 */

import { useAction, useIsland, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { TreeViewProps, TreeViewItem } from './types.js'
import { useTreeViewModel } from './treeview-model.js'

type TreeViewBodyProps = TreeViewProps & { __partialPath: string }

/** Expandable tree structure */
export function TreeView(props: TreeViewProps): WriterNode {
  const queryParam = props.queryParam || 'tree'
  const partialPath = props.islandPath || `/stdui/tree/${queryParam}`
  useIsland(partialPath, {
    render: () => <TreeViewBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <TreeViewBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function TreeViewBody(props: TreeViewBodyProps): WriterNode {
  const { data, queryParam = 'tree', onSelect, className } = props
  const model = props.model || useTreeViewModel({ data, queryParam })

  // Register select handler
  const handleSelect = useAction((id: any) => {
    if (onSelect) onSelect(String(id))
  })

  function renderNode(node: TreeViewItem, depth: number): WriterNode {
    const hasChildren = node.children && node.children.length > 0
    const expanded = model.isExpanded(node.id)

    return (
      <div class="stdui-tree-node" style={{ paddingLeft: `${depth * 1.2}rem` }}>
        <div class="stdui-tree-row">
          {hasChildren ? (
            <button type="button" onClick={() => model.toggle(node.id)} class="stdui-tree-toggle">{expanded ? '▾' : '▸'}</button>
          ) : (
            <span class="stdui-tree-toggle stdui-tree-leaf">•</span>
          )}
          {node.icon && <span class="stdui-tree-icon">{node.icon}</span>}
          {onSelect ? (
            <button type="button" class="stdui-tree-label" onClick={() => handleSelect(node.id)}>{node.label}</button>
          ) : (
            <span class="stdui-tree-label">{node.label}</span>
          )}
        </div>
        {hasChildren && expanded && (
          <div class="stdui-tree-children">
            {node.children!.map(child => renderNode(child, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div class={`stdui-tree ${className || ''}`}>
      {model.data.map(node => renderNode(node, 0))}
    </div>
  )
}
