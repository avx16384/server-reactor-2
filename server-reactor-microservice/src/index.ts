/**
 * Microservice RPC hooks for server-reactor.
 *
 * Provides:
 * - useEventBus() — access EventBus from ancestor <provider class="eventbus">
 * - useService<T>(descriptor) — typed async proxy for RPC calls
 * - useServiceHost<T>(descriptor, impl) — register a service implementation
 *
 * Uses server-reactor's built-in provider/inject mechanism.
 * Wrap your component tree with <provider class="eventbus" value={bus}>.
 *
 * Usage:
 *   import { useEventBus, useService } from 'server-reactor-microservice'
 *
 *   // Layout:
 *   <provider class="eventbus" value={bus}>
 *     <MyServiceComponent />
 *   </provider>
 *
 *   // Child component:
 *   const bus = useEventBus()
 *   const userSvc = useService<IUserService>({ id: 'com.example.userService' })
 *   const user = await userSvc.getUser(42)
 */

import {
  useInjected,
  useMemo,
  useEffect,
  providerWriter,
  type WriterNode,
  type Writer,
} from 'server-reactor'
import {
  EventBus,
  createServiceHost,
  createServiceAgent,
  type ServiceHost,
  type ServiceAgent,
} from 'eventbus-ts'
import type {
  ServiceDescriptor,
  RemoteServiceAgent,
  ServiceHostOptions,
  ServiceAgentOptions,
} from 'eventbus-ts'

// ─── Constants ──────────────────────────────────────────────────────────────

const EVENTBUS_PROVIDER_CLASS = 'eventbus'

// ─── useEventBus ───────────────────────────────────────────────────────────

/**
 * Access the EventBus injected by an ancestor `<provider class="eventbus">`.
 *
 * Must be called inside a component that is a descendant of:
 *   <provider class="eventbus" value={bus}>...</provider>
 *
 * ```tsx
 * const bus = useEventBus()
 * bus.emit('app.user.login', 'notify', '{"userId":42}')
 * ```
 */
export function useEventBus(): EventBus {
  const bus = useInjected({ class: EVENTBUS_PROVIDER_CLASS })
  if (!bus) {
    throw new Error(
      'useEventBus() requires an ancestor <provider class="eventbus" value={bus}>. ' +
      'Wrap your component tree with a provider that supplies the EventBus.'
    )
  }
  return bus as EventBus
}

// ─── useService ────────────────────────────────────────────────────────────

/**
 * Create a typed async proxy that routes method calls through the EventBus RPC layer.
 *
 * Uses JS Proxy — no methods list needed. The type parameter T provides compile-time safety.
 *
 * ```tsx
 * interface IUserService {
 *   getUser(id: number): Promise<{ id: number; name: string }>
 * }
 *
 * function MyComponent() {
 *   const userSvc = useService<IUserService>({ id: 'com.example.userService' })
 *   const user = await userSvc.getUser(42)
 * }
 * ```
 */
export function useService<T extends object>(
  descriptor: ServiceDescriptor,
  opts?: ServiceAgentOptions,
): RemoteServiceAgent<T> {
  const bus = useEventBus()
  const agent = useMemo<ServiceAgent<T>>(
    () => createServiceAgent<T>(descriptor, bus, opts),
    [descriptor.id, bus]
  )
  return agent.proxy
}

// ─── useServiceHost ────────────────────────────────────────────────────────

/**
 * Register a local service implementation on the EventBus.
 * Returns a handle with an `unregister()` method.
 * Auto-unregisters on component cleanup.
 *
 * ```tsx
 * const host = useServiceHost<IUserService>(
 *   { id: 'com.example.userService' },
 *   { getUser(id: number) { return { id, name: `user-${id}` } } },
 * )
 * // Auto-unregistered when component unmounts
 * ```
 */
export function useServiceHost<T extends object>(
  descriptor: ServiceDescriptor,
  impl: T,
  opts?: ServiceHostOptions,
): ServiceHost<T> {
  const bus = useEventBus()
  const host = useMemo<ServiceHost<T>>(
    () => createServiceHost<T>(descriptor, impl, bus, opts),
    [descriptor.id, bus]
  )

  // Auto-unregister on cleanup
  useEffect(() => {
    return () => { host.unregister() }
  }, [host])

  return host
}

// ─── Re-exports ────────────────────────────────────────────────────────────

export { EventBus } from 'eventbus-ts'
export type { ServiceDescriptor, RemoteServiceAgent, ServiceHostOptions, ServiceAgentOptions, RpcError } from 'eventbus-ts'
export type { DecodedFrame } from 'eventbus-native'
export { encodeFrame, encodeFrameWith, decodeFrame, decodeAuto, globMatch, makeRpcReqFrame, makeRpcResFrame } from 'eventbus-native'
