import type {
  DebugElementKind,
  ElementDescriptor,
  ResolveTarget,
} from './types';

type DebugActionHandler = (args?: unknown) => unknown | Promise<unknown>;

interface TrackedElement {
  element: HTMLElement;
  description?: string;
}

export class DebugRegistry {
  private readonly elements = new Map<DebugElementKind, Map<string, Set<TrackedElement>>>([
    ['clickable', new Map()],
    ['input', new Map()],
    ['role', new Map()],
    ['label', new Map()],
  ]);

  private readonly actions = new Map<string, DebugActionHandler>();

  registerElement(kind: DebugElementKind, name: string, element: HTMLElement, description?: string): void {
    const byKind = this.elements.get(kind);
    if (!byKind) return;

    const existing = byKind.get(name) ?? new Set<TrackedElement>();
    const sameElement = Array.from(existing).find((item) => item.element === element);
    if (sameElement) {
      sameElement.description = description;
    } else {
      existing.add({ element, description });
    }
    byKind.set(name, existing);
  }

  unregisterElement(kind: DebugElementKind, name: string, element: HTMLElement): void {
    const byKind = this.elements.get(kind);
    if (!byKind) return;

    const tracked = byKind.get(name);
    if (!tracked) return;

    for (const item of tracked) {
      if (item.element === element) {
        tracked.delete(item);
      }
    }

    if (tracked.size === 0) {
      byKind.delete(name);
    }
  }

  registerAction(name: string, handler: DebugActionHandler): void {
    this.actions.set(name, handler);
  }

  unregisterAction(name: string): void {
    this.actions.delete(name);
  }

  listActions(): string[] {
    return Array.from(this.actions.keys()).sort();
  }

  async callAction(name: string, args?: unknown): Promise<unknown> {
    const handler = this.actions.get(name);
    if (!handler) {
      throw new Error(`Action not found: ${name}`);
    }
    return handler(args);
  }

  resolveElement(target: ResolveTarget): HTMLElement | null {
    if (target.selector) {
      const bySelector = document.querySelector(target.selector);
      return bySelector instanceof HTMLElement ? bySelector : null;
    }

    if (!target.name) {
      return null;
    }

    const priority: DebugElementKind[] = ['label', 'clickable', 'input', 'role'];
    for (const kind of priority) {
      const byKind = this.elements.get(kind);
      const tracked = byKind?.get(target.name);
      if (!tracked || tracked.size === 0) continue;

      const connected = Array.from(tracked).find((item) => item.element.isConnected);
      if (connected) {
        return connected.element;
      }
    }

    return null;
  }

  listElements(kind?: DebugElementKind): ElementDescriptor[] {
    const kinds: DebugElementKind[] = kind ? [kind] : ['clickable', 'input', 'role', 'label'];
    const result: ElementDescriptor[] = [];

    for (const currentKind of kinds) {
      const byKind = this.elements.get(currentKind);
      if (!byKind) continue;

      for (const [name, entries] of byKind) {
        for (const entry of entries) {
          if (!entry.element.isConnected) continue;
          result.push(this.toDescriptor(currentKind, name, entry.element, entry.description));
        }
      }
    }

    return result;
  }

  describeTarget(target: ResolveTarget): ElementDescriptor | null {
    const element = this.resolveElement(target);
    if (!element) {
      return null;
    }

    const kinds: DebugElementKind[] = ['clickable', 'input', 'role', 'label'];
    for (const kind of kinds) {
      const byKind = this.elements.get(kind);
      if (!byKind) continue;
      for (const [name, entries] of byKind) {
        for (const entry of entries) {
          if (entry.element === element) {
            return this.toDescriptor(kind, name, entry.element, entry.description);
          }
        }
      }
    }

    return this.toDescriptor('label', target.name ?? target.selector ?? 'resolved-element', element);
  }

  private toDescriptor(
    kind: DebugElementKind,
    name: string,
    element: HTMLElement,
    description?: string,
  ): ElementDescriptor {
    const rect = element.getBoundingClientRect();
    const style = window.getComputedStyle(element);
    return {
      kind,
      name,
      description,
      selector: this.buildSelector(element),
      tag: element.tagName.toLowerCase(),
      className: element.className,
      id: element.id || undefined,
      visible:
        style.display !== 'none' &&
        style.visibility !== 'hidden' &&
        Number(style.opacity || '1') > 0 &&
        rect.width > 0 &&
        rect.height > 0,
      rect: {
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      },
    };
  }

  private buildSelector(element: HTMLElement): string {
    if (element.id) {
      return `#${element.id}`;
    }
    const classPart = element.classList.length > 0 ? `.${Array.from(element.classList).join('.')}` : '';
    return `${element.tagName.toLowerCase()}${classPart}`;
  }
}
