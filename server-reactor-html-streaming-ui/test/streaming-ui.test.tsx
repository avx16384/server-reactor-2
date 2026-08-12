/** @jsxImportSource server-reactor */
/**
 * Tests for server-reactor-html-streaming-ui — DataGrid, Modal, and patch animation helpers.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  createReactorCenter,
  useRequest,
  useQueryValue,
  useState,
  executeWriterAsync,
  getSidecarRegistry,
  type WriterNode,
} from 'server-reactor'
import { getClientFnScriptHtml } from 'server-reactor-light-client'
import { Partial, useCSSClasses } from 'server-reactor-stdlib'
import {
  DataGrid,
  Table,
  useDefaultTreePatchMerge,
  useDefaultTreePatchMergeModel,
  usePatchMoveMerge,
  usePatchMoveMergeModel,
  Modal,
  createDataGridMouseTool,
  emitDataGridWire,
  useQueryDataGridModel,
  type ColumnDef,
  type DataGridWireEvent,
  type DataGridModel,
} from 'server-reactor-html-streaming-ui'
import {
  Badge,
  Button,
  Card,
  Checkbox,
  Form,
  Select,
  TextArea,
  TextInput,
} from 'server-reactor-html-stdui'

// ── Helpers ────────────────────────────────────────────────────────────

async function dispatchAndRender(center: any, event: any): Promise<string> {
  const writers = await center.dispatch(event)
  const writer = writers[0] ?? null
  if (!writer) return ''
  // Pass request data so DynamicWriter can access query params when resolving child components
  const req = event.type === 'request:http' || event.type === 'request:ws' ? event.data : undefined
  const result = await executeWriterAsync(writer, req)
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

  it('does not register edit/add client functions for read-only grids', async () => {
    const center = createReactorCenter('test-grid-readonly-sidecar')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          pageSizeOptions={[2, 10]}
          title="Users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    const sidecar = getClientFnScriptHtml('test-grid-readonly-sidecar') || ''
    expect(sidecar).not.toContain('stduiEditCell')
    expect(sidecar).not.toContain('stduiAddRow')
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
          onEdit={(key, field, value) => {}}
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

    expect(html).toContain('stdui-grid-inline-edit')
    expect(html).toContain('data-row-key')
    expect(html).toContain('data-field')
    const script = getClientFnScriptHtml('test-edit')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''
    expect(scriptHtml).toContain('__rc')
    expect(scriptHtml).toContain('/stdui/grid/Users')
    expect(scriptHtml).not.toContain('__server.stduiEditCell')
    expect(scriptHtml).not.toContain('location.reload')
    expect(scriptHtml).not.toContain('fetch(')
  })

  it('uses dataType and editorMapping for custom inline editors', async () => {
    const center = createReactorCenter('test-edit-mapping')

    function GridPage() {
      return (
        <DataGrid
          columns={[
            { key: 'score', label: 'Score', editable: true, dataType: 'number' },
            { key: 'name', label: 'Name', editable: true, dataType: 'string' },
          ]}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
          editorMapping={{
            string: ({ id, value }) => <textarea id={id} class="custom-string-editor">{String(value ?? '')}</textarea>,
          }}
          onEdit={(key, field, value) => {}}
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

    expect(html).toContain('type="number"')
    expect(html).toContain('data-editor-type="number"')
    expect(html).toContain('custom-string-editor')
    expect(html).toContain('data-editor-type="string"')
  })

  it('Table entry uses DataGrid table preset and keeps fixed columns', async () => {
    const center = createReactorCenter('test-table-entry')

    function TablePage() {
      return (
        <Table
          columns={[{ ...USER_COLUMNS[0], fixed: 'left' }, USER_COLUMNS[1]]}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
          rowNumbers
          fixedLeftColumns={1}
        />
      )
    }

    center.register(['request:http'], TablePage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/table', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-grid-preset-table')
    expect(html).toContain('stdui-grid-fixed-left')
    expect(html).toContain('left: 46px')
  })

  it('keeps multi-column sticky offsets stable when columns omit explicit widths', async () => {
    const center = createReactorCenter('test-grid-default-fixed-width')

    function GridPage() {
      return (
        <DataGrid
          columns={[USER_COLUMNS[1], USER_COLUMNS[2], USER_COLUMNS[3]]}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
          fixedLeftColumns={2}
          fixedRightColumns={1}
          defaultColumnWidth="7rem"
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

    expect(html).toContain('min-width: 7rem')
    expect(html).toContain('left: 7rem')
    expect(html).toContain('right: 0')
  })

  it('can render without a DataGrid island when explicitly disabled', async () => {
    const center = createReactorCenter('test-grid-island-disabled')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 1)}
          pageSize={10}
          title="Users"
          island={false}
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

    expect(html).toContain('stdui-grid-table')
    expect(html).not.toContain('data-partial="/stdui/grid/Users"')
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
          onEdit={(key, field, value) => {}}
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
          onDelete={(key) => {}}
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
    // Delete now uses sidecar __rc() handler, not form action URL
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
    expect(html).toContain('data-query-patch="{&quot;selected&quot;:&quot;1&quot;}"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('href=')
  })

  it('stores selected rows in query state and shows selection actions', async () => {
    const center = createReactorCenter('test-select-query')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 3)}
          pageSize={10}
          title="Users"
          queryKey="users"
          selectable
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: { users_selected: '1,3' }, headers: {}, params: {} },
    })

    expect(html).toContain('2 rows selected')
    expect(html).toContain('Clear selection')
    expect(html).toContain('checked')
    expect(html).toContain('users_selected')
  })

  it('supports bit-flag row, column, and cell selection modes', async () => {
    const center = createReactorCenter('test-select-bits')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          queryKey="users"
          selectionMode={1 | 2 | 4}
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_selected: '1', users_selectedCols: 'name', users_selectedCells: '1%3Aemail' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('1 rows selected')
    expect(html).toContain('1 columns selected')
    expect(html).toContain('1 cells selected')
    expect(html).toContain('stdui-grid-preset-excel')
    expect(html).toContain('stdui-grid-mouse-cell-select')
    expect(html).toContain('stdui-grid-mouse-active')
    expect(html).toContain('stdui-grid-mouse-tool-active')
    expect(html).toContain('--stdui-grid-mouse-cursor: crosshair')
    expect(html).toContain('stdui-grid-selected-column')
    expect(html).toContain('stdui-grid-selected-cell')
    expect(html).toContain('&quot;users_selected&quot;:null')
    expect(html).toContain('&quot;users_selectedCols&quot;:null')
    expect(html).toContain('&quot;users_selectedCells&quot;:null')
    expect(html).not.toContain('href="?users_')
    expect(html).not.toContain('method="get"')
  })

  it('keeps table preset in normal mouse mode instead of Excel selection mode', async () => {
    const center = createReactorCenter('test-table-mouse-mode')

    function GridPage() {
      return (
        <Table
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          selectionMode={1 | 2 | 4}
          activeCell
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

    expect(html).toContain('stdui-grid-preset-table')
    expect(html).toContain('stdui-grid-mouse-normal')
    expect(html).toContain('--stdui-grid-mouse-cursor: default')
  })

  it('lets an external model wire observe grid events and share the mouse tool host', async () => {
    const center = createReactorCenter('test-grid-wire-model')
    const events: DataGridWireEvent[] = []
    const toolEvents: DataGridWireEvent[] = []
    const store: Record<string, any> = {}
    const mouseTool = createDataGridMouseTool({
      preset: 'excel',
      rowSelectionEnabled: true,
      columnSelectionEnabled: true,
      cellSelectionEnabled: true,
    })
    const model: DataGridModel = {
      query: store,
      mouseTool: {
        active: mouseTool.active,
        deactive: mouseTool.deactive,
        onEvent: event => toolEvents.push(event),
      },
      wire: {
        emit: event => events.push(event),
      },
      paramName: name => `wire_${name}`,
      patch: values => {
        emitDataGridWire(model, { kind: 'patch:before', gridId: 'manual', patch: values })
        for (const [key, value] of Object.entries(values)) {
          if (value === null || value === undefined || value === '') delete store[key]
          else store[key] = String(value)
        }
        emitDataGridWire(model, { kind: 'patch:after', gridId: 'manual', patch: values })
      },
      parseEncodedList: value => typeof value === 'string' && value
        ? value.split(',').map(item => decodeURIComponent(item)).filter(Boolean)
        : [],
      parseColumnList(value, allowedKeys) {
        return this.parseEncodedList(value).filter(key => allowedKeys.has(key))
      },
      serializeEncodedList: keys => keys.length ? keys.map(key => encodeURIComponent(key)).join(',') : null,
      serializeColumnList: (keys, totalColumnCount) => keys.length && keys.length < totalColumnCount
        ? keys.map(key => encodeURIComponent(key)).join(',')
        : null,
    }

    function GridPage() {
      return (
        <DataGrid
          model={model}
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          toolbar
          selectionMode={1 | 2 | 4}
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

    expect(html).toContain('stdui-grid-tool-ribbon')
    expect(html).toContain('Select cells')
    expect(html).toContain('stdui-grid-mouse-cell-select')
    emitDataGridWire(model, { kind: 'tool:active', gridId: 'manual', mouseTool: model.mouseTool?.active() })
    expect(events.at(-1)?.kind).toBe('tool:active')
    expect(toolEvents.at(-1)?.kind).toBe('tool:active')
  })

  it('creates a query DataGrid model with shared wire and mouse tool options', async () => {
    const center = createReactorCenter('test-grid-query-model-options')
    const events: DataGridWireEvent[] = []
    const toolEvents: DataGridWireEvent[] = []
    const mouseTool = createDataGridMouseTool({
      preset: 'excel',
      rowSelectionEnabled: true,
      columnSelectionEnabled: true,
      cellSelectionEnabled: true,
    })

    function GridPage() {
      const model = useQueryDataGridModel({
        queryKey: 'orders',
        wire: { emit: event => events.push(event) },
        mouseTool: {
          active: mouseTool.active,
          deactive: mouseTool.deactive,
          onEvent: event => toolEvents.push(event),
        },
      })
      return (
        <DataGrid
          model={model}
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          toolbar
          selectionMode={1 | 2 | 4}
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

    expect(html).toContain('stdui-grid-tool-ribbon')
    expect(html).toContain('orders_tool')
    expect(html).toContain('stdui-grid-mouse-cell-select')

    const registry = getSidecarRegistry('test-grid-query-model-options')
    await registry.execute('h_0', { patch: { orders_tool: 'normal' } })
    expect(events.map(event => event.kind)).toContain('patch:before')
    expect(events.map(event => event.kind)).toContain('patch:after')
    expect(toolEvents.map(event => event.kind)).toContain('patch:before')
    expect(toolEvents.map(event => event.kind)).toContain('patch:after')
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
          onAdd={(row) => {}}
          onEdit={(key, field, value) => {}}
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
    const script = getClientFnScriptHtml('test-add')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''
    expect(scriptHtml).toContain('__rc')
    expect(scriptHtml).toContain('/stdui/grid/Users')
    expect(scriptHtml).not.toContain('__server.stduiAddRow')
    expect(scriptHtml).not.toContain('location.reload')
    expect(scriptHtml).not.toContain('fetch(')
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

  it('renders advanced table features: sticky header, fixed columns, fixed rows, density and scroll area', async () => {
    const center = createReactorCenter('test-grid-advanced-table')

    function GridPage() {
      return (
        <DataGrid
          columns={[
            { ...USER_COLUMNS[0], fixed: 'left', nowrap: true, summary: 'count' },
            { ...USER_COLUMNS[1], minWidth: '180px', wrap: true },
            { ...USER_COLUMNS[2], width: '240px', summary: rows => `${rows.length} emails` },
          ]}
          data={USERS.slice(0, 2)}
          pageSize={10}
          pageSizeOptions={[2, 10]}
          title="Users"
          density="compact"
          densityOptions={['compact', 'normal', 'comfortable']}
          bordered
          striped
          selectable
          rowNumbers
          columnLetters
          toolbar
          quickFilter
          columnChooser
          summaryRow
          activeCell
          expandableRows
          stickyHeader
          tableLayout="fixed"
          maxHeight="320px"
          fixedTopRows={1}
          fixedBottomRows={1}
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

    expect(html).toContain('stdui-grid-density-compact')
    expect(html).toContain('stdui-grid-bordered')
    expect(html).toContain('stdui-grid-striped')
    expect(html).toContain('stdui-grid-sticky-header')
    expect(html).toContain('stdui-grid-fixed-left')
    expect(html).toContain('stdui-grid-rownum')
    expect(html).toContain('stdui-grid-col-letter')
    expect(html).toContain('stdui-grid-toolbar')
    expect(html).toContain('stdui-grid-quick-filter')
    expect(html).toContain('stdui-grid-column-options')
    expect(html).toContain('stdui-grid-summary-row')
    expect(html).toContain('stdui-grid-summary-cell')
    expect(html).toContain('stdui-grid-cell-trigger')
    expect(html).toMatch(/<td class="[^"]*stdui-grid-cell-trigger/)
    expect(html).not.toContain('<button type="button" class="stdui-grid-cell-trigger"')
    expect(html).toContain('data-sidecar-args')
    const cellHandlerIds = Array.from(html.matchAll(/__rc\(&#39;(h_\d+)&#39;,\(function\(e\)\{try\{return JSON\.parse/g), match => match[1])
    expect(new Set(cellHandlerIds).size).toBe(1)
    expect(html).toContain('stdui-grid-expander')
    expect(html).toContain('2 emails')
    expect(html).toContain('3</b> / 3 cols')
    expect(html).toContain('sort <b>none</b>')
    expect(html).toContain('10</b> / page')
    expect(html).toContain('&quot;size&quot;:2')
    expect(html).toContain('stdui-grid-density-options')
    expect(html).toContain('&quot;density&quot;:&quot;normal&quot;')
    expect(html).toContain('&quot;cols&quot;:&quot;id,email&quot;')
    expect(html).toContain('>A<')
    expect(html).toContain('>1<')
    expect(html).toContain('left: calc(34px + 34px + 46px)')
    expect(html).toContain('max-height: 320px')
    expect(html).toContain('table-layout: fixed')
    expect(html).toContain('min-width: 180px')
    expect(html).toContain('stdui-grid-row-fixed-top')
    expect(html).toContain('stdui-grid-row-fixed-bottom')
  })

  it('renders small default cells, merged cells, row heights, and column width overrides', async () => {
    const center = createReactorCenter('test-grid-cell-sizing-merge')

    function GridPage() {
      return (
        <DataGrid
          columns={[
            { key: 'id', label: 'ID' },
            { key: 'name', label: 'Name' },
            { key: 'email', label: 'Email' },
          ]}
          data={USERS.slice(0, 3)}
          rowKey="id"
          pageSize={10}
          rowNumbers
          columnLetters
          bordered
          tableLayout="fixed"
          columnWidths={{ name: '112px' }}
          rowHeights={{ '1': '34px' }}
          cellMerges={[
            { rowKey: 1, columnKey: 'name', colSpan: 2, render: (_value, row) => <strong>{row.name} merged</strong> },
            { rowKey: 2, columnKey: 'id', rowSpan: 2, className: 'row-merge' },
          ]}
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

    expect(html).toContain('--stdui-grid-row-height: 1.7rem')
    expect(html).toContain('--stdui-grid-header-height: 1.9rem')
    expect(html).toContain('min-width: 7rem')
    expect(html).toContain('width: 112px')
    expect(html).toContain('height: 34px')
    expect(html).toContain('stdui-grid-merged-cell')
    expect(html).toContain('colspan="2"')
    expect(html).toContain('rowspan="2"')
    expect(html).toContain('row-merge')
    expect(html).toContain('merged</strong>')
  })

  it('hides columns from query-backed column chooser without href navigation', async () => {
    const center = createReactorCenter('test-grid-columns')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          queryKey="users"
          toolbar
          columnChooser
          hideableColumns={['email', 'score']}
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_cols: 'id,name,role,active' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('stdui-grid-column-options')
    expect(html).toContain('4</b> / 6 cols')
    expect(html).toContain('stdui-grid-column-hidden')
    expect(html).not.toContain('alice@test.com')
    expect(html).not.toContain('<th class="stdui-grid-th "><button type="button" class="stdui-grid-sort" data-query-patch="{&quot;users_sort&quot;:&quot;score&quot;')
    expect(html).toContain('&quot;users_cols&quot;:&quot;id,name,email,role,active&quot;')
    expect(html).not.toContain('href="?users_')
    expect(html).not.toContain('method="get"')
  })

  it('renders built-in DataGrid summaries from the filtered row set', async () => {
    const center = createReactorCenter('test-grid-summary')

    function GridPage() {
      return (
        <DataGrid
          columns={[
            { key: 'role', label: 'Role', filterable: true, summary: rows => `${rows.length} rows` },
            { key: 'score', label: 'Score', align: 'right', summary: 'avg' },
          ]}
          data={USERS}
          pageSize={5}
          title="Users"
          summaryRow
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { filter_role: 'admin' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('stdui-grid-summary-row')
    expect(html).toContain('3 rows')
    expect(html).toContain('78')
  })

  it('tracks active cell in query state without links or forms', async () => {
    const center = createReactorCenter('test-grid-active-cell')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          queryKey="users"
          toolbar
          activeCell
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_activeCell: '1:name' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('stdui-grid-active-row')
    expect(html).toContain('stdui-grid-active-cell')
    expect(html).toContain('cell <b>name:1</b>')
    expect(html).toContain('&quot;users_activeCell&quot;:&quot;1:email&quot;')
    expect(html).not.toContain('href="?users_')
    expect(html).not.toContain('method="get"')
  })

  it('renders through a custom DataGrid model interface without binding the view to query storage', async () => {
    const center = createReactorCenter('test-grid-custom-model')
    const store: Record<string, any> = {
      store_sort: 'name',
      store_dir: 'desc',
      store_q: 'alice',
    }
    const patches: Record<string, string | number | null>[] = []
    const model: DataGridModel = {
      query: store,
      paramName: name => `store_${name}`,
      patch: values => {
        patches.push(values)
        for (const [key, value] of Object.entries(values)) {
          if (value === null || value === undefined || value === '') delete store[key]
          else store[key] = String(value)
        }
      },
      parseEncodedList: value => typeof value === 'string' && value
        ? value.split(',').map(item => decodeURIComponent(item)).filter(Boolean)
        : [],
      parseColumnList(value, allowedKeys) {
        return this.parseEncodedList(value).filter(key => allowedKeys.has(key))
      },
      serializeEncodedList: keys => keys.length ? keys.map(key => encodeURIComponent(key)).join(',') : null,
      serializeColumnList: (keys, totalColumnCount) => keys.length && keys.length < totalColumnCount
        ? keys.map(key => encodeURIComponent(key)).join(',')
        : null,
    }

    function GridPage() {
      return (
        <DataGrid
          model={model}
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={10}
          title="Users"
          toolbar
          quickFilter
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: {},
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('search <b>alice</b>')
    expect(html).toContain('Alice')
    expect(html).not.toContain('Bob')
    expect(html).toContain('sort <b>Name desc</b>')
    expect(html).toContain('&quot;store_sort&quot;:&quot;name&quot;')
    expect(html).toContain('&quot;store_q&quot;:null')
    expect(html).toContain('data-sidecar-args')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('<form')
    expect(patches).toEqual([])
  })

  it('filters rows with query-backed DataGrid quick filter', async () => {
    const center = createReactorCenter('test-grid-quick-filter')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={10}
          title="Users"
          queryKey="users"
          toolbar
          quickFilter
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_q: 'alice' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('stdui-grid-quick-filter')
    expect(html).toContain('search <b>alice</b>')
    expect(html).toContain('Alice')
    expect(html).not.toContain('Bob')
    expect(html).toContain('&quot;users_q&quot;:null')
    expect(html).toContain('oninput="__rc')
    expect(html).not.toContain('href="?users_')
    expect(html).not.toContain('method="get"')
  })

  it('renders query-backed expandable rows without links or forms', async () => {
    const center = createReactorCenter('test-grid-expandable')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS.slice(0, 2)}
          pageSize={10}
          title="Users"
          queryKey="users"
          toolbar
          expandableRows
          renderExpandedRow={row => <div class="user-detail">{row.email}</div>}
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_expanded: '1' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('stdui-grid-expander')
    expect(html).toContain('stdui-grid-expanded-row')
    expect(html).toContain('user-detail')
    expect(html).toContain('alice@test.com')
    expect(html).toContain('1</b> expanded')
    expect(html).toContain('&quot;users_expanded&quot;:&quot;1,2&quot;')
    expect(html).not.toContain('href="?users_')
    expect(html).not.toContain('method="get"')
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

  it('namespaces query params when queryKey is provided', async () => {
    const center = createReactorCenter('test-query-key')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={3}
          title="Users"
          queryKey="users"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { users_filter_role: 'user', users_sort: 'name', users_dir: 'asc', users_page: '2' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('users_filter_role')
    expect(html).toContain('users_sort')
    expect(html).toContain('users_page')
    expect(html).toContain('Hank')
    expect(html).not.toContain('Alice')
  })

  it('renders grid query controls through island sidecar events, not links or forms', async () => {
    const center = createReactorCenter('test-query-preserve')

    function GridPage() {
      return (
        <DataGrid
          columns={USER_COLUMNS}
          data={USERS}
          pageSize={5}
          title="Users"
          queryKey="grid"
        />
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: {
        method: 'GET',
        path: '/grid',
        query: { tab: 'implementation', grid_filter_name: 'a', grid_sort: 'name', grid_dir: 'asc' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('data-partial="/stdui/grid/grid"')
    expect(html).toContain('class="stdui-grid-filters"')
    expect(html).toContain('data-query-patch')
    expect(html).toContain('grid_sort')
    expect(html).toContain('grid_dir')
    expect(html).toContain('grid_page')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<form')
    expect(html).not.toContain('method="get"')
    expect(html).not.toContain('href="?tab=implementation')
    const sidecarScript = getClientFnScriptHtml('test-query-preserve')
    const sidecarScriptHtml = sidecarScript ? (await executeWriterAsync(sidecarScript)).html : ''
    expect(sidecarScriptHtml).not.toContain('function cf_')
  })

  it('keeps grid sidecar handlers scoped to the grid partial inside a parent partial', async () => {
    const center = createReactorCenter('test-grid-nested-partial-scope')

    function GridPage() {
      return (
        <Partial path="/parent/content">
          <DataGrid
            columns={USER_COLUMNS}
            data={USERS}
            pageSize={5}
            title="Users"
            queryKey="grid"
            islandPath="/grid/inner"
          />
        </Partial>
      )
    }

    center.register(['request:http'], GridPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/grid', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/parent/content"')
    expect(html).toContain('data-partial="/grid/inner"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).toContain("&#39;/grid/inner&#39;")
    expect(html).not.toContain("&#39;/parent/content&#39;)&quot;&gt;Name")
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
            onEdit={(key, field, value) => {}}
            onDelete={(key) => {}}
            onAdd={(row) => {}}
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
    expect(html).toContain('stdui-grid-inline-edit')

    // Add row form
    expect(html).toContain('stdui-grid-add-form')
    expect(html).toContain('+ Add Row')

    // Delete buttons
    expect(html).toContain('stdui-btn-danger')

    // Pagination
    expect(html).toContain('stdui-grid-pager')

    // Inline edit uses data-* attrs for sidecar mechanism
    expect(html).toContain('data-field')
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

describe('Patch animation helpers', () => {
  it('provides a generic keyed move merge function for Partial patch islands', async () => {
    const center = createReactorCenter('test-patch-move-merge')

    function Page() {
      const merge = usePatchMoveMerge()
      return (
        <Partial path="/demo/move-list" patch onmerge={merge}>
          <ul>
            <li data-move-id="a">A</li>
            <li data-move-id="b">B</li>
          </ul>
        </Partial>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('test-patch-move-merge')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('data-partial="/demo/move-list"')
    expect(html).toContain('data-move-id="a"')
    expect(scriptHtml).toContain('function cf_')
    expect(scriptHtml).toContain('data-move-id')
    expect(scriptHtml).toContain('getBoundingClientRect')
  })

  it('exposes a model for patch move merge wiring', async () => {
    const center = createReactorCenter('test-patch-move-merge-model')

    function Page() {
      const model = usePatchMoveMergeModel({ keyAttribute: 'data-row-id', movedClass: 'row-moved' })
      return (
        <Partial path="/demo/model-move-list" patch onmerge={model.merge}>
          <div data-selector={model.itemSelector} data-key={model.keyAttribute} data-moved={model.movedClass}>rows</div>
        </Partial>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('test-patch-move-merge-model')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('data-partial="/demo/model-move-list"')
    expect(html).toContain('data-key="data-row-id"')
    expect(html).toContain('data-moved="row-moved"')
    expect(scriptHtml).toContain('data-row-id')
    expect(scriptHtml).toContain('row-moved')
  })

  it('provides a default tree patch merge with node-level move flags', async () => {
    const center = createReactorCenter('test-default-tree-patch-merge')

    function Page() {
      const merge = useDefaultTreePatchMerge()
      return (
        <Partial path="/demo/default-tree" patch onmerge={merge}>
          <section>
            <ul data-stdui-move="off">
              <li data-move-id="a">A</li>
              <li data-move-id="b">B</li>
            </ul>
            <ol data-stdui-move="on">
              <li data-move-id="c">C</li>
            </ol>
          </section>
        </Partial>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('test-default-tree-patch-merge')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('data-partial="/demo/default-tree"')
    expect(html).toContain('data-stdui-move="off"')
    expect(html).toContain('data-stdui-move="on"')
    expect(scriptHtml).toContain('data-stdui-move')
    expect(scriptHtml).toContain('patchChildren')
    expect(scriptHtml).toContain('moveAllowed')
  })

  it('exposes default tree patch merge model metadata', async () => {
    const center = createReactorCenter('test-default-tree-patch-merge-model')

    function Page() {
      const model = useDefaultTreePatchMergeModel({
        keyAttribute: 'data-row-key',
        moveAttribute: 'data-can-move',
        moveEnabled: false,
        movedClass: 'row-moved',
      })
      return (
        <Partial path="/demo/default-tree-model" patch onmerge={model.merge}>
          <div
            data-key={model.keyAttribute}
            data-move-attr={model.moveAttribute}
            data-move-default={String(model.moveEnabled)}
            data-moved={model.movedClass}
          >
            rows
          </div>
        </Partial>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    const script = getClientFnScriptHtml('test-default-tree-patch-merge-model')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('data-key="data-row-key"')
    expect(html).toContain('data-move-attr="data-can-move"')
    expect(html).toContain('data-move-default="false"')
    expect(scriptHtml).toContain('data-row-key')
    expect(scriptHtml).toContain('data-can-move')
    expect(scriptHtml).toContain('defaultMove')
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

  it('default close button removes the configured query param through sidecar query patch', async () => {
    const center = createReactorCenter('test-modal-close-query')
    const registry = getSidecarRegistry('test-modal-close-query')

    function Page() {
      return <Modal title="Detail" open={true} closeQueryParam="detail" size="xl">Body</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: {
        method: 'GET',
        path: '/',
        query: { detail: 'row-1', page: 'api', filter: 'fastify' },
        headers: {},
        params: {},
      },
    })

    expect(html).toContain('modal-xl')
    expect(html).toContain('__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
    await registry.execute('h_1')
    expect(registry.consumeQueryPatch()).toEqual({ detail: null })
  })

  it('renders sidecar submit handler when onSubmit is provided', async () => {
    const center = createReactorCenter('test-modal-submit')

    function Page() {
      return <Modal title="Delete" onSubmit={() => {}} open={true}>Confirm delete?</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    // Modal with onSubmit renders without form POST — uses sidecar __rc()
    expect(html).toContain('modal-overlay')
    expect(html).toContain('Confirm delete?')
    expect(html).not.toContain('method="post"')
  })

  it('uses an explicit modal island path when provided', async () => {
    const center = createReactorCenter('test-modal-island-path')

    function Page() {
      return <Modal title="Delete" onSubmit={() => {}} open islandPath="/custom/modal">Confirm delete?</Modal>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/custom/modal"')
    expect(html).toContain('Confirm delete?')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('uses a sidecar close button when onClose is provided', async () => {
    const center = createReactorCenter('test-modal-onclose')
    const registry = getSidecarRegistry('test-modal-onclose')

    function Page() {
      const [modal, setModal] = useQueryValue('modal', 'open', { trigger: true })
      return <Modal title="Detail" open={modal === 'open'} onClose={() => setModal(null)}>Body</Modal>
    }

    center.register(['request:http'], Page)
    const request = { method: 'GET', path: '/', query: { modal: 'open' }, headers: {}, params: {} }
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test', data: request,
    })

    expect(html).toContain('modal-close')
    expect(html).toContain('__rc(&#39;h_')
    expect(html).not.toContain('href="?"')
    await registry.execute('h_1')
    expect(registry.consumeQueryPatch()).toEqual({ modal: null })
  })

  it('renders draggable modal state from query and registers browser drag code', async () => {
    const center = createReactorCenter('test-modal-draggable-query')

    function Page() {
      return <Modal title="Drag" open draggable dragPersist="query" dragQueryKey="modalPos">Body</Modal>
    }

    center.register(['request:http'], Page)
    const request = { method: 'GET', path: '/', query: { modalPos: '12,34' }, headers: {}, params: {} }
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test', data: request,
    })
    const script = getClientFnScriptHtml('test-modal-draggable-query')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('modal-draggable')
    expect(html).toContain('modal-drag-handle')
    expect(html).toContain('data-drag-x="12"')
    expect(html).toContain('data-drag-y="34"')
    expect(html).toContain('translate(12px, 34px)')
    expect(scriptHtml).toContain('function cf_0()')
    expect(scriptHtml).toContain('var event=window.event')
    expect(scriptHtml).toContain('closest("[data-partial],[data-island]")')
    expect(scriptHtml).toContain('__rc')
  })

  it('renders draggable modal state from cookie and queues Set-Cookie on drag end', async () => {
    const center = createReactorCenter('test-modal-draggable-cookie')
    const registry = getSidecarRegistry('test-modal-draggable-cookie')

    function Page() {
      return <Modal title="Drag" open draggable dragPersist="cookie" dragCookieKey="dialogPos">Body</Modal>
    }

    center.register(['request:http'], Page)
    const request = { method: 'GET', path: '/', query: {}, headers: { cookie: 'dialogPos=12%2C34' }, params: {} }
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test', data: request,
    })
    const script = getClientFnScriptHtml('test-modal-draggable-cookie')
    const scriptHtml = script ? (await executeWriterAsync(script)).html : ''

    expect(html).toContain('modal-draggable')
    expect(html).toContain('data-drag-x="12"')
    expect(html).toContain('data-drag-y="34"')
    expect(html).toContain('translate(12px, 34px)')
    expect(scriptHtml).toContain('closest("[data-partial],[data-island]")')
    expect(scriptHtml).toContain('__rc')

    await registry.execute('h_2', { x: 20, y: 45 })
    expect(registry.consumeCookiePatch()).toEqual(['dialogPos=20%2C45; Path=/; SameSite=Lax'])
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
