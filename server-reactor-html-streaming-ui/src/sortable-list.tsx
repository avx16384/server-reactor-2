/**
 * SortableList — drag-to-reorder list (vertical or horizontal).
 *
 * Drag-and-drop runs entirely in the browser via useClientFunction. When the
 * user releases the dragged item, the new order is sent to the server through
 * the sidecar __rc() protocol so the onChange / onReorder handlers run on the
 * server without a page reload.
 *
 * The browser functions read context from the global `event` and DOM dataset
 * attributes because the framework renders them as `cf_N()` with no args.
 */

import {
  useEventHandler,
  useIsland,
  useMemo,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { SortableListItem, SortableListProps } from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

type SortableListBodyProps = SortableListProps & { __partialPath: string }

export function SortableList(props: SortableListProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/sortable/${encodeURIComponent(props.queryKey || 'list')}`
  if (props.island === false) {
    return <SortableListBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <SortableListBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <SortableListBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function SortableListBody(props: SortableListBodyProps): WriterNode {
  const {
    items,
    onChange,
    onReorder,
    orientation = 'vertical',
    disabled = false,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-sortable{display:flex;gap:.4rem;list-style:none;margin:0;padding:.4rem;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-family:inherit}
    .stdui-stream-sortable.vertical{flex-direction:column}
    .stdui-stream-sortable.horizontal{flex-direction:row;overflow-x:auto;align-items:stretch}
    .stdui-stream-sortable-item{display:flex;align-items:center;gap:.5rem;background:#fff;border:1px solid #e2e8f0;border-radius:6px;padding:.5rem .65rem;cursor:grab;transition:box-shadow .12s ease,transform .12s ease;user-select:none}
    .stdui-stream-sortable-item:hover{box-shadow:0 2px 6px rgba(15,23,42,.08)}
    .stdui-stream-sortable-item.dragging{opacity:.4;cursor:grabbing}
    .stdui-stream-sortable-item.placeholder{background:#e0f2fe;border-style:dashed;border-color:#0ea5e9}
    .stdui-stream-sortable-handle{color:#94a3b8;font-size:1rem;cursor:grab;line-height:1}
    .stdui-stream-sortable-icon{font-size:1rem}
    .stdui-stream-sortable-text{flex:1;min-width:0}
    .stdui-stream-sortable-label{font-weight:500;font-size:.85rem;color:#0f172a;line-height:1.2}
    .stdui-stream-sortable-desc{font-size:.7rem;color:#64748b;margin-top:.1rem}
    .stdui-stream-sortable-index{font-size:.7rem;color:#94a3b8;background:#f1f5f9;border-radius:4px;padding:.05rem .35rem;min-width:1.4rem;text-align:center}
    .stdui-stream-sortable.disabled .stdui-stream-sortable-item{cursor:default;opacity:.7}
    .stdui-stream-sortable.disabled .stdui-stream-sortable-handle{cursor:default}
  `, { global: true })

  // Self-controlled item order so the island partial re-render keeps the latest
  // arrangement instead of resetting to the props captured at page render.
  const itemsState = useValue(() => items)

  const orderedItems = useMemo(() => itemsState.value, [itemsState.value])

  const handleReorderServer = useEventHandler((args: any) => {
    const orderedIds: string[] = args.orderedIds || []
    if (onReorder) onReorder(orderedIds)
    if (onChange) {
      const map = new Map(itemsState.value.map(item => [item.id, item]))
      const next: SortableListItem[] = []
      for (const id of orderedIds) {
        const item = map.get(id)
        if (item) next.push(item)
      }
      // Append any items that weren't in the ordered list (defensive).
      for (const item of itemsState.value) {
        if (!orderedIds.includes(item.id)) next.push(item)
      }
      itemsState.value = next
      onChange(next)
    }
  }, [!!onReorder, !!onChange])
  const handleReorderId = (handleReorderServer as any).__sidecarId as string | undefined

  const handleDragStart = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    const item = evt.currentTarget as HTMLElement
    const itemId = item.dataset.itemId || ''
    if (item.dataset.disabled === 'true') {
      evt.preventDefault()
      return
    }
    evt.dataTransfer.setData('text/plain', itemId)
    evt.dataTransfer.effectAllowed = 'move'
    item.classList.add('dragging')
  }, {})

  const handleDragEnd = useClientFunction(function () {
    const item = (event as DragEvent).currentTarget as HTMLElement
    if (item) {
      item.classList.remove('dragging')
      item.style.transform = ''
    }
  }, {})

  const handleDragOver = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    const item = evt.currentTarget as HTMLElement
    if (item.dataset.disabled === 'true') return
    evt.preventDefault()
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move'
    // Provide a visual insertion hint by translating the hovered item.
    const list = item.parentElement
    if (!list) return
    const horizontal = list.classList.contains('horizontal')
    const rect = item.getBoundingClientRect()
    const before = horizontal
      ? evt.clientX < rect.left + rect.width / 2
      : evt.clientY < rect.top + rect.height / 2
    item.style.transform = before
      ? (horizontal ? 'translateX(-6px)' : 'translateY(-6px)')
      : (horizontal ? 'translateX(6px)' : 'translateY(6px)')
  }, {})

  const handleDragLeave = useClientFunction(function () {
    const item = (event as DragEvent).currentTarget as HTMLElement
    if (item) item.style.transform = ''
  }, {})

  const handleDrop = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    evt.preventDefault()
    const target = evt.currentTarget as HTMLElement
    target.style.transform = ''
    const draggedId = evt.dataTransfer ? evt.dataTransfer.getData('text/plain') : ''
    if (!draggedId) return
    const targetId = target.dataset.itemId || ''
    if (draggedId === targetId) return
    const list = target.parentElement
    if (!list) return
    const horizontal = list.classList.contains('horizontal')
    const rect = target.getBoundingClientRect()
    const insertBefore = horizontal
      ? evt.clientX < rect.left + rect.width / 2
      : evt.clientY < rect.top + rect.height / 2
    // Build the new ordered id list from the DOM order.
    const itemEls = Array.from(list.querySelectorAll('[data-item-id]')) as HTMLElement[]
    const orderedIds: string[] = []
    for (const el of itemEls) {
      const id = el.dataset.itemId || ''
      if (!id) continue
      if (id === draggedId) continue
      if (id === targetId && insertBefore) orderedIds.push(draggedId)
      orderedIds.push(id)
      if (id === targetId && !insertBefore) orderedIds.push(draggedId)
    }
    __rc(__deps.handlerId, { orderedIds }, __deps.partialPath)
  }, { handlerId: handleReorderId || '', partialPath })

  return (
    <ul class={`${classes['stdui-stream-sortable']} ${classes[orientation]} ${disabled ? classes['disabled'] : ''} ${className || ''}`}>
      {style}
      {orderedItems.map((item, index) => (
        <li
          class={classes['stdui-stream-sortable-item']}
          data-item-id={item.id}
          data-disabled={String(disabled)}
          draggable={!disabled}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <span class={classes['stdui-stream-sortable-handle']}>⋮⋮</span>
          {item.icon && <span class={classes['stdui-stream-sortable-icon']}>{item.icon}</span>}
          <span class={classes['stdui-stream-sortable-text']}>
            <span class={classes['stdui-stream-sortable-label']}>{item.label}</span>
            {item.description && <span class={classes['stdui-stream-sortable-desc']}>{item.description}</span>}
          </span>
          <span class={classes['stdui-stream-sortable-index']}>{index + 1}</span>
        </li>
      ))}
      {orderedItems.length === 0 && (
        <li class={`${classes['stdui-stream-sortable-item']} ${classes['placeholder']}`}>No items to sort</li>
      )}
    </ul>
  )
}
