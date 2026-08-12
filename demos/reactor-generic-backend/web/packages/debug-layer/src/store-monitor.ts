import type { Pinia, StoreGeneric } from 'pinia';

import type { DebugMutationRecord } from './types';

type PiniaInternal = Pinia & {
  _s: Map<string, StoreGeneric>;
};

export class PiniaStoreMonitor {
  private pinia: PiniaInternal | null = null;
  private readonly mutations: DebugMutationRecord[] = [];

  constructor(private readonly maxRecords = 300) {}

  attach(pinia: Pinia): void {
    this.pinia = pinia as PiniaInternal;
    pinia.use(({ store }) => {
      store.$subscribe(
        (mutation, state) => {
          this.mutations.push({
            timestamp: Date.now(),
            storeId: store.$id,
            type: mutation.type,
            events: this.safeClone(mutation.events),
            state: this.safeClone(state),
          });

          if (this.mutations.length > this.maxRecords) {
            this.mutations.splice(0, this.mutations.length - this.maxRecords);
          }
        },
        { detached: true },
      );
    });
  }

  listStores(): string[] {
    if (!this.pinia) return [];
    return Array.from(this.pinia._s.keys()).sort();
  }

  getState(storeId?: string): unknown {
    if (!this.pinia) return null;

    if (storeId) {
      const store = this.pinia._s.get(storeId);
      return store ? this.safeClone(store.$state) : null;
    }

    const allState: Record<string, unknown> = {};
    for (const [id, store] of this.pinia._s.entries()) {
      allState[id] = this.safeClone(store.$state);
    }
    return allState;
  }

  getMutations(limit = 50, storeId?: string): DebugMutationRecord[] {
    const source = storeId
      ? this.mutations.filter((mutation) => mutation.storeId === storeId)
      : this.mutations;

    const start = Math.max(source.length - limit, 0);
    return source.slice(start).map((item) => ({ ...item }));
  }

  clearMutations(): void {
    this.mutations.length = 0;
  }

  private safeClone<T>(value: T): T {
    try {
      return structuredClone(value);
    } catch {
      try {
        return JSON.parse(JSON.stringify(value)) as T;
      } catch {
        return value;
      }
    }
  }
}
