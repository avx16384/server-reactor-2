/**
 * Shared types for server-reactor-html-stdui components.
 */

import type { WriterNode } from 'server-reactor'
import type { IRibbonItemModel, RibbonCommand, RibbonModel } from './ribbon-model.js'
import type { PanelModel } from './panel-model.js'
import type { TabsModel } from './tabs-model.js'
import type { AccordionModel } from './accordion-model.js'
import type { TreeViewModel } from './treeview-model.js'
import type { ColorInputModel, DropdownModel, NumericInputModel, RadioGroupModel, SliderModel, ToggleModel } from './input-model.js'
import type { ContextMenuModel } from './context-menu-model.js'
import type { WizardModel } from './wizard-model.js'
import type { ModalModel } from './modal-model.js'
import type { CheckboxFieldModel, FormModel, SelectFieldModel, TextFieldModel } from './form-model.js'
import type { BadgeModel, ButtonModel, CardModel, LayoutModel } from './layout-model.js'
import type { CodeBlockModel, DividerModel, InfoBoxModel, LabelGroupModel, LabelModel, ProgressModel, SpinnerModel } from './display-model.js'
import type { StduiStyleModel } from './css.js'
import type {
  AlertModel,
  AppBarModel,
  AvatarGroupModel,
  AvatarModel,
  BoxModel,
  BreadcrumbsModel,
  ButtonGroupModel,
  ChipModel,
  ContainerModel,
  GridModel,
  LinearProgressModel,
  ListItemModel,
  ListModel,
  PaperModel,
  PaginationModel,
  RatingModel,
  SkeletonModel,
  StackModel,
  StepperModel,
  SwitchModel,
  ToolbarModel,
  TooltipModel,
  TypographyModel,
} from './base-model.js'

// ── Simple DataGrid Types (core/light-client) ──────────────────────────
// A basic server-rendered table with sorting, pagination, and filtering
// via query params. No client-side JavaScript, no inline editing.
// The streaming-ui package extends these with heavy-client features.

export interface ColumnDef<T = any> {
  /** Unique column key — must match a key in data rows */
  key: string
  /** Display header label */
  label: string
  /** Column width (CSS) */
  width?: string
  /** Is this column sortable? */
  sortable?: boolean
  /** Is this column filterable? */
  filterable?: boolean
  /** Custom cell renderer — receives cell value and row data, returns TSX */
  render?: (value: any, row: T) => WriterNode
  /** Cell alignment */
  align?: 'left' | 'center' | 'right'
  /** Keep cell content on one line */
  nowrap?: boolean
  /** Extra header cell class */
  headerClassName?: string
  /** Extra body cell class or per-row class factory */
  cellClassName?: string | ((value: any, row: T) => string)
}

export interface DataGridProps<T = any> {
  /** Column definitions */
  columns: ColumnDef<T>[]
  /** Row data array */
  data: T[]
  /** Rows per page (default 10) */
  pageSize?: number
  /** Page size choices shown in the toolbar */
  pageSizeOptions?: number[]
  /** Grid caption / title */
  title?: string
  /** CSS class for the table */
  className?: string
  /** Row key field (default: 'id') */
  rowKey?: string
  /** Query namespace so multiple grids on one page don't share params */
  queryKey?: string
  /** Empty state message */
  emptyMessage?: string
  /** Stripe alternating body rows */
  striped?: boolean
  /** Highlight rows on hover */
  hover?: boolean
  /** Add vertical and horizontal cell borders */
  bordered?: boolean
  /** Keep the table header visible inside the scroll area */
  stickyHeader?: boolean
  /** Maximum scroll height for the table body */
  maxHeight?: string
  /** Render the grid as its own Partial island so refresh only re-renders this grid. Defaults to true. */
  island?: boolean
  /** Explicit Partial island path. Defaults to /stdui/grid/<queryKey|title|data> */
  islandPath?: string
  /** Enable row selection via query params + __rc.patch partial refresh */
  selectable?: boolean
  /** Selection modes available for runtime switching via the toolbar. When provided, mode-switching buttons are shown. */
  selectionModes?: Array<'row' | 'cell'>
  /** Query key suffix for the active selection mode. Defaults to selMode. */
  selectionModeParam?: string
  /** Query key suffix for selected row keys. Defaults to selected. */
  selectionParam?: string
}

export type RibbonItem = IRibbonItemModel
export type { RibbonCommand }

export interface RibbonProps {
  items?: RibbonItem[]
  model?: RibbonModel
  className?: string
  ariaLabel?: string
}

// ── Form Types ─────────────────────────────────────────────────────────

export interface FormProps {
  /** Optional model. Defaults to useFormModel(). */
  model?: FormModel
  action?: string
  method?: string
  children?: any
  className?: string
  /** Server-side submit callback via sidecar; prevents browser POST. */
  onSubmit?: (data: Record<string, any>) => void | Promise<void>
  /** Explicit Partial island path for submit refresh. */
  islandPath?: string
}

export interface TextInputProps {
  name: string
  /** Optional model. Defaults to useTextFieldModel(). */
  model?: TextFieldModel
  label?: string
  value?: string
  placeholder?: string
  type?: string
  required?: boolean
  disabled?: boolean
  error?: string
  /** Server-side value change callback via sidecar. */
  onChange?: (value: string) => void | Promise<void>
  /** Server-side input callback via sidecar. */
  onInput?: (value: string) => void | Promise<void>
  /** Extra input class. */
  className?: string
  /** Extra wrapper class. */
  wrapperClassName?: string
  /** Inline input style. */
  style?: any
  /** Explicit Partial island path for change/input refresh. */
  islandPath?: string
}

export interface SelectProps {
  name: string
  /** Optional model. Defaults to useSelectFieldModel(). */
  model?: SelectFieldModel
  label?: string
  value?: string
  options: { value: string; label: string }[]
  required?: boolean
  disabled?: boolean
  error?: string
  placeholder?: string
  /** Server-side selection callback via sidecar. */
  onChange?: (value: string) => void | Promise<void>
  /** Extra select class. */
  className?: string
  /** Extra wrapper class. */
  wrapperClassName?: string
  /** Inline select style. */
  style?: any
  /** Explicit Partial island path for change refresh. */
  islandPath?: string
}

export interface CheckboxProps {
  name: string
  /** Optional model. Defaults to useCheckboxFieldModel(). */
  model?: CheckboxFieldModel
  label?: string
  checked?: boolean
  disabled?: boolean
  /** Server-side checked callback via sidecar. */
  onChange?: (checked: boolean) => void | Promise<void>
  /** Extra input class. */
  className?: string
  /** Extra wrapper class. */
  wrapperClassName?: string
  /** Inline input style. */
  style?: any
  /** Explicit Partial island path for change refresh. */
  islandPath?: string
}

export interface TextAreaProps {
  name: string
  /** Optional model. Defaults to useTextFieldModel(). */
  model?: TextFieldModel
  label?: string
  value?: string
  placeholder?: string
  rows?: number
  required?: boolean
  error?: string
  disabled?: boolean
  /** Server-side value change callback via sidecar. */
  onChange?: (value: string) => void | Promise<void>
  /** Server-side input callback via sidecar. */
  onInput?: (value: string) => void | Promise<void>
  /** Extra textarea class. */
  className?: string
  /** Extra wrapper class. */
  wrapperClassName?: string
  /** Inline textarea style. */
  style?: any
  /** Explicit Partial island path for change/input refresh. */
  islandPath?: string
}

// ── Layout Types ────────────────────────────────────────────────────────

export interface StduiStyleProps {
  /** Optional model. Defaults to useStduiStyleModel(). */
  model?: StduiStyleModel
  children?: any
  provideMapping?: boolean
}

export interface LayoutProps {
  /** Optional model. Defaults to useLayoutModel(). */
  model?: LayoutModel
  /** Rendered element tag. Defaults to div. */
  as?: 'div' | 'section' | 'header' | 'footer' | 'main' | 'aside' | 'nav' | 'article' | 'span'
  /** Layout direction. Defaults to block. */
  direction?: 'block' | 'inline' | 'row' | 'column' | 'grid'
  /** CSS gap value. */
  gap?: string
  /** Flex/grid alignment. */
  align?: 'start' | 'center' | 'end' | 'stretch'
  /** Flex/grid justification. */
  justify?: 'start' | 'center' | 'end' | 'between'
  /** Enable wrapping for row/inline layouts. */
  wrap?: boolean
  /** Scroll behavior for overflow content. */
  scroll?: 'x' | 'y' | 'both'
  /** Grid template columns when direction is grid. */
  columns?: string
  /** Grid template rows when direction is grid. */
  rows?: string
  /** ARIA role override. */
  role?: string
  /** Extra CSS class. */
  className?: string
  /** Inline style object/string. */
  style?: any
  children?: any
}

// ── Mapped Base Component Types ────────────────────────────────────────

export interface BoxProps {
  model?: BoxModel
  as?: 'div' | 'section' | 'header' | 'footer' | 'main' | 'aside' | 'nav' | 'article' | 'span'
  role?: string
  title?: string
  className?: string
  style?: any
  children?: any
}

export interface ContainerProps {
  model?: ContainerModel
  as?: 'div' | 'section' | 'main'
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | 'fluid'
  disableGutters?: boolean
  className?: string
  children?: any
}

export interface StackProps {
  model?: StackModel
  as?: 'div' | 'section' | 'span'
  direction?: 'row' | 'column'
  gap?: string | number
  wrap?: boolean
  className?: string
  style?: any
  children?: any
}

export interface GridProps {
  model?: GridModel
  as?: 'div' | 'section'
  columns?: string
  gap?: string
  className?: string
  style?: any
  children?: any
}

export interface PaperProps {
  model?: PaperModel
  as?: 'div' | 'section' | 'article'
  variant?: 'outlined' | 'plain'
  className?: string
  children?: any
}

export interface AppBarProps {
  model?: AppBarModel
  as?: 'header' | 'nav'
  position?: 'static' | 'sticky'
  role?: string
  className?: string
  children?: any
}

export interface ToolbarProps {
  model?: ToolbarModel
  as?: 'div' | 'nav'
  dense?: boolean
  role?: string
  className?: string
  children?: any
}

export interface TypographyProps {
  model?: TypographyModel
  as?: 'h1' | 'h2' | 'h3' | 'p' | 'span' | 'strong' | 'small'
  variant?: 'h1' | 'h2' | 'h3' | 'body' | 'caption'
  muted?: boolean
  className?: string
  children?: any
}

export interface AvatarProps {
  model?: AvatarModel
  src?: string
  alt?: string
  initials?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
  children?: any
}

export interface AvatarGroupProps {
  model?: AvatarGroupModel
  items: AvatarProps[]
  max?: number
  className?: string
}

export interface ChipProps {
  model?: ChipModel
  label?: any
  color?: 'default' | 'primary' | 'success' | 'warning' | 'danger'
  variant?: 'filled' | 'outlined'
  disabled?: boolean
  onDelete?: () => void | Promise<void>
  className?: string
  children?: any
}

export interface ListProps {
  model?: ListModel
  ordered?: boolean
  dense?: boolean
  /** Compatibility prop used by the public demo site. */
  items?: Array<string | import('server-reactor').WriterNode>
  className?: string
  children?: any
}

export interface ListItemProps {
  model?: ListItemModel
  primary?: any
  secondary?: any
  leading?: any
  action?: any
  selected?: boolean
  className?: string
  children?: any
}

export interface AlertProps {
  model?: AlertModel
  severity?: 'info' | 'success' | 'warning' | 'danger'
  title?: string
  className?: string
  children?: any
}

export interface SkeletonProps {
  model?: SkeletonModel
  as?: 'span' | 'div'
  variant?: 'text' | 'rectangular' | 'circular'
  width?: string
  height?: string
  animated?: boolean
  className?: string
}

export interface LinearProgressProps {
  model?: LinearProgressModel
  value?: number
  label?: string
  className?: string
}

export interface BreadcrumbItem {
  label: any
  href?: string
}

export interface BreadcrumbsProps {
  model?: BreadcrumbsModel
  items: BreadcrumbItem[]
  separator?: string
  className?: string
}

export interface StepperStep {
  label: string
  description?: string
}

export interface StepperProps {
  model?: StepperModel
  steps: StepperStep[]
  activeStep?: number
  orientation?: 'horizontal' | 'vertical'
  className?: string
}

export interface ButtonGroupProps {
  model?: ButtonGroupModel
  orientation?: 'horizontal' | 'vertical'
  className?: string
  children?: any
}

export interface TooltipProps {
  model?: TooltipModel
  title: string
  className?: string
  children?: any
}

export interface SwitchProps {
  model?: SwitchModel
  name: string
  checked?: boolean
  label?: string
  disabled?: boolean
  onChange?: (checked: boolean) => void | Promise<void>
  className?: string
}

// ── Pagination Types ───────────────────────────────────────────────────

export interface PaginationProps {
  model?: PaginationModel
  /** Total number of pages. */
  count: number
  /** Current page fallback when no query value exists. Defaults to 1. */
  page?: number
  /** Query key used for page state. Defaults to "page". */
  queryParam?: string
  /** Number of sibling pages around the current page. Defaults to 1. */
  siblingCount?: number
  /** Number of boundary pages at each edge. Defaults to 1. */
  boundaryCount?: number
  /** Hide previous/next buttons. */
  hidePrevNext?: boolean
  /** Disable all controls. */
  disabled?: boolean
  /** Called after a page button is selected. */
  onChange?: (page: number) => void | Promise<void>
  className?: string
}

export interface RatingProps {
  model?: RatingModel
  /** Field/query name. Defaults to "rating". */
  name?: string
  /** Current value fallback when no query value exists. */
  value?: number
  /** Maximum rating value. Defaults to 5. */
  max?: number
  /** Query key used for rating state. Defaults to name. */
  queryParam?: string
  /** Disable all buttons. */
  disabled?: boolean
  /** Called after a rating button is selected. */
  onChange?: (value: number) => void | Promise<void>
  /** Accessible label prefix. */
  label?: string
  className?: string
}

export interface ButtonProps {
  /** Optional model. Defaults to useButtonModel(). */
  model?: ButtonModel
  type?: 'submit' | 'button' | 'reset'
  variant?: 'primary' | 'danger' | 'ghost' | 'default'
  /** Compatibility alias used by the public demo site. */
  tone?: 'plain' | 'primary' | 'success' | 'warning'
  /** Render as an anchor when href is provided. */
  href?: string
  size?: 'sm' | 'md' | 'lg'
  disabled?: boolean
  /** Render a busy state for long-running server actions. */
  loading?: boolean
  /** Server event handler bound through reactor sidecar/partial refresh. */
  onClick?: () => void | Promise<void>
  /** Extra CSS class. */
  className?: string
  /** Inline style object/string for demos and compact controls. */
  style?: any
  children?: any
}

export interface BadgeProps {
  /** Optional model. Defaults to useBadgeModel(). */
  model?: BadgeModel
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
  children?: any
}

export interface CardProps {
  /** Optional model. Defaults to useCardModel(). */
  model?: CardModel
  title?: string
  className?: string
  children?: any
}

// ── Tabs Types ──────────────────────────────────────────────────────────

export interface TabsProps {
  /** Tab items — each has a label and content */
  items: { label: string; content: WriterNode }[]
  /** Optional model. Defaults to useTabsModel(). */
  model?: TabsModel
  /** Query param name for active tab (default: "tab") */
  queryParam?: string
  /** Default active tab index (0-based) */
  defaultIndex?: number
  /** Explicit Partial island path. Defaults to /stdui/tabs/<queryParam> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Patch Animation Types ──────────────────────────────────────────────

export interface PatchMoveMergeOptions {
  /** CSS selector for keyed elements that should be moved instead of recreated */
  itemSelector?: string
  /** Attribute used as the stable move key */
  keyAttribute?: string
  /** Attribute that controls move behavior on an element/subtree */
  moveAttribute?: string
  /** Default move behavior when no moveAttribute is present */
  moveEnabled?: boolean
  /** Class added while a node is animating */
  movedClass?: string
  /** CSS transition applied after the pre-move transform is set */
  transition?: string
  /** Time before movedClass is removed */
  cleanupMs?: number
}

// ── Accordion Types ────────────────────────────────────────────────────

export interface AccordionItem {
  /** Section title */
  title: string
  /** Section content */
  content: WriterNode
  /** Is this item open by default? */
  open?: boolean
}

export interface AccordionProps {
  /** Accordion items */
  items: AccordionItem[]
  /** Optional model. Defaults to useAccordionModel(). */
  model?: AccordionModel
  /** Query param prefix for open state (default: "acc") — ?acc_0=1&acc_2=1 */
  queryParam?: string
  /** Allow multiple items open at once? */
  multiple?: boolean
  /** Explicit Partial island path. Defaults to /stdui/accordion/<queryParam> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Modal Types ────────────────────────────────────────────────────────

export interface ModalProps {
  /** Modal title */
  title?: string
  /** Modal body content */
  children?: any
  /** Optional model. Defaults to useModalModel(). */
  model?: ModalModel
  /** Submit callback (sidecar mechanism, NOT form POST) */
  onSubmit?: (args?: any) => void | Promise<void>
  /** Footer content (buttons, etc.) */
  footer?: WriterNode
  /** Is the modal open? (driven by query param or useState) */
  open?: boolean
  /** Dialog size preset */
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'fullscreen'
  /** Custom max width for the dialog */
  maxWidth?: string
  /** Query parameter removed by the built-in close link (default: modal) */
  closeQueryParam?: string
  /** Optional server-side close handler. Use query state setters here to close without navigation. */
  onClose?: () => void | Promise<void>
  /** Explicit Partial island path when modal uses its own island. Defaults to /stdui/modal/<title|dialog> */
  islandPath?: string
  /** Enable built-in client-side dragging from the dialog header */
  draggable?: boolean
  /** Persist drag position. localStorage is client-owned and transferred by header only when declared; query is shareable; cookie is sent on every request; client is current DOM only. */
  dragPersist?: 'client' | 'query' | 'cookie' | 'localStorage'
  /** Query key used when dragPersist is query. Default: modalPos */
  dragQueryKey?: string
  /** Cookie key used when dragPersist is cookie. Defaults to dragQueryKey. */
  dragCookieKey?: string
  /** localStorage key used when dragPersist is localStorage. Defaults to dragQueryKey. */
  dragStorageKey?: string
  /** CSS selector for a custom drag handle inside the modal. Defaults to the header. */
  dragHandleSelector?: string
  /** Initial x offset in px for draggable dialogs */
  initialX?: number
  /** Initial y offset in px for draggable dialogs */
  initialY?: number
  /** CSS class */
  className?: string
}

// ── Wizard Types ───────────────────────────────────────────────────────

export interface WizardStep {
  /** Step title */
  title: string
  /** Step content */
  content: WriterNode
}

export interface WizardProps {
  /** Wizard steps */
  steps: WizardStep[]
  /** Optional model. Defaults to useWizardModel(). */
  model?: WizardModel
  /** Submit callback for final step (sidecar mechanism, NOT form POST) */
  onSubmit: (args?: any) => void | Promise<void>
  /** Query param name for current step (default: "step") */
  queryParam?: string
  /** Explicit Partial island path. Defaults to /stdui/wizard/<className|form> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Dropdown Types ──────────────────────────────────────────────────────

export interface DropdownOption {
  value: string
  label: string
}

export interface DropdownProps {
  /** Dropdown name */
  name: string
  /** Label */
  label?: string
  /** Options */
  options: DropdownOption[]
  /** Optional model. Defaults to useDropdownModel(). */
  model?: DropdownModel
  /** Currently selected value */
  value?: string
  /** Placeholder text */
  placeholder?: string
  /** Selection change callback (sidecar mechanism, NOT form POST) */
  onChange?: (value: string) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/dropdown/<name> */
  islandPath?: string
  /** Error message */
  error?: string
  /** Required? */
  required?: boolean
  /** CSS class */
  className?: string
}

// ── NumericInput Types ─────────────────────────────────────────────────

export interface NumericInputProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Current value */
  value?: number
  /** Optional model. Defaults to useNumericInputModel(). */
  model?: NumericInputModel
  /** Minimum value */
  min?: number
  /** Maximum value */
  max?: number
  /** Step increment (default: 1) */
  step?: number
  /** Placeholder */
  placeholder?: string
  /** Required? */
  required?: boolean
  /** Disabled? */
  disabled?: boolean
  /** Error message */
  error?: string
  /** Change callback (sidecar mechanism) */
  onChange?: (value: number) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/numeric/<name> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Slider Types ───────────────────────────────────────────────────────

export interface SliderProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Current value */
  value?: number
  /** Optional model. Defaults to useSliderModel(). */
  model?: SliderModel
  /** Minimum value (default: 0) */
  min?: number
  /** Maximum value (default: 100) */
  max?: number
  /** Step increment (default: 1) */
  step?: number
  /** Change callback (sidecar mechanism) */
  onChange?: (value: number) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/slider/<name> */
  islandPath?: string
  /** Disabled? */
  disabled?: boolean
  /** CSS class */
  className?: string
}

// ── Toggle Types ───────────────────────────────────────────────────────

export interface ToggleProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Checked state */
  checked?: boolean
  /** Optional model. Defaults to useToggleModel(). */
  model?: ToggleModel
  /** Disabled? */
  disabled?: boolean
  /** Change callback (sidecar mechanism) */
  onChange?: (checked: boolean) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/toggle/<name> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── ColorInput Types ───────────────────────────────────────────────────

export interface ColorInputProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Current color value (hex) */
  value?: string
  /** Optional model. Defaults to useColorInputModel(). */
  model?: ColorInputModel
  /** Change callback (sidecar mechanism) */
  onChange?: (value: string) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/color/<name> */
  islandPath?: string
  /** Disabled? */
  disabled?: boolean
  /** CSS class */
  className?: string
}

// ── RadioGroup Types ───────────────────────────────────────────────────

export interface RadioOption {
  value: string
  label: string
}

export interface RadioGroupProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Radio options */
  options: RadioOption[]
  /** Optional model. Defaults to useRadioGroupModel(). */
  model?: RadioGroupModel
  /** Currently selected value */
  value?: string
  /** Change callback (sidecar mechanism) */
  onChange?: (value: string) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/radio/<name> */
  islandPath?: string
  /** Disabled? */
  disabled?: boolean
  /** CSS class */
  className?: string
}

// ── Panel Types ────────────────────────────────────────────────────────

export interface PanelProps {
  /** Panel header title */
  title?: string
  /** Is the panel collapsible? */
  collapsible?: boolean
  /** Is the panel collapsed? */
  collapsed?: boolean
  /** Optional model. Defaults to usePanelModel(). */
  model?: PanelModel
  /** Panel content */
  children?: any
  /** Explicit Partial island path for collapsible panels. Defaults to /stdui/panel/<title> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Display Types ──────────────────────────────────────────────────────

export interface DividerProps {
  /** Optional model. Defaults to useDividerModel(). */
  model?: DividerModel
  /** CSS class */
  className?: string
}

export interface LabelProps {
  /** Optional model. Defaults to useLabelModel(). */
  model?: LabelModel
  /** Label text */
  children?: any
  /** CSS class */
  className?: string
}

export interface LabelGroupProps {
  /** Optional model. Defaults to useLabelGroupModel(). */
  model?: LabelGroupModel
  /** Label text */
  label?: string
  /** Field content (input, select, etc.) */
  children?: any
  /** CSS class */
  className?: string
}

export type InfoBoxVariant = 'info' | 'success' | 'warning' | 'danger'

export interface InfoBoxProps {
  /** Optional model. Defaults to useInfoBoxModel(). */
  model?: InfoBoxModel
  /** Variant style */
  variant?: InfoBoxVariant
  /** Icon character (default: based on variant) */
  icon?: string
  /** Content */
  children?: any
  /** CSS class */
  className?: string
}

export interface ProgressProps {
  /** Optional model. Defaults to useProgressModel(). */
  model?: ProgressModel
  /** Current value (0–100) */
  value?: number
  /** Label */
  label?: string
  /** Show percentage text? */
  showPercent?: boolean
  /** CSS class */
  className?: string
}

export interface SpinnerProps {
  /** Optional model. Defaults to useSpinnerModel(). */
  model?: SpinnerModel
  /** Size (default: 'md') */
  size?: 'sm' | 'md' | 'lg'
  /** CSS class */
  className?: string
}

export interface CodeBlockProps {
  /** Optional model. Defaults to useCodeBlockModel(). */
  model?: CodeBlockModel
  /** Code content */
  children?: string
  /** Compatibility prop used by the public demo site. */
  code?: string
  /** Optional block title. */
  title?: string
  /** Language for syntax hint */
  language?: string
  /** CSS class */
  className?: string
}

// ── TreeView Types ─────────────────────────────────────────────────────

export interface TreeViewItem {
  /** Node ID */
  id: string
  /** Node label */
  label: string
  /** Child nodes */
  children?: TreeViewItem[]
  /** Icon character */
  icon?: string
}

export interface TreeViewProps {
  /** Tree data */
  data: TreeViewItem[]
  /** Optional model. Defaults to useTreeViewModel(). */
  model?: TreeViewModel
  /** Query param prefix for expand state (default: "tree") */
  queryParam?: string
  /** Node click callback (sidecar mechanism) */
  onSelect?: (id: string) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/tree/<queryParam> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── ContextMenu Types ──────────────────────────────────────────────────

export interface MenuItemDef {
  /** Item label */
  label: string
  /** Optional icon */
  icon?: string
  /** Click callback (sidecar mechanism) */
  onClick?: () => void | Promise<void>
  /** Is this a divider? */
  divider?: boolean
  /** Is this item disabled? */
  disabled?: boolean
}

export interface ContextMenuProps {
  /** Menu items */
  items: MenuItemDef[]
  /** Optional model. Defaults to useContextMenuModel(). */
  model?: ContextMenuModel
  /** Trigger label */
  trigger?: string
  /** Explicit Partial island path. Defaults to /stdui/menu/<trigger> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Toast Types ────────────────────────────────────────────────────────

export type ToastVariant = 'info' | 'success' | 'warning' | 'danger'

export interface ToastProps {
  /** Toast message text */
  message: string
  /** Variant style */
  variant?: ToastVariant
  /** Auto-dismiss after N milliseconds. 0 = manual dismiss only. Defaults to 4000. */
  autoDismiss?: number
  /** Optional title shown above the message */
  title?: string
  /** Server-side dismiss callback via sidecar. When omitted, dismiss only removes the toast's query param. */
  onDismiss?: () => void | Promise<void>
  /** Query key used for the toast's visibility state. Defaults to "toast". */
  queryParam?: string
  /** Explicit Partial island path. Defaults to /stdui/toast/<queryParam> */
  islandPath?: string
  /** CSS class */
  className?: string
}

export interface ToastContainerProps {
  /** Toasts to render */
  toasts: ToastProps[]
  /** Explicit Partial island path. Defaults to /stdui/toast-container */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Date / Time Types ──────────────────────────────────────────────────

export interface DatePickerProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Initial value (YYYY-MM-DD) */
  value?: string
  /** Minimum selectable date (YYYY-MM-DD) */
  min?: string
  /** Maximum selectable date (YYYY-MM-DD) */
  max?: string
  /** Change callback (sidecar mechanism) */
  onChange?: (value: string) => void | Promise<void>
  /** Query param name for visible month (YYYY-MM). Defaults to <name>_month */
  monthParam?: string
  /** Query param name for selected date. Defaults to <name> */
  queryParam?: string
  /** Explicit Partial island path. Defaults to /stdui/datepicker/<name> */
  islandPath?: string
  /** Disabled? */
  disabled?: boolean
  /** CSS class */
  className?: string
}

export interface TimePickerProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Initial value (HH:MM, 24-hour) */
  value?: string
  /** Step increment for minute buttons (default: 1) */
  step?: number
  /** Hour minimum (default: 0) */
  minHour?: number
  /** Hour maximum (default: 23) */
  maxHour?: number
  /** Change callback (sidecar mechanism) */
  onChange?: (value: string) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/timepicker/<name> */
  islandPath?: string
  /** Disabled? */
  disabled?: boolean
  /** CSS class */
  className?: string
}

// ── Extended Inputs Types ──────────────────────────────────────────────

export interface SearchInputProps {
  /** Field name */
  name: string
  /** Placeholder */
  placeholder?: string
  /** Initial value */
  value?: string
  /** Debounce delay in milliseconds (default: 300) */
  debounceMs?: number
  /** Server-side search callback via sidecar */
  onSearch?: (query: string) => void | Promise<void>
  /** Server-side clear callback via sidecar (when the clear button is pressed) */
  onClear?: () => void | Promise<void>
  /** Query param name for the search value. Defaults to <name> */
  queryParam?: string
  /** Explicit Partial island path. Defaults to /stdui/search/<name> */
  islandPath?: string
  /** CSS class */
  className?: string
}

export interface UploadedFile {
  name: string
  size?: number
  type?: string
  status?: 'pending' | 'uploading' | 'done' | 'error'
}

export interface FileUploadProps {
  /** Field name */
  name: string
  /** Label */
  label?: string
  /** Allow multiple files (default: false) */
  multiple?: boolean
  /** Accepted file types (e.g. "image/*,.pdf") */
  accept?: string
  /** Pre-rendered list of uploaded files */
  files?: UploadedFile[]
  /** Server-side upload handler via sidecar */
  onUpload?: (files: UploadedFile[]) => void | Promise<void>
  /** Server-side remove handler via sidecar */
  onRemove?: (file: UploadedFile) => void | Promise<void>
  /** Explicit Partial island path. Defaults to /stdui/fileupload/<name> */
  islandPath?: string
  /** CSS class */
  className?: string
}

export interface RatingStarsProps {
  /** Field/query name. Defaults to "rating". */
  name?: string
  /** Current value fallback (0..max) */
  value?: number
  /** Maximum rating value. Defaults to 5. */
  max?: number
  /** Query key used for rating state. Defaults to name. */
  queryParam?: string
  /** Disable all buttons. */
  disabled?: boolean
  /** Star size */
  size?: 'sm' | 'md' | 'lg'
  /** Called after a rating button is selected. */
  onChange?: (value: number) => void | Promise<void>
  /** Accessible label prefix. */
  label?: string
  /** Explicit Partial island path. Defaults to /stdui/ratingstars/<name> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Content Types ──────────────────────────────────────────────────────

export interface CommentProps {
  /** Author name */
  author: string
  /** Author avatar URL or initials */
  avatar?: string
  /** Author initials when no avatar src */
  initials?: string
  /** ISO timestamp or human-readable time */
  timestamp?: string
  /** Comment body */
  content: WriterNode
  /** Reply callback (sidecar) */
  onReply?: () => void | Promise<void>
  /** Like callback (sidecar) */
  onLike?: () => void | Promise<void>
  /** Delete callback (sidecar) */
  onDelete?: () => void | Promise<void>
  /** Pre-rendered reply form / children */
  children?: any
  /** CSS class */
  className?: string
}

export interface DescriptionListItem {
  /** Term / key */
  term: string
  /** Description / value */
  description: WriterNode
  /** Is this item editable inline? */
  editable?: boolean
  /** Save callback when the description is edited (sidecar) */
  onSave?: (value: string) => void | Promise<void>
}

export interface DescriptionListProps {
  /** Items */
  items: DescriptionListItem[]
  /** Use a horizontal (inline) layout? */
  inline?: boolean
  /** Explicit Partial island path. Defaults to /stdui/description-list */
  islandPath?: string
  /** CSS class */
  className?: string
}

export interface EmptyStateProps {
  /** Optional icon character or emoji */
  icon?: string
  /** Title */
  title: string
  /** Description */
  description?: WriterNode
  /** Action button label */
  actionLabel?: string
  /** Action callback (sidecar) */
  onAction?: () => void | Promise<void>
  /** CSS class */
  className?: string
}

export interface TimelineItem {
  /** Optional dot/icon character shown on the timeline axis */
  icon?: string
  /** Optional timestamp label shown next to the title */
  time?: string
  /** Item title */
  title: string
  /** Item body content */
  content?: WriterNode
  /** Optional category used for client-side filtering */
  category?: string
}

export interface TimelineProps {
  /** Items */
  items: TimelineItem[]
  /** Optional filter categories shown above the timeline. Selecting patches the query param. */
  categories?: string[]
  /** Query param name for active filter. Defaults to "tl_filter" */
  queryParam?: string
  /** Explicit Partial island path. Defaults to /stdui/timeline/<queryParam> */
  islandPath?: string
  /** CSS class */
  className?: string
}

// ── Navigation Types ───────────────────────────────────────────────────

export interface NavBarLink {
  label: string
  /** Optional href — when provided, the link uses normal anchor navigation. */
  href?: string
  /** Active-state fallback when no query value exists. */
  active?: boolean
}

export interface NavBarProps {
  /** Brand/title shown on the left */
  brand?: string
  /** Brand href — defaults to "/" */
  brandHref?: string
  /** Navigation links */
  links: NavBarLink[]
  /** Query param name for active link index. Defaults to "nav". */
  queryParam?: string
  /** Default active index (0-based) */
  defaultIndex?: number
  /** Explicit Partial island path. Defaults to /stdui/navbar/<queryParam> */
  islandPath?: string
  /** Optional right-side content */
  actions?: WriterNode
  /** CSS class */
  className?: string
}

export interface FooterLink {
  label: string
  href?: string
}

export interface FooterSection {
  title?: string
  links?: FooterLink[]
  /** Free-form content rendered under the title */
  content?: WriterNode
}

export interface FooterProps {
  /** Footer sections rendered in columns */
  sections?: FooterSection[]
  /** Copyright text rendered at the bottom */
  copyright?: string
  /** CSS class */
  className?: string
}

export interface BackToTopProps {
  /** Visibility threshold in pixels (default: 300). The button only appears after scrolling this far. */
  threshold?: number
  /** Button label (default: "↑ Top") */
  label?: string
  /** Server-side scroll-to-top callback via sidecar. */
  onScrollTop?: () => void | Promise<void>
  /** CSS class */
  className?: string
}
