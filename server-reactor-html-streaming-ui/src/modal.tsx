/**
 * Modal — dialog overlay with sidecar-based submit.
 *
 * Uses useAction for submission — NO form POST.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { useCSS, Partial } from 'server-reactor-stdlib'
import type { ModalProps } from 'server-reactor-html-stdui'
import { useModalModel } from 'server-reactor-html-stdui'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

type ModalBodyProps = ModalProps & { __partialPath: string }

/**
 * Modal — dialog overlay.
 *
 * <Modal title="Confirm" onSubmit={() => doConfirm()} open={query.modal === '1'}>
 *   <p>Are you sure?</p>
 * </Modal>
 *
 * Open state is typically controlled by the parent via query param or useState.
 */
export function Modal(props: ModalProps): WriterNode {
  const partialPath = props.onSubmit ? (props.islandPath || `/stdui/modal/${props.title || 'dialog'}`) : ''
  if (partialPath) {
    useIsland(partialPath, {
      render: () => <ModalBody {...props} __partialPath={partialPath} />,
    })
  }
  const overlay = <ModalBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{overlay}</Partial> : overlay
}

function ModalBody(props: ModalBodyProps): WriterNode {
  const {
    title,
    children,
    onSubmit,
    footer,
    open = false,
    size = 'md',
    maxWidth,
    closeQueryParam = 'modal',
    onClose,
    draggable = false,
    dragPersist = 'client',
    dragQueryKey = 'modalPos',
    dragCookieKey = dragQueryKey,
    dragStorageKey = dragQueryKey,
    dragHandleSelector,
    initialX = 0,
    initialY = 0,
    className,
  } = props
  const model = props.model || useModalModel({
    onSubmit,
    closeQueryParam,
    onClose,
    draggable,
    dragPersist,
    dragQueryKey,
    dragCookieKey,
    dragStorageKey,
    initialX,
    initialY,
  })
  const handleDragStart = draggable ? useClientFunction(function () {
    const startEvent = event as MouseEvent
    const current = startEvent.currentTarget as HTMLElement
    const eventTarget = startEvent.target as HTMLElement | null
    const modal = current.matches('[data-stdui-modal]')
      ? current
      : current.closest('[data-stdui-modal]') as HTMLElement | null
    if (!modal) return
    if (eventTarget?.closest('button,a,input,select,textarea,[data-no-drag]')) return
    if (__deps.dragHandleSelector) {
      const handle = eventTarget?.closest(__deps.dragHandleSelector)
      if (!handle || !modal.contains(handle)) return
    }
    startEvent.preventDefault()
    const startX = startEvent.clientX
    const startY = startEvent.clientY
    let currentX = Number(modal.dataset.dragX || '0')
    let currentY = Number(modal.dataset.dragY || '0')
    if (__deps.dragPersist === 'localStorage' && __deps.dragStorageKey && window.localStorage) {
      const stored = localStorage.getItem(__deps.dragStorageKey)
      const parts = stored ? stored.split(',') : []
      const storedX = Number(parts[0] || '0')
      const storedY = Number(parts[1] || '0')
      if (Number.isFinite(storedX)) currentX = storedX
      if (Number.isFinite(storedY)) currentY = storedY
    }
    const move = (moveEvent: MouseEvent) => {
      const x = currentX + moveEvent.clientX - startX
      const y = currentY + moveEvent.clientY - startY
      modal.dataset.dragX = String(x)
      modal.dataset.dragY = String(y)
      modal.style.transform = `translate(${x}px, ${y}px)`
    }
    const up = () => {
      document.removeEventListener('mousemove', move)
      document.removeEventListener('mouseup', up)
      const x = Number(modal.dataset.dragX || '0')
      const y = Number(modal.dataset.dragY || '0')
      if (__deps.dragPersist === 'localStorage' && __deps.dragStorageKey && window.localStorage) {
        localStorage.setItem(__deps.dragStorageKey, `${Math.round(Number.isFinite(x) ? x : 0)},${Math.round(Number.isFinite(y) ? y : 0)}`)
        return
      }
      if ((__deps.dragPersist === 'query' || __deps.dragPersist === 'cookie') && __deps.dragEndHandlerId) {
        const boundary = modal.closest('[data-partial],[data-island]') as HTMLElement | null
        const partialPath = boundary?.getAttribute('data-partial') || boundary?.getAttribute('data-island') || undefined
        __rc(__deps.dragEndHandlerId, {
          x,
          y,
        }, partialPath)
      }
    }
    document.addEventListener('mousemove', move)
    document.addEventListener('mouseup', up)
  }, { dragPersist: model.dragPersist, dragEndHandlerId: model.dragEndHandlerId, dragHandleSelector: dragHandleSelector || '', dragStorageKey: model.dragStorageKey }) : undefined
  const { classes, style } = useCSS(`
    .modal-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:1000}
    .modal-overlay-closed{display:none}
    .modal{background:#fff;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.15);max-width:500px;width:90%;max-height:80vh;display:flex;flex-direction:column}
    .modal-draggable{will-change:transform}
    .modal-sm{max-width:360px}
    .modal-md{max-width:500px}
    .modal-lg{max-width:760px}
    .modal-xl{max-width:1120px}
    .modal-fullscreen{max-width:none;width:calc(100vw - 32px);height:calc(100vh - 32px);max-height:none}
    .modal-header{display:flex;justify-content:space-between;align-items:center;padding:.75rem 1rem;border-bottom:1px solid #eee;font-size:1rem;font-weight:600}
    .modal-drag-handle{cursor:move;user-select:none}
    .modal-close{background:none;border:none;font-size:1.2rem;cursor:pointer;color:#999;padding:.25rem .5rem;line-height:1}
    .modal-close:hover{color:#333}
    .modal-body{padding:1rem;overflow-y:auto;flex:1}
    .modal-footer{padding:.75rem 1rem;border-top:1px solid #eee;display:flex;justify-content:flex-end;gap:.5rem}
  `)

  if (!open) {
    return <div class={`${classes['modal-overlay-closed']}`}>{style}</div>
  }

  const modalStyle = {
    ...(maxWidth ? { maxWidth } : {}),
    ...(draggable && (model.dragX || model.dragY) ? { transform: `translate(${model.dragX}px, ${model.dragY}px)` } : {}),
  }
  const closeControl = <button type="button" class={classes['modal-close']} onClick={model.handleClose}>✕</button>
  const headerDragAttrs = draggable && !dragHandleSelector
    ? { onMouseDown: handleDragStart }
    : {}
  const modalDragAttrs = draggable && dragHandleSelector
    ? { onMouseDown: handleDragStart }
    : {}
  const inner = (
    <div
      class={`${classes.modal} ${classes[`modal-${size}`] || ''} ${draggable ? classes['modal-draggable'] : ''}`}
      style={modalStyle}
      {...modalDragAttrs}
      data-stdui-modal="true"
      data-drag-x={String(model.dragX)}
      data-drag-y={String(model.dragY)}
      data-drag-handle={dragHandleSelector || ''}
    >
      <div class={`${classes['modal-header']} ${draggable && !dragHandleSelector ? classes['modal-drag-handle'] : ''}`} {...headerDragAttrs}>
        {title || ''}
        {closeControl}
      </div>
      <div class={classes['modal-body']}>{children}</div>
      {footer && <div class={classes['modal-footer']}>{footer}</div>}
    </div>
  )

  const overlay = (
    <div class={`${classes['modal-overlay']} ${className || ''}`}>
      {style}
      {onSubmit
        ? <div>{inner}</div>
        : inner
      }
    </div>
  )

  return overlay
}
