/**
 * Tests for server-reactor-stdui — DataGrid, Form, and UI components.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  createReactorCenter,
  useRequest,
  useState,
  executeWriterAsync,
  type WriterNode,
} from 'server-reactor'
import { useCSSClasses } from 'server-reactor-stdlib'
import {
  DataGrid,
  Form,
  TextInput,
  Select,
  Checkbox,
  TextArea,
  Button,
  Badge,
  Card,
  STDUI_CSS,
  StduiStyle,
  Tabs,
  Accordion,
  Modal,
  Wizard,
  Dropdown,
  type ColumnDef,
} from '../src/index.js'

// ── Helpers ────────────────────────────────────────────────────────────

async function dispatchAndRender(center: any, event: any): Promise<string> {
  const writers = await center.dispatch(event)
  const writer = writers[0] ?? null
  if (!writer) return ''
  const result = await executeWriterAsync(writer)
  return result.html
}

// ── Test Data ──────────────────────────────────────────────────────────

interface User {
  id: number
  name: string
  email: string
  role: string
  active: boolean
  score: number
}

const USERS: User[] = [
  { id: 1, name: 'Alice', email: 'alice@test.com', role: 'admin', active: true, score: 95 },
  { id: 2, name: 'Bob', email: 'bob@test.com', role: 'user', active: true, score: 72 },
  { id: 3, name: 'Charlie', email: 'charlie@test.com', role: 'user', active: false, score: 58 },
  { id: 4, name: 'Diana', email: 'diana@test.com', role: 'editor', active: true, score: 88 },
  { id: 5, name: 'Eve', email: 'eve@test.com', role: 'user', active: true, score: 65 },
  { id: 6, name: 'Frank', email: 'frank@test.com', role: 'admin', active: false, score: 42 },
  { id: 7, name: 'Grace', email: 'grace@test.com', role: 'editor', active: true, score: 91 },
  { id: 8, name: 'Hank', email: 'hank@test.com', role: 'user', active: true, score: 77 },
  { id: 9, name: 'Ivy', email: 'ivy@test.com', role: 'user', active: false, score: 33 },
  { id: 10, name: 'Jack', email: 'jack@test.com', role: 'editor', active: true, score: 84 },
  { id: 11, name: 'Karen', email: 'karen@test.com', role: 'user', active: true, score: 69 },
  { id: 12, name: 'Leo', email: 'leo@test.com', role: 'admin', active: true, score: 97 },
]

const USER_COLUMNS: ColumnDef<User>[] = [
  { key: 'id', label: 'ID', width: '60px', sortable: true, align: 'right' },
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
    render: (value) => <Badge variant={value === 'admin' ? 'danger' : value === 'editor' ? 'info' : 'default'}>{value}</Badge>,
  },
  {
    key: 'active',
    label: 'Status',
    sortable: true,
    editable: true,
    editType: 'checkbox',
    render: (value) => <Badge variant={value ? 'success' : 'warning'}>{value ? 'Active' : 'Inactive'}</Badge>,
  },
  { key: 'score', label: 'Score', sortable: true, align: 'right', editable: true, editType: 'number' },
]

// ── DataGrid Tests ─────────────────────────────────────────────────────

describe('DataGrid', () => {
  it('renders table with all rows when data fits one page', async () => {
    const center = createReactorCenter('test-grid')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 5)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Users')
    expect(html).toContain('Alice')
    expect(html).toContain('Bob')
    expect(html).toContain('stdui-grid-table')
    expect(html).toContain('stdui-grid-th')
  })

  it('renders pagination when data exceeds page size', async () => {
    const center = createReactorCenter('test-pager')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={5}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-grid-pager')
    expect(html).toContain('1–5 of 12')
    expect(html).toContain('Next')
  })

  it('renders page 2 correctly', async () => {
    const center = createReactorCenter('test-page2')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={5}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { page: '2' }, headers: {}, params: {} },
    })

    expect(html).toContain('6–10 of 12')
    expect(html).toContain('Frank')
    expect(html).toContain('Grace')
  })

  it('sorts by column ascending', async () => {
    const center = createReactorCenter('test-sort-asc')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 5)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { sort: 'name', dir: 'asc' }, headers: {}, params: {} },
    })

    // Sorted ascending by name: Alice, Bob, Charlie, Diana, Eve
    const alicePos = html.indexOf('Alice')
    const evePos = html.indexOf('Eve')
    expect(alicePos).toBeLessThan(evePos)
    expect(html).toContain('▲')
  })

  it('sorts by column descending', async () => {
    const center = createReactorCenter('test-sort-desc')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 5)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { sort: 'name', dir: 'desc' }, headers: {}, params: {} },
    })

    const alicePos = html.indexOf('Alice')
    const evePos = html.indexOf('Eve')
    expect(evePos).toBeLessThan(alicePos)
    expect(html).toContain('▼')
  })

  it('sorts by numeric column correctly', async () => {
    const center = createReactorCenter('test-sort-num')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 5)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { sort: 'score', dir: 'asc' }, headers: {}, params: {} },
    })

    // Sorted by score asc: Charlie(58), Bob(72), Diana(88), Alice(95)
    // Eve(65) should come before Alice(95)
    const charliePos = html.indexOf('Charlie')
    const alicePos = html.indexOf('Alice')
    expect(charliePos).toBeLessThan(alicePos)
  })

  it('filters by column value', async () => {
    const center = createReactorCenter('test-filter')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={100}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { filter_name: 'a' }, headers: {}, params: {} },
    })

    // Filter name contains 'a': Alice, Charlie, Diana, Frank, Grace, Karen
    expect(html).toContain('Alice')
    expect(html).toContain('Charlie')
    expect(html).not.toContain('Bob')
    expect(html).not.toContain('Eve')
  })

  it('renders filter form when columns are filterable', async () => {
    const center = createReactorCenter('test-filter-form')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 3)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-grid-filters')
    expect(html).toContain('filter_name')
    expect(html).toContain('filter_email')
  })

  it('renders inline edit forms for editable columns', async () => {
    const center = createReactorCenter('test-edit')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          editAction="/api/users/edit"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-grid-inline-form')
    expect(html).toContain('_key')
    expect(html).toContain('_field')
    expect(html).toContain('_value')
  })

  it('renders select edit for role column', async () => {
    const center = createReactorCenter('test-edit-select')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
          editAction="/api/users/edit"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<select')
    expect(html).toContain('Admin')
    expect(html).toContain('Editor')
    expect(html).toContain('User')
  })

  it('renders delete button when deleteAction is set', async () => {
    const center = createReactorCenter('test-delete')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          deleteAction="/api/users/delete"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-btn-danger')
    expect(html).toContain('/api/users/delete')
  })

  it('renders row selection checkboxes when selectable', async () => {
    const center = createReactorCenter('test-select')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 3)}
          pageSize={10}
          title="Users"
          selectable
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('_select_all')
    expect(html).toContain('_selected')
  })

  it('renders add-row form when addable', async () => {
    const center = createReactorCenter('test-add')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 3)}
          pageSize={10}
          title="Users"
          addable
          editAction="/api/users/edit"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-grid-add-form')
    expect(html).toContain('+ Add Row')
    expect(html).toContain('_action')
    expect(html).toContain('add')
  })

  it('renders empty state when no data', async () => {
    const center = createReactorCenter('test-empty')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={[]}
          pageSize={10}
          title="Users"
          emptyMessage="No users found"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('No users found')
    expect(html).toContain('stdui-grid-empty')
  })

  it('renders Badge for role column via custom render', async () => {
    const center = createReactorCenter('test-badge')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-badge')
    expect(html).toContain('admin')
  })

  it('combines sort + filter + pagination', async () => {
    const center = createReactorCenter('test-combo')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={3}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    // Filter by role containing 'user', sort by name asc, page 2
    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { filter_role: 'user', sort: 'name', dir: 'asc', page: '2' },
        headers: {},
        params: {},
      },
    })

    // Filtered: Bob, Eve, Hank, Ivy, Karen (role contains 'user')
    // Sorted by name: Bob, Eve, Hank, Ivy, Karen
    // Page 2 (3 per page): Hank, Ivy, Karen
    expect(html).toContain('Hank')
    expect(html).toContain('Ivy')
    expect(html).toContain('Karen')
    expect(html).not.toContain('Alice')
    expect(html).not.toContain('Bob')
  })
})

// ── Form Component Tests ───────────────────────────────────────────────

describe('Form components', () => {
  it('Form renders with action and method', async () => {
    const center = createReactorCenter('test-form')

    function FormPage() {
      return (
        <Form action="/api/save" method="post">
          <TextInput name="name" label="Name" />
        </Form>
      )
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('action="/api/save"')
    expect(html).toContain('method="post"')
    expect(html).toContain('stdui-form')
  })

  it('TextInput renders with label, value, error', async () => {
    const center = createReactorCenter('test-textinput')

    function FormPage() {
      return <TextInput name="email" label="Email" value="test@test.com" error="Invalid" />
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Email')
    expect(html).toContain('test@test.com')
    expect(html).toContain('Invalid')
    expect(html).toContain('stdui-input-error')
  })

  it('Select renders with options', async () => {
    const center = createReactorCenter('test-select-comp')

    function FormPage() {
      return (
        <Select
          name="role"
          label="Role"
          value="admin"
          options={[
            { value: 'admin', label: 'Admin' },
            { value: 'user', label: 'User' },
          ]}
        />
      )
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<select')
    expect(html).toContain('Admin')
    expect(html).toContain('User')
  })

  it('Checkbox renders with label', async () => {
    const center = createReactorCenter('test-checkbox-comp')

    function FormPage() {
      return <Checkbox name="active" label="Active" checked />
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('type="checkbox"')
    expect(html).toContain('Active')
  })

  it('TextArea renders with rows', async () => {
    const center = createReactorCenter('test-textarea')

    function FormPage() {
      return <TextArea name="bio" label="Bio" rows={4} value="Hello world" />
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<textarea')
    expect(html).toContain('Hello world')
    expect(html).toContain('rows="4"')
  })

  it('Button renders with variant and size', async () => {
    const center = createReactorCenter('test-button')

    function FormPage() {
      return <Button variant="primary" size="lg">Save</Button>
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-btn-primary')
    expect(html).toContain('stdui-btn-lg')
    expect(html).toContain('Save')
  })
})

// ── Layout Component Tests ─────────────────────────────────────────────

describe('Layout components', () => {
  it('Badge renders with variant', async () => {
    const center = createReactorCenter('test-badge-comp')

    function Page() {
      return <Badge variant="success">Active</Badge>
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-badge-success')
    expect(html).toContain('Active')
  })

  it('Card renders with title and body', async () => {
    const center = createReactorCenter('test-card')

    function Page() {
      return <Card title="Summary">Content here</Card>
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Summary')
    expect(html).toContain('Content here')
    expect(html).toContain('stdui-card')
  })
})

// ── CSS Export Test ─────────────────────────────────────────────────────

describe('STDUI_CSS', () => {
  it('exports non-empty CSS string', () => {
    expect(STDUI_CSS).toBeTruthy()
    expect(STDUI_CSS).toContain('stdui-grid')
    expect(STDUI_CSS).toContain('stdui-btn')
    expect(STDUI_CSS).toContain('stdui-badge')
    expect(STDUI_CSS).toContain('stdui-form')
    expect(STDUI_CSS).toContain('stdui-card')
  })
})

// ── Complex Webform Interaction Test ───────────────────────────────────

describe('Complex webform: DataGrid + Form interaction', () => {
  it('renders a complete CRUD DataGrid page', async () => {
    const center = createReactorCenter('test-crud')

    function CrudPage() {
      const [users, setUsers] = useState<User[]>(USERS)

      return (
        <div>
          <h1>User Management</h1>
          <DataGrid
            columns={USER_COLUMNS}
            data={users}
            pageSize={5}
            title="Users"
            selectable
            addable
            editAction="/api/users/edit"
            deleteAction="/api/users/delete"
          />
        </div>
      )
    }

    center.register(['request:http'], CrudPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/users', query: {}, headers: {}, params: {} },
    })

    // Title
    expect(html).toContain('User Management')
    expect(html).toContain('Users')

    // Table structure
    expect(html).toContain('stdui-grid-table')
    expect(html).toContain('stdui-grid-th')

    // Sortable headers
    expect(html).toContain('stdui-grid-sort')

    // Filter form
    expect(html).toContain('stdui-grid-filters')

    // Selectable rows
    expect(html).toContain('_select_all')
    expect(html).toContain('_selected')

    // Inline editing
    expect(html).toContain('stdui-grid-inline-form')

    // Add row form
    expect(html).toContain('stdui-grid-add-form')
    expect(html).toContain('+ Add Row')

    // Delete buttons
    expect(html).toContain('stdui-btn-danger')

    // Pagination
    expect(html).toContain('stdui-grid-pager')

    // Inline edit forms replace Badge rendering for editable columns
    expect(html).toContain('_field')
  })

  it('renders a full form page with mixed inputs', async () => {
    const center = createReactorCenter('test-full-form')

    function FormPage() {
      return (
        <Card title="Create User">
          <Form action="/api/users" method="post">
            <TextInput name="name" label="Full Name" required placeholder="Enter name" />
            <TextInput name="email" label="Email" type="email" required placeholder="user@example.com" />
            <Select
              name="role"
              label="Role"
              placeholder="Select role..."
              options={[
                { value: 'admin', label: 'Admin' },
                { value: 'editor', label: 'Editor' },
                { value: 'user', label: 'User' },
              ]}
            />
            <Checkbox name="active" label="Active" checked />
            <TextArea name="notes" label="Notes" placeholder="Optional notes..." rows={3} />
            <div style={{ display: 'flex', gap: '.5rem' }}>
              <Button variant="primary">Create User</Button>
              <Button variant="ghost" type="reset">Cancel</Button>
            </div>
          </Form>
        </Card>
      )
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Create User')
    expect(html).toContain('Full Name')
    expect(html).toContain('Email')
    expect(html).toContain('Role')
    expect(html).toContain('Active')
    expect(html).toContain('Notes')
    expect(html).toContain('stdui-btn-primary')
    expect(html).toContain('stdui-btn-ghost')
    expect(html).toContain('stdui-card')
  })
})

// ── Tabs Tests ──────────────────────────────────────────────────────────

describe('Tabs', () => {
  it('renders tab bar and first tab content by default', async () => {
    const center = createReactorCenter('test-tabs-default')

    function Page() {
      return <Tabs items={[
        { label: 'Profile', content: <span>Profile content</span> },
        { label: 'Settings', content: <span>Settings content</span> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Profile')
    expect(html).toContain('Settings')
    expect(html).toContain('Profile content')
    expect(html).not.toContain('Settings content')
    expect(html).toContain('tabs-tab-active')
  })

  it('renders second tab active via query param', async () => {
    const center = createReactorCenter('test-tabs-param')

    function Page() {
      return <Tabs items={[
        { label: 'Profile', content: <span>Profile content</span> },
        { label: 'Settings', content: <span>Settings content</span> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { tab: '1' }, headers: {}, params: {} },
    })

    expect(html).toContain('Settings content')
    expect(html).not.toContain('Profile content')
  })

  it('uses custom query param name', async () => {
    const center = createReactorCenter('test-tabs-custom-param')

    function Page() {
      return <Tabs queryParam="section" items={[
        { label: 'A', content: <span>Section A</span> },
        { label: 'B', content: <span>Section B</span> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { section: '1' }, headers: {}, params: {} },
    })

    expect(html).toContain('Section B')
  })

  it('clamps out-of-range tab index', async () => {
    const center = createReactorCenter('test-tabs-clamp')

    function Page() {
      return <Tabs items={[
        { label: 'A', content: <span>Only tab</span> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { tab: '99' }, headers: {}, params: {} },
    })

    expect(html).toContain('Only tab')
  })

  it('renders scoped CSS with style tag', async () => {
    const center = createReactorCenter('test-tabs-css')

    function Page() {
      return <Tabs items={[
        { label: 'A', content: <span>A</span> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<style>')
    expect(html).toContain('tabs-bar')
  })
})

// ── Accordion Tests ─────────────────────────────────────────────────────

describe('Accordion', () => {
  it('renders all items with titles', async () => {
    const center = createReactorCenter('test-acc-render')

    function Page() {
      return <Accordion items={[
        { title: 'Section 1', content: <p>Content 1</p> },
        { title: 'Section 2', content: <p>Content 2</p> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Section 1')
    expect(html).toContain('Section 2')
    expect(html).toContain('accordion-item')
  })

  it('shows content for item with open=true by default', async () => {
    const center = createReactorCenter('test-acc-open')

    function Page() {
      return <Accordion items={[
        { title: 'Section 1', content: <p>Content 1</p> },
        { title: 'Section 2', content: <p>Content 2</p>, open: true },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Content 2')
    expect(html).toContain('accordion-body-closed')
  })

  it('opens item via query param', async () => {
    const center = createReactorCenter('test-acc-param')

    function Page() {
      return <Accordion items={[
        { title: 'Section 1', content: <p>Content 1</p> },
        { title: 'Section 2', content: <p>Content 2</p> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { acc_0: '1' }, headers: {}, params: {} },
    })

    expect(html).toContain('Content 1')
  })

  it('toggle URL preserves other open states in multi mode', async () => {
    const center = createReactorCenter('test-acc-multi')

    function Page() {
      return <Accordion multiple items={[
        { title: 'A', content: <p>CA</p> },
        { title: 'B', content: <p>CB</p> },
        { title: 'C', content: <p>CC</p> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { acc_0: '1', acc_2: '1' }, headers: {}, params: {} },
    })

    expect(html).toContain('CA')
    expect(html).toContain('CC')
  })
})

// ── Modal Tests ─────────────────────────────────────────────────────────

describe('Modal', () => {
  it('renders nothing visible when open=false', async () => {
    const center = createReactorCenter('test-modal-closed')

    function Page() {
      return <Modal title="Test" open={false}>Hidden content</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('modal-overlay-closed')
    expect(html).not.toContain('Hidden content')
  })

  it('renders modal overlay when open=true', async () => {
    const center = createReactorCenter('test-modal-open')

    function Page() {
      return <Modal title="Confirm" open={true}>Are you sure?</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('modal-overlay')
    expect(html).toContain('Confirm')
    expect(html).toContain('Are you sure?')
    expect(html).toContain('modal-close')
  })

  it('wraps in form when action is provided', async () => {
    const center = createReactorCenter('test-modal-form')

    function Page() {
      return <Modal title="Delete" action="/api/delete" open={true}>Confirm delete?</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('action="/api/delete"')
    expect(html).toContain('method="post"')
  })

  it('renders footer when provided', async () => {
    const center = createReactorCenter('test-modal-footer')

    function Page() {
      return <Modal title="Test" open={true} footer={<Button variant="primary">OK</Button>}>Body</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('modal-footer')
    expect(html).toContain('OK')
  })
})

// ── Wizard Tests ────────────────────────────────────────────────────────

describe('Wizard', () => {
  const STEPS = [
    { title: 'Account', content: <TextInput name="email" label="Email" /> },
    { title: 'Profile', content: <TextInput name="name" label="Name" /> },
    { title: 'Confirm', content: <span>Review and submit</span> },
  ]

  it('renders first step by default', async () => {
    const center = createReactorCenter('test-wizard-default')

    function Page() {
      return <Wizard action="/api/register" steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Account')
    expect(html).toContain('Email')
    expect(html).toContain('Next')
    expect(html).not.toContain('Submit')
    expect(html).not.toContain('Back')
  })

  it('renders second step via query param', async () => {
    const center = createReactorCenter('test-wizard-step2')

    function Page() {
      return <Wizard action="/api/register" steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { step: '1' }, headers: {}, params: {} },
    })

    expect(html).toContain('Profile')
    expect(html).toContain('Name')
    expect(html).toContain('Back')
    expect(html).toContain('Next')
  })

  it('renders last step with Submit button', async () => {
    const center = createReactorCenter('test-wizard-last')

    function Page() {
      return <Wizard action="/api/register" steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { step: '2' }, headers: {}, params: {} },
    })

    expect(html).toContain('Confirm')
    expect(html).toContain('Review and submit')
    expect(html).toContain('Submit')
    expect(html).toContain('Back')
  })

  it('renders step indicators with done marks', async () => {
    const center = createReactorCenter('test-wizard-indicators')

    function Page() {
      return <Wizard action="/api/register" steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { step: '2' }, headers: {}, params: {} },
    })

    expect(html).toContain('✓')
    expect(html).toContain('wizard-step-num-done')
    expect(html).toContain('wizard-step-num-active')
  })

  it('wraps in form with hidden step field', async () => {
    const center = createReactorCenter('test-wizard-form')

    function Page() {
      return <Wizard action="/api/register" steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('action="/api/register"')
    expect(html).toContain('_wizard_step')
    expect(html).toContain('value="0"')
  })
})

// ── Dropdown Tests ──────────────────────────────────────────────────────

describe('Dropdown', () => {
  const OPTIONS = [
    { value: 'tech', label: 'Technology' },
    { value: 'biz', label: 'Business' },
    { value: 'sci', label: 'Science' },
  ]

  it('renders select with options', async () => {
    const center = createReactorCenter('test-dropdown-render')

    function Page() {
      return <Dropdown name="category" options={OPTIONS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<select')
    expect(html).toContain('Technology')
    expect(html).toContain('Business')
    expect(html).toContain('Science')
  })

  it('renders with label and placeholder', async () => {
    const center = createReactorCenter('test-dropdown-label')

    function Page() {
      return <Dropdown name="cat" label="Category" placeholder="Choose..." options={OPTIONS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Category')
    expect(html).toContain('Choose...')
  })

  it('renders error state', async () => {
    const center = createReactorCenter('test-dropdown-error')

    function Page() {
      return <Dropdown name="cat" options={OPTIONS} error="Required field" />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('Required field')
    expect(html).toContain('dropdown-error')
  })

  it('wraps in form when action is provided', async () => {
    const center = createReactorCenter('test-dropdown-action')

    function Page() {
      return <Dropdown name="cat" options={OPTIONS} action="/api/filter" />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('action="/api/filter"')
    expect(html).toContain('dropdown-form')
  })

  it('renders selected option', async () => {
    const center = createReactorCenter('test-dropdown-selected')

    function Page() {
      return <Dropdown name="cat" options={OPTIONS} value="biz" />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('selected')
  })
})

// ── StduiStyle Tests ────────────────────────────────────────────────────

describe('StduiStyle', () => {
  it('renders global CSS via useCSS', async () => {
    const center = createReactorCenter('test-stduistyle')

    function Page() {
      return <div><StduiStyle /><span class="stdui-btn">Test</span></div>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<style>')
    expect(html).toContain('.stdui-btn')
    expect(html).toContain('Test')
  })

  it('produces unscoped class names (global mode)', async () => {
    const center = createReactorCenter('test-stduistyle-global')

    function Page() {
      return <div><StduiStyle /></div>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    // Global mode: class names should NOT be prefixed with scope ID
    expect(html).toContain('.stdui-grid')
    expect(html).toContain('.stdui-btn')
    expect(html).not.toContain('.c0-stdui-grid')
  })

  it('provideMapping makes class names available via useCSSClasses', async () => {
    let capturedClasses: Record<string, string> | undefined

    function Child() {
      capturedClasses = useCSSClasses()
      return <span>child</span>
    }

    function Page() {
      return (
        <StduiStyle provideMapping>
          <Child />
        </StduiStyle>
      )
    }

    const center = createReactorCenter('test-stduistyle-mapping')
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(capturedClasses).toBeDefined()
    expect(capturedClasses!['stdui-btn']).toBe('stdui-btn')
    expect(capturedClasses!['stdui-grid']).toBe('stdui-grid')
  })
})
