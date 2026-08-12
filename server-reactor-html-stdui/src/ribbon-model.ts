import type { WriterNode } from 'server-reactor'

export interface RibbonCommand {
  queryPatch?: Record<string, unknown>
  sidecarArgs?: unknown
  onClick?: any
}

export interface IRibbonItemModel {
  id: string
  label: WriterNode | string
  active?: boolean
  disabled?: boolean
  title?: string
  className?: string
  command?: RibbonCommand
}

export interface RibbonModelOptions {
  items: IRibbonItemModel[]
  className?: string
  ariaLabel?: string
}

export function useRibbonModel(options: RibbonModelOptions) {
  return {
    items: options.items,
    className: options.className,
    ariaLabel: options.ariaLabel,
  }
}

export function createRibbonModel(options: RibbonModelOptions): ReturnType<typeof useRibbonModel> {
  return useRibbonModel(options)
}

export type RibbonModel = ReturnType<typeof useRibbonModel>
