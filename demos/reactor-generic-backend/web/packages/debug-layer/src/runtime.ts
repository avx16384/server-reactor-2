import html2canvas from 'html2canvas';

import { DebugRegistry } from './registry';
import { PiniaStoreMonitor } from './store-monitor';
import { DebugVisualLayer } from './visual';
import type {
  DebugElementKind,
  DebugMcpInvokePayload,
  DebugMcpInvokeResult,
  DebugRuntimeApi,
  DebugScreenshotResult,
  ResolveTarget,
} from './types';

export function createDebugRuntime(params: {
  appName: string;
  registry: DebugRegistry;
  storeMonitor: PiniaStoreMonitor;
  visualLayer: DebugVisualLayer;
}): DebugRuntimeApi {
  const { appName, registry, storeMonitor, visualLayer } = params;

  const resolveAndEnsure = (target: ResolveTarget): HTMLElement => {
    const element = registry.resolveElement(target);
    if (!element) {
      const hint = target.name ? `name=${target.name}` : `selector=${target.selector}`;
      throw new Error(`Element not found for ${hint}`);
    }
    return element;
  };

  const click = async (target: ResolveTarget): Promise<{ ok: boolean; message?: string }> => {
    try {
      const element = resolveAndEnsure(target);
      element.scrollIntoView({ block: 'center', inline: 'nearest' });
      element.click();
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'click failed',
      };
    }
  };

  const input = async (
    paramsWithValue: ResolveTarget & { value: string },
  ): Promise<{ ok: boolean; message?: string }> => {
    try {
      const element = resolveAndEnsure(paramsWithValue);

      if (
        element instanceof HTMLInputElement ||
        element instanceof HTMLTextAreaElement ||
        element instanceof HTMLSelectElement
      ) {
        element.focus();
        element.value = paramsWithValue.value;
      } else if (element.isContentEditable) {
        element.focus();
        element.textContent = paramsWithValue.value;
      } else {
        return { ok: false, message: 'target is not an input element' };
      }

      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'input failed',
      };
    }
  };

  const screenshotComponent = async (target: ResolveTarget): Promise<DebugScreenshotResult> => {
    const element = resolveAndEnsure(target);
    const canvas = await html2canvas(element, {
      useCORS: true,
      backgroundColor: null,
      logging: false,
      scale: Math.max(window.devicePixelRatio || 1, 1),
    });

    return {
      target: target.name ?? target.selector ?? 'unknown',
      width: canvas.width,
      height: canvas.height,
      dataUrl: canvas.toDataURL('image/png'),
    };
  };

  const query = async (kind: string, args: Record<string, unknown> = {}): Promise<unknown> => {
    switch (kind) {
      case 'ai-summary':
        return {
          appName,
          version: '1.0.0',
          counts: {
            clickables: registry.listElements('clickable').length,
            inputs: registry.listElements('input').length,
            roles: registry.listElements('role').length,
            labels: registry.listElements('label').length,
            actions: registry.listActions().length,
            stores: storeMonitor.listStores().length,
          },
          visual: visualLayer.get(),
        };
      case 'clickables':
      case 'inputs':
      case 'roles':
      case 'labels': {
        const map: Record<string, DebugElementKind> = {
          clickables: 'clickable',
          inputs: 'input',
          roles: 'role',
          labels: 'label',
        };
        return registry.listElements(map[kind]);
      }
      case 'state':
        return storeMonitor.getState(args.storeId as string | undefined);
      case 'mutations':
        return storeMonitor.getMutations(
          (args.limit as number | undefined) ?? 50,
          args.storeId as string | undefined,
        );
      case 'dom.inspect':
        return registry.describeTarget({
          name: args.name as string | undefined,
          selector: args.selector as string | undefined,
        });
      case 'visual.config':
        return visualLayer.get();
      default:
        throw new Error(`Unknown query kind: ${kind}`);
    }
  };

  const mcpInvoke = async (payload: DebugMcpInvokePayload): Promise<DebugMcpInvokeResult> => {
    try {
      const args = payload.args ?? {};
      let data: unknown;

      switch (payload.op) {
        case 'query': {
          const kind = args.kind;
          if (typeof kind !== 'string') {
            throw new Error('query requires args.kind');
          }
          data = await query(kind, (args.args as Record<string, unknown>) ?? {});
          break;
        }
        case 'dom.list':
          data = registry.listElements(args.kind as DebugElementKind | undefined);
          break;
        case 'dom.inspect':
          data = registry.describeTarget({
            name: args.name as string | undefined,
            selector: args.selector as string | undefined,
          });
          break;
        case 'action.click':
          data = await click({
            name: args.name as string | undefined,
            selector: args.selector as string | undefined,
          });
          break;
        case 'action.input':
          data = await input({
            name: args.name as string | undefined,
            selector: args.selector as string | undefined,
            value: String(args.value ?? ''),
          });
          break;
        case 'action.call': {
          const actionName = args.name;
          if (typeof actionName !== 'string') {
            throw new Error('action.call requires args.name');
          }
          data = await registry.callAction(actionName, args.payload);
          break;
        }
        case 'action.list':
          data = registry.listActions();
          break;
        case 'screenshot.component':
          data = await screenshotComponent({
            name: args.name as string | undefined,
            selector: args.selector as string | undefined,
          });
          break;
        case 'store.list':
          data = storeMonitor.listStores();
          break;
        case 'store.state':
          data = storeMonitor.getState(args.storeId as string | undefined);
          break;
        case 'store.mutations':
          data = storeMonitor.getMutations(
            Number(args.limit ?? 50),
            args.storeId as string | undefined,
          );
          break;
        case 'store.clearMutations':
          storeMonitor.clearMutations();
          data = { ok: true };
          break;
        case 'visual.enable':
          data = visualLayer.enable(args as Record<string, unknown> as never);
          break;
        case 'visual.disable':
          data = visualLayer.disable();
          break;
        case 'visual.toggle':
          data = visualLayer.toggle(args.enabled as boolean | undefined);
          break;
        case 'visual.set':
          data = visualLayer.set(args as Record<string, unknown> as never);
          break;
        case 'visual.get':
          data = visualLayer.get();
          break;
        case 'visual.refresh':
          visualLayer.refresh();
          data = visualLayer.get();
          break;
        default:
          throw new Error(`Unknown mcp op: ${payload.op}`);
      }

      return {
        ok: true,
        data,
      };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'mcp invoke failed',
      };
    }
  };

  return {
    version: '1.0.0',
    appName,
    ready: true,
    query,
    dom: {
      inspect: (target) => registry.describeTarget(target),
      list: (kind) => registry.listElements(kind),
    },
    action: {
      click,
      input,
      call: (name, args) => registry.callAction(name, args),
      register: (name, handler) => registry.registerAction(name, handler),
      unregister: (name) => registry.unregisterAction(name),
      list: () => registry.listActions(),
    },
    screenshot: {
      component: screenshotComponent,
    },
    store: {
      list: () => storeMonitor.listStores(),
      state: (storeId) => storeMonitor.getState(storeId),
      mutations: (limit, storeId) => storeMonitor.getMutations(limit, storeId),
      clearMutations: () => storeMonitor.clearMutations(),
    },
    visual: {
      enable: (config) => visualLayer.enable(config),
      disable: () => visualLayer.disable(),
      toggle: (enabled) => visualLayer.toggle(enabled),
      set: (config) => visualLayer.set(config),
      get: () => visualLayer.get(),
      refresh: () => visualLayer.refresh(),
    },
    mcp: {
      invoke: mcpInvoke,
    },
  };
}
