import type { CodeBlockProps, DividerProps, InfoBoxProps, InfoBoxVariant, LabelGroupProps, LabelProps, ProgressProps, SpinnerProps } from './types.js'

const VARIANT_ICONS: Record<InfoBoxVariant, string> = {
  info: 'ℹ',
  success: '✓',
  warning: '⚠',
  danger: '✕',
}

export function useDividerModel(options: DividerProps) {
  return { className: `stdui-divider ${options.className || ''}` }
}

export type DividerModel = ReturnType<typeof useDividerModel>

export function useLabelModel(options: LabelProps) {
  return {
    className: `stdui-label ${options.className || ''}`,
    children: options.children,
  }
}

export type LabelModel = ReturnType<typeof useLabelModel>

export function useLabelGroupModel(options: LabelGroupProps) {
  return {
    label: options.label,
    className: `stdui-label-group ${options.className || ''}`,
    children: options.children,
  }
}

export type LabelGroupModel = ReturnType<typeof useLabelGroupModel>

export function useInfoBoxModel(options: InfoBoxProps) {
  const variant = options.variant || 'info'
  return {
    variant,
    icon: options.icon ?? VARIANT_ICONS[variant],
    className: `stdui-infobox stdui-infobox-${variant} ${options.className || ''}`,
    children: options.children,
  }
}

export type InfoBoxModel = ReturnType<typeof useInfoBoxModel>

export function useProgressModel(options: ProgressProps) {
  const value = options.value ?? 0
  const clamped = Math.max(0, Math.min(100, value))
  return {
    clamped,
    label: options.label,
    showPercent: !!options.showPercent,
    className: `stdui-progress ${options.className || ''}`,
    fillStyle: { width: `${clamped}%` },
  }
}

export type ProgressModel = ReturnType<typeof useProgressModel>

export function useSpinnerModel(options: SpinnerProps) {
  const size = options.size || 'md'
  return { className: `stdui-spinner stdui-spinner-${size} ${options.className || ''}` }
}

export type SpinnerModel = ReturnType<typeof useSpinnerModel>

export function useCodeBlockModel(options: CodeBlockProps) {
  return {
    className: `stdui-code ${options.className || ''}`,
    codeClassName: options.language ? `language-${options.language}` : '',
    title: options.title,
    children: options.code ?? options.children ?? '',
  }
}

export type CodeBlockModel = ReturnType<typeof useCodeBlockModel>
