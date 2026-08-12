import type { Pinia } from 'pinia';

export type DebugElementKind = 'clickable' | 'input' | 'role' | 'label';

export interface NamedBindingValue {
  name: string;
  description?: string;
}

export type AiNamedBinding = string | NamedBindingValue;

export interface AiActionBindingObject {
  name: string;
  handler?: (args?: unknown) => unknown | Promise<unknown>;
  description?: string;
}

export type AiActionBinding = string | AiActionBindingObject;

export interface ElementDescriptor {
  kind: DebugElementKind;
  name: string;
  description?: string;
  selector?: string;
  tag: string;
  className: string;
  id?: string;
  visible: boolean;
  rect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface DebugMutationRecord {
  timestamp: number;
  storeId: string;
  type: string;
  events: unknown;
  state: unknown;
}

export interface DebugScreenshotResult {
  target: string;
  width: number;
  height: number;
  dataUrl: string;
}

export interface DebugVisualConfig {
  enabled: boolean;
  showBounds: boolean;
  showLabel: boolean;
  refreshMs: number;
  zIndex: number;
  onlyKinds: DebugElementKind[] | null;
  kindColors: Record<DebugElementKind, string>;
}

export interface DebugPluginOptions {
  pinia: Pinia;
  appName?: string;
  enabled?: boolean;
  globalName?: string;
  bridgeName?: string;
  maxMutationRecords?: number;
  visual?: Partial<DebugVisualConfig>;
  panel?: DebugHumanPanelOptions;
}

export interface DebugHumanPanelOptions {
  enabled?: boolean;
  startCollapsed?: boolean;
  title?: string;
}

export interface ResolveTarget {
  name?: string;
  selector?: string;
}

export interface DebugMcpInvokePayload {
  op: string;
  args?: Record<string, unknown>;
}

export interface DebugMcpInvokeResult {
  ok: boolean;
  data?: unknown;
  error?: string;
}

export interface DebugRuntimeApi {
  version: string;
  appName: string;
  ready: boolean;
  query: (kind: string, args?: Record<string, unknown>) => Promise<unknown>;
  dom: {
    inspect: (target: ResolveTarget) => ElementDescriptor | null;
    list: (kind?: DebugElementKind) => ElementDescriptor[];
  };
  action: {
    click: (target: ResolveTarget) => Promise<{ ok: boolean; message?: string }>;
    input: (params: ResolveTarget & { value: string }) => Promise<{ ok: boolean; message?: string }>;
    call: (name: string, args?: unknown) => Promise<unknown>;
    register: (name: string, handler: (args?: unknown) => unknown | Promise<unknown>) => void;
    unregister: (name: string) => void;
    list: () => string[];
  };
  screenshot: {
    component: (target: ResolveTarget) => Promise<DebugScreenshotResult>;
  };
  store: {
    list: () => string[];
    state: (storeId?: string) => unknown;
    mutations: (limit?: number, storeId?: string) => DebugMutationRecord[];
    clearMutations: () => void;
  };
  visual: {
    enable: (config?: Partial<DebugVisualConfig>) => DebugVisualConfig;
    disable: () => DebugVisualConfig;
    toggle: (enabled?: boolean) => DebugVisualConfig;
    set: (config: Partial<DebugVisualConfig>) => DebugVisualConfig;
    get: () => DebugVisualConfig;
    refresh: () => void;
  };
  mcp: {
    invoke: (payload: DebugMcpInvokePayload) => Promise<DebugMcpInvokeResult>;
  };
}
