import { useInjected, type WriterNode } from 'server-reactor'
import {
  DiContainer,
  createContainer,
  type Provider,
  type Token,
} from 'di-system'

export {
  DiContainer,
  DiError,
  classProvider,
  createContainer,
  createToken,
  defineDeps,
  factoryProvider,
  isInjectionToken,
  tokenName,
  valueProvider,
  type ClassDepsMetadata,
  type ClassProvider,
  type ClassWithDeps,
  type Constructor,
  type FactoryContext,
  type FactoryProvider,
  type InjectionToken,
  type Provider,
  type Scope,
  type Token,
  type ValueProvider,
} from 'di-system'

export const SERVER_REACTOR_DI_PROVIDER_CLASS = 'server-reactor-di'
export const SERVER_REACTOR_DI_PROVIDER_ID = 'server-reactor-di:default'

export interface ServerReactorDiOptions {
  readonly providers?: readonly Provider[]
  readonly parent?: DiContainer
}

export interface ContainerProviderProps {
  readonly container?: DiContainer
  readonly providers?: readonly Provider[]
  readonly id?: string
  readonly children?: WriterNode
}

export interface UseDiOptions {
  readonly id?: string
  readonly optional?: boolean
}

export interface UseServiceOptions extends UseDiOptions {}

export function createServerReactorDi(options: ServerReactorDiOptions = {}): DiContainer {
  if (options.parent) {
    return options.parent.createScope(options.providers ?? [])
  }
  return createContainer(options.providers ?? [])
}

export function ContainerProvider(props: ContainerProviderProps): WriterNode {
  const container = props.container ?? createServerReactorDi({ providers: props.providers })
  return (
    <provider
      id={props.id ?? SERVER_REACTOR_DI_PROVIDER_ID}
      class={SERVER_REACTOR_DI_PROVIDER_CLASS}
      value={container}
    >
      {props.children}
    </provider>
  )
}

export function useDi(options: UseDiOptions = {}): DiContainer {
  const injected = useInjected({
    id: options.id,
    class: SERVER_REACTOR_DI_PROVIDER_CLASS,
  }) as DiContainer | DiContainer[] | undefined

  const container = Array.isArray(injected) ? injected[injected.length - 1] : injected
  if (container) return container
  if (options.optional) return undefined as unknown as DiContainer
  throw new Error('useDi() requires an ancestor <ContainerProvider> or <provider class="server-reactor-di">.')
}

export function useOptionalDi(options: Omit<UseDiOptions, 'optional'> = {}): DiContainer | undefined {
  const injected = useInjected({
    id: options.id,
    class: SERVER_REACTOR_DI_PROVIDER_CLASS,
  }) as DiContainer | DiContainer[] | undefined
  return Array.isArray(injected) ? injected[injected.length - 1] : injected
}

export function useService<T>(token: Token<T>, options: UseServiceOptions = {}): T {
  return useDi(options).resolve(token)
}

export function useOptionalService<T>(token: Token<T>, options: Omit<UseServiceOptions, 'optional'> = {}): T | undefined {
  return useOptionalDi(options)?.get(token)
}
