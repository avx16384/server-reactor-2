/**
 * Content components — Comment, DescriptionList, EmptyState, Timeline.
 *
 * Comment wires reply/like/delete buttons through the sidecar (useAction).
 *
 * DescriptionList renders key/value pairs. When an item is editable, the
 * Partial island re-renders in edit mode when its query param is flipped on;
 * the Save button fires the sidecar onSave handler with the new value
 * (extracted client-side via useParameterizedEventHandler's argExpr) and
 * patches the query param back to view mode.
 *
 * EmptyState renders an icon, title, description, and an optional action
 * button bound through the sidecar.
 *
 * Timeline renders a vertical list of items. When categories are provided,
 * the filter chips patch a query param so the Partial island re-renders
 * showing only the matching items.
 */

import {
  useAction,
  useIsland,
  useParameterizedEventHandler,
  useSimpleRequest,
  useTriggerQueryPatch,
  type WriterNode,
} from 'server-reactor'
import { Partial } from 'server-reactor-stdlib'
import type {
  CommentProps,
  DescriptionListItem,
  DescriptionListProps,
  EmptyStateProps,
  TimelineItem,
  TimelineProps,
} from './types.js'

type DescriptionListBodyProps = DescriptionListProps & { __partialPath: string }
type TimelineBodyProps = TimelineProps & { __partialPath: string }

// ── Comment ────────────────────────────────────────────────────────────

/**
 * Comment — single comment with avatar, author, timestamp, content, and
 * optional reply/like/delete action buttons (sidecar).
 */
export function Comment(props: CommentProps): WriterNode {
  const { author, avatar, initials, timestamp, content, children, className } = props

  const replyHandler = useAction(() => {
    if (props.onReply) return props.onReply()
  })
  const likeHandler = useAction(() => {
    if (props.onLike) return props.onLike()
  })
  const deleteHandler = useAction(() => {
    if (props.onDelete) return props.onDelete()
  })

  // Resolve initials for the avatar bubble.
  const computedInitials = initials
    || String(author).trim().split(/\s+/).slice(0, 2).map(part => part[0]?.toUpperCase() || '').join('')

  return (
    <article class={`stdui-comment ${className || ''}`}>
      <div class="stdui-comment-avatar">
        {avatar
          ? <img src={avatar} alt={author} class="stdui-comment-avatar-img" />
          : <span class="stdui-comment-avatar-initials">{computedInitials}</span>}
      </div>
      <div class="stdui-comment-body">
        <header class="stdui-comment-header">
          <span class="stdui-comment-author">{author}</span>
          {timestamp && <time class="stdui-comment-time">{timestamp}</time>}
        </header>
        <div class="stdui-comment-content">{content}</div>
        <footer class="stdui-comment-actions">
          {props.onReply && (
            <button type="button" class="stdui-comment-action" onClick={replyHandler}>Reply</button>
          )}
          {props.onLike && (
            <button type="button" class="stdui-comment-action" onClick={likeHandler}>Like</button>
          )}
          {props.onDelete && (
            <button type="button" class="stdui-comment-action stdui-comment-action-danger" onClick={deleteHandler}>Delete</button>
          )}
        </footer>
        {children && <div class="stdui-comment-children">{children}</div>}
      </div>
    </article>
  )
}

// ── DescriptionList ────────────────────────────────────────────────────

/**
 * DescriptionList — key/value pairs with optional inline editing.
 *
 * When an item is marked editable, clicking "Edit" patches the query param
 * `<list>_edit_<index>` to "1", re-rendering the Partial island in edit mode.
 * The Save button fires a parameterized sidecar handler whose argExpr reads
 * the textarea value client-side, then patches the query param back to view
 * mode. Cancel just patches the query param without invoking onSave.
 */
export function DescriptionList(props: DescriptionListProps): WriterNode {
  const partialPath = props.islandPath || '/stdui/description-list'
  useIsland(partialPath, {
    render: () => <DescriptionListBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <DescriptionListBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function DescriptionListBody(props: DescriptionListBodyProps): WriterNode {
  const { items, inline, className } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const ns = `dl_edit_`

  function isEditing(index: number): boolean {
    return query[`${ns}${index}`] === '1'
  }
  function startEdit(index: number): void {
    patchQuery({ [`${ns}${index}`]: '1' })
  }
  function cancelEdit(index: number): void {
    patchQuery({ [`${ns}${index}`]: null })
  }

  return (
    <dl class={`stdui-descriptionlist ${inline ? 'stdui-descriptionlist-inline' : ''} ${className || ''}`}>
      {items.map((item, index) => (
        <DescriptionListRow
          item={item}
          index={index}
          editing={isEditing(index)}
          partialPath={props.__partialPath}
          onStartEdit={() => startEdit(index)}
          onCancelEdit={() => cancelEdit(index)}
        />
      ))}
    </dl>
  )
}

function DescriptionListRow(props: {
  item: DescriptionListItem
  index: number
  editing: boolean
  partialPath: string
  onStartEdit: () => void
  onCancelEdit: () => void
}): WriterNode {
  const { item, index, editing } = props
  const patchQuery = useTriggerQueryPatch()
  const textareaId = `stdui-dl-edit-${index}`

  // Sidecar save handler — argExpr reads the textarea value client-side.
  const saveHandler = useParameterizedEventHandler(
    (value: any) => {
      const text = String(value ?? '')
      patchQuery({ [`dl_edit_${index}`]: null })
      if (item.onSave) return item.onSave(text)
    },
    [],
    { argExpr: `document.getElementById(${JSON.stringify(textareaId)}).value` },
  )

  if (editing) {
    return (
      <div class="stdui-descriptionlist-row stdui-descriptionlist-row-editing">
        <dt class="stdui-descriptionlist-term">{item.term}</dt>
        <dd class="stdui-descriptionlist-desc">
          <textarea id={textareaId} class="stdui-input stdui-descriptionlist-textarea" rows={2}>
            {item.description}
          </textarea>
          <div class="stdui-descriptionlist-edit-actions">
            <button type="button" class="stdui-btn stdui-btn-sm stdui-btn-primary" onClick={saveHandler}>Save</button>
            <button type="button" class="stdui-btn stdui-btn-sm stdui-btn-ghost" onClick={props.onCancelEdit}>Cancel</button>
          </div>
        </dd>
      </div>
    )
  }

  return (
    <div class="stdui-descriptionlist-row">
      <dt class="stdui-descriptionlist-term">{item.term}</dt>
      <dd class="stdui-descriptionlist-desc">
        {item.description}
        {item.editable && (
          <button
            type="button"
            class="stdui-descriptionlist-edit"
            aria-label={`Edit ${item.term}`}
            onClick={props.onStartEdit}
          >Edit</button>
        )}
      </dd>
    </div>
  )
}

// ── EmptyState ─────────────────────────────────────────────────────────

/**
 * EmptyState — placeholder shown when there is no content. The optional
 * action button is wired through the sidecar (useAction).
 */
export function EmptyState(props: EmptyStateProps): WriterNode {
  const { icon = '⊘', title, description, actionLabel, className } = props

  const actionHandler = useAction(() => {
    if (props.onAction) return props.onAction()
  })

  return (
    <div class={`stdui-emptystate ${className || ''}`} role="status">
      {icon && <div class="stdui-emptystate-icon" aria-hidden="true">{icon}</div>}
      <div class="stdui-emptystate-title">{title}</div>
      {description && <div class="stdui-emptystate-desc">{description}</div>}
      {actionLabel && props.onAction && (
        <button type="button" class="stdui-btn stdui-btn-primary" onClick={actionHandler}>{actionLabel}</button>
      )}
    </div>
  )
}

// ── Timeline ───────────────────────────────────────────────────────────

/**
 * Timeline — vertical list of items with optional category filtering.
 *
 * When `categories` is provided, the filter chips patch the query param
 * `tl_filter` (or the custom `queryParam`) so the Partial island re-renders
 * showing only items whose `category` matches.
 */
export function Timeline(props: TimelineProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/timeline/${encodeURIComponent(props.queryParam || 'tl_filter')}`
  useIsland(partialPath, {
    render: () => <TimelineBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <TimelineBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function TimelineBody(props: TimelineBodyProps): WriterNode {
  const { items, categories, className } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const queryParam = props.queryParam || 'tl_filter'
  const pp = `, '${props.__partialPath}'`
  const activeCategory = (query[queryParam] as string) || ''

  function matches(item: TimelineItem): boolean {
    if (!activeCategory) return true
    return item.category === activeCategory
  }

  return (
    <div class={`stdui-timeline ${className || ''}`}>
      {categories && categories.length > 0 && (
        <div class="stdui-timeline-filters" role="tablist">
          <button
            type="button"
            class={`stdui-timeline-filter ${!activeCategory ? 'stdui-timeline-filter-active' : ''}`}
            onclick={`__rc.patch({${JSON.stringify(queryParam)}: null}${pp})`}
          >All</button>
          {categories.map(cat => (
            <button
              type="button"
              class={`stdui-timeline-filter ${activeCategory === cat ? 'stdui-timeline-filter-active' : ''}`}
              onclick={`__rc.patch({${JSON.stringify(queryParam)}: ${JSON.stringify(cat)}}${pp})`}
            >{cat}</button>
          ))}
        </div>
      )}
      <ol class="stdui-timeline-items">
        {items.filter(matches).map((item, index) => (
          <li class="stdui-timeline-item" data-category={item.category}>
            <div class="stdui-timeline-marker">
              <span class="stdui-timeline-dot" aria-hidden="true">{item.icon || '●'}</span>
              {index < items.length - 1 && <span class="stdui-timeline-line" aria-hidden="true" />}
            </div>
            <div class="stdui-timeline-content">
              <div class="stdui-timeline-header">
                <span class="stdui-timeline-title">{item.title}</span>
                {item.time && <time class="stdui-timeline-time">{item.time}</time>}
              </div>
              {item.content && <div class="stdui-timeline-body">{item.content}</div>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
