/**
 * Demo HTTP server for server-reactor-html-stdui components.
 * @jsxImportSource server-reactor
 */

import { createServer } from 'http'
import { readFileSync } from 'fs'
import { createReactorCenter, executeWriterAsync, useCookieValue, useIsland, useQueryValue, useRendererInfo, useServerEventHandler, useSimpleRequest, useValue, type WriterNode } from '../../server-reactor/dist/index.js'
import { getClientFnScriptHtml, getSidecarScript } from '../../server-reactor-light-client/dist/index.js'
import { TreeBuilder, useClientFunction, DataGrid, Modal, useDefaultTreePatchMerge, usePatchMoveMerge, type ColumnDef } from '../../server-reactor-html-streaming-ui/dist/index.js'
import { Fragment, jsx } from '../../server-reactor/dist/jsx-runtime.js'
import { CSSMappingProvider, Json, Partial, ScriptVar, useCSS, useCSSClasses } from '../../server-reactor-stdlib/dist/stdlib.js'
import { buildRequestEvent, handleRequest } from '../../server-reactor-stdlib/dist/http-adapter.js'
import {
  Form, TextInput, Select, Checkbox, TextArea, Button, Badge, Card,
  Tabs, Accordion, Wizard, Dropdown, CodeBlock, STDUI_CSS,
} from '../dist/index.js'

const React = {
  Fragment,
  createElement(type: any, props: any, ...children: any[]) {
    return jsx(type, { ...(props || {}), children: children.length <= 1 ? children[0] : children })
  },
}

declare const __server: any

function readDemoSnippet(file: string): string {
  return readFileSync(new URL(`./snippets/${file}`, import.meta.url), 'utf8').trimEnd()
}

interface User { id: number; name: string; email: string; role: string; active: boolean; score: number }

const USERS: User[] = [
  { id: 1, name: 'Alice', email: 'alice@test.com', role: 'admin', active: true, score: 95 },
  { id: 2, name: 'Bob', email: 'bob@test.com', role: 'user', active: true, score: 72 },
  { id: 3, name: 'Charlie', email: 'charlie@test.com', role: 'user', active: false, score: 58 },
  { id: 4, name: 'Diana', email: 'diana@test.com', role: 'editor', active: true, score: 88 },
  { id: 5, name: 'Eve', email: 'eve@test.com', role: 'user', active: true, score: 65 },
  { id: 6, name: 'Frank', email: 'frank@test.com', role: 'admin', active: false, score: 42 },
]

function roleBadge(v: string): WriterNode {
  const variant = v === 'admin' ? 'danger' : v === 'editor' ? 'info' : 'default'
  return <Badge variant={variant}>{v}</Badge>
}

function statusBadge(v: boolean): WriterNode {
  const variant = v ? 'success' : 'warning'
  const label = v ? 'Active' : 'Inactive'
  return <Badge variant={variant}>{label}</Badge>
}

const COLS: ColumnDef<User>[] = [
  { key: 'id', label: 'ID', width: '60px', sortable: true, align: 'right', summary: 'count' },
  { key: 'name', label: 'Name', sortable: true, filterable: true, editable: true },
  { key: 'email', label: 'Email', sortable: true, filterable: true, editable: true },
  {
    key: 'role',
    label: 'Role',
    sortable: true,
    filterable: true,
    editable: true,
    editType: 'select',
    editOptions: [
      { value: 'admin', label: 'Admin' },
      { value: 'editor', label: 'Editor' },
      { value: 'user', label: 'User' },
    ],
    render: roleBadge,
  },
  { key: 'active', label: 'Status', sortable: true, editable: true, editType: 'checkbox', render: statusBadge },
  { key: 'score', label: 'Score', sortable: true, align: 'right', editable: true, editType: 'number', summary: 'avg' },
]

function DataGridPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>DataGrid Demo</h1>
    <DataGrid columns={COLS} data={USERS} pageSize={5} pageSizeOptions={[5, 10, 20]} title="Users" queryKey="users" densityOptions={['compact', 'normal', 'comfortable']} selectable selectionMode={['row', 'column', 'cell']} rowNumbers columnLetters toolbar quickFilter columnChooser summaryRow activeCell expandableRows addable bordered striped stickyHeader tableLayout="fixed" maxHeight="420px"
      onEdit={(key, field, value) => { const u = USERS.find(u => u.id === key); if (u) (u as any)[field] = value }}
      onDelete={(key) => { const idx = USERS.findIndex(u => u.id === key); if (idx >= 0) USERS.splice(idx, 1) }}
      onAdd={(row) => { USERS.push({ id: USERS.length + 1, name: row.name || 'New', email: row.email || '', role: row.role || 'user', active: row.active !== 'false', score: Number(row.score) || 0 }) }}
    /></div>
}

function TabsPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Tabs Demo</h1>
    <Tabs items={[
      { label: 'Profile', content: <Card title="User Profile"><p>Profile tab content.</p></Card> },
      { label: 'Settings', content: <Card title="Settings"><Form action="/api/settings"><TextInput name="theme" label="Theme" placeholder="dark" /><Button variant="primary">Save</Button></Form></Card> },
      { label: 'Activity', content: <Card title="Recent Activity"><p>No recent activity.</p></Card> },
    ]} /></div>
}

const MOVE_ITEMS = [
  { id: 'code', label: 'CodeBlock tab', metric: 'server TSX', tone: '#2563eb' },
  { id: 'effect', label: 'Effect tab', metric: 'Partial patch', tone: '#16a34a' },
  { id: 'graph', label: 'Performance Graph tab', metric: 'SSR graph', tone: '#d97706' },
]
const MOVE_INITIAL = MOVE_ITEMS.map(item => item.id).join(',')
const MOVE_BY_ID = new Map(MOVE_ITEMS.map(item => [item.id, item]))

function normalizeMoveOrder(value: string): string[] {
  const seen = new Set<string>()
  const order = String(value || '').split(',').filter(id => {
    if (!MOVE_BY_ID.has(id) || seen.has(id)) return false
    seen.add(id)
    return true
  })
  for (const item of MOVE_ITEMS) if (!seen.has(item.id)) order.push(item.id)
  return order
}

function PatchMoveEffect(): WriterNode {
  const [orderValue, setOrderValue] = useQueryValue('demoMoveOrder', MOVE_INITIAL, { trigger: true })
  const [actionValue, setActionValue] = useQueryValue('demoMoveAction', 'initial', { trigger: true })
  const items = normalizeMoveOrder(orderValue).map(id => MOVE_BY_ID.get(id)!)
  const rotate = async () => {
    const order = normalizeMoveOrder(orderValue)
    setOrderValue([order[order.length - 1], ...order.slice(0, -1)].join(','))
    setActionValue('rotate')
  }
  const reverse = async () => {
    setOrderValue(normalizeMoveOrder(orderValue).reverse().join(','))
    setActionValue('reverse')
  }

  return <div class="demo-effect">
    <div class="demo-toolbar">
      <Button type="button" size="sm" variant={actionValue === 'rotate' ? 'primary' : 'default'} onClick={rotate}>Rotate</Button>
      <Button type="button" size="sm" variant={actionValue === 'reverse' ? 'primary' : 'default'} onClick={reverse}>Reverse</Button>
    </div>
    <ul class="demo-move-list" data-query-order={orderValue} data-query-action={actionValue}>
      {items.map((item, index) => (
        <li class="demo-move-card" data-move-id={item.id} data-key={item.id} style={`--tone:${item.tone}`}>
          <span class="demo-rank">{index + 1}</span>
          <strong>{item.label}</strong>
          <span>{item.metric}</span>
        </li>
      ))}
    </ul>
  </div>
}

function PatchMoveDemoEffect(): WriterNode {
  const merge = useDefaultTreePatchMerge()
  return <Partial path="/stdui/demo/patch-move" patch onmerge={merge}><PatchMoveEffect /></Partial>
}

function MiniPerformanceGraph({ rows }: { rows: Array<{ label: string; value: number }> }): WriterNode {
  const max = Math.max(...rows.map(row => row.value), 1)
  return <div class="demo-graph">
    {rows.map(row => (
      <div class="demo-graph-row">
        <span>{row.label}</span>
        <div class="demo-graph-track"><i style={`width:${Math.max(8, Math.round((row.value / max) * 100))}%`} /></div>
        <strong>{row.value}</strong>
      </div>
    ))}
  </div>
}

function DemoTripleTabs({ name, code, effect, graph }: {
  name: string
  code: string
  effect: WriterNode
  graph: WriterNode
}): WriterNode {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return <div class="demo-triple" data-demo={slug}>
    <h2>{name}</h2>
    <Tabs queryParam={`demo_${slug}_tab`} islandPath={`/stdui/demo/${slug}/tabs`} items={[
      { label: 'CodeBlock', content: <CodeBlock language="tsx">{code}</CodeBlock> },
      { label: 'Effect', content: effect },
      { label: 'Performance Graph', content: graph },
    ]} />
  </div>
}

const PATCH_MOVE_CODE = readDemoSnippet('patch-move.tsx')
const TABS_CODE = readDemoSnippet('tabs.tsx')
const DATAGRID_CODE = readDemoSnippet('datagrid.tsx')

function DemoSplit({ title, effect, code }: { title: string; effect: WriterNode; code: string }): WriterNode {
  return <div class="demo-split">
    <section class="demo-effect-panel">
      <h2>{title}</h2>
      {effect}
    </section>
    <section class="demo-code-panel">
      <CodeBlock language="tsx">{code}</CodeBlock>
    </section>
  </div>
}

function BasicPageApiEffect(): WriterNode {
  const req = useSimpleRequest()
  return <div class="demo-stack">
    <Card title="Page writer">
      <p>path: {req.path || '/'}</p>
      <p>method: {req.method || 'GET'}</p>
    </Card>
    <Card title="API writer">
      <pre class="demo-json">{JSON.stringify({ ok: true, route: '/api/status', framework: 'server-reactor' }, null, 2)}</pre>
    </Card>
  </div>
}

const BASIC_PAGE_API_CODE = readDemoSnippet('basic-page-api.tsx')

function OrderTabs({ tab, setTab }: { tab: string; setTab: (value: string) => void }): WriterNode {
  return <div class="demo-toolbar">
    <Button type="button" variant={tab === 'summary' ? 'primary' : 'default'} onClick={() => setTab('summary')}>summary</Button>
    <Button type="button" variant={tab === 'events' ? 'primary' : 'default'} onClick={() => setTab('events')}>events</Button>
  </div>
}

function OrderActions({ onAuthorize }: { onAuthorize: any }): WriterNode {
  return <Button type="button" variant="primary" onClick={onAuthorize}>authorize payment</Button>
}

function OrderPanel({ tab, order }: { tab: string; order: { id: string; status: string; received: number; events: string[] } }): WriterNode {
  return tab === 'events'
    ? <pre class="demo-json">{JSON.stringify(order.events, null, 2)}</pre>
    : <Card title={order.id}>
        <p>status: {order.status}</p>
        <p>received: {order.received}</p>
      </Card>
}

function OrderJsonContract({ order, authorize, mode }: { order: { id: string; status: string; received: number; events: string[] }; authorize: string; mode: string }): WriterNode {
  return <Card title="JSON contract">
    <pre class="demo-json">{JSON.stringify({ ok: true, mode, order, serverFunction: authorize }, null, 2)}</pre>
  </Card>
}

function OrderCssMappingProbe(): WriterNode {
  const parentClasses = useCSSClasses()
  const nested = useCSS(`
    .mapping-note { color: #0f766e; font-size: .85rem; }
  `, { scoped: true })
  return <p class={nested.classes['mapping-note']}>
    {nested.style}
    css mapping provider: {parentClasses?.['order-status'] || 'missing'}
  </p>
}

function CoreMixedEffect(): WriterNode {
  const css = useCSS(`
    .order-shell { display: grid; gap: .75rem; }
    .order-status { border: 1px solid #d8dee9; border-radius: 6px; padding: .75rem; background: #fff; }
    .order-status strong { color: #2563eb; }
  `)
  const order = useValue(() => ({
    id: 'ord_42',
    status: 'waiting',
    received: 0,
    events: [] as string[],
  }))
  const [surface, setSurface] = useQueryValue('orderSurface', 'mixed', { trigger: true })
  const [tab, setTab] = useQueryValue('orderTab', 'summary', { trigger: true })
  const authorize = useServerEventHandler(async ({ amount }) => {
    order.value = {
      ...order.value,
      status: 'authorized',
      received: order.value.received + Number(amount || 0),
      events: [`authorized ${amount}`, ...order.value.events],
    }
    return { ok: true, order: order.value }
  })
  const authorizeFromBrowser = useClientFunction(async () => {
    const result = await __deps.authorize({ amount: 199 })
    console.log(result.order)
  }, { authorize })

  return <Partial path="/stdui/demo/core-mixed">
    <CSSMappingProvider mapping={{ scopeId: css.scopeId, classes: css.classes }} id="core-mixed">
    <div class={css.classes['order-shell']}>
      {css.style}
      <ScriptVar name="orderBoot" value={{ order: order.value, tab, surface, authorize }} />
      <div class="demo-toolbar">
        <Button type="button" variant={surface === 'api' ? 'primary' : 'default'} onClick={() => setSurface('api')}>API</Button>
        <Button type="button" variant={surface === 'html' ? 'primary' : 'default'} onClick={() => setSurface('html')}>HTML</Button>
        <Button type="button" variant={surface === 'mixed' ? 'primary' : 'default'} onClick={() => setSurface('mixed')}>Mixed</Button>
      </div>
      {(surface === 'api' || surface === 'mixed') && <OrderJsonContract order={order.value} authorize={authorize} mode={String(surface)} />}
      {(surface === 'html' || surface === 'mixed') && <div class={css.classes['order-status']}>
        <OrderTabs tab={String(tab)} setTab={setTab} />
        <OrderActions onAuthorize={authorizeFromBrowser} />
        <OrderPanel tab={String(tab)} order={order.value} />
        <p>scoped css class: <strong>{css.classes['order-status']}</strong></p>
        <OrderCssMappingProbe />
      </div>}
    </div>
    </CSSMappingProvider>
  </Partial>
}

const CORE_MIXED_CODE = readDemoSnippet('core-mixed.tsx')

function SimpleStateEffect(): WriterNode {
  const [count, setCount] = useQueryValue('basicCount', 0, { trigger: true })
  const inc = async () => setCount(Number(count) + 1)
  const dec = async () => setCount(Math.max(0, Number(count) - 1))
  return <Partial path="/stdui/demo/simple-state">
    <div class="demo-counter">
      <Button type="button" onClick={dec}>-</Button>
      <strong>{count}</strong>
      <Button type="button" variant="primary" onClick={inc}>+</Button>
    </div>
  </Partial>
}

const SIMPLE_STATE_CODE = readDemoSnippet('simple-state.tsx')

interface TaskRow { id: number; name: string; state: string; load: number }
const TREE_ROWS: TaskRow[] = Array.from({ length: 12 }, (_, i) => ({
  id: i + 1,
  name: `Task ${i + 1}`,
  state: i % 3 === 0 ? 'hot' : i % 3 === 1 ? 'ready' : 'idle',
  load: 20 + ((i * 13) % 70),
}))

function SessionTreeBody(): WriterNode {
  const builderBox = useValue(() => new TreeBuilder(TREE_ROWS, {
    leafSize: 4,
    build: (row: TaskRow) => (
      <li data-key={String(row.id)}>
        <span>{row.name}</span>
        <Badge variant={row.state === 'hot' ? 'danger' : row.state === 'ready' ? 'success' : 'default'}>{row.state}</Badge>
        <i style={`width:${row.load}%`} />
      </li>
    ),
  }))
  const mutate = async () => {
    const builder = builderBox.value
    const index = Number(builder.version % builder.length)
    const row = builder.get(index)
    builder.set(index, { ...row, load: ((row.load + 23) % 100) || 10, state: row.state === 'hot' ? 'ready' : 'hot' })
  }
  return <Partial path="/stdui/demo/session-tree" patch>
    <div class="demo-stack">
      <Button type="button" variant="primary" onClick={mutate}>Patch one leaf</Button>
      <ul class="demo-tree-list">{builderBox.value.render()}</ul>
      <p>tree version: {builderBox.value.version}</p>
    </div>
  </Partial>
}

function SessionTreeEffect(): WriterNode {
  return <session id="stdui-demo-tree"><SessionTreeBody /></session>
}

const SESSION_TREE_CODE = readDemoSnippet('session-tree.tsx')

function QueryCookieEffect(): WriterNode {
  const [view, setView] = useQueryValue('demoView', 'grid', { trigger: true })
  const [density, setDensity] = useCookieValue('demoDensity', 'compact', { trigger: true, sameSite: 'Lax', maxAge: 600 })
  return <Partial path="/stdui/demo/query-cookie">
    <div class="demo-stack">
      <div class="demo-toolbar">
        <Button type="button" variant={view === 'grid' ? 'primary' : 'default'} onClick={() => setView('grid')}>Grid query</Button>
        <Button type="button" variant={view === 'list' ? 'primary' : 'default'} onClick={() => setView('list')}>List query</Button>
        <Button type="button" variant={density === 'compact' ? 'primary' : 'default'} onClick={() => setDensity(density === 'compact' ? 'comfortable' : 'compact')}>Cookie density</Button>
      </div>
      <Card title="Shared state"><p>query demoView = {view}</p><p>cookie demoDensity = {density}</p></Card>
    </div>
  </Partial>
}

const QUERY_COOKIE_CODE = readDemoSnippet('query-cookie.tsx')

function IslandReplaceEffect(): WriterNode {
  const [tick, setTick] = useQueryValue('replaceTick', 1, { trigger: true })
  return <Partial path="/stdui/demo/island-replace" replace>
    <div class="demo-stack">
      <Button type="button" variant="primary" onClick={() => setTick(Number(tick) + 1)}>Replace island</Button>
      <Card title="Replace payload"><p>render #{tick}</p><p>Mode: replace</p></Card>
    </div>
  </Partial>
}

const ISLAND_REPLACE_CODE = readDemoSnippet('island-replace.tsx')

function CustomPatchEffect(): WriterNode {
  const [order, setOrder] = useQueryValue('customPatchOrder', 'a,b,c', { trigger: true })
  const merge = useDefaultTreePatchMerge({ itemSelector: '[data-move-id]', movedClass: 'moved' })
  const ids = String(order).split(',')
  const rotate = async () => setOrder([ids[ids.length - 1], ...ids.slice(0, -1)].join(','))
  return <Partial path="/stdui/demo/custom-patch" patch onmerge={merge}>
    <div class="demo-stack">
      <Button type="button" variant="primary" onClick={rotate}>Custom patch rotate</Button>
      <div class="demo-chip-row">{ids.map(id => <span class="demo-chip" data-move-id={id} data-key={id}>{id.toUpperCase()}</span>)}</div>
    </div>
  </Partial>
}

const CUSTOM_PATCH_CODE = readDemoSnippet('custom-patch.tsx')

function LoadingEffect(): WriterNode {
  const [done, setDone] = useQueryValue('loadingDone', 0, { trigger: true })
  const slow = async () => {
    await new Promise(resolve => setTimeout(resolve, 450))
    setDone(Number(done) + 1)
  }
  return <Partial path="/stdui/demo/loading">
    <div class="demo-stack">
      <Button type="button" variant="primary" onClick={slow}>Run slow server action</Button>
      <Button type="button" loading>Explicit loading prop</Button>
      <p>completed: {done}</p>
    </div>
  </Partial>
}

const LOADING_CODE = readDemoSnippet('loading.tsx')

function ComplexGridEffect(): WriterNode {
  return <DataGrid
    columns={COLS}
    data={USERS.concat(USERS.map(u => ({ ...u, id: u.id + 10, name: `${u.name} II`, score: u.score - 7 })))}
    pageSize={5}
    pageSizeOptions={[5, 10]}
    densityOptions={['compact', 'normal', 'comfortable']}
    title="Complex Users"
    queryKey="complexGrid"
    fixedLeftColumns={1}
    fixedRightColumns={1}
    fixedTopRows={1}
    stickyHeader
    selectable
    selectionMode={['row', 'column', 'cell']}
    rowNumbers
    columnLetters
    toolbar
    quickFilter
    columnChooser
    summaryRow
    activeCell
    expandableRows
    bordered
    striped
    hover
    tableLayout="fixed"
    defaultColumnWidth="6.5rem"
    defaultRowHeight="1.65rem"
    columnWidths={{ name: '8rem', email: '15rem', role: '7rem', score: '5.5rem' }}
    rowHeights={{ '1': '2.2rem' }}
    cellMerges={[
      { rowKey: 1, columnKey: 'name', colSpan: 2, className: 'demo-grid-merged', render: (_value, row) => <strong>{row.name} / merged profile</strong> },
      { rowKey: 2, columnKey: 'score', rowSpan: 2, className: 'demo-grid-merged' },
    ]}
    maxHeight="320px"
  />
}

const COMPLEX_GRID_CODE = readDemoSnippet('complex-grid.tsx')

function DemoLabPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Demo Lab</h1>
    <Tabs queryParam="demo" islandPath="/stdui/demo/lab" items={[
      { label: 'Basic Page/API', content: <DemoSplit title="Basic Page/API" effect={<BasicPageApiEffect />} code={BASIC_PAGE_API_CODE} /> },
      { label: 'Core Mixed', content: <DemoSplit title="Core Mixed API/HTML/Partial" effect={<CoreMixedEffect />} code={CORE_MIXED_CODE} /> },
      { label: 'State', content: <DemoSplit title="Simple State" effect={<SimpleStateEffect />} code={SIMPLE_STATE_CODE} /> },
      { label: 'Session Tree', content: <DemoSplit title="Session Tree Model" effect={<SessionTreeEffect />} code={SESSION_TREE_CODE} /> },
      { label: 'Query/Cookie', content: <DemoSplit title="Query and Cookie Trigger Values" effect={<QueryCookieEffect />} code={QUERY_COOKIE_CODE} /> },
      { label: 'Island Replace', content: <DemoSplit title="Island Replace" effect={<IslandReplaceEffect />} code={ISLAND_REPLACE_CODE} /> },
      { label: 'Tree Patch', content: <DemoSplit title="Tree Patch" effect={<SessionTreeEffect />} code={SESSION_TREE_CODE} /> },
      { label: 'Custom Patch', content: <DemoSplit title="Custom Patch" effect={<CustomPatchEffect />} code={CUSTOM_PATCH_CODE} /> },
      { label: 'Loading', content: <DemoSplit title="Loading State" effect={<LoadingEffect />} code={LOADING_CODE} /> },
      { label: 'Complex Grid', content: <DemoSplit title="Complex STDUI Grid" effect={<ComplexGridEffect />} code={COMPLEX_GRID_CODE} /> },
    ]} /></div>
}

function AccordionPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Accordion Demo</h1>
    <Accordion items={[
      { title: 'What is server-reactor?', content: <p>A TSX-based server-side rendering framework with React-style hooks.</p>, open: true },
      { title: 'How does useCSS work?', content: <p>It scopes CSS class names to component instances, preventing style collisions.</p> },
      { title: 'How does interactivity work?', content: <p>Components render on the server and use Reactor sidecar events, query patches, cookies, and islands for targeted refresh.</p> },
    ]} /></div>
}

function ModalPage(): WriterNode {
  const [, setModalOpen] = useQueryValue('modal', '0', { trigger: true })
  const openModal = async () => setModalOpen('1')
  return <div><h1 style={{ marginBottom: '1rem' }}>Modal Demo</h1>
    <Card title="Modal Trigger"><p>Use the server event button below to open the modal:</p>
      <Button type="button" variant="primary" style={{ display: 'inline-flex', marginTop: '.5rem' }} onClick={openModal}>Open Modal</Button></Card></div>
}

function WizardPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Wizard Demo</h1>
    <Wizard onSubmit={() => { console.log('Wizard submitted!') }} steps={[
      { title: 'Account', content: <Card title="Account Info"><TextInput name="email" label="Email" type="email" required placeholder="user@example.com" /><TextInput name="password" label="Password" type="password" required /></Card> },
      { title: 'Profile', content: <Card title="Profile"><TextInput name="name" label="Full Name" required /><Select name="role" label="Role" options={[{ value: 'admin', label: 'Admin' }, { value: 'user', label: 'User' }]} /><Checkbox name="active" label="Active" checked /></Card> },
      { title: 'Confirm', content: <Card title="Confirm"><p>Review and submit.</p><Badge variant="info">Ready</Badge></Card> },
    ]} /></div>
}

function DropdownPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Dropdown Demo</h1>
    <Card title="Dropdown Selection">
      <Dropdown name="category" label="Category" placeholder="Choose..." options={[
        { value: 'tech', label: 'Technology' }, { value: 'biz', label: 'Business' },
        { value: 'sci', label: 'Science' }, { value: 'art', label: 'Art' },
      ]} />
      <Dropdown name="priority" label="Priority" value="medium" options={[
        { value: 'low', label: 'Low' }, { value: 'medium', label: 'Medium' }, { value: 'high', label: 'High' },
      ]} error="This field is required" /></Card></div>
}

function FormPage(): WriterNode {
  const [savedName, setSavedName] = useQueryValue('formSavedName', '', { trigger: true })
  const submit = async (data: Record<string, any>) => {
    setSavedName(String(data.name || 'unnamed'))
  }
  return <div><h1 style={{ marginBottom: '1rem' }}>Form Demo</h1>
    <Card title="Create User"><Form onSubmit={submit} islandPath="/stdui/demo/form-submit">
      <TextInput name="name" label="Full Name" required placeholder="Enter name" />
      <TextInput name="email" label="Email" type="email" required placeholder="user@example.com" />
      <Select name="role" label="Role" placeholder="Select role..." options={[
        { value: 'admin', label: 'Admin' }, { value: 'editor', label: 'Editor' }, { value: 'user', label: 'User' },
      ]} />
      <Checkbox name="active" label="Active" checked />
      <TextArea name="notes" label="Notes" placeholder="Optional notes..." rows={3} />
      <div style={{ display: 'flex', gap: '.5rem' }}>
        <Button variant="primary">Create User</Button>
        <Button variant="ghost" type="reset">Cancel</Button>
      </div>
      {savedName && <p style={{ marginTop: '.75rem' }}>Saved user: {savedName}</p>}
    </Form></Card></div>
}

const NAV = [
  { key: 'demo', label: 'Demo Lab' },
  { key: 'datagrid', label: 'DataGrid' }, { key: 'tabs', label: 'Tabs' },
  { key: 'accordion', label: 'Accordion' }, { key: 'modal', label: 'Modal' },
  { key: 'wizard', label: 'Wizard' }, { key: 'dropdown', label: 'Dropdown' },
  { key: 'form', label: 'Form' },
]

function AppContent(): WriterNode {
  const req = useSimpleRequest()
  const [pageValue, setPageValue] = useQueryValue('page', (req.query?.page as string) || 'demo', { trigger: true })
  const [modalValue, setModalValue] = useQueryValue('modal', (req.query?.modal as string) || '0', { trigger: true })
  const page = String(pageValue || 'demo')
  const modalOpen = modalValue === '1'
  const selectPage = (key: string) => async () => setPageValue(key)

  let content: WriterNode
  switch (page) {
    case 'demo': content = <DemoLabPage />; break
    case 'datagrid': content = <DataGridPage />; break
    case 'tabs': content = <TabsPage />; break
    case 'accordion': content = <AccordionPage />; break
    case 'modal': content = <ModalPage />; break
    case 'wizard': content = <WizardPage />; break
    case 'dropdown': content = <DropdownPage />; break
    case 'form': content = <FormPage />; break
    default: content = <DemoLabPage />; break
  }

  return <seq>
    <nav class="demo-nav">
      <span class="demo-nav-brand">stdui</span>
      {NAV.map(item => <button type="button" onClick={selectPage(item.key)} class={page === item.key ? 'active' : ''}>{item.label}</button>)}
    </nav>
    <main class="demo-main">{content}</main>
    <Modal
      title="Demo Modal"
      open={modalOpen}
      onClose={() => setModalValue(null)}
      draggable
      dragPersist="localStorage"
      dragStorageKey="demoModalPos"
      footer={<Button type="button" variant="primary" onClick={() => setModalValue(null)}>OK</Button>}
    >
      <p>This is a server-rendered modal dialog!</p>
      <p>The dialog is server-rendered; close uses query state while drag position is client-owned localStorage state carried to the server only when declared.</p>
    </Modal>
  </seq>
}

function AppPage(): WriterNode {
  const renderer = useRendererInfo()
  const req = useSimpleRequest()
  if (req.path === '/api/status') {
    return <Json data={{ ok: true, route: '/api/status', framework: 'server-reactor', ui: 'stdui' }} pretty />
  }
  useIsland('/stdui/demo/app', {
    render: () => <AppContent />,
  })
  return <html><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>stdui Demo</title>
    <style>{STDUI_CSS}</style>
    <style>{`*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f6fa;color:#333;padding:0}.demo-nav{background:#fff;border-bottom:1px solid #e0e0e0;padding:.5rem 1rem;display:flex;gap:.25rem;align-items:center;position:sticky;top:0;z-index:100;overflow:auto}.demo-nav-brand{font-weight:700;font-size:1rem;margin-right:1rem;color:#667eea}.demo-nav button{border:0;background:transparent;padding:.35rem .65rem;border-radius:4px;font-size:.8rem;text-decoration:none;color:#666;transition:all .15s;cursor:pointer;white-space:nowrap}.demo-nav button:hover{background:#f0f2f5;color:#333}.demo-nav button.active{background:#667eea;color:#fff}.demo-main{max-width:1280px;margin:0 auto;padding:1.5rem 1rem}h1{font-size:1.5rem;font-weight:700;color:#333}.demo-split{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,.95fr);gap:1rem;align-items:start}.demo-effect-panel,.demo-code-panel{min-width:0}.demo-effect-panel h2{font-size:1.1rem;margin-bottom:.75rem}.demo-code-panel .stdui-code{max-height:620px;overflow:auto}.demo-stack{display:grid;gap:.75rem}.demo-json{font:12px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace;background:#111827;color:#e5e7eb;border-radius:6px;padding:.75rem;overflow:auto}.demo-counter{display:flex;align-items:center;gap:.75rem}.demo-counter strong{min-width:3rem;text-align:center;font-size:1.35rem}.demo-toolbar{display:flex;gap:.5rem;flex-wrap:wrap}.demo-move-list{display:grid;gap:.5rem;list-style:none}.demo-move-card{display:grid;grid-template-columns:32px 1fr auto;gap:.75rem;align-items:center;border:1px solid #d8dee9;border-left:5px solid var(--tone,#667eea);border-radius:8px;background:#fff;padding:.75rem;will-change:transform}.demo-move-card.moved,.demo-chip.moved{background:#f8fbff;box-shadow:0 12px 26px rgba(37,99,235,.16)}.demo-rank{display:grid;place-items:center;width:28px;height:28px;border-radius:999px;background:#eef2ff;color:#3730a3;font-weight:700}.demo-graph{display:grid;gap:.65rem}.demo-graph-row{display:grid;grid-template-columns:150px 1fr 48px;gap:.75rem;align-items:center}.demo-graph-track{height:12px;background:#e5e7eb;border-radius:999px;overflow:hidden}.demo-graph-track i{display:block;height:100%;background:#667eea;border-radius:999px}.demo-tree-list{display:grid;gap:.35rem;list-style:none}.demo-tree-list li{display:grid;grid-template-columns:80px 80px 1fr;gap:.75rem;align-items:center;background:#fff;border:1px solid #e5e7eb;border-radius:6px;padding:.45rem .6rem}.demo-tree-list i{height:8px;background:#16a34a;border-radius:999px}.demo-chip-row{display:flex;gap:.5rem;flex-wrap:wrap}.demo-chip{display:inline-flex;align-items:center;justify-content:center;min-width:3rem;padding:.5rem .7rem;border:1px solid #d8dee9;border-radius:6px;background:#fff;font-weight:700;will-change:transform}@media(max-width:860px){.demo-split{grid-template-columns:1fr}.demo-graph-row{grid-template-columns:120px 1fr 42px}}`}</style>
  </head><body>
    <Partial path="/stdui/demo/app">
      <AppContent />
    </Partial>
    {getSidecarScript()}
    {getClientFnScriptHtml(renderer.centerId)}
  </body></html>
}

// ── HTTP Server ────────────────────────────────────────────────────────────

const center = createReactorCenter('demo')
center.register(['request:http'], AppPage)

function readBody(req: any): Promise<string | undefined> {
  return new Promise((resolve, reject) => {
    if (req.method !== 'POST' && req.method !== 'PUT' && req.method !== 'PATCH') {
      resolve(undefined)
      return
    }
    const chunks: Buffer[] = []
    req.on('data', (chunk: Buffer) => chunks.push(chunk))
    req.on('end', () => resolve(chunks.length ? Buffer.concat(chunks).toString() : undefined))
    req.on('error', reject)
  })
}

function parseBody(raw: string | undefined): any {
  if (raw === undefined) return undefined
  try { return JSON.parse(raw) } catch { return raw }
}

const server = createServer(async (req, res) => {
  const method = req.method || 'GET'
  const url = req.url || '/'
  const headers: Record<string, string> = {}
  for (const [key, value] of Object.entries(req.headers)) {
    if (typeof value === 'string') headers[key] = value
    else if (Array.isArray(value)) headers[key] = value.join(', ')
  }
  const event = buildRequestEvent(method, url, parseBody(await readBody(req)), headers)
  const requestData = event.data
  const handled = await handleRequest(center, event, requestData, (status, hdrs, body) => {
    res.writeHead(status, hdrs)
    res.end(body)
  })
  if (handled) return

  const writers = await center.dispatch(event)
  const writer = writers[0] ?? null
  if (!writer) {
    res.writeHead(404, { 'Content-Type': 'text/plain' })
    res.end('Not found')
    return
  }
  const result = await executeWriterAsync(writer, requestData)
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(result.html)
})

const PORT = process.env.PORT || 3210
server.listen(Number(PORT), '127.0.0.1', () => {
  console.log(`stdui demo server running at http://localhost:${PORT}`)
})
