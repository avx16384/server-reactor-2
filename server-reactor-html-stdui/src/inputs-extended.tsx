/**
 * Extended input components — SearchInput, FileUpload, RatingStars.
 *
 * SearchInput uses a debounced sidecar onSearch callback. The debounce timer
 * lives in a rendered <script> block — after the delay it clicks a hidden
 * trigger button whose onClick is the sidecar handler. The current input
 * value is extracted client-side via useParameterizedEventHandler's argExpr.
 *
 * FileUpload renders a drag-drop area + file list. The file input's onChange
 * is a parameterized sidecar handler whose argExpr gathers FileList metadata
 * into an array on the client before invoking the server-side onUpload.
 *
 * RatingStars is a star-icon variant of Rating (which uses +/-). Hover
 * preview is purely client-side CSS via :hover; selection patches the query
 * param and triggers an optional sidecar onChange.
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
  FileUploadProps,
  RatingStarsProps,
  SearchInputProps,
  UploadedFile,
} from './types.js'

type SearchInputBodyProps = SearchInputProps & { __partialPath: string }
type FileUploadBodyProps = FileUploadProps & { __partialPath: string }
type RatingStarsBodyProps = RatingStarsProps & { __partialPath: string }

// ── SearchInput ────────────────────────────────────────────────────────

/**
 * SearchInput — search box with debounced sidecar onSearch.
 *
 * The debounce timer is rendered as an inline <script>. After the delay it
 * clicks a hidden trigger button whose onClick is the sidecar handler. The
 * handler's argExpr reads the current input value client-side, so the
 * server-side onSearch receives the latest query string. The clear button
 * is a separate sidecar handler that wipes the query param and calls onClear.
 */
export function SearchInput(props: SearchInputProps): WriterNode {
  const partialPath = (props.onSearch || props.onClear) ? (props.islandPath || `/stdui/search/${encodeURIComponent(props.name)}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <SearchInputBody {...props} __partialPath={partialPath} /> })
  }
  const el = <SearchInputBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function SearchInputBody(props: SearchInputBodyProps): WriterNode {
  const { name, placeholder, className, debounceMs = 300 } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const valueParam = props.queryParam || name

  const fromQuery = query[valueParam] as string | undefined
  const value = fromQuery ?? props.value ?? ''

  const inputId = `stdui-search-input-${name}`
  const triggerId = `stdui-search-trigger-${name}`

  // Sidecar search handler — receives the debounced value via argExpr.
  // The argExpr is evaluated client-side when the trigger button is clicked.
  const searchHandler = useParameterizedEventHandler(
    (q: any) => {
      const text = String(q ?? '')
      patchQuery({ [valueParam]: text || null })
      if (props.onSearch) return props.onSearch(text)
    },
    [],
    { argExpr: `document.getElementById(${JSON.stringify(inputId)}).value` },
  )

  // Sidecar clear handler — wipes the query param and fires onClear.
  const clearHandler = useAction(() => {
    patchQuery({ [valueParam]: null })
    if (props.onClear) return props.onClear()
  })

  // Inline debounce script: on each 'input' event, reset the timer; when it
  // fires, click the hidden trigger button. The framework-generated onClick
  // on the trigger button extracts the input value via argExpr and invokes
  // the sidecar handler.
  const debounceScript = props.onSearch
    ? <script dangerouslySetInnerHTML={{ __html: `
(function () {
  var el = document.getElementById(${JSON.stringify(inputId)});
  var trigger = document.getElementById(${JSON.stringify(triggerId)});
  if (!el || !trigger || el.dataset.stduiSearch === '1') return;
  el.dataset.stduiSearch = '1';
  var t = null;
  var delay = ${Number(debounceMs) || 0};
  el.addEventListener('input', function () {
    if (t) clearTimeout(t);
    t = setTimeout(function () { trigger.click(); }, delay);
  });
})();
      ` }} />
    : null

  return (
    <div class={`stdui-search ${className || ''}`}>
      <span class="stdui-search-icon" aria-hidden="true">🔍</span>
      <input
        id={inputId}
        type="search"
        name={name}
        value={value}
        placeholder={placeholder || 'Search…'}
        class="stdui-input stdui-search-input"
        autoComplete="off"
      />
      {value && (
        <button
          type="button"
          class="stdui-search-clear"
          aria-label="Clear search"
          onClick={clearHandler}
        >×</button>
      )}
      {/* Hidden trigger button — the framework wires its onClick to the
          sidecar searchHandler. The debounce script clicks it after delay. */}
      <button
        id={triggerId}
        type="button"
        class="stdui-search-trigger"
        aria-hidden="true"
        tabIndex={-1}
        onClick={searchHandler}
      >search</button>
      {debounceScript}
    </div>
  )
}

// ── FileUpload ─────────────────────────────────────────────────────────

/**
 * FileUpload — drag-drop area + file list with sidecar onUpload/onRemove.
 *
 * The drop area is a <label> wrapping a hidden <input type="file">. The
 * input's onChange is a parameterized sidecar handler whose argExpr gathers
 * FileList metadata into an array on the client before invoking the
 * server-side onUpload handler.
 */
export function FileUpload(props: FileUploadProps): WriterNode {
  const partialPath = (props.onUpload || props.onRemove) ? (props.islandPath || `/stdui/fileupload/${encodeURIComponent(props.name)}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <FileUploadBody {...props} __partialPath={partialPath} /> })
  }
  const el = <FileUploadBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function FileUploadBody(props: FileUploadBodyProps): WriterNode {
  const { name, label, multiple, accept, files = [], className } = props

  const inputId = `stdui-file-input-${name}`

  // Sidecar upload handler — argExpr gathers FileList metadata on the client.
  const uploadHandler = useParameterizedEventHandler(
    (list: any) => {
      if (props.onUpload) {
        const arr: UploadedFile[] = Array.isArray(list) ? list.map((f: any) => ({
          name: String(f?.name ?? ''),
          size: typeof f?.size === 'number' ? f.size : undefined,
          type: typeof f?.type === 'string' ? f.type : undefined,
          status: 'pending' as const,
        })) : []
        return props.onUpload(arr)
      }
    },
    [],
    {
      argExpr: `(function(){var el=document.getElementById(${JSON.stringify(inputId)});if(!el||!el.files)return[];var out=[];for(var i=0;i<el.files.length;i++){var f=el.files[i];out.push({name:f.name,size:f.size,type:f.type})}return out})()`,
    },
  )

  // Sidecar remove handler — receives the file name to remove.
  const removeHandler = useAction((fileName: any) => {
    const file = files.find(f => f.name === String(fileName || ''))
    if (file && props.onRemove) return props.onRemove(file)
  })

  return (
    <div class={`stdui-fileupload ${className || ''}`}>
      {label && <label for={inputId} class="stdui-label">{label}</label>}
      <label class="stdui-fileupload-dropzone" for={inputId}>
        <input
          id={inputId}
          type="file"
          name={name}
          multiple={multiple}
          accept={accept}
          class="stdui-fileupload-input"
          onChange={props.onUpload ? uploadHandler : undefined}
        />
        <span class="stdui-fileupload-icon" aria-hidden="true">⬆</span>
        <span class="stdui-fileupload-text">Drag files here or click to select{multiple ? ' (multiple)' : ''}</span>
      </label>
      {files.length > 0 && (
        <ul class="stdui-fileupload-list">
          {files.map((file) => (
            <li class={`stdui-fileupload-item stdui-fileupload-item-${file.status || 'done'}`}>
              <span class="stdui-fileupload-name">{file.name}</span>
              {typeof file.size === 'number' && (
                <span class="stdui-fileupload-size">{formatBytes(file.size)}</span>
              )}
              <span class="stdui-fileupload-status">{file.status || 'done'}</span>
              {props.onRemove && (
                <button
                  type="button"
                  class="stdui-fileupload-remove"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => removeHandler(file.name)}
                >×</button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

// ── RatingStars ────────────────────────────────────────────────────────

function range(start: number, end: number): number[] {
  const out: number[] = []
  for (let value = start; value <= end; value++) out.push(value)
  return out
}

/**
 * RatingStars — star-icon rating with hover preview + sidecar onChange.
 *
 * The hover preview is pure CSS via :hover on sibling buttons. Selection
 * patches the query param and triggers the optional sidecar onChange.
 */
export function RatingStars(props: RatingStarsProps): WriterNode {
  const partialPath = props.onChange ? (props.islandPath || `/stdui/ratingstars/${encodeURIComponent(props.name || 'rating')}`) : ''
  if (partialPath) {
    useIsland(partialPath, { render: () => <RatingStarsBody {...props} __partialPath={partialPath} /> })
  }
  const el = <RatingStarsBody {...props} __partialPath={partialPath} />
  return partialPath ? <Partial path={partialPath}>{el}</Partial> : el
}

function RatingStarsBody(props: RatingStarsBodyProps): WriterNode {
  const { name = 'rating', className, size = 'md' } = props
  const req = useSimpleRequest()
  const query = req.query || {}
  const patchQuery = useTriggerQueryPatch()
  const max = Math.max(1, Math.floor(props.max || 5))
  const fallbackValue = Math.min(Math.max(Math.floor(props.value || 0), 0), max)
  const queryParam = props.queryParam || name
  const queryValue = Number.parseInt(String(query[queryParam] || ''), 10)
  const value = Math.min(Math.max(Number.isFinite(queryValue) ? queryValue : fallbackValue, 0), max)
  const label = props.label || 'Rating'
  const disabled = !!props.disabled

  function setValue(next: number): void | Promise<void> {
    const safe = Math.min(Math.max(Math.floor(next), 0), max)
    patchQuery({ [queryParam]: safe === fallbackValue ? null : safe })
    if (props.onChange) return props.onChange(safe)
  }

  return (
    <span class={`stdui-ratingstars stdui-ratingstars-${size} ${className || ''}`} role="radiogroup" aria-label={label}>
      {range(1, max).map(itemValue => (
        <button
          type="button"
          role="radio"
          aria-checked={itemValue <= value ? 'true' : 'false'}
          aria-label={`${label} ${itemValue} of ${max}`}
          disabled={disabled}
          class={`stdui-ratingstars-item${itemValue <= value ? ' stdui-ratingstars-item-active' : ''}`}
          onClick={() => setValue(itemValue)}
        >
          <span aria-hidden="true" class="stdui-ratingstars-star">★</span>
        </button>
      ))}
      <span class="stdui-ratingstars-value">{value}/{max}</span>
    </span>
  )
}
