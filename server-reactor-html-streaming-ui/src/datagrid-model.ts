import {
  useSimpleRequest,
  useTriggerQueryPatch,
} from 'server-reactor'
import type { DataGridSelectionMode } from './datagrid-types.js'

export type DataGridPatchValue = string | number | null

export interface DataGridPatch {
  [key: string]: DataGridPatchValue
}

export type DataGridMouseToolKind = 'normal' | 'row-select' | 'column-select' | 'cell-select' | (string & {})

export interface DataGridMouseToolModel {
  readonly kind: DataGridMouseToolKind
  readonly cursor: string
  readonly active: boolean
  readonly className?: string
  readonly style?: Record<string, string>
}

export type DataGridWireEventKind = 'tool:active' | 'tool:deactive' | 'patch:before' | 'patch:after' | 'selection:change' | 'column-selection:change' | 'cell-selection:change' | 'active-cell:change' | 'expanded:change'

export interface DataGridWireEvent {
  readonly kind: DataGridWireEventKind
  readonly gridId?: string
  readonly patch?: DataGridPatch
  readonly mouseTool?: DataGridMouseToolModel
  readonly value?: unknown
}

export interface IDataGridWire {
  emit(event: DataGridWireEvent): void
}

export interface IDataGridMouseTool {
  active(): DataGridMouseToolModel
  deactive(): DataGridMouseToolModel
  onEvent?(event: DataGridWireEvent): void
}

export interface DataGridModel<TStore extends Record<string, any> = Record<string, any>> {
  readonly query: TStore
  readonly mouseTool?: IDataGridMouseTool
  readonly wire?: IDataGridWire
  paramName(name: string): string
  patch(values: DataGridPatch): void
  parseEncodedList(value: unknown): string[]
  parseColumnList(value: unknown, allowedKeys: Set<string>): string[]
  serializeEncodedList(keys: string[]): string | null
  serializeColumnList(keys: string[], totalColumnCount: number): string | null
}

export interface QueryDataGridModelOptions<TStore extends Record<string, any> = Record<string, any>> {
  query: TStore
  queryKey?: string
  mouseTool?: IDataGridMouseTool
  wire?: IDataGridWire
  applyPatch: (patch: Record<string, string | null>) => void
}

export interface UseQueryDataGridModelOptions {
  queryKey?: string
  mouseTool?: IDataGridMouseTool
  wire?: IDataGridWire
}

export const DataGridSelectionBits = {
  Row: 1,
  Column: 2,
  Cell: 4,
} as const

export function dataGridSelectionFlags(selectable: boolean, selectionMode: number | DataGridSelectionMode[] | undefined): number {
  if (typeof selectionMode === 'number') return selectionMode
  if (Array.isArray(selectionMode)) {
    return selectionMode.reduce((flags, mode) => {
      if (mode === 'row') return flags | DataGridSelectionBits.Row
      if (mode === 'column') return flags | DataGridSelectionBits.Column
      if (mode === 'cell') return flags | DataGridSelectionBits.Cell
      return flags
    }, 0)
  }
  return selectable ? DataGridSelectionBits.Row : 0
}

export function createDataGridMouseTool(options: {
  preset: 'excel' | 'table'
  rowSelectionEnabled: boolean
  columnSelectionEnabled: boolean
  cellSelectionEnabled: boolean
}): IDataGridMouseTool {
  const inactive: DataGridMouseToolModel = { kind: 'normal', cursor: 'default', active: false }
  let active = inactive
  if (options.preset === 'excel') {
    if (options.cellSelectionEnabled) active = { kind: 'cell-select', cursor: 'crosshair', active: true, className: 'stdui-grid-mouse-tool-active' }
    else if (options.columnSelectionEnabled) active = { kind: 'column-select', cursor: 'cell', active: true, className: 'stdui-grid-mouse-tool-active' }
    else if (options.rowSelectionEnabled) active = { kind: 'row-select', cursor: 'cell', active: true, className: 'stdui-grid-mouse-tool-active' }
  }
  return {
    active: () => active,
    deactive: () => inactive,
    onEvent: () => {},
  }
}

export function emitDataGridWire(model: DataGridModel, event: DataGridWireEvent): void {
  model.wire?.emit(event)
  model.mouseTool?.onEvent?.(event)
}

export function parseDataGridEncodedList(value: unknown): string[] {
  if (typeof value !== 'string' || !value.trim()) return []
  return value
    .split(',')
    .map(item => item.trim())
    .filter(Boolean)
    .map(item => {
      try { return decodeURIComponent(item) } catch { return item }
    })
}

export function serializeDataGridEncodedList(keys: string[]): string | null {
  return keys.length ? keys.map(key => encodeURIComponent(key)).join(',') : null
}

export function createQueryDataGridModel(options: QueryDataGridModelOptions<Record<string, any>>): DataGridModel<Record<string, any>> {
  const scope = options.queryKey ? `${options.queryKey}_` : ''
  return {
    get query() {
      return options.query
    },
    get wire() {
      return options.wire
    },
    get mouseTool() {
      return options.mouseTool
    },
    paramName(name: string): string {
      return `${scope}${name}`
    },
    patch(values: DataGridPatch): void {
      for (const [key, value] of Object.entries(values)) {
        if (value === null || value === undefined || value === '') delete options.query[key]
        else options.query[key] = String(value)
      }
      const normalized: Record<string, string | null> = {}
      for (const [key, value] of Object.entries(values)) {
        normalized[key] = value === null || value === undefined || value === '' ? null : String(value)
      }
      options.applyPatch(normalized)
    },
    parseEncodedList: parseDataGridEncodedList,
    parseColumnList(value: unknown, allowedKeys: Set<string>): string[] {
      return parseDataGridEncodedList(value).filter(key => allowedKeys.has(key))
    },
    serializeEncodedList: serializeDataGridEncodedList,
    serializeColumnList(keys: string[], totalColumnCount: number): string | null {
      return keys.length && keys.length < totalColumnCount
        ? serializeDataGridEncodedList(keys)
        : null
    },
  }
}

export function useQueryDataGridModel(queryKey?: string): DataGridModel
export function useQueryDataGridModel(options?: UseQueryDataGridModelOptions): DataGridModel
export function useQueryDataGridModel(optionsOrQueryKey?: string | UseQueryDataGridModelOptions): DataGridModel {
  const req = useSimpleRequest()
  const patchQuery = useTriggerQueryPatch()
  if (!req.query) req.query = {}
  const options = typeof optionsOrQueryKey === 'string'
    ? { queryKey: optionsOrQueryKey }
    : (optionsOrQueryKey || {})
  return createQueryDataGridModel({
    query: req.query,
    queryKey: options.queryKey,
    mouseTool: options.mouseTool,
    wire: options.wire,
    applyPatch: patchQuery,
  })
}
