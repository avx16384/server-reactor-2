/**
 * Dropdown — select menu with optional onChange callback.
 *
 * Uses sidecar mechanism (useAction) for selection changes — NO form POST.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { useCSS, Partial } from 'server-reactor-stdlib'
import type { DropdownProps } from './types.js'
import { useDropdownModel } from './input-model.js'

type DropdownBodyProps = DropdownProps & { __partialPath: string }

/**
 * Dropdown — select menu with optional onChange callback.
 *
 * <Dropdown
 *   name="category"
 *   label="Category"
 *   options={[{value:'tech',label:'Tech'},{value:'biz',label:'Business'}]}
 *   onChange={(value) => { ... }}
 * />
 *
 * When onChange is set, selection triggers a sidecar callback.
 * Without onChange, renders as a standard <select>.
 */
export function Dropdown(props: DropdownProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/dropdown/${props.name || 'select'}`) : ''
  if (partialPath) {
    useIsland(partialPath, {
      render: () => <DropdownBody {...props} __partialPath={partialPath} />,
    })
  }
  const el = <DropdownBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function DropdownBody(props: DropdownBodyProps): WriterNode {
  const { name, label, options, value, placeholder, onChange, error, required, className } = props
  const model = props.model || useDropdownModel({ options, value, onChange })

  const { classes, style } = useCSS(`
    .dropdown{position:relative;margin-bottom:1rem}
    .dropdown-label{display:block;margin-bottom:.3rem;font-size:.85rem;font-weight:500;color:#333}
    .dropdown-select{width:100%;padding:.45rem .65rem;border:1px solid #ddd;border-radius:4px;font-size:.85rem;transition:border-color .15s,box-shadow .15s;box-sizing:border-box;appearance:none;background:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 12 12'%3E%3Cpath d='M6 8L1 3h10z' fill='%23666'/%3E%3C/svg%3E") no-repeat right .65rem center;padding-right:2rem}
    .dropdown-select:focus{border-color:#667eea;outline:none;box-shadow:0 0 0 3px rgba(102,126,234,.15)}
    .dropdown-error{border-color:#dc3545}
    .dropdown-error:focus{box-shadow:0 0 0 3px rgba(220,53,69,.15)}
    .dropdown-errmsg{display:block;margin-top:.25rem;font-size:.75rem;color:#dc3545}
  `)

  return (
    <div class={`${classes.dropdown} ${className || ''}`}>
      {style}
      {label && <label for={name} class={classes['dropdown-label']}>{label}</label>}
      <select
        name={name}
        id={name}
        required={required}
        class={`${classes['dropdown-select']} ${error ? classes['dropdown-error'] : ''}`}
        onChange={model.hasChange ? model.handleChange : undefined}
      >
        {placeholder && <option value="">{placeholder}</option>}
        {model.options.map(opt => (
          <option value={opt.value} selected={model.value === opt.value}>{opt.label}</option>
        ))}
      </select>
      {error && <span class={classes['dropdown-errmsg']}>{error}</span>}
    </div>
  )
}
