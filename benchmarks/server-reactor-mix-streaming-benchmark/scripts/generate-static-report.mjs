/**
 * Script-mode benchmark generator for the MIX-STREAMING benchmark.
 *
 * Generates:
 *   static-report/benchmark-data.json  — advanced-demo feature data + code snippets
 *   static-report/index.html           — standalone HTML viewer that loads the JSON
 *
 * Usage:
 *   node scripts/generate-static-report.mjs
 *
 * The output is a fully self-contained static report. Open index.html directly
 * in any browser — no server needed.
 */

import { mkdir, writeFile, readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(root, 'static-report')
const snippetsDir = join(root, 'src', 'demo-snippets')

// ── Demo feature definitions ───────────────────────────────────────────

const DEMOS = [
  {
    id: 'settlement-workbench',
    title: 'Settlement Order Ledger',
    demoAttr: 'caller-transform',
    description: 'Server-event authorize + client-caller authorize via useClientFunction. The client function calls a server function handle and patches the audit trail.',
    mixFeatures: ['useClientFunction', 'useServerEventHandler'],
    coreFeatures: ['useValue', 'useQueryValue', 'Partial'],
    snippetFile: 'settlement-workbench.tsx',
  },
  {
    id: 'callback-transfer',
    title: 'Callback Transfer State',
    demoAttr: 'cross-network-callback',
    description: 'JSON API response from hooks mixed with HTML island from the same hook state. Uses scoped script vars for callback transfer.',
    mixFeatures: ['useClientFunction'],
    coreFeatures: ['useValue', 'Island'],
    snippetFile: 'callback-transfer.tsx',
  },
  {
    id: 'script-bridge',
    title: 'Script Data Bridge',
    demoAttr: 'script-var-scope',
    description: 'Script var scope bridge — server-side script vars are scoped and made available to client-side code via window[scopeKey].',
    mixFeatures: ['useClientFunction'],
    coreFeatures: ['useValue'],
    snippetFile: 'script-bridge.tsx',
  },
  {
    id: 'island-path',
    title: 'Island Path Contract',
    demoAttr: 'stable-path-contract',
    description: 'Stable path contract for islands — the island path stays stable across re-renders so client-side code can reliably target it.',
    mixFeatures: [],
    coreFeatures: ['Island', 'useValue'],
    snippetFile: 'island-path.tsx',
  },
  {
    id: 'state-mode',
    title: 'State Modes (CDN-friendly)',
    demoAttr: 'cdn-friendly-state',
    description: 'CDN-friendly state via URL hash, query params, and cookies. State survives CDN cache boundaries.',
    mixFeatures: [],
    coreFeatures: ['useQueryValue', 'useCookieValue', 'useLocalStorageValue'],
    snippetFile: 'state-modes.tsx',
  },
  {
    id: 'event-api-counter',
    title: 'Event API Counter',
    demoAttr: 'event-handler-api-counter',
    description: 'Event handler API counter — server-side event handler increments a counter and the partial refreshes.',
    mixFeatures: [],
    coreFeatures: ['useValue', 'useAction', 'Partial'],
    snippetFile: 'event-api-counter.tsx',
  },
  {
    id: 'operations-console',
    title: 'Operations Console (Runtime Control Plane)',
    demoAttr: 'runtime-control-plane',
    description: 'Runtime control plane — promote/demote stages via TreeBuilder reactive patching.',
    mixFeatures: ['TreeBuilder'],
    coreFeatures: ['useValue', 'Partial'],
    snippetFile: 'operations-console.tsx',
  },
  {
    id: 'multipart-upload',
    title: 'Multipart Upload',
    demoAttr: 'streaming-patch-commit',
    description: 'Streaming patch commit for multipart uploads — progress is held in a TreeBuilder store.',
    mixFeatures: ['TreeBuilder'],
    coreFeatures: ['useValue'],
    snippetFile: 'multipart-upload.tsx',
  },
  {
    id: 'reverse-channel',
    title: 'Reverse Channel (Server-to-Client)',
    demoAttr: 'server-to-client',
    description: 'Server-to-client reverse channel using useClientFunctionConnection and useServerCallableClientFunction.',
    mixFeatures: ['useClientFunctionConnection', 'useServerCallableClientFunction'],
    coreFeatures: ['useValue', 'Partial'],
    snippetFile: 'reverse-channel.tsx',
  },
  {
    id: 'persistence-control',
    title: 'Persistence Control (Multi-patch)',
    demoAttr: 'multi-patch',
    description: 'Multi-patch persistence — query params, cookies, and client-side state all updated in a single sidecar round-trip.',
    mixFeatures: [],
    coreFeatures: ['useQueryValue', 'useCookieValue', 'useLocalStorageValue'],
    snippetFile: 'persistence-control.tsx',
  },
  {
    id: 'channel-lease',
    title: 'Channel Lease (Logical Transport)',
    demoAttr: 'logical-transport',
    description: 'Logical transport channel lease — acquire and release logical channels for sidecar communication.',
    mixFeatures: [],
    coreFeatures: ['useValue', 'Partial'],
    snippetFile: 'channel-lease-control.tsx',
  },
  {
    id: 'session-router',
    title: 'Session Router (Same-session Dispatch)',
    demoAttr: 'same-session-dispatch',
    description: 'Same-session dispatch — multiple sidecar calls share the same session context.',
    mixFeatures: [],
    coreFeatures: ['useValue', 'useAction', 'Partial'],
    snippetFile: 'session-router.tsx',
  },
  {
    id: 'tree-scheduler',
    title: 'Tree Mutation Audit (TreeBuilder Store)',
    demoAttr: 'tree-builder-store',
    description: 'TreeBuilder store — batch mutations are scheduled and applied via the reactive tree patching system.',
    mixFeatures: ['TreeBuilder', 'BatchDraft'],
    coreFeatures: ['Partial'],
    snippetFile: 'tree-scheduler.tsx',
  },
  {
    id: 'detail-modal',
    title: 'Detail Modal (Query Draggable)',
    demoAttr: 'query-draggable-modal',
    description: 'Query-driven draggable modal — modal state is in the URL so it survives page refresh. Uses useClientFunction for the close button.',
    mixFeatures: ['useClientFunction'],
    coreFeatures: ['useQueryValue', 'Island'],
    snippetFile: 'detail-modal.tsx',
  },
  {
    id: 'contract-grid',
    title: 'Contract DataGrid',
    demoAttr: 'stdui-datagrid-island',
    description: 'DataGrid island with contract — the grid uses TreeBuilder for reactive row updates.',
    mixFeatures: ['TreeBuilder'],
    coreFeatures: ['Island', 'useValue'],
    snippetFile: 'contract-grid.tsx',
  },
  {
    id: 'contract-inspector',
    title: 'Contract Inspector',
    demoAttr: 'response-contract-inspector',
    description: 'Response contract inspector — inspects the contract between server and client for each route.',
    mixFeatures: ['TreeBuilder'],
    coreFeatures: ['useValue', 'Partial'],
    snippetFile: 'contract-inspector.tsx',
  },
  {
    id: 'scenario-explorer',
    title: 'Scenario Explorer',
    demoAttr: 'scenario-tree-explorer',
    description: 'Scenario tree explorer — explores benchmark scenarios in a tree view with TreeBuilder patching.',
    mixFeatures: ['TreeBuilder'],
    coreFeatures: ['Partial'],
    snippetFile: 'scenario-explorer.tsx',
  },
  {
    id: 'patch-animation',
    title: 'Patch Animation',
    demoAttr: 'move-patch-animation',
    description: 'Move-patch animation — demonstrates how the writer tree patches DOM nodes with animation.',
    mixFeatures: ['useClientFunction'],
    coreFeatures: ['useValue'],
    snippetFile: 'patch-animation.tsx',
  },
]

// ── Load code snippets ─────────────────────────────────────────────────

async function loadSnippets() {
  const snippets = {}
  for (const demo of DEMOS) {
    const filePath = join(snippetsDir, demo.snippetFile)
    if (existsSync(filePath)) {
      snippets[demo.id] = await readFile(filePath, 'utf8')
    } else {
      snippets[demo.id] = `// ${demo.snippetFile} not found`
    }
  }
  return snippets
}

const snippets = await loadSnippets()

// ── Benchmark data ─────────────────────────────────────────────────────

const benchmarkData = {
  schemaVersion: 1,
  benchmark: 'server-reactor-mix-streaming-benchmark',
  generatedAt: new Date().toISOString(),
  generatedBy: 'script-mode',
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
  },
  packages: {
    core: 'server-reactor',
    mixStreaming: 'server-reactor-mix-html-streaming',
  },
  mixStreamingFeatures: [
    { name: 'useClientFunction',                description: 'Register a client-side function that calls server function handles. The function is serialized and sent to the browser.' },
    { name: 'useClientFunctionConnection',      description: 'Create a persistent connection for server-to-client reverse channel calls.' },
    { name: 'useServerCallableClientFunction',  description: 'Register a client function that the server can call back via the reverse channel.' },
    { name: 'TreeBuilder',                      description: 'Reactive tree patching — batch mutations are applied to the DOM via a diff/patch algorithm.' },
    { name: 'BatchDraft',                       description: 'Batch draft for TreeBuilder — collect mutations and commit them atomically.' },
    { name: 'DirectRenderer',                   description: 'Writer-tree bypass renderer — renders directly to the response stream without reconciliation.' },
    { name: 'DirectWriter',                     description: 'Writer that bypasses the writer tree and writes directly to the HTTP response.' },
    { name: 'registerDirect',                   description: 'Register a direct renderer for specific event types. Builds on core registerInterceptor.' },
  ],
  coreFeatures: [
    { name: 'createReactorCenter',  description: 'Create the reactor center — the main event dispatch hub.' },
    { name: 'useValue',             description: 'Create a reactive value that triggers re-render when changed.' },
    { name: 'useAction',            description: 'Create a server-side action handler for button clicks.' },
    { name: 'useQueryValue',        description: 'Bind a value to a URL query parameter.' },
    { name: 'useCookieValue',       description: 'Bind a value to a browser cookie.' },
    { name: 'useLocalStorageValue', description: 'Bind a value to browser localStorage.' },
    { name: 'Partial',              description: 'A partial HTML fragment that can be independently refreshed.' },
    { name: 'Island',               description: 'An island of interactivity in an otherwise static page.' },
    { name: 'useServerEventHandler',description: 'Register a server-side event handler for sidecar calls.' },
    { name: 'useRequest',           description: 'Access the current HTTP request.' },
    { name: 'useRendererInfo',      description: 'Access renderer information (mode, transport, etc.).' },
    { name: 'getSidecarRegistry',   description: 'Get the sidecar registry for the current center.' },
  ],
  demos: DEMOS.map(d => ({
    id: d.id,
    title: d.title,
    demoAttr: d.demoAttr,
    description: d.description,
    mixFeatures: d.mixFeatures,
    coreFeatures: d.coreFeatures,
    snippetFile: d.snippetFile,
    code: snippets[d.id] || '',
  })),
  summary: {
    totalDemos: DEMOS.length,
    demosUsingUseClientFunction: DEMOS.filter(d => d.mixFeatures.includes('useClientFunction')).length,
    demosUsingTreeBuilder: DEMOS.filter(d => d.mixFeatures.includes('TreeBuilder')).length,
    demosUsingUseClientFunctionConnection: DEMOS.filter(d => d.mixFeatures.includes('useClientFunctionConnection')).length,
    pureCoreDemos: DEMOS.filter(d => d.mixFeatures.length === 0).length,
  },
}

// ── Standalone HTML viewer ─────────────────────────────────────────────

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>server-reactor Mix-Streaming Benchmark Report</title>
<style>
  :root {
    --bg: #0f1117; --surface: #1a1d27; --border: #2a2d3a;
    --text: #e4e6eb; --muted: #8b8fa3; --accent: #6c8aff; --accent2: #4fd1c5;
    --green: #48bb78; --red: #f56565; --yellow: #ecc94b; --purple: #9f7aea;
  }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; background: var(--bg); color: var(--text); line-height: 1.6; }
  .header { padding: 24px 32px; border-bottom: 1px solid var(--border); background: var(--surface); }
  .header h1 { font-size: 22px; font-weight: 600; }
  .header .meta { font-size: 13px; color: var(--muted); margin-top: 4px; }
  .nav { display: flex; gap: 4px; padding: 12px 32px; border-bottom: 1px solid var(--border); background: var(--surface); flex-wrap: wrap; }
  .nav button { padding: 8px 16px; border: 1px solid var(--border); background: transparent; color: var(--muted); border-radius: 6px; cursor: pointer; font-size: 13px; transition: all .15s; }
  .nav button:hover { color: var(--text); border-color: var(--accent); }
  .nav button.active { background: var(--accent); color: #fff; border-color: var(--accent); }
  .content { padding: 24px 32px; max-width: 1400px; }
  .page-title { font-size: 20px; font-weight: 600; margin-bottom: 4px; }
  .page-desc { font-size: 13px; color: var(--muted); margin-bottom: 20px; }
  .demo-grid { display: grid; grid-template-columns: 1fr; gap: 16px; }
  .demo-card { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 20px; }
  .demo-card h3 { font-size: 16px; margin-bottom: 8px; }
  .demo-card .desc { font-size: 13px; color: var(--muted); margin-bottom: 12px; }
  .demo-card .attrs { font-size: 12px; color: var(--accent2); margin-bottom: 12px; font-family: monospace; }
  .tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 12px; }
  .tag { padding: 2px 8px; border-radius: 4px; font-size: 11px; font-weight: 500; }
  .tag-mix { background: rgba(159,122,234,.15); color: var(--purple); }
  .tag-core { background: rgba(76,139,255,.15); color: var(--accent); }
  pre { background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 12px; overflow-x: auto; font-size: 12px; line-height: 1.5; max-height: 400px; overflow-y: auto; }
  pre code { font-family: 'SF Mono', 'Fira Code', 'Cascadia Code', Consolas, monospace; }
  pre code { color: #e4e6eb; }
  pre code .hljs-keyword { color: #c678dd; }
  pre code .hljs-string { color: #98c379; }
  pre code .hljs-comment { color: #7f848e; font-style: italic; }
  pre code .hljs-function { color: #61afef; }
  pre code .hljs-tag { color: #e06c75; }
  pre code .hljs-attr { color: #d19a66; }
  .stat-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 12px; margin-bottom: 20px; }
  .stat { background: var(--surface); border: 1px solid var(--border); border-radius: 8px; padding: 16px; }
  .stat .label { font-size: 12px; color: var(--muted); text-transform: uppercase; letter-spacing: .5px; }
  .stat .value { font-size: 28px; font-weight: 600; margin-top: 4px; }
  .feature-list { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
  .feature-col h3 { font-size: 15px; margin-bottom: 12px; }
  .feature-item { padding: 8px 0; border-bottom: 1px solid var(--border); }
  .feature-item .name { font-size: 14px; font-weight: 500; color: var(--accent); }
  .feature-item .name.mix { color: var(--purple); }
  .feature-item .desc { font-size: 12px; color: var(--muted); margin-top: 2px; }
  .hidden { display: none; }
  .expand-btn { background: transparent; border: 1px solid var(--border); color: var(--muted); padding: 4px 12px; border-radius: 4px; cursor: pointer; font-size: 12px; margin-top: 8px; }
  .expand-btn:hover { color: var(--text); border-color: var(--accent); }
  .code-block.hidden { display: none; }
</style>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/styles/github-dark.min.css">
</head>
<body>
<div class="header">
  <h1>server-reactor Mix-Streaming Benchmark Report</h1>
  <div class="meta" id="meta">Loading…</div>
</div>
<div class="nav" id="nav"></div>
<div class="content" id="content"></div>

<script type="application/json" id="benchmark-data">__BENCHMARK_DATA__</script>
<script>
const DATA = JSON.parse(document.getElementById('benchmark-data').textContent);

const PAGES = [
  { id: 'overview',  label: 'Overview',    title: 'Mix-Streaming Benchmark Overview', desc: 'Summary of all advanced demo features using mix-html-streaming.' },
  { id: 'features',  label: 'Features',    title: 'API Reference',                     desc: 'Core mechanisms and mix-streaming features used in this benchmark.' },
  { id: 'demos',     label: 'Demos',       title: 'Advanced Demo Catalog',             desc: 'All 18 demo pairs — each shows a core mechanism and its mix-streaming enhancement.' },
];

let activePage = 'overview';
const nav = document.getElementById('nav');
PAGES.forEach(p => {
  const btn = document.createElement('button');
  btn.textContent = p.label;
  btn.dataset.page = p.id;
  btn.onclick = () => { activePage = p.id; render(); };
  nav.appendChild(btn);
});

function render() {
  document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.page === activePage));
  const c = document.getElementById('content');
  c.innerHTML = '';
  const page = PAGES.find(p => p.id === activePage);
  const titleEl = document.createElement('div');
  titleEl.className = 'page-title';
  titleEl.textContent = page.title;
  const descEl = document.createElement('div');
  descEl.className = 'page-desc';
  descEl.textContent = page.desc;
  c.appendChild(titleEl);
  c.appendChild(descEl);
  if (activePage === 'overview') renderOverview(c);
  else if (activePage === 'features') renderFeatures(c);
  else if (activePage === 'demos') renderDemos(c);
}

function renderOverview(c) {
  const s = DATA.summary;
  const grid = document.createElement('div');
  grid.className = 'stat-grid';
  grid.innerHTML = [
    statCard('Total Demos', s.totalDemos, ''),
    statCard('useClientFunction', s.demosUsingUseClientFunction, 'demos'),
    statCard('TreeBuilder', s.demosUsingTreeBuilder, 'demos'),
    statCard('Reverse Channel', s.demosUsingUseClientFunctionConnection, 'demos'),
    statCard('Pure Core', s.pureCoreDemos, 'demos'),
    statCard('Mix Features', DATA.mixStreamingFeatures.length, 'APIs'),
    statCard('Core Features', DATA.coreFeatures.length, 'APIs'),
  ].join('');
  c.appendChild(grid);

  const card = document.createElement('div');
  card.className = 'demo-card';
  card.innerHTML = '<h3>Package Split</h3><p class="desc">This benchmark uses BOTH packages — core mechanisms from <code>server-reactor</code> and heavy-client-mode features from <code>server-reactor-mix-html-streaming</code>.</p>' +
    '<div class="tags"><span class="tag tag-core">server-reactor (core)</span><span class="tag tag-mix">server-reactor-mix-html-streaming</span></div>';
  c.appendChild(card);
}

function renderFeatures(c) {
  const wrap = document.createElement('div');
  wrap.className = 'feature-list';
  const mixCol = document.createElement('div');
  mixCol.className = 'feature-col';
  mixCol.innerHTML = '<h3 style="color:var(--purple)">Mix-Streaming Features</h3>';
  DATA.mixStreamingFeatures.forEach(f => {
    mixCol.innerHTML += '<div class="feature-item"><div class="name mix">' + f.name + '</div><div class="desc">' + f.description + '</div></div>';
  });
  const coreCol = document.createElement('div');
  coreCol.className = 'feature-col';
  coreCol.innerHTML = '<h3 style="color:var(--accent)">Core Features</h3>';
  DATA.coreFeatures.forEach(f => {
    coreCol.innerHTML += '<div class="feature-item"><div class="name">' + f.name + '</div><div class="desc">' + f.description + '</div></div>';
  });
  wrap.appendChild(mixCol);
  wrap.appendChild(coreCol);
  c.appendChild(wrap);
}

function renderDemos(c) {
  const grid = document.createElement('div');
  grid.className = 'demo-grid';
  DATA.demos.forEach((demo, idx) => {
    const card = document.createElement('div');
    card.className = 'demo-card';
    let tags = '';
    demo.mixFeatures.forEach(f => { tags += '<span class="tag tag-mix">' + f + '</span>'; });
    demo.coreFeatures.forEach(f => { tags += '<span class="tag tag-core">' + f + '</span>'; });
    card.innerHTML =
      '<h3>' + (idx + 1) + '. ' + demo.title + '</h3>' +
      '<div class="desc">' + demo.description + '</div>' +
      '<div class="attrs">data-' + demo.id.replace(/-/g,'-') + '-demo="' + demo.demoAttr + '"</div>' +
      '<div class="tags">' + tags + '</div>' +
      '<button class="expand-btn" onclick="toggleCode(' + idx + ')">Show code</button>' +
      '<div class="code-block hidden" id="code-' + idx + '"><pre><code class="language-tsx">' + escapeHtml(demo.code) + '</code></pre></div>';
    grid.appendChild(card);
  });
  c.appendChild(grid);
  if (typeof hljs !== 'undefined') hljs.highlightAll();
}

window.toggleCode = function(idx) {
  const el = document.getElementById('code-' + idx);
  const btn = el.previousElementSibling;
  if (el.classList.contains('hidden')) {
    el.classList.remove('hidden');
    btn.textContent = 'Hide code';
    // Highlight the code block
    const codeEl = el.querySelector('code');
    if (typeof hljs !== 'undefined' && codeEl && !codeEl.dataset.highlighted) {
      hljs.highlightElement(codeEl);
      codeEl.dataset.highlighted = 'true';
    }
  } else {
    el.classList.add('hidden');
    btn.textContent = 'Show code';
  }
};

function escapeHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function statCard(label, value, unit) {
  return '<div class="stat"><div class="label">' + label + '</div><div class="value">' + value + '<span class="unit" style="font-size:13px;color:var(--muted);margin-left:4px">' + unit + '</span></div></div>';
}

document.getElementById('meta').textContent =
  'Generated ' + new Date(DATA.generatedAt).toLocaleString() +
  ' · Node ' + DATA.environment.node +
  ' · ' + DATA.environment.platform + '/' + DATA.environment.arch;
render();
</script>
<script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/highlight.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/typescript.min.js"></script>
<script src="https://cdn.jsdelivr.net/gh/highlightjs/cdn-release@11.9.0/build/languages/xml.min.js"></script>
</body>
</html>`

// ── Write output ───────────────────────────────────────────────────────

await mkdir(outDir, { recursive: true })

const jsonStr = JSON.stringify(benchmarkData, null, 2)
await writeFile(join(outDir, 'benchmark-data.json'), jsonStr, 'utf8')

// Escape </script> to prevent HTML parser from closing the JSON script tag early
const safeJson = jsonStr.replace(/<\/script>/g, '<\\/script>')
const htmlFinal = html.replace('__BENCHMARK_DATA__', safeJson)
await writeFile(join(outDir, 'index.html'), htmlFinal, 'utf8')

console.log(`[mix-streaming] static report generated at ${outDir}`)
console.log(`  benchmark-data.json  (${(jsonStr.length / 1024).toFixed(1)} KB)`)
console.log(`  index.html           (${(htmlFinal.length / 1024).toFixed(1)} KB)`)
console.log(`  Open: file://${outDir}/index.html`)
