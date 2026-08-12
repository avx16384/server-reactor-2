/**
 * RichTextEditor + MarkdownEditor — contenteditable-based editors.
 *
 * Formatting runs entirely in the browser via useClientFunction
 * (document.execCommand). The resulting HTML/markdown is reported back to
 * the server through the sidecar __rc() protocol on blur/input so onChange
 * handlers run server-side without a full page reload.
 */

import {
  useIsland,
  useParameterizedEventHandler,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { RichTextEditorProps, MarkdownEditorProps } from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

// ── Shared editor CSS ─────────────────────────────────────────────────

const EDITOR_CSS = `
.stdui-stream-rt{font-family:inherit;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#fff}
.stdui-stream-rt-toolbar{display:flex;flex-wrap:wrap;gap:.15rem;padding:.4rem .5rem;border-bottom:1px solid #e2e8f0;background:#f8fafc}
.stdui-stream-rt-btn{min-width:2rem;height:1.9rem;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#334155;cursor:pointer;font-size:.78rem;padding:0 .4rem}
.stdui-stream-rt-btn:hover{background:#eef2ff;border-color:#94a3b8}
.stdui-stream-rt-btn.active{background:#e0f2fe;border-color:#0ea5e9;color:#0369a1}
.stdui-stream-rt-content{min-height:180px;padding:.8rem;outline:none;font-size:.88rem;line-height:1.6;color:#0f172a;overflow:auto}
.stdui-stream-rt-content:empty::before{content:attr(data-placeholder);color:#94a3b8}
.stdui-stream-rt-content:focus{box-shadow:inset 0 0 0 2px rgba(14,165,233,.25)}
.stdui-stream-md{display:grid;grid-template-columns:1fr 1fr;gap:0;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;background:#fff;font-family:inherit;min-height:260px}
.stdui-stream-md-pane{border-right:1px solid #e2e8f0}
.stdui-stream-md-pane:last-child{border-right:0}
.stdui-stream-md-label{font-size:.68rem;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.04em;padding:.3rem .6rem;background:#f8fafc;border-bottom:1px solid #e2e8f0}
.stdui-stream-md-textarea{width:100%;box-sizing:border-box;border:0;outline:none;resize:none;padding:.7rem;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.8rem;line-height:1.6;color:#0f172a;min-height:230px}
.stdui-stream-md-preview{padding:.7rem;font-size:.85rem;line-height:1.65;color:#0f172a;overflow:auto;min-height:230px}
.stdui-stream-md-preview h1{font-size:1.25rem;margin:.4rem 0}
.stdui-stream-md-preview h2{font-size:1.1rem;margin:.4rem 0}
.stdui-stream-md-preview h3{font-size:1rem;margin:.35rem 0}
.stdui-stream-md-preview pre{background:#0f172a;color:#e2e8f0;border-radius:6px;padding:.6rem;overflow:auto;font-size:.75rem}
.stdui-stream-md-preview code{background:#f1f5f9;border-radius:4px;padding:.05rem .3rem;font-size:.78rem}
.stdui-stream-md-preview pre code{background:transparent;padding:0}
.stdui-stream-md-preview blockquote{border-left:3px solid #cbd5e1;margin:.4rem 0;padding:.1rem .8rem;color:#475569}
.stdui-stream-md-preview table{border-collapse:collapse;margin:.4rem 0}
.stdui-stream-md-preview th,.stdui-stream-md-preview td{border:1px solid #e2e8f0;padding:.3rem .5rem;font-size:.78rem}
`

// ── RichTextEditor ────────────────────────────────────────────────────

type RichTextBodyProps = RichTextEditorProps & { __partialPath: string }

export function RichTextEditor(props: RichTextEditorProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/rich/${encodeURIComponent(props.queryKey || 'rt')}`
  if (props.island === false) {
    return <RichTextBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <RichTextBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <RichTextBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function RichTextBody(props: RichTextBodyProps): WriterNode {
  const {
    value = '',
    placeholder = 'Start typing…',
    onChange,
    toolbar = true,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(EDITOR_CSS, { global: true })

  // Self-controlled HTML state so the island partial re-render keeps the latest
  // editor content instead of resetting to the props captured at page render.
  const htmlState = useValue(() => value)

  const handleChangeServer = useParameterizedEventHandler((args: any) => {
    if (typeof args?.html === 'string') htmlState.value = args.html
    if (onChange) onChange(args.html)
  }, [!!onChange])
  const handleChangeId = (handleChangeServer as any).__sidecarId as string | undefined

  const editorId = `stdui-stream-rt-${Math.random().toString(36).slice(2, 8)}`

  const handleCommand = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const cmd = btn.dataset.cmd || ''
    document.execCommand(cmd, false)
    const editor = document.getElementById(__deps.editorId)
    if (editor) editor.focus()
    const btn2 = document.activeElement as HTMLElement
    if (btn2) btn2.classList.toggle('active')
  }, { editorId })

  const handleChange = useClientFunction(function () {
    const editor = document.getElementById(__deps.editorId)
    if (!editor) return
    __rc(__deps.handlerId, { html: editor.innerHTML }, __deps.partialPath)
  }, { editorId, handlerId: handleChangeId || '', partialPath })
  const commands: Array<{ cmd: string; label: string; title: string }> = [
    { cmd: 'bold', label: 'B', title: 'Bold' },
    { cmd: 'italic', label: 'I', title: 'Italic' },
    { cmd: 'underline', label: 'U', title: 'Underline' },
    { cmd: 'insertUnorderedList', label: '•≡', title: 'Bullet list' },
    { cmd: 'insertOrderedList', label: '1≡', title: 'Numbered list' },
    { cmd: 'createLink', label: '🔗', title: 'Insert link' },
  ]

  return (
    <div class={`stdui-stream-rt ${className || ''}`}>
      {style}
      {toolbar ? (
        <div class={classes['stdui-stream-rt-toolbar']}>
          {commands.map(c => (
            <button
              type="button"
              class={classes['stdui-stream-rt-btn']}
              data-cmd={c.cmd}
              title={c.title}
              onClick={handleCommand}
            >{c.label}</button>
          ))}
        </div>
      ) : null}
      <div
        id={editorId}
        class={classes['stdui-stream-rt-content']}
        contenteditable="true"
        data-placeholder={placeholder}
        dangerouslySetInnerHTML={{ __html: htmlState.value }}
        onInput={handleChange}
        onBlur={handleChange}
      />
    </div>
  )
}

// ── MarkdownEditor ────────────────────────────────────────────────────

type MarkdownBodyProps = MarkdownEditorProps & { __partialPath: string }

export function MarkdownEditor(props: MarkdownEditorProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/md/${encodeURIComponent(props.queryKey || 'md')}`
  if (props.island === false) {
    return <MarkdownBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <MarkdownBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <MarkdownBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function MarkdownBody(props: MarkdownBodyProps): WriterNode {
  const {
    value = '',
    placeholder = '# Write markdown…',
    onChange,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(EDITOR_CSS, { global: true })

  // Self-controlled markdown state — same rationale as RichTextBody: the island
  // partial re-render must reflect the latest committed markdown.
  const mdState = useValue(() => value)

  const handleChangeServer = useParameterizedEventHandler((args: any) => {
    if (typeof args?.markdown === 'string') mdState.value = args.markdown
    if (onChange) onChange(args.markdown)
  }, [!!onChange])
  const handleChangeId = (handleChangeServer as any).__sidecarId as string | undefined

  const textareaId = `stdui-stream-md-${Math.random().toString(36).slice(2, 8)}-ta`
  const previewId = `stdui-stream-md-${Math.random().toString(36).slice(2, 8)}-pv`

  const handleInput = useClientFunction(function () {
    const ta = document.getElementById(__deps.textareaId) as HTMLTextAreaElement | null
    const preview = document.getElementById(__deps.previewId)
    if (!ta || !preview) return
    const md = ta.value || ''
    preview.innerHTML = renderMarkdown(md)
    __rc(__deps.handlerId, { markdown: md }, __deps.partialPath)

    // Inlined markdown renderer (browser-safe, dependency-free).
    function renderMarkdown(src: string): string {
      if (!src) return ''
      let html = src
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
      html = html.replace(/```(\w*)\n([\s\S]*?)```/g, function (_m: string, _lang: string, code: string) {
        return '<pre><code>' + code.replace(/\n$/, '') + '</code></pre>'
      })
      html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>')
      html = html.replace(/^### (.*)$/gm, '<h3>$1</h3>')
      html = html.replace(/^## (.*)$/gm, '<h2>$1</h2>')
      html = html.replace(/^# (.*)$/gm, '<h1>$1</h1>')
      html = html.replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>')
      html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
      html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
      html = html.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')
      html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      html = html.replace(/(?:^|\n)(?:- [^\n]+(?:\n|$))+/g, function (block: string) {
        const items = block.split('\n').filter(Boolean).map(function (line: string) {
          return '<li>' + line.replace(/^- /, '') + '</li>'
        }).join('')
        return '\n<ul>' + items + '</ul>\n'
      })
      html = html.replace(/(?:^|\n)(?:\d+\. [^\n]+(?:\n|$))+/g, function (block: string) {
        const items = block.split('\n').filter(Boolean).map(function (line: string) {
          return '<li>' + line.replace(/^\d+\. /, '') + '</li>'
        }).join('')
        return '\n<ol>' + items + '</ol>\n'
      })
      html = html.replace(/^\s*---\s*$/gm, '<hr>')
      html = html.replace(/\n{2,}/g, '</p><p>')
      html = html.replace(/\n/g, '<br>')
      return '<p>' + html + '</p>'
    }
  }, {
    textareaId,
    previewId,
    handlerId: handleChangeId || '',
    partialPath,
  })

  return (
    <div class={`stdui-stream-md ${className || ''}`}>
      {style}
      <div class={classes['stdui-stream-md-pane']}>
        <div class={classes['stdui-stream-md-label']}>Markdown</div>
        <textarea
          id={textareaId}
          class={classes['stdui-stream-md-textarea']}
          placeholder={placeholder}
          spellcheck="false"
          onInput={handleInput}
        >{mdState.value}</textarea>
      </div>
      <div class={classes['stdui-stream-md-pane']}>
        <div class={classes['stdui-stream-md-label']}>Preview</div>
        <div id={previewId} class={classes['stdui-stream-md-preview']} dangerouslySetInnerHTML={{ __html: renderMarkdown(mdState.value) }} />
      </div>
    </div>
  )
}

// ── Tiny markdown → HTML renderer (browser-safe, dependency-free) ──────

export function renderMarkdown(md: string): string {
  if (!md) return ''
  let html = md
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')

  // Fenced code blocks first (keep content raw)
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, _lang: string, code: string) =>
    '<pre><code>' + code.replace(/\n$/, '') + '</code></pre>'
  )

  // Inline code
  html = html.replace(/`([^`\n]+)`/g, '<code>$1</code>')

  // Headings
  html = html.replace(/^### (.*)$/gm, '<h3>$1</h3>')
  html = html.replace(/^## (.*)$/gm, '<h2>$1</h2>')
  html = html.replace(/^# (.*)$/gm, '<h1>$1</h1>')

  // Blockquote
  html = html.replace(/^&gt; (.*)$/gm, '<blockquote>$1</blockquote>')

  // Bold / italic / strikethrough
  html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
  html = html.replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
  html = html.replace(/~~([^~\n]+)~~/g, '<del>$1</del>')

  // Links
  html = html.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')

  // Unordered lists (consecutive "- " lines)
  html = html.replace(/(?:^|\n)(?:- [^\n]+(?:\n|$))+/g, (block: string) => {
    const items = block.split('\n').filter(Boolean).map(line => '<li>' + line.replace(/^- /, '') + '</li>').join('')
    return '\n<ul>' + items + '</ul>\n'
  })

  // Ordered lists (consecutive "1. " lines)
  html = html.replace(/(?:^|\n)(?:\d+\. [^\n]+(?:\n|$))+/g, (block: string) => {
    const items = block.split('\n').filter(Boolean).map(line => '<li>' + line.replace(/^\d+\. /, '') + '</li>').join('')
    return '\n<ol>' + items + '</ol>\n'
  })

  // Horizontal rule
  html = html.replace(/^\s*---\s*$/gm, '<hr>')

  // Paragraphs (blocks separated by blank lines)
  html = html.replace(/\n{2,}/g, '</p><p>')
  html = html.replace(/\n/g, '<br>')
  html = '<p>' + html + '</p>'

  return html
}
