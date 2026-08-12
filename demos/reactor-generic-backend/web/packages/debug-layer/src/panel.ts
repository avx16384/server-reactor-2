import type { DebugElementKind, DebugHumanPanelOptions, DebugRuntimeApi } from './types';

const PANEL_ID = '__debug-human-panel__';

type SummaryLike = {
  counts?: {
    clickables?: number;
    inputs?: number;
    roles?: number;
    labels?: number;
    actions?: number;
    stores?: number;
  };
};

export class DebugHumanPanel {
  private root: HTMLDivElement | null = null;
  private collapsed: boolean;

  constructor(
    private readonly runtime: DebugRuntimeApi,
    private readonly options: DebugHumanPanelOptions = {},
  ) {
    this.collapsed = options.startCollapsed ?? false;
  }

  mount(): void {
    if (this.root?.isConnected) return;

    const existing = document.getElementById(PANEL_ID);
    if (existing instanceof HTMLDivElement) {
      this.root = existing;
      return;
    }

    const root = document.createElement('div');
    root.id = PANEL_ID;
    this.root = root;
    this.applyRootStyle();
    this.render();
    document.body.appendChild(root);
  }

  destroy(): void {
    if (!this.root) return;
    if (this.root.parentNode) {
      this.root.parentNode.removeChild(this.root);
    }
    this.root = null;
  }

  private render(): void {
    if (!this.root) return;

    const title = this.options.title ?? 'Debug Panel (Human)';
    this.root.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;gap:8px;">
        <strong style="font:600 13px/1.4 ui-sans-serif,system-ui,-apple-system;">${title}</strong>
        <button data-act="toggle" style="border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:2px 8px;cursor:pointer;">${this.collapsed ? '展开' : '折叠'}</button>
      </div>
      <div data-role="body" style="display:${this.collapsed ? 'none' : 'block'};">
        <div style="font:12px/1.4 ui-sans-serif,system-ui,-apple-system;color:#4b5563;margin-bottom:8px;">仅用于人工调试；AI 仍建议基于 Chrome DevTools 远程调试。</div>

        <label style="display:flex;align-items:center;gap:8px;font:12px/1.6 ui-sans-serif,system-ui;">
          <input type="checkbox" data-role="visual-enabled" /> 显示视觉边界
        </label>

        <label style="display:flex;align-items:center;gap:8px;font:12px/1.6 ui-sans-serif,system-ui;">
          <input type="checkbox" data-role="show-bounds" /> 显示边框
        </label>

        <label style="display:flex;align-items:center;gap:8px;font:12px/1.6 ui-sans-serif,system-ui;">
          <input type="checkbox" data-role="show-label" /> 显示标签
        </label>

        <label style="display:flex;align-items:center;gap:8px;font:12px/1.6 ui-sans-serif,system-ui;margin-bottom:8px;">
          刷新(ms)
          <input data-role="refresh-ms" type="number" min="80" step="10" style="width:90px;border:1px solid #d1d5db;border-radius:6px;padding:2px 6px;" />
        </label>

        <div style="font:12px/1.5 ui-sans-serif,system-ui;margin-bottom:4px;">筛选类型：</div>
        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4px;margin-bottom:8px;font:12px/1.5 ui-sans-serif,system-ui;">
          <label><input type="checkbox" data-kind="clickable" /> clickable</label>
          <label><input type="checkbox" data-kind="input" /> input</label>
          <label><input type="checkbox" data-kind="role" /> role</label>
          <label><input type="checkbox" data-kind="label" /> label</label>
        </div>

        <div style="display:flex;gap:6px;margin-bottom:8px;">
          <button data-act="apply-visual" style="flex:1;border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:4px 6px;cursor:pointer;">应用视觉配置</button>
          <button data-act="clear-kind" style="flex:1;border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:4px 6px;cursor:pointer;">清除筛选</button>
        </div>

        <div style="display:flex;gap:6px;align-items:center;margin-bottom:8px;">
          <input data-role="screenshot-target" placeholder="截图目标：name 或 #id/.class" style="flex:1;border:1px solid #d1d5db;border-radius:6px;padding:4px 6px;font:12px/1.4 ui-sans-serif,system-ui;" />
          <button data-act="screenshot" style="border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:4px 8px;cursor:pointer;">截图</button>
        </div>

        <div style="display:flex;gap:6px;margin-bottom:8px;">
          <button data-act="refresh-summary" style="flex:1;border:1px solid #d1d5db;background:#fff;border-radius:6px;padding:4px 6px;cursor:pointer;">刷新统计</button>
          <button data-act="hide-panel" style="flex:1;border:1px solid #fecaca;background:#fff1f2;color:#9f1239;border-radius:6px;padding:4px 6px;cursor:pointer;">隐藏面板</button>
        </div>

        <pre data-role="summary" style="margin:0;max-height:130px;overflow:auto;border:1px solid #e5e7eb;border-radius:6px;background:#f9fafb;padding:6px;font:11px/1.5 ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;"></pre>
      </div>
    `;

    this.bindEvents();
    this.syncVisualInputs();
    void this.refreshSummary();
  }

  private bindEvents(): void {
    if (!this.root) return;

    const get = <T extends Element>(selector: string) => this.root?.querySelector(selector) as T | null;

    get<HTMLButtonElement>('[data-act="toggle"]')?.addEventListener('click', () => {
      this.collapsed = !this.collapsed;
      this.render();
    });

    get<HTMLInputElement>('[data-role="visual-enabled"]')?.addEventListener('change', (event) => {
      const checked = (event.target as HTMLInputElement).checked;
      this.runtime.visual.toggle(checked);
      this.syncVisualInputs();
    });

    get<HTMLButtonElement>('[data-act="apply-visual"]')?.addEventListener('click', () => {
      const showBounds = get<HTMLInputElement>('[data-role="show-bounds"]')?.checked ?? true;
      const showLabel = get<HTMLInputElement>('[data-role="show-label"]')?.checked ?? true;
      const refreshMs = Number(get<HTMLInputElement>('[data-role="refresh-ms"]')?.value ?? 350);

      const selectedKinds = Array.from(this.root?.querySelectorAll<HTMLInputElement>('[data-kind]') ?? [])
        .filter((item) => item.checked)
        .map((item) => item.dataset.kind as DebugElementKind)
        .filter(Boolean);

      this.runtime.visual.set({
        showBounds,
        showLabel,
        refreshMs: Number.isFinite(refreshMs) ? refreshMs : 350,
        onlyKinds: selectedKinds.length > 0 ? selectedKinds : null,
      });
      this.runtime.visual.enable();
      this.syncVisualInputs();
      void this.refreshSummary();
    });

    get<HTMLButtonElement>('[data-act="clear-kind"]')?.addEventListener('click', () => {
      this.runtime.visual.set({ onlyKinds: null });
      this.syncVisualInputs();
      void this.refreshSummary();
    });

    get<HTMLButtonElement>('[data-act="refresh-summary"]')?.addEventListener('click', () => {
      void this.refreshSummary();
    });

    get<HTMLButtonElement>('[data-act="screenshot"]')?.addEventListener('click', async () => {
      const raw = get<HTMLInputElement>('[data-role="screenshot-target"]')?.value.trim() ?? '';
      if (!raw) {
        window.alert('请先填写截图目标（name 或 selector）');
        return;
      }

      try {
        const target = raw.startsWith('#') || raw.startsWith('.') || raw.startsWith('[')
          ? { selector: raw }
          : { name: raw };

        const result = await this.runtime.screenshot.component(target);
        const tab = window.open('', '_blank');
        if (!tab) {
          window.alert('截图成功，但浏览器阻止了新窗口');
          return;
        }
        tab.document.write(`<img src="${result.dataUrl}" style="max-width:100%;height:auto;display:block;margin:0 auto;" />`);
      } catch (error) {
        window.alert(error instanceof Error ? error.message : '截图失败');
      }
    });

    get<HTMLButtonElement>('[data-act="hide-panel"]')?.addEventListener('click', () => {
      this.destroy();
    });
  }

  private syncVisualInputs(): void {
    if (!this.root) return;
    const config = this.runtime.visual.get();

    const setChecked = (selector: string, value: boolean) => {
      const element = this.root?.querySelector(selector);
      if (element instanceof HTMLInputElement) {
        element.checked = value;
      }
    };

    setChecked('[data-role="visual-enabled"]', config.enabled);
    setChecked('[data-role="show-bounds"]', config.showBounds);
    setChecked('[data-role="show-label"]', config.showLabel);

    const refresh = this.root.querySelector('[data-role="refresh-ms"]');
    if (refresh instanceof HTMLInputElement) {
      refresh.value = String(config.refreshMs);
    }

    const selected = new Set(config.onlyKinds ?? []);
    for (const checkbox of this.root.querySelectorAll<HTMLInputElement>('[data-kind]')) {
      const kind = checkbox.dataset.kind as DebugElementKind | undefined;
      checkbox.checked = kind ? selected.has(kind) : false;
    }
  }

  private async refreshSummary(): Promise<void> {
    if (!this.root) return;
    const summaryContainer = this.root.querySelector('[data-role="summary"]');
    if (!(summaryContainer instanceof HTMLElement)) return;

    try {
      const summary = (await this.runtime.query('ai-summary')) as SummaryLike;
      const visual = this.runtime.visual.get();

      summaryContainer.textContent = [
        `clickables: ${summary.counts?.clickables ?? 0}`,
        `inputs: ${summary.counts?.inputs ?? 0}`,
        `roles: ${summary.counts?.roles ?? 0}`,
        `labels: ${summary.counts?.labels ?? 0}`,
        `actions: ${summary.counts?.actions ?? 0}`,
        `stores: ${summary.counts?.stores ?? 0}`,
        `visual.enabled: ${visual.enabled}`,
      ].join('\n');
    } catch (error) {
      summaryContainer.textContent = error instanceof Error ? error.message : 'refresh summary failed';
    }
  }

  private applyRootStyle(): void {
    if (!this.root) return;
    this.root.style.position = 'fixed';
    this.root.style.right = '14px';
    this.root.style.bottom = '14px';
    this.root.style.width = '320px';
    this.root.style.maxWidth = 'calc(100vw - 20px)';
    this.root.style.maxHeight = 'calc(100vh - 20px)';
    this.root.style.overflow = 'auto';
    this.root.style.padding = '10px';
    this.root.style.background = '#ffffff';
    this.root.style.border = '1px solid #e5e7eb';
    this.root.style.borderRadius = '10px';
    this.root.style.boxShadow = '0 12px 30px rgba(0,0,0,0.18)';
    this.root.style.zIndex = '2147483646';
    this.root.style.pointerEvents = 'auto';
    this.root.style.color = '#111827';
  }
}
