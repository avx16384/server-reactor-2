import type { WriterNode } from 'server-reactor'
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
import {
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
} from './base-model.js'
import { mapClassNames, useStduiClassMap } from './class-map.js'

function mapped(tokens: Array<string | false | null | undefined>) {
  const mapClass = useStduiClassMap()
  return mapClassNames(mapClass, tokens)
}

export function Box(props: BoxProps): WriterNode {
  const model = props.model || useBoxModel(props)
  return <BoxView model={model} />
}

export function BoxView({ model }: { model: BoxModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} style={model.style} role={model.role} title={model.title}>{model.children}</Tag>
}

export function Container(props: ContainerProps): WriterNode {
  const model = props.model || useContainerModel(props)
  return <ContainerView model={model} />
}

export function ContainerView({ model }: { model: ContainerModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)}>{model.children}</Tag>
}

export function Stack(props: StackProps): WriterNode {
  const model = props.model || useStackModel(props)
  return <StackView model={model} />
}

export function StackView({ model }: { model: StackModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} style={model.style}>{model.children}</Tag>
}

export function Grid(props: GridProps): WriterNode {
  const model = props.model || useGridModel(props)
  return <GridView model={model} />
}

export function GridView({ model }: { model: GridModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} style={model.style}>{model.children}</Tag>
}

export function Paper(props: PaperProps): WriterNode {
  const model = props.model || usePaperModel(props)
  return <PaperView model={model} />
}

export function PaperView({ model }: { model: PaperModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)}>{model.children}</Tag>
}

export function Pagination(props: PaginationProps): WriterNode {
  const model = props.model || usePaginationModel(props)
  return <PaginationView model={model} />
}

export function PaginationView({ model }: { model: PaginationModel }): WriterNode {
  return (
    <nav class={mapped(model.classTokens)} aria-label="Pagination">
      {!model.hidePrevNext && (
        <button
          type="button"
          class={mapped(['stdui-pagination-item', 'stdui-pagination-prev'])}
          disabled={model.disabled || model.page <= 1}
          onClick={() => model.goTo(model.page - 1)}
        >
          Prev
        </button>
      )}
      {model.items.map(item => item.ellipsis ? (
        <span class={mapped(['stdui-pagination-item', 'stdui-pagination-ellipsis'])}>{item.label}</span>
      ) : (
        <button
          type="button"
          class={mapped(['stdui-pagination-item', item.current && 'stdui-pagination-current'])}
          disabled={model.disabled || item.disabled || item.current}
          aria-current={item.current ? 'page' : undefined}
          onClick={() => model.goTo(item.page)}
        >
          {item.label}
        </button>
      ))}
      {!model.hidePrevNext && (
        <button
          type="button"
          class={mapped(['stdui-pagination-item', 'stdui-pagination-next'])}
          disabled={model.disabled || model.page >= model.count}
          onClick={() => model.goTo(model.page + 1)}
        >
          Next
        </button>
      )}
    </nav>
  )
}

export function Rating(props: RatingProps): WriterNode {
  const model = props.model || useRatingModel(props)
  return <RatingView model={model} />
}

export function RatingView({ model }: { model: RatingModel }): WriterNode {
  return (
    <span class={mapped(model.classTokens)} role="radiogroup" aria-label={model.label}>
      {model.items.map(item => (
        <button
          type="button"
          role="radio"
          aria-checked={item.active ? 'true' : 'false'}
          aria-label={item.label}
          disabled={model.disabled}
          class={mapped(['stdui-rating-item', item.active && 'stdui-rating-item-active'])}
          onClick={() => model.setValue(item.value)}
        >
          <span aria-hidden="true">{item.active ? '*' : '-'}</span>
        </button>
      ))}
    </span>
  )
}

export function AppBar(props: AppBarProps): WriterNode {
  const model = props.model || useAppBarModel(props)
  return <AppBarView model={model} />
}

export function AppBarView({ model }: { model: AppBarModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} role={model.role}>{model.children}</Tag>
}

export function Toolbar(props: ToolbarProps): WriterNode {
  const model = props.model || useToolbarModel(props)
  return <ToolbarView model={model} />
}

export function ToolbarView({ model }: { model: ToolbarModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} role={model.role}>{model.children}</Tag>
}

export function Typography(props: TypographyProps): WriterNode {
  const model = props.model || useTypographyModel(props)
  return <TypographyView model={model} />
}

export function TypographyView({ model }: { model: TypographyModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)}>{model.children}</Tag>
}

export function Avatar(props: AvatarProps): WriterNode {
  const model = props.model || useAvatarModel(props)
  return <AvatarView model={model} />
}

export function AvatarView({ model }: { model: AvatarModel }): WriterNode {
  if (model.src) return <img class={mapped(model.classTokens)} src={model.src} alt={model.alt} />
  return <span class={mapped(model.classTokens)} role="img" aria-label={model.alt}>{model.initials}</span>
}

export function AvatarGroup(props: AvatarGroupProps): WriterNode {
  const model = props.model || useAvatarGroupModel(props)
  return <AvatarGroupView model={model} />
}

export function AvatarGroupView({ model }: { model: AvatarGroupModel }): WriterNode {
  return (
    <div class={mapped(model.classTokens)}>
      {model.visible.map(item => <Avatar {...item} />)}
      {model.overflow > 0 && <span class={mapped(['stdui-avatar', 'stdui-avatar-overflow'])}>+{model.overflow}</span>}
    </div>
  )
}

export function Chip(props: ChipProps): WriterNode {
  const model = props.model || useChipModel(props)
  return <ChipView model={model} />
}

export function ChipView({ model }: { model: ChipModel }): WriterNode {
  return (
    <span class={mapped(model.classTokens)} aria-disabled={model.disabled ? 'true' : undefined}>
      <span class={mapped(['stdui-chip-label'])}>{model.label}</span>
      {model.onDelete && !model.disabled && <button type="button" class={mapped(['stdui-chip-delete'])} onClick={model.onDelete} aria-label="Delete">x</button>}
    </span>
  )
}

export function List(props: ListProps): WriterNode {
  const model = props.model || useListModel(props)
  return <ListView model={model} />
}

export function ListView({ model }: { model: ListModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)}>{model.items ? model.items.map(item => <li>{item}</li>) : model.children}</Tag>
}

export function ListItem(props: ListItemProps): WriterNode {
  const model = props.model || useListItemModel(props)
  return <ListItemView model={model} />
}

export function ListItemView({ model }: { model: ListItemModel }): WriterNode {
  return (
    <li class={mapped(model.classTokens)}>
      {model.leading && <span class={mapped(['stdui-list-item-leading'])}>{model.leading}</span>}
      <span class={mapped(['stdui-list-item-content'])}>
        {model.primary && <span class={mapped(['stdui-list-item-primary'])}>{model.primary}</span>}
        {model.secondary && <span class={mapped(['stdui-list-item-secondary'])}>{model.secondary}</span>}
        {model.children}
      </span>
      {model.action && <span class={mapped(['stdui-list-item-action'])}>{model.action}</span>}
    </li>
  )
}

export function Alert(props: AlertProps): WriterNode {
  const model = props.model || useAlertModel(props)
  return <AlertView model={model} />
}

export function AlertView({ model }: { model: AlertModel }): WriterNode {
  return (
    <div class={mapped(model.classTokens)} role="alert">
      {model.title && <strong class={mapped(['stdui-alert-title'])}>{model.title}</strong>}
      <div class={mapped(['stdui-alert-body'])}>{model.children}</div>
    </div>
  )
}

export function Skeleton(props: SkeletonProps): WriterNode {
  const model = props.model || useSkeletonModel(props)
  return <SkeletonView model={model} />
}

export function SkeletonView({ model }: { model: SkeletonModel }): WriterNode {
  const Tag = model.as as any
  return <Tag class={mapped(model.classTokens)} style={model.style} aria-hidden="true" />
}

export function LinearProgress(props: LinearProgressProps): WriterNode {
  const model = props.model || useLinearProgressModel(props)
  return <LinearProgressView model={model} />
}

export function LinearProgressView({ model }: { model: LinearProgressModel }): WriterNode {
  return (
    <div class={mapped(model.classTokens)} role="progressbar" aria-valuenow={model.value} aria-valuemin="0" aria-valuemax="100">
      {model.label && <span class={mapped(['stdui-linear-progress-label'])}>{model.label}</span>}
      <span class={mapped(['stdui-linear-progress-track'])}>
        <span class={mapped(['stdui-linear-progress-bar'])} style={model.barStyle} />
      </span>
    </div>
  )
}

export function Breadcrumbs(props: BreadcrumbsProps): WriterNode {
  const model = props.model || useBreadcrumbsModel(props)
  return <BreadcrumbsView model={model} />
}

export function BreadcrumbsView({ model }: { model: BreadcrumbsModel }): WriterNode {
  return (
    <nav class={mapped(model.classTokens)} aria-label="Breadcrumb">
      <ol>
        {model.items.map((item, index) => (
          <li>
            {item.href ? <a href={item.href}>{item.label}</a> : <span aria-current={index === model.items.length - 1 ? 'page' : undefined}>{item.label}</span>}
            {index < model.items.length - 1 && <span class={mapped(['stdui-breadcrumbs-separator'])}>{model.separator}</span>}
          </li>
        ))}
      </ol>
    </nav>
  )
}

export function Stepper(props: StepperProps): WriterNode {
  const model = props.model || useStepperModel(props)
  return <StepperView model={model} />
}

export function StepperView({ model }: { model: StepperModel }): WriterNode {
  return (
    <ol class={mapped(model.classTokens)}>
      {model.steps.map((step, index) => (
        <li class={mapped(['stdui-step', index === model.activeStep && 'stdui-step-active', index < model.activeStep && 'stdui-step-complete'])} aria-current={index === model.activeStep ? 'step' : undefined}>
          <span class={mapped(['stdui-step-index'])}>{index + 1}</span>
          <span class={mapped(['stdui-step-label'])}>{step.label}</span>
          {step.description && <span class={mapped(['stdui-step-description'])}>{step.description}</span>}
        </li>
      ))}
    </ol>
  )
}

export function ButtonGroup(props: ButtonGroupProps): WriterNode {
  const model = props.model || useButtonGroupModel(props)
  return <ButtonGroupView model={model} />
}

export function ButtonGroupView({ model }: { model: ButtonGroupModel }): WriterNode {
  return <div class={mapped(model.classTokens)} role="group">{model.children}</div>
}

export function Switch(props: SwitchProps): WriterNode {
  const model = props.model || useSwitchModel(props)
  return <SwitchView model={model} />
}

export function SwitchView({ model }: { model: SwitchModel }): WriterNode {
  return (
    <label class={mapped(model.classTokens)}>
      <input
        type="checkbox"
        name={model.name}
        checked={model.checked}
        disabled={model.disabled}
        class={mapped(['stdui-switch-input'])}
        onChange={model.onChange ? () => model.onChange?.(!model.checked) : undefined}
      />
      <span class={mapped(['stdui-switch-track'])}>
        <span class={mapped(['stdui-switch-thumb'])} />
      </span>
      {model.label && <span class={mapped(['stdui-switch-label'])}>{model.label}</span>}
    </label>
  )
}

export function Tooltip(props: TooltipProps): WriterNode {
  const model = props.model || useTooltipModel(props)
  return <TooltipView model={model} />
}

export function TooltipView({ model }: { model: TooltipModel }): WriterNode {
  return <span class={mapped(model.classTokens)} title={model.title}>{model.children}</span>
}
