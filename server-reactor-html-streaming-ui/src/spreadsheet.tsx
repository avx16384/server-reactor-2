/**
 * Spreadsheet — cell-based spreadsheet with inline editing, formula support
 * (SUM/AVG/MIN/MAX over ranges), row/column headers (A,B,C... / 1,2,3...),
 * cell selection, and copy/paste.
 *
 * Cell editing, formula calculation, and clipboard handling all run in the
 * browser via useClientFunction. When a cell value is committed, the new
 * value is sent to the server through the sidecar __rc() protocol so the
 * onCellChange handler runs on the server without a page reload.
 *
 * Browser functions are serialized via fn.toString() and run with no args
 * (rendered as `cf_N()`), so each one inlines its own helpers and reads
 * context from the global `event` / DOM dataset.
 */

import {
  useEventHandler,
  useIsland,
  useMemo,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type {
  SpreadsheetCellValue,
  SpreadsheetProps,
} from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

const DEFAULT_PRESETS: Record<string, SpreadsheetCellValue> = {
  A1: 'Name', B1: 'Qty', C1: 'Price', D1: 'Total',
  A2: 'Apple', B2: 10, C2: 1.5, D2: '=B2*C2',
  A3: 'Banana', B3: 5, C3: 0.75, D3: '=B3*C3',
  A4: 'Cherry', B4: 20, C4: 3.25, D4: '=B4*C4',
  A5: 'Total', B5: '=SUM(B2:B4)', C5: '=AVG(C2:C4)', D5: '=SUM(D2:D4)',
}

type SpreadsheetBodyProps = SpreadsheetProps & { __partialPath: string }

export function Spreadsheet(props: SpreadsheetProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/sheet/${encodeURIComponent(props.queryKey || 'sheet')}`
  if (props.island === false) {
    return <SpreadsheetBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <SpreadsheetBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <SpreadsheetBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function SpreadsheetBody(props: SpreadsheetBodyProps): WriterNode {
  const {
    data,
    rows = 12,
    columns = 8,
    onCellChange,
    formulaBar = true,
    headers = true,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-sheet{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden}
    .stdui-stream-sheet-bar{display:flex;align-items:center;gap:.4rem;padding:.4rem;background:#f8fafc;border-bottom:1px solid #e2e8f0;font-size:.8rem}
    .stdui-stream-sheet-ref{font-weight:600;color:#0f172a;background:#fff;border:1px solid #cbd5e1;border-radius:4px;padding:.2rem .5rem;min-width:3rem;text-align:center}
    .stdui-stream-sheet-input{flex:1;font-family:inherit;font-size:.8rem;padding:.25rem .4rem;border:1px solid #cbd5e1;border-radius:4px}
    .stdui-stream-sheet-scroll{overflow:auto;max-height:480px}
    .stdui-stream-sheet-table{border-collapse:collapse;font-size:.8rem;table-layout:fixed;width:max-content}
    .stdui-stream-sheet-cell{border:1px solid #e2e8f0;padding:0;min-width:64px;height:24px;position:relative;background:#fff;cursor:cell;user-select:none}
    .stdui-stream-sheet-cell.selected{outline:2px solid #0ea5e9;outline-offset:-2px;background:#f0f9ff;z-index:1}
    .stdui-stream-sheet-cell.editing{padding:0;background:#fff}
    .stdui-stream-sheet-cell-content{padding:.15rem .25rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;height:100%;display:block;line-height:1.4}
    .stdui-stream-sheet-cell-content.formula{color:#7c3aed;font-style:italic}
    .stdui-stream-sheet-cell-content.number{text-align:right;color:#0f172a}
    .stdui-stream-sheet-cell-editor{width:100%;height:100%;border:none;outline:none;padding:.15rem .25rem;font-family:inherit;font-size:.8rem;background:#fff;box-shadow:inset 0 0 0 2px #0ea5e9}
    .stdui-stream-sheet-header{background:#f1f5f9;color:#475569;font-weight:600;text-align:center;border:1px solid #e2e8f0;padding:.15rem;min-width:32px;height:24px;position:sticky;top:0;z-index:2;cursor:pointer}
    .stdui-stream-sheet-corner{background:#e2e8f0;border:1px solid #cbd5e1;min-width:32px;height:24px;position:sticky;top:0;left:0;z-index:3}
    .stdui-stream-sheet-rowheader{background:#f1f5f9;color:#475569;font-weight:600;text-align:center;border:1px solid #e2e8f0;padding:.15rem;min-width:32px;height:24px;position:sticky;left:0;z-index:1;cursor:pointer}
    .stdui-stream-sheet-toolbar{display:flex;gap:.3rem;padding:.3rem .4rem;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:.7rem;color:#64748b;align-items:center;flex-wrap:wrap}
    .stdui-stream-sheet-toolbar kbd{background:#fff;border:1px solid #cbd5e1;border-radius:3px;padding:0 .3rem;font-family:inherit;font-size:.65rem}
    .stdui-stream-sheet-toolbar code{background:#fff;border:1px solid #cbd5e1;border-radius:3px;padding:0 .3rem;font-family:inherit;font-size:.65rem;color:#7c3aed}
  `, { global: true })

  // Self-controlled cell data: committed cells (via __rc) are kept in this box
  // so the island partial re-render reflects edits instead of resetting to the
  // props captured at page render.
  const dataState = useValue(() => data)

  // Compute initial cell values + formulas from dataState, falling back to a
  // small built-in preset so callers can render a useful spreadsheet with no
  // data prop at all.
  const initialData = useMemo(() => {
    const merged: Record<string, SpreadsheetCellValue> = { ...DEFAULT_PRESETS }
    if (dataState.value) {
      for (const [k, v] of Object.entries(dataState.value)) merged[k] = v
    }
    return merged
  }, [dataState.value])

  const handleCellChangeServer = useEventHandler((args: any) => {
    if (args?.ref && args.value !== undefined) {
      const merged = { ...(dataState.value || {}) }
      merged[args.ref] = args.value
      dataState.value = merged
    }
    if (onCellChange) onCellChange(args.ref, args.value)
  }, [!!onCellChange])
  const handleCellChangeId = (handleCellChangeServer as any).__sidecarId as string | undefined

  // Click a cell to select it (highlights the cell, updates the formula bar).
  const handleCellSelect = useClientFunction(function () {
    const evt = event as MouseEvent
    const cell = evt.currentTarget as HTMLElement
    const sheet = cell.closest('[data-sheet-id]') as HTMLElement | null
    if (!sheet) return
    const ref = cell.dataset.ref || ''
    const prev = sheet.querySelectorAll('.stdui-stream-sheet-cell.selected')
    prev.forEach(el => el.classList.remove('selected'))
    cell.classList.add('selected')
    const refEl = sheet.querySelector('[data-bar-ref]') as HTMLElement | null
    const inputEl = sheet.querySelector('[data-bar-input]') as HTMLInputElement | null
    if (refEl) refEl.textContent = ref
    if (inputEl) {
      const contentEl = cell.querySelector('[data-cell-content]') as HTMLElement | null
      const raw = contentEl?.dataset.raw || ''
      inputEl.value = raw
      inputEl.dataset.ref = ref
    }
  }, {})

  // Double-click a cell to enter edit mode.
  const handleCellEditStart = useClientFunction(function () {
    const evt = event as MouseEvent
    const cell = evt.currentTarget as HTMLElement
    const ref = cell.dataset.ref || ''
    if (cell.querySelector('[data-cell-editor]')) return
    const contentEl = cell.querySelector('[data-cell-content]') as HTMLElement | null
    const raw = contentEl?.dataset.raw || ''
    cell.classList.add('editing')
    if (contentEl) contentEl.style.display = 'none'
    const editor = document.createElement('input')
    editor.className = __deps.editorClass
    editor.value = raw
    editor.dataset.cellEditor = ref
    editor.addEventListener('keydown', function (e: KeyboardEvent) {
      if (e.key === 'Enter') { e.preventDefault(); editor.blur() }
      else if (e.key === 'Escape') { editor.value = raw; editor.blur() }
    })
    editor.addEventListener('blur', function () {
      const newValue = editor.value
      const sheet = cell.closest('[data-sheet-id]') as HTMLElement | null
      if (sheet) {
        // Recompute every formula cell since this change might cascade.
        recomputeAllFormulas(sheet, ref, newValue)
      }
      cell.classList.remove('editing')
      editor.remove()
      if (contentEl) {
        contentEl.style.display = ''
        contentEl.dataset.raw = newValue
        updateContentClass(contentEl, newValue)
        const displayValue = sheet ? readCellDisplay(sheet, ref) : newValue
        contentEl.textContent = displayValue
      }
      __rc(__deps.handlerId, { ref, value: newValue }, __deps.partialPath)
    })
    cell.appendChild(editor)
    editor.focus()
    editor.select()

    // ── Inlined helpers ──
    function updateContentClass(el: HTMLElement, value: string) {
      const isFormula = typeof value === 'string' && value.charAt(0) === '='
      const isNumber = isNumeric(value) && !isFormula
      el.className = __deps.contentClass + (isFormula ? ' formula' : isNumber ? ' number' : '')
    }
    function isNumeric(v: string) { return v !== '' && !isNaN(Number(v)) && isFinite(Number(v)) }
    function readCellDisplay(sheet: HTMLElement, ref: string): string {
      const el = sheet.querySelector('[data-ref="' + ref + '"] [data-cell-content]') as HTMLElement | null
      return el?.dataset.computed || el?.dataset.raw || ''
    }
    function recomputeAllFormulas(sheet: HTMLElement, changedRef: string, newValue: string) {
      // Build a map of ref → raw value from the DOM (with the in-progress update).
      const cells: Record<string, string> = {}
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (r && content) cells[r] = r === changedRef ? newValue : (content.dataset.raw || '')
      })
      // Recompute formula cells.
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (!r || !content) return
        const raw = cells[r]
        if (typeof raw === 'string' && raw.charAt(0) === '=') {
          const display = evaluateFormula(raw, cells)
          content.dataset.computed = display
        } else {
          content.dataset.computed = raw
        }
      })
    }
    function evaluateFormula(formula: string, cells: Record<string, string>): string {
      try {
        let expr = formula.slice(1)
        expr = expr.replace(/(SUM|AVG|MIN|MAX)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)/g, function (_m, fn, start, end) {
          const range = expandRange(start, end)
          const values = range.map(function (r) { return Number(cells[r] || 0) }).filter(function (v) { return isFinite(v) })
          if (values.length === 0) return '0'
          if (fn === 'SUM') return '(' + values.join('+') + ')'
          if (fn === 'AVG') return '((' + values.join('+') + ')/' + values.length + ')'
          if (fn === 'MIN') return 'Math.min(' + values.join(',') + ')'
          if (fn === 'MAX') return 'Math.max(' + values.join(',') + ')'
          return '0'
        })
        expr = expr.replace(/\b([A-Z]+\d+)\b/g, function (_m, ref) {
          const v = cells[ref]
          if (v == null || v === '') return '0'
          const n = Number(v)
          return isFinite(n) ? String(n) : '0'
        })
        const result = Function('"use strict";return (' + expr + ')')()
        return String(result)
      } catch (_e) { return '#ERR' }
    }
    function expandRange(start: string, end: string): string[] {
      const sm = start.match(/^([A-Z]+)(\d+)$/)
      const em = end.match(/^([A-Z]+)(\d+)$/)
      if (!sm || !em) return []
      const sc = columnLetterToIndex(sm[1])
      const ec = columnLetterToIndex(em[1])
      const sr = parseInt(sm[2], 10)
      const er = parseInt(em[2], 10)
      const out: string[] = []
      for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) {
        for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) {
          out.push(indexToColumnLetter(c) + r)
        }
      }
      return out
    }
    function columnLetterToIndex(letter: string): number {
      let n = 0
      for (let i = 0; i < letter.length; i++) n = n * 26 + (letter.charCodeAt(i) - 64)
      return n - 1
    }
    function indexToColumnLetter(index: number): string {
      let n = index + 1
      let label = ''
      while (n > 0) { n -= 1; label = String.fromCharCode(65 + (n % 26)) + label; n = Math.floor(n / 26) }
      return label
    }
  }, { editorClass: classes['stdui-stream-sheet-cell-editor'], contentClass: classes['stdui-stream-sheet-cell-content'], handlerId: handleCellChangeId || '', partialPath })

  // Commit the formula bar input — updates the selected cell on blur.
  const handleBarCommit = useClientFunction(function () {
    const evt = event as Event
    const input = (evt.currentTarget || document.activeElement) as HTMLInputElement
    if (!input || !input.dataset.ref) return
    const ref = input.dataset.ref
    const value = input.value
    const sheet = input.closest('[data-sheet-id]') as HTMLElement | null
    if (!sheet) return
    const cell = sheet.querySelector('[data-ref="' + ref + '"]') as HTMLElement | null
    if (!cell) return
    recomputeAllFormulas(sheet, ref, value)
    const contentEl = cell.querySelector('[data-cell-content]') as HTMLElement | null
    if (contentEl) {
      contentEl.dataset.raw = value
      updateContentClass(contentEl, value)
      contentEl.textContent = readCellDisplay(sheet, ref)
    }
    __rc(__deps.handlerId, { ref, value }, __deps.partialPath)

    // ── Inlined helpers ──
    function updateContentClass(el: HTMLElement, value: string) {
      const isFormula = typeof value === 'string' && value.charAt(0) === '='
      const isNumber = isNumeric(value) && !isFormula
      el.className = __deps.contentClass + (isFormula ? ' formula' : isNumber ? ' number' : '')
    }
    function isNumeric(v: string) { return v !== '' && !isNaN(Number(v)) && isFinite(Number(v)) }
    function readCellDisplay(sheet: HTMLElement, ref: string): string {
      const el = sheet.querySelector('[data-ref="' + ref + '"] [data-cell-content]') as HTMLElement | null
      return el?.dataset.computed || el?.dataset.raw || ''
    }
    function recomputeAllFormulas(sheet: HTMLElement, changedRef: string, newValue: string) {
      const cells: Record<string, string> = {}
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (r && content) cells[r] = r === changedRef ? newValue : (content.dataset.raw || '')
      })
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (!r || !content) return
        const raw = cells[r]
        if (typeof raw === 'string' && raw.charAt(0) === '=') {
          content.dataset.computed = evaluateFormula(raw, cells)
        } else {
          content.dataset.computed = raw
        }
      })
    }
    function evaluateFormula(formula: string, cells: Record<string, string>): string {
      try {
        let expr = formula.slice(1)
        expr = expr.replace(/(SUM|AVG|MIN|MAX)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)/g, function (_m, fn, start, end) {
          const range = expandRange(start, end)
          const values = range.map(function (r) { return Number(cells[r] || 0) }).filter(function (v) { return isFinite(v) })
          if (values.length === 0) return '0'
          if (fn === 'SUM') return '(' + values.join('+') + ')'
          if (fn === 'AVG') return '((' + values.join('+') + ')/' + values.length + ')'
          if (fn === 'MIN') return 'Math.min(' + values.join(',') + ')'
          if (fn === 'MAX') return 'Math.max(' + values.join(',') + ')'
          return '0'
        })
        expr = expr.replace(/\b([A-Z]+\d+)\b/g, function (_m, ref) {
          const v = cells[ref]
          if (v == null || v === '') return '0'
          const n = Number(v)
          return isFinite(n) ? String(n) : '0'
        })
        const result = Function('"use strict";return (' + expr + ')')()
        return String(result)
      } catch (_e) { return '#ERR' }
    }
    function expandRange(start: string, end: string): string[] {
      const sm = start.match(/^([A-Z]+)(\d+)$/)
      const em = end.match(/^([A-Z]+)(\d+)$/)
      if (!sm || !em) return []
      const sc = columnLetterToIndex(sm[1])
      const ec = columnLetterToIndex(em[1])
      const sr = parseInt(sm[2], 10)
      const er = parseInt(em[2], 10)
      const out: string[] = []
      for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) {
        for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) {
          out.push(indexToColumnLetter(c) + r)
        }
      }
      return out
    }
    function columnLetterToIndex(letter: string): number {
      let n = 0
      for (let i = 0; i < letter.length; i++) n = n * 26 + (letter.charCodeAt(i) - 64)
      return n - 1
    }
    function indexToColumnLetter(index: number): string {
      let n = index + 1
      let label = ''
      while (n > 0) { n -= 1; label = String.fromCharCode(65 + (n % 26)) + label; n = Math.floor(n / 26) }
      return label
    }
  }, { contentClass: classes['stdui-stream-sheet-cell-content'], handlerId: handleCellChangeId || '', partialPath })

  // Keyboard navigation: arrow keys, Enter, Backspace, copy/paste.
  const handleKeyDown = useClientFunction(function () {
    const evt = event as KeyboardEvent
    const sheet = evt.currentTarget as HTMLElement
    const selected = sheet.querySelector('.stdui-stream-sheet-cell.selected') as HTMLElement | null
    if (!selected) return
    const ref = selected.dataset.ref || ''
    const match = ref.match(/^([A-Z]+)(\d+)$/)
    if (!match) return
    const colStr = match[1]
    const colIdx = columnLetterToIndex(colStr)
    const rowIdx = parseInt(match[2], 10)
    let target: HTMLElement | null = null
    if (evt.key === 'ArrowUp') target = sheet.querySelector('[data-ref="' + indexToColumnLetter(colIdx) + (rowIdx - 1) + '"]') as HTMLElement | null
    else if (evt.key === 'ArrowDown' || evt.key === 'Enter') target = sheet.querySelector('[data-ref="' + indexToColumnLetter(colIdx) + (rowIdx + 1) + '"]') as HTMLElement | null
    else if (evt.key === 'ArrowLeft') target = sheet.querySelector('[data-ref="' + indexToColumnLetter(colIdx - 1) + rowIdx + '"]') as HTMLElement | null
    else if (evt.key === 'ArrowRight' || evt.key === 'Tab') { evt.preventDefault(); target = sheet.querySelector('[data-ref="' + indexToColumnLetter(colIdx + 1) + rowIdx + '"]') as HTMLElement | null }
    else if (evt.key === 'Backspace' || evt.key === 'Delete') {
      evt.preventDefault()
      const contentEl = selected.querySelector('[data-cell-content]') as HTMLElement | null
      if (contentEl) {
        contentEl.textContent = ''
        contentEl.dataset.raw = ''
        contentEl.dataset.computed = ''
        contentEl.className = __deps.contentClass
      }
      recomputeAllFormulas(sheet, ref, '')
      __rc(__deps.handlerId, { ref, value: '' }, __deps.partialPath)
      return
    }
    if (target) {
      evt.preventDefault()
      target.click()
    }

    // ── Inlined helpers ──
    function columnLetterToIndex(letter: string): number {
      let n = 0
      for (let i = 0; i < letter.length; i++) n = n * 26 + (letter.charCodeAt(i) - 64)
      return n - 1
    }
    function indexToColumnLetter(index: number): string {
      let n = index + 1
      let label = ''
      while (n > 0) { n -= 1; label = String.fromCharCode(65 + (n % 26)) + label; n = Math.floor(n / 26) }
      return label
    }
    function recomputeAllFormulas(sheet: HTMLElement, changedRef: string, newValue: string) {
      const cells: Record<string, string> = {}
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (r && content) cells[r] = r === changedRef ? newValue : (content.dataset.raw || '')
      })
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (!r || !content) return
        const raw = cells[r]
        if (typeof raw === 'string' && raw.charAt(0) === '=') {
          content.dataset.computed = evaluateFormula(raw, cells)
          content.textContent = content.dataset.computed
        } else {
          content.dataset.computed = raw
        }
      })
    }
    function evaluateFormula(formula: string, cells: Record<string, string>): string {
      try {
        let expr = formula.slice(1)
        expr = expr.replace(/(SUM|AVG|MIN|MAX)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)/g, function (_m, fn, start, end) {
          const range = expandRange(start, end)
          const values = range.map(function (r) { return Number(cells[r] || 0) }).filter(function (v) { return isFinite(v) })
          if (values.length === 0) return '0'
          if (fn === 'SUM') return '(' + values.join('+') + ')'
          if (fn === 'AVG') return '((' + values.join('+') + ')/' + values.length + ')'
          if (fn === 'MIN') return 'Math.min(' + values.join(',') + ')'
          if (fn === 'MAX') return 'Math.max(' + values.join(',') + ')'
          return '0'
        })
        expr = expr.replace(/\b([A-Z]+\d+)\b/g, function (_m, ref) {
          const v = cells[ref]
          if (v == null || v === '') return '0'
          const n = Number(v)
          return isFinite(n) ? String(n) : '0'
        })
        const result = Function('"use strict";return (' + expr + ')')()
        return String(result)
      } catch (_e) { return '#ERR' }
    }
    function expandRange(start: string, end: string): string[] {
      const sm = start.match(/^([A-Z]+)(\d+)$/)
      const em = end.match(/^([A-Z]+)(\d+)$/)
      if (!sm || !em) return []
      const sc = columnLetterToIndex(sm[1])
      const ec = columnLetterToIndex(em[1])
      const sr = parseInt(sm[2], 10)
      const er = parseInt(em[2], 10)
      const out: string[] = []
      for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) {
        for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) {
          out.push(indexToColumnLetter(c) + r)
        }
      }
      return out
    }
  }, { contentClass: classes['stdui-stream-sheet-cell-content'], handlerId: handleCellChangeId || '', partialPath })

  const handlePaste = useClientFunction(function () {
    const evt = event as ClipboardEvent
    const sheet = evt.currentTarget as HTMLElement
    const selected = sheet.querySelector('.stdui-stream-sheet-cell.selected') as HTMLElement | null
    if (!selected) return
    const ref = selected.dataset.ref || ''
    const value = evt.clipboardData ? evt.clipboardData.getData('text/plain') : ''
    evt.preventDefault()
    recomputeAllFormulas(sheet, ref, value)
    const contentEl = selected.querySelector('[data-cell-content]') as HTMLElement | null
    if (contentEl) {
      contentEl.dataset.raw = value
      updateContentClass(contentEl, value)
      contentEl.textContent = readCellDisplay(sheet, ref)
    }
    __rc(__deps.handlerId, { ref, value }, __deps.partialPath)

    // ── Inlined helpers ──
    function updateContentClass(el: HTMLElement, value: string) {
      const isFormula = typeof value === 'string' && value.charAt(0) === '='
      const isNumber = isNumeric(value) && !isFormula
      el.className = __deps.contentClass + (isFormula ? ' formula' : isNumber ? ' number' : '')
    }
    function isNumeric(v: string) { return v !== '' && !isNaN(Number(v)) && isFinite(Number(v)) }
    function readCellDisplay(sheet: HTMLElement, ref: string): string {
      const el = sheet.querySelector('[data-ref="' + ref + '"] [data-cell-content]') as HTMLElement | null
      return el?.dataset.computed || el?.dataset.raw || ''
    }
    function recomputeAllFormulas(sheet: HTMLElement, changedRef: string, newValue: string) {
      const cells: Record<string, string> = {}
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (r && content) cells[r] = r === changedRef ? newValue : (content.dataset.raw || '')
      })
      sheet.querySelectorAll('[data-ref]').forEach(el => {
        const r = (el as HTMLElement).dataset.ref || ''
        const content = el.querySelector('[data-cell-content]') as HTMLElement | null
        if (!r || !content) return
        const raw = cells[r]
        if (typeof raw === 'string' && raw.charAt(0) === '=') {
          content.dataset.computed = evaluateFormula(raw, cells)
        } else {
          content.dataset.computed = raw
        }
      })
    }
    function evaluateFormula(formula: string, cells: Record<string, string>): string {
      try {
        let expr = formula.slice(1)
        expr = expr.replace(/(SUM|AVG|MIN|MAX)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)/g, function (_m, fn, start, end) {
          const range = expandRange(start, end)
          const values = range.map(function (r) { return Number(cells[r] || 0) }).filter(function (v) { return isFinite(v) })
          if (values.length === 0) return '0'
          if (fn === 'SUM') return '(' + values.join('+') + ')'
          if (fn === 'AVG') return '((' + values.join('+') + ')/' + values.length + ')'
          if (fn === 'MIN') return 'Math.min(' + values.join(',') + ')'
          if (fn === 'MAX') return 'Math.max(' + values.join(',') + ')'
          return '0'
        })
        expr = expr.replace(/\b([A-Z]+\d+)\b/g, function (_m, ref) {
          const v = cells[ref]
          if (v == null || v === '') return '0'
          const n = Number(v)
          return isFinite(n) ? String(n) : '0'
        })
        const result = Function('"use strict";return (' + expr + ')')()
        return String(result)
      } catch (_e) { return '#ERR' }
    }
    function expandRange(start: string, end: string): string[] {
      const sm = start.match(/^([A-Z]+)(\d+)$/)
      const em = end.match(/^([A-Z]+)(\d+)$/)
      if (!sm || !em) return []
      const sc = columnLetterToIndex(sm[1])
      const ec = columnLetterToIndex(em[1])
      const sr = parseInt(sm[2], 10)
      const er = parseInt(em[2], 10)
      const out: string[] = []
      for (let c = Math.min(sc, ec); c <= Math.max(sc, ec); c++) {
        for (let r = Math.min(sr, er); r <= Math.max(sr, er); r++) {
          out.push(indexToColumnLetter(c) + r)
        }
      }
      return out
    }
    function columnLetterToIndex(letter: string): number {
      let n = 0
      for (let i = 0; i < letter.length; i++) n = n * 26 + (letter.charCodeAt(i) - 64)
      return n - 1
    }
    function indexToColumnLetter(index: number): string {
      let n = index + 1
      let label = ''
      while (n > 0) { n -= 1; label = String.fromCharCode(65 + (n % 26)) + label; n = Math.floor(n / 26) }
      return label
    }
  }, { contentClass: classes['stdui-stream-sheet-cell-content'], handlerId: handleCellChangeId || '', partialPath })

  // Header click — select entire row/column.
  const handleHeaderClick = useClientFunction(function () {
    const evt = event as MouseEvent
    const header = evt.currentTarget as HTMLElement
    const sheet = header.closest('[data-sheet-id]') as HTMLElement | null
    if (!sheet) return
    sheet.querySelectorAll('.stdui-stream-sheet-cell.selected').forEach(el => el.classList.remove('selected'))
    const target = header.dataset.selectTarget || ''
    sheet.querySelectorAll('[data-' + target + ']').forEach(el => el.classList.add('selected'))
  }, {})

  return (
    <div class={`${classes['stdui-stream-sheet']} ${className || ''}`} data-sheet-id="sheet" tabIndex={0} onKeyDown={handleKeyDown} onPaste={handlePaste}>
      {style}
      {formulaBar && (
        <div class={classes['stdui-stream-sheet-bar']}>
          <span class={classes['stdui-stream-sheet-ref']} data-bar-ref="">—</span>
          <span style={{ color: '#94a3b8' }}>fx</span>
          <input
            type="text"
            class={classes['stdui-stream-sheet-input']}
            data-bar-input=""
            placeholder="Type a value or =SUM(B2:B5)"
            onBlur={handleBarCommit}
          />
        </div>
      )}
      <div class={classes['stdui-stream-sheet-scroll']}>
        <table class={classes['stdui-stream-sheet-table']}>
          {headers && (
            <thead>
              <tr>
                <th class={classes['stdui-stream-sheet-corner']}></th>
                {Array.from({ length: columns }, (_, i) => (
                  <th class={classes['stdui-stream-sheet-header']} data-select-target={`col="${indexToColumnLetter(i)}"`} onClick={handleHeaderClick}>
                    {indexToColumnLetter(i)}
                  </th>
                ))}
              </tr>
            </thead>
          )}
          <tbody>
            {Array.from({ length: rows }, (_, rowIdx) => (
              <tr>
                {headers && (
                  <td class={classes['stdui-stream-sheet-rowheader']} data-select-target={`row="${rowIdx + 1}"`} onClick={handleHeaderClick}>
                    {rowIdx + 1}
                  </td>
                )}
                {Array.from({ length: columns }, (_, colIdx) => {
                  const ref = `${indexToColumnLetter(colIdx)}${rowIdx + 1}`
                  const raw = initialData[ref]
                  const display = computeInitialDisplay(ref, raw, initialData)
                  const isFormula = typeof raw === 'string' && raw.startsWith('=')
                  const isNumber = typeof raw === 'number' || (typeof raw === 'string' && isNumericString(raw) && !isFormula)
                  return (
                    <td
                      class={classes['stdui-stream-sheet-cell']}
                      data-ref={ref}
                      data-col={indexToColumnLetter(colIdx)}
                      data-row={String(rowIdx + 1)}
                      onClick={handleCellSelect}
                      onDblClick={handleCellEditStart}
                    >
                      <span
                        class={`${classes['stdui-stream-sheet-cell-content']} ${isFormula ? 'formula' : isNumber ? 'number' : ''}`}
                        data-cell-content=""
                        data-raw={String(raw ?? '')}
                        data-computed={display}
                      >
                        {display}
                      </span>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class={classes['stdui-stream-sheet-toolbar']}>
        <span>Shortcuts:</span>
        <span><kbd>Enter</kbd>/<kbd>↓</kbd> next row</span>
        <span><kbd>Tab</kbd>/<kbd>→</kbd> next col</span>
        <span><kbd>Del</kbd> clear cell</span>
        <span><kbd>Ctrl</kbd>+<kbd>C</kbd>/<kbd>V</kbd> copy/paste</span>
        <span>Formulas: <code>=SUM(B2:B5)</code> <code>=AVG(...)</code> <code>=MIN(...)</code> <code>=MAX(...)</code> <code>=A1+B2</code></span>
      </div>
    </div>
  )
}

// ── Server-side helpers (used only for the initial render) ──────────────

function isNumericString(value: string): boolean {
  if (!value) return false
  return !isNaN(Number(value)) && isFinite(Number(value))
}

function computeInitialDisplay(ref: string, raw: SpreadsheetCellValue, all: Record<string, SpreadsheetCellValue>): string {
  if (raw == null || raw === '') return ''
  if (typeof raw === 'string' && raw.startsWith('=')) {
    return evaluateFormula(raw, all)
  }
  return String(raw)
}

function evaluateFormula(formula: string, cells: Record<string, SpreadsheetCellValue>): string {
  try {
    let expr = formula.slice(1)
    expr = expr.replace(/(SUM|AVG|MIN|MAX)\s*\(\s*([A-Z]+\d+)\s*:\s*([A-Z]+\d+)\s*\)/g, (_m, fn: string, start: string, end: string) => {
      const range = expandRange(start, end)
      const values = range.map(r => Number(cells[r] ?? 0)).filter(v => Number.isFinite(v))
      if (values.length === 0) return '0'
      if (fn === 'SUM') return '(' + values.join('+') + ')'
      if (fn === 'AVG') return '((' + values.join('+') + ')/' + values.length + ')'
      if (fn === 'MIN') return 'Math.min(' + values.join(',') + ')'
      if (fn === 'MAX') return 'Math.max(' + values.join(',') + ')'
      return '0'
    })
    expr = expr.replace(/\b([A-Z]+\d+)\b/g, (_m, ref: string) => {
      const v = cells[ref]
      if (v == null || v === '') return '0'
      const n = Number(v)
      return Number.isFinite(n) ? String(n) : '0'
    })
    // eslint-disable-next-line no-new-func
    const result = Function('"use strict";return (' + expr + ')')()
    return String(result)
  } catch {
    return '#ERR'
  }
}

function expandRange(start: string, end: string): string[] {
  const startMatch = start.match(/^([A-Z]+)(\d+)$/)
  const endMatch = end.match(/^([A-Z]+)(\d+)$/)
  if (!startMatch || !endMatch) return []
  const startCol = columnLetterToIndex(startMatch[1])
  const endCol = columnLetterToIndex(endMatch[1])
  const startRow = parseInt(startMatch[2], 10)
  const endRow = parseInt(endMatch[2], 10)
  const out: string[] = []
  for (let c = Math.min(startCol, endCol); c <= Math.max(startCol, endCol); c++) {
    for (let r = Math.min(startRow, endRow); r <= Math.max(startRow, endRow); r++) {
      out.push(`${indexToColumnLetter(c)}${r}`)
    }
  }
  return out
}

function columnLetterToIndex(letter: string): number {
  let n = 0
  for (let i = 0; i < letter.length; i++) {
    n = n * 26 + (letter.charCodeAt(i) - 64)
  }
  return n - 1
}

function indexToColumnLetter(index: number): string {
  let n = index + 1
  let label = ''
  while (n > 0) {
    n -= 1
    label = String.fromCharCode(65 + (n % 26)) + label
    n = Math.floor(n / 26)
  }
  return label
}
