import { inject, onMounted, onUnmounted } from 'vue';

import { DEBUG_RUNTIME_KEY } from './plugin';

export function useDebugRuntime() {
  return inject(DEBUG_RUNTIME_KEY, null);
}

export function useDebugAction(
  name: string,
  handler: (args?: unknown) => unknown | Promise<unknown>,
) {
  const runtime = useDebugRuntime();

  onMounted(() => {
    runtime?.action.register(name, handler);
  });

  onUnmounted(() => {
    runtime?.action.unregister(name);
  });
}
