import { type WriterNode } from 'server-reactor'
import type {
  ButtonProps, TabsProps, AccordionProps, FormProps,
  TextInputProps, SelectProps, LayoutProps, PanelProps,
  BadgeProps, TreeViewProps, WizardProps, TreeNode,
} from './types.js'

export function Button(props: ButtonProps): WriterNode {
  const cls = `coreui-btn coreui-btn-${props.variant || 'primary'} coreui-btn-${props.size || 'md'} ${props.className || ''}`
  if (props.href) {
    return <a href={props.href} class={cls}>{props.label}</a>
  }
  return <button type="button" class={cls}>{props.label}</button>
}

export function Tabs(props: TabsProps): WriterNode {
  return (
    <div class={`coreui-tabs ${props.className || ''}`}>
      <ul class="coreui-tab-list">
        {props.tabs.map(tab => (
          <li class={tab.key === props.activeKey ? 'active' : undefined}>
            <a href={tab.href}>{tab.label}</a>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Accordion(props: AccordionProps): WriterNode {
  return (
    <div class={`coreui-accordion ${props.className || ''}`}>
      {props.items.map((item, i) => (
        <details open={i === 0}>
          <summary>{item.summary}</summary>
          <div class="coreui-accordion-content">{item.content}</div>
        </details>
      ))}
    </div>
  )
}

export function Form(props: FormProps): WriterNode {
  return (
    <form action={props.action} method={props.method || 'POST'} class={`coreui-form ${props.className || ''}`}>
      {props.children}
    </form>
  )
}

export function TextInput(props: TextInputProps): WriterNode {
  return (
    <div class="coreui-field">
      {props.label && <label for={props.name}>{props.label}</label>}
      <input
        type={props.type || 'text'}
        name={props.name}
        id={props.name}
        value={props.value || ''}
        placeholder={props.placeholder}
        required={props.required}
        class={props.className}
      />
    </div>
  )
}

export function Select(props: SelectProps): WriterNode {
  return (
    <div class="coreui-field">
      {props.label && <label for={props.name}>{props.label}</label>}
      <select name={props.name} id={props.name} required={props.required} class={props.className}>
        {props.options.map(opt => (
          <option value={opt.value} selected={opt.value === props.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  )
}

export function Layout(props: LayoutProps): WriterNode {
  const dir = props.direction || 'column'
  const style = `display: ${dir === 'grid' ? 'grid' : 'flex'}; flex-direction: ${dir === 'row' ? 'row' : 'column'}; ${props.gap ? `gap: ${props.gap};` : ''}`
  return (
    <div class={`coreui-layout coreui-layout-${dir} ${props.className || ''}`} style={style}>
      {props.children}
    </div>
  )
}

export function Panel(props: PanelProps): WriterNode {
  return (
    <div class={`coreui-panel ${props.className || ''}`}>
      {props.title && <h3 class="coreui-panel-title">{props.title}</h3>}
      <div class="coreui-panel-body">{props.children}</div>
    </div>
  )
}

export function Badge(props: BadgeProps): WriterNode {
  return <span class={`coreui-badge coreui-badge-${props.variant || 'default'}`}>{props.label}</span>
}

export function TreeView(props: TreeViewProps): WriterNode {
  function renderNodes(nodes: TreeNode[]): WriterNode {
    return (
      <ul>
        {nodes.map(node => (
          <li>
            {node.href ? <a href={node.href}>{node.label}</a> : <span>{node.label}</span>}
            {node.children && node.children.length > 0 && renderNodes(node.children)}
          </li>
        ))}
      </ul>
    )
  }
  return <div class={`coreui-treeview ${props.className || ''}`}>{renderNodes(props.nodes)}</div>
}

export function Wizard(props: WizardProps): WriterNode {
  return (
    <div class={`coreui-wizard ${props.className || ''}`}>
      <ol class="coreui-wizard-steps">
        {props.steps.map((step, i) => (
          <li class={i === props.currentStep ? 'active' : i < props.currentStep ? 'done' : undefined}>
            <a href={step.href}>
              <span class="coreui-wizard-num">{i + 1}</span>
              <span class="coreui-wizard-label">{step.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </div>
  )
}
