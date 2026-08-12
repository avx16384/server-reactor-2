# server-reactor-series

A pnpm monorepo for the **server-reactor** ecosystem — a TypeScript/TSX server-side
reactor framework built on a Writer tree architecture. TSX is used as a template
language, streams are first-class, and components render progressively to the wire.

## Highlights

- **TSX as template language** — write server-rendered UI with JSX/TSX components
- **Writer tree architecture** — a reactor tree that writes markup/bytes incrementally
- **Stream-first** — `StreamSource`, `AsyncIterable`-based streaming responses
- **Progressive rendering** — partial hydration, island / partial HTML streaming
- **Transport channels** — WebSocket, TCP, UDP, QUIC
- **Standard library & UI** — stdlib, stdui, html-stdui, streaming UI components
- **DB & auth** — db-stdlib, SQLite query provider, auth-stdlib (JWT)
- **Observable / redis / microservice** companions
- **Native bindings** — napi-based native channels & media-native modules

## Packages

| Package | Description |
| --- | --- |
| `server-reactor` | Core framework (Writer tree, JSX runtime, seq/text/stream/htmlele) |
| `server-reactor-stdlib` | Standard library (CSS, routing helpers, etc.) |
| `server-reactor-stdui` | Server-rendered UI components |
| `server-reactor-html-stdui` | HTML streaming UI components |
| `server-reactor-html-core-ui` | Core HTML UI primitives |
| `server-reactor-html-streaming-ui` | Streaming UI components (color-picker, dashboard, kanban, rich-editor, spreadsheet, etc.) |
| `server-reactor-light-client` | Lightweight client runtime |
| `server-reactor-auth-stdlib` | JWT auth utilities |
| `server-reactor-db-stdlib` | Database query abstractions |
| `server-reactor-sqlite-query-provider` | SQLite query provider |
| `server-reactor-channel-ws` | WebSocket channel |
| `server-reactor-channel-tcp` | TCP channel |
| `server-reactor-channel-udp` | UDP channel |
| `server-reactor-channel-quic` | QUIC channel |
| `server-reactor-observable` | Observable streams |
| `server-reactor-redis` | Redis integration |
| `server-reactor-microservice` | Microservice support |
| `server-reactor-di` | Dependency injection |
| `server-reactor-hypermedia` | Hypermedia helpers |
| `server-reactor-media` / `server-reactor-media-native` / `server-reactor-media-peer` | Media support |
| `server-reactor-native` / `server-reactor-ws-bridge-native` | Native bindings |
| `server-reactor-benchmark` | Benchmark harness |

## Requirements

- Node.js ≥ 20
- pnpm ≥ 9

## Getting started

```bash
pnpm install
pnpm -r build
pnpm -r test
```

## Quick example

```tsx
import { html, renderToStream } from 'server-reactor'

const app = html`
  <html>
    <body>
      <h1>Hello from server-reactor</h1>
    </body>
  </html>
`

const stream = renderToStream(app)
```

## License

MIT
