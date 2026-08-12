/**
 * Demo HTTP server for server-reactor-stdui components.
 */

import { createServer } from 'http'
import { createReactorCenter, executeWriterAsync, type WriterNode } from 'server-reactor'
import {
  DataGrid, Form, TextInput, Select, Checkbox, TextArea, Button, Badge, Card,
  Tabs, Accordion, Modal, Wizard, Dropdown, STDUI_CSS, type ColumnDef,
} from 'server-reactor-stdui'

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
  { key: 'id', label: 'ID', width: '60px', sortable: true, align: 'right' },
  { key: 'name', label: 'Name', sortable: true, filterable: true },
  { key: 'email', label: 'Email', sortable: true, filterable: true },
  { key: 'role', label: 'Role', sortable: true, filterable: true, render: roleBadge },
  { key: 'active', label: 'Status', sortable: true, render: statusBadge },
  { key: 'score', label: 'Score', sortable: true, align: 'right' },
]

function DataGridPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>DataGrid Demo</h1>
    <DataGrid columns={COLS} data={USERS} pageSize={5} title="Users" selectable editAction="/api/edit" deleteAction="/api/delete" /></div>
}

function TabsPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Tabs Demo</h1>
    <Tabs items={[
      { label: 'Profile', content: <Card title="User Profile"><p>Profile tab content.</p></Card> },
      { label: 'Settings', content: <Card title="Settings"><Form action="/api/settings"><TextInput name="theme" label="Theme" placeholder="dark" /><Button variant="primary">Save</Button></Form></Card> },
      { label: 'Activity', content: <Card title="Recent Activity"><p>No recent activity.</p></Card> },
    ]} /></div>
}

function AccordionPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Accordion Demo</h1>
    <Accordion items={[
      { title: 'What is server-reactor?', content: <p>A TSX-based server-side rendering framework with React-style hooks.</p>, open: true },
      { title: 'How does useCSS work?', content: <p>It scopes CSS class names to component instances, preventing style collisions.</p> },
      { title: 'Is JavaScript required?', content: <p>No. All components render as server-side HTML. Interactivity uses form submissions and query params.</p> },
    ]} /></div>
}

function ModalPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Modal Demo</h1>
    <Card title="Modal Trigger"><p>Click the link below to open the modal:</p>
      <a href="?page=modal&modal=1" class="stdui-btn stdui-btn-primary" style={{ display: 'inline-flex', marginTop: '.5rem' }}>Open Modal</a></Card></div>
}

function WizardPage(): WriterNode {
  return <div><h1 style={{ marginBottom: '1rem' }}>Wizard Demo</h1>
    <Wizard action="/api/register" steps={[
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
  return <div><h1 style={{ marginBottom: '1rem' }}>Form Demo</h1>
    <Card title="Create User"><Form action="/api/users" method="post">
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
    </Form></Card></div>
}

const NAV = [
  { key: 'datagrid', label: 'DataGrid' }, { key: 'tabs', label: 'Tabs' },
  { key: 'accordion', label: 'Accordion' }, { key: 'modal', label: 'Modal' },
  { key: 'wizard', label: 'Wizard' }, { key: 'dropdown', label: 'Dropdown' },
  { key: 'form', label: 'Form' },
]

function AppPage(): WriterNode {
  const req = (globalThis as any).__currentRequest || { query: {}, path: '/' }
  const page = (req.query?.page as string) || 'datagrid'
  const modalOpen = req.query?.modal === '1'

  let content: WriterNode
  switch (page) {
    case 'tabs': content = <TabsPage />; break
    case 'accordion': content = <AccordionPage />; break
    case 'modal': content = <ModalPage />; break
    case 'wizard': content = <WizardPage />; break
    case 'dropdown': content = <DropdownPage />; break
    case 'form': content = <FormPage />; break
    default: content = <DataGridPage />; break
  }

  return <html><head>
    <meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>stdui Demo</title>
    <style>{STDUI_CSS}</style>
    <style>{`*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;background:#f5f6fa;color:#333;padding:0}.demo-nav{background:#fff;border-bottom:1px solid #e0e0e0;padding:.5rem 1rem;display:flex;gap:.25rem;align-items:center;position:sticky;top:0;z-index:100}.demo-nav-brand{font-weight:700;font-size:1rem;margin-right:1rem;color:#667eea}.demo-nav a{padding:.35rem .65rem;border-radius:4px;font-size:.8rem;text-decoration:none;color:#666;transition:all .15s}.demo-nav a:hover{background:#f0f2f5;color:#333}.demo-nav a.active{background:#667eea;color:#fff}.demo-main{max-width:960px;margin:0 auto;padding:1.5rem 1rem}h1{font-size:1.5rem;font-weight:700;color:#333}`}</style>
  </head><body>
    <nav class="demo-nav">
      <span class="demo-nav-brand">stdui</span>
      {NAV.map(item => <a href={`?page=${item.key}`} class={page === item.key ? 'active' : ''}>{item.label}</a>)}
    </nav>
    <main class="demo-main">{content}</main>
    <Modal title="Demo Modal" open={modalOpen}>
      <p>This is a server-rendered modal dialog!</p>
      <p>No client-side JavaScript required.</p>
      <footer slot="footer"><Button variant="primary">OK</Button></footer>
    </Modal>
  </body></html>
}

// ── HTTP Server ────────────────────────────────────────────────────────────

const center = createReactorCenter('demo')
center.register(['request:http'], AppPage)

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://localhost:${process.env.PORT || 3210}`)
  const query: Record<string, string> = {}
  url.searchParams.forEach((v, k) => { query[k] = v })

  // Stash request for component access
  ;(globalThis as any).__currentRequest = { method: req.method, path: url.pathname, query, headers: req.headers as any, params: {} }

  const writers = await center.dispatch({
    type: 'request:http',
    timestamp: Date.now(),
    source: 'http',
    data: { method: req.method || 'GET', url: req.url || '/', path: url.pathname, query, headers: req.headers as any, params: {} },
  })

  const writer = writers[0] ?? null
  let html = ''
  if (writer) {
    const result = await executeWriterAsync(writer)
    html = result.html
  }

  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(html)
})

const PORT = process.env.PORT || 3210
server.listen(PORT, () => {
  console.log(`stdui demo server running at http://localhost:${PORT}`)
})
