import type { WriterNode } from 'server-reactor'
import type { BadgeProps, ButtonProps, CardProps, LayoutProps } from './types.js'

export function useLayoutModel(options: LayoutProps) {
  const directionClass = options.direction ? `stdui-layout-${options.direction}` : 'stdui-layout-block'
  const alignClass = options.align ? `stdui-layout-align-${options.align}` : ''
  const justifyClass = options.justify ? `stdui-layout-justify-${options.justify}` : ''
  const wrapClass = options.wrap ? 'stdui-layout-wrap' : ''
  const scrollClass = options.scroll ? `stdui-layout-scroll-${options.scroll}` : ''
  const style = {
    ...(options.style || {}),
    ...(options.gap ? { gap: options.gap } : {}),
    ...(options.columns ? { gridTemplateColumns: options.columns } : {}),
    ...(options.rows ? { gridTemplateRows: options.rows } : {}),
  }
  return {
    as: options.as || 'div',
    role: options.role,
    className: `stdui-layout ${directionClass} ${alignClass} ${justifyClass} ${wrapClass} ${scrollClass} ${options.className || ''}`,
    style: Object.keys(style).length ? style : undefined,
    children: options.children as WriterNode,
  }
}

export type LayoutModel = ReturnType<typeof useLayoutModel>

export function useButtonModel(options: ButtonProps) {
  const toneVariant = options.tone === 'plain' ? 'default' : options.tone
  const variant = options.variant || toneVariant
  const variantClass = variant ? `stdui-btn-${variant}` : ''
  const sizeClass = options.size ? `stdui-btn-${options.size}` : 'stdui-btn-md'
  return {
    type: options.type || 'submit',
    href: options.href,
    disabled: !!(options.disabled || options.loading),
    loading: !!options.loading,
    className: `stdui-btn ${variantClass} ${sizeClass} ${options.loading ? 'stdui-btn-loading' : ''} ${options.className || ''}`,
    style: options.style,
    onClick: options.onClick,
    children: options.children as WriterNode,
  }
}

export type ButtonModel = ReturnType<typeof useButtonModel>

export function useBadgeModel(options: BadgeProps) {
  const variantClass = options.variant ? `stdui-badge-${options.variant}` : 'stdui-badge-default'
  return {
    className: `stdui-badge ${variantClass}`,
    children: options.children,
  }
}

export type BadgeModel = ReturnType<typeof useBadgeModel>

export function useCardModel(options: CardProps) {
  return {
    title: options.title,
    className: `stdui-card ${options.className || ''}`,
    children: options.children,
  }
}

export type CardModel = ReturnType<typeof useCardModel>
