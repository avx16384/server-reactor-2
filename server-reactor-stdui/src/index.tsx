/**
 * server-reactor-stdui — base UI component library for server-reactor.
 *
 * Server-rendered interactive components:
 *   - DataGrid: sortable, filterable, paginated, inline-editable table
 *   - Form, TextInput, Select, Checkbox, TextArea: form building blocks
 *   - Button, Badge, Card: layout primitives
 *   - Tabs: tabbed navigation with query-param state
 *   - Accordion: collapsible sections with query-param state
 *   - Modal: dialog overlay with form-based open/close
 *   - Wizard: multi-step form with back/next navigation
 *   - Dropdown: select menu with form-based selection
 *
 * All components render HTML via server-reactor's <htmlele> intrinsic.
 * Interactivity is handled via form submissions (HTTP POST) —
 * no client-side JS required for core functionality.
 */

import {
  useRequest,
  useState,
  useMemo,
  type WriterNode,
} from 'server-reactor'
import { useCSS, CSSMappingProvider, type CSSMapping } from 'server-reactor-stdlib'

// ── Types ──────────────────────────────────────────────────────────────

export interface ColumnDef<T = any> {
  /** Unique column key — must match a key in data rows */
  key: string
  /** Display header */
  label: string
  /** Column width (CSS) */
  width?: string
  /** Is this column sortable? */
  sortable?: boolean
  /** Is this column filterable? */
  filterable?: boolean
  /** Custom cell renderer — receives row data, returns TSX */
  render?: (value: any, row: T) => WriterNode
  /** Is this column editable inline? */
  editable?: boolean
  /** Input type for inline editing (default: text) */
  editType?: 'text' | 'number' | 'select' | 'checkbox'
  /** Options for select editType */
  editOptions?: { value: string; label: string }[]
  /** Alignment */
  align?: 'left' | 'center' | 'right'
}

export interface DataGridProps<T = any> {
  /** Column definitions */
  columns: ColumnDef<T>[]
  /** Row data array */
  data: T[]
  /** Rows per page (default 10) */
  pageSize?: number
  /** Grid caption / title */
  title?: string
  /** Form action for inline edits (POST handler URL) */
  editAction?: string
  /** Form action for row deletion */
  deleteAction?: string
  /** Show row selection checkboxes? */
  selectable?: boolean
  /** Show add-new-row form? */
  addable?: boolean
  /** CSS class for the table */
  className?: string
  /** Row key field (default: 'id') */
  rowKey?: string
  /** Empty state message */
  emptyMessage?: string
}

// ── DataGrid Component ─────────────────────────────────────────────────

/**
 * Interactive data grid — sortable, filterable, paginated, inline-editable.
 *
 * <DataGrid
 *   columns={columns}
 *   data={rows}
 *   pageSize={10}
 *   title="Users"
 *   editAction="/api/users/edit"
 *   deleteAction="/api/users/delete"
 *   selectable
 *   addable
 * />
 *
 * Sorting/filtering/pagination state is driven by query params via useRequest().
 * Inline editing uses form POST to editAction.
 */
export function DataGrid<T extends Record<string, any> = Record<string, any>>(props: DataGridProps<T>): WriterNode {
  const {
    columns,
    data,
    pageSize = 10,
    title,
    editAction,
    deleteAction,
    selectable = false,
    addable = false,
    className,
    rowKey = 'id',
    emptyMessage = 'No data',
  } = props

  const req = useRequest()
  const query = req.query || {}

  // ── Sort state from query params ──
  const sortKey = (query.sort as string) || ''
  const sortDir = (query.dir as string) || 'asc'

  // ── Filter state from query params ──
  const filters: Record<string, string> = {}
  for (const col of columns) {
    if (col.filterable && query[`filter_${col.key}`]) {
      filters[col.key] = query[`filter_${col.key}`] as string
    }
  }

  // ── Page state ──
  const page = Math.max(1, parseInt(query.page as string) || 1)

  // ── Apply filters ──
  const filtered = useMemo(() => {
    let result = data
    for (const [key, val] of Object.entries(filters)) {
      if (!val) continue
      const lower = val.toLowerCase()
      result = result.filter(row => {
        const cell = String(row[key] ?? '').toLowerCase()
        return cell.includes(lower)
      })
    }
    return result
  }, [data, filters])

  // ── Apply sort ──
  const sorted = useMemo(() => {
    if (!sortKey) return filtered
    const col = columns.find(c => c.key === sortKey)
    if (!col?.sortable) return filtered

    return [...filtered].sort((a, b) => {
      const va = a[sortKey] ?? ''
      const vb = b[sortKey] ?? ''
      let cmp = 0
      if (typeof va === 'number' && typeof vb === 'number') {
        cmp = va - vb
      } else {
        cmp = String(va).localeCompare(String(vb))
      }
      return sortDir === 'desc' ? -cmp : cmp
    })
  }, [filtered, sortKey, sortDir, columns])

  // ── Apply pagination ──
  const totalRows = sorted.length
  const totalPages = Math.max(1, Math.ceil(totalRows / pageSize))
  const safePage = Math.min(page, totalPages)
  const start = (safePage - 1) * pageSize
  const pageData = sorted.slice(start, start + pageSize)

  // ── Build query string helper ──
  function buildQuery(overrides: Record<string, string | number>): string {
    const params = new URLSearchParams()
    // Preserve existing filters
    for (const [k, v] of Object.entries(filters)) {
      if (overrides[`filter_${k}`] === undefined) {
        params.set(`filter_${k}`, v)
      }
    }
    for (const [k, v] of Object.entries(overrides)) {
      if (v !== '' && v !== undefined) {
        params.set(k, String(v))
      }
    }
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  // ── Sort toggle link ──
  function sortLink(key: string): string {
    if (sortKey === key) {
      return buildQuery({ sort: key, dir: sortDir === 'asc' ? 'desc' : 'asc', page: 1 })
    }
    return buildQuery({ sort: key, dir: 'asc', page: 1 })
  }

  // ── Pagination links ──
  function pageLink(p: number): string {
    return buildQuery({ sort: sortKey, dir: sortDir, page: p })
  }

  // ── CSS ──
  const tableClass = className ? `stdui-grid ${className}` : 'stdui-grid'

  // ── Render ──
  return (
    <div class={tableClass}>
      {title && <h2 class="stdui-grid-title">{title}</h2>}

      {/* Filter bar */}
      {columns.some(c => c.filterable) && (
        <form class="stdui-grid-filters" method="get">
          {columns.filter(c => c.filterable).map(col => (
            <div class="stdui-grid-filter">
              <label for={`filter_${col.key}`}>{col.label}</label>
              <input
                type="text"
                name={`filter_${col.key}`}
                id={`filter_${col.key}`}
                value={filters[col.key] || ''}
                placeholder={`Filter ${col.label}...`}
              />
            </div>
          ))}
          <button type="submit" class="stdui-btn stdui-btn-sm">Filter</button>
          <a href={buildQuery({})} class="stdui-btn stdui-btn-sm stdui-btn-ghost">Clear</a>
        </form>
      )}

      {/* Table */}
      <table class="stdui-grid-table">
        <thead>
          <tr>
            {selectable && <th class="stdui-grid-check"><input type="checkbox" name="_select_all" /></th>}
            {columns.map(col => (
              <th
                style={col.width ? { width: col.width } : undefined}
                class={`stdui-grid-th ${col.align ? `stdui-align-${col.align}` : ''}`}
              >
                {col.sortable ? (
                  <a href={sortLink(col.key)} class="stdui-grid-sort">
                    {col.label}
                    {sortKey === col.key && (
                      <span class="stdui-sort-icon">{sortDir === 'asc' ? ' ▲' : ' ▼'}</span>
                    )}
                  </a>
                ) : col.label}
              </th>
            ))}
            {(editAction || deleteAction) && <th class="stdui-grid-th-actions">Actions</th>}
          </tr>
        </thead>
        <tbody>
          {pageData.length === 0 ? (
            <tr>
              <td colSpan={columns.length + (selectable ? 1 : 0) + (editAction || deleteAction ? 1 : 0)} class="stdui-grid-empty">
                {emptyMessage}
              </td>
            </tr>
          ) : pageData.map(row => (
            <tr class="stdui-grid-row" data-key={String(row[rowKey])}>
              {selectable && (
                <td class="stdui-grid-check">
                  <input type="checkbox" name="_selected" value={String(row[rowKey])} />
                </td>
              )}
              {columns.map(col => {
                const value = row[col.key]
                if (col.editable && editAction) {
                  return (
                    <td class={`stdui-grid-td ${col.align ? `stdui-align-${col.align}` : ''}`}>
                      <form method="post" action={editAction} class="stdui-grid-inline-form">
                        <input type="hidden" name="_key" value={String(row[rowKey])} />
                        <input type="hidden" name="_field" value={col.key} />
                        {col.editType === 'select' ? (
                          <select name="_value" class="stdui-grid-edit">
                            {(col.editOptions || []).map(opt => (
                              <option value={opt.value} selected={String(value) === opt.value}>{opt.label}</option>
                            ))}
                          </select>
                        ) : col.editType === 'checkbox' ? (
                          <input type="checkbox" name="_value" checked={!!value} class="stdui-grid-edit" />
                        ) : (
                          <input
                            type={col.editType || 'text'}
                            name="_value"
                            value={col.editType === 'number' ? String(value ?? '') : String(value ?? '')}
                            class="stdui-grid-edit"
                          />
                        )}
                        <button type="submit" class="stdui-btn stdui-btn-xs">✓</button>
                      </form>
                    </td>
                  )
                }
                return (
                  <td class={`stdui-grid-td ${col.align ? `stdui-align-${col.align}` : ''}`}>
                    {col.render ? col.render(value, row) : String(value ?? '')}
                  </td>
                )
              })}
              {(editAction || deleteAction) && (
                <td class="stdui-grid-td-actions">
                  {deleteAction && (
                    <form method="post" action={deleteAction} class="stdui-grid-action-form">
                      <input type="hidden" name="_key" value={String(row[rowKey])} />
                      <button type="submit" class="stdui-btn stdui-btn-xs stdui-btn-danger"
                        onclick="return confirm('Delete this row?')">✕</button>
                    </form>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Add row form */}
      {addable && editAction && (
        <form method="post" action={editAction} class="stdui-grid-add-form">
          <input type="hidden" name="_action" value="add" />
          {columns.map(col => (
            <div class="stdui-grid-add-field">
              <label for={`add_${col.key}`}>{col.label}</label>
              {col.editType === 'select' ? (
                <select name={col.key} id={`add_${col.key}`} class="stdui-input">
                  <option value="">—</option>
                  {(col.editOptions || []).map(opt => (
                    <option value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              ) : col.editType === 'checkbox' ? (
                <input type="checkbox" name={col.key} id={`add_${col.key}`} class="stdui-input" />
              ) : (
                <input
                  type={col.editType || 'text'}
                  name={col.key}
                  id={`add_${col.key}`}
                  placeholder={col.label}
                  class="stdui-input"
                />
              )}
            </div>
          ))}
          <button type="submit" class="stdui-btn stdui-btn-primary">+ Add Row</button>
        </form>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div class="stdui-grid-pager">
          <span class="stdui-grid-info">
            {start + 1}–{Math.min(start + pageSize, totalRows)} of {totalRows}
          </span>
          <div class="stdui-grid-pages">
            {safePage > 1 && <a href={pageLink(safePage - 1)} class="stdui-btn stdui-btn-sm">‹ Prev</a>}
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .filter(p => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
              .map(p => (
                p === safePage
                  ? <span class="stdui-btn stdui-btn-sm stdui-btn-active">{p}</span>
                  : <a href={pageLink(p)} class="stdui-btn stdui-btn-sm">{p}</a>
              ))}
            {safePage < totalPages && <a href={pageLink(safePage + 1)} class="stdui-btn stdui-btn-sm">Next ›</a>}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Form Components ────────────────────────────────────────────────────

export interface FormProps {
  action: string
  method?: string
  children?: any
  className?: string
}

/** <Form action="/api/save" method="post">...fields...</Form> */
export function Form(props: FormProps): WriterNode {
  return (
    <form
      action={props.action}
      method={props.method || 'post'}
      class={`stdui-form ${props.className || ''}`}
    >
      {props.children}
    </form>
  )
}

export interface TextInputProps {
  name: string
  label?: string
  value?: string
  placeholder?: string
  type?: string
  required?: boolean
  disabled?: boolean
  error?: string
}

/** <TextInput name="email" label="Email" type="email" required /> */
export function TextInput(props: TextInputProps): WriterNode {
  return (
    <div class="stdui-field">
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <input
        type={props.type || 'text'}
        name={props.name}
        id={props.name}
        value={props.value || ''}
        placeholder={props.placeholder || ''}
        required={props.required}
        disabled={props.disabled}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''}`}
      />
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}

export interface SelectProps {
  name: string
  label?: string
  value?: string
  options: { value: string; label: string }[]
  required?: boolean
  disabled?: boolean
  error?: string
  placeholder?: string
}

/** <Select name="role" label="Role" options={[{value:'admin',label:'Admin'}]} /> */
export function Select(props: SelectProps): WriterNode {
  return (
    <div class="stdui-field">
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <select
        name={props.name}
        id={props.name}
        required={props.required}
        disabled={props.disabled}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''}`}
      >
        {props.placeholder && <option value="">{props.placeholder}</option>}
        {props.options.map(opt => (
          <option value={opt.value} selected={props.value === opt.value}>{opt.label}</option>
        ))}
      </select>
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}

export interface CheckboxProps {
  name: string
  label?: string
  checked?: boolean
  disabled?: boolean
}

/** <Checkbox name="active" label="Active" checked /> */
export function Checkbox(props: CheckboxProps): WriterNode {
  return (
    <div class="stdui-field stdui-field-check">
      <input
        type="checkbox"
        name={props.name}
        id={props.name}
        checked={props.checked}
        disabled={props.disabled}
        class="stdui-check"
      />
      {props.label && <label for={props.name} class="stdui-label-check">{props.label}</label>}
    </div>
  )
}

export interface TextAreaProps {
  name: string
  label?: string
  value?: string
  placeholder?: string
  rows?: number
  required?: boolean
  error?: string
}

/** <TextArea name="bio" label="Bio" rows={4} /> */
export function TextArea(props: TextAreaProps): WriterNode {
  return (
    <div class="stdui-field">
      {props.label && <label for={props.name} class="stdui-label">{props.label}</label>}
      <textarea
        name={props.name}
        id={props.name}
        rows={props.rows || 3}
        placeholder={props.placeholder || ''}
        required={props.required}
        class={`stdui-input ${props.error ? 'stdui-input-error' : ''}`}
      >{props.value || ''}</textarea>
      {props.error && <span class="stdui-error">{props.error}</span>}
    </div>
  )
}

// ── Layout Primitives ──────────────────────────────────────────────────

export interface ButtonProps {
  type?: 'submit' | 'button' | 'reset'
  variant?: 'primary' | 'danger' | 'ghost' | 'default'
  size?: 'sm' | 'md' | 'lg'
  disabled?: boolean
  children?: any
}

/** <Button variant="primary" size="md">Save</Button> */
export function Button(props: ButtonProps): WriterNode {
  const variantClass = props.variant ? `stdui-btn-${props.variant}` : ''
  const sizeClass = props.size ? `stdui-btn-${props.size}` : 'stdui-btn-md'
  return (
    <button
      type={props.type || 'submit'}
      disabled={props.disabled}
      class={`stdui-btn ${variantClass} ${sizeClass}`}
    >
      {props.children}
    </button>
  )
}

export interface BadgeProps {
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info'
  children?: any
}

/** <Badge variant="success">Active</Badge> */
export function Badge(props: BadgeProps): WriterNode {
  const variantClass = props.variant ? `stdui-badge-${props.variant}` : 'stdui-badge-default'
  return <span class={`stdui-badge ${variantClass}`}>{props.children}</span>
}

export interface CardProps {
  title?: string
  className?: string
  children?: any
}

/** <Card title="Summary">...content...</Card> */
export function Card(props: CardProps): WriterNode {
  return (
    <div class={`stdui-card ${props.className || ''}`}>
      {props.title && <div class="stdui-card-title">{props.title}</div>}
      <div class="stdui-card-body">{props.children}</div>
    </div>
  )
}

// ── Shared CSS ────────────────────────────────────────────────────────

const _STDUI_CSS = `
/* stdui base styles */
.stdui-grid{font-family:inherit;margin:1rem 0}
.stdui-grid-title{margin:0 0 .75rem;font-size:1.25rem;font-weight:600}
.stdui-grid-filters{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap;margin-bottom:1rem;padding:.75rem;background:#f8f9fa;border-radius:6px}
.stdui-grid-filter{display:flex;flex-direction:column;gap:.25rem}
.stdui-grid-filter label{font-size:.75rem;color:#666;font-weight:500}
.stdui-grid-filter input{padding:.35rem .5rem;border:1px solid #ddd;border-radius:4px;font-size:.85rem}
.stdui-grid-table{width:100%;border-collapse:collapse;border:1px solid #e0e0e0;border-radius:6px;overflow:hidden}
.stdui-grid-th{background:#f0f2f5;padding:.6rem .75rem;text-align:left;font-size:.8rem;font-weight:600;color:#444;border-bottom:2px solid #ddd;white-space:nowrap}
.stdui-grid-th-actions{width:80px;text-align:center}
.stdui-grid-sort{color:#444;text-decoration:none;cursor:pointer}
.stdui-grid-sort:hover{color:#667eea}
.stdui-sort-icon{font-size:.7rem}
.stdui-grid-check{text-align:center;width:40px}
.stdui-grid-row{border-bottom:1px solid #eee;transition:background .15s}
.stdui-grid-row:hover{background:#f5f7ff}
.stdui-grid-td{padding:.5rem .75rem;font-size:.85rem;border-bottom:1px solid #f0f0f0}
.stdui-grid-td-actions{display:flex;gap:.25rem;justify-content:center}
.stdui-grid-empty{text-align:center;padding:2rem;color:#999;font-style:italic}
.stdui-align-center{text-align:center}
.stdui-align-right{text-align:right}
.stdui-grid-inline-form{display:flex;gap:.25rem;align-items:center}
.stdui-grid-edit{padding:.25rem .4rem;border:1px solid #ddd;border-radius:3px;font-size:.8rem;min-width:60px}
.stdui-grid-edit:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 2px rgba(102,126,234,.2)}
.stdui-grid-action-form{display:inline}
.stdui-grid-add-form{display:flex;gap:.5rem;align-items:flex-end;flex-wrap:wrap;margin-top:1rem;padding:.75rem;background:#f0f2f5;border-radius:6px}
.stdui-grid-add-field{display:flex;flex-direction:column;gap:.2rem}
.stdui-grid-add-field label{font-size:.7rem;color:#666;font-weight:500}
.stdui-grid-add-field .stdui-input{padding:.3rem .5rem;font-size:.85rem}
.stdui-grid-pager{display:flex;justify-content:space-between;align-items:center;margin-top:.75rem;padding:.5rem 0}
.stdui-grid-info{font-size:.8rem;color:#666}
.stdui-grid-pages{display:flex;gap:.25rem;align-items:center}
.stdui-btn{display:inline-flex;align-items:center;justify-content:center;padding:.4rem .75rem;border:1px solid #ddd;border-radius:4px;background:#fff;color:#333;font-size:.85rem;cursor:pointer;text-decoration:none;transition:all .15s;line-height:1.2}
.stdui-btn:hover{background:#f0f2f5}
.stdui-btn-primary{background:#667eea;color:#fff;border-color:#667eea}
.stdui-btn-primary:hover{background:#5a6fd6}
.stdui-btn-danger{background:#dc3545;color:#fff;border-color:#dc3545}
.stdui-btn-danger:hover{background:#c82333}
.stdui-btn-ghost{background:transparent;border-color:transparent;color:#667eea}
.stdui-btn-ghost:hover{background:#f0f2ff}
.stdui-btn-active{background:#667eea;color:#fff;border-color:#667eea;pointer-events:none}
.stdui-btn-sm{padding:.25rem .5rem;font-size:.75rem}
.stdui-btn-xs{padding:.15rem .35rem;font-size:.7rem;border-radius:3px}
.stdui-btn-md{padding:.4rem .75rem;font-size:.85rem}
.stdui-btn-lg{padding:.6rem 1.25rem;font-size:1rem}
.stdui-form{max-width:600px}
.stdui-field{margin-bottom:1rem}
.stdui-field-check{display:flex;align-items:center;gap:.5rem}
.stdui-label{display:block;margin-bottom:.3rem;font-size:.85rem;font-weight:500;color:#333}
.stdui-label-check{font-size:.85rem;color:#333;cursor:pointer}
.stdui-input{width:100%;padding:.45rem .65rem;border:1px solid #ddd;border-radius:4px;font-size:.85rem;transition:border-color .15s,box-shadow .15s;box-sizing:border-box}
.stdui-input:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 3px rgba(102,126,234,.15)}
.stdui-input-error{border-color:#dc3545}
.stdui-input-error:focus{box-shadow:0 0 0 3px rgba(220,53,69,.15)}
.stdui-error{display:block;margin-top:.25rem;font-size:.75rem;color:#dc3545}
.stdui-check{width:1rem;height:1rem;cursor:pointer}
.stdui-badge{display:inline-block;padding:.15rem .5rem;border-radius:10px;font-size:.7rem;font-weight:600;letter-spacing:.02em}
.stdui-badge-default{background:#e9ecef;color:#495057}
.stdui-badge-success{background:#d4edda;color:#155724}
.stdui-badge-warning{background:#fff3cd;color:#856404}
.stdui-badge-danger{background:#f8d7da;color:#721c24}
.stdui-badge-info{background:#d1ecf1;color:#0c5460}
.stdui-card{background:#fff;border:1px solid #e0e0e0;border-radius:8px;overflow:hidden}
.stdui-card-title{padding:.75rem 1rem;font-size:1rem;font-weight:600;border-bottom:1px solid #eee;background:#fafbfc}
.stdui-card-body{padding:1rem}
`

/**
 * Global stdui CSS string — use in <style>{STDUI_CSS}</style> for backward compat.
 * For useCSS-based scoping, use <StduiStyle /> instead.
 */
export const STDUI_CSS = _STDUI_CSS

/**
 * StduiStyle — renders the shared stdui base CSS via useCSS (global mode).
 * Drop this once in your page layout instead of <style>{STDUI_CSS}</style>.
 * It produces a <style> tag with global (unscoped) class names.
 *
 * Optionally wraps children with a CSSMappingProvider so that
 * child components can use useCSSClasses() to reference stdui class names.
 */
export function StduiStyle(props?: { children?: any; provideMapping?: boolean }): WriterNode {
  const { classes, style, scopeId } = useCSS(_STDUI_CSS, { global: true })
  if (props?.provideMapping) {
    const mapping: CSSMapping = { scopeId, classes }
    return (
      <>
        {style}
        <CSSMappingProvider mapping={mapping} id="stdui">
          {props.children}
        </CSSMappingProvider>
      </>
    )
  }
  return style
}

// ── Tabs Component ─────────────────────────────────────────────────────

export interface TabsProps {
  /** Tab items — each has a label and content */
  items: { label: string; content: WriterNode }[]
  /** Query param name for active tab (default: "tab") */
  queryParam?: string
  /** Default active tab index (0-based) */
  defaultIndex?: number
  /** CSS class */
  className?: string
}

/**
 * Tabs — tabbed navigation with query-param state.
 *
 * <Tabs items={[
 *   { label: 'Profile', content: <Profile /> },
 *   { label: 'Settings', content: <Settings /> },
 * ]} />
 *
 * Active tab is driven by query param (default: ?tab=0).
 */
export function Tabs(props: TabsProps): WriterNode {
  const { items, queryParam = 'tab', defaultIndex = 0, className } = props
  const req = useRequest()
  const query = req.query || {}

  const activeIndex = Math.min(
    Math.max(parseInt(query[queryParam] as string) || defaultIndex, 0),
    items.length - 1
  )

  function tabUrl(index: number): string {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (k !== queryParam && v !== undefined && v !== '') {
        params.set(k, String(v))
      }
    }
    params.set(queryParam, String(index))
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  const { classes, style } = useCSS(`
    .tabs{font-family:inherit}
    .tabs-bar{display:flex;border-bottom:2px solid #e0e0e0;margin-bottom:1rem}
    .tabs-tab{padding:.5rem 1rem;cursor:pointer;text-decoration:none;color:#666;font-size:.85rem;font-weight:500;border-bottom:2px solid transparent;margin-bottom:-2px;transition:color .15s,border-color .15s}
    .tabs-tab:hover{color:#667eea}
    .tabs-tab-active{color:#667eea;border-bottom-color:#667eea;font-weight:600}
    .tabs-panel{padding:.5rem 0}
  `)

  return (
    <div class={`${classes.tabs} ${className || ''}`}>
      {style}
      <div class={classes['tabs-bar']}>
        {items.map((item, i) => (
          i === activeIndex
            ? <span class={`${classes['tabs-tab']} ${classes['tabs-tab-active']}`}>{item.label}</span>
            : <a href={tabUrl(i)} class={classes['tabs-tab']}>{item.label}</a>
        ))}
      </div>
      <div class={classes['tabs-panel']}>
        {items[activeIndex]?.content}
      </div>
    </div>
  )
}

// ── Accordion Component ────────────────────────────────────────────────

export interface AccordionItem {
  /** Section title */
  title: string
  /** Section content */
  content: WriterNode
  /** Is this item open by default? */
  open?: boolean
}

export interface AccordionProps {
  /** Accordion items */
  items: AccordionItem[]
  /** Query param prefix for open state (default: "acc") — ?acc_0=1&acc_2=1 */
  queryParam?: string
  /** Allow multiple items open at once? */
  multiple?: boolean
  /** CSS class */
  className?: string
}

/**
 * Accordion — collapsible sections with query-param state.
 *
 * <Accordion items={[
 *   { title: 'Section 1', content: <p>Content 1</p> },
 *   { title: 'Section 2', content: <p>Content 2</p>, open: true },
 * ]} />
 *
 * Open state driven by query params: ?acc_0=1&acc_2=1
 */
export function Accordion(props: AccordionProps): WriterNode {
  const { items, queryParam = 'acc', multiple = true, className } = props
  const req = useRequest()
  const query = req.query || {}

  function isOpen(index: number): boolean {
    if (query[`${queryParam}_${index}`]) return true
    return items[index]?.open ?? false
  }

  function toggleUrl(index: number): string {
    const params = new URLSearchParams()
    // Preserve existing non-accordion query params
    for (const [k, v] of Object.entries(query)) {
      if (!k.startsWith(queryParam) && v !== undefined && v !== '') {
        params.set(k, String(v))
      }
    }
    const currentlyOpen = isOpen(index)

    if (!multiple) {
      // Single mode: only toggle the clicked item
      if (!currentlyOpen) {
        params.set(`${queryParam}_${index}`, '1')
      }
    } else {
      // Multi mode: preserve other open states
      for (let i = 0; i < items.length; i++) {
        if (i === index) {
          if (!currentlyOpen) params.set(`${queryParam}_${i}`, '1')
        } else if (isOpen(i)) {
          params.set(`${queryParam}_${i}`, '1')
        }
      }
    }

    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  const { classes, style } = useCSS(`
    .accordion{font-family:inherit}
    .accordion-item{border:1px solid #e0e0e0;border-radius:6px;margin-bottom:.5rem;overflow:hidden}
    .accordion-header{display:flex;justify-content:space-between;align-items:center;padding:.75rem 1rem;background:#fafbfc;cursor:pointer;text-decoration:none;color:#333;font-weight:500;font-size:.9rem;transition:background .15s}
    .accordion-header:hover{background:#f0f2f5}
    .accordion-icon{font-size:.7rem;transition:transform .2s}
    .accordion-icon-open{transform:rotate(180deg)}
    .accordion-body{padding:1rem;border-top:1px solid #eee}
    .accordion-body-closed{display:none}
  `)

  return (
    <div class={`${classes.accordion} ${className || ''}`}>
      {style}
      {items.map((item, i) => {
        const open = isOpen(i)
        return (
          <div class={classes['accordion-item']}>
            <a href={toggleUrl(i)} class={classes['accordion-header']}>
              {item.title}
              <span class={`${classes['accordion-icon']} ${open ? classes['accordion-icon-open'] : ''}`}>▼</span>
            </a>
            <div class={`${classes['accordion-body']} ${!open ? classes['accordion-body-closed'] : ''}`}>
              {item.content}
            </div>
          </div>
        )
      })}
    </div>
  )
}

// ── Modal Component ────────────────────────────────────────────────────

export interface ModalProps {
  /** Modal title */
  title?: string
  /** Modal body content */
  children?: any
  /** Form action to close/submit the modal */
  action?: string
  /** Footer content (buttons, etc.) */
  footer?: WriterNode
  /** Is the modal open? (driven by query param or useState) */
  open?: boolean
  /** CSS class */
  className?: string
}

/**
 * Modal — dialog overlay.
 *
 * <Modal title="Confirm" action="/api/confirm" open={query.modal === '1'}>
 *   <p>Are you sure?</p>
 *   <Button variant="primary">Confirm</Button>
 * </Modal>
 *
 * Open state is typically controlled by the parent via query param or useState.
 */
export function Modal(props: ModalProps): WriterNode {
  const { title, children, action, footer, open = false, className } = props

  const { classes, style } = useCSS(`
    .modal-overlay{position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;z-index:1000}
    .modal-overlay-closed{display:none}
    .modal{background:#fff;border-radius:8px;box-shadow:0 4px 24px rgba(0,0,0,.15);max-width:500px;width:90%;max-height:80vh;display:flex;flex-direction:column}
    .modal-header{display:flex;justify-content:space-between;align-items:center;padding:.75rem 1rem;border-bottom:1px solid #eee;font-size:1rem;font-weight:600}
    .modal-close{background:none;border:none;font-size:1.2rem;cursor:pointer;color:#999;padding:.25rem .5rem;line-height:1}
    .modal-close:hover{color:#333}
    .modal-body{padding:1rem;overflow-y:auto;flex:1}
    .modal-footer{padding:.75rem 1rem;border-top:1px solid #eee;display:flex;justify-content:flex-end;gap:.5rem}
  `)

  if (!open) {
    return <div class={`${classes['modal-overlay-closed']}`}>{style}</div>
  }

  const closeUrl = (() => {
    const req = useRequest()
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(req.query || {})) {
      if (k !== 'modal' && v !== undefined && v !== '') {
        params.set(k, String(v))
      }
    }
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  })()

  const inner = (
    <div class={classes.modal}>
      <div class={classes['modal-header']}>
        {title || ''}
        <a href={closeUrl} class={classes['modal-close']}>✕</a>
      </div>
      <div class={classes['modal-body']}>{children}</div>
      {footer && <div class={classes['modal-footer']}>{footer}</div>}
    </div>
  )

  return (
    <div class={`${classes['modal-overlay']} ${className || ''}`}>
      {style}
      {action
        ? <form method="post" action={action}>{inner}</form>
        : inner
      }
    </div>
  )
}

// ── Wizard Component ────────────────────────────────────────────────────

export interface WizardStep {
  /** Step title */
  title: string
  /** Step content */
  content: WriterNode
}

export interface WizardProps {
  /** Wizard steps */
  steps: WizardStep[]
  /** Form action for final submission */
  action: string
  /** Query param name for current step (default: "step") */
  queryParam?: string
  /** CSS class */
  className?: string
}

/**
 * Wizard — multi-step form with back/next navigation.
 *
 * <Wizard
 *   action="/api/register"
 *   steps={[
 *     { title: 'Account', content: <AccountFields /> },
 *     { title: 'Profile', content: <ProfileFields /> },
 *     { title: 'Confirm', content: <ConfirmStep /> },
 *   ]}
 * />
 *
 * Current step driven by query param (default: ?step=0).
 */
export function Wizard(props: WizardProps): WriterNode {
  const { steps, action, queryParam = 'step', className } = props
  const req = useRequest()
  const query = req.query || {}

  const currentStep = Math.min(
    Math.max(parseInt(query[queryParam] as string) || 0, 0),
    steps.length - 1
  )
  const isFirst = currentStep === 0
  const isLast = currentStep === steps.length - 1

  function stepUrl(step: number): string {
    const params = new URLSearchParams()
    for (const [k, v] of Object.entries(query)) {
      if (k !== queryParam && v !== undefined && v !== '') {
        params.set(k, String(v))
      }
    }
    params.set(queryParam, String(step))
    const qs = params.toString()
    return qs ? `?${qs}` : ''
  }

  const { classes, style } = useCSS(`
    .wizard{font-family:inherit}
    .wizard-steps{display:flex;margin-bottom:1.5rem;border-bottom:1px solid #e0e0e0;padding-bottom:0}
    .wizard-step-indicator{flex:1;text-align:center;padding:.5rem;font-size:.8rem;color:#999;position:relative}
    .wizard-step-indicator-active{color:#667eea;font-weight:600}
    .wizard-step-indicator-done{color:#28a745}
    .wizard-step-num{display:inline-block;width:1.5rem;height:1.5rem;line-height:1.5rem;border-radius:50%;background:#e0e0e0;color:#666;font-size:.75rem;margin-right:.35rem;text-align:center}
    .wizard-step-num-active{background:#667eea;color:#fff}
    .wizard-step-num-done{background:#28a745;color:#fff}
    .wizard-content{margin-bottom:1.5rem}
    .wizard-actions{display:flex;justify-content:space-between;gap:.5rem}
  `)

  return (
    <div class={`${classes.wizard} ${className || ''}`}>
      {style}
      <form method="post" action={action}>
        <input type="hidden" name="_wizard_step" value={String(currentStep)} />

        {/* Step indicators */}
        <div class={classes['wizard-steps']}>
          {steps.map((step, i) => (
            <div class={`${classes['wizard-step-indicator']} ${i === currentStep ? classes['wizard-step-indicator-active'] : ''} ${i < currentStep ? classes['wizard-step-indicator-done'] : ''}`}>
              <span class={`${classes['wizard-step-num']} ${i === currentStep ? classes['wizard-step-num-active'] : ''} ${i < currentStep ? classes['wizard-step-num-done'] : ''}`}>{i < currentStep ? '✓' : String(i + 1)}</span>
              {step.title}
            </div>
          ))}
        </div>

        {/* Current step content */}
        <div class={classes['wizard-content']}>
          {steps[currentStep]?.content}
        </div>

        {/* Navigation */}
        <div class={classes['wizard-actions']}>
          {!isFirst ? (
            <a href={stepUrl(currentStep - 1)} class="stdui-btn stdui-btn-ghost">‹ Back</a>
          ) : <span />}
          {isLast ? (
            <button type="submit" class="stdui-btn stdui-btn-primary">Submit</button>
          ) : (
            <a href={stepUrl(currentStep + 1)} class="stdui-btn stdui-btn-primary">Next ›</a>
          )}
        </div>
      </form>
    </div>
  )
}

// ── Dropdown Component ──────────────────────────────────────────────────

export interface DropdownOption {
  value: string
  label: string
}

export interface DropdownProps {
  /** Dropdown name for form submission */
  name: string
  /** Label */
  label?: string
  /** Options */
  options: DropdownOption[]
  /** Currently selected value */
  value?: string
  /** Placeholder text */
  placeholder?: string
  /** Form action for selection (POST) */
  action?: string
  /** Error message */
  error?: string
  /** Required? */
  required?: boolean
  /** CSS class */
  className?: string
}

/**
 * Dropdown — select menu with optional form-based selection.
 *
 * <Dropdown
 *   name="category"
 *   label="Category"
 *   options={[{value:'tech',label:'Tech'},{value:'biz',label:'Business'}]}
 *   action="/api/filter"
 * />
 *
 * When action is set, selection triggers a form POST.
 * Without action, renders as a standard <select>.
 */
export function Dropdown(props: DropdownProps): WriterNode {
  const { name, label, options, value, placeholder, action, error, required, className } = props

  const { classes, style } = useCSS(`
    .dropdown{position:relative;margin-bottom:1rem}
    .dropdown-label{display:block;margin-bottom:.3rem;font-size:.85rem;font-weight:500;color:#333}
    .dropdown-select{width:100%;padding:.45rem .65rem;border:1px solid #ddd;border-radius:4px;font-size:.85rem;transition:border-color .15s,box-shadow .15s;box-sizing:border-box;appearance:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M6 8L1 3h10z' fill='%23666'/%3E%3C/svg%3E") no-repeat right .65rem center;padding-right:2rem}
    .dropdown-select:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 3px rgba(102,126,234,.15)}
    .dropdown-error{border-color:#dc3545}
    .dropdown-error:focus{box-shadow:0 0 0 3px rgba(220,53,69,.15)}
    .dropdown-errmsg{display:block;margin-top:.25rem;font-size:.75rem;color:#dc3545}
    .dropdown-form{display:inline}
  `)

  const selectEl = (
    <select
      name={name}
      id={name}
      required={required}
      class={`${classes['dropdown-select']} ${error ? classes['dropdown-error'] : ''}`}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(opt => (
        <option value={opt.value} selected={value === opt.value}>{opt.label}</option>
      ))}
    </select>
  )

  const inner = (
    <div class={`${classes.dropdown} ${className || ''}`}>
      {style}
      {label && <label for={name} class={classes['dropdown-label']}>{label}</label>}
      {action
        ? <form method="post" action={action} class={classes['dropdown-form']}>{selectEl}</form>
        : selectEl
      }
      {error && <span class={classes['dropdown-errmsg']}>{error}</span>}
    </div>
  )

  return inner
}
