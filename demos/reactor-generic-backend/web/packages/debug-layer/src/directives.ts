import type { Directive, DirectiveBinding } from 'vue';

import { DebugRegistry } from './registry';
import type { AiActionBinding, AiActionBindingObject, AiNamedBinding, NamedBindingValue } from './types';

const getNamedBinding = (binding: DirectiveBinding<AiNamedBinding>): NamedBindingValue | null => {
  const value = binding.value;
  if (typeof value === 'string' && value.trim()) {
    return { name: value.trim() };
  }
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string' && value.name.trim()) {
    return { name: value.name.trim(), description: value.description };
  }
  return null;
};

const getActionBinding = (binding: DirectiveBinding<AiActionBinding>): AiActionBindingObject | null => {
  const value = binding.value;
  if (typeof value === 'string' && value.trim()) {
    return { name: value.trim() };
  }
  if (value && typeof value === 'object' && 'name' in value && typeof value.name === 'string' && value.name.trim()) {
    return {
      name: value.name.trim(),
      handler: value.handler,
      description: value.description,
    };
  }
  return null;
};

const updateTrackedElement = (
  registry: DebugRegistry,
  kind: 'clickable' | 'input' | 'role' | 'label',
  element: HTMLElement,
  binding: DirectiveBinding<AiNamedBinding>,
) => {
  const previous = getNamedBinding({ ...binding, value: binding.oldValue } as DirectiveBinding<AiNamedBinding>);
  const current = getNamedBinding(binding);

  if (previous && (!current || previous.name !== current.name)) {
    registry.unregisterElement(kind, previous.name, element);
  }

  if (current) {
    registry.registerElement(kind, current.name, element, current.description);
    element.dataset.aiName = current.name;
    element.dataset.aiKind = kind;
  }
};

export function createDebugDirectives(registry: DebugRegistry): {
  aiClickable: Directive<HTMLElement, AiNamedBinding>;
  aiInput: Directive<HTMLElement, AiNamedBinding>;
  aiRole: Directive<HTMLElement, AiNamedBinding>;
  aiLabel: Directive<HTMLElement, AiNamedBinding>;
  aiAction: Directive<HTMLElement, AiActionBinding>;
  aiData: Directive<HTMLElement, unknown>;
} {
  const actionMap = new WeakMap<HTMLElement, { name: string }>();

  const aiClickable: Directive<HTMLElement, AiNamedBinding> = {
    mounted(element, binding) {
      updateTrackedElement(registry, 'clickable', element, binding);
    },
    updated(element, binding) {
      updateTrackedElement(registry, 'clickable', element, binding);
    },
    unmounted(element, binding) {
      const current = getNamedBinding(binding);
      if (current) {
        registry.unregisterElement('clickable', current.name, element);
      }
    },
  };

  const aiInput: Directive<HTMLElement, AiNamedBinding> = {
    mounted(element, binding) {
      updateTrackedElement(registry, 'input', element, binding);
    },
    updated(element, binding) {
      updateTrackedElement(registry, 'input', element, binding);
    },
    unmounted(element, binding) {
      const current = getNamedBinding(binding);
      if (current) {
        registry.unregisterElement('input', current.name, element);
      }
    },
  };

  const aiRole: Directive<HTMLElement, AiNamedBinding> = {
    mounted(element, binding) {
      updateTrackedElement(registry, 'role', element, binding);
    },
    updated(element, binding) {
      updateTrackedElement(registry, 'role', element, binding);
    },
    unmounted(element, binding) {
      const current = getNamedBinding(binding);
      if (current) {
        registry.unregisterElement('role', current.name, element);
      }
    },
  };

  const aiLabel: Directive<HTMLElement, AiNamedBinding> = {
    mounted(element, binding) {
      updateTrackedElement(registry, 'label', element, binding);
    },
    updated(element, binding) {
      updateTrackedElement(registry, 'label', element, binding);
    },
    unmounted(element, binding) {
      const current = getNamedBinding(binding);
      if (current) {
        registry.unregisterElement('label', current.name, element);
      }
    },
  };

  const aiAction: Directive<HTMLElement, AiActionBinding> = {
    mounted(element, binding) {
      const action = getActionBinding(binding);
      if (!action) return;

      const handler = action.handler ?? (() => element.click());
      registry.registerAction(action.name, handler);
      registry.registerElement('clickable', action.name, element, action.description);
      actionMap.set(element, { name: action.name });
      element.dataset.aiAction = action.name;
    },
    updated(element, binding) {
      const previous = actionMap.get(element);
      const action = getActionBinding(binding);

      if (previous && (!action || action.name !== previous.name)) {
        registry.unregisterAction(previous.name);
        registry.unregisterElement('clickable', previous.name, element);
        actionMap.delete(element);
      }

      if (!action) return;
      const handler = action.handler ?? (() => element.click());
      registry.registerAction(action.name, handler);
      registry.registerElement('clickable', action.name, element, action.description);
      actionMap.set(element, { name: action.name });
      element.dataset.aiAction = action.name;
    },
    unmounted(element) {
      const action = actionMap.get(element);
      if (!action) return;
      registry.unregisterAction(action.name);
      registry.unregisterElement('clickable', action.name, element);
      actionMap.delete(element);
    },
  };

  const aiData: Directive<HTMLElement, unknown> = {
    mounted(element, binding) {
      if (binding.value !== undefined) {
        try {
          element.dataset.aiData = JSON.stringify(binding.value);
        } catch {
          element.dataset.aiData = String(binding.value);
        }
      }
    },
    updated(element, binding) {
      if (binding.value === undefined) {
        delete element.dataset.aiData;
        return;
      }
      try {
        element.dataset.aiData = JSON.stringify(binding.value);
      } catch {
        element.dataset.aiData = String(binding.value);
      }
    },
    unmounted(element) {
      delete element.dataset.aiData;
    },
  };

  return {
    aiClickable,
    aiInput,
    aiRole,
    aiLabel,
    aiAction,
    aiData,
  };
}
