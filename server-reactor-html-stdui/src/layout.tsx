/**
 * Layout primitives — Layout, Button, Badge, Card.
 */

import { type WriterNode } from 'server-reactor'
import type { ButtonProps, BadgeProps, CardProps, LayoutProps, RibbonProps } from './types.js'
import { useBadgeModel, useButtonModel, useCardModel, useLayoutModel } from './layout-model.js'
import { useRibbonModel } from './ribbon-model.js'

/** Generic model-backed layout container. */
export function Layout(props: LayoutProps): WriterNode {
  const model = props.model || useLayoutModel(props)
  const Tag = model.as as any
  return (
    <Tag class={model.className} style={model.style} role={model.role}>
      {model.children}
    </Tag>
  )
}

/** <Button variant="primary" size="md">Save</Button> */
export function Button(props: ButtonProps): WriterNode {
  const model = props.model || useButtonModel(props)
  if (model.href) {
    return (
      <a
        href={model.href}
        aria-busy={model.loading ? 'true' : undefined}
        data-loading={model.loading ? 'true' : undefined}
        class={model.className}
        style={model.style}
      >
        {model.children}
      </a>
    )
  }
  return (
    <button
      type={model.type}
      disabled={model.disabled}
      aria-busy={model.loading ? 'true' : undefined}
      data-loading={model.loading ? 'true' : undefined}
      class={model.className}
      style={model.style}
      onClick={model.onClick}
    >
      {model.children}
    </button>
  )
}

/** <Badge variant="success">Active</Badge> */
export function Badge(props: BadgeProps): WriterNode {
  const model = props.model || useBadgeModel(props)
  return <span class={model.className}>{model.children}</span>
}

/** <Card title="Summary">...content...</Card> */
export function Card(props: CardProps): WriterNode {
  const model = props.model || useCardModel(props)
  return (
    <div class={model.className}>
      {model.title && <div class="stdui-card-title">{model.title}</div>}
      <div class="stdui-card-body">{model.children}</div>
    </div>
  )
}

export function Ribbon(props: RibbonProps): WriterNode {
  const model = props.model || useRibbonModel({
    items: props.items || [],
    className: props.className,
    ariaLabel: props.ariaLabel,
  })
  return (
    <div class={`stdui-ribbon ${model.className || ''}`} role="toolbar" aria-label={model.ariaLabel || 'Ribbon'}>
      {model.items.map(item => (
        item.active
          ? <span class={`stdui-ribbon-item stdui-ribbon-item-active ${item.className || ''}`} title={item.title}>{item.label}</span>
          : (
            <button
              type="button"
              class={`stdui-ribbon-item stdui-btn stdui-btn-xs stdui-btn-ghost ${item.className || ''}`}
              disabled={item.disabled}
              title={item.title}
              data-query-patch={item.command?.queryPatch ? JSON.stringify(item.command.queryPatch) : undefined}
              data-sidecar-args={item.command?.sidecarArgs ? typeof item.command.sidecarArgs === 'string' ? item.command.sidecarArgs : JSON.stringify(item.command.sidecarArgs) : undefined}
              onClick={item.command?.onClick}
            >
              {item.label}
            </button>
          )
      ))}
    </div>
  )
}
