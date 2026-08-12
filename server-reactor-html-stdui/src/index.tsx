/**
 * server-reactor-html-stdui — HTML subsystem UI helpers for server-reactor.
 *
 * Server-rendered interactive components using framework sidecar mechanisms.
 * Inspired by PCUI component patterns, adapted for server-first rendering.
 *
 * Design principles:
 *   1. NO <form method="post"> for mutations — use sidecar mechanism
 *   2. Island + partial refresh for all mutation-capable components
 *   3. Framework-native hooks only — no bypasses
 */

// ── Types ──
export type {
  ColumnDef,
  DataGridProps,
  FormProps,
  TextInputProps,
  SelectProps,
  CheckboxProps,
  TextAreaProps,
  ButtonProps,
  BadgeProps,
  CardProps,
  TabsProps,
  AccordionItem,
  AccordionProps,
  ModalProps,
  WizardStep,
  WizardProps,
  DropdownOption,
  DropdownProps,
  NumericInputProps,
  SliderProps,
  ToggleProps,
  ColorInputProps,
  RadioOption,
  RadioGroupProps,
  PanelProps,
  DividerProps,
  LabelProps,
  LabelGroupProps,
  InfoBoxVariant,
  InfoBoxProps,
  ProgressProps,
  SpinnerProps,
  CodeBlockProps,
  TreeViewItem,
  TreeViewProps,
  MenuItemDef,
  ContextMenuProps,
  PatchMoveMergeOptions,
  StduiStyleProps,
  LayoutProps,
  AlertProps,
  AppBarProps,
  AvatarGroupProps,
  AvatarProps,
  BoxProps,
  BreadcrumbItem,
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
  StepperStep,
  ToolbarProps,
  TooltipProps,
  TypographyProps,
  RibbonCommand,
  RibbonItem,
  RibbonProps,
  ToastVariant,
  ToastProps,
  ToastContainerProps,
  DatePickerProps,
  TimePickerProps,
  SearchInputProps,
  UploadedFile,
  FileUploadProps,
  RatingStarsProps,
  CommentProps,
  DescriptionListItem,
  DescriptionListProps,
  EmptyStateProps,
  TimelineItem,
  TimelineProps,
  NavBarLink,
  NavBarProps,
  FooterLink,
  FooterSection,
  FooterProps,
  BackToTopProps,
} from './types.js'

// ── CSS ──
export {
  STDUI_CSS,
  StduiStyle,
  useStduiStyleModel,
  type StduiStyleModel,
} from './css.js'

export {
  createRibbonModel,
  useRibbonModel,
  type IRibbonItemModel,
  type RibbonModel,
  type RibbonModelOptions,
} from './ribbon-model.js'
export {
  useTabsModel,
  type TabsModel,
  type TabsModelItem,
  type TabsModelOptions,
} from './tabs-model.js'
export {
  panelIdFromTitle,
  usePanelModel,
  type PanelModel,
  type PanelModelOptions,
} from './panel-model.js'
export {
  useAccordionModel,
  type AccordionModel,
  type AccordionModelOptions,
} from './accordion-model.js'
export {
  useTreeViewModel,
  type TreeViewModel,
  type TreeViewModelOptions,
} from './treeview-model.js'
export {
  useColorInputModel,
  useDropdownModel,
  useInputControlModel,
  useNumericInputModel,
  useRadioGroupModel,
  useSliderModel,
  useToggleModel,
  type ColorInputModel,
  type DropdownModel,
  type DropdownModelOptions,
  type InputControlModel,
  type InputControlModelOptions,
  type NumericInputModel,
  type NumericInputModelOptions,
  type RadioGroupModel,
  type RadioGroupModelOptions,
  type SliderModel,
  type ToggleModel,
} from './input-model.js'
export {
  contextMenuIdFromTrigger,
  useContextMenuModel,
  type ContextMenuModel,
  type ContextMenuModelOptions,
} from './context-menu-model.js'
export {
  useWizardModel,
  type WizardModel,
  type WizardModelOptions,
} from './wizard-model.js'
export {
  ModalDragPosition,
  useModalModel,
  type ModalModel,
  type ModalModelOptions,
} from './modal-model.js'
export {
  useCheckboxFieldModel,
  useFormModel,
  useSelectFieldModel,
  useTextFieldModel,
  type CheckboxFieldModel,
  type CheckboxFieldModelOptions,
  type FormModel,
  type FormModelOptions,
  type SelectFieldModel,
  type SelectFieldModelOptions,
  type TextFieldModel,
  type TextFieldModelOptions,
} from './form-model.js'
export {
  useLayoutModel,
  useBadgeModel,
  useButtonModel,
  useCardModel,
  type LayoutModel,
  type BadgeModel,
  type ButtonModel,
  type CardModel,
} from './layout-model.js'
export {
  useCodeBlockModel,
  useDividerModel,
  useInfoBoxModel,
  useLabelGroupModel,
  useLabelModel,
  useProgressModel,
  useSpinnerModel,
  type CodeBlockModel,
  type DividerModel,
  type InfoBoxModel,
  type LabelGroupModel,
  type LabelModel,
  type ProgressModel,
  type SpinnerModel,
} from './display-model.js'
export {
  useAlertModel,
  useAppBarModel,
  useAvatarGroupModel,
  useAvatarModel,
  useBoxModel,
  useBreadcrumbsModel,
  useButtonGroupModel,
  useChipModel,
  useContainerModel,
  useGridModel,
  useLinearProgressModel,
  useListItemModel,
  useListModel,
  usePaperModel,
  usePaginationModel,
  useRatingModel,
  useSkeletonModel,
  useStackModel,
  useStepperModel,
  useSwitchModel,
  useToolbarModel,
  useTooltipModel,
  useTypographyModel,
  type AlertModel,
  type AppBarModel,
  type AvatarGroupModel,
  type AvatarModel,
  type BoxModel,
  type BreadcrumbsModel,
  type ButtonGroupModel,
  type ChipModel,
  type ContainerModel,
  type GridModel,
  type LinearProgressModel,
  type ListItemModel,
  type ListModel,
  type PaperModel,
  type PaginationModel,
  type RatingModel,
  type SkeletonModel,
  type StackModel,
  type StepperModel,
  type SwitchModel,
  type ToolbarModel,
  type TooltipModel,
  type TypographyModel,
} from './base-model.js'

// ── Form ──
export { Form, TextInput, Select, Checkbox, TextArea } from './form.js'

// ── Layout ──
export { Layout, Button, Badge, Card, Ribbon } from './layout.js'

// ── Mapped base components ──
export {
  Alert,
  AlertView,
  AppBar,
  AppBarView,
  Avatar,
  AvatarGroup,
  AvatarGroupView,
  AvatarView,
  Box,
  BoxView,
  Breadcrumbs,
  BreadcrumbsView,
  ButtonGroup,
  ButtonGroupView,
  Chip,
  ChipView,
  Container,
  ContainerView,
  Grid,
  GridView,
  LinearProgress,
  LinearProgressView,
  List,
  ListItem,
  ListItemView,
  ListView,
  Paper,
  PaperView,
  Pagination,
  PaginationView,
  Rating,
  RatingView,
  Skeleton,
  SkeletonView,
  Stack,
  StackView,
  Stepper,
  StepperView,
  Switch,
  SwitchView,
  Toolbar,
  ToolbarView,
  Tooltip,
  TooltipView,
  Typography,
  TypographyView,
} from './base.js'

// ── Tabs ──
export { Tabs } from './tabs.js'

// ── Accordion ──
export { Accordion } from './accordion.js'

// ── Wizard ──
export { Wizard } from './wizard.js'

// ── Dropdown ──
export { Dropdown } from './dropdown.js'

// ── Input (PCUI-inspired) ──
export { NumericInput, Slider, Toggle, ColorInput, RadioGroup } from './input.js'

// ── Panel ──
export { Panel } from './panel.js'

// ── Display ──
export { Divider, Label, LabelGroup, InfoBox, Progress, Spinner, CodeBlock, CodeHighlightScript } from './display.js'
export { Drawer, type DrawerProps } from './drawer.js'
export { Page, Row, Stat, StatGrid, StdStyle } from './demo-compat.js'

// ── TreeView ──
export { TreeView } from './treeview.js'

// ── ContextMenu ──
export { ContextMenu } from './menu.js'

// ── Simple DataGrid (core/light-client) ──
export { DataGrid } from './datagrid.js'
export {
  useSimpleDataGridModel,
  type SimpleDataGridModel,
  type SimpleDataGridModelOptions,
} from './datagrid-model.js'

// ── Toast ──
export { Toast, ToastContainer } from './toast.js'

// ── Date & time inputs ──
export { DatePicker, TimePicker } from './dates.js'

// ── Extended inputs ──
export { SearchInput, FileUpload, RatingStars } from './inputs-extended.js'

// ── Content components ──
export { Comment, DescriptionList, EmptyState, Timeline } from './content.js'

// ── Navigation ──
export { NavBar, Footer, BackToTop } from './navigation.js'
