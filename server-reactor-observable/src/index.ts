/**
 * server-reactor-observable — C# style observable collections for server-reactor.
 *
 * Provides fine-grained change notification for collections:
 * - ObservableList<T>: like C# ObservableCollection<T>
 * - ObservableDictionary<K,V>: like C# Dictionary with INotifyCollectionChanged
 * - ObservableSet<T>: like C# HashSet with change notification
 *
 * ChangeCollector interface transfers changes to containers (HookContext, TreeBuilder)
 * for fine-grained invalidation — no full rebuild needed.
 */

// Change notification types
export {
  ChangeKind,
  ChangeCollector,
  BatchChangeCollector,
  DirectChangeCollector,
  IObservableCollection,
  ChangeRecord,
  ListChangeRecord,
  DictChangeRecord,
  SetChangeRecord,
  AnyChangeRecord,
} from './change-collector.js'

// Observable collections
export { ObservableList, type ObservableListOptions } from './observable-list.js'
export { ObservableDictionary, type ObservableDictionaryOptions } from './observable-dictionary.js'
export { ObservableSet, type ObservableSetOptions } from './observable-set.js'

// Hooks integration (optional — requires server-reactor peer dependency)
export { useObservable, getPendingChanges, getChangedKeys, getChangedIndices } from './hooks.js'
