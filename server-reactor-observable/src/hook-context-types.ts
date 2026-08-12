/**
 * HookContext type stub — used when server-reactor is not available.
 * This file is never imported directly; it provides type information only.
 */

export interface HookContext {
  event: any | null
  hookIndex: number
  stateSlots: any[]
  effects: Array<(() => void | (() => void)) | null>
  cleanups: Array<(() => void) | null>
  memos: Map<string, { value: any; deps: any[] }>
  refs: Map<string, { current: any }>
  providers: any[]
  dirty: boolean
  renderMode?: any
  isDirect?: boolean
  sidecar?: any
  centerId?: string
  transport?: string
}
