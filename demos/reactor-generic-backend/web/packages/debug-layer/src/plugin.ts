import type { App, InjectionKey } from 'vue';

import { createDebugDirectives } from './directives';
import { DebugRegistry } from './registry';
import { createDebugRuntime } from './runtime';
import { PiniaStoreMonitor } from './store-monitor';
import type { DebugPluginOptions, DebugRuntimeApi } from './types';
import { DebugVisualLayer } from './visual';
import { DebugHumanPanel } from './panel';

export const DEBUG_RUNTIME_KEY: InjectionKey<DebugRuntimeApi> = Symbol('DEBUG_RUNTIME_KEY');

export const DebugPlugin = {
  install(app: App, options: DebugPluginOptions): void {
    const enabled = options.enabled ?? import.meta.env.DEV;

    const registry = new DebugRegistry();
    const directives = createDebugDirectives(registry);
    app.directive('ai-clickable', directives.aiClickable);
    app.directive('ai-input', directives.aiInput);
    app.directive('ai-role', directives.aiRole);
    app.directive('ai-label', directives.aiLabel);
    app.directive('ai-action', directives.aiAction);
    app.directive('ai-data', directives.aiData);

    if (!enabled) return;

    const appName = options.appName ?? 'generic-backend-web';
    const globalName = options.globalName ?? '__DEBUG_RUNTIME__';
    const bridgeName = options.bridgeName ?? '__DEBUG_MCP_BRIDGE__';

    const storeMonitor = new PiniaStoreMonitor(options.maxMutationRecords ?? 300);
    storeMonitor.attach(options.pinia);

    const visualLayer = new DebugVisualLayer(registry, options.visual);
    if (options.visual?.enabled) {
      visualLayer.enable(options.visual);
    }

    const runtime = createDebugRuntime({
      appName,
      registry,
      storeMonitor,
      visualLayer,
    });

    app.provide(DEBUG_RUNTIME_KEY, runtime);

    (window as unknown as Record<string, unknown>)[globalName] = runtime;
    (window as unknown as Record<string, unknown>)[bridgeName] = {
      invoke: runtime.mcp.invoke,
      query: runtime.query,
      version: runtime.version,
    };

    const panelEnabled = options.panel?.enabled ?? true;
    if (panelEnabled) {
      const panel = new DebugHumanPanel(runtime, options.panel);
      panel.mount();
      (window as unknown as Record<string, unknown>).__DEBUG_HUMAN_PANEL__ = {
        show: () => panel.mount(),
        hide: () => panel.destroy(),
      };
    }
  },
};
