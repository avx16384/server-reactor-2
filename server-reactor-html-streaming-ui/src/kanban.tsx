/**
 * KanbanBoard — multi-column board with drag-and-drop cards.
 *
 * Drag-and-drop runs entirely in the browser via useClientFunction. Card
 * creation/editing/deletion uses the sidecar __rc() protocol so server
 * handlers (onCardMove, onCardEdit, onCardDelete, onCardAdd) run on the
 * server without a full page reload.
 *
 * The browser functions receive no arguments (the framework renders them as
 * `cf_N()`); they read context from the global `event` and the DOM node's
 * `dataset.*` attributes.
 */

import {
  useEventHandler,
  useIsland,
  useParameterizedEventHandler,
  useMemo,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type {
  KanbanBoardProps,
  KanbanCard,
  KanbanPriority,
} from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

const PRIORITY_COLORS: Record<KanbanPriority, string> = {
  none: '#9ca3af',
  low: '#22c55e',
  medium: '#3b82f6',
  high: '#f59e0b',
  urgent: '#ef4444',
}

const PRIORITY_ORDER: KanbanPriority[] = ['none', 'low', 'medium', 'high', 'urgent']

type KanbanBodyProps = KanbanBoardProps & { __partialPath: string }

export function KanbanBoard(props: KanbanBoardProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/kanban/${encodeURIComponent(props.queryKey || 'board')}`
  if (props.island === false) {
    return <KanbanBoardBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <KanbanBoardBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <KanbanBoardBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function KanbanBoardBody(props: KanbanBodyProps): WriterNode {
  const {
    columns,
    cards,
    onChange,
    onCardMove,
    onCardEdit,
    onCardDelete,
    onCardAdd,
    editable = true,
    addable = true,
    deletable = true,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-kanban{display:flex;gap:1rem;overflow-x:auto;padding:.5rem;background:#f8fafc;border-radius:10px;min-height:280px;font-family:inherit}
    .stdui-stream-kanban-col{flex:0 0 280px;display:flex;flex-direction:column;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
    .stdui-stream-kanban-col-header{display:flex;justify-content:space-between;align-items:center;padding:.6rem .75rem;border-bottom:1px solid #e2e8f0;font-weight:600;font-size:.9rem;color:#0f172a;background:linear-gradient(180deg,#f8fafc,#fff);border-top-left-radius:10px;border-top-right-radius:10px}
    .stdui-stream-kanban-col-count{background:#e2e8f0;color:#475569;border-radius:999px;padding:.05rem .5rem;font-size:.7rem;font-weight:600}
    .stdui-stream-kanban-col-body{flex:1;padding:.5rem;overflow-y:auto;min-height:120px;display:flex;flex-direction:column;gap:.5rem;background:#f8fafc;border-radius:0 0 10px 10px}
    .stdui-stream-kanban-col-body.drag-over{background:#e0f2fe;outline:2px dashed #0ea5e9;outline-offset:-2px}
    .stdui-stream-kanban-card{background:#fff;border:1px solid #e2e8f0;border-left-width:3px;border-radius:8px;padding:.55rem .65rem;cursor:grab;box-shadow:0 1px 1px rgba(15,23,42,.04);transition:transform .12s ease,box-shadow .12s ease}
    .stdui-stream-kanban-card:hover{box-shadow:0 4px 10px rgba(15,23,42,.08);transform:translateY(-1px)}
    .stdui-stream-kanban-card.dragging{opacity:.4;cursor:grabbing}
    .stdui-stream-kanban-card-title{font-weight:600;font-size:.85rem;color:#0f172a;margin-bottom:.2rem}
    .stdui-stream-kanban-card-desc{font-size:.75rem;color:#64748b;line-height:1.3}
    .stdui-stream-kanban-card-footer{display:flex;justify-content:space-between;align-items:center;margin-top:.4rem;font-size:.7rem;color:#475569}
    .stdui-stream-kanban-card-labels{display:flex;gap:.2rem;flex-wrap:wrap}
    .stdui-stream-kanban-card-label{background:#e2e8f0;color:#334155;border-radius:4px;padding:.05rem .35rem;font-size:.65rem}
    .stdui-stream-kanban-priority-dot{width:8px;height:8px;border-radius:999px;display:inline-block;margin-right:.3rem;vertical-align:middle}
    .stdui-stream-kanban-card-actions{display:flex;gap:.2rem;margin-left:auto;opacity:0;transition:opacity .12s ease}
    .stdui-stream-kanban-card:hover .stdui-stream-kanban-card-actions{opacity:1}
    .stdui-stream-kanban-card-btn{background:transparent;border:none;cursor:pointer;color:#64748b;font-size:.75rem;padding:.1rem .25rem;border-radius:4px;line-height:1}
    .stdui-stream-kanban-card-btn:hover{background:#e2e8f0;color:#0f172a}
    .stdui-stream-kanban-card-btn.danger:hover{background:#fee2e2;color:#b91c1c}
    .stdui-stream-kanban-add{background:transparent;border:1px dashed #cbd5e1;color:#64748b;border-radius:6px;padding:.35rem;cursor:pointer;font-size:.75rem;width:100%}
    .stdui-stream-kanban-add:hover{background:#f1f5f9;color:#0f172a}
    .stdui-stream-kanban-editor{display:flex;flex-direction:column;gap:.3rem;background:#fff;border:1px solid #0ea5e9;border-radius:8px;padding:.5rem}
    .stdui-stream-kanban-editor input,.stdui-stream-kanban-editor textarea,.stdui-stream-kanban-editor select{font-family:inherit;font-size:.8rem;padding:.3rem .4rem;border:1px solid #cbd5e1;border-radius:4px;width:100%;box-sizing:border-box}
    .stdui-stream-kanban-editor-row{display:flex;gap:.3rem}
    .stdui-stream-kanban-editor-row > *{flex:1}
    .stdui-stream-kanban-editor-actions{display:flex;gap:.3rem;justify-content:flex-end}
    .stdui-stream-kanban-editor-btn{padding:.25rem .6rem;border-radius:4px;border:1px solid #cbd5e1;background:#fff;cursor:pointer;font-size:.75rem}
    .stdui-stream-kanban-editor-btn.primary{background:#0ea5e9;color:#fff;border-color:#0ea5e9}
  `, { global: true })

  // Self-controlled card state: the partial re-render after a sidecar commit
  // re-executes this body at a stable hook index, so useValue keeps the latest
  // card list instead of resetting to the props captured at page render time.
  const cardsState = useValue(() => cards)

  // Build a lookup of card -> columnId. Callers may carry columnId on each card
  // (duck-typed) so they can keep a flat card array. Falls back to the first
  // column when no columnId is provided.
  const cardColumnMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const card of cardsState.value as Array<KanbanCard & { columnId?: string }>) {
      if (card.columnId) map.set(card.id, card.columnId)
    }
    return map
  }, [cardsState.value])

  const grouped = useMemo(() => {
    const map = new Map<string, KanbanCard[]>()
    for (const col of columns) map.set(col.id, [])
    for (const card of cardsState.value) {
      const colId = cardColumnMap.get(card.id) || columns[0]?.id || ''
      const list = map.get(colId)
      if (list) list.push(card)
    }
    return map
  }, [cardsState.value, columns, cardColumnMap])

  // ── Sidecar handlers ──
  const handleMoveServer = useParameterizedEventHandler((args: any) => {
    if (onCardMove) onCardMove(args.cardId, args.fromColumnId, args.toColumnId, args.toIndex)
    if (onChange) {
      const next = reorderCards(cardsState.value, cardColumnMap, args.fromColumnId, args.toColumnId, args.cardId, args.toIndex)
      cardsState.value = next as KanbanCard[]
      onChange(next as KanbanCard[])
    }
  }, [!!onCardMove, !!onChange])
  const handleMoveId = (handleMoveServer as any).__sidecarId as string | undefined

  const handleEditServer = useEventHandler((args: any) => {
    if (onCardEdit) onCardEdit(args.cardId, args.patch)
    if (onChange) {
      const next = cardsState.value.map(c => c.id === args.cardId ? { ...c, ...args.patch } : c)
      cardsState.value = next
      onChange(next)
    }
  }, [!!onCardEdit, !!onChange])
  const handleEditId = (handleEditServer as any).__sidecarId as string | undefined

  const handleDeleteServer = useEventHandler((args: any) => {
    if (onCardDelete) onCardDelete(args.cardId)
    if (onChange) {
      const next = cardsState.value.filter(c => c.id !== args.cardId)
      cardsState.value = next
      onChange(next)
    }
  }, [!!onCardDelete, !!onChange])
  const handleDeleteId = (handleDeleteServer as any).__sidecarId as string | undefined

  const handleAddServer = useParameterizedEventHandler((args: any) => {
    if (onCardAdd) onCardAdd(args.columnId, args.card)
    if (onChange) {
      const next = [...cardsState.value, args.card]
      cardsState.value = next
      onChange(next)
    }
  }, [!!onCardAdd, !!onChange])
  const handleAddId = (handleAddServer as any).__sidecarId as string | undefined

  // ── Client-side drag-and-drop ──
  // Each client function reads context from the DOM (event.currentTarget.dataset
  // or document.activeElement.dataset) because the framework renders them as
  // `cf_N()` with no arguments.
  const handleDragStart = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt || !evt.dataTransfer) return
    const card = evt.currentTarget as HTMLElement
    const cardId = card.dataset.cardId || ''
    const col = card.closest('[data-column-id]') as HTMLElement | null
    const sourceColumnId = col?.dataset.columnId || ''
    evt.dataTransfer.setData('text/plain', JSON.stringify({ cardId, sourceColumnId }))
    evt.dataTransfer.effectAllowed = 'move'
    card.classList.add('dragging')
  }, {})

  const handleDragEnd = useClientFunction(function () {
    const card = (event as DragEvent).currentTarget as HTMLElement
    if (card) card.classList.remove('dragging')
  }, {})

  const handleDragOver = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    evt.preventDefault()
    if (evt.dataTransfer) evt.dataTransfer.dropEffect = 'move'
    const col = evt.currentTarget as HTMLElement
    if (col) col.classList.add('drag-over')
  }, {})

  const handleDragLeave = useClientFunction(function () {
    const col = (event as DragEvent).currentTarget as HTMLElement
    if (col) col.classList.remove('drag-over')
  }, {})

  const handleDrop = useClientFunction(function () {
    const evt = event as DragEvent
    if (!evt) return
    evt.preventDefault()
    const col = evt.currentTarget as HTMLElement
    if (col) col.classList.remove('drag-over')
    const payload = evt.dataTransfer ? evt.dataTransfer.getData('text/plain') : ''
    if (!payload) return
    let parsed: { cardId?: string; sourceColumnId?: string } = {}
    try { parsed = JSON.parse(payload) } catch { parsed = { cardId: payload } }
    const cardId = parsed.cardId || ''
    const sourceColumnId = parsed.sourceColumnId || col.dataset.columnId || ''
    if (!cardId) return
    // Determine target index from the drop Y position relative to existing cards.
    const colBody = col.querySelector('[data-column-body]') as HTMLElement | null
    let toIndex = colBody ? colBody.querySelectorAll('[data-card-id]').length : 0
    if (colBody) {
      const dropY = evt.clientY
      const children = Array.from(colBody.querySelectorAll('[data-card-id]')) as HTMLElement[]
      // Skip the dragged card itself when computing target index.
      const filtered = children.filter(c => c.dataset.cardId !== cardId)
      for (let i = 0; i < filtered.length; i++) {
        const rect = filtered[i].getBoundingClientRect()
        if (dropY < rect.top + rect.height / 2) { toIndex = i; break }
        toIndex = i + 1
      }
    }
    __rc(__deps.handlerId, { cardId, fromColumnId: sourceColumnId, toColumnId: col.dataset.columnId, toIndex }, __deps.partialPath)
  }, { handlerId: handleMoveId || '', partialPath })

  // ── Client-side card edit/add/delete ──
  // Each button carries data-card-id / data-column-id; the client function
  // reads it from document.activeElement.dataset and then calls the server.
  const handleEditToggle = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const cardId = btn.dataset.cardId || ''
    const card = document.getElementById(__deps.cardIdPrefix + cardId)
    if (!card) return
    if (card.getAttribute('data-editing')) {
      card.removeAttribute('data-editing')
      card.querySelector('[data-card-body]')?.setAttribute('style', '')
      const editor = card.querySelector('[data-card-editor]')
      if (editor) (editor as HTMLElement).style.display = 'none'
    } else {
      card.setAttribute('data-editing', '1')
      const editor = card.querySelector('[data-card-editor]')
      if (editor) (editor as HTMLElement).style.display = ''
    }
  }, { cardIdPrefix: 'stdui-stream-kanban-card-' })

  const handleEditSave = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const cardId = btn.dataset.cardId || ''
    const card = document.getElementById(__deps.cardIdPrefix + cardId)
    if (!card) return
    const title = (card.querySelector('[data-field="title"]') as HTMLInputElement)?.value || ''
    const description = (card.querySelector('[data-field="description"]') as HTMLTextAreaElement)?.value || ''
    const priority = (card.querySelector('[data-field="priority"]') as HTMLSelectElement)?.value as KanbanPriority
    const assignee = (card.querySelector('[data-field="assignee"]') as HTMLInputElement)?.value || ''
    __rc(__deps.handlerId, { cardId, patch: { title, description, priority, assignee } }, __deps.partialPath)
    // Hide editor inline so the user sees the card update without a full re-render.
    card.removeAttribute('data-editing')
    const editor = card.querySelector('[data-card-editor]')
    if (editor) (editor as HTMLElement).style.display = 'none'
  }, { cardIdPrefix: 'stdui-stream-kanban-card-', handlerId: handleEditId || '', partialPath })

  const handleEditCancel = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const cardId = btn.dataset.cardId || ''
    const card = document.getElementById(__deps.cardIdPrefix + cardId)
    if (card) {
      card.removeAttribute('data-editing')
      const editor = card.querySelector('[data-card-editor]')
      if (editor) (editor as HTMLElement).style.display = 'none'
    }
  }, { cardIdPrefix: 'stdui-stream-kanban-card-' })

  const handleDelete = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const cardId = btn.dataset.cardId || ''
    if (!cardId) return
    __rc(__deps.handlerId, { cardId }, __deps.partialPath)
  }, { handlerId: handleDeleteId || '', partialPath })

  const handleAddToggle = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const columnId = btn.dataset.columnId || ''
    const form = document.getElementById(__deps.addFormIdPrefix + columnId)
    if (!form) return
    const isVisible = (form as HTMLElement).style.display !== 'none'
    ;(form as HTMLElement).style.display = isVisible ? 'none' : ''
  }, { addFormIdPrefix: 'stdui-stream-kanban-add-form-' })

  const handleAdd = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const columnId = btn.dataset.columnId || ''
    const form = document.getElementById(__deps.addFormIdPrefix + columnId)
    if (!form) return
    const title = (form.querySelector('[data-field="title"]') as HTMLInputElement)?.value || ''
    if (!title.trim()) return
    const description = (form.querySelector('[data-field="description"]') as HTMLTextAreaElement)?.value || ''
    const priority = (form.querySelector('[data-field="priority"]') as HTMLSelectElement)?.value as KanbanPriority
    const assignee = (form.querySelector('[data-field="assignee"]') as HTMLInputElement)?.value || ''
    const cardId = 'card_' + Date.now() + '_' + Math.floor(Math.random() * 1000)
    __rc(__deps.handlerId, { columnId, card: { id: cardId, title, description, priority, assignee } }, __deps.partialPath)
    // Clear the form so the user can add another card.
    ;(form.querySelector('[data-field="title"]') as HTMLInputElement)!.value = ''
    ;(form.querySelector('[data-field="description"]') as HTMLTextAreaElement)!.value = ''
  }, { addFormIdPrefix: 'stdui-stream-kanban-add-form-', handlerId: handleAddId || '', partialPath })

  return (
    <div class={`${classes['stdui-stream-kanban']} ${className || ''}`}>
      {style}
      {columns.map(col => {
        const colCards = grouped.get(col.id) || []
        const maxReached = col.maxCards != null && colCards.length >= col.maxCards
        return (
          <div
            class={classes['stdui-stream-kanban-col']}
            data-column-id={col.id}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <div class={classes['stdui-stream-kanban-col-header']} style={col.color ? { borderTopColor: col.color, borderLeftColor: col.color, borderRightColor: col.color } : undefined}>
              <span>
                {col.color && <span class={classes['stdui-stream-kanban-priority-dot']} style={{ background: col.color }} />}
                {col.title}
              </span>
              <span class={classes['stdui-stream-kanban-col-count']}>{colCards.length}{col.maxCards != null ? `/${col.maxCards}` : ''}</span>
            </div>
            <div class={classes['stdui-stream-kanban-col-body']} data-column-body={col.id}>
              {colCards.map(card => {
                const priority = card.priority || 'none'
                const accent = card.color || PRIORITY_COLORS[priority]
                return (
                  <div
                    id={`stdui-stream-kanban-card-${card.id}`}
                    class={classes['stdui-stream-kanban-card']}
                    data-card-id={card.id}
                    data-column-id={col.id}
                    draggable
                    onDragStart={handleDragStart}
                    onDragEnd={handleDragEnd}
                    style={{ borderLeftColor: accent }}
                  >
                    <div data-card-body="" class={classes['stdui-stream-kanban-card-title']}>
                      <span class={classes['stdui-stream-kanban-priority-dot']} style={{ background: PRIORITY_COLORS[priority] }} />
                      {card.title}
                    </div>
                    {card.description && <div class={classes['stdui-stream-kanban-card-desc']} data-card-desc="">{card.description}</div>}
                    <div class={classes['stdui-stream-kanban-card-footer']}>
                      <span>{card.assignee || ''}</span>
                      {card.labels && card.labels.length > 0 && (
                        <span class={classes['stdui-stream-kanban-card-labels']}>
                          {card.labels.map(label => <span class={classes['stdui-stream-kanban-card-label']}>{label}</span>)}
                        </span>
                      )}
                      {(editable || deletable) && (
                        <span class={classes['stdui-stream-kanban-card-actions']}>
                          {editable && <button type="button" class={classes['stdui-stream-kanban-card-btn']} data-card-id={card.id} onClick={handleEditToggle}>✎</button>}
                          {deletable && <button type="button" class={`${classes['stdui-stream-kanban-card-btn']} danger`} data-card-id={card.id} onClick={handleDelete}>✕</button>}
                        </span>
                      )}
                    </div>
                    {editable && (
                      <div data-card-editor="" class={classes['stdui-stream-kanban-editor']} style={{ display: 'none', marginTop: '.4rem' }}>
                        <input data-field="title" value={card.title} placeholder="Title" />
                        <textarea data-field="description" rows={2} placeholder="Description">{card.description || ''}</textarea>
                        <div class={classes['stdui-stream-kanban-editor-row']}>
                          <select data-field="priority">
                            {PRIORITY_ORDER.map(p => <option value={p} selected={priority === p}>{p}</option>)}
                          </select>
                          <input data-field="assignee" value={card.assignee || ''} placeholder="Assignee" />
                        </div>
                        <div class={classes['stdui-stream-kanban-editor-actions']}>
                          <button type="button" class={classes['stdui-stream-kanban-editor-btn']} data-card-id={card.id} onClick={handleEditCancel}>Cancel</button>
                          <button type="button" class={`${classes['stdui-stream-kanban-editor-btn']} primary`} data-card-id={card.id} onClick={handleEditSave}>Save</button>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
              {addable && !maxReached && (
                <button type="button" class={classes['stdui-stream-kanban-add']} data-column-id={col.id} onClick={handleAddToggle}>+ Add card</button>
              )}
              {addable && (
                <div id={`stdui-stream-kanban-add-form-${col.id}`} class={classes['stdui-stream-kanban-editor']} style={{ display: 'none' }}>
                  <input data-field="title" placeholder="Card title" />
                  <textarea data-field="description" rows={2} placeholder="Description"></textarea>
                  <div class={classes['stdui-stream-kanban-editor-row']}>
                    <select data-field="priority">
                      {PRIORITY_ORDER.map(p => <option value={p} selected={p === 'none'}>{p}</option>)}
                    </select>
                    <input data-field="assignee" placeholder="Assignee" />
                  </div>
                  <div class={classes['stdui-stream-kanban-editor-actions']}>
                    <button type="button" class={classes['stdui-stream-kanban-editor-btn']} data-column-id={col.id} onClick={handleAddToggle}>Cancel</button>
                    <button type="button" class={`${classes['stdui-stream-kanban-editor-btn']} primary`} data-column-id={col.id} onClick={handleAdd}>Add</button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function reorderCards(
  cards: KanbanCard[],
  cardColumnMap: Map<string, string>,
  fromColumnId: string,
  toColumnId: string,
  cardId: string,
  toIndex: number,
): Array<KanbanCard & { columnId?: string }> {
  const card = cards.find(c => c.id === cardId)
  if (!card) return cards
  const updated: KanbanCard & { columnId?: string } = { ...card, columnId: toColumnId }
  const rest = cards.filter(c => c.id !== cardId) as Array<KanbanCard & { columnId?: string }>
  const inTarget = rest.filter(c => (cardColumnMap.get(c.id) || '') === toColumnId)
  const others = rest.filter(c => !inTarget.includes(c))
  const clamped = Math.max(0, Math.min(toIndex, inTarget.length))
  const newTarget = [...inTarget.slice(0, clamped), updated, ...inTarget.slice(clamped)]
  void fromColumnId
  return [...others, ...newTarget]
}
