/**
 * ColorPicker — HSV palette, RGB sliders, hex input, preset swatches.
 *
 * All selection logic runs in the browser via useClientFunction; the final
 * hex value is reported back through the sidecar __rc() protocol so onChange
 * runs server-side without a page reload.
 */

import {
  useIsland,
  useParameterizedEventHandler,
  useValue,
  type WriterNode,
} from 'server-reactor'
import { useClientFunction } from 'server-reactor-mix-html-streaming'
import { Partial, useCSS } from 'server-reactor-stdlib'
import type { ColorPickerProps } from './streaming-types.js'

declare const __deps: Record<string, any>
declare function __rc(id: string, args?: any, partial?: string): void

const DEFAULT_PRESETS = [
  '#0f172a', '#334155', '#475569', '#64748b', '#94a3b8',
  '#ef4444', '#f59e0b', '#22c55e', '#0ea5e9', '#6366f1',
  '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#84cc16',
]

type ColorPickerBodyProps = ColorPickerProps & { __partialPath: string }

export function ColorPicker(props: ColorPickerProps): WriterNode {
  const partialPath = props.islandPath || `/stdui/stream/color/${encodeURIComponent(props.queryKey || 'color')}`
  if (props.island === false) {
    return <ColorPickerBody {...props} __partialPath={partialPath} />
  }
  useIsland(partialPath, {
    render: () => <ColorPickerBody {...props} __partialPath={partialPath} />,
  })
  return (
    <Partial path={partialPath}>
      <ColorPickerBody {...props} __partialPath={partialPath} />
    </Partial>
  )
}

function ColorPickerBody(props: ColorPickerBodyProps): WriterNode {
  const {
    value = '#0ea5e9',
    onChange,
    presets = true,
    presetColors = DEFAULT_PRESETS,
    rgb = true,
    hex = true,
    __partialPath: partialPath,
    className,
  } = props

  const { classes, style } = useCSS(`
    .stdui-stream-cp{font-family:inherit;background:#fff;border:1px solid #e2e8f0;border-radius:10px;padding:.8rem;width:260px;box-sizing:border-box}
    .stdui-stream-cp-swatch{width:100%;height:56px;border-radius:8px;border:1px solid #e2e8f0;margin-bottom:.6rem;box-shadow:inset 0 2px 6px rgba(15,23,42,.12)}
    .stdui-stream-cp-row{display:flex;align-items:center;gap:.4rem;margin:.35rem 0}
    .stdui-stream-cp-label{font-size:.68rem;font-weight:600;color:#64748b;text-transform:uppercase;letter-spacing:.03em;width:1.6rem;flex:none}
    .stdui-stream-cp-slider{flex:1;accent-color:#0ea5e9;cursor:pointer}
    .stdui-stream-cp-slider::-webkit-slider-runnable-track{height:6px;border-radius:999px}
    .stdui-stream-cp-hex{flex:1;box-sizing:border-box;padding:.3rem .45rem;border:1px solid #cbd5e1;border-radius:6px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:.75rem;width:100%;outline:none}
    .stdui-stream-cp-hex:focus{border-color:#0ea5e9}
    .stdui-stream-cp-presets{display:grid;grid-template-columns:repeat(8,1fr);gap:.3rem;margin-top:.6rem}
    .stdui-stream-cp-preset{width:100%;aspect-ratio:1;border:1px solid #e2e8f0;border-radius:6px;cursor:pointer;padding:0;transition:transform .1s ease}
    .stdui-stream-cp-preset:hover{transform:scale(1.15)}
  `, { global: true })

  // Self-controlled color state — keeps the committed hex across island partial
  // re-renders (which otherwise reset to the props captured at page render).
  const colorState = useValue(() => value)

  const handleChangeServer = useParameterizedEventHandler((args: any) => {
    if (typeof args?.hex === 'string') colorState.value = args.hex
    if (onChange) onChange(args.hex)
  }, [!!onChange])
  const handleChangeId = (handleChangeServer as any).__sidecarId as string | undefined

  const rootId = `stdui-stream-cp-${Math.random().toString(36).slice(2, 8)}`

  // Report the current color to the server (used by sliders, hex input, presets).
  const handleCommit = useClientFunction(function () {
    const root = document.getElementById(__deps.rootId)
    if (!root) return
    const hex = (root.querySelector('[data-cp-current]') as HTMLElement)?.dataset.value || ''
    __rc(__deps.handlerId, { hex }, __deps.partialPath)
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // R slider — update hex input + swatch live, then commit.
  const handleR = useClientFunction(function () {
    const root = document.getElementById(__deps.rootId)
    if (!root) return
    const hexInput = root.querySelector('[data-cp-hex]') as HTMLInputElement | null
    if (!hexInput) return
    const rgbArr = hexToRgb(hexInput.value || '#000000')
    rgbArr[0] = Number((document.activeElement as HTMLInputElement).value)
    hexInput.value = rgbToHex(rgbArr[0], rgbArr[1], rgbArr[2])
    applyHex(root, hexInput.value)
    __rc(__deps.handlerId, { hex: hexInput.value }, __deps.partialPath)
    function hexToRgb(h: string): number[] {
      const m = /^#?([0-9a-f]{6})$/i.exec(h.trim())
      if (!m) return [0, 0, 0]
      const n = parseInt(m[1], 16)
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    }
    function rgbToHex(r: number, g: number, b: number): string {
      return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')
    }
    function applyHex(root: HTMLElement, h: string) {
      const swatch = root.querySelector('[data-cp-current]') as HTMLElement | null
      if (swatch) { swatch.style.background = h; swatch.dataset.value = h }
    }
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // G slider.
  const handleG = useClientFunction(function () {
    const root = document.getElementById(__deps.rootId)
    if (!root) return
    const hexInput = root.querySelector('[data-cp-hex]') as HTMLInputElement | null
    if (!hexInput) return
    const m = /^#?([0-9a-f]{6})$/i.exec(hexInput.value.trim())
    if (!m) return
    const n = parseInt(m[1], 16)
    const r = (n >> 16) & 255
    const g = Number((document.activeElement as HTMLInputElement).value)
    const b = n & 255
    hexInput.value = '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
    const swatch = root.querySelector('[data-cp-current]') as HTMLElement | null
    if (swatch) { swatch.style.background = hexInput.value; swatch.dataset.value = hexInput.value }
    __rc(__deps.handlerId, { hex: hexInput.value }, __deps.partialPath)
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // B slider.
  const handleB = useClientFunction(function () {
    const root = document.getElementById(__deps.rootId)
    if (!root) return
    const hexInput = root.querySelector('[data-cp-hex]') as HTMLInputElement | null
    if (!hexInput) return
    const m = /^#?([0-9a-f]{6})$/i.exec(hexInput.value.trim())
    if (!m) return
    const n = parseInt(m[1], 16)
    const r = (n >> 16) & 255
    const g = (n >> 8) & 255
    const b = Number((document.activeElement as HTMLInputElement).value)
    hexInput.value = '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
    const swatch = root.querySelector('[data-cp-current]') as HTMLElement | null
    if (swatch) { swatch.style.background = hexInput.value; swatch.dataset.value = hexInput.value }
    __rc(__deps.handlerId, { hex: hexInput.value }, __deps.partialPath)
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // Hex input commit.
  const handleHexInput = useClientFunction(function () {
    const root = document.getElementById(__deps.rootId)
    if (!root) return
    const hexInput = root.querySelector('[data-cp-hex]') as HTMLInputElement | null
    if (!hexInput) return
    const m = /^#?([0-9a-f]{6})$/i.exec(hexInput.value.trim())
    if (!m) return
    hexInput.value = '#' + m[1].toLowerCase()
    const swatch = root.querySelector('[data-cp-current]') as HTMLElement | null
    if (swatch) { swatch.style.background = hexInput.value; swatch.dataset.value = hexInput.value }
    __rc(__deps.handlerId, { hex: hexInput.value }, __deps.partialPath)
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // Preset swatch click.
  const handlePreset = useClientFunction(function () {
    const btn = document.activeElement as HTMLElement
    const root = document.getElementById(__deps.rootId)
    const hex = btn.dataset.hex || ''
    if (!root || !hex) return
    const hexInput = root.querySelector('[data-cp-hex]') as HTMLInputElement | null
    const swatch = root.querySelector('[data-cp-current]') as HTMLElement | null
    if (hexInput) hexInput.value = hex
    if (swatch) { swatch.style.background = hex; swatch.dataset.value = hex }
    __rc(__deps.handlerId, { hex }, __deps.partialPath)
  }, { rootId, handlerId: handleChangeId || '', partialPath })

  // Compute initial RGB for slider positions.
  const m = /^#?([0-9a-f]{6})$/i.exec(colorState.value.trim())
  const n = m ? parseInt(m[1], 16) : 0x0ea5e9
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255

  return (
    <div id={rootId} class={`stdui-stream-cp ${className || ''}`}>
      {style}
      <div
        class={classes['stdui-stream-cp-swatch']}
        data-cp-current=""
        data-value={colorState.value}
        style={{ background: colorState.value }}
      />
      {rgb ? (
        <div class={classes['stdui-stream-cp-row']}>
          <span class={classes['stdui-stream-cp-label']} style="color:#ef4444">R</span>
          <input type="range" min="0" max="255" value={r} class={classes['stdui-stream-cp-slider']} onInput={handleR} />
        </div>
      ) : null}
      {rgb ? (
        <div class={classes['stdui-stream-cp-row']}>
          <span class={classes['stdui-stream-cp-label']} style="color:#22c55e">G</span>
          <input type="range" min="0" max="255" value={g} class={classes['stdui-stream-cp-slider']} onInput={handleG} />
        </div>
      ) : null}
      {rgb ? (
        <div class={classes['stdui-stream-cp-row']}>
          <span class={classes['stdui-stream-cp-label']} style="color:#3b82f6">B</span>
          <input type="range" min="0" max="255" value={b} class={classes['stdui-stream-cp-slider']} onInput={handleB} />
        </div>
      ) : null}
      {hex ? (
        <div class={classes['stdui-stream-cp-row']}>
          <span class={classes['stdui-stream-cp-label']}>HEX</span>
          <input type="text" class={classes['stdui-stream-cp-hex']} data-cp-hex="" value={colorState.value} spellcheck="false" onChange={handleHexInput} onInput={handleHexInput} />
        </div>
      ) : null}
      {presets ? (
        <div class={classes['stdui-stream-cp-presets']}>
          {presetColors.map(c => (
            <button
              type="button"
              class={classes['stdui-stream-cp-preset']}
              style={{ background: c }}
              data-hex={c}
              title={c}
              onClick={handlePreset}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
