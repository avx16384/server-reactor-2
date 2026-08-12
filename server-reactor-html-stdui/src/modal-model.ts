import {
  useAction,
  useCookieValue,
  useClientValue,
  useEventHandler,
  useQueryValue,
  useTriggerQueryPatch,
  type ClientValueOptions,
  type ifromstring,
  type itostring,
} from 'server-reactor'

export class ModalDragPosition implements itostring, ifromstring<ModalDragPosition> {
  constructor(public x = 0, public y = 0) {}

  toString(): string {
    return `${Math.round(this.x)},${Math.round(this.y)}`
  }

  fromString(value: string): ModalDragPosition {
    const [rawX = '0', rawY = '0'] = value.split(',')
    const x = Number(rawX)
    const y = Number(rawY)
    return new ModalDragPosition(Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
  }
}

const LOCAL_STORAGE_CLIENT_VALUE_DRIVER = `{get:function(k){return window.localStorage?localStorage.getItem(k.storageKey):null},set:function(k,v){if(!window.localStorage)return;if(v===null||v===undefined)localStorage.removeItem(k.storageKey);else localStorage.setItem(k.storageKey,String(v))}}`

export interface ModalModelOptions {
  onSubmit?: (args?: any) => void | Promise<void>
  closeQueryParam?: string
  onClose?: () => void | Promise<void>
  draggable?: boolean
  dragPersist?: 'client' | 'query' | 'cookie' | 'localStorage'
  dragQueryKey?: string
  dragCookieKey?: string
  dragStorageKey?: string
  initialX?: number
  initialY?: number
}

export function useModalModel(options: ModalModelOptions) {
  const closeQueryParam = options.closeQueryParam || 'modal'
  const dragPersist = options.dragPersist || 'client'
  const dragQueryKey = options.dragQueryKey || 'modalPos'
  const dragCookieKey = options.dragCookieKey || dragQueryKey
  const dragStorageKey = options.dragStorageKey || dragQueryKey
  const initialX = options.initialX || 0
  const initialY = options.initialY || 0
  const [queryDragPos, setQueryDragPos] = useQueryValue(dragQueryKey, new ModalDragPosition(initialX, initialY), { trigger: true })
  const [cookieDragPos, setCookieDragPos] = useCookieValue(dragCookieKey, new ModalDragPosition(initialX, initialY), { trigger: true, sameSite: 'Lax' })
  const [storageDragPos, setStorageDragPos] = useClientValue(dragStorageKey, new ModalDragPosition(initialX, initialY), {
    trigger: true,
    source: 'localStorage',
    driver: LOCAL_STORAGE_CLIENT_VALUE_DRIVER,
  } as ClientValueOptions & { trigger: true }) as unknown as [ModalDragPosition, (value: ModalDragPosition | null | ((prev: ModalDragPosition) => ModalDragPosition | null)) => void]
  const patchQuery = useTriggerQueryPatch()
  const persistedDragPos = dragPersist === 'query'
    ? queryDragPos
    : dragPersist === 'cookie'
      ? cookieDragPos
      : dragPersist === 'localStorage'
        ? storageDragPos
        : undefined
  const dragX = options.draggable && persistedDragPos ? persistedDragPos.x : initialX
  const dragY = options.draggable && persistedDragPos ? persistedDragPos.y : initialY

  const handleSubmit = useAction((args: any) => {
    if (options.onSubmit) options.onSubmit(args)
  })
  const handleClose = useAction(async () => {
    if (options.onClose) {
      await options.onClose()
      return
    }
    patchQuery({ [closeQueryParam]: null })
  })
  const handleDragEnd = useEventHandler((pos: any) => {
    if (!pos || (dragPersist !== 'query' && dragPersist !== 'cookie' && dragPersist !== 'localStorage')) return
    const x = Number(pos.x)
    const y = Number(pos.y)
    const next = new ModalDragPosition(Number.isFinite(x) ? x : 0, Number.isFinite(y) ? y : 0)
    if (dragPersist === 'query') setQueryDragPos(next)
    else if (dragPersist === 'cookie') setCookieDragPos(next)
    else setStorageDragPos(next)
  }, [dragPersist, dragQueryKey, dragCookieKey, dragStorageKey])

  return {
    closeQueryParam,
    dragPersist,
    dragQueryKey,
    dragCookieKey,
    dragStorageKey,
    dragX,
    dragY,
    handleSubmit,
    handleClose,
    handleDragEnd,
    dragEndHandlerId: (handleDragEnd as any).__sidecarId as string | undefined,
  }
}

export type ModalModel = ReturnType<typeof useModalModel>
