import { DebugRegistry } from './registry';
import type { DebugVisualConfig } from './types';

const OVERLAY_ID = '__debug-runtime-overlay__';

const DEFAULT_VISUAL_CONFIG: DebugVisualConfig = {
  enabled: false,
  showBounds: true,
  showLabel: true,
  refreshMs: 350,
  zIndex: 2147483600,
  onlyKinds: null,
  kindColors: {
    clickable: '#3b82f6',
    input: '#10b981',
    role: '#f59e0b',
    label: '#a855f7',
  },
};

export class DebugVisualLayer {
  private config: DebugVisualConfig;
  private overlayRoot: HTMLDivElement | null = null;
  private refreshTimer: number | null = null;

  constructor(private readonly registry: DebugRegistry, initialConfig?: Partial<DebugVisualConfig>) {
    this.config = this.mergeConfig(DEFAULT_VISUAL_CONFIG, initialConfig);
  }

  enable(config?: Partial<DebugVisualConfig>): DebugVisualConfig {
    this.config = this.mergeConfig(this.config, {
      ...config,
      enabled: true,
    });
    this.start();
    this.refresh();
    return this.get();
  }

  disable(): DebugVisualConfig {
    this.config = this.mergeConfig(this.config, { enabled: false });
    this.stop();
    return this.get();
  }

  toggle(enabled?: boolean): DebugVisualConfig {
    const next = enabled ?? !this.config.enabled;
    return next ? this.enable() : this.disable();
  }

  set(config: Partial<DebugVisualConfig>): DebugVisualConfig {
    this.config = this.mergeConfig(this.config, config);
    if (this.config.enabled) {
      this.start();
      this.refresh();
    }
    return this.get();
  }

  get(): DebugVisualConfig {
    return this.mergeConfig(this.config, {});
  }

  refresh(): void {
    if (!this.config.enabled) return;
    if (!this.config.showBounds && !this.config.showLabel) return;

    const root = this.ensureRoot();
    root.innerHTML = '';

    const descriptors = this.registry.listElements();
    const filtered = descriptors.filter((item) => {
      if (!item.visible) return false;
      if (!this.config.onlyKinds) return true;
      return this.config.onlyKinds.includes(item.kind);
    });

    for (const descriptor of filtered) {
      const color = this.config.kindColors[descriptor.kind] ?? '#3b82f6';
      const box = document.createElement('div');
      box.style.position = 'fixed';
      box.style.left = `${descriptor.rect.x}px`;
      box.style.top = `${descriptor.rect.y}px`;
      box.style.width = `${Math.max(descriptor.rect.width, 2)}px`;
      box.style.height = `${Math.max(descriptor.rect.height, 2)}px`;
      box.style.boxSizing = 'border-box';
      box.style.pointerEvents = 'none';

      if (this.config.showBounds) {
        box.style.border = `2px dashed ${color}`;
        box.style.background = `${color}1a`;
      }

      if (this.config.showLabel) {
        const badge = document.createElement('div');
        badge.textContent = `${descriptor.kind}: ${descriptor.name}`;
        badge.style.position = 'absolute';
        badge.style.top = '-22px';
        badge.style.left = '0';
        badge.style.padding = '1px 6px';
        badge.style.borderRadius = '4px';
        badge.style.background = color;
        badge.style.color = '#fff';
        badge.style.font = '12px/18px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
        badge.style.whiteSpace = 'nowrap';
        badge.style.maxWidth = '300px';
        badge.style.overflow = 'hidden';
        badge.style.textOverflow = 'ellipsis';
        badge.style.pointerEvents = 'none';
        box.appendChild(badge);
      }

      root.appendChild(box);
    }
  }

  private start(): void {
    this.ensureRoot();
    this.applyRootStyle();

    if (this.refreshTimer !== null) {
      window.clearInterval(this.refreshTimer);
    }
    this.refreshTimer = window.setInterval(() => this.refresh(), Math.max(this.config.refreshMs, 80));
  }

  private stop(): void {
    if (this.refreshTimer !== null) {
      window.clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
    if (this.overlayRoot && this.overlayRoot.parentNode) {
      this.overlayRoot.parentNode.removeChild(this.overlayRoot);
    }
    this.overlayRoot = null;
  }

  private ensureRoot(): HTMLDivElement {
    if (this.overlayRoot && this.overlayRoot.isConnected) {
      return this.overlayRoot;
    }

    const existing = document.getElementById(OVERLAY_ID);
    if (existing instanceof HTMLDivElement) {
      this.overlayRoot = existing;
      this.applyRootStyle();
      return existing;
    }

    const root = document.createElement('div');
    root.id = OVERLAY_ID;
    document.body.appendChild(root);
    this.overlayRoot = root;
    this.applyRootStyle();
    return root;
  }

  private applyRootStyle(): void {
    if (!this.overlayRoot) return;
    this.overlayRoot.style.position = 'fixed';
    this.overlayRoot.style.left = '0';
    this.overlayRoot.style.top = '0';
    this.overlayRoot.style.width = '100vw';
    this.overlayRoot.style.height = '100vh';
    this.overlayRoot.style.pointerEvents = 'none';
    this.overlayRoot.style.zIndex = String(this.config.zIndex);
  }

  private mergeConfig(baseConfig: DebugVisualConfig, patch: Partial<DebugVisualConfig> = {}): DebugVisualConfig {
    const mergedKinds = {
      ...baseConfig.kindColors,
      ...(patch.kindColors ?? {}),
    };

    return {
      ...baseConfig,
      ...patch,
      kindColors: mergedKinds,
      onlyKinds: patch.onlyKinds !== undefined ? patch.onlyKinds : baseConfig.onlyKinds,
    };
  }
}
