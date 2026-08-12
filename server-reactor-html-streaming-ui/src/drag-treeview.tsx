/**
 * DragTreeView — tree with drag-and-drop reorder/nesting.
 *
 * Drag logic runs entirely in the browser via useClientFunction. When a node
 * is dropped, the new structure is reported back through the sidecar __rc()
 * protocol so onMove/onChange handlers run server-side without a reload.
 */

import {
  useIsland,
  useParameterizedEventHandler,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { DragTreeNode, DragTreeViewProps } from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

type DragTreeBodyProps = DragTreeViewProps & { __partialPath: string }

export function DragTreeView(props: DragTreeViewProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/tree/${encodeURIComponent(props.queryKey || 'tree')}`
  if (props.island === false) {
    return <DragTreeBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <DragTreeBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <DragTreeBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

interface FlattenedNode {
  id: string
  parentId: string | null
  depth: number
}

function flattenTree(nodes: DragTreeNode[], parentId: string | null = null, depth = 0): FlattenedNode[] {
  const out: FlattenedNode[] = []
  for (const node of nodes) {
    out.push({ id: node.id, parentId, depth })
    if (node.children && node.children.length > 0) {
      out.push(...flattenTree(node.children, node.id, depth + 1))
    }
  }
  return out
}

function DragTreeBody(props: DragTreeBodyProps): WriterNode {
  const {
    nodes,
    onMove,
    onChange,
    nesting = true,
    reordering = true,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-tree{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:.4rem;max-height:420px;overflow:auto}
    .stdui-stream-tree-node{display:flex;align-items:center;gap:.35rem;padding:.3rem .45rem;border-radius:6px;cursor:pointer;user-select:none;font-size:.84rem;color:#0f172a;transition:background .1s ease}
    .stdui-stream-tree-node:hover{background:#f1f5f9}
    .stdui-stream-tree-node.dragging{opacity:.45;background:#e0f2fe}
    .stdui-stream-tree-node.drag-over{background:#dbeafe;outline:2px dashed #0ea5e9;outline-offset:-2px}
    .stdui-stream-tree-twisty{width:1rem;height:1rem;display:inline-grid;place-items:center;color:#64748b;font-size:.65rem;flex:none}
    .stdui-stream-tree-icon{flex:none;width:1.1rem;text-align:center;font-size:.85rem}
    .stdui-stream-tree-label{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .stdui-stream-tree-meta{color:#94a3b8;font-size:.7rem;flex:none}
    .stdui-stream-tree-children{margin-left:.85rem;border-left:1px solid #e2e8f0;padding-left:.3rem}
  `, { global: true })

  // Shared DOM id prefix: used both by rendered nodes (id=prefix+nodeId) and
  // by the client-side toggle handler (document.getElementById(prefix+nodeId)).
  // Declared once so the handler deps and the rendered nodes always agree.
  const prefix = `stdui-stream-tree-${Math.random().toString(36).slice(2, 8)}-`

  // Self-controlled node state so the island partial re-render keeps the latest
  // tree instead of resetting to the props captured at page render.
  const nodesState = useValue(() => nodes)

  const handleMoveServer = useParameterizedEventHandler((args: any) => {
    if (onMove) onMove(args.nodeId, args.newParentId, args.newIndex)
    if (onChange) {
      const next = moveNode(nodesState.value, args.nodeId, args.newParentId, args.newIndex)
      nodesState.value = next
      onChange(next)
    }
  }, [!!onMove, !!onChange])
  const handleMoveId = (handleMoveServer as any).__sidecarId as string | undefined

  // Client-side expand/collapse (no server round-trip).
  const handleToggle = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const nodeId = btn.dataset.nodeId || ''
    const node = document.getElementById(__deps.prefix + nodeId)
    if (!node) return
    // Children are rendered as the node's following sibling, not a child:
    // <span><div id=prefix+id …>…</div><div data-children>…</div></span>
    const children = node.nextElementSibling && node.nextElementSibling.hasAttribute('data-children')
      ? node.nextElementSibling
      : node.querySelector(':scope > [data-children]')
    if (children) {
      const hidden = (children as HTMLElement).style.display === 'none'
      ;(children as HTMLElement).style.display = hidden ? '' : 'none'
      btn.textContent = hidden ? '▾' : '▸'
    }
  }, { prefix })

  const handleDragStart = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    const node = evt.currentTarget as HTMLElement
    node.classList.add('dragging')
    evt.dataTransfer.setData('text/plain', node.dataset.nodeId || '')
    evt.dataTransfer.effectAllowed = 'move'
  }, {})

  const handleDragEnd = useClientFunction(function () {
    const node = (event as DragEvent).currentTarget as HTMLElement
    if (node) node.classList.remove('dragging')
  }, {})

  const handleDragOver = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    evt.preventDefault()
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move'
    const node = evt.currentTarget as HTMLElement
    if (node && node.dataset.nodeId) node.classList.add('drag-over')
  }, {})

  const handleDragLeave = useClientFunction(function () {
    const node = (event as DragEvent).currentTarget as HTMLElement
    if (node) node.classList.remove('drag-over')
  }, {})

  const handleDrop = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    evt.preventDefault()
    const target = evt.currentTarget as HTMLElement
    target.classList.remove('drag-over')
    const draggedId = evt.dataTransfer.getData('text/plain')
    const targetId = target.dataset.nodeId || ''
    if (!draggedId || draggedId === targetId) return
    // Drop mode: append as last child of the target when nesting is allowed,
    // otherwise reorder as sibling.
    const asChild = __deps.nesting === true
    const newParentId = asChild ? targetId : (target.dataset.parentId || null)
    // Children container is the node's following sibling (see handleToggle).
    const childContainer = target.nextElementSibling && target.nextElementSibling.hasAttribute('data-children')
      ? target.nextElementSibling
      : target.querySelector(':scope > [data-children]')
    const container = asChild
      ? childContainer
      : target.parentElement && target.parentElement.parentElement
        ? target.parentElement.parentElement.querySelector(':scope > [data-children]')
        : null
    let newIndex = 0
    if (container) {
      const kids = Array.from(container.querySelectorAll('[data-node-id]')).filter(
        (el: Element) => (el as HTMLElement).dataset.nodeId !== draggedId
      ) as HTMLElement[]
      const dropY = evt.clientY
      for (let i = 0; i < kids.length; i++) {
        const rect = kids[i].getBoundingClientRect()
        if (dropY < rect.top + rect.height / 2) { newIndex = i; break }
        newIndex = i + 1
      }
    }
    __rc(__deps.handlerId, { nodeId: draggedId, newParentId, newIndex }, __deps.partialPath)
  }, { handlerId: handleMoveId || '', partialPath, nesting: !!nesting })

  const flat = flattenTree(nodesState.value)

  const renderNode = (node: DragTreeNode, depth: number, parentId: string | null): WriterNode => {
    const hasChildren = !!node.children && node.children.length > 0
    return (
      <div
        id={prefix + node.id}
        class={classes['stdui-stream-tree-node']}
        data-node-id={node.id}
        data-parent-id={parentId || ''}
        draggable={node.locked ? undefined : 'true'}
        style={`padding-left:${depth * 14 + 6}px`}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        {hasChildren ? (
          <button type="button" class={classes['stdui-stream-tree-twisty']} data-node-id={node.id} onClick={handleToggle}>▾</button>
        ) : (
          <span class={classes['stdui-stream-tree-twisty']} />
        )}
        {node.icon ? <span class={classes['stdui-stream-tree-icon']}>{node.icon}</span> : null}
        <span class={classes['stdui-stream-tree-label']}>{node.label}</span>
        {node.meta ? <span class={classes['stdui-stream-tree-meta']}>{node.meta}</span> : null}
      </div>
    )
  }

  const renderChildren = (node: DragTreeNode, depth: number, parentId: string): WriterNode => (
    <div class={classes['stdui-stream-tree-children']} data-children="">
      {node.children!.map(child => (
        <span>
          {renderNode(child, depth, parentId)}
          {child.children && child.children.length > 0 ? renderChildren(child, depth + 1, child.id) : null}
        </span>
      ))}
    </div>
  )

  return (
    <div class={`stdui-stream-tree ${className || ''}`}>
      {style}
      {nodesState.value.map(node => (
        <span>
          {renderNode(node, 0, null)}
          {node.children && node.children.length > 0 ? renderChildren(node, 1, node.id) : null}
        </span>
      ))}
    </div>
  )
}

function moveNode(nodes: DragTreeNode[], nodeId: string, newParentId: string | null, newIndex: number): DragTreeNode[] {
  // Find and remove the node from its current position.
  let removed: DragTreeNode | null = null
  const remove = (list: DragTreeNode[]): DragTreeNode[] => {
    const out: DragTreeNode[] = []
    for (const n of list) {
      if (n.id === nodeId) { removed = n; continue }
      if (n.children && n.children.length > 0) n.children = remove(n.children)
      out.push(n)
    }
    return out
  }
  const cleaned = remove(nodes)
  if (!removed) return nodes
  // Re-insert at the new location.
  if (newParentId === null) {
    cleaned.splice(Math.max(0, Math.min(newIndex, cleaned.length)), 0, removed)
    return cleaned
  }
  const insert = (list: DragTreeNode[]): boolean => {
    for (const n of list) {
      if (n.id === newParentId) {
        if (!n.children) n.children = []
        n.children.splice(Math.max(0, Math.min(newIndex, n.children.length)), 0, removed!)
        return true
      }
      if (n.children && insert(n.children)) return true
    }
    return false
  }
  insert(cleaned)
  return cleaned
}
