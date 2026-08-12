/**
 * Accordion — collapsible sections with query-param state.
 */

import { useIsland, type WriterNode } from 'server-reactor'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { AccordionProps } from './types.js'
import { useAccordionModel } from './accordion-model.js'

type AccordionBodyProps = AccordionProps & { __partialPath: string }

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
  const queryParam = props.queryParam || 'acc'
  const partialPath = props.islandPath || `/stdui/accordion/${queryParam}`
  useIsland(partialPath, {
    render: () => <AccordionBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <AccordionBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function AccordionBody(props: AccordionBodyProps): WriterNode {
  const { items, queryParam = 'acc', multiple = true, className } = props
  const model = props.model || useAccordionModel({ items, queryParam, multiple })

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
      {model.items.map((item, i) => {
        const open = model.isOpen(i)
        return (
          <div class={classes['accordion-item']}>
            <button type="button" onClick={() => model.toggle(i)} class={classes['accordion-header']}>
              {item.title}
              <span class={`${classes['accordion-icon']} ${open ? classes['accordion-icon-open'] : ''}`}>▼</span>
            </button>
            <div class={`${classes['accordion-body']} ${!open ? classes['accordion-body-closed'] : ''}`}>
              {item.content}
            </div>
          </div>
        )
      })}
    </div>
  )
}
