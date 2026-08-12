/**
 * Display / Navigation / Feedback components for the core-ui tier.
 *
 * Pure HTML templates — no client-side JavaScript. Interactivity is achieved
 * via plain HTML (links, <details>, <progress>, <picture>). Components return
 * WriterNode trees that the server-reactor renderer serializes to HTML.
 */

import { type WriterNode } from 'server-reactor'
import type {
  CardProps, AlertProps, ChipProps, AvatarProps, BreadcrumbsProps,
  PaginationProps, StepperProps, ProgressBarProps, SpinnerProps,
  DividerProps, TagProps, StatisticProps, DescriptionListProps,
  TimelineProps, EmptyProps, TypographyProps, ImageProps, IconButtonProps,
} from './types.js'

// ── Card ───────────────────────────────────────────────────────────────

export function Card(props: CardProps): WriterNode {
  return (
    <div class={`coreui-card ${props.className || ''}`}>
      {props.image && <img src={props.image} class="coreui-card-image" alt={props.title || ''} />}
      {(props.title || props.subtitle) && (
        <div class="coreui-card-header">
          {props.title && <h3 class="coreui-card-title">{props.title}</h3>}
          {props.subtitle && <p class="coreui-card-subtitle">{props.subtitle}</p>}
        </div>
      )}
      <div class="coreui-card-body">{props.children}</div>
      {props.actions && <div class="coreui-card-actions">{props.actions}</div>}
    </div>
  )
}

// ── Alert ──────────────────────────────────────────────────────────────
// Dismissible alerts use <details open> with a <summary> "×" button.
// When closed, the entire alert is hidden via CSS (details:not([open])).

export function Alert(props: AlertProps): WriterNode {
  const variant = props.variant || 'info'
  const body = (
    <div class="coreui-alert-body">
      {props.title && <div class="coreui-alert-title">{props.title}</div>}
      <div class="coreui-alert-content">{props.children}</div>
    </div>
  )

  if (props.dismissible) {
    return (
      <details open class={`coreui-alert coreui-alert-${variant} coreui-alert-dismissible ${props.className || ''}`}>
        <summary class="coreui-alert-close" aria-label="Dismiss">&times;</summary>
        {body}
      </details>
    )
  }

  return (
    <div class={`coreui-alert coreui-alert-${variant} ${props.className || ''}`}>
      {body}
    </div>
  )
}

// ── Chip ───────────────────────────────────────────────────────────────

export function Chip(props: ChipProps): WriterNode {
  const cls = `coreui-chip ${props.className || ''}`
  if (props.href) {
    return <a href={props.href} class={cls}>{props.label}</a>
  }
  return <span class={cls}>{props.label}</span>
}

// ── Avatar ─────────────────────────────────────────────────────────────

export function Avatar(props: AvatarProps): WriterNode {
  const size = props.size || 'md'
  const cls = `coreui-avatar coreui-avatar-${size} ${props.className || ''}`
  if (props.src) {
    return <img src={props.src} alt={props.alt || ''} class={cls} />
  }
  return <span class={cls} aria-label={props.alt}>{props.initials || ''}</span>
}

// ── Breadcrumbs ────────────────────────────────────────────────────────

export function Breadcrumbs(props: BreadcrumbsProps): WriterNode {
  return (
    <nav class={`coreui-breadcrumbs ${props.className || ''}`} aria-label="Breadcrumb">
      <ol class="coreui-breadcrumbs-list">
        {props.items.map((item, i) => {
          const isLast = i === props.items.length - 1
          return (
            <li class={isLast ? 'coreui-breadcrumbs-active' : undefined}>
              {item.href && !isLast ? <a href={item.href}>{item.label}</a> : <span>{item.label}</span>}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

// ── Pagination ─────────────────────────────────────────────────────────
// Pure <a href> navigation. The hrefTemplate() turns a page number into a URL.

export function Pagination(props: PaginationProps): WriterNode {
  const { currentPage, totalPages } = props
  const tpl = props.hrefTemplate || ((p: number) => `?page=${p}`)

  // Build a compact page list with ellipsis.
  const pages: (number | 'ellipsis')[] = []
  const add = (p: number | 'ellipsis') => pages.push(p)
  const window = 1 // pages on each side of the current page

  for (let p = 1; p <= totalPages; p++) {
    if (p === 1 || p === totalPages || (p >= currentPage - window && p <= currentPage + window)) {
      add(p)
    } else if (pages[pages.length - 1] !== 'ellipsis') {
      add('ellipsis')
    }
  }

  return (
    <nav class={`coreui-pagination-standalone ${props.className || ''}`} aria-label="Pagination">
      <ul class="coreui-pagination-list">
        {currentPage > 1 && (
          <li class="coreui-pagination-prev">
            <a href={tpl(currentPage - 1)} rel="prev" aria-label="Previous page">&laquo;</a>
          </li>
        )}
        {pages.map(p => {
          if (p === 'ellipsis') {
            return <li class="coreui-pagination-ellipsis" aria-hidden="true">&hellip;</li>
          }
          if (p === currentPage) {
            return (
              <li class="coreui-pagination-current" aria-current="page">
                <span>{p}</span>
              </li>
            )
          }
          return <li><a href={tpl(p)} aria-label={`Page ${p}`}>{p}</a></li>
        })}
        {currentPage < totalPages && (
          <li class="coreui-pagination-next">
            <a href={tpl(currentPage + 1)} rel="next" aria-label="Next page">&raquo;</a>
          </li>
        )}
      </ul>
    </nav>
  )
}

// ── Stepper ─────────────────────────────────────────────────────────────

export function Stepper(props: StepperProps): WriterNode {
  return (
    <ol class={`coreui-stepper ${props.className || ''}`}>
      {props.steps.map((step, i) => {
        const state = i < props.currentStep ? 'done' : i === props.currentStep ? 'active' : 'todo'
        const content = (
          <>
            <span class="coreui-stepper-marker">{i + 1}</span>
            <span class="coreui-stepper-label">{step.label}</span>
          </>
        )
        return (
          <li class={`coreui-stepper-item coreui-stepper-${state}`}>
            {step.href ? <a href={step.href} class="coreui-stepper-link">{content}</a> : <span class="coreui-stepper-link">{content}</span>}
          </li>
        )
      })}
    </ol>
  )
}

// ── ProgressBar ─────────────────────────────────────────────────────────
// Uses the native <progress> element for accessibility, with a styled fallback.

export function ProgressBar(props: ProgressBarProps): WriterNode {
  const value = Math.max(0, Math.min(100, props.value))
  const variant = props.variant || 'default'
  return (
    <div class={`coreui-progress coreui-progress-${variant} ${props.className || ''}`}>
      {(props.label || props.showValue) && (
        <div class="coreui-progress-label">
          <span>{props.label}</span>
          {props.showValue && <span class="coreui-progress-value">{Math.round(value)}%</span>}
        </div>
      )}
      <div class="coreui-progress-track" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <div class="coreui-progress-fill" style={{ width: `${value}%` }} />
      </div>
    </div>
  )
}

// ── Spinner ─────────────────────────────────────────────────────────────
// CSS-only spinner — uses @keyframes animation defined in CoreUiStyle.

export function Spinner(props: SpinnerProps): WriterNode {
  const size = props.size || 'md'
  return (
    <span class={`coreui-spinner coreui-spinner-${size} ${props.className || ''}`} role="status" aria-label={props.label || 'Loading'}>
      <span class="coreui-spinner-icon" aria-hidden="true" />
      {props.label && <span class="coreui-spinner-label">{props.label}</span>}
    </span>
  )
}

// ── Divider ────────────────────────────────────────────────────────────

export function Divider(props: DividerProps): WriterNode {
  const orientation = props.orientation || 'horizontal'
  if (props.label && orientation === 'horizontal') {
    return (
      <div class={`coreui-divider coreui-divider-horizontal coreui-divider-labeled ${props.className || ''}`} role="separator">
        <span class="coreui-divider-label">{props.label}</span>
      </div>
    )
  }
  return <hr class={`coreui-divider coreui-divider-${orientation} ${props.className || ''}`} />
}

// ── Tag ────────────────────────────────────────────────────────────────

export function Tag(props: TagProps): WriterNode {
  const variant = props.variant || 'default'
  return <span class={`coreui-tag coreui-tag-${variant} ${props.className || ''}`}>{props.label}</span>
}

// ── Statistic ──────────────────────────────────────────────────────────

export function Statistic(props: StatisticProps): WriterNode {
  return (
    <div class={`coreui-statistic ${props.className || ''}`}>
      {props.label && <div class="coreui-statistic-label">{props.label}</div>}
      <div class="coreui-statistic-value">
        {props.prefix && <span class="coreui-statistic-prefix">{props.prefix}</span>}
        <span class="coreui-statistic-number">{props.value}</span>
        {props.suffix && <span class="coreui-statistic-suffix">{props.suffix}</span>}
      </div>
    </div>
  )
}

// ── DescriptionList ────────────────────────────────────────────────────

export function DescriptionList(props: DescriptionListProps): WriterNode {
  return (
    <dl class={`coreui-description-list ${props.className || ''}`}>
      {props.items.map(item => (
        <>
          <dt class="coreui-description-term">{item.term}</dt>
          <dd class="coreui-description-detail">{item.description}</dd>
        </>
      ))}
    </dl>
  )
}

// ── Timeline ───────────────────────────────────────────────────────────

export function Timeline(props: TimelineProps): WriterNode {
  return (
    <ol class={`coreui-timeline ${props.className || ''}`}>
      {props.items.map(item => (
        <li class="coreui-timeline-item">
          <div class="coreui-timeline-marker">
            {item.icon ? (
              <svg class="coreui-timeline-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d={item.icon} fill="currentColor" />
              </svg>
            ) : <span class="coreui-timeline-dot" />}
          </div>
          <div class="coreui-timeline-content">
            <time class="coreui-timeline-time">{item.time}</time>
            <div class="coreui-timeline-title">{item.title}</div>
            {item.content && <div class="coreui-timeline-body">{item.content}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}

// ── Empty ──────────────────────────────────────────────────────────────

export function Empty(props: EmptyProps): WriterNode {
  return (
    <div class={`coreui-empty ${props.className || ''}`}>
      {props.icon && (
        <div class="coreui-empty-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path d={props.icon} fill="currentColor" /></svg>
        </div>
      )}
      <div class="coreui-empty-title">{props.title}</div>
      {props.description && <div class="coreui-empty-description">{props.description}</div>}
      {props.actionLabel && props.actionHref && (
        <a class="coreui-empty-action coreui-btn coreui-btn-primary" href={props.actionHref}>{props.actionLabel}</a>
      )}
    </div>
  )
}

// ── Typography ──────────────────────────────────────────────────────────

export function Typography(props: TypographyProps): WriterNode {
  const variant = props.variant || 'body'
  const align = props.align || 'left'
  const cls = `coreui-typography coreui-typography-${variant} coreui-typography-align-${align} ${props.className || ''}`
  switch (variant) {
    case 'h1': return <h1 class={cls}>{props.children}</h1>
    case 'h2': return <h2 class={cls}>{props.children}</h2>
    case 'h3': return <h3 class={cls}>{props.children}</h3>
    case 'h4': return <h4 class={cls}>{props.children}</h4>
    case 'h5': return <h5 class={cls}>{props.children}</h5>
    case 'h6': return <h6 class={cls}>{props.children}</h6>
    case 'caption': return <span class={cls}>{props.children}</span>
    case 'muted': return <p class={cls}>{props.children}</p>
    case 'body':
    default: return <p class={cls}>{props.children}</p>
  }
}

// ── Image ───────────────────────────────────────────────────────────────
// Fallback uses <object data="primary"> with nested <img src="fallback"> —
// pure HTML, no JS. The browser shows the nested <img> only if the primary
// fails to load.

export function Image(props: ImageProps): WriterNode {
  const loading = props.lazy ? 'lazy' : undefined
  const img = (
    <img
      src={props.src}
      alt={props.alt || ''}
      loading={loading}
      width={props.width}
      height={props.height}
      class={`coreui-image ${props.className || ''}`}
    />
  )
  const picture = props.fallback
    ? <object data={props.src} class="coreui-image-object">{img}</object>
    : img
  if (props.caption) {
    return (
      <figure class="coreui-image-figure">
        {picture}
        <figcaption class="coreui-image-caption">{props.caption}</figcaption>
      </figure>
    )
  }
  return picture
}

// ── IconButton ─────────────────────────────────────────────────────────

export function IconButton(props: IconButtonProps): WriterNode {
  const variant = props.variant || 'primary'
  const size = props.size || 'md'
  const cls = `coreui-iconbtn coreui-iconbtn-${variant} coreui-iconbtn-${size} ${props.className || ''}`
  const icon = (
    <svg class="coreui-iconbtn-svg" viewBox="0 0 24 24" aria-hidden="true">
      <path d={props.icon} fill="currentColor" />
    </svg>
  )
  if (props.href) {
    return (
      <a href={props.href} class={cls} title={props.title} aria-label={props.title}>
        {icon}
        {props.label && <span class="coreui-iconbtn-label">{props.label}</span>}
      </a>
    )
  }
  return (
    <button type="button" class={cls} title={props.title} aria-label={props.title}>
      {icon}
      {props.label && <span class="coreui-iconbtn-label">{props.label}</span>}
    </button>
  )
}
