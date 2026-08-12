import type { WriterNode } from 'server-reactor'
import { StduiStyle } from './css.js'

export function StdStyle(): WriterNode {
  return <StduiStyle />
}

export function Page({ children }: { children?: any }): WriterNode {
  return <div class="stdui-page">{children}</div>
}

export function Row({ gap = 12, children }: { gap?: number; children?: any }): WriterNode {
  return <div class="stdui-row" style={`--stdui-gap:${gap}px`}>{children}</div>
}

export function StatGrid({ children }: { children?: any }): WriterNode {
  return <div class="stdui-statgrid">{children}</div>
}

export function Stat({ label, value }: { label: string; value: string | number }): WriterNode {
  return (
    <div class="stdui-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  )
}
