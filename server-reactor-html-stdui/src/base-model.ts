import { useSimpleRequest, useTriggerQueryPatch } from 'server-reactor'
import type {
  AlertProps,
  AppBarProps,
  AvatarGroupProps,
  AvatarProps,
  BoxProps,
  BreadcrumbsProps,
  ButtonGroupProps,
  ChipProps,
  ContainerProps,
  GridProps,
  LinearProgressProps,
  ListItemProps,
  ListProps,
  PaperProps,
  PaginationProps,
  RatingProps,
  SkeletonProps,
  StackProps,
  StepperProps,
  SwitchProps,
  ToolbarProps,
  TooltipProps,
  TypographyProps,
} from './types.js'
import { joinClassNames } from './class-map.js'

export function useBoxModel(options: BoxProps) {
  return {
    as: options.as || 'div',
    role: options.role,
    title: options.title,
    classTokens: ['stdui-box', options.className],
    style: options.style,
    children: options.children,
  }
}

export type BoxModel = ReturnType<typeof useBoxModel>

export function useContainerModel(options: ContainerProps) {
  const maxWidth = options.maxWidth || 'lg'
  return {
    as: options.as || 'div',
    classTokens: ['stdui-container', `stdui-container-${maxWidth}`, options.disableGutters && 'stdui-container-no-gutters', options.className],
    children: options.children,
  }
}

export type ContainerModel = ReturnType<typeof useContainerModel>

export function useStackModel(options: StackProps) {
  return {
    as: options.as || 'div',
    classTokens: [
      'stdui-stack',
      `stdui-stack-${options.direction || 'column'}`,
      options.wrap && 'stdui-stack-wrap',
      options.className,
    ],
    style: {
      ...(options.style || {}),
      ...(options.gap ? { gap: typeof options.gap === 'number' ? `${options.gap}px` : options.gap } : {}),
    },
    children: options.children,
  }
}

export type StackModel = ReturnType<typeof useStackModel>

export function useGridModel(options: GridProps) {
  return {
    as: options.as || 'div',
    classTokens: ['stdui-grid-layout', options.className],
    style: {
      ...(options.style || {}),
      ...(options.columns ? { gridTemplateColumns: options.columns } : {}),
      ...(options.gap ? { gap: options.gap } : {}),
    },
    children: options.children,
  }
}

export type GridModel = ReturnType<typeof useGridModel>

export function usePaperModel(options: PaperProps) {
  return {
    as: options.as || 'div',
    classTokens: ['stdui-paper', `stdui-paper-${options.variant || 'outlined'}`, options.className],
    children: options.children,
  }
}

export type PaperModel = ReturnType<typeof usePaperModel>

export interface PaginationItemModel {
  key: string
  label: string
  page: number
  current?: boolean
  disabled?: boolean
  ellipsis?: boolean
}

function range(start: number, end: number): number[] {
  const out: number[] = []
  for (let value = start; value <= end; value++) out.push(value)
  return out
}

function paginationItems(count: number, page: number, siblingCount: number, boundaryCount: number): PaginationItemModel[] {
  const safeCount = Math.max(1, Math.floor(count))
  const safePage = Math.min(Math.max(1, Math.floor(page)), safeCount)
  const startPages = range(1, Math.min(boundaryCount, safeCount))
  const endPages = range(Math.max(safeCount - boundaryCount + 1, boundaryCount + 1), safeCount)
  const siblingsStart = Math.max(
    Math.min(safePage - siblingCount, safeCount - boundaryCount - siblingCount * 2 - 1),
    boundaryCount + 2,
  )
  const siblingsEnd = Math.min(
    Math.max(safePage + siblingCount, boundaryCount + siblingCount * 2 + 2),
    endPages.length > 0 ? endPages[0] - 2 : safeCount - 1,
  )

  const pages: PaginationItemModel[] = []
  for (const value of startPages) pages.push({ key: `p${value}`, label: String(value), page: value, current: value === safePage })
  if (siblingsStart > boundaryCount + 2) {
    pages.push({ key: 'start-ellipsis', label: '...', page: Math.max(1, siblingsStart - 1), ellipsis: true, disabled: true })
  } else if (boundaryCount + 1 < safeCount - boundaryCount) {
    const value = boundaryCount + 1
    pages.push({ key: `p${value}`, label: String(value), page: value, current: value === safePage })
  }
  for (const value of range(siblingsStart, siblingsEnd)) pages.push({ key: `p${value}`, label: String(value), page: value, current: value === safePage })
  if (siblingsEnd < safeCount - boundaryCount - 1) {
    pages.push({ key: 'end-ellipsis', label: '...', page: Math.min(safeCount, siblingsEnd + 1), ellipsis: true, disabled: true })
  } else if (safeCount - boundaryCount > boundaryCount) {
    const value = safeCount - boundaryCount
    if (!pages.some(item => item.page === value && !item.ellipsis)) pages.push({ key: `p${value}`, label: String(value), page: value, current: value === safePage })
  }
  for (const value of endPages) {
    if (!pages.some(item => item.page === value && !item.ellipsis)) pages.push({ key: `p${value}`, label: String(value), page: value, current: value === safePage })
  }
  return pages
}

export function usePaginationModel(options: PaginationProps) {
  const req = useSimpleRequest()
  const patchQuery = useTriggerQueryPatch()
  const queryParam = options.queryParam || 'page'
  const count = Math.max(1, Math.floor(options.count || 1))
  const fallbackPage = Math.max(1, Math.floor(options.page || 1))
  const queryPage = Number.parseInt(String(req.query?.[queryParam] || ''), 10)
  const page = Math.min(Math.max(Number.isFinite(queryPage) ? queryPage : fallbackPage, 1), count)
  const disabled = !!options.disabled
  const items = paginationItems(count, page, Math.max(0, options.siblingCount ?? 1), Math.max(0, options.boundaryCount ?? 1))

  function goTo(nextPage: number): void | Promise<void> {
    const safePage = Math.min(Math.max(Math.floor(nextPage), 1), count)
    req.query = { ...(req.query || {}), [queryParam]: String(safePage) }
    patchQuery({ [queryParam]: safePage === fallbackPage ? null : safePage })
    return options.onChange?.(safePage)
  }

  return {
    count,
    page,
    queryParam,
    disabled,
    hidePrevNext: !!options.hidePrevNext,
    items,
    goTo,
    classTokens: ['stdui-pagination', options.className],
  }
}

export type PaginationModel = ReturnType<typeof usePaginationModel>

export interface RatingItemModel {
  value: number
  active: boolean
  label: string
}

export function useRatingModel(options: RatingProps) {
  const req = useSimpleRequest()
  const patchQuery = useTriggerQueryPatch()
  const max = Math.max(1, Math.floor(options.max || 5))
  const fallbackValue = Math.min(Math.max(Math.floor(options.value || 0), 0), max)
  const queryParam = options.queryParam || options.name || 'rating'
  const queryValue = Number.parseInt(String(req.query?.[queryParam] || ''), 10)
  const value = Math.min(Math.max(Number.isFinite(queryValue) ? queryValue : fallbackValue, 0), max)
  const label = options.label || 'Rating'

  function setValue(nextValue: number): void | Promise<void> {
    const safeValue = Math.min(Math.max(Math.floor(nextValue), 0), max)
    req.query = { ...(req.query || {}), [queryParam]: String(safeValue) }
    patchQuery({ [queryParam]: safeValue === fallbackValue ? null : safeValue })
    return options.onChange?.(safeValue)
  }

  return {
    max,
    value,
    queryParam,
    label,
    disabled: !!options.disabled,
    items: range(1, max).map(itemValue => ({
      value: itemValue,
      active: itemValue <= value,
      label: `${label} ${itemValue} of ${max}`,
    })),
    setValue,
    classTokens: ['stdui-rating', options.className],
  }
}

export type RatingModel = ReturnType<typeof useRatingModel>

export function useAppBarModel(options: AppBarProps) {
  return {
    as: options.as || 'header',
    role: options.role || 'banner',
    classTokens: ['stdui-appbar', `stdui-appbar-${options.position || 'static'}`, options.className],
    children: options.children,
  }
}

export type AppBarModel = ReturnType<typeof useAppBarModel>

export function useToolbarModel(options: ToolbarProps) {
  return {
    as: options.as || 'div',
    role: options.role || 'toolbar',
    classTokens: ['stdui-toolbar', options.dense && 'stdui-toolbar-dense', options.className],
    children: options.children,
  }
}

export type ToolbarModel = ReturnType<typeof useToolbarModel>

export function useTypographyModel(options: TypographyProps) {
  const variant = options.variant || 'body'
  const defaultTag = variant === 'h1' || variant === 'h2' || variant === 'h3' ? variant : variant === 'caption' ? 'span' : 'p'
  return {
    as: options.as || defaultTag,
    classTokens: ['stdui-typography', `stdui-typography-${variant}`, options.muted && 'stdui-typography-muted', options.className],
    children: options.children,
  }
}

export type TypographyModel = ReturnType<typeof useTypographyModel>

export function useAvatarModel(options: AvatarProps) {
  const label = options.alt || options.children || ''
  const initials = options.initials || String(label).trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('')
  return {
    src: options.src,
    alt: options.alt || String(label),
    initials,
    classTokens: ['stdui-avatar', `stdui-avatar-${options.size || 'md'}`, options.className],
  }
}

export type AvatarModel = ReturnType<typeof useAvatarModel>

export function useAvatarGroupModel(options: AvatarGroupProps) {
  const max = options.max ?? options.items.length
  const visible = options.items.slice(0, max)
  const overflow = Math.max(0, options.items.length - visible.length)
  return {
    visible,
    overflow,
    classTokens: ['stdui-avatar-group', options.className],
  }
}

export type AvatarGroupModel = ReturnType<typeof useAvatarGroupModel>

export function useChipModel(options: ChipProps) {
  return {
    label: options.label ?? options.children,
    onDelete: options.onDelete,
    disabled: !!options.disabled,
    classTokens: [
      'stdui-chip',
      `stdui-chip-${options.variant || 'filled'}`,
      `stdui-chip-${options.color || 'default'}`,
      options.onDelete && 'stdui-chip-deletable',
      options.className,
    ],
  }
}

export type ChipModel = ReturnType<typeof useChipModel>

export function useListModel(options: ListProps) {
  return {
    as: options.ordered ? 'ol' : 'ul',
    classTokens: ['stdui-list-root', options.dense && 'stdui-list-dense', options.className],
    items: options.items,
    children: options.children,
  }
}

export type ListModel = ReturnType<typeof useListModel>

export function useListItemModel(options: ListItemProps) {
  return {
    classTokens: ['stdui-list-item', options.selected && 'stdui-list-item-selected', options.className],
    primary: options.primary,
    secondary: options.secondary,
    leading: options.leading,
    action: options.action,
    children: options.children,
  }
}

export type ListItemModel = ReturnType<typeof useListItemModel>

export function useAlertModel(options: AlertProps) {
  const severity = options.severity || 'info'
  return {
    severity,
    title: options.title,
    classTokens: ['stdui-alert', `stdui-alert-${severity}`, options.className],
    children: options.children,
  }
}

export type AlertModel = ReturnType<typeof useAlertModel>

export function useSkeletonModel(options: SkeletonProps) {
  return {
    as: options.as || 'span',
    classTokens: ['stdui-skeleton', `stdui-skeleton-${options.variant || 'text'}`, options.animated !== false && 'stdui-skeleton-animated', options.className],
    style: {
      ...(options.width ? { width: options.width } : {}),
      ...(options.height ? { height: options.height } : {}),
    },
  }
}

export type SkeletonModel = ReturnType<typeof useSkeletonModel>

export function useLinearProgressModel(options: LinearProgressProps) {
  const value = Math.max(0, Math.min(100, options.value ?? 0))
  return {
    value,
    label: options.label,
    classTokens: ['stdui-linear-progress', options.className],
    barStyle: { width: `${value}%` },
  }
}

export type LinearProgressModel = ReturnType<typeof useLinearProgressModel>

export function useBreadcrumbsModel(options: BreadcrumbsProps) {
  return {
    items: options.items,
    separator: options.separator || '/',
    classTokens: ['stdui-breadcrumbs', options.className],
  }
}

export type BreadcrumbsModel = ReturnType<typeof useBreadcrumbsModel>

export function useStepperModel(options: StepperProps) {
  return {
    steps: options.steps,
    activeStep: options.activeStep ?? 0,
    orientation: options.orientation || 'horizontal',
    classTokens: ['stdui-stepper', `stdui-stepper-${options.orientation || 'horizontal'}`, options.className],
  }
}

export type StepperModel = ReturnType<typeof useStepperModel>

export function useButtonGroupModel(options: ButtonGroupProps) {
  return {
    classTokens: ['stdui-button-group', `stdui-button-group-${options.orientation || 'horizontal'}`, options.className],
    children: options.children,
  }
}

export type ButtonGroupModel = ReturnType<typeof useButtonGroupModel>

export function useSwitchModel(options: SwitchProps) {
  return {
    name: options.name,
    checked: !!options.checked,
    label: options.label,
    disabled: !!options.disabled,
    onChange: options.onChange,
    classTokens: ['stdui-switch', options.className],
  }
}

export type SwitchModel = ReturnType<typeof useSwitchModel>

export function useTooltipModel(options: TooltipProps) {
  return {
    title: options.title,
    classTokens: ['stdui-tooltip', options.className],
    children: options.children,
  }
}

export type TooltipModel = ReturnType<typeof useTooltipModel>

export function classNameFromTokens(tokens: Array<string | false | null | undefined>): string {
  return joinClassNames(...tokens)
}
