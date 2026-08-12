/**
 * Dashboard — draggable widget grid with client-side reorder/resize.
 *
 * Drag-and-drop + resize run entirely in the browser via useClientFunction.
 * The resulting order/size is reported back to the server through the
 * sidecar __rc() protocol so onReorder/onResize/onChange handlers run on
 * the server without a full page reload.
 */

import {
  useIsland,
  useParameterizedEventHandler,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type {
  DashboardProps,
  DashboardWidget,
  DashboardWidgetSize,
} from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

const SIZE_COLS: Record<DashboardWidgetSize, number> = {
  small: 2,
  medium: 3,
  large: 6,
}

type DashboardBodyProps = DashboardProps & { __partialPath: string }

export function Dashboard(props: DashboardProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/dashboard/${encodeURIComponent(props.queryKey || 'dash')}`
  if (props.island === false) {
    return <DashboardBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <DashboardBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <DashboardBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function DashboardBody(props: DashboardBodyProps): WriterNode {
  const {
    widgets,
    onReorder,
    onResize,
    onChange,
    resizable = true,
    columns = 4,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-dash{display:grid;gap:1rem;padding:.5rem;font-family:inherit}
    .stdui-stream-dash-widget{background:#fff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 1px 2px rgba(15,23,42,.05);display:flex;flex-direction:column;min-width:0;transition:box-shadow .15s ease}
    .stdui-stream-dash-widget:hover{box-shadow:0 4px 14px rgba(15,23,42,.09)}
    .stdui-stream-dash-widget.dragging{opacity:.5;transform:rotate(1deg)}
    .stdui-stream-dash-widget-header{display:flex;justify-content:space-between;align-items:center;gap:.5rem;padding:.55rem .75rem;border-bottom:1px solid #e2e8f0;border-radius:10px 10px 0 0;background:linear-gradient(180deg,#f8fafc,#fff);cursor:grab;user-select:none}
    .stdui-stream-dash-widget-title{font-weight:600;font-size:.85rem;color:#0f172a;display:flex;align-items:center;gap:.4rem;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .stdui-stream-dash-widget-accent{width:8px;height:8px;border-radius:999px;flex:none}
    .stdui-stream-dash-widget-actions{display:flex;gap:.2rem;align-items:center;opacity:0;transition:opacity .12s ease}
    .stdui-stream-dash-widget:hover .stdui-stream-dash-widget-actions{opacity:1}
    .stdui-stream-dash-size-btn{background:transparent;border:1px solid #cbd5e1;border-radius:4px;color:#64748b;cursor:pointer;font-size:.68rem;line-height:1;padding:.18rem .35rem}
    .stdui-stream-dash-size-btn:hover{background:#e2e8f0;color:#0f172a}
    .stdui-stream-dash-widget-body{padding:.75rem;overflow:auto;flex:1}
  `, { global: true })

  // Self-controlled widget state so the island partial re-render keeps the
  // latest order/size instead of resetting to the props captured at page render.
  const widgetsState = useValue(() => widgets)

  const handleReorderServer = useParameterizedEventHandler((args: any) => {
    if (onReorder) onReorder(args.orderedIds)
    if (onChange) {
      const order = (args.orderedIds as string[]) || []
      const next = order
        .map(id => widgetsState.value.find(w => w.id === id))
        .filter(Boolean) as DashboardWidget[]
      for (const w of widgetsState.value) {
        if (!next.some(x => x.id === w.id)) next.push(w)
      }
      widgetsState.value = next
      onChange(next)
    }
  }, [!!onReorder, !!onChange])
  const handleReorderId = (handleReorderServer as any).__sidecarId as string | undefined

  const handleResizeServer = useParameterizedEventHandler((args: any) => {
    if (onResize) onResize(args.widgetId, args.size)
    if (onChange) {
      const next = widgetsState.value.map(w => w.id === args.widgetId ? { ...w, size: args.size } : w)
      widgetsState.value = next
      onChange(next)
    }
  }, [!!onResize, !!onChange])
  const handleResizeId = (handleResizeServer as any).__sidecarId as string | undefined

  const handleDragStart = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    const widget = evt.currentTarget as HTMLElement
    const widgetId = widget.dataset.widgetId || ''
    widget.classList.add('dragging')
    evt.dataTransfer.setData('text/plain', widgetId)
    evt.dataTransfer.effectAllowed = 'move'
  }, {})

  const handleDragEnd = useClientFunction(function () {
    const widget = (event as DragEvent).currentTarget as HTMLElement
    if (widget) widget.classList.remove('dragging')
  }, {})

  const handleDragOver = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    evt.preventDefault()
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move'
  }, {})

  const handleDrop = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    evt.preventDefault()
    const draggedId = evt.dataTransfer.getData('text/plain')
    const target = evt.currentTarget as HTMLElement
    const targetId = target.dataset.widgetId || ''
    if (!draggedId || draggedId === targetId) return
    const container = target.closest('[data-dash-grid]') as HTMLElement | null
    if (!container) return
    const ids = Array.from(container.querySelectorAll('[data-widget-id]')).map(el => (el as HTMLElement).dataset.widgetId || '')
    const fromIdx = ids.indexOf(draggedId)
    const toIdx = ids.indexOf(targetId)
    if (fromIdx < 0 || toIdx < 0) return
    ids.splice(fromIdx, 1)
    ids.splice(toIdx, 0, draggedId)
    __rc(__deps.handlerId, { orderedIds: ids }, __deps.partialPath)
  }, { handlerId: handleReorderId || '', partialPath })

  const handleResize = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const widgetId = btn.dataset.widgetId || ''
    const size = btn.dataset.size as DashboardWidgetSize
    if (!widgetId || !size) return
    __rc(__deps.handlerId, { widgetId, size }, __deps.partialPath)
  }, { handlerId: handleResizeId || '', partialPath })

  const ordered = widgetsState.value
  return (
    <div
      class={`stdui-stream-dash ${className || ''}`}
      data-dash-grid=""
      style={`grid-template-columns:repeat(${columns},minmax(0,1fr))`}
    >
      {style}
      {ordered.map(widget => {
        const span = SIZE_COLS[widget.size || 'medium'] || SIZE_COLS.medium
        return (
          <section
            class={classes['stdui-stream-dash-widget']}
            data-widget-id={widget.id}
            draggable="true"
            style={`grid-column:span ${Math.min(span, columns)}`}
            onDragStart={handleDragStart}
            onDragEnd={handleDragEnd}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
          >
            <div class={classes['stdui-stream-dash-widget-header']}>
              <span class={classes['stdui-stream-dash-widget-title']}>
                {widget.color ? <span class={classes['stdui-stream-dash-widget-accent']} style={{ background: widget.color }} /> : null}
                {widget.title}
              </span>
              {resizable ? (
                <span class={classes['stdui-stream-dash-widget-actions']}>
                  <button type="button" class={classes['stdui-stream-dash-size-btn']} data-widget-id={widget.id} data-size="small" onClick={handleResize}>S</button>
                  <button type="button" class={classes['stdui-stream-dash-size-btn']} data-widget-id={widget.id} data-size="medium" onClick={handleResize}>M</button>
                  <button type="button" class={classes['stdui-stream-dash-size-btn']} data-widget-id={widget.id} data-size="large" onClick={handleResize}>L</button>
                </span>
              ) : null}
            </div>
            <div class={classes['stdui-stream-dash-widget-body']}>
              {widget.content}
            </div>
          </section>
        )
      })}
    </div>
  )
}
