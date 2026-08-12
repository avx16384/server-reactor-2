import type { WriterNode } from 'server-reactor'

export interface ColumnDef<T = any> {
  key: string
  label: string
  width?: string
  sortable?: boolean
  render?: (value: any, row: T) => WriterNode
  align?: 'left' | 'center' | 'right'
}

export interface DataGridProps<T = any> {
  columns: ColumnDef<T>[]
  data: T[]
  pageSize?: number
  title?: string
  className?: string
  rowKey?: string
  queryKey?: string
  emptyMessage?: string
  striped?: boolean
  bordered?: boolean
}

export interface ButtonProps {
  label: string
  href?: string
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export interface TabsProps {
  tabs: { label: string; key: string; href: string }[]
  activeKey: string
  className?: string
}

export interface AccordionProps {
  items: { summary: string; content: WriterNode }[]
  className?: string
}

export interface FormProps {
  action: string
  method?: 'GET' | 'POST'
  children?: any
  className?: string
}

export interface TextInputProps {
  name: string
  label?: string
  value?: string
  placeholder?: string
  type?: string
  required?: boolean
  className?: string
}

export interface SelectProps {
  name: string
  label?: string
  value?: string
  options: { value: string; label: string }[]
  required?: boolean
  className?: string
}

export interface LayoutProps {
  direction?: 'row' | 'column' | 'grid'
  gap?: string
  className?: string
  children?: any
}

export interface PanelProps {
  title?: string
  className?: string
  children?: any
}

export interface BadgeProps {
  label: string
  variant?: 'default' | 'success' | 'warning' | 'danger'
}

export interface TreeViewProps {
  nodes: TreeNode[]
  className?: string
}

export interface TreeNode {
  label: string
  href?: string
  children?: TreeNode[]
}

export interface WizardProps {
  steps: { label: string; href: string }[]
  currentStep: number
  className?: string
}

// ── Display / Navigation / Feedback Components ─────────────────────────

export interface CardProps {
  title?: string
  subtitle?: string
  image?: string
  actions?: WriterNode
  children?: WriterNode
  className?: string
}

export type AlertVariant = 'info' | 'success' | 'warning' | 'danger'

export interface AlertProps {
  variant?: AlertVariant
  title?: string
  dismissible?: boolean
  children?: WriterNode
  className?: string
}

export interface ChipProps {
  label: string
  href?: string
  className?: string
}

export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl'

export interface AvatarProps {
  initials?: string
  src?: string
  alt?: string
  size?: AvatarSize
  className?: string
}

export interface BreadcrumbItem {
  label: string
  href?: string
}

export interface BreadcrumbsProps {
  items: BreadcrumbItem[]
  className?: string
}

export interface PaginationProps {
  currentPage: number
  totalPages: number
  /** Function/template that yields the href for a given page number. */
  hrefTemplate?: (page: number) => string
  className?: string
}

export interface StepperStep {
  label: string
  href?: string
}

export interface StepperProps {
  steps: StepperStep[]
  currentStep: number
  className?: string
}

export type ProgressBarVariant = 'default' | 'success' | 'warning' | 'danger' | 'info'

export interface ProgressBarProps {
  /** 0-100 */
  value: number
  label?: string
  variant?: ProgressBarVariant
  /** Show the numeric value next to the bar */
  showValue?: boolean
  className?: string
}

export type SpinnerSize = 'sm' | 'md' | 'lg' | 'xl'

export interface SpinnerProps {
  size?: SpinnerSize
  label?: string
  className?: string
}

export type DividerOrientation = 'horizontal' | 'vertical'

export interface DividerProps {
  orientation?: DividerOrientation
  label?: string
  className?: string
}

export type TagVariant = 'default' | 'success' | 'warning' | 'danger' | 'info'

export interface TagProps {
  label: string
  variant?: TagVariant
  className?: string
}

export interface StatisticProps {
  value: string | number
  label?: string
  prefix?: string
  suffix?: string
  className?: string
}

export interface DescriptionItem {
  term: string
  description: WriterNode
}

export interface DescriptionListProps {
  items: DescriptionItem[]
  className?: string
}

export interface TimelineItem {
  time: string
  title: string
  content?: WriterNode
  icon?: string
}

export interface TimelineProps {
  items: TimelineItem[]
  className?: string
}

export interface EmptyProps {
  title: string
  description?: string
  /** SVG path data for the icon */
  icon?: string
  actionLabel?: string
  actionHref?: string
  className?: string
}

export type TypographyVariant = 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'body' | 'caption' | 'muted'
export type TypographyAlign = 'left' | 'center' | 'right' | 'justify'

export interface TypographyProps {
  variant?: TypographyVariant
  align?: TypographyAlign
  children?: WriterNode
  className?: string
}

export interface ImageProps {
  src: string
  alt?: string
  caption?: string
  lazy?: boolean
  /** Fallback image src used if the primary src fails (via onerror) */
  fallback?: string
  width?: string | number
  height?: string | number
  className?: string
}

export interface IconButtonProps {
  /** SVG path data */
  icon: string
  title: string
  href?: string
  label?: string
  variant?: 'primary' | 'secondary' | 'ghost'
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

export interface CoreUiStyleProps {
  /** Optional wrapper id for the <style> tag (e.g. for de-duplication logic in the host app). */
  id?: string
  /** When true, only emit CSS for the new display components (skip the original set). */
  displayOnly?: boolean
}
