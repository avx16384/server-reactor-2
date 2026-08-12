/**
 * UI Showcase — standalone heavy-client demo page exercising the rich
 * streaming-ui components (KanbanBoard, SortableList, Spreadsheet, charts,
 * Dashboard, editors, DragTreeView, ColorPicker) with useClientFunction
 * client-side interactivity and sidecar round-trips.
 */

import {
  useEventHandler,
  useRendererInfo,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { getClientFnScriptHtml, getSidecarScript } from 'server-reactor-light-client'
import { Partial, useCSS } from 'server-reactor-stdlib'
import { STDUI_CSS } from 'server-reactor-html-stdui'
import {
  BarChart,
  ColorPicker,
  Dashboard,
  DragTreeView,
  KanbanBoard,
  LineChart,
  MarkdownEditor,
  PieChart,
  RichTextEditor,
  SortableList,
  Spreadsheet,
} from 'server-reactor-html-streaming-ui'

const SHOWCASE_CSS = `
body{margin:0;font-family:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#0f172a;background:#f1f5f9;line-height:1.5}
a{color:#0ea5e9;text-decoration:none}
.sc-main{max-width:1100px;margin:0 auto;padding:24px 20px 64px}
.sc-header{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:20px}
.sc-header h1{margin:0 0 4px;font-size:24px}
.sc-subtitle{margin:0;color:#64748b;font-size:.85rem}
.sc-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-top:8px}
.sc-panel{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:16px;box-shadow:0 1px 2px rgba(15,23,42,.05)}
.sc-panel h2{margin:0 0 10px;font-size:1rem;color:#0f172a;border-bottom:1px solid #f1f5f9;padding-bottom:8px}
.sc-wide{grid-column:1/-1}
.sc-hint{color:#94a3b8;font-size:.75rem;margin-top:.5rem}
`

interface UiShowcaseBodyProps {
  __partialPath: string
}

function UiShowcaseBody(_props: UiShowcaseBodyProps): WriterNode {
  const { classes, style } = useCSS(SHOWCASE_CSS, { global: true })
  const renderer = useRendererInfo()
  const partialPath = '/ui-showcase'

  // ── Kanban sample data ──
  const kanbanCards = useValue(() => [
    { id: 'k1', columnId: 'todo', title: 'Design provider abstraction', description: 'Unify trait surface for all implementations', priority: 'high' as const, assignee: 'A' },
    { id: 'k2', columnId: 'todo', title: 'Streaming benchmark graphs', description: 'Line charts for latency curves', priority: 'medium' as const, assignee: 'B' },
    { id: 'k3', columnId: 'inprogress', title: 'Inline grid editing', description: 'Cell editors via sidecar', priority: 'urgent' as const, assignee: 'C' },
    { id: 'k4', columnId: 'done', title: 'Patch merge animation', description: 'TreeBuilder patch animation', priority: 'low' as const, assignee: 'A' },
  ])
  const handleCardMove = useEventHandler((args: any) => {
    console.log('kanban move', args)
  })

  // ── Stateful demo values ──
  // Components commit through the sidecar __rc() protocol; onChange must write
  // back into a useValue so the partial re-render reflects the new state
  // instead of resetting the island to its initial server-side value.
  const color = useValue('#0ea5e9')
  const markdown = useValue('# Heavy UI\n\n- KanbanBoard\n- Spreadsheet\n- Charts\n\n```ts\nuseClientFunction(fn)\n```')
  const treeNodes = useValue(() => [
    { id: 'n1', label: 'packages', icon: '📦', expanded: true, children: [
      { id: 'n2', label: 'server-reactor', icon: '⚙', meta: 'core' },
      { id: 'n3', label: 'html-streaming-ui', icon: '🎨', meta: 'heavy' },
    ]},
    { id: 'n4', label: 'benchmarks', icon: '📊', children: [
      { id: 'n5', label: 'mix-streaming', icon: '🚀' },
    ]},
  ])
  const spreadsheetRows = useValue(() => [
    { id: 'r1', values: ['Region', 'Q1', 'Q2', 'Q3'] },
    { id: 'r2', values: ['East', 120, 135, 142] },
    { id: 'r3', values: ['West', 98, 110, 121] },
    { id: 'r4', values: ['Total', '=SUM(B2:B3)', '=SUM(C2:C3)', '=SUM(D2:D3)'] },
  ])
  const dashboardWidgets = useValue(() => [
    { id: 'w1', title: 'Requests / s', content: <strong style="font-size:1.6rem;color:#0ea5e9">24.9K</strong>, size: 'small', color: '#0ea5e9' },
    { id: 'w2', title: 'Latency p99', content: <strong style="font-size:1.6rem;color:#f59e0b">38ms</strong>, size: 'small', color: '#f59e0b' },
    { id: 'w3', title: 'Kanban snapshot', content: <p style="font-size:.8rem;color:#475569">3 columns · 4 cards — drag the header to reorder widgets.</p>, size: 'medium', color: '#22c55e' },
    { id: 'w4', title: 'Chart mini', content: <PieChart slices={[{ label: 'A', value: 50 }, { label: 'B', value: 30 }, { label: 'C', value: 20 }]} height={140} legend={false} labels={false} />, size: 'medium', color: '#8b5cf6' },
  ])

  // ── Sortable list items ──
  const sortItems = useValue(() => [
    { id: 's1', label: 'Core runtime', meta: 'server-reactor' },
    { id: 's2', label: 'Light client runtime', meta: 'light-client' },
    { id: 's3', label: 'Streaming client', meta: 'mix-html-streaming' },
    { id: 's4', label: 'Std UI layer', meta: 'html-stdui' },
    { id: 's5', label: 'Heavy UI layer', meta: 'html-streaming-ui' },
  ])

  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <link rel="icon" href="data:," />
        <title>Server Reactor Heavy Client Dashboard — UI Showcase</title>
        {style}
      </head>
      <body>
        <main class="sc-main">
          <header class="sc-header">
            <div>
              <h1>Server Reactor Heavy Client Dashboard</h1>
              <p class="sc-subtitle">UI Showcase — rich client-side components built on useClientFunction + TreeBuilder (streaming-ui tier)</p>
            </div>
            <a href="/">← Back to report</a>
          </header>

          <div class="sc-grid">
            <section class="sc-panel sc-wide">
              <h2>KanbanBoard — drag-and-drop cards</h2>
              <KanbanBoard
                columns={[
                  { id: 'todo', title: 'To Do', color: '#f59e0b' },
                  { id: 'inprogress', title: 'In Progress', color: '#0ea5e9' },
                  { id: 'done', title: 'Done', color: '#22c55e' },
                ]}
                cards={kanbanCards.value}
                onCardMove={handleCardMove}
                onChange={(cards) => { kanbanCards.value = cards }}
                queryKey="demo_kanban"
              />
              <p class="sc-hint">Drag cards between columns — fully client-side; the final move round-trips via __rc().</p>
            </section>

            <section class="sc-panel">
              <h2>SortableList — drag to reorder</h2>
              <SortableList items={sortItems.value} onChange={(items) => console.log('sorted', items)} queryKey="demo_sort" />
              <p class="sc-hint">Vertical drag reorder with sidecar commit.</p>
            </section>

            <section class="sc-panel">
              <h2>ColorPicker — HSV/RGB/hex</h2>
              <ColorPicker value={color.value} onChange={(hex) => { color.value = hex }} queryKey="demo_color" />
              <p class="sc-hint">Sliders + presets commit live to the server.</p>
            </section>

            <section class="sc-panel">
              <h2>PieChart & Donut</h2>
              <PieChart
                slices={[
                  { label: 'Requests', value: 60, color: '#0ea5e9' },
                  { label: 'Latency', value: 25, color: '#f59e0b' },
                  { label: 'Errors', value: 15, color: '#ef4444' },
                ]}
                donut
                height={220}
              />
            </section>

            <section class="sc-panel">
              <h2>BarChart</h2>
              <BarChart
                series={[
                  { name: 'Reactor', points: [{ label: 'A', value: 42 }, { label: 'B', value: 55 }, { label: 'C', value: 33 }], color: '#0ea5e9' },
                  { name: 'Express', points: [{ label: 'A', value: 30 }, { label: 'B', value: 44 }, { label: 'C', value: 28 }], color: '#f59e0b' },
                ]}
                height={220}
              />
            </section>

            <section class="sc-panel">
              <h2>LineChart</h2>
              <LineChart
                series={[
                  { name: 'p50', points: [{ label: '1', value: 12 }, { label: '2', value: 18 }, { label: '3', value: 14 }, { label: '4', value: 22 }], color: '#22c55e' },
                  { name: 'p99', points: [{ label: '1', value: 30 }, { label: '2', value: 42 }, { label: '3', value: 36 }, { label: '4', value: 48 }], color: '#ef4444' },
                ]}
                height={220}
              />
            </section>

            <section class="sc-panel">
              <h2>RichTextEditor</h2>
              <RichTextEditor value="<p>Type <strong>rich text</strong> here…</p>" onChange={(html) => console.log('html', html.slice(0, 40))} queryKey="demo_rt" />
              <p class="sc-hint">contenteditable + execCommand formatting, commit on input/blur.</p>
            </section>

            <section class="sc-panel">
              <h2>MarkdownEditor</h2>
              <MarkdownEditor value={'# Heavy UI\n\n- KanbanBoard\n- Spreadsheet\n- Charts\n\n```ts\nuseClientFunction(fn)\n```'} onChange={(md) => console.log('md', md.slice(0, 40))} queryKey="demo_md" />
              <p class="sc-hint">Split-pane live preview rendered client-side.</p>
            </section>

            <section class="sc-panel">
              <h2>DragTreeView</h2>
              <DragTreeView
                nodes={[
                  { id: 'n1', label: 'packages', icon: '📦', expanded: true, children: [
                    { id: 'n2', label: 'server-reactor', icon: '⚙', meta: 'core' },
                    { id: 'n3', label: 'html-streaming-ui', icon: '🎨', meta: 'heavy' },
                  ]},
                  { id: 'n4', label: 'benchmarks', icon: '📊', children: [
                    { id: 'n5', label: 'mix-streaming', icon: '🚀' },
                  ]},
                ]}
                onChange={(nodes) => console.log('tree', nodes.length)}
                queryKey="demo_tree"
              />
              <p class="sc-hint">Drag nodes to reorder or reparent — client-side, then committed.</p>
            </section>

            <section class="sc-panel">
              <h2>Spreadsheet</h2>
              <Spreadsheet
                data={{
                  A1: 'Region', B1: 'Q1', C1: 'Q2', D1: 'Q3',
                  A2: 'East', B2: 120, C2: 135, D2: 142,
                  A3: 'West', B3: 98, C3: 110, D3: 121,
                  A4: 'Total', B4: '=SUM(B2:B3)', C4: '=SUM(C2:C3)', D4: '=SUM(D2:D3)',
                }}
                onCellChange={(ref, value) => console.log('sheet', ref, value)}
                queryKey="demo_sheet"
              />
              <p class="sc-hint">Inline cell editing with formula support (=SUM/AVG/MIN/MAX).</p>
            </section>

            <section class="sc-panel sc-wide">
              <h2>Dashboard — draggable & resizable widgets</h2>
              <Dashboard
                widgets={dashboardWidgets.value}
                onChange={(w) => { dashboardWidgets.value = w }}
                queryKey="demo_dash"
              />
            </section>
          </div>
        </main>
        {getSidecarScript()}
        {getClientFnScriptHtml(renderer.centerId)}
      </body>
    </html>
  )
}

export function UiShowcasePage(): WriterNode {
  const partialPath = '/ui-showcase'
  return (
    <Partial path={partialPath}>
      <UiShowcaseBody __partialPath={partialPath} />
    </Partial>
  )
}
