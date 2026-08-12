/**
 * Display components — Divider, Label, LabelGroup, InfoBox, Progress, Spinner, CodeBlock.
 *
 * Pure display components — no mutation callbacks, no sidecar mechanism needed.
 */

import { type WriterNode } from 'server-reactor'
import type {
  DividerProps, LabelProps, LabelGroupProps,
  InfoBoxProps, ProgressProps,
  SpinnerProps, CodeBlockProps,
} from './types.js'
import {
  useCodeBlockModel,
  useDividerModel,
  useInfoBoxModel,
  useLabelGroupModel,
  useLabelModel,
  useProgressModel,
  useSpinnerModel,
} from './display-model.js'

// ── Divider ────────────────────────────────────────────────────────────

/** Horizontal divider line */
export function Divider(props: DividerProps): WriterNode {
  const model = props.model || useDividerModel(props)
  return <hr class={model.className} />
}

// ── Label ───────────────────────────────────────────────────────────────

/** Text label */
export function Label(props: LabelProps): WriterNode {
  const model = props.model || useLabelModel(props)
  return <span class={model.className}>{model.children}</span>
}

// ── LabelGroup ──────────────────────────────────────────────────────────

/** Label + field row layout */
export function LabelGroup(props: LabelGroupProps): WriterNode {
  const model = props.model || useLabelGroupModel(props)
  return (
    <div class={model.className}>
      {model.label && <span class="stdui-label-group-label">{model.label}</span>}
      <div class="stdui-label-group-field">{model.children}</div>
    </div>
  )
}

// ── InfoBox ─────────────────────────────────────────────────────────────

/** Alert/notification box with variant styling */
export function InfoBox(props: InfoBoxProps): WriterNode {
  const model = props.model || useInfoBoxModel(props)
  return (
    <div class={model.className}>
      <span class="stdui-infobox-icon">{model.icon}</span>
      <div class="stdui-infobox-content">{model.children}</div>
    </div>
  )
}

// ── Progress ────────────────────────────────────────────────────────────

/** Progress bar */
export function Progress(props: ProgressProps): WriterNode {
  const model = props.model || useProgressModel(props)
  return (
    <div class={model.className}>
      {model.label && <span class="stdui-progress-label">{model.label}</span>}
      <div class="stdui-progress-bar">
        <div class="stdui-progress-fill" style={model.fillStyle} />
      </div>
      {model.showPercent && <span class="stdui-progress-percent">{model.clamped}%</span>}
    </div>
  )
}

// ── Spinner ─────────────────────────────────────────────────────────────

/** Loading spinner */
export function Spinner(props: SpinnerProps): WriterNode {
  const model = props.model || useSpinnerModel(props)
  return <div class={model.className} />
}

// ── CodeBlock ───────────────────────────────────────────────────────────

/** Code display block */
export function CodeBlock(props: CodeBlockProps): WriterNode {
  const model = props.model || useCodeBlockModel(props)
  return (
    <pre class={model.className}>
      {model.title ? <span class="stdui-codeblock-title">{model.title}</span> : null}
      <code class={model.codeClassName}>{model.children}</code>
    </pre>
  )
}

// ── CodeHighlightScript ────────────────────────────────────────────────

/**
 * Light-client-mode syntax highlighting for CodeBlock.
 *
 * Renders highlight.js CDN <script> tags + a tiny inline bootstrap that calls
 * `hljs.highlightAll()` on load and on any future DOM mutation (Partial /
 * island refresh). Drop this once in your page <head> or layout so any
 * `<code class="language-xxx">` emitted by <CodeBlock language="xxx"> gets
 * highlighted client-side. Zero npm dependencies — pure CDN, light client.
 *
 * The companion CSS (.stdui-code) already provides a dark theme background
 * so unhighlighted code remains readable while highlight.js loads.
 */
export function CodeHighlightScript(): WriterNode {
  return (
    <seq>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github-dark.min.css" />
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js" defer></script>
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/typescript.min.js" defer></script>
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/xml.min.js" defer></script>
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/javascript.min.js" defer></script>
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/json.min.js" defer></script>
      <script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/bash.min.js" defer></script>
      <script dangerouslySetInnerHTML={{ __html: `
(function () {
  function highlightAll(root) {
    if (typeof hljs === 'undefined') return;
    var sel = 'pre code:not([data-hljs])';
    var nodes = (root || document).querySelectorAll(sel);
    for (var i = 0; i < nodes.length; i++) {
      try { hljs.highlightElement(nodes[i]); nodes[i].setAttribute('data-hljs', '1'); } catch (e) {}
    }
  }
  function run() { highlightAll(document); }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else { run(); }
  // Re-run when sidecar / island refresh injects new code blocks
  if (typeof MutationObserver !== 'undefined') {
    var mo = new MutationObserver(function (muts) {
      for (var i = 0; i < muts.length; i++) {
        if (muts[i].addedNodes && muts[i].addedNodes.length) { run(); break; }
      }
    });
    document.addEventListener('DOMContentLoaded', function () {
      mo.observe(document.body, { childList: true, subtree: true });
    });
  }
})();
      ` }}></script>
    </seq>
  )
}
