/**
 * server-reactor — TSX-based server reactor framework.
 *
 * Events as props, server components as reactors, useEvent/useRequest hooks,
 * Writer tree composition with custom JSX runtime.
 *
 * Writer is a standard interface — every node implements write(ctx)/execute(ctx).
 */

// Core types
export type {
  ServerEvent, ConnectionEvent, PacketEvent, RequestEvent, WsRequestEvent, AnyServerEvent,
  ChannelPort, ChannelInfo, ChannelOpenEvent, ChannelMessageEvent, ChannelCloseEvent,
  RequestUnpack,
  TransportType, SimpleRequest, SimpleResponse,
  ResponseInfo,
  WriterContext, Writer, WriterNode,
  ReactorComponent,
  HookContext, ReactorInstance, ReactorCenter,
  RendererCache, AsyncRendererCache,
} from './types.js'

// Glob matching + HTML helpers + RenderMode
export { globMatch, escapeHtml, renderAttrs, isSelfClosing, camelToKebab, RenderMode } from './types.js'
export type { ReactorRegisterOptions } from './types.js'

// StreamSource interface + factory functions
export {
  type StreamSource, type IStreamSource, type ISyncStreamSource, type IAsyncStreamSource,
  isSyncStreamSource, isAsyncStreamSource,
  file, url, buffer, string, nodeStream, observable,
} from './types.js'

// Renderer cache implementations
export { InMemoryRendererCache, InMemoryAsyncRendererCache } from './types.js'
export {
  SeqWriter, TextWriter, StreamWriter, HtmlEleWriter, SessionWriter,
  ProviderWriter, AutowireWriter, CustomWriter, EdgeWriter, DynamicWriter, IslandWriter, type ProviderInfo,
  type CustomWrite, type CustomSlotWrite,
  type DynamicWriterOptions,
  PropWriter, JsonItemWriter, JsonObjectWriter, JsonArrayWriter, EnsureResponseWriter,
} from './jsx-runtime.js'

// Symbol interning
export { sym, symStr, EventSymSet, isSelfClosingSym } from './sym.js'

// Reactor center
export { createReactorCenter, createChannelSession, deleteSubSession, type ChannelSession, type ChannelSessionOptions } from './center.js'

// Hooks
export {
  useEvent, useRequest, useChannel, useChannelMessage,
  getCurrentContext, setCurrentContext, flushEffects,
  runOnSession, useSession, useSessionTree,
  useResponse,
  useState, useReducer, useRef, useMutableState, useValue, useSessionValue, useTrigger, useRefresher, useStore,
  createContext, useContext,
  ofvalue, ofprop,
  useQueryValue, useQueryObject, useTriggerQueryValue, useTriggerQueryPatch,
  useClientValue, useClientState,
  useCookieValue, useTriggerCookieValue,
  useEffect, useLayoutEffect, useInsertionEffect, useImperativeHandle, useMemo, useCallback,
  useId, useDeferredValue, useTransition, useDebugValue, useSyncExternalStore,
  useChannelLease, useBidirectionalChannelLease,
  useConditional,
  memo,
  useCache, setCacheProvider,
  useInjected, type UseInjectedOptions,
  useRendererInfo, type RendererInfo,
  useAction,
  useIsland,
  island,
  useOnce,
  useEventHandler,
  useCrossSessionEventHandler,
  useParameterizedEventHandler,
  useTransport,
  useSimpleRequest,
  useServerFunction,
  useServerEventHandler,
  type CacheInterface,
  type QueryValue,
  type QueryObjectValue,
  type QueryObjectPrimitive,
  type QueryObjectRecord,
  type QueryObjectPatchValue,
  type QueryPatch,
  type QueryPatchValue,
  type ClientValue,
  type ClientValueSource,
  type ClientValueOptions,
  type ClientStateObject,
  type ReactorContext,
  type UseChannelLeaseOptions,
  type CrossSessionEventHandler,
  type CrossSessionEventHandlerOptions,
  type CookieValue,
  type CookieValueOptions,
  type TriggerValueOptions,
  type TriggerCookieValueOptions,
  type IslandCurrent,
  type IslandFactory,
  type ivalueagent,
  type TriggerAccessor,
  type TriggerSource,
  type TriggerSetter,
  type TriggerValueBox,
  type UseTriggerOptions,
  type UseSessionValueOptions,
  type SessionNode,
  type SessionTree,
  type SessionPath,
  type itostring,
  type ifromstring,
} from './hooks.js'

// JSX runtime (writer constructors + JSX factory + cache system)
export {
  jsx, jsxs, jsxFrag, jsxDEV, Fragment,
  seq, textWriter, streamWriter, htmlEle, sessionWriter,
  providerWriter, autowireWriter, customWriter, writeCustomSlot, writeCustomSlotAsync, writeCustomSlotMaybe, edgeWriter, islandWriter,
  jsonObjWriter, jsonPropWriter, jsonArrWriter, jsonItemWriter, ensureResponseWriter,
  StaticWriter, $static, staticCache,
  isCacheable, buildMergedCache, reconcileWriter, rebuildDirtyCache, invalidateCache,
} from './jsx-runtime.js'

// Writer executor
export { executeToString, executeWriter, executeWriterAsync } from './renderer.js'

// Logical channel leases — topic/subscription model over WSS/TCP/etc.
export { ChannelLeaseRegistry, getChannelLeaseRegistry, deleteChannelLeaseRegistry, type ChannelLease, type ChannelLeaseApplyMode, type ChannelLeaseDirection, type ChannelLeaseRequest, type ChannelConnectionInfo, type ChannelConnectionSnapshot, type ChannelTopicInfo } from './channel-lease.js'

// Sidecar — server event handlers (onClick → auto-gen URL + inline JS → server callback)
export { SidecarRegistry, setSidecarRuntimeJS, tryGetSidecarRegistry, getSidecarRegistry, getPathForComponent, extractEventHandlers, createExpressHandler, createFastifyHandler, ClientFunction, client, server, serverCallableClient, type ResponderEntry, type SidecarHandler, type BypassLinkInfo, type BypassLinkOptions, type ISidecarHandlerPolicy, type ISidecarTransportPolicy, type SidecarChannel, type SidecarHandlerScope, type ClientFunctionCallRequest, type ClientFunctionConnection, type ClientFunctionMountOptions, type ClientFunctionRegisterOptions, type ServerFunctionHandle } from './sidecar.js'

// Dynamic component source — lazy loading at render time
export { type ComponentSource, fromFile, fromModule, fromComponent } from './types.js'
