/**
 * Tests for server-reactor-html-stdui — Form and UI components.
 */

import { describe, it, expect, beforeEach } from 'vitest'
import {
  createReactorCenter,
  useQueryValue,
  executeWriterAsync,
} from 'server-reactor'
import { Partial, useCSSClasses } from 'server-reactor-stdlib'
import {
  Form,
  TextInput,
  Select,
  Checkbox,
  TextArea,
  Layout,
  Button,
  Alert,
  AppBar,
  Avatar,
  AvatarGroup,
  Badge,
  Box,
  Breadcrumbs,
  ButtonGroup,
  Card,
  Chip,
  Container,
  Grid,
  LinearProgress,
  List,
  ListItem,
  Paper,
  Pagination,
  Rating,
  Ribbon,
  Skeleton,
  Stack,
  STDUI_CSS,
  StduiStyle,
  Stepper,
  Switch,
  Toolbar,
  Tooltip,
  Typography,
  useStduiStyleModel,
  Tabs,
  Accordion,
  Wizard,
  Dropdown,
  NumericInput,
  Slider,
  Toggle,
  ColorInput,
  RadioGroup,
  Panel,
  Divider,
  Label,
  LabelGroup,
  InfoBox,
  Progress,
  Spinner,
  CodeBlock,
  TreeView,
  ContextMenu,
  useLayoutModel,
  useRibbonModel,
  useStackModel,
} from '../src/index.js'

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

  it('Form supports sidecar submit without browser POST action', async () => {
    const center = createReactorCenter('test-form-sidecar-submit')

    function FormPage() {
      return (
        <Form onSubmit={() => {}}>
          <TextInput name="name" value="Alice" />
          <Button type="submit">Save</Button>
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

    expect(html).toContain('data-partial="/stdui/form/submit"')
    expect(html).toContain('onsubmit="event&amp;&amp;event.preventDefault();__rc(&#39;h_')
    expect(html).toContain('new FormData')
    expect(html).not.toContain('action=')
    expect(html).not.toContain('method="post"')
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

  it('TextInput supports sidecar input handlers inside its own partial', async () => {
    const center = createReactorCenter('test-textinput-sidecar')

    function FormPage() {
      return <TextInput name="email" label="Email" value="a@test.com" onInput={() => {}} />
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/stdui/input/email"')
    expect(html).toContain('oninput="__rc(&#39;h_')
    expect(html).toContain("this.value")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('TextInput uses explicit islandPath when provided', async () => {
    const center = createReactorCenter('test-textinput-island-path')

    function FormPage() {
      return <TextInput name="email" value="a@test.com" onInput={() => {}} islandPath="/custom/text" />
    }

    center.register(['request:http'], FormPage)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/custom/text"')
    expect(html).toContain("&#39;/custom/text&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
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

  it('Select supports sidecar change handlers', async () => {
    const center = createReactorCenter('test-select-sidecar')

    function FormPage() {
      return (
        <Select
          name="role"
          value="admin"
          onChange={() => {}}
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

    expect(html).toContain('data-partial="/stdui/select/role"')
    expect(html).toContain('onchange="__rc(&#39;h_')
    expect(html).toContain("this.value")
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

  it('Checkbox sends checked state through sidecar change handlers', async () => {
    const center = createReactorCenter('test-checkbox-sidecar')

    function FormPage() {
      return <Checkbox name="active" label="Active" checked onChange={() => {}} />
    }

    center.register(['request:http'], FormPage)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/stdui/checkbox/active"')
    expect(html).toContain('onchange="__rc(&#39;h_')
    expect(html).toContain("this.checked")
    expect(html).not.toContain("this.value,'/stdui/checkbox/active'")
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

  it('TextArea supports sidecar input handlers', async () => {
    const center = createReactorCenter('test-textarea-sidecar')

    function FormPage() {
      return <TextArea name="bio" label="Bio" value="Hello" onInput={() => {}} />
    }

    center.register(['request:http'], FormPage)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/stdui/textarea/bio"')
    expect(html).toContain('oninput="__rc(&#39;h_')
    expect(html).toContain("this.value")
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

  it('Button forwards server event handlers and does not need a link wrapper', async () => {
    const center = createReactorCenter('test-button-event')

    function FormPage() {
      const [, setOpen] = useQueryValue('open', '0', { trigger: true })
      return <Button type="button" variant="primary" onClick={() => setOpen('1')}>Open</Button>
    }

    center.register(['request:http'], FormPage)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/form', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('type="button"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
  })
})

// ── Layout Component Tests ─────────────────────────────────────────────

describe('Layout components', () => {
  it('Layout renders a generic model-backed row container', async () => {
    const center = createReactorCenter('test-layout-model')

    function Page() {
      const model = useLayoutModel({
        as: 'section',
        direction: 'row',
        gap: '8px',
        align: 'center',
        justify: 'between',
        wrap: true,
        className: 'toolbar-layout',
        children: <><span>Left</span><span>Right</span></>,
      })
      return <Layout model={model} />
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<section')
    expect(html).toContain('stdui-layout-row')
    expect(html).toContain('stdui-layout-align-center')
    expect(html).toContain('stdui-layout-justify-between')
    expect(html).toContain('stdui-layout-wrap')
    expect(html).toContain('toolbar-layout')
    expect(html).toContain('gap: 8px')
    expect(html).toContain('Left')
    expect(html).toContain('Right')
  })

  it('Layout builds its default model from props', async () => {
    const center = createReactorCenter('test-layout-default-model')

    function Page() {
      return (
        <Layout direction="grid" columns="1fr 2fr" scroll="x" className="grid-layout">
          <span>A</span>
          <span>B</span>
        </Layout>
      )
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-layout-grid')
    expect(html).toContain('stdui-layout-scroll-x')
    expect(html).toContain('grid-layout')
    expect(html).toContain('grid-template-columns: 1fr 2fr')
  })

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

  it('Ribbon uses the hook model path and renders generic commands', async () => {
    const center = createReactorCenter('test-ribbon-model')

    function Page() {
      const model = useRibbonModel({
        ariaLabel: 'Grid tools',
        className: 'custom-ribbon',
        items: [
          { id: 'pointer', label: 'Pointer', active: true },
          {
            id: 'cell',
            label: 'Cell',
            command: {
              queryPatch: { tool: 'cell-select' },
              sidecarArgs: { patch: { tool: 'cell-select' } },
            },
          },
        ],
      })
      return <Ribbon model={model} />
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('role="toolbar"')
    expect(html).toContain('aria-label="Grid tools"')
    expect(html).toContain('custom-ribbon')
    expect(html).toContain('stdui-ribbon-item-active')
    expect(html).toContain('data-query-patch')
    expect(html).toContain('cell-select')
  })

  it('Ribbon builds its default model through props', async () => {
    const center = createReactorCenter('test-ribbon-default-model')

    function Page() {
      return (
        <Ribbon
          ariaLabel="Operations"
          items={[
            { id: 'refresh', label: 'Refresh' },
          ]}
        />
      )
    }

    center.register(['request:http'], Page)

    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('aria-label="Operations"')
    expect(html).toContain('Refresh')
    expect(html).toContain('stdui-ribbon')
  })

  it('mapped base components render MUI-inspired feature set without fixed class lookup', async () => {
    const center = createReactorCenter('test-mapped-base-components')

    function Page() {
      const stack = useStackModel({ direction: 'row', gap: '8px', children: <><Chip label="A" /><Chip label="B" /></> })
      return (
        <StduiStyle provideMapping>
          <Container maxWidth="md">
            <AppBar><Toolbar dense><Typography variant="h2">Title</Typography></Toolbar></AppBar>
            <Box as="section" title="box">
              <Paper>
                <Grid columns="1fr 1fr" gap="12px">
                  <Stack model={stack} />
                  <ButtonGroup><Button type="button">One</Button><Button type="button">Two</Button></ButtonGroup>
                </Grid>
                <AvatarGroup max={2} items={[{ alt: 'Ada Lovelace' }, { alt: 'Grace Hopper' }, { alt: 'Alan Turing' }]} />
                <List>
                  <ListItem primary="Inbox" secondary="Mapped list item" leading={<Avatar initials="IN" size="sm" />} action={<Badge>3</Badge>} />
                </List>
                <Alert severity="success" title="Ready">Mapped alert</Alert>
                <Skeleton variant="rectangular" width="80px" height="20px" />
                <LinearProgress value={45} label="Progress" />
                <Breadcrumbs items={[{ label: 'Home', href: '/' }, { label: 'Demo' }]} />
                <Stepper activeStep={1} steps={[{ label: 'Start' }, { label: 'Middle' }, { label: 'Done' }]} />
                <Tooltip title="Hint"><span>Target</span></Tooltip>
              </Paper>
            </Box>
          </Container>
        </StduiStyle>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-container-md')
    expect(html).toContain('stdui-appbar')
    expect(html).toContain('stdui-toolbar-dense')
    expect(html).toContain('stdui-paper')
    expect(html).toContain('stdui-grid-layout')
    expect(html).toContain('stdui-stack-row')
    expect(html).toContain('stdui-button-group')
    expect(html).toContain('stdui-avatar-group')
    expect(html).toContain('+1')
    expect(html).toContain('stdui-list-item')
    expect(html).toContain('stdui-alert-success')
    expect(html).toContain('stdui-skeleton-rectangular')
    expect(html).toContain('aria-valuenow="45"')
    expect(html).toContain('aria-label="Breadcrumb"')
    expect(html).toContain('aria-current="step"')
    expect(html).toContain('title="Hint"')
  })

  it('Pagination is query-backed without assuming island or Partial', async () => {
    const center = createReactorCenter('test-pagination-query-backed')

    function Page() {
      return (
        <StduiStyle provideMapping>
          <Pagination count={9} queryParam="p" />
        </StduiStyle>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: { p: '4' }, headers: {}, params: {} },
    })

    expect(html).toContain('aria-label="Pagination"')
    expect(html).toContain('aria-current="page"')
    expect(html).toContain('>4</button>')
    expect(html).toContain('Prev')
    expect(html).toContain('Next')
    expect(html).not.toContain('data-partial=')
    expect(html).not.toContain('data-island=')
  })

  it('Rating is query-backed and keeps view independent from island boundaries', async () => {
    const center = createReactorCenter('test-rating-query-backed')

    function Page() {
      return (
        <StduiStyle provideMapping>
          <Rating name="score" max={5} />
        </StduiStyle>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: { score: '3' }, headers: {}, params: {} },
    })

    expect(html).toContain('role="radiogroup"')
    expect(html).toContain('aria-label="Rating 3 of 5"')
    expect(html).toContain('stdui-rating-item-active')
    expect(html).not.toContain('data-partial=')
    expect(html).not.toContain('data-island=')
  })

  it('Switch renders as pure mapped input without automatic island boundary', async () => {
    const center = createReactorCenter('test-switch-pure-view')

    function Page() {
      return (
        <StduiStyle provideMapping>
          <Switch name="enabled" label="Enabled" checked />
        </StduiStyle>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http',
      timestamp: Date.now(),
      source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('stdui-switch')
    expect(html).toContain('name="enabled"')
    expect(html).toContain('checked')
    expect(html).toContain('Enabled')
    expect(html).not.toContain('data-partial=')
    expect(html).not.toContain('data-island=')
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
    expect(html).toContain('data-partial="/stdui/tabs/tab"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href="?tab=')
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

  it('keeps tab handlers scoped to the tabs partial inside a parent partial', async () => {
    const center = createReactorCenter('test-tabs-nested-partial-scope')

    function Page() {
      return (
        <Partial path="/parent/tabs">
          <Tabs islandPath="/tabs/inner" items={[
            { label: 'CodeBlock', content: <span>CodeBlock content</span> },
            { label: 'Effect', content: <span>Effect content</span> },
            { label: 'Performance Graph', content: <span>Performance Graph content</span> },
          ]} />
        </Partial>
      )
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/parent/tabs"')
    expect(html).toContain('data-partial="/tabs/inner"')
    expect(html).toContain("&#39;/tabs/inner&#39;")
    expect(html).not.toContain("&#39;/parent/tabs&#39;)&quot;&gt;Effect")
    expect(html).not.toContain('<a ')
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
    expect(html).toContain('data-partial="/stdui/accordion/acc"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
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

  it('uses an explicit accordion island path without link navigation', async () => {
    const center = createReactorCenter('test-acc-island-path')

    function Page() {
      return <Accordion islandPath="/custom/accordion" queryParam="faq" items={[
        { title: 'A', content: <p>CA</p> },
      ]} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/custom/accordion"')
    expect(html).toContain("&#39;/custom/accordion&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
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
      return <Wizard onSubmit={() => {}} steps={STEPS} />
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
    expect(html).toContain('data-partial="/stdui/wizard/form"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('renders second step via query param', async () => {
    const center = createReactorCenter('test-wizard-step2')

    function Page() {
      return <Wizard onSubmit={() => {}} steps={STEPS} />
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
      return <Wizard onSubmit={() => {}} steps={STEPS} />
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
      return <Wizard onSubmit={() => {}} steps={STEPS} />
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

  it('renders Submit button with sidecar handler', async () => {
    const center = createReactorCenter('test-wizard-submit')

    function Page() {
      return <Wizard onSubmit={() => {}} steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { step: '2' }, headers: {}, params: {} },
    })

    // Wizard uses sidecar __rc() for Submit, no form POST
    expect(html).toContain('Submit')
    expect(html).not.toContain('action=')
    expect(html).not.toContain('_wizard_step')
  })

  it('uses an explicit wizard island path', async () => {
    const center = createReactorCenter('test-wizard-island-path')

    function Page() {
      return <Wizard islandPath="/custom/wizard" onSubmit={() => {}} steps={STEPS} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/custom/wizard"')
    expect(html).toContain("&#39;/custom/wizard&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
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

  it('renders sidecar onChange handler when provided', async () => {
    const center = createReactorCenter('test-dropdown-onchange')

    function Page() {
      return <Dropdown name="cat" options={OPTIONS} onChange={(value) => {}} />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    // Dropdown with onChange uses sidecar __rc() handler, no form POST
    expect(html).toContain('<select')
    expect(html).not.toContain('action=')
    expect(html).not.toContain('dropdown-form')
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

  it('uses explicit islandPath when provided', async () => {
    const center = createReactorCenter('test-dropdown-island-path')

    function Page() {
      return <Dropdown name="cat" options={OPTIONS} onChange={() => {}} islandPath="/custom/dropdown" />
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('data-partial="/custom/dropdown"')
    expect(html).toContain("&#39;/custom/dropdown&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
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

  it('accepts a style model from useStduiStyleModel', async () => {
    const center = createReactorCenter('test-stduistyle-model')

    function Page() {
      const model = useStduiStyleModel({ provideMapping: false })
      return <div><StduiStyle model={model} /><span class="stdui-card">Card</span></div>
    }

    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })

    expect(html).toContain('<style>')
    expect(html).toContain('.stdui-card')
    expect(html).toContain('Card')
  })
})

// ── NumericInput Tests ─────────────────────────────────────────────────

describe('NumericInput', () => {
  it('renders number input with step buttons', async () => {
    const center = createReactorCenter('test-numeric-basic')
    function Page() {
      return <NumericInput name="count" label="Count" value={5} min={0} max={100} step={1} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-numeric')
    expect(html).toContain('type="number"')
    expect(html).toContain('value="5"')
    expect(html).toContain('stdui-numeric-dec')
    expect(html).toContain('stdui-numeric-inc')
  })

  it('wraps in Partial when onChange is present', async () => {
    const center = createReactorCenter('test-numeric-action')
    function Page() {
      return <NumericInput name="qty" value={10} onChange={() => {}} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('onclick')
  })

  it('uses explicit islandPath when provided', async () => {
    const center = createReactorCenter('test-numeric-island-path')
    function Page() {
      return <NumericInput name="qty" value={10} onChange={() => {}} islandPath="/custom/numeric" />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial="/custom/numeric"')
    expect(html).toContain("&#39;/custom/numeric&#39;")
  })
})

// ── Slider Tests ───────────────────────────────────────────────────────

describe('Slider', () => {
  it('renders range slider with value display', async () => {
    const center = createReactorCenter('test-slider-basic')
    function Page() {
      return <Slider name="volume" label="Volume" value={50} min={0} max={100} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('type="range"')
    expect(html).toContain('stdui-slider')
    expect(html).toContain('50')
  })

  it('wraps in Partial when onChange is present', async () => {
    const center = createReactorCenter('test-slider-action')
    function Page() {
      return <Slider name="brightness" value={75} onChange={() => {}} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('oninput')
  })
})

// ── Toggle Tests ───────────────────────────────────────────────────────

describe('Toggle', () => {
  it('renders toggle switch', async () => {
    const center = createReactorCenter('test-toggle-basic')
    function Page() {
      return <Toggle name="darkmode" label="Dark Mode" checked />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-toggle')
    expect(html).toContain('type="checkbox"')
    expect(html).toContain('checked')
    expect(html).toContain('Dark Mode')
  })

  it('wraps in Partial when onChange is present', async () => {
    const center = createReactorCenter('test-toggle-action')
    function Page() {
      return <Toggle name="notify" onChange={() => {}} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('onchange')
  })
})

// ── ColorInput Tests ───────────────────────────────────────────────────

describe('ColorInput', () => {
  it('renders color picker', async () => {
    const center = createReactorCenter('test-color-basic')
    function Page() {
      return <ColorInput name="bg" label="Background" value="#ff6600" />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('type="color"')
    expect(html).toContain('#ff6600')
    expect(html).toContain('stdui-color')
  })

  it('wraps in Partial when onChange is present', async () => {
    const center = createReactorCenter('test-color-action')
    function Page() {
      return <ColorInput name="accent" value="#667eea" onChange={() => {}} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('oninput')
  })
})

// ── RadioGroup Tests ───────────────────────────────────────────────────

describe('RadioGroup', () => {
  it('renders radio button group', async () => {
    const center = createReactorCenter('test-radio-basic')
    function Page() {
      return <RadioGroup name="size" label="Size" options={[
        { value: 'sm', label: 'Small' },
        { value: 'md', label: 'Medium' },
        { value: 'lg', label: 'Large' },
      ]} value="md" />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('type="radio"')
    expect(html).toContain('stdui-radio-group')
    expect(html).toContain('Small')
    expect(html).toContain('Medium')
    expect(html).toContain('Large')
  })

  it('wraps in Partial when onChange is present', async () => {
    const center = createReactorCenter('test-radio-action')
    function Page() {
      return <RadioGroup name="theme" options={[
        { value: 'light', label: 'Light' },
        { value: 'dark', label: 'Dark' },
      ]} onChange={() => {}} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('onchange')
  })
})

// ── Panel Tests ────────────────────────────────────────────────────────

describe('Panel', () => {
  it('renders panel with title and content', async () => {
    const center = createReactorCenter('test-panel-basic')
    function Page() {
      return <Panel title="Settings"><span>Content</span></Panel>
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-panel')
    expect(html).toContain('Settings')
    expect(html).toContain('Content')
    expect(html).not.toContain('data-partial="/stdui/panel/settings"')
  })

  it('collapsible panel toggles via query param', async () => {
    const center = createReactorCenter('test-panel-collapse')
    function Page() {
      return <Panel title="Advanced" collapsible collapsed>Hidden</Panel>
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-panel-collapsed')
    expect(html).toContain('stdui-panel-toggle')
    expect(html).toContain('data-partial="/stdui/panel/advanced"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('uses an explicit panel island path for collapsible panels', async () => {
    const center = createReactorCenter('test-panel-island-path')
    function Page() {
      return <Panel title="Advanced" collapsible islandPath="/custom/panel">Visible</Panel>
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial="/custom/panel"')
    expect(html).toContain("&#39;/custom/panel&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })
})

// ── Display Component Tests ────────────────────────────────────────────

describe('Display components', () => {
  it('Divider renders hr', async () => {
    const center = createReactorCenter('test-divider')
    function Page() { return <Divider /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-divider')
  })

  it('Label renders text', async () => {
    const center = createReactorCenter('test-label')
    function Page() { return <Label>Hello</Label> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-label')
    expect(html).toContain('Hello')
  })

  it('LabelGroup renders label + field row', async () => {
    const center = createReactorCenter('test-labelgroup')
    function Page() { return <LabelGroup label="Name"><TextInput name="name" /></LabelGroup> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-label-group')
    expect(html).toContain('Name')
  })

  it('InfoBox renders with variant', async () => {
    const center = createReactorCenter('test-infobox')
    function Page() { return <InfoBox variant="danger">Critical error!</InfoBox> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-infobox-danger')
    expect(html).toContain('Critical error!')
  })

  it('Progress renders bar with value', async () => {
    const center = createReactorCenter('test-progress')
    function Page() { return <Progress value={65} showPercent /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-progress')
    expect(html).toContain('65%')
    expect(html).toContain('65%')
  })

  it('Spinner renders loading indicator', async () => {
    const center = createReactorCenter('test-spinner')
    function Page() { return <Spinner size="lg" /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-spinner-lg')
  })

  it('CodeBlock renders code', async () => {
    const center = createReactorCenter('test-codeblock')
    function Page() { return <CodeBlock language="ts">const x = 1</CodeBlock> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-code')
    expect(html).toContain('const x = 1')
    expect(STDUI_CSS).toContain('overflow:auto')
    expect(STDUI_CSS).toContain('max-height:min(70vh,36rem)')
    expect(STDUI_CSS).toContain('.stdui-code code')
  })
})

// ── TreeView Tests ─────────────────────────────────────────────────────

describe('TreeView', () => {
  const TREE_DATA = [
    { id: 'root', label: 'Root', icon: '📁', children: [
      { id: 'child1', label: 'Child 1', icon: '📄' },
      { id: 'child2', label: 'Child 2', icon: '📁', children: [
        { id: 'grandchild', label: 'Grandchild', icon: '📄' },
      ]},
    ]},
  ]

  it('renders tree structure', async () => {
    const center = createReactorCenter('test-tree-basic')
    function Page() { return <TreeView data={TREE_DATA} /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-tree')
    expect(html).toContain('Root')
    expect(html).toContain('📁')
    expect(html).toContain('data-partial="/stdui/tree/tree"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('expands nodes via query param', async () => {
    const center = createReactorCenter('test-tree-expand')
    function Page() { return <TreeView data={TREE_DATA} /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { tree_root: '1' }, headers: {}, params: {} },
    })
    expect(html).toContain('Child 1')
    expect(html).toContain('Child 2')
  })

  it('wraps in Partial when onSelect is present', async () => {
    const center = createReactorCenter('test-tree-select')
    function Page() { return <TreeView data={TREE_DATA} onSelect={() => {}} /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('onclick')
  })

  it('uses an explicit tree island path', async () => {
    const center = createReactorCenter('test-tree-island-path')
    function Page() { return <TreeView data={TREE_DATA} islandPath="/custom/tree" /> }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial="/custom/tree"')
    expect(html).toContain("&#39;/custom/tree&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })
})

// ── ContextMenu Tests ──────────────────────────────────────────────────

describe('ContextMenu', () => {
  it('renders menu trigger', async () => {
    const center = createReactorCenter('test-menu-basic')
    function Page() {
      return <ContextMenu trigger="Actions" items={[
        { label: 'Edit' },
        { label: 'Delete' },
        { divider: true, label: '' },
        { label: 'Refresh' },
      ]} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-menu')
    expect(html).toContain('Actions')
    expect(html).toContain('data-partial="/stdui/menu/actions"')
    expect(html).toContain('onclick="__rc(&#39;h_')
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })

  it('opens menu via query param', async () => {
    const center = createReactorCenter('test-menu-open')
    function Page() {
      return <ContextMenu trigger="File" items={[
        { label: 'New' },
        { label: 'Open' },
      ]} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { menu_file: '1' }, headers: {}, params: {} },
    })
    expect(html).toContain('stdui-menu-dropdown')
    expect(html).toContain('New')
    expect(html).toContain('Open')
  })

  it('wraps in Partial when items have onClick callbacks', async () => {
    const center = createReactorCenter('test-menu-action')
    function Page() {
      return <ContextMenu trigger="Edit" items={[
        { label: 'Copy', onClick: () => {} },
        { label: 'Paste', onClick: () => {} },
      ]} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: { menu_edit: '1' }, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial')
    expect(html).toContain('onclick')
  })

  it('uses an explicit context menu island path', async () => {
    const center = createReactorCenter('test-menu-island-path')
    function Page() {
      return <ContextMenu trigger="Actions" islandPath="/custom/menu" items={[
        { label: 'Edit' },
      ]} />
    }
    center.register(['request:http'], Page)
    const html = await dispatchAndRender(center, {
      type: 'request:http', timestamp: Date.now(), source: 'test',
      data: { method: 'GET', path: '/', query: {}, headers: {}, params: {} },
    })
    expect(html).toContain('data-partial="/custom/menu"')
    expect(html).toContain("&#39;/custom/menu&#39;")
    expect(html).not.toContain('<a ')
    expect(html).not.toContain('href=')
  })
})
