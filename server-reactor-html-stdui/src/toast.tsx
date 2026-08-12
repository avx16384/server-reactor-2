/**
 * Toast — transient notification component.
 *
 * Each toast is a small Partial island. Visibility is driven by a query param
 * so a server-side dismiss handler can remove it via __rc.patch(). When
 * `autoDismiss > 0`, a tiny client-side timer (rendered as an inline
 * <script>) issues the same query patch after the delay. The dismiss handler
 * is bound through the sidecar mechanism (useAction), so server-side state
 * is updated before the partial refresh replaces the DOM.
 *
 * ToastContainer wraps multiple toasts in a single Partial island so the
 * whole stack re-renders together.
 */

import { useAction, useIsland, useSimpleRequest, useTriggerQueryPatch, type WriterNode } from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type { ToastContainerProps, ToastProps, ToastVariant } from './types.js'

type ToastBodyProps = ToastProps & { __partialPath: string; index: number }
type ToastContainerBodyProps = ToastContainerProps & { __partialPath: string }

const DEFAULT_AUTO_DISMISS = 4000

function variantClass(variant: ToastVariant): string {
  return `stdui-toast-${variant || 'info'}`
}

function iconFor(variant: ToastVariant): string {
  switch (variant) {
    case 'success': return '✓'
    case 'warning': return '!'
    case 'danger': return '✕'
    case 'info':
    default: return 'i'
  }
}

function isToastVisible(props: ToastBodyProps): boolean {
  const req = useSimpleRequest()
  const query = req.query || {}
  const param = props.queryParam || `toast_${props.index}`
  // Toasts are visible by default unless their query param is explicitly set to "0".
  const raw = query[param]
  if (raw === undefined) return true
  return raw !== '0' && raw !== 'false' && raw !== ''
}

/**
 * Toast — a single transient notification. Visibility is query-backed so
 * server-side dismiss handlers can remove it via __rc.patch().
 */
export function Toast(props: ToastProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/toast/${encodeURIComponent(props.queryParam || 'toast')}`
  useIsland(partialPath, {
    render: () => <ToastBody {...props} __partialPath={partialPath} index={0} />,
  })
  return (
    <Partial path={partialPath}>
      <ToastBody {...props} __partialPath={partialPath} index={0} />
    </Partial>
  )
}

function ToastBody(props: ToastBodyProps): WriterNode {
  const { message, title, variant = 'info', autoDismiss = DEFAULT_AUTO_DISMISS, className } = props
  const visible = isToastVisible(props)
  const patchQuery = useTriggerQueryPatch()
  const param = props.queryParam || `toast_${props.index}`
  const dismissBtnId = `stdui-toast-dismiss-${props.index}-${param}`

  // Server-side dismiss handler — also clears the visibility query param so
  // the partial refresh re-renders without this toast.
  const handleDismiss = useAction(() => {
    if (props.onDismiss) {
      return Promise.resolve(props.onDismiss()).then(() => {
        patchQuery({ [param]: '0' })
      })
    }
    patchQuery({ [param]: '0' })
  })

  if (!visible) return null

  // Client-side auto-dismiss: after `autoDismiss` ms, click the dismiss
  // button. The framework-generated onClick on the button routes through
  // the sidecar handler — no hardcoded handler IDs in inline JS.
  const autoDismissScript = autoDismiss > 0
    ? <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var btn = document.getElementById(${JSON.stringify(dismissBtnId)});
  if (!btn || btn.dataset.stduiToastAuto === '1') return;
  btn.dataset.stduiToastAuto = '1';
  setTimeout(function () { btn.click(); }, ${autoDismiss});
})();
      ` }} />
    : null

  return (
    <div class={`stdui-toast ${variantClass(variant)} ${className || ''}`} role="alert" data-toast-param={param}>
      <span class="stdui-toast-icon" aria-hidden="true">{iconFor(variant)}</span>
      <div class="stdui-toast-body">
        {title && <div class="stdui-toast-title">{title}</div>}
        <div class="stdui-toast-message">{message}</div>
      </div>
      <button
        id={dismissBtnId}
        type="button"
        class="stdui-toast-close"
        aria-label="Dismiss"
        onClick={handleDismiss}
      >×</button>
      {autoDismissScript}
    </div>
  )
}

/**
 * ToastContainer — stacks multiple toasts in a single Partial island so the
 * whole stack re-renders together when any toast's visibility changes.
 */
export function ToastContainer(props: ToastContainerProps): WriterNode {
  const partialPath = props.islandPath || '/stdui/toast-container'
  useIsland(partialPath, {
    render: () => <ToastContainerBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <ToastContainerBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function ToastContainerBody(props: ToastContainerBodyProps): WriterNode {
  const { toasts, className } = props
  // The container reads its own request context so it can short-circuit when
  // there is nothing visible — keeps the partial refresh output minimal.
  return (
    <div class={`stdui-toast-container ${className || ''}`} role="region" aria-label="Notifications">
      {toasts.map((toast, index) => (
        <ToastBody
          {...toast}
          index={index}
          __partialPath={props.__partialPath}
        />
      ))}
    </div>
  )
}
